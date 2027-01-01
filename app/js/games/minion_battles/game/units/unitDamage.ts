import type { Unit } from './Unit';
import { DAMAGE_VISUAL_KIND_DARKNESS, type DamageApplyOptions, type EventBus } from '../EventBus';
import type { EngineContext } from '../EngineContext';
import { debugSettingsSnapshot } from '../../../../debug/debugSettingsStore';
import { applyDamageToEarthCoreArmour } from '../../abilities/earthCoreArmour';
import { applyDamageToShields } from './unitShield';
import { applyUnitDamageTakenMultipliers, applyUnitFlatReductions } from './flatDamageReduction';
import type { ShieldBuff } from '../../buffs/ShieldBuff';
import { applyDamageLinks } from './unitDamageLinks';
import { applyDamageInjury } from './injury';
import { isInCutscene } from './unitTag';
import {
    DARKNESS_CORRUPTION_DRAIN_RATE,
    DARKNESS_CORRUPTION_FILL_RATE,
    DARKNESS_STRIKE_SECONDS,
    darknessCorruptionDamage,
} from './darknessCorruption';
import { DarknessLevel } from '../darknessLevels';
import { DEFAULT_FROZEN_HIT_POLICY, type FrozenHitPolicy } from '../time/timeConstants';
import { EXPOSED_BUFF_TYPE, exposedDamageMultiplier } from '../../buffs/ExposedBuff';

/** A hit held on a frozen unit by the `'onResume'` frozen-hit policy. Serialized with the unit. */
export interface PendingFrozenHit {
    amount: number;
    sourceUnitId: string | null;
    visualKind?: DamageApplyOptions['visualKind'];
    injuryRatio?: number;
    /** What dealt the held hit, so the deferred `damage_taken` still names it. Observer-only. */
    source?: DamageApplyOptions['source'];
}

/**
 * Policy for a hit on a frozen unit: the active Time Stop def's policy, then the per-hit option, then
 * `DEFAULT_FROZEN_HIT_POLICY`. (Time Stop def wins so a stop can make everything land on resume.)
 */
export function resolveFrozenHitPolicy(unit: Pick<Unit, 'frozenHitPolicyFromStop'>, opts?: DamageApplyOptions): FrozenHitPolicy {
    return unit.frozenHitPolicyFromStop ?? opts?.frozenHitPolicy ?? DEFAULT_FROZEN_HIT_POLICY;
}

/**
 * Resolve hits queued on a unit that is no longer frozen, in the order they were queued. They land as plain
 * `'immediate'` hits (so a unit frozen again meanwhile re-queues nothing: the caller only resolves when thawed).
 */
export function resolvePendingFrozenHits(unit: Unit, eventBus: EventBus): void {
    if (unit.pendingFrozenHits.length === 0 || unit.localFrozen) return;
    const hits = unit.pendingFrozenHits;
    unit.pendingFrozenHits = [];
    for (const hit of hits) {
        applyDamageToUnitDetailed(unit, hit.amount, hit.sourceUnitId, eventBus, {
            ...(hit.visualKind !== undefined ? { visualKind: hit.visualKind } : {}),
            ...(hit.injuryRatio !== undefined ? { injuryRatio: hit.injuryRatio } : {}),
            ...(hit.source !== undefined ? { source: { ...hit.source } } : {}),
            frozenHitPolicy: 'immediate',
        });
    }
}

/** Full accounting of a single damage application, split by absorption layer. */
export interface DamageBreakdown {
    /** Damage that actually landed on the unit's hp pool (what the old plain-number API returned). */
    hpDamage: number;
    /** Earth-core armour consumed by this hit. */
    armourRemoved: number;
    /** Shield-buff hp consumed by this hit (shields are consumed before armour). */
    shieldAbsorbed: number;
    /** Damage taken off by flat per-hit reductions (omitted when none applied). */
    resisted?: number;
    /** Extra damage added by conditional damage-taken multipliers (omitted when none applied). */
    amplified?: number;
    /** Shield buffs that absorbed part of this hit (omitted when none did). */
    absorbingShields?: readonly ShieldBuff[];
}

const NO_DAMAGE_BREAKDOWN: DamageBreakdown = { hpDamage: 0, armourRemoved: 0, shieldAbsorbed: 0 };

/**
 * A lethal-damage guard: called when a hit would kill `unit`. Return true to keep it alive at 1 HP instead (no
 * `unit_died`). A guard decides from the unit's own (serialized) state, and should record what it did there so a
 * component tick can follow up (a boss's last stand, a one-time cheat death). Registered once at module load.
 */
export type LethalDamageGuard = (unit: Unit, sourceUnitId: string | null) => boolean;

const LETHAL_DAMAGE_GUARDS: LethalDamageGuard[] = [];

/** Add a lethal-damage guard (module load only; order is import order, the first that returns true wins). */
export function registerLethalDamageGuard(guard: LethalDamageGuard): void {
    if (!LETHAL_DAMAGE_GUARDS.includes(guard)) LETHAL_DAMAGE_GUARDS.push(guard);
}

