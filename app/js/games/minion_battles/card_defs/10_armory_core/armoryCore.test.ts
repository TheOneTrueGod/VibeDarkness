import { beforeAll, describe, expect, it } from 'vitest';
import { HELD_WEAPON_MODE_SPECIAL, HELD_WEAPON_MODE_STRIKE } from '../../abilities/heldWeaponModes';
import { isAbilityTimingInterval } from '../../abilities/abilityTimings';
import { pointInCone } from '../../abilities/coneGeometry';
import type { IAbilityPreviewGraphics } from '../../abilities/Ability';
import { isSelectTargetDef } from '../../abilities/timingTargetDef';
import {
    DROPPED_WEAPON_SHORT_COLOR,
    SCRAP_LABEL_GAP_PX,
    SCRAP_WORD,
} from '../../abilities/archetypes/droppedWeaponCost';
import { INVALID_PICK_CROSS_HALF_SIZE } from '../../hitboxes/invalidPickPreview';
import { findPreviewDeferredSelectLabel } from '../../game/interaction/selectTargetLookahead';
import { resolveItsSelectTargetForClick } from '../../game/interaction/itsCanvasInput';
import { FIXED_DT, ROUND_DURATION } from '../../game/gameConstants';
import { CELL_SIZE } from '../../terrain/TerrainGrid';
import { TerrainType } from '../../terrain/TerrainType';
import { GameEngine } from '../../game/GameEngine';
import type { ResolvedTarget } from '../../game/types';
import { executeUnitAbility } from '../../game/units/unitAbilityLifecycle';
import { getUnitEffectiveSpeed } from '../../game/units/unitAbilityQueries';
import '../../abilities/AbilityRegistry';
import { CORE_ITEM_IDS } from '../../character_defs/items';
import { swordItem } from '../../character_defs/items/weapons/013_sword';
import {
    buildTinyBattleEngine,
    placePlayerFromLoadout,
    placeTargetDummy,
    TINY_BATTLE_PLAYER_ID,
} from '../../testing/harness/buildTinyBattleEngine';
import {
    ARMORY_NODE_CORE,
    ARMORY_NODE_DEPLOY_TURRET,
    ARMORY_NODE_CREATE_SHIELD,
    ARMORY_TREE_ID,
    armoryTree,
} from '../../../../researchTrees/trees/armory';
import { listTier10RootCoreCandidates } from '../../storylines/WorldOfDarkness/missions/006_core_awakening';
import {
    ARMORY_CREATE_HEAT_COST,
    ARMORY_DEPLOYABLE_WEAPON_COST,
    ARMORY_ECHO,
    ARMORY_ECHO_CHARGE_COST,
    ARMORY_CREATE_MAX_USES,
    ARMORY_MACE_WEAPON_ID,
    ARMORY_PRIMARY_COLOR,
    ARMORY_PRIMARY_COLOR_NUM,
    ARMORY_RECHARGE_TOKEN_PULL_AT,
    ARMORY_RECHARGE_STANDING_MAX,
    ARMORY_RECHARGE_STANDING_MIN,
    ARMORY_TOKEN_PULL_MAX_DISTANCE,
    ARMORY_SECONDARY_COLOR_NUM,
    ARMORY_PRIMARY_SHADE_COLOR,
    ARMORY_SECONDARY_COLOR,
    ARMORY_SHIELD_WEAPON_ID,
    ARMORY_SWORD_WEAPON_ID,
    ARMORY_TURRET_DEF_ID,
    CHARGE_MACE_ABILITY_ID,
    CHARGE_MACE_MAX_USES,
    CREATE_MACE_ABILITY_ID,
    CREATE_SHIELD_ABILITY_ID,
    CREATE_SWORD_ABILITY_ID,
    CREATE_SWORD_CAST_DURATION,
    CREATE_SWORD_MOVE_MULT,
    DEPLOY_TURRET_ABILITY_ID,
    DROPPED_WEAPON_KIND_MACE,
    DROPPED_WEAPON_KIND_SHIELD,
    DROPPED_WEAPON_KIND_SWORD,
    IMPROVISED_SWORD_ABILITY_ID,
    IMPROVISED_SWORD_MAX_USES,
    RELEASE_CHARGE_ABILITY_ID,
    THROW_SHIELD_ABILITY_ID,
    THROW_SWORD_ABILITY_ID,
    WHIRL_ABILITY_ID,
} from './armoryConstants';
import { CREATE_SHIELD_CAST_DURATION, CREATE_SHIELD_CONJURE_DURATION, CREATE_SHIELD_INTERRUPT_AT, SHIELD_BLOCK_CHARGE_GRANT } from './1008_CreateShield/1008Constants';
import {
    THROW_SHIELD_BOUNCE_RANGE,
    THROW_SHIELD_COOLDOWN_END,
    THROW_SHIELD_DAMAGE,
    THROW_SHIELD_TRAIL_RADIUS,
} from './1010_ThrowShield/1010Constants';
import { CHARGE_MAX, CHARGE_MISSION_START } from '../../resources/Charge';
import { IMPROVISED_SWORD_COOLDOWN_END, IMPROVISED_SWORD_DAMAGE } from './1002_ImprovisedSword/1002Constants';
import { THROW_SWORD_COOLDOWN_END, THROW_SWORD_DAMAGE } from './1003_ThrowSword/1003Constants';
import { RELEASE_CHARGE_DAMAGE, RELEASE_CHARGE_ECHO_RADIUS } from './1009_ReleaseCharge/1009Constants';
import {
    TURRET_AIM_LABEL,
    TURRET_AIM_WINDOW_END,
    TURRET_CONE_HALF_ANGLE_RAD,
    TURRET_DEPLOY_SPEED,
    TURRET_DEPLOY_SPIN_DEGREES_PER_SEC,
    TURRET_FIRST_SHOT_DELAY,
    TURRET_FLIGHT_DURATION,
    TURRET_LIFETIME,
    TURRET_PLACE_LABEL,
    TURRET_PLACE_RANGE,
    TURRET_SHOT_COUNT,
    TURRET_SHOT_HIT_RADIUS,
    TURRET_SHOT_RANGE,
    TURRET_SHOT_SPRITE_SCALE,
} from './1004_DeployTurret/1004Constants';
import {
    MACE_WHIRL_INNER_CLEARANCE,
    MACE_WHIRL_MAX_TARGETS,
    MACE_WHIRL_OUTER_RADIUS,
    MACE_WHIRL_SEGMENT_LIFETIME,
    MACE_WHIRL_SEGMENTS,
    WHIRL_DAMAGE,
} from './1007_Whirl/1007Constants';
import { WEAPON_DISCARD_ARC_EFFECT_TYPE } from '../../game/effect_defs/weaponEffects';
import { ARC_SEGMENT_EFFECT_TYPE } from '../../game/effect_defs/arcSegmentEffects';
import { TURRET_BODY_RADIUS, TURRET_OPEN_DURATION } from '../../game/effect_defs/turretDeployPose';
import { DEPLOYABLE_DELIVERY_PROJECTILE_TYPE } from '../../game/fieldObjects/deployableDefs';
import { CreateSwordAbility } from './1001_CreateSword/1001Ability';
import { IMPROVISED_SWORD_IMPACT_TIME, ImprovisedSwordAbility } from './1002_ImprovisedSword/1002Ability';
import { ThrowSwordAbility } from './1003_ThrowSword/1003Ability';
import { consumeEchoTokens, findEchoTokens } from '../../abilities/echo/echo';
import { DeployTurretAbility, validateTurretPlacement } from './1004_DeployTurret/1004Ability';
import { CreateMaceAbility_1005 } from './1005_CreateMace/1005Ability';
import { CHARGE_MACE_IMPACT_TIME, ChargeMaceAbility_1006 } from './1006_ChargeMace/1006Ability';
import { MACE_WHIRL_SWEEP_END, WHIRL_TARGET_LABEL, WhirlAbility_1007 } from './1007_Whirl/1007Ability';
import { CreateShieldAbility_1008 } from './1008_CreateShield/1008Ability';
import { ReleaseChargeAbility_1009 } from './1009_ReleaseCharge/1009Ability';
import { ThrowShieldAbility_1010 } from './1010_ThrowShield/1010Ability';
import { CONE_OF_LIGHT_ACTIVE_END, CONE_OF_LIGHT_COOLDOWN_END } from '../0121_ConeOfLight/0121Ability';
import { Projectile } from '../../game/projectiles/Projectile';
import { DROPPED_WEAPON_ARC_DISTANCE } from '../../game/fieldObjects/landing';
import { DEFAULT_BULLET_TRAIL_RADIUS } from '../../game/effect_defs/bulletTrail';
import shieldSvg from './shield.svg?raw';
import shieldThrowSvg from './shieldThrow.svg?raw';
import shieldProjectileUrl from './shield.svg';
import { SWING_SWORD_DAMAGE, SWING_SWORD_HITBOX, SWING_SWORD_LUNGE, SwingSwordAbility } from '../0112_SwingSword/0112Ability';
import { SWING_BAT_HITBOX, SWING_BAT_WINDUP_END, SwingBatAbility_0115 } from '../0115_SwingBat/0115Ability';
import { THROW_RANGE } from '../throwNumbers';
import chargeSwordThrowSvg from './chargeSwordThrow.svg?raw';
import whirlSvg from './1007_Whirl/whirl.svg?raw';
import swordProjectileUrl from './chargeSword.svg';
import type { Unit } from '../../game/units/Unit';
import { registerArmoryContent } from './register';
import { createUnitFromSpawnConfig } from '../../game/units/index';
import { initializeAbilityRuntimeForUnit } from '../../abilities/abilityUses';
import { AlphaWolfChargeAbility } from '../dark_animals/0007_AlphaWolfCharge/0007Ability';
import { releaseHeldConjuredWeapon } from '../../game/conjuredWeapons/runtime';

const PLAYER = { x: 200, y: 200 };
const ALPHA_WOLF_CHARGE_ID = '0007';
const AIM_POINT = { x: PLAYER.x + 80, y: PLAYER.y };
const AIM: ResolvedTarget = { type: 'pixel', position: AIM_POINT };

function stepTicks(engine: GameEngine, ticks: number, onTick?: () => void): void {
    for (let i = 0; i < ticks; i++) {
        engine.waitingForOrders = null;
        (engine as unknown as { fixedUpdate(dt: number): void }).fixedUpdate(FIXED_DT);
        onTick?.();
    }
}

function step(engine: GameEngine, seconds: number, onTick?: () => void): void {
    const ticks = Math.ceil(seconds / FIXED_DT) + 1;
    for (let i = 0; i < ticks; i++) {
        // Idle player units pause the sim. Clear that so timers (turret shots, projectile flight) advance.
        engine.waitingForOrders = null;
        (engine as unknown as { fixedUpdate(dt: number): void }).fixedUpdate(FIXED_DT);
        onTick?.();
    }
}

/** Projectiles despawn at max range, so count ids as they appear instead of reading the list at the end. */
function countSpawnedProjectiles(engine: GameEngine, seconds: number, onTick?: () => void): number {
    const seen = new Set(engine.projectiles.map((projectile) => projectile.id));
    let spawned = 0;
    step(engine, seconds, () => {
        for (const projectile of engine.projectiles) {
            if (seen.has(projectile.id)) continue;
            seen.add(projectile.id);
            spawned += 1;
        }
        onTick?.();
    });
    return spawned;
}

function armoryBattle(nodes: string[] = [ARMORY_NODE_CORE]): { engine: GameEngine; playerId: string } {
    const engine = buildTinyBattleEngine({
        gridW: 20,
        gridH: 20,
        localPlayerId: TINY_BATTLE_PLAYER_ID,
    });
    placePlayerFromLoadout(engine, {
        playerId: TINY_BATTLE_PLAYER_ID,
        world: PLAYER,
        equipment: [CORE_ITEM_IDS.BasicCore, swordItem.id],
        researchTrees: { [ARMORY_TREE_ID]: nodes },
    });
    engine.waitingForOrders = null;
    engine.isPaused = false;
    return { engine, playerId: TINY_BATTLE_PLAYER_ID };
}

