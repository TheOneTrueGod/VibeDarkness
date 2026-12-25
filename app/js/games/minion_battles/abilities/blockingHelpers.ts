/**
 * Helpers for checking whether an attack can be blocked by a blocking ability
 * (e.g. Raise Shield) and for notifying the attacking ability via onAttackBlocked.
 */

import { attackInjuryOptions } from '../game/units/injury';
import { getCastElapsed } from '../game/time/actorClock';
import type { Unit } from '../game/units/Unit';
import type { DamageApplyOptions, DamageSource, EventBus } from '../game/EventBus';
import { getAbility } from './AbilityRegistry';
import type { AbilityStatic } from './Ability';
import type { AttackBlockedInfo } from './Ability';
import { AbilityEventType } from './Ability';
import { getModifiedAbilityDamage } from './damageModifiers';
import { triggerAbilityEvent, triggerAbilityEventFromAttack } from './events';
import { applyUnitHitPause, resolveHitImpactSeconds } from '../buffs/hitPause';
import type { ShieldBuff } from '../buffs/ShieldBuff';
import type { DamageBreakdown } from '../game/units/unitDamage';

export interface BlockingArc {
    abilityId: string;
    ability: AbilityStatic;
    arcStartAngle: number;
    arcEndAngle: number;
}

/** Normalize angle to [-PI, PI]. */
function normalizeAngle(a: number): number {
    let r = a;
    while (r > Math.PI) r -= 2 * Math.PI;
    while (r < -Math.PI) r += 2 * Math.PI;
    return r;
}

/**
 * Returns the blocking arc for the unit at the given game time, if any.
 * The first active ability that provides a block (getBlockingArc) wins.
 */
export function getBlockingArcForUnit(unit: Unit, gameTime: number): BlockingArc | null {
    for (const active of unit.activeAbilities) {
        const ability = getAbility(active.abilityId);
        if (!ability?.getBlockingArc) continue;

        const currentTime = getCastElapsed(unit, active, { gameTime });
        const arc = ability.getBlockingArc(unit, active, currentTime);
        if (arc) {
            return {
                abilityId: ability.id,
                ability,
                arcStartAngle: arc.arcStartAngle,
                arcEndAngle: arc.arcEndAngle,
            };
        }
    }
    return null;
}

/**
 * Returns true if the given angle (radians) lies inside the arc [arcStart, arcEnd].
 * Handles wrap-around (e.g. arc from 150° to -150°).
 */
export function isAngleInArc(angle: number, arcStart: number, arcEnd: number): boolean {
    const a = normalizeAngle(angle);
    const s = normalizeAngle(arcStart);
    const e = normalizeAngle(arcEnd);

    if (s <= e) {
        return a >= s && a <= e;
    }
    // Arc crosses -PI/PI boundary
    return a >= s || a <= e;
}

/**
 * Angle from defender toward the attack source (radians, [-PI, PI]).
 * This is the direction the attack is "coming from" from the defender's perspective.
 */
export function getAttackAngleFromDefender(
    defenderX: number,
    defenderY: number,
    sourceX: number,
    sourceY: number,
): number {
    return Math.atan2(sourceY - defenderY, sourceX - defenderX);
}

/**
 * Returns true if the defender has an active blocking ability and the attack
 * from (attackSourceX, attackSourceY) falls within the block arc.
 * Use this before applying damage to decide whether the attack is blocked.
 */
export function canAttackBeBlocked(
    defender: Unit,
    attackSourceX: number,
    attackSourceY: number,
    gameTime: number,
): boolean {
    const block = getBlockingArcForUnit(defender, gameTime);
    if (!block) return false;

    const angle = getAttackAngleFromDefender(defender.x, defender.y, attackSourceX, attackSourceY);
    return isAngleInArc(angle, block.arcStartAngle, block.arcEndAngle);
}