/**
 * Apply damage to a unit, returning the full breakdown (shield/armour/hp). Shields are
 * consumed before earth-core armour (shields are per-cast/temporary; armour is longer-lived).
 * `applyDamageToUnit`/`Unit.takeDamage` remain thin wrappers around this for existing callers.
 */
export function applyDamageToUnitDetailed(
    unit: Unit,
    amount: number,
    sourceUnitId: string | null,
    eventBus: EventBus,
    opts?: DamageApplyOptions,
): DamageBreakdown {
    if (!unit.isAlive()) return NO_DAMAGE_BREAKDOWN;
    // Frozen-hit policy: 'onResume' holds the hit on the frozen unit; 'immediate' (default) falls through.
    if (unit.localFrozen && resolveFrozenHitPolicy(unit, opts) === 'onResume') {
        unit.pendingFrozenHits.push({
            amount,
            sourceUnitId,
            ...(opts?.visualKind !== undefined ? { visualKind: opts.visualKind } : {}),
            ...(opts?.injuryRatio !== undefined ? { injuryRatio: opts.injuryRatio } : {}),
            ...(opts?.source !== undefined ? { source: { ...opts.source } } : {}),
        });
        return NO_DAMAGE_BREAKDOWN;
    }
    if (unit.isInvincible()) return NO_DAMAGE_BREAKDOWN;
    // Cutscene units (mission finales) lose no HP to anything, DoTs included.
    if (isInCutscene(unit)) return NO_DAMAGE_BREAKDOWN;
    if (unit.isUntargetable()) return NO_DAMAGE_BREAKDOWN;

    // God mode: prevent HP loss for player-controlled units.
    if (debugSettingsSnapshot.godModeEnabled && unit.isPlayerControlled()) {
        return NO_DAMAGE_BREAKDOWN;
    }
    const exposedAmount = unit.hasBuff(EXPOSED_BUFF_TYPE) ? Math.round(amount * exposedDamageMultiplier(unit)) : amount;
    // Conditional damage-taken multipliers run after exposed, then flat per-hit reductions, then shields/armour.
    const skipModifiers = opts?.ignoreTargetModifiers === true;
    const { damage: multipliedAmount, amplified } = skipModifiers
        ? { damage: exposedAmount, amplified: 0 }
        : applyUnitDamageTakenMultipliers(unit, exposedAmount);
    const { damage: incomingAmount, resisted } = skipModifiers
        ? { damage: multipliedAmount, resisted: 0 }
        : applyUnitFlatReductions(unit, multipliedAmount);
    // `shieldShare` < 1 lets part of the hit bypass shields (e.g. Blood Pact's redirected damage).
    const shieldShare = Math.min(1, Math.max(0, opts?.shieldShare ?? 1));
    const shieldable = incomingAmount * shieldShare;
    const shieldDamage = applyDamageToShields(unit, shieldable);
    const armourDamage = applyDamageToEarthCoreArmour(
        unit,
        shieldDamage.remainingDamage + (incomingAmount - shieldable),
    );
    // Damage links move part of the remaining HP loss onto the linked unit.
    const hpLoss = opts?.skipDamageLinks
        ? armourDamage.remainingDamage
        : applyDamageLinks(unit, armourDamage.remainingDamage, sourceUnitId, eventBus, opts);

    let remaining = hpLoss;
    const hpBefore = unit.hp;
    const prevStackSize = unit.stackSize;
    if (unit.stackSize > 1 && remaining >= unit.hp) {
        remaining -= unit.hp;
        const extraDeaths = Math.min(Math.floor(remaining / unit.maxHp), unit.stackSize - 1);
        unit.stackSize -= (1 + extraDeaths);
        if (unit.stackSize <= 0) {
            unit.hp = 0;
        } else {
            remaining -= extraDeaths * unit.maxHp;
            unit.hp = unit.maxHp - remaining;
        }
    } else {
        unit.hp = Math.max(0, unit.hp - remaining);
    }
    const actual = hpLoss;
    // Overkill past the hp the unit had is not damage it took.
    applyDamageInjury(unit, Math.min(hpLoss, hpBefore), opts?.injuryRatio);
    const membersKilled = prevStackSize - Math.max(0, unit.stackSize);
    if (membersKilled > 0 && unit.hp > 0) {
        eventBus.emit('stack_members_died', { unitId: unit.id, count: membersKilled });
    } else if (membersKilled >= 2 && unit.hp <= 0) {
        // Emit ghosts for all-but-last member; unit_died handles the final death visually.
        eventBus.emit('stack_members_died', { unitId: unit.id, count: membersKilled - 1 });
    }

    const breakdown: DamageBreakdown = {
        hpDamage: actual,
        armourRemoved: armourDamage.armourRemoved,
        shieldAbsorbed: shieldDamage.shieldAbsorbed,
        ...(resisted > 0 ? { resisted } : {}),
        ...(amplified > 0 ? { amplified } : {}),
        ...(shieldDamage.absorbingShields.length > 0 ? { absorbingShields: shieldDamage.absorbingShields } : {}),
    };

    eventBus.emit('damage_taken', {
        unitId: unit.id,
        amount: actual,
        sourceUnitId,
        incomingDamage: amount,
        hpDamage: actual,
        hpBefore,
        armourRemoved: armourDamage.armourRemoved,
        shieldAbsorbed: shieldDamage.shieldAbsorbed,
        ...(resisted > 0 ? { resisted } : {}),
        ...(amplified > 0 ? { amplified } : {}),
        visualKind: opts?.visualKind,
        ...(opts?.source !== undefined ? { source: opts.source } : {}),
    });

    settleLethalHp(unit, sourceUnitId, eventBus);
    return breakdown;
}