/** Armory Core plus the Deploy Turret node. */
function turretBattle(): { engine: GameEngine; playerId: string } {
    return armoryBattle([ARMORY_NODE_CORE, ARMORY_NODE_DEPLOY_TURRET]);
}

/** True while `defId` is reloaded (held). */
function holds(player: Unit, defId: string): boolean {
    return player.heldConjuredWeapons.some((held) => held.defId === defId);
}

/** Put a weapon that started reloaded away with no token, so its Create card can be cast. */
function outOfAmmo(engine: GameEngine, player: Unit, defId: string): void {
    releaseHeldConjuredWeapon(player, engine, { defId, leaveToken: false });
}

function placeSelect() {
    const entry = DeployTurretAbility.abilityTimings[0];
    if (!entry || !isAbilityTimingInterval(entry)) throw new Error('Deploy Turret place interval is missing');
    const def = entry.targetDef;
    if (!def || !isSelectTargetDef(def)) throw new Error('Deploy Turret place select is missing');
    return def;
}

function previewRecorder(): { gr: IAbilityPreviewGraphics; circles: Array<{ x: number; y: number; r: number }> } {
    const circles: Array<{ x: number; y: number; r: number }> = [];
    const gr: IAbilityPreviewGraphics = {
        clear(): void {},
        moveTo(): void {},
        lineTo(): void {},
        circle(x: number, y: number, r: number): void { circles.push({ x, y, r }); },
        fill(): void {},
        stroke(): void {},
    };
    return { gr, circles };
}

// Armory weapons and the turret sentry def are looked up at cast time.
beforeAll(() => registerArmoryContent());