/**
 * Call the attacking ability's onAttackBlocked callback and the blocking ability's
 * onBlockSuccess callback (if any). Pass the block when you have it so the blocker
 * can react (e.g. draw a card).
 */
type BlockingEngineContext = {
    gameTime: number;
    roundNumber: number;
    getUnit(id: string): Unit | undefined;
    generateRandomInteger(min: number, max: number): number;
    eventBus: EventBus;
    getPlayerResearchNodes?: (playerId: string, treeId: string) => string[];
    interruptUnitAndRefundAbilities?: (unit: Unit) => void;
};

/**
 * Fire the attacking ability's onAttackBlocked callback and ON_ATTACK_BLOCKED event rules.
 * Shared by `executeBlock` (real blocking abilities, e.g. Raise Shield) and `tryDamageOrBlock`
 * (a hit fully soaked by a `ShieldBuff`, which has no `getBlockingArc`).
 */
export function fireAttackBlockedHooks(
    engine: unknown,
    attackingAbilityId: string,
    defender: Unit,
    attackInfo: AttackBlockedInfo,
): void {
    const eng = engine as BlockingEngineContext;
    const ability = getAbility(attackingAbilityId);
    ability?.onAttackBlocked?.(engine, defender, attackInfo);
    triggerAbilityEventFromAttack({
        engine: eng,
        attackingAbilityId,
        sourceUnitId: attackInfo.sourceUnitId,
        eventType: AbilityEventType.ON_ATTACK_BLOCKED,
        hitResult: 'blocked',
        primaryTarget: defender,
        attackInfo,
    });
}

export function executeBlock(
    engine: unknown,
    defender: Unit,
    attackInfo: AttackBlockedInfo,
    attackingAbilityId: string,
    block?: BlockingArc | null,
): void {
    const eng = engine as BlockingEngineContext;
    fireAttackBlockedHooks(engine, attackingAbilityId, defender, attackInfo);
    if (block?.ability.onBlockSuccess) {
        block.ability.onBlockSuccess(engine, defender, attackInfo);
    }
    if (block) {
        const blockingActive = defender.activeAbilities.find(a => a.abilityId === block.abilityId);
        triggerAbilityEvent({
            engine: eng,
            caster: defender,
            ability: block.ability,
            activeAbility: blockingActive,
            targets: blockingActive?.targets ?? [],
            eventType: AbilityEventType.ON_BLOCK_SUCCESS,
            currentTime: blockingActive ? Math.max(0, getCastElapsed(defender, blockingActive, eng)) : 0,
            prevTime:    blockingActive ? Math.max(0, getCastElapsed(defender, blockingActive, eng)) : 0,
            primaryTarget: undefined,
            attackInfo,
            hitResult: 'blocked',
        });
    }
}

/**
 * Fire ON_BLOCK_SUCCESS on the granting ability of each sourced `ShieldBuff` that absorbed part
 * of an attack. `caster` is the shield's source unit and `primaryTarget` the shielded defender;
 * trigger counts live on the shield, so `maxTriggers` caps fires per shield, not per cast.
 */
export function fireShieldBlockHooks(
    engine: unknown,
    defender: Unit,
    shields: readonly ShieldBuff[],
    attackInfo: AttackBlockedInfo,
): void {
    const eng = engine as BlockingEngineContext;
    for (const shield of shields) {
        if (!shield.source) continue;
        const caster = eng.getUnit(shield.source.unitId);
        const ability = getAbility(shield.source.abilityId);
        if (!caster || !ability) continue;
        triggerAbilityEvent({
            engine: eng,
            caster,
            ability,
            targets: [],
            eventType: AbilityEventType.ON_BLOCK_SUCCESS,
            currentTime: 0,
            prevTime: 0,
            primaryTarget: defender,
            attackInfo,
            hitResult: 'blocked',
            dispatchState: { ruleTriggerCounts: shield.blockRuleTriggerCounts },
        });
    }
}