/** After HP was taken: a unit with none left dies, unless something keeps it alive at 1. */
export function settleLethalHp(unit: Unit, sourceUnitId: string | null, eventBus: EventBus): void {
    if (unit.hp > 0) return;
    if (unit.hasBuff('cant_die') || LETHAL_DAMAGE_GUARDS.some((guard) => guard(unit, sourceUnitId))) {
        unit.hp = 1;
        return;
    }

    unit.hp = 0;
    unit.active = false;

    eventBus.emit('unit_died', {
        unitId: unit.id,
        killerUnitId: sourceUnitId,
    });
}

/** Apply damage to a unit. Returns actual hp damage dealt (thin wrapper — see `applyDamageToUnitDetailed`). */
export function applyDamageToUnit(
    unit: Unit,
    amount: number,
    sourceUnitId: string | null,
    eventBus: EventBus,
    opts?: DamageApplyOptions,
): number {
    return applyDamageToUnitDetailed(unit, amount, sourceUnitId, eventBus, opts).hpDamage;
}

/** Sub-frame slack so a tick of exactly the strike duration still lands the hit. */
const DARKNESS_CLOCK_SLACK_SECONDS = 1e-9;

function darknessStrikeComplete(elapsed: number): boolean {
    return elapsed + DARKNESS_CLOCK_SLACK_SECONDS >= DARKNESS_STRIKE_SECONDS;
}

function landDarknessCorruptionHit(unit: Unit, engine: EngineContext): void {
    // Flat corruption damage; return value unused, so no need for the shield/armour breakdown.
    // Corruption goes through shields (`shieldShare: 0`); only armour and HP take it.
    unit.takeDamage(darknessCorruptionDamage(unit.darknessDamageProcCount), null, engine.eventBus, {
        visualKind: DAMAGE_VISUAL_KIND_DARKNESS,
        shieldShare: 0,
        source: { kind: 'hazard' },
    });
    unit.darknessDamageProcCount += 1;
}

/**
 * Fill the needle ring in full darkness, drain it in any brighter light, and deal damage when a strike snaps in.
 * Leaving full darkness during the strike cancels it: the ring unwinds and no hit lands.
 */
export function tickUnitDarknessCorruption(unit: Unit, dt: number, engine: EngineContext): void {
    const light = engine.getLightLevelAt(unit.x, unit.y);
    if (light === null) return;
    const inFullDarkness = light <= DarknessLevel.FULL_DARKNESS;
    if (!inFullDarkness) {
        if (unit.darknessStrikeElapsed != null) unit.darknessStrikeElapsed = null;
        unit.corruptionProgress = Math.max(0, unit.corruptionProgress - dt * DARKNESS_CORRUPTION_DRAIN_RATE);
        if (unit.corruptionProgress <= 0) unit.darknessDamageProcCount = 0;
        return;
    }

    let remaining = dt;
    if (unit.darknessStrikeElapsed != null) {
        unit.darknessStrikeElapsed += remaining;
        if (!darknessStrikeComplete(unit.darknessStrikeElapsed)) return;
        remaining = unit.darknessStrikeElapsed - DARKNESS_STRIKE_SECONDS;
        landDarknessCorruptionHit(unit, engine);
        unit.corruptionProgress = 0;
        unit.darknessStrikeElapsed = null;
        if (!unit.isAlive()) return;
    }

    while (remaining > 0) {
        const secondsUntilFull = (1 - unit.corruptionProgress) / DARKNESS_CORRUPTION_FILL_RATE;
        if (remaining < secondsUntilFull) {
            unit.corruptionProgress += remaining * DARKNESS_CORRUPTION_FILL_RATE;
            return;
        }
        remaining -= secondsUntilFull;
        unit.corruptionProgress = 1;
        if (!darknessStrikeComplete(remaining)) {
            unit.darknessStrikeElapsed = remaining;
            return;
        }
        remaining -= DARKNESS_STRIKE_SECONDS;
        landDarknessCorruptionHit(unit, engine);
        unit.corruptionProgress = 0;
        unit.darknessStrikeElapsed = null;
        if (!unit.isAlive()) return;
    }
}