describe('Armory Core', () => {
    it('is offered in Core Awakening', () => {
        expect(listTier10RootCoreCandidates().some((candidate) => candidate.treeId === ARMORY_TREE_ID)).toBe(true);
    });

    it('paints the quench pair and names the conjured slash Charge Sword', () => {
        expect(ARMORY_PRIMARY_COLOR).toBe('#4f6d8c');
        expect(ARMORY_SECONDARY_COLOR).toBe('#e7e5e4');
        expect(ARMORY_PRIMARY_SHADE_COLOR).toBe('#2b3c4d');
        expect(ImprovisedSwordAbility.name).toBe('Charge Sword');
        expect(ImprovisedSwordAbility.lunge?.distance).toBe(SWING_SWORD_LUNGE);
        expect(ImprovisedSwordAbility.aiSettings?.maxRange).toBe(SWING_SWORD_HITBOX.maxRange + SWING_SWORD_LUNGE);
        expect(SWING_SWORD_HITBOX.thickness).toBeLessThan(SWING_BAT_HITBOX.thickness);
        expect(CreateSwordAbility.image).toBe(ImprovisedSwordAbility.image);
        expect(ThrowSwordAbility.image).toBe(chargeSwordThrowSvg);
        expect(ThrowSwordAbility.image).not.toBe(ImprovisedSwordAbility.image);
    });

    it('grants Charge, Create Sword and Create Mace, both reloaded, and remembers the sword as the weapon', () => {
        const { engine } = armoryBattle();
        const player = engine.units[0]!;
        expect(player.getResource('charge')?.current).toBe(CHARGE_MISSION_START);
        expect(player.getResource('charge')?.max).toBe(CHARGE_MAX);
        expect(player.abilities).toContain(CREATE_SWORD_ABILITY_ID);
        expect(player.abilities).toContain(CREATE_MACE_ABILITY_ID);
        expect(player.abilities).not.toContain(DEPLOY_TURRET_ABILITY_ID);
        expect(player.weaponAbilityIds).toContain(swordItem.cardsToAdd[0]);
        expect(IMPROVISED_SWORD_DAMAGE).toBe(SWING_SWORD_DAMAGE);
        // Both weapons start reloaded: their basic attacks hold the Create cards' slots, at full uses.
        expect(player.heldConjuredWeapons.map((held) => held.defId).sort()).toEqual(
            [ARMORY_MACE_WEAPON_ID, ARMORY_SWORD_WEAPON_ID].sort(),
        );
        expect(player.abilities.indexOf(IMPROVISED_SWORD_ABILITY_ID)).toBe(player.abilities.indexOf(CREATE_SWORD_ABILITY_ID) - 1);
        expect(player.abilities.indexOf(CHARGE_MACE_ABILITY_ID)).toBe(player.abilities.indexOf(CREATE_MACE_ABILITY_ID) - 1);
        expect(player.abilityRuntime[CREATE_SWORD_ABILITY_ID]?.active).toBe(false);
        expect(player.abilityRuntime[CREATE_MACE_ABILITY_ID]?.active).toBe(false);
        expect(player.abilityRuntime[IMPROVISED_SWORD_ABILITY_ID]?.currentUses).toBe(IMPROVISED_SWORD_MAX_USES);
        expect(player.abilityRuntime[CHARGE_MACE_ABILITY_ID]?.currentUses).toBe(CHARGE_MACE_MAX_USES);
        expect(IMPROVISED_SWORD_MAX_USES).toBe(3);
        expect(CHARGE_MACE_MAX_USES).toBe(3);
    });

    it('Recharge Sword, Recharge Mace and Create Shield cost Heat and no Charge; Heat dissipates before Charge recovers', () => {
        expect(CreateSwordAbility.name).toBe('Recharge Sword');
        expect(CreateMaceAbility_1005.name).toBe('Recharge Mace');
        for (const ability of [CreateSwordAbility, CreateMaceAbility_1005, CreateShieldAbility_1008]) {
            expect(ability.resourceCosts).toEqual([{ resourceId: 'heat', amount: ARMORY_CREATE_HEAT_COST }]);
        }
        const { engine } = armoryBattle();
        const player = engine.units[0]!;
        const charge = player.getResource('charge')!;
        const heat = player.getResource('heat')!;
        expect(heat.current).toBe(0);
        expect(heat.reservesFrom).toBe(charge);
        outOfAmmo(engine, player, ARMORY_SWORD_WEAPON_ID);
        charge.current = CHARGE_MAX;
        executeUnitAbility(player, CreateSwordAbility, [], engine);
        // A full bar: the Heat takes a slot, so Charge drops to its lowered max at once.
        expect(charge.current).toBe(CHARGE_MAX - ARMORY_CREATE_HEAT_COST);
        expect(heat.current).toBe(ARMORY_CREATE_HEAT_COST);
        expect(charge.capacity).toBe(CHARGE_MAX - ARMORY_CREATE_HEAT_COST);
        // Heat dissipates first, so Charge's recovery fills the slot it frees.
        engine.roundNumber = 2;
        player.onRoundStart(2, engine);
        expect(heat.current).toBe(0);
        expect(charge.current).toBe(CHARGE_MAX);
    });

    it('Charge Sword and Charge Mace strike exactly like Swing Sword and Swing Mace', () => {
        const strikeOf = (ability: typeof ImprovisedSwordAbility) => ({
            lunge: ability.lunge,
            aiSettings: ability.aiSettings,
            prefireTime: ability.prefireTime,
            windupMovement: ability.windupMovement,
            windupMovementUntil: ability.windupMovementUntil,
            abilityEvents: ability.abilityEvents,
            timings: ability.abilityTimings.filter(isAbilityTimingInterval).map((t) => ({
                start: t.start,
                end: t.end,
                phase: t.abilityPhase,
                hitbox: t.targetDef && 'hitbox' in t.targetDef ? t.targetDef.hitbox : undefined,
            })),
        });
        expect(strikeOf(ImprovisedSwordAbility)).toEqual(strikeOf(SwingSwordAbility));
        expect(strikeOf(ChargeMaceAbility_1006)).toEqual(strikeOf(SwingBatAbility_0115));
        expect(IMPROVISED_SWORD_DAMAGE).toBe(SWING_SWORD_DAMAGE);
    });

    it('Deploy Turret is its own research node after the core', () => {
        const node = armoryTree.nodes.find((entry) => entry.id === ARMORY_NODE_DEPLOY_TURRET);
        expect(node?.effects).toEqual([{ type: 'addCard', cardId: DEPLOY_TURRET_ABILITY_ID }]);
        expect(node?.prereqNodeIds).toEqual([ARMORY_NODE_CORE]);
        const { engine } = turretBattle();
        expect(engine.units[0]!.abilities).toContain(DEPLOY_TURRET_ABILITY_ID);
    });

    it('walks at a penalty while the swords are forming', () => {
        const { engine } = armoryBattle();
        const player = engine.units[0]!;
        outOfAmmo(engine, player, ARMORY_SWORD_WEAPON_ID);
        executeUnitAbility(player, CreateSwordAbility, [], engine);
        expect(getUnitEffectiveSpeed(player, engine.gameTime)).toBeCloseTo(player.speed * CREATE_SWORD_MOVE_MULT);
        player.setMovement([{ col: 9, row: 5 }], undefined, engine.gameTick);
        const originX = player.x;
        const ticks = 12;
        stepTicks(engine, ticks);
        const traveled = player.x - originX;
        const fullSpeedDistance = player.speed * ticks * FIXED_DT;
        expect(traveled).toBeGreaterThan(0);
        expect(traveled).toBeLessThan(fullSpeedDistance);
    });

    it('reloads with Create Sword: Charge Sword toggles to Throw Sword, each slash drops a token, the last discards it', () => {
        const { engine } = armoryBattle();
        const player = engine.units[0]!;
        const weaponId = swordItem.cardsToAdd[0]!;
        outOfAmmo(engine, player, ARMORY_SWORD_WEAPON_ID);
        expect(player.abilities).not.toContain(IMPROVISED_SWORD_ABILITY_ID);
        expect(player.abilityRuntime[CREATE_SWORD_ABILITY_ID]?.active).not.toBe(false);
        const defaultModes: string[] = [];
        engine.eventBus.on('ability_bar_changed', (event) => {
            if (event.defaultModeAbilityId) defaultModes.push(event.defaultModeAbilityId);
        });
        executeUnitAbility(player, CreateSwordAbility, [], engine);
        step(engine, CREATE_SWORD_CAST_DURATION + FIXED_DT);
        expect(defaultModes).toContain(IMPROVISED_SWORD_ABILITY_ID);
        expect(ImprovisedSwordAbility.abilityModes?.defaultMode).toBe(HELD_WEAPON_MODE_STRIKE);
        expect(ImprovisedSwordAbility.abilityModes?.modes[0]).toBe(HELD_WEAPON_MODE_STRIKE);
        expect(holds(player, ARMORY_SWORD_WEAPON_ID)).toBe(true);
        // The mace stayed reloaded through the sword's conjure.
        expect(holds(player, ARMORY_MACE_WEAPON_ID)).toBe(true);
        const createAt = player.abilities.indexOf(CREATE_SWORD_ABILITY_ID);
        expect(player.abilities.indexOf(IMPROVISED_SWORD_ABILITY_ID)).toBe(createAt - 1);
        expect(player.abilities).not.toContain(THROW_SWORD_ABILITY_ID);
        expect(player.abilityRuntime[CREATE_SWORD_ABILITY_ID]?.active).toBe(false);
        expect(player.abilityRuntime[weaponId]?.active).not.toBe(false);
        expect(ImprovisedSwordAbility.abilityModes?.modeAbilityIds?.[HELD_WEAPON_MODE_SPECIAL]).toBe(THROW_SWORD_ABILITY_ID);
        expect(player.abilityRuntime[IMPROVISED_SWORD_ABILITY_ID]?.currentUses).toBe(IMPROVISED_SWORD_MAX_USES);
        expect(player.abilityRuntime[THROW_SWORD_ABILITY_ID]?.currentUses).toBe(IMPROVISED_SWORD_MAX_USES);

        // Every slash but the last drops a token and keeps the sword in hand.
        for (let slash = 1; slash < IMPROVISED_SWORD_MAX_USES; slash++) {
            engine.waitingForOrders = null;
            executeUnitAbility(player, ImprovisedSwordAbility, [AIM], engine);
            step(engine, IMPROVISED_SWORD_COOLDOWN_END + FIXED_DT);
            expect(holds(player, ARMORY_SWORD_WEAPON_ID)).toBe(true);
            expect(engine.state.fieldObjects.droppedWeapons).toHaveLength(slash);
            expect(player.abilityRuntime[THROW_SWORD_ABILITY_ID]?.currentUses).toBe(IMPROVISED_SWORD_MAX_USES - slash);
        }

        engine.waitingForOrders = null;
        executeUnitAbility(player, ImprovisedSwordAbility, [AIM], engine);
        const ticksBeforeImpact = Math.floor(IMPROVISED_SWORD_IMPACT_TIME / FIXED_DT);
        stepTicks(engine, ticksBeforeImpact);
        expect(holds(player, ARMORY_SWORD_WEAPON_ID)).toBe(true);
        expect(engine.state.fieldObjects.droppedWeapons).toHaveLength(IMPROVISED_SWORD_MAX_USES - 1);
        stepTicks(engine, 2);
        // The last slash discards the sword: one more token, not two.
        expect(holds(player, ARMORY_SWORD_WEAPON_ID)).toBe(false);
        expect(player.abilities).not.toContain(IMPROVISED_SWORD_ABILITY_ID);
        expect(player.abilityRuntime[swordItem.cardsToAdd[0]!]?.active).not.toBe(false);
        expect(engine.state.fieldObjects.droppedWeapons).toHaveLength(IMPROVISED_SWORD_MAX_USES);
        const tosses = engine.state.effectManager.effects.filter(
            (effect) => effect.effectType === WEAPON_DISCARD_ARC_EFFECT_TYPE,
        );
        const toss = tosses[tosses.length - 1];
        expect(toss?.pauseBehaviour).toBe('continue');
        expect(toss?.active).toBe(true);
        const dropped = engine.state.fieldObjects.droppedWeapons[IMPROVISED_SWORD_MAX_USES - 1]!;
        const travel = Math.hypot(dropped.x - player.x, dropped.y - player.y);
        expect(travel).toBeCloseTo(DROPPED_WEAPON_ARC_DISTANCE, 0);

        const keptIds = engine.state.fieldObjects.droppedWeapons.map((weapon) => weapon.id);
        step(engine, ROUND_DURATION * 3);
        expect(engine.state.fieldObjects.droppedWeapons.map((weapon) => weapon.id)).toEqual(keptIds);

        const saved = engine.toJSON();
        const restored = GameEngine.fromJSON(saved, TINY_BATTLE_PLAYER_ID, engine.terrainManager);
        expect(restored.state.fieldObjects.droppedWeapons.map((weapon) => weapon.id)).toEqual(keptIds);
        expect(restored.state.fieldObjects.droppedWeapons[IMPROVISED_SWORD_MAX_USES - 1]?.facing).toBe(dropped.facing);
        const restoredPlayer = restored.getLocalPlayerUnit()!;
        expect(restoredPlayer.heldConjuredWeapons.map((held) => held.defId)).toEqual([ARMORY_MACE_WEAPON_ID]);
        restored.destroy();
    });

    it('Throw Sword spends one of Charge Sword\'s uses, leaves no token, and the sword stays', () => {
        const { engine } = armoryBattle();
        const player = engine.units[0]!;
        executeUnitAbility(player, ThrowSwordAbility, [AIM], engine);
        // The secondary attack spends from the basic attack's pool, so both show the same pips.
        expect(player.abilityRuntime[IMPROVISED_SWORD_ABILITY_ID]?.currentUses).toBe(IMPROVISED_SWORD_MAX_USES - 1);
        expect(player.abilityRuntime[THROW_SWORD_ABILITY_ID]?.currentUses).toBe(IMPROVISED_SWORD_MAX_USES - 1);
        let threwSwordSprite = false;
        const spawned = countSpawnedProjectiles(engine, THROW_SWORD_COOLDOWN_END + 0.6, () => {
            for (const projectile of engine.projectiles) {
                if (projectile.sourceAbilityId !== THROW_SWORD_ABILITY_ID) continue;
                const frames = projectile.spriteConfig?.sprite;
                threwSwordSprite = projectile.projectileType === 'sprite_projectile'
                    && frames != null
                    && 'frameFiles' in frames
                    && frames.frameFiles[0] === swordProjectileUrl;
            }
        });
        expect(spawned).toBe(1);
        expect(threwSwordSprite).toBe(true);
        expect(engine.state.fieldObjects.droppedWeapons).toHaveLength(0);
        expect(holds(player, ARMORY_SWORD_WEAPON_ID)).toBe(true);
        expect(player.abilities).toContain(IMPROVISED_SWORD_ABILITY_ID);
        expect(player.abilityRuntime[CREATE_SWORD_ABILITY_ID]?.active).toBe(false);
    });

    it('throwing the last use puts the sword away with no token, even when it hits', () => {
        const { engine } = armoryBattle();
        const player = engine.units[0]!;
        const dummy = placeTargetDummy(engine, AIM_POINT);
        player.abilityRuntime[IMPROVISED_SWORD_ABILITY_ID]!.currentUses = 1;
        executeUnitAbility(player, ThrowSwordAbility, [AIM], engine);
        step(engine, THROW_SWORD_COOLDOWN_END + 0.6);
        expect(dummy.maxHp - dummy.hp).toBe(THROW_SWORD_DAMAGE);
        expect(engine.state.fieldObjects.droppedWeapons).toHaveLength(0);
        expect(holds(player, ARMORY_SWORD_WEAPON_ID)).toBe(false);
        expect(player.abilities).not.toContain(IMPROVISED_SWORD_ABILITY_ID);
        expect(player.abilityRuntime[CREATE_SWORD_ABILITY_ID]?.active).not.toBe(false);
        // The mace is a separate weapon and stays reloaded.
        expect(holds(player, ARMORY_MACE_WEAPON_ID)).toBe(true);
    });

    it('keeps the place ring up and rejects ground outside it or on a blocked tile', () => {
        const { engine } = armoryBattle();
        const player = engine.units[0]!;
        dropTurretWeapons(engine, player);
        const select = placeSelect();
        expect(select.clampPixelToRange).toBe(false);

        const outside = { x: player.x + TURRET_PLACE_RANGE + CELL_SIZE, y: player.y };
        expect(validateTurretPlacement({
            caster: player,
            engine,
            pick: { type: 'pixel', position: outside },
        })).toBe(false);

        const insideTiles = 2;
        const inside = { x: player.x + insideTiles * CELL_SIZE, y: player.y };
        expect(validateTurretPlacement({
            caster: player,
            engine,
            pick: { type: 'pixel', position: inside },
        })).toBe(true);
        const terrain = engine.terrainManager;
        if (!terrain) throw new Error('armory battle has no terrain');
        const blocked = terrain.grid.worldToGrid(inside.x, inside.y);
        terrain.grid.set(blocked.col, blocked.row, TerrainType.Impassable);
        expect(validateTurretPlacement({
            caster: player,
            engine,
            pick: { type: 'pixel', position: inside },
        })).toBe(false);

        const { gr, circles } = previewRecorder();
        const caster = { x: player.x, y: player.y };
        select.hitbox.renderInvalidPreview(gr, caster, outside);
        expect(circles).toEqual([{ x: player.x, y: player.y, r: TURRET_PLACE_RANGE }]);
        circles.length = 0;
        select.hitbox.renderTargetingPreview(gr, caster, inside, []);
        expect(circles).toEqual([
            { x: player.x, y: player.y, r: TURRET_PLACE_RANGE },
            { x: inside.x, y: inside.y, r: TURRET_BODY_RADIUS },
        ]);
    });

    it('costs no Charge, but needs the weapons in reach, and says so while placing', () => {
        const { engine } = armoryBattle();
        const player = engine.units[0]!;
        const inside = { x: player.x + 2 * CELL_SIZE, y: player.y };
        const pick = { caster: player, engine, pick: { type: 'pixel' as const, position: inside } };
        expect(DeployTurretAbility.resourceCost).toBeNull();
        expect(placeSelect().label).toContain(String(ARMORY_DEPLOYABLE_WEAPON_COST));
        expect(DeployTurretAbility.getTooltipText().join(' ')).toMatch(/consumes .?4.? dropped weapons/);

        dropTurretWeapons(engine, player, ARMORY_DEPLOYABLE_WEAPON_COST - 1);
        expect(validateTurretPlacement(pick)).toBe(false);
        const labels: Array<{ text: string; x: number; y: number; color: number }> = [];
        const labelGr: IAbilityPreviewGraphics = {
            clear(): void {},
            moveTo(): void {},
            lineTo(): void {},
            circle(): void {},
            fill(): void {},
            stroke(): void {},
            label(text, x, y, color): void { labels.push({ text, x, y, color }); },
        };
        const aim = { x: player.x + CELL_SIZE, y: player.y };
        DeployTurretAbility.renderInvalidSelectCaption!(labelGr, player, aim, engine, placeSelect());
        expect(labels).toEqual([{
            text: `${ARMORY_DEPLOYABLE_WEAPON_COST - 1}/${ARMORY_DEPLOYABLE_WEAPON_COST} ${SCRAP_WORD}`,
            x: aim.x,
            y: aim.y + INVALID_PICK_CROSS_HALF_SIZE + SCRAP_LABEL_GAP_PX,
            color: DROPPED_WEAPON_SHORT_COLOR,
        }]);
        labels.length = 0;
        DeployTurretAbility.renderInvalidSelectCaption!(labelGr, player, aim, engine, { label: TURRET_AIM_LABEL });
        expect(labels).toEqual([]);
        // An ally's weapon, or one out of reach, does not count.
        placeToken(engine, player, DROPPED_WEAPON_KIND_SWORD, { x: player.x, y: player.y + CELL_SIZE }, 'ally');
        placeToken(engine, player, DROPPED_WEAPON_KIND_SWORD, { x: player.x + TURRET_PLACE_RANGE + CELL_SIZE, y: player.y });
        expect(validateTurretPlacement(pick)).toBe(false);
        const { gr, circles } = previewRecorder();
        DeployTurretAbility.renderSelectTargetPreviewExtras!(gr, player, engine);
        expect(circles).toContainEqual({ x: player.x, y: player.y, r: TURRET_PLACE_RANGE });

        placeToken(engine, player, DROPPED_WEAPON_KIND_MACE, { x: player.x, y: player.y - CELL_SIZE });
        expect(validateTurretPlacement(pick)).toBe(true);
        DeployTurretAbility.renderInvalidSelectCaption!(labelGr, player, aim, engine, placeSelect());
        expect(labels).toEqual([]);
    });

    it('flies a folded turret on the simulation clock and leaves the sentry when it arrives', () => {
        const { engine } = armoryBattle();
        const player = engine.units[0]!;
        const paid = dropTurretWeapons(engine, player);
        const place = { x: player.x + TURRET_PLACE_RANGE, y: player.y };
        const aim = { x: place.x, y: place.y + CELL_SIZE };
        const facing = Math.atan2(aim.y - place.y, aim.x - place.x);
        executeUnitAbility(player, DeployTurretAbility, [
            { type: 'pixel', position: place },
            { type: 'pixel', position: aim },
        ], engine);
        const aimTiming = DeployTurretAbility.abilityTimings[1];
        if (!aimTiming || !isAbilityTimingInterval(aimTiming) || !aimTiming.targetDef || !isSelectTargetDef(aimTiming.targetDef)) {
            throw new Error('Deploy Turret facing select is missing');
        }
        expect(aimTiming.targetDef.chainImmediately).toBe(true);

        step(engine, TURRET_AIM_WINDOW_END);
        const delivery = engine.projectiles.find((projectile) => projectile.projectileType === DEPLOYABLE_DELIVERY_PROJECTILE_TYPE);
        expect(delivery).toBeDefined();
        expect(delivery!.passThroughEnemies).toBe(true);
        expect(delivery!.rotationSpeed).toBe(TURRET_DEPLOY_SPIN_DEGREES_PER_SEC);
        expect(delivery!.maxDistance).toBeCloseTo(TURRET_PLACE_RANGE);
        expect(delivery!.velocityX).toBeCloseTo(TURRET_DEPLOY_SPEED);
        expect(engine.state.fieldObjects.placedDeployables).toHaveLength(0);
        for (const id of paid) expect(tokenIds(engine)).not.toContain(id);

        step(engine, TURRET_FLIGHT_DURATION);
        expect(engine.projectiles.some((projectile) => projectile.projectileType === DEPLOYABLE_DELIVERY_PROJECTILE_TYPE)).toBe(false);
        expect(engine.state.fieldObjects.placedDeployables).toHaveLength(1);
        const sentry = engine.state.fieldObjects.placedDeployables[0]!;
        expect(sentry.x).toBeCloseTo(place.x);
        expect(sentry.y).toBeCloseTo(place.y);
        expect(sentry.facing).toBeCloseTo(facing);
        expect(sentry.chargesRemaining).toBe(TURRET_SHOT_COUNT);

        step(engine, TURRET_OPEN_DURATION);
        expect(engine.state.fieldObjects.placedDeployables).toHaveLength(1);
        expect(engine.state.fieldObjects.placedDeployables[0]!.chargesRemaining).toBe(TURRET_SHOT_COUNT);
    });

    it('spawns the sentry from a live order after the caster clock is already running', () => {
        const { engine } = armoryBattle();
        const player = engine.units[0]!;
        dropTurretWeapons(engine, player);
        // Cast starts once local time has been stepped twice. The next addition rounds high
        // ((t + dt) - t > dt), so the place window's previous sample is a hair inside the window.
        const clockStepsBeforeOrder = 1;
        stepTicks(engine, clockStepsBeforeOrder);
        expect(player.localClockActive).toBe(true);
        expect(player.localTime).toBeGreaterThan(0);

        const place = { x: player.x + TURRET_PLACE_RANGE * 0.7, y: player.y - CELL_SIZE * 0.4 };
        const aim = { x: place.x + CELL_SIZE * 2, y: place.y - CELL_SIZE };
        const placeTarget: ResolvedTarget = { type: 'pixel', position: place };
        const aimTarget: ResolvedTarget = { type: 'pixel', position: aim };
        engine.state.orderMgr.queueOrder(engine.gameTick + 1, {
            unitId: player.id,
            abilityId: DEPLOY_TURRET_ABILITY_ID,
            targets: [placeTarget, aimTarget],
            targetsByLabel: {
                [TURRET_PLACE_LABEL]: { type: 'pixel', position: { x: place.x, y: place.y } },
                [TURRET_AIM_LABEL]: { type: 'pixel', position: { x: aim.x, y: aim.y } },
            },
            endTurn: true,
        });

        step(engine, TURRET_AIM_WINDOW_END + FIXED_DT);
        const active = player.activeAbilities.find((entry) => entry.abilityId === DEPLOY_TURRET_ABILITY_ID);
        const payload = active?.castPayload as { place?: { x: number; y: number }; aim?: { x: number; y: number } } | undefined;
        expect(payload?.place).toEqual(place);
        expect(payload?.aim).toEqual(aim);
        expect(engine.projectiles.some((projectile) => projectile.projectileType === DEPLOYABLE_DELIVERY_PROJECTILE_TYPE)).toBe(true);

        step(engine, TURRET_FLIGHT_DURATION);
        expect(engine.state.fieldObjects.placedDeployables).toHaveLength(1);
        expect(engine.state.fieldObjects.placedDeployables[0]!.x).toBeCloseTo(place.x);
        expect(engine.state.fieldObjects.placedDeployables[0]!.y).toBeCloseTo(place.y);
    });

    it('draws the turret footprint on the chosen tile while aiming', () => {
        const { gr, circles } = previewRecorder();
        const place = { x: PLAYER.x + CELL_SIZE, y: PLAYER.y };
        DeployTurretAbility.renderTargetingPreviewSelectedTargets!(
            gr,
            { x: PLAYER.x, y: PLAYER.y } as Unit,
            [{ type: 'pixel', position: place }],
            { x: place.x + CELL_SIZE, y: place.y },
            [],
        );
        expect(circles).toContainEqual({ x: place.x, y: place.y, r: TURRET_BODY_RADIUS });
    });

    it('fires at an enemy whose body is in the cone, spends an empty cone, and then removes the sentry', () => {
        const { engine } = armoryBattle();
        const player = engine.units[0]!;
        const aimDistance = TURRET_SHOT_RANGE / 2;
        const dummy = placeTargetDummy(engine, { x: PLAYER.x, y: PLAYER.y });
        const bodyPad = Math.atan2(dummy.radius, aimDistance);
        const outsideCenterFraction = 0.5;
        const aimAngle = TURRET_CONE_HALF_ANGLE_RAD + bodyPad * outsideCenterFraction;
        dummy.x = PLAYER.x + Math.cos(aimAngle) * aimDistance;
        dummy.y = PLAYER.y + Math.sin(aimAngle) * aimDistance;
        expect(pointInCone(
            PLAYER.x,
            PLAYER.y,
            dummy.x,
            dummy.y,
            1,
            0,
            0,
            TURRET_SHOT_RANGE,
            TURRET_CONE_HALF_ANGLE_RAD,
        )).toBe(false);
        placeTargetDummy(engine, { x: PLAYER.x, y: PLAYER.y + TURRET_SHOT_RANGE }, 'wide');
        engine.state.fieldObjects.spawnDeployable(engine, {
            defId: ARMORY_TURRET_DEF_ID,
            x: PLAYER.x,
            y: PLAYER.y,
            facing: 0,
            teamId: player.teamId,
            ownerUnitId: player.id,
            abilityId: DEPLOY_TURRET_ABILITY_ID,
        });
        const seen = new Set(engine.projectiles.map((projectile) => projectile.id));
        let firstShot: (typeof engine.projectiles)[number] | null = null;
        step(engine, TURRET_FIRST_SHOT_DELAY + FIXED_DT, () => {
            for (const projectile of engine.projectiles) {
                if (seen.has(projectile.id) || firstShot) continue;
                seen.add(projectile.id);
                firstShot = projectile;
            }
        });
        expect(firstShot).not.toBeNull();
        const shotAngle = Math.atan2(firstShot!.velocityY, firstShot!.velocityX);
        expect(shotAngle).toBeCloseTo(aimAngle, 5);
        expect(firstShot!.projectileType).toBe('sprite_projectile');
        expect(firstShot!.radius).toBe(TURRET_SHOT_HIT_RADIUS);
        expect(firstShot!.spriteConfig?.trail?.effectType).toBe('BulletTrail');
        const sprite = firstShot!.spriteConfig?.sprite;
        expect(sprite && 'scale' in sprite ? sprite.scale : undefined).toBe(TURRET_SHOT_SPRITE_SCALE);
        expect(engine.state.fieldObjects.placedDeployables[0]?.chargesRemaining).toBe(TURRET_SHOT_COUNT - 1);
        expect(engine.state.fieldObjects.placedDeployables[0]?.animation?.request).toEqual(DeployTurretAbility.animation);
        expect(engine.state.fieldObjects.placedDeployables[0]?.animation?.startedAtGameTime).toBeGreaterThanOrEqual(TURRET_FIRST_SHOT_DELAY);

        const empty = buildTinyBattleEngine({
            gridW: 12,
            gridH: 12,
            localPlayerId: TINY_BATTLE_PLAYER_ID,
        });
        const placed = placePlayerFromLoadout(empty, {
            playerId: TINY_BATTLE_PLAYER_ID,
            world: PLAYER,
            equipment: [CORE_ITEM_IDS.BasicCore, swordItem.id],
            researchTrees: { [ARMORY_TREE_ID]: [ARMORY_NODE_CORE] },
        });
        empty.state.fieldObjects.spawnDeployable(empty, {
            defId: ARMORY_TURRET_DEF_ID,
            x: PLAYER.x,
            y: PLAYER.y,
            facing: 0,
            teamId: placed.player.teamId,
            ownerUnitId: placed.player.id,
            abilityId: DEPLOY_TURRET_ABILITY_ID,
        });
        const emptySeen = new Set(empty.projectiles.map((projectile) => projectile.id));
        let spawned = 0;
        let facingShot: { velocityX: number; velocityY: number } | null = null;
        step(empty, TURRET_LIFETIME + FIXED_DT, () => {
            for (const projectile of empty.projectiles) {
                if (emptySeen.has(projectile.id)) continue;
                emptySeen.add(projectile.id);
                spawned += 1;
                facingShot ??= projectile;
            }
        });
        expect(spawned).toBe(TURRET_SHOT_COUNT);
        expect(facingShot).not.toBeNull();
        expect(facingShot!.velocityX).toBeGreaterThan(Math.abs(facingShot!.velocityY));
        expect(empty.state.fieldObjects.placedDeployables).toHaveLength(0);
    });

    it('draws a throw line clamped to throw range', () => {
        const lines: Array<{ x0: number; y0: number; x1: number; y1: number }> = [];
        let cursor = { x: 0, y: 0 };
        const gr = {
            clear(): void {},
            moveTo(x: number, y: number): void { cursor = { x, y }; },
            lineTo(x: number, y: number): void { lines.push({ x0: cursor.x, y0: cursor.y, x1: x, y1: y }); },
            circle(): void {},
            fill(): void {},
            stroke(): void {},
        };
        const caster = { x: 10, y: 20 } as Unit;
        ThrowSwordAbility.renderTargetingPreviewSelectedTargets!(
            gr,
            caster,
            [],
            { x: caster.x + THROW_RANGE * 2, y: caster.y },
            [],
        );
        expect(lines).toEqual([{ x0: caster.x, y0: caster.y, x1: caster.x + THROW_RANGE, y1: caster.y }]);
    });
});