/**
 * The damage step of an attack: deal `amount` to `defender`, then fire ON_BLOCK_SUCCESS on every sourced
 * shield that absorbed part of it (including the hit that breaks it). Every attack path (melee and area
 * strikes through `tryDamageOrBlock`, projectile hits and station pulses) deals its damage here, so a shield
 * reacts the same way to every kind of attack. Non-attack damage (DoTs, daylight) calls `takeDamage`
 * directly and fires no block hooks.
 * The hit's `damage_taken` names its source: `opts.source` when given, else the attacking ability
 * (`attackInfo.abilityId`), so every attack path is tagged for the combat log without per-ability code.
 */
export function dealAttackDamage(
    engine: unknown,
    defender: Unit,
    amount: number,
    attackInfo: AttackBlockedInfo,
    eventBus: EventBus,
    opts?: DamageApplyOptions,
): DamageBreakdown {
    const source = attackDamageSource(attackInfo, opts);
    const breakdown = defender.takeDamageDetailed(
        amount,
        attackInfo.sourceUnitId ?? null,
        eventBus,
        source ? { ...opts, source } : opts,
    );
    // No engine (bare collision checks in tests) means no units to credit.
    if (breakdown.absorbingShields && engine) {
        fireShieldBlockHooks(engine, defender, breakdown.absorbingShields, attackInfo);
    }
    return breakdown;
}

/** `opts.source` when the caller set one, else the attacking ability from `attackInfo`. Observer-only. */
function attackDamageSource(attackInfo: AttackBlockedInfo, opts?: DamageApplyOptions): DamageSource | undefined {
    if (opts?.source) return opts.source;
    return attackInfo.abilityId ? { kind: 'ability', abilityId: attackInfo.abilityId } : undefined;
}

export interface TryDamageOrBlockParams {
    engine: unknown;
    gameTime: number;
    eventBus: EventBus;
    attackerX: number;
    attackerY: number;
    attackerId: string;
    abilityId: string;
    damage: number;
    attackType: 'melee' | 'charging';
    /**
     * When true (default), defenders with active iFrames miss — no damage and no block
     * side-effects. Set false for rare true-strike (unused by live cards).
     */
    respectIFrames?: boolean;
    /**
     * When true (default), a landed hit fires the attacking ability's ON_ATTACK_HIT rules. Set false for
     * follow-up hits an ability's own hit handler deals (bounces, chains), so the handler does not re-enter.
     */
    fireAbilityEvents?: boolean;
    /**
     * When true, a facing block does not stop this attack: the blocking cast is cancelled (no block hooks fire)
     * and the hit lands. Grabs beat blocks. Shields still absorb damage as usual.
     */
    beatsBlocks?: boolean;
}

export interface DamageOutcome {
    hit: boolean;
    /** Post-attacker-modifier damage passed to takeDamage. 0 when blocked. */
    amountDealt: number;
    /**
     * True when the attack reached the defender and was stopped (a facing block, or shields that soaked all of it).
     * Absent on a clean miss (iFrames, untargetable), so `hit || blocked` means "it touched somebody".
     */
    blocked?: true;
}

/**
 * Freeze the bodies in a landed strike. Hitstun on the defender, hitstop on the attacker unit
 * when `getUnit` finds one. Lengths come from the ability (`resolveHitImpactSeconds`); each
 * actor's tempo scales its own pause. Called after damage so a knockback launched later in
 * the same tick is stored by the freeze on the following tick. Does not write `worldPace`.
 */
function applyStrikeHitPauses(
    defender: Unit,
    attacker: Unit | undefined,
    ability: AbilityStatic | undefined,
    gameTime: number,
    roundNumber: number,
): void {
    const impact = resolveHitImpactSeconds(ability);
    applyUnitHitPause(defender, { seconds: impact.hitstunSeconds, kind: 'hit_stun' }, gameTime, roundNumber);
    if (!attacker) return;
    applyUnitHitPause(attacker, { seconds: impact.hitstopSeconds, kind: 'hit_stop' }, gameTime, roundNumber);
}