function maceBattle(): { engine: GameEngine } {
    const engine = buildTinyBattleEngine({
        gridW: 20,
        gridH: 20,
        localPlayerId: TINY_BATTLE_PLAYER_ID,
    });
    placePlayerFromLoadout(engine, {
        playerId: TINY_BATTLE_PLAYER_ID,
        world: PLAYER,
        equipment: [CORE_ITEM_IDS.BasicCore, swordItem.id],
        researchTrees: { [ARMORY_TREE_ID]: [ARMORY_NODE_CORE] },
    });
    engine.waitingForOrders = null;
    engine.isPaused = false;
    return { engine };
}

describe('Create Mace', () => {
    it('uses the quench mace and is granted by Armory Core', () => {
        expect(CreateMaceAbility_1005.image).toBe(ChargeMaceAbility_1006.image);
        expect(WhirlAbility_1007.image).toBe(whirlSvg);
        expect(WhirlAbility_1007.image).toContain(ARMORY_PRIMARY_COLOR);
        expect(WhirlAbility_1007.image).toContain(ARMORY_SECONDARY_COLOR);
        expect(CreateMaceAbility_1005.image).toContain(ARMORY_PRIMARY_COLOR);
        expect(CreateMaceAbility_1005.image).toContain(ARMORY_SECONDARY_COLOR);
        expect(CreateMaceAbility_1005.image).toContain(ARMORY_PRIMARY_SHADE_COLOR);
        expect(CreateMaceAbility_1005.name).toBe('Recharge Mace');
        expect(ChargeMaceAbility_1006.name).toBe('Charge Mace');
        expect(WhirlAbility_1007.name).toBe('Whirl');
        const core = armoryTree.nodes.find((entry) => entry.id === ARMORY_NODE_CORE);
        expect(core?.effects).toContainEqual({ type: 'addCard', cardId: CREATE_SWORD_ABILITY_ID });
        expect(core?.effects).toContainEqual({ type: 'addCard', cardId: CREATE_MACE_ABILITY_ID });
        expect(core?.effects).not.toContainEqual({ type: 'addCard', cardId: DEPLOY_TURRET_ABILITY_ID });

        const { engine } = maceBattle();
        const player = engine.units[0]!;
        expect(player.abilities).toContain(CREATE_MACE_ABILITY_ID);
    });

    it('swings like a mace, then Whirl stuns adjacent enemies, spends a use and drops nothing', () => {
        const { engine } = maceBattle();
        const player = engine.units[0]!;
        outOfAmmo(engine, player, ARMORY_MACE_WEAPON_ID);
        const chargeBefore = player.getResource('charge')?.current ?? 0;
        executeUnitAbility(player, CreateMaceAbility_1005, [], engine);
        const orbit = engine.state.effectManager.effects.find(
            (effect) => effect.effectData?.weaponKind === DROPPED_WEAPON_KIND_MACE,
        );
        expect(orbit).toBeDefined();
        expect(player.getResource('charge')?.current).toBe(Math.min(chargeBefore, CHARGE_MAX - ARMORY_CREATE_HEAT_COST));
        step(engine, CREATE_SWORD_CAST_DURATION + FIXED_DT);
        expect(holds(player, ARMORY_MACE_WEAPON_ID)).toBe(true);
        const createAt = player.abilities.indexOf(CREATE_MACE_ABILITY_ID);
        expect(player.abilities.indexOf(CHARGE_MACE_ABILITY_ID)).toBe(createAt - 1);
        expect(player.abilities).not.toContain(WHIRL_ABILITY_ID);
        expect(player.abilityRuntime[CREATE_MACE_ABILITY_ID]?.active).toBe(false);
        expect(player.abilityRuntime[swordItem.cardsToAdd[0]!]?.active).not.toBe(false);
        expect(ChargeMaceAbility_1006.abilityModes?.defaultMode).toBe(HELD_WEAPON_MODE_STRIKE);
        expect(ChargeMaceAbility_1006.abilityModes?.modes[0]).toBe(HELD_WEAPON_MODE_STRIKE);
        expect(ChargeMaceAbility_1006.abilityModes?.modeAbilityIds?.[HELD_WEAPON_MODE_SPECIAL]).toBe(WHIRL_ABILITY_ID);
        expect(player.abilityRuntime[CHARGE_MACE_ABILITY_ID]?.currentUses).toBe(CHARGE_MACE_MAX_USES);
        const swingTiming = ChargeMaceAbility_1006.abilityTimings.find((entry) => isAbilityTimingInterval(entry) && entry.id === 'hit');
        const swingDef = swingTiming && isAbilityTimingInterval(swingTiming) ? swingTiming.targetDef : undefined;
        if (!swingDef || !isSelectTargetDef(swingDef)) {
            throw new Error('Charge Mace hit select is missing');
        }
        expect(swingDef.hitbox).toBe(SWING_BAT_HITBOX);

        const swingDummy = placeTargetDummy(engine, { x: PLAYER.x + SWING_BAT_HITBOX.maxRange, y: PLAYER.y }, 'mace_swing');
        const swingHp = swingDummy.hp;
        engine.waitingForOrders = null;
        executeUnitAbility(player, ChargeMaceAbility_1006, [{ type: 'pixel', position: { x: swingDummy.x, y: swingDummy.y } }], engine);
        step(engine, CHARGE_MACE_IMPACT_TIME + FIXED_DT);
        expect(swingDummy.hp).toBeLessThan(swingHp);
        expect(holds(player, ARMORY_MACE_WEAPON_ID)).toBe(true);
        // The swing (a basic attack) dropped a token.
        expect(engine.state.fieldObjects.droppedWeapons).toHaveLength(1);

        const whirlHit = WhirlAbility_1007.abilityTimings.find((entry) => isAbilityTimingInterval(entry) && entry.id === 'hit');
        const whirlDef = whirlHit && isAbilityTimingInterval(whirlHit) ? whirlHit.targetDef : undefined;
        if (!whirlHit || !isAbilityTimingInterval(whirlHit) || !whirlDef || !isSelectTargetDef(whirlDef)) {
            throw new Error('Whirl hit select is missing');
        }
        expect(whirlHit.start).toBe(SWING_BAT_WINDUP_END);
        expect(whirlDef.label).toBe(WHIRL_TARGET_LABEL);
        expect(whirlDef.confirmAtCaster).toBe(true);
        expect(whirlDef.hitbox.maxRange).toBe(MACE_WHIRL_OUTER_RADIUS);
        expect(findPreviewDeferredSelectLabel(WhirlAbility_1007, player, engine)).toBeNull();

        const inner = player.radius + MACE_WHIRL_INNER_CLEARANCE;
        const adjacentDistance = (inner + MACE_WHIRL_OUTER_RADIUS) / 2;
        const adjacent = Array.from({ length: MACE_WHIRL_MAX_TARGETS + 1 }, (_, index) => {
            const angle = (index / (MACE_WHIRL_MAX_TARGETS + 1)) * Math.PI * 2;
            return placeTargetDummy(engine, {
                x: player.x + Math.cos(angle) * adjacentDistance,
                y: player.y + Math.sin(angle) * adjacentDistance,
            }, `mace_adj_${index}`);
        });
        const holeDistance = MACE_WHIRL_INNER_CLEARANCE / 2;
        const hole = placeTargetDummy(engine, { x: player.x + holeDistance, y: player.y }, 'mace_hole');
        expect(holeDistance + hole.radius).toBeLessThanOrEqual(inner);
        const far = placeTargetDummy(engine, { x: player.x + CELL_SIZE * 4, y: player.y }, 'mace_far');
        const clickAway = { x: player.x + CELL_SIZE * 3, y: player.y };
        const confirmed = resolveItsSelectTargetForClick(
            WhirlAbility_1007,
            player,
            whirlDef,
            clickAway,
            clickAway,
            {},
            engine,
        );
        expect(confirmed).not.toBeNull();
        const aimPixel = confirmed!.orderTargets[confirmed!.orderTargets.length - 1];
        expect(aimPixel).toEqual({ type: 'pixel', position: { x: player.x, y: player.y } });
        const locked = confirmed!.orderTargets.filter((target) => target.type === 'unit');
        expect(locked).toHaveLength(MACE_WHIRL_MAX_TARGETS);
        expect(locked.some((target) => target.unitId === hole.id)).toBe(false);
        engine.waitingForOrders = null;
        const hpBeforeWhirl = new Map([...adjacent, swingDummy].map((unit) => [unit.id, unit.hp]));
        executeUnitAbility(player, WhirlAbility_1007, confirmed!.orderTargets, engine);
        step(engine, MACE_WHIRL_SWEEP_END + FIXED_DT * 2);
        // The sweep strikes the first five it reaches, which can include the dummy from the swing above.
        const struck = [...adjacent, swingDummy].filter((unit) => unit.hp < hpBeforeWhirl.get(unit.id)!);
        expect(struck).toHaveLength(MACE_WHIRL_MAX_TARGETS);
        for (const unit of struck) expect(unit.hasBuff('stunned')).toBe(true);
        expect(hole.hp).toBe(hole.maxHp);
        expect(far.hp).toBe(far.maxHp);
        // Whirl is the secondary attack: it spent the second of Charge Mace's three uses and dropped no token.
        expect(holds(player, ARMORY_MACE_WEAPON_ID)).toBe(true);
        expect(player.abilityRuntime[CHARGE_MACE_ABILITY_ID]?.currentUses).toBe(CHARGE_MACE_MAX_USES - 2);
        expect(player.abilityRuntime[WHIRL_ABILITY_ID]?.currentUses).toBe(CHARGE_MACE_MAX_USES - 2);
        // The one token is the first swing's, worn by the echo.
        expect(engine.state.fieldObjects.droppedWeapons.map((weapon) => weapon.durability)).toEqual([0.5]);
        expect(player.abilityRuntime[CREATE_MACE_ABILITY_ID]?.active).toBe(false);
    });

    it('Whirl on the last use puts the mace away without a token', () => {
        const { engine } = maceBattle();
        const player = engine.units[0]!;
        player.abilityRuntime[CHARGE_MACE_ABILITY_ID]!.currentUses = 1;
        executeUnitAbility(player, WhirlAbility_1007, [{ type: 'pixel', position: { x: player.x, y: player.y } }], engine);
        step(engine, MACE_WHIRL_SWEEP_END + FIXED_DT * 2);
        expect(holds(player, ARMORY_MACE_WEAPON_ID)).toBe(false);
        expect(engine.state.fieldObjects.droppedWeapons).toHaveLength(0);
        expect(player.abilities).toContain(CREATE_MACE_ABILITY_ID);
        expect(player.abilities).not.toContain(CHARGE_MACE_ABILITY_ID);
        expect(player.abilityRuntime[CREATE_MACE_ABILITY_ID]?.active).not.toBe(false);
    });

    it('Whirl cannot be used once Charge Mace is out of uses', () => {
        const { engine } = maceBattle();
        const player = engine.units[0]!;
        player.abilityRuntime[CHARGE_MACE_ABILITY_ID]!.currentUses = 0;
        expect(player.canUseAbility(WhirlAbility_1007)).toBe(false);
        expect(player.canUseAbility(ChargeMaceAbility_1006)).toBe(false);
    });
});

function shieldBattle(): { engine: GameEngine } {
    const engine = buildTinyBattleEngine({
        gridW: 20,
        gridH: 20,
        localPlayerId: TINY_BATTLE_PLAYER_ID,
    });
    placePlayerFromLoadout(engine, {
        playerId: TINY_BATTLE_PLAYER_ID,
        world: PLAYER,
        equipment: [CORE_ITEM_IDS.BasicCore, swordItem.id],
        researchTrees: { [ARMORY_TREE_ID]: [ARMORY_NODE_CORE, ARMORY_NODE_CREATE_SHIELD] },
    });
    engine.waitingForOrders = null;
    engine.isPaused = false;
    return { engine };
}

/** Step until Create Shield pauses at its interrupt, or throw if it never does. */
function advanceToShieldInterrupt(engine: GameEngine): void {
    const player = engine.units[0]!;
    const ticks = Math.ceil(CREATE_SHIELD_INTERRUPT_AT / FIXED_DT) + 4;
    for (let i = 0; i < ticks; i++) {
        if (player.activeAbilities.some((active) => active.conditionalCancelPaused && active.abilityId === CREATE_SHIELD_ABILITY_ID)) {
            return;
        }
        engine.waitingForOrders = null;
        (engine as unknown as { fixedUpdate(dt: number): void }).fixedUpdate(FIXED_DT);
    }
    throw new Error('Create Shield did not pause at its interrupt');
}

/** Pass the interrupt so the buckler stays up for the rest of the cast. */
function passShieldInterrupt(engine: GameEngine): void {
    const player = engine.units[0]!;
    engine.state.orderMgr.applyOrder({ unitId: player.id, abilityId: 'wait', targets: [], endTurn: true });
}

/** Raise the buckler toward {@link AIM_POINT}, pass the interrupt, and hold it once the block window closes. */
function conjureShield(engine: GameEngine): Unit {
    const player = engine.units[0]!;
    executeUnitAbility(player, CreateShieldAbility_1008, [AIM], engine);
    advanceToShieldInterrupt(engine);
    passShieldInterrupt(engine);
    step(engine, CREATE_SHIELD_CAST_DURATION - CREATE_SHIELD_INTERRUPT_AT + FIXED_DT);
    engine.waitingForOrders = null;
    return player;
}

function charge(unit: Unit): number {
    return unit.getResource('charge')?.current ?? 0;
}