/**
 * If the defender can block the attack (from attacker position), execute block and return
 * `{ hit: false, amountDealt: 0 }`. Otherwise deal damage and return the modified amount.
 * Intangible defenders are never hit. An Invincible one is: everything but the damage lands.
 * Active iFrames (when `respectIFrames` is not false) miss without damage or block side-effects.
 * A contact that is not that miss and not a facing block — including a hit fully absorbed by
 * shields — freezes the defender (hitstun) and the attacker unit (hitstop) before returning.
 */
export function tryDamageOrBlock(
    defender: Unit,
    params: TryDamageOrBlockParams,
): DamageOutcome {
    const {
        engine,
        gameTime,
        eventBus,
        attackerX,
        attackerY,
        attackerId,
        abilityId,
        damage,
        attackType,
        respectIFrames = true,
        fireAbilityEvents = true,
        beatsBlocks = false,
    } = params;
    if (defender.isUntargetable() || (respectIFrames && defender.hasIFrames(gameTime))) {
        return { hit: false, amountDealt: 0 };
    }
    if (canAttackBeBlocked(defender, attackerX, attackerY, gameTime)) {
        const block = getBlockingArcForUnit(defender, gameTime);
        if (block && beatsBlocks) {
            (engine as { cancelActiveAbility?: (unitId: string, abilityId: string) => void })
                .cancelActiveAbility?.(defender.id, block.abilityId);
        } else if (block) {
            executeBlock(
                engine,
                defender,
                {
                    type: attackType, sourceUnitId: attackerId, attackSourceX: attackerX, attackSourceY: attackerY, abilityId,
                },
                abilityId,
                block,
            );
            return { hit: false, amountDealt: 0, blocked: true };
        }
    }
    const attacker = (engine as { getUnit?: (id: string) => Unit | undefined }).getUnit?.(attackerId);
    const ability = getAbility(abilityId);
    const modifiedDamage = getModifiedAbilityDamage(attacker, damage, ability?.damageModifierMultiplier);
    const attackInfo: AttackBlockedInfo = {
        type: attackType, sourceUnitId: attackerId, attackSourceX: attackerX, attackSourceY: attackerY, abilityId,
    };
    // Direct unit.takeDamage() call sites still get HP-pool shield absorption (universal, in
    // unitDamage.ts) but fire no block hooks; attacks go through dealAttackDamage.
    const breakdown = dealAttackDamage(engine, defender, modifiedDamage, attackInfo, eventBus, attackInjuryOptions(ability));
    const roundNumber = (engine as { roundNumber?: number }).roundNumber ?? 1;
    applyStrikeHitPauses(defender, attacker, ability, gameTime, roundNumber);
    // A 0-damage attack (one that only applies CC, like Pounce) still lands: it is a hit, not a block.
    if (modifiedDamage > 0 && breakdown.shieldAbsorbed >= modifiedDamage && breakdown.hpDamage <= 0) {
        fireAttackBlockedHooks(engine, abilityId, defender, attackInfo);
        return { hit: false, amountDealt: 0, blocked: true };
    }
    if (!fireAbilityEvents) return { hit: true, amountDealt: modifiedDamage };
    triggerAbilityEventFromAttack({
        engine: engine as {
            gameTime: number;
            roundNumber: number;
            getUnit(id: string): Unit | undefined;
            generateRandomInteger(min: number, max: number): number;
            eventBus: EventBus;
            getPlayerResearchNodes?: (playerId: string, treeId: string) => string[];
            interruptUnitAndRefundAbilities?: (unit: Unit) => void;
        },
        attackingAbilityId: abilityId,
        sourceUnitId: attackerId,
        eventType: AbilityEventType.ON_ATTACK_HIT,
        hitResult: 'hit',
        primaryTarget: defender,
    });
    return { hit: true, amountDealt: modifiedDamage };
}