describe('Create Shield', () => {
    it('draws a quench buckler and is granted by its own research node', () => {
        for (const image of [shieldSvg, shieldThrowSvg, ReleaseChargeAbility_1009.image]) {
            expect(image).toContain(ARMORY_PRIMARY_COLOR);
            expect(image).toContain(ARMORY_SECONDARY_COLOR);
            expect(image).toContain(ARMORY_PRIMARY_SHADE_COLOR);
        }
        expect(CreateShieldAbility_1008.image).toBe(shieldSvg);
        expect(ThrowShieldAbility_1010.image).toBe(shieldThrowSvg);
        expect(CreateShieldAbility_1008.name).toBe('Create Shield');
        expect(ReleaseChargeAbility_1009.name).toBe('Release Charge');
        expect(ThrowShieldAbility_1010.name).toBe('Throw Shield');
        expect(CREATE_SHIELD_CAST_DURATION).toBe(3);
        expect(CREATE_SHIELD_CONJURE_DURATION).toBe(1);
        expect(CREATE_SHIELD_INTERRUPT_AT).toBe(CREATE_SHIELD_CAST_DURATION / 2);
        const conjure = CreateShieldAbility_1008.abilityTimings.find((entry) => isAbilityTimingInterval(entry) && entry.id === 'conjure');
        const block = CreateShieldAbility_1008.abilityTimings.find((entry) => isAbilityTimingInterval(entry) && entry.id === 'juggernaut');
        const hold = CreateShieldAbility_1008.abilityTimings.find((entry) => isAbilityTimingInterval(entry) && entry.id === 'hold');
        if (!conjure || !isAbilityTimingInterval(conjure) || !block || !isAbilityTimingInterval(block) || !hold || !isAbilityTimingInterval(hold)) {
            throw new Error('Create Shield block windows are missing');
        }
        expect(conjure.end).toBe(CREATE_SHIELD_CONJURE_DURATION);
        expect(block.start).toBe(CREATE_SHIELD_CONJURE_DURATION);
        expect(block.end).toBe(CREATE_SHIELD_INTERRUPT_AT);
        expect(hold.start).toBe(CREATE_SHIELD_INTERRUPT_AT);
        expect(hold.end).toBe(CREATE_SHIELD_CAST_DURATION);
        expect(block.conditionalCancel?.abilityTagFilter).toBeUndefined();
        expect(CreateShieldAbility_1008.resourceCosts).toEqual([{ resourceId: 'heat', amount: ARMORY_CREATE_HEAT_COST }]);
        expect(ReleaseChargeAbility_1009.resourceCost).toEqual({ resourceId: 'charge', amount: ARMORY_ECHO_CHARGE_COST });
        expect(ThrowShieldAbility_1010.resourceCost).toBeNull();
        const node = armoryTree.nodes.find((entry) => entry.id === ARMORY_NODE_CREATE_SHIELD);
        expect(node?.effects).toEqual([{ type: 'addCard', cardId: CREATE_SHIELD_ABILITY_ID }]);
        expect(node?.prereqNodeIds).toEqual([ARMORY_NODE_CORE]);

        const { engine } = shieldBattle();
        expect(engine.units[0]!.abilities).toContain(CREATE_SHIELD_ABILITY_ID);
        expect(block.conditionalCancel?.condition({
            caster: engine.units[0]!,
            engine,
            targets: [],
            abilityId: CREATE_SHIELD_ABILITY_ID,
        })).toBe(true);
    });

    it('blocks, gains Charge once, orbits bucklers, then replaces itself with Release Charge', () => {
        const { engine } = shieldBattle();
        const player = engine.units[0]!;
        const attacker = placeTargetDummy(engine, { x: PLAYER.x + CELL_SIZE * 3, y: PLAYER.y }, 'shield_attacker');
        const chargeBefore = charge(player);
        executeUnitAbility(player, CreateShieldAbility_1008, [AIM], engine);
        const chargeCap = CHARGE_MAX - ARMORY_CREATE_HEAT_COST;
        expect(charge(player)).toBe(Math.min(chargeBefore, chargeCap));
        const orbit = engine.state.effectManager.effects.find(
            (effect) => effect.effectData?.weaponKind === DROPPED_WEAPON_KIND_SHIELD,
        );
        expect(orbit).toBeDefined();
        expect(orbit?.duration).toBe(CREATE_SHIELD_CONJURE_DURATION);

        const hp = player.hp;
        for (const offset of [0, 12]) {
            engine.addProjectile(new Projectile({
                x: attacker.x - offset,
                y: attacker.y,
                velocityX: -400,
                velocityY: 0,
                damage: 5,
                sourceTeamId: attacker.teamId,
                sourceUnitId: attacker.id,
                sourceAbilityId: 'throw_rock',
                maxDistance: CELL_SIZE * 4,
            }));
        }
        advanceToShieldInterrupt(engine);
        expect(player.hp).toBe(hp);
        expect(charge(player)).toBe(Math.min(chargeBefore + SHIELD_BLOCK_CHARGE_GRANT, chargeCap));
        expect(holds(player, ARMORY_SHIELD_WEAPON_ID)).toBe(true);
        expect(player.abilityRuntime[CREATE_SHIELD_ABILITY_ID]?.active).toBe(false);
        expect(player.activeAbilities.some((active) => active.conditionalCancelPaused)).toBe(true);

        passShieldInterrupt(engine);
        engine.addProjectile(new Projectile({
            x: attacker.x,
            y: attacker.y,
            velocityX: -400,
            velocityY: 0,
            damage: 5,
            sourceTeamId: attacker.teamId,
            sourceUnitId: attacker.id,
            sourceAbilityId: 'throw_rock',
            maxDistance: CELL_SIZE * 4,
        }));
        const stillBlocking = 0.5;
        step(engine, stillBlocking);
        expect(player.hp).toBe(hp);
        expect(holds(player, ARMORY_SHIELD_WEAPON_ID)).toBe(true);

        step(engine, CREATE_SHIELD_CAST_DURATION - CREATE_SHIELD_INTERRUPT_AT - stillBlocking + FIXED_DT);
        expect(holds(player, ARMORY_SHIELD_WEAPON_ID)).toBe(true);
        const createAt = player.abilities.indexOf(CREATE_SHIELD_ABILITY_ID);
        expect(player.abilities.indexOf(THROW_SHIELD_ABILITY_ID)).toBe(createAt - 1);
        expect(player.abilities).not.toContain(RELEASE_CHARGE_ABILITY_ID);
        expect(player.abilityRuntime[CREATE_SHIELD_ABILITY_ID]?.active).toBe(false);
        expect(player.abilityRuntime[swordItem.cardsToAdd[0]!]?.active).not.toBe(false);
        expect(ThrowShieldAbility_1010.abilityModes?.defaultMode).toBe(HELD_WEAPON_MODE_STRIKE);
        expect(ThrowShieldAbility_1010.abilityModes?.modes[0]).toBe(HELD_WEAPON_MODE_STRIKE);
        expect(ThrowShieldAbility_1010.abilityModes?.modeLabels?.[HELD_WEAPON_MODE_STRIKE]).toBe('Throw');
        expect(ThrowShieldAbility_1010.abilityModes?.modeLabels?.[HELD_WEAPON_MODE_SPECIAL]).toBe('Burst');
        expect(ThrowShieldAbility_1010.abilityModes?.modeAbilityIds?.[HELD_WEAPON_MODE_SPECIAL]).toBe(RELEASE_CHARGE_ABILITY_ID);
        expect(player.abilityRuntime[RELEASE_CHARGE_ABILITY_ID]?.currentUses).toBe(1);
        expect(player.abilityRuntime[THROW_SHIELD_ABILITY_ID]?.currentUses).toBe(1);
    });

    it('a wolf charge that hits the block goes into its cooldown instead of charging again', () => {
        const { engine } = shieldBattle();
        const player = engine.units[0]!;
        const wolf = createUnitFromSpawnConfig({
            id: 'shield_wolf',
            characterId: 'alpha_wolf',
            name: 'Wolf',
            x: PLAYER.x + 90,
            y: PLAYER.y,
            teamId: 'enemy',
            ownerId: 'ai',
            abilities: [ALPHA_WOLF_CHARGE_ID],
        }, engine.eventBus);
        initializeAbilityRuntimeForUnit(wolf);
        engine.addUnit(wolf, 'initialGameSpawn');
        executeUnitAbility(player, CreateShieldAbility_1008, [{ type: 'pixel', position: { x: wolf.x, y: wolf.y } }], engine);
        executeUnitAbility(wolf, AlphaWolfChargeAbility, [{ type: 'pixel', position: PLAYER }], engine);
        const hp = player.hp;
        let blockedAt: number | null = null;
        let usesBeforeBlock: number | undefined;
        let castStart = wolf.activeAbilities[0]?.startTime;
        let recast = false;
        step(engine, CREATE_SHIELD_INTERRUPT_AT - FIXED_DT * 4, () => {
            const active = wolf.activeAbilities.find((entry) => entry.abilityId === ALPHA_WOLF_CHARGE_ID);
            if (blockedAt == null && active && active.startTime !== castStart) blockedAt = engine.gameTime;
            if (blockedAt == null) usesBeforeBlock = wolf.abilityRuntime[ALPHA_WOLF_CHARGE_ID]?.currentUses;
            if (blockedAt != null && active && active.startTime !== castStart && engine.gameTime > blockedAt + FIXED_DT) {
                recast = recast || active.startTime > blockedAt - FIXED_DT;
            }
            castStart = active?.startTime ?? castStart;
        });
        expect(player.hp).toBe(hp);
        expect(blockedAt).not.toBeNull();
        // No refund, and the wolf is still spending the blocked charge's cooldown.
        expect(wolf.abilityRuntime[ALPHA_WOLF_CHARGE_ID]?.currentUses).toBe(usesBeforeBlock);
        expect(recast).toBe(false);
        const active = wolf.activeAbilities.find((entry) => entry.abilityId === ALPHA_WOLF_CHARGE_ID);
        expect(active).toBeDefined();
    });

    it('ends the block when another ability is used at the interrupt, and keeps the buckler', () => {
        const { engine } = shieldBattle();
        const player = engine.units[0]!;
        const weaponId = swordItem.cardsToAdd[0]!;
        const chargeBefore = charge(player);
        executeUnitAbility(player, CreateShieldAbility_1008, [AIM], engine);
        advanceToShieldInterrupt(engine);
        engine.state.orderMgr.applyOrder({
            unitId: player.id,
            abilityId: weaponId,
            targets: [AIM],
            endTurn: true,
        });
        expect(player.activeAbilities.some((active) => active.abilityId === CREATE_SHIELD_ABILITY_ID)).toBe(false);
        expect(holds(player, ARMORY_SHIELD_WEAPON_ID)).toBe(true);
        expect(player.abilityRuntime[CREATE_SHIELD_ABILITY_ID]?.active).toBe(false);
        expect(charge(player)).toBe(Math.min(chargeBefore, CHARGE_MAX - ARMORY_CREATE_HEAT_COST));
    });

    it('holds the buckler without Charge when nothing is blocked', () => {
        const { engine } = shieldBattle();
        const player = engine.units[0]!;
        const chargeBefore = charge(player);
        conjureShield(engine);
        expect(charge(player)).toBe(Math.min(chargeBefore, CHARGE_MAX - ARMORY_CREATE_HEAT_COST));
        expect(holds(player, ARMORY_SHIELD_WEAPON_ID)).toBe(true);
    });

    it('Release Charge spends Charge, stuns the cone, and puts the buckler away without a token', () => {
        const { engine } = shieldBattle();
        const target = placeTargetDummy(engine, AIM_POINT, 'release_target');
        const player = conjureShield(engine);
        player.getResource('charge')!.add(ARMORY_ECHO_CHARGE_COST);
        const chargeBefore = charge(player);
        executeUnitAbility(player, ReleaseChargeAbility_1009, [AIM], engine);
        expect(charge(player)).toBe(chargeBefore - ARMORY_ECHO_CHARGE_COST);
        step(engine, CONE_OF_LIGHT_ACTIVE_END + FIXED_DT);
        expect(target.hp).toBeLessThan(target.maxHp);
        expect(target.hasBuff('stunned')).toBe(true);
        step(engine, CONE_OF_LIGHT_COOLDOWN_END - CONE_OF_LIGHT_ACTIVE_END + FIXED_DT);
        expect(holds(player, ARMORY_SHIELD_WEAPON_ID)).toBe(false);
        expect(player.abilities).not.toContain(RELEASE_CHARGE_ABILITY_ID);
        expect(player.abilities).not.toContain(THROW_SHIELD_ABILITY_ID);
        expect(player.abilityRuntime[swordItem.cardsToAdd[0]!]?.active).not.toBe(false);
        expect(player.abilityRuntime[CREATE_SHIELD_ABILITY_ID]?.active).not.toBe(false);
        expect(engine.state.fieldObjects.droppedWeapons).toHaveLength(0);
    });

    it('Throw Shield bounces to a second enemy and falls there, with a thick tapered trail', () => {
        const { engine } = shieldBattle();
        const first = placeTargetDummy(engine, AIM_POINT, 'throw_first');
        const second = placeTargetDummy(engine, { x: AIM_POINT.x, y: AIM_POINT.y + CELL_SIZE * 2 }, 'throw_second');
        const bystander = placeTargetDummy(engine, { x: AIM_POINT.x, y: AIM_POINT.y - CELL_SIZE * 2.5 }, 'throw_bystander');
        expect(CELL_SIZE * 2).toBeLessThan(THROW_SHIELD_BOUNCE_RANGE);
        const player = conjureShield(engine);
        const chargeBefore = charge(player);
        executeUnitAbility(player, ThrowShieldAbility_1010, [AIM], engine);
        let thrown: Projectile | null = null;
        const trailRadii: number[] = [];
        step(engine, THROW_SHIELD_COOLDOWN_END + 0.6, () => {
            for (const projectile of engine.projectiles) {
                if (projectile.sourceAbilityId === THROW_SHIELD_ABILITY_ID) thrown = projectile;
            }
            for (const effect of engine.state.effectManager.effects) {
                if (effect.effectType === 'BulletTrail' && effect.effectRadius != null) trailRadii.push(effect.effectRadius);
            }
        });
        expect(charge(player)).toBe(chargeBefore);
        const shot = thrown as Projectile | null;
        expect(shot).not.toBeNull();
        const frames = shot!.spriteConfig?.sprite;
        expect(frames && 'frameFiles' in frames ? frames.frameFiles[0] : null).toBe(shieldProjectileUrl);
        expect(shot!.trailRadius).toBe(THROW_SHIELD_TRAIL_RADIUS);
        expect(THROW_SHIELD_TRAIL_RADIUS).toBeGreaterThan(DEFAULT_BULLET_TRAIL_RADIUS);
        expect(shot!.trailTaper).toBe(true);
        expect(Math.max(...trailRadii)).toBeGreaterThan(Math.min(...trailRadii));

        expect(first.maxHp - first.hp).toBe(THROW_SHIELD_DAMAGE);
        expect(second.maxHp - second.hp).toBe(THROW_SHIELD_DAMAGE);
        expect(bystander.hp).toBe(bystander.maxHp);
        expect(holds(player, ARMORY_SHIELD_WEAPON_ID)).toBe(false);
        expect(engine.state.fieldObjects.droppedWeapons).toHaveLength(1);
        const dropped = engine.state.fieldObjects.droppedWeapons[0]!;
        expect(dropped.kind).toBe(DROPPED_WEAPON_KIND_SHIELD);
        expect(Math.hypot(dropped.x - second.x, dropped.y - second.y)).toBeCloseTo(DROPPED_WEAPON_ARC_DISTANCE, 0);
    });

    it('Throw Shield falls at the first enemy when no second enemy is in range', () => {
        const { engine } = shieldBattle();
        const first = placeTargetDummy(engine, AIM_POINT, 'throw_only');
        const player = conjureShield(engine);
        executeUnitAbility(player, ThrowShieldAbility_1010, [AIM], engine);
        step(engine, THROW_SHIELD_COOLDOWN_END + 0.6);
        expect(first.maxHp - first.hp).toBe(THROW_SHIELD_DAMAGE);
        expect(engine.projectiles.some((projectile) => projectile.sourceAbilityId === THROW_SHIELD_ABILITY_ID)).toBe(false);
        expect(engine.state.fieldObjects.droppedWeapons).toHaveLength(1);
        const dropped = engine.state.fieldObjects.droppedWeapons[0]!;
        expect(Math.hypot(dropped.x - first.x, dropped.y - first.y)).toBeCloseTo(DROPPED_WEAPON_ARC_DISTANCE, 0);
        expect(player.abilityRuntime[CREATE_SHIELD_ABILITY_ID]?.active).not.toBe(false);
    });
});

/** Put a resting token straight onto the field (no toss arc), owned by `owner`. */
function placeToken(engine: GameEngine, owner: Unit, kind: string, at: { x: number; y: number }, ownerUnitId = owner.id): string {
    const id = `test_drop_${kind}_${at.x}_${at.y}_${ownerUnitId}`;
    engine.state.fieldObjects.droppedWeapons.push({
        id,
        x: at.x,
        y: at.y,
        kind,
        ownerUnitId,
        teamId: owner.teamId,
        abilityId: 'test',
        spawnedAtGameTime: 0,
        facing: 0,
    });
    return id;
}

/** Drop {@link ARMORY_DEPLOYABLE_WEAPON_COST} of the player's weapons right beside them, paying for a turret. */
function dropTurretWeapons(engine: GameEngine, player: Unit, count = ARMORY_DEPLOYABLE_WEAPON_COST): string[] {
    return Array.from({ length: count }, (_, i) =>
        placeToken(engine, player, DROPPED_WEAPON_KIND_SWORD, { x: player.x - 10 - i * 5, y: player.y + CELL_SIZE }),
    );
}

function tokenIds(engine: GameEngine): string[] {
    return engine.state.fieldObjects.droppedWeapons.map((weapon) => weapon.id);
}

/** Share of a token left; undefined once it is gone. */
function durabilityOf(engine: GameEngine, id: string): number | undefined {
    const token = engine.state.fieldObjects.droppedWeapons.find((weapon) => weapon.id === id);
    return token && (token.durability ?? 1);
}

describe('Echo', () => {
    it('makes the Create abilities cheap, with two uses refilled each round, and the echo abilities cost Charge', () => {
        for (const ability of [CreateSwordAbility, CreateMaceAbility_1005, CreateShieldAbility_1008]) {
            expect(ability.resourceCosts).toEqual([{ resourceId: 'heat', amount: ARMORY_CREATE_HEAT_COST }]);
            expect(ability.maxUses).toBe(ARMORY_CREATE_MAX_USES);
            expect(ability.recoveries).toEqual([
                { chargeType: 'roundCharge', chargesPerRecovery: 1, usesRecovered: ARMORY_CREATE_MAX_USES },
            ]);
        }
        for (const ability of [ThrowSwordAbility, WhirlAbility_1007, ReleaseChargeAbility_1009]) {
            expect(ability.resourceCost).toEqual({ resourceId: 'charge', amount: ARMORY_ECHO_CHARGE_COST });
        }
        expect(THROW_SWORD_DAMAGE).toBe(6);
        expect(RELEASE_CHARGE_DAMAGE).toBe(8);
        expect(ThrowSwordAbility.getTooltipText()).toContain('{Echo 2}');
        expect(WhirlAbility_1007.getTooltipText()).toContain('{Echo 2}');
        expect(ReleaseChargeAbility_1009.getTooltipText()).toContain('{Echo 2}');
    });

    it('Echo 2 uses only the two closest dropped weapons, of any kind', () => {
        const { engine } = armoryBattle();
        const player = engine.units[0]!;
        const closeSword = placeToken(engine, player, DROPPED_WEAPON_KIND_SWORD, { x: player.x, y: player.y + CELL_SIZE * 2 });
        const closeMace = placeToken(engine, player, DROPPED_WEAPON_KIND_MACE, { x: player.x, y: player.y - CELL_SIZE * 3 });
        const farShield = placeToken(engine, player, DROPPED_WEAPON_KIND_SHIELD, { x: player.x + CELL_SIZE * 4, y: player.y });
        expect(findEchoTokens(engine, player, ARMORY_ECHO).map((token) => token.id)).toEqual([closeSword, closeMace]);
        expect(findEchoTokens(engine, player, { count: 3 }).map((token) => token.id)).toContain(farShield);
    });

    it('Throw Sword also throws from each of your dropped swords, each aimed at the cursor, and wears them by half', () => {
        const { engine } = armoryBattle();
        const player = engine.units[0]!;
        const token = { x: PLAYER.x, y: PLAYER.y + CELL_SIZE * 3 };
        const echoId = placeToken(engine, player, DROPPED_WEAPON_KIND_SWORD, token);
        const allyId = placeToken(engine, player, DROPPED_WEAPON_KIND_SWORD, { x: PLAYER.x, y: PLAYER.y - CELL_SIZE * 3 }, 'ally');
        // Halfway from the token to the cursor: only an echo aimed at the cursor passes through it.
        const target = placeTargetDummy(engine, { x: (token.x + AIM_POINT.x) / 2, y: (token.y + AIM_POINT.y) / 2 }, 'echo_throw_target');

        const preview = { lines: [] as Array<{ x0: number; y0: number }>, cursor: { x: 0, y: 0 } };
        ThrowSwordAbility.renderTargetingPreviewSelectedTargets!(
            {
                clear(): void {},
                moveTo(x: number, y: number): void { preview.cursor = { x, y }; },
                lineTo(): void { preview.lines.push({ x0: preview.cursor.x, y0: preview.cursor.y }); },
                circle(): void {},
                fill(): void {},
                stroke(): void {},
            },
            player,
            [],
            AIM_POINT,
            engine.units,
            engine,
        );
        expect(preview.lines).toEqual([{ x0: player.x, y0: player.y }, { x0: token.x, y0: token.y }]);

        engine.waitingForOrders = null;
        executeUnitAbility(player, ThrowSwordAbility, [AIM], engine);
        let echoAngle: number | null = null;
        step(engine, THROW_SWORD_COOLDOWN_END + FIXED_DT, () => {
            const echo = engine.projectiles.find((projectile) => projectile.expireData?.echoThrow);
            if (echo && echoAngle == null) echoAngle = Math.atan2(echo.velocityY, echo.velocityX);
        });
        expect(echoAngle).toBeCloseTo(Math.atan2(AIM_POINT.y - token.y, AIM_POINT.x - token.x));
        expect(durabilityOf(engine, echoId)).toBe(0.5);
        expect(durabilityOf(engine, allyId)).toBe(1);
        step(engine, 3);
        expect(target.maxHp - target.hp).toBe(THROW_SWORD_DAMAGE);
        // The echoed sword stays, worn, and the throw, a secondary attack, leaves none of its own.
        const swords = engine.state.fieldObjects.droppedWeapons.filter(
            (weapon) => weapon.ownerUnitId === player.id && weapon.kind === DROPPED_WEAPON_KIND_SWORD,
        );
        expect(swords.map((weapon) => weapon.id)).toEqual([echoId]);
    });

    it('Whirl also whirls around each of your dropped maces, then wears them by half', () => {
        const { engine } = maceBattle();
        const player = engine.units[0]!;
        const token = { x: PLAYER.x, y: PLAYER.y + CELL_SIZE * 5 };
        const echoId = placeToken(engine, player, DROPPED_WEAPON_KIND_MACE, token);
        const near = placeTargetDummy(engine, { x: token.x + MACE_WHIRL_OUTER_RADIUS - 10, y: token.y }, 'whirl_echo_near');
        const far = placeTargetDummy(engine, { x: token.x + MACE_WHIRL_OUTER_RADIUS + CELL_SIZE, y: token.y }, 'whirl_echo_far');

        const { gr, circles } = previewRecorder();
        WhirlAbility_1007.renderSelectTargetPreviewExtras!(gr, player, engine);
        expect(circles).toContainEqual({ x: token.x, y: token.y, r: MACE_WHIRL_OUTER_RADIUS });

        engine.waitingForOrders = null;
        executeUnitAbility(player, WhirlAbility_1007, [{ type: 'pixel', position: { x: player.x, y: player.y } }], engine);
        step(engine, MACE_WHIRL_SWEEP_END + FIXED_DT * 2);
        expect(near.maxHp - near.hp).toBe(WHIRL_DAMAGE);
        expect(near.hasBuff('stunned')).toBe(true);
        expect(far.hp).toBe(far.maxHp);
        expect(durabilityOf(engine, echoId)).toBe(0.5);
        // Whirl drops no mace of its own.
        expect(tokenIds(engine)).toEqual([echoId]);
    });

    it('Release Charge bursts in a smaller circle around each of your dropped bucklers, then wears them by half', () => {
        const { engine } = shieldBattle();
        const player = conjureShield(engine);
        player.getResource('charge')!.add(ARMORY_ECHO_CHARGE_COST);
        const token = { x: PLAYER.x, y: PLAYER.y + CELL_SIZE * 5 };
        const echoId = placeToken(engine, player, DROPPED_WEAPON_KIND_SHIELD, token);
        const near = placeTargetDummy(engine, { x: token.x + RELEASE_CHARGE_ECHO_RADIUS - 10, y: token.y }, 'release_echo_near');
        const far = placeTargetDummy(engine, { x: token.x + RELEASE_CHARGE_ECHO_RADIUS + CELL_SIZE, y: token.y }, 'release_echo_far');

        const { gr, circles } = previewRecorder();
        ReleaseChargeAbility_1009.renderSelectTargetPreviewExtras!(gr, player, engine);
        expect(circles).toContainEqual({ x: token.x, y: token.y, r: RELEASE_CHARGE_ECHO_RADIUS });

        executeUnitAbility(player, ReleaseChargeAbility_1009, [AIM], engine);
        step(engine, CONE_OF_LIGHT_ACTIVE_END + FIXED_DT);
        expect(near.maxHp - near.hp).toBe(RELEASE_CHARGE_DAMAGE);
        expect(near.hasBuff('stunned')).toBe(true);
        expect(far.hp).toBe(far.maxHp);
        expect(durabilityOf(engine, echoId)).toBe(0.5);
    });

    it('a dropped weapon echoes twice, keeping its wear through a checkpoint, then is destroyed', () => {
        const { engine } = armoryBattle();
        const player = engine.units[0]!;
        const echoId = placeToken(engine, player, DROPPED_WEAPON_KIND_SWORD, { x: PLAYER.x, y: PLAYER.y + CELL_SIZE * 3 });
        const [first] = findEchoTokens(engine, player, ARMORY_ECHO);
        consumeEchoTokens(engine, [first!], ARMORY_ECHO);
        expect(durabilityOf(engine, echoId)).toBe(0.5);

        engine.state.fieldObjects.restoreFromJSON(engine.state.fieldObjects.toJSON());
        expect(durabilityOf(engine, echoId)).toBe(0.5);

        consumeEchoTokens(engine, findEchoTokens(engine, player, ARMORY_ECHO), ARMORY_ECHO);
        expect(tokenIds(engine)).not.toContain(echoId);
    });
});

describe('Whirl sweep', () => {
    it('turns around the caster, striking each side as the arc reaches it, in fading segments', () => {
        const { engine } = maceBattle();
        const player = engine.units[0]!;
        const reach = (player.radius + MACE_WHIRL_INNER_CLEARANCE + MACE_WHIRL_OUTER_RADIUS) / 2;
        // The sweep starts at screen right and turns clockwise (down first, on screen).
        const first = placeTargetDummy(engine, { x: player.x + reach, y: player.y + 4 }, 'sweep_first');
        const last = placeTargetDummy(engine, { x: player.x + reach * 0.7, y: player.y - reach * 0.7 }, 'sweep_last');
        engine.waitingForOrders = null;
        executeUnitAbility(player, WhirlAbility_1007, [{ type: 'pixel', position: { x: player.x, y: player.y } }], engine);

        const hitTick: Record<string, number> = {};
        let tick = 0;
        let segments = 0;
        const segmentTicks: number[] = [];
        const seenEffects = new Set<unknown>();
        // Two extra ticks for the hitstop each hit gives the caster.
        stepTicks(engine, Math.ceil(MACE_WHIRL_SWEEP_END / FIXED_DT) + 4, () => {
            tick += 1;
            for (const unit of [first, last]) {
                if (hitTick[unit.id] == null && unit.hp < unit.maxHp) hitTick[unit.id] = tick;
            }
            for (const effect of engine.state.effectManager.effects) {
                if (effect.effectType !== ARC_SEGMENT_EFFECT_TYPE || seenEffects.has(effect)) continue;
                seenEffects.add(effect);
                segments += 1;
                segmentTicks.push(tick);
                expect(effect.duration).toBeCloseTo(MACE_WHIRL_SEGMENT_LIFETIME);
                expect(effect.effectData?.colorFrom).toBe(ARMORY_PRIMARY_COLOR_NUM);
                expect(effect.effectData?.colorTo).toBe(ARMORY_SECONDARY_COLOR_NUM);
            }
        });
        expect(segments).toBe(MACE_WHIRL_SEGMENTS);
        // One segment a tick: never two on the same tick.
        expect(new Set(segmentTicks).size).toBe(segmentTicks.length);
        expect(hitTick[first.id]).toBeDefined();
        expect(hitTick[last.id]).toBeDefined();
        expect(hitTick[last.id]!).toBeGreaterThan(hitTick[first.id]! + MACE_WHIRL_SEGMENTS / 2);
    });
});

describe('Armory token pull', () => {
    /** The player's tokens on a line out from them, at these distances, along (dx, dy). */
    function tokensAlong(engine: GameEngine, player: Unit, dir: { x: number; y: number }, distances: number[]): string[] {
        return distances.map((d) => placeToken(engine, player, DROPPED_WEAPON_KIND_SWORD, {
            x: player.x + dir.x * d,
            y: player.y + dir.y * d,
        }));
    }

    function tokenAt(engine: GameEngine, id: string): { x: number; y: number } {
        const weapon = engine.state.fieldObjects.droppedWeapons.find((entry) => entry.id === id);
        if (!weapon) throw new Error(`token ${id} is gone`);
        return { x: weapon.x, y: weapon.y };
    }

    function recharge(
        weaponId: string,
        ability: typeof CreateSwordAbility,
        setup: (engine: GameEngine, player: Unit) => string[],
    ): { engine: GameEngine; ids: string[]; before: Array<{ x: number; y: number }> } {
        const { engine } = armoryBattle();
        const player = engine.units[0]!;
        outOfAmmo(engine, player, weaponId);
        const ids = setup(engine, player);
        const before = ids.map((id) => tokenAt(engine, id));
        executeUnitAbility(player, ability, [], engine);
        stepTicks(engine, Math.floor((ARMORY_RECHARGE_TOKEN_PULL_AT * CREATE_SWORD_CAST_DURATION) / FIXED_DT) - 2);
        expect(ids.map((id) => tokenAt(engine, id))).toEqual(before);
        stepTicks(engine, 4);
        return { engine, ids, before };
    }

    it('Recharge Sword and Recharge Mace pull the 5 closest tokens up to 50px ahead of a walking caster, halfway through', () => {
        for (const [weaponId, ability] of [
            [ARMORY_SWORD_WEAPON_ID, CreateSwordAbility],
            [ARMORY_MACE_WEAPON_ID, CreateMaceAbility_1005],
        ] as const) {
            const { engine, ids, before } = recharge(weaponId, ability, (eng, player) => {
                player.setMovement([{ col: 15, row: 5 }], undefined, eng.gameTick);
                return tokensAlong(eng, player, { x: -1, y: 0 }, [40, 60, 80, 100, 120, 300]);
            });
            ids.forEach((id, i) => {
                const now = tokenAt(engine, id);
                const travel = Math.hypot(now.x - before[i]!.x, now.y - before[i]!.y);
                if (i === ids.length - 1) {
                    expect(travel).toBe(0);
                    return;
                }
                // Every pulled token is over 50px from its aim ahead (east), so it moves the full distance east.
                expect(travel).toBeCloseTo(ARMORY_TOKEN_PULL_MAX_DISTANCE, 0);
                expect(now.x - before[i]!.x).toBeGreaterThan(ARMORY_TOKEN_PULL_MAX_DISTANCE * 0.8);
            });
        }
    });

    it('Recharge draws tokens into the 10–30px band past the edge of a caster that stands still', () => {
        let radius = 0;
        const { engine, ids, before } = recharge(ARMORY_SWORD_WEAPON_ID, CreateSwordAbility, (eng, player) => {
            player.lastMoveHeading = { x: 1, y: 0 };
            radius = player.radius;
            return [
                ...tokensAlong(eng, player, { x: 0, y: 1 }, [250, radius + ARMORY_RECHARGE_STANDING_MAX + 20]),
                ...tokensAlong(eng, player, { x: 0, y: -1 }, [radius + (ARMORY_RECHARGE_STANDING_MIN + ARMORY_RECHARGE_STANDING_MAX) / 2]),
            ];
        });
        const [far, near, inBand] = ids.map((id) => tokenAt(engine, id));
        // Straight back toward the caster (north), not east toward where it last walked, by the full 50px.
        expect(far!.x).toBeCloseTo(before[0]!.x);
        expect(before[0]!.y - far!.y).toBeCloseTo(ARMORY_TOKEN_PULL_MAX_DISTANCE);
        // Closer than 50px from the band: stops at its outer edge.
        expect(near!.y - engine.units[0]!.y).toBeCloseTo(radius + ARMORY_RECHARGE_STANDING_MAX);
        // Already in the band: stays.
        expect(inBand).toEqual(before[2]);
    });

    it('Charge Sword and Charge Mace pull the 2 farthest of the 5 closest tokens toward the swing, before dropping their own', () => {
        for (const [ability, impactTime] of [
            [ImprovisedSwordAbility, IMPROVISED_SWORD_IMPACT_TIME],
            [ChargeMaceAbility_1006, CHARGE_MACE_IMPACT_TIME],
        ] as const) {
            const { engine } = armoryBattle();
            const player = engine.units[0]!;
            // Walking north earlier must not matter: the strike aims at its hitbox (east, toward AIM).
            player.lastMoveHeading = { x: 0, y: -1 };
            const ids = tokensAlong(engine, player, { x: -1, y: 0 }, [40, 60, 80, 100, 120, 300]);
            const before = ids.map((id) => tokenAt(engine, id));
            executeUnitAbility(player, ability, [AIM], engine);
            stepTicks(engine, Math.floor(impactTime / FIXED_DT) + 2);
            const pulled = ids.filter((id, i) => {
                const now = tokenAt(engine, id);
                return now.x !== before[i]!.x || now.y !== before[i]!.y;
            });
            expect(pulled).toEqual([ids[3], ids[4]]);
            for (const id of pulled) {
                const i = ids.indexOf(id);
                expect(tokenAt(engine, id).x - before[i]!.x).toBeGreaterThan(ARMORY_TOKEN_PULL_MAX_DISTANCE * 0.8);
            }
            // The swing's own token dropped and was not pulled.
            const fresh = engine.state.fieldObjects.droppedWeapons.find((weapon) => !ids.includes(weapon.id));
            expect(fresh?.slide).toBeUndefined();
        }
    });
});
