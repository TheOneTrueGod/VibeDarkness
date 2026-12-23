/**
 * Word: Command - the caster speaks a word of light at a Lanternite Nest, and three Lanternites answer, or at
 * open ground, and one answers. They
 * trail behind the caster in an arc (pet def `lanternite`, `followFormation`), each firing Lanternite Strike once
 * each quarter round at enemies in reach, wrapped in a 20 health Shield of Light. The darkness can still hunt them down;
 * a recast at any nest only replaces the fallen, and a ground cast adds one, so the caster never walks with
 * more than three.
 */

import { unitOrOpenGroundValidator } from '../../../abilities/archetypes/deployablePlacement';
import { AbilityPhase } from '../../../abilities/abilityTimings';
import { CastBehaviours } from '../../../abilities/CastBehaviours';
import type { CastBehaviourTickContext } from '../../../abilities/castBehaviourTypes';
import { defineAbility } from '../../../abilities/defineAbility';
import { spawnCasterChargeUpEffect } from '../../../abilities/casterChargeUpVisual';
import { ShieldBuff } from '../../../buffs/ShieldBuff';
import { pickCloneSpawnPositions } from '../../../game/displacer/clonePlacement';
import { Effect } from '../../../game/effects/Effect';
import type { EngineContext } from '../../../game/EngineContext';
import type { ActiveAbility, ResolvedTarget } from '../../../game/types';
import type { Unit } from '../../../game/units/Unit';
import { countLivingPetsOfDef, spawnPetForOwner } from '../../../game/units/petSpawn';
import { getPetDef } from '../../../game/units/pet_defs/petDef';
import { LANTERNITE_STRIKE_ATTACKS_PER_ROUND } from '../../0010_LanterniteStrike/0010Constants';
import { getDefaultHp } from '../../../game/units/unit_defs/unitDef';
import { unitRangeHitbox } from '../../../hitboxes';
import { applyPassiveBonusToBase } from '../../../../../researchTrees/passiveBonuses';
import { PassiveStatKey } from '../../../../../researchTrees/types';
import { type CardDef } from '../../types';
import { lightSpellCircle, WORD_COMMAND_SPELL_CIRCLE_INTENSITY } from '../lightSpellCircle';
import {
    WORD_COMMAND_ABILITY_ID,
    WORD_COMMAND_ACTIVE,
    WORD_COMMAND_COLOR,
    WORD_COMMAND_COLOR_CORE,
    WORD_COMMAND_COOLDOWN,
    WORD_COMMAND_GROUND_MARKER_ALPHA,
    WORD_COMMAND_GROUND_MARKER_RADIUS,
    WORD_COMMAND_GROUND_PET_COUNT,
    WORD_COMMAND_LIGHT_COST,
    WORD_COMMAND_NEST_CHARACTER_ID,
    WORD_COMMAND_PET_COUNT,
    WORD_COMMAND_PET_DEF_ID,
    WORD_COMMAND_RANGE,
    WORD_COMMAND_SHIELD_HP,
    WORD_COMMAND_SPAWN_MIN_SPACING,
    WORD_COMMAND_SPAWN_RING_INNER,
    WORD_COMMAND_SPAWN_RING_OUTER,
    WORD_COMMAND_TARGET_LABEL,
    WORD_COMMAND_WINDUP,
} from './0807Constants';

const CARD_ID = WORD_COMMAND_ABILITY_ID;
const ACTIVE_END = WORD_COMMAND_WINDUP + WORD_COMMAND_ACTIVE;
const COOLDOWN_END = ACTIVE_END + WORD_COMMAND_COOLDOWN;
const WORD_COMMAND_HITBOX = unitRangeHitbox(WORD_COMMAND_RANGE, 0, false, {
    color: WORD_COMMAND_COLOR,
    groundMarker: {
        radius: WORD_COMMAND_GROUND_MARKER_RADIUS,
        color: WORD_COMMAND_COLOR,
        alpha: WORD_COMMAND_GROUND_MARKER_ALPHA,
    },
});

/** A lantern on a dark gold field, three small lights trailing it. */
const WORD_COMMAND_IMAGE = `<svg width="64" height="64" viewBox="0 0 64 64" xmlns="http://www.w3.org/2000/svg">
  <circle cx="32" cy="32" r="28" fill="#3b2f0b"/>
  <path d="M26 14 H38 M28 14 V18 M36 14 V18" stroke="#ffe066" stroke-width="2.5" stroke-linecap="round"/>
  <rect x="24" y="18" width="16" height="20" rx="4" fill="#fff1a8" stroke="#ffe066" stroke-width="2"/>
  <circle cx="32" cy="28" r="4" fill="#ffffff"/>
  <circle cx="18" cy="48" r="4" fill="#34d399" stroke="#ffe066" stroke-width="1.5"/>
  <circle cx="32" cy="52" r="4" fill="#34d399" stroke="#ffe066" stroke-width="1.5"/>
  <circle cx="46" cy="48" r="4" fill="#34d399" stroke="#ffe066" stroke-width="1.5"/>
</svg>`;

function lightPulse(x: number, y: number): Effect {
    return new Effect({
        x,
        y,
        duration: 0.45,
        effectType: 'Pulse',
        effectData: { colors: [WORD_COMMAND_COLOR_CORE, WORD_COMMAND_COLOR, 0xffffff] },
    });
}

function targetNest(ctx: CastBehaviourTickContext): Unit | null {
    const t = ctx.target;
    if (t?.type !== 'unit' || !t.unitId) return null;
    const nest = (ctx.engine as EngineContext).getUnit(t.unitId);
    return nest?.isAlive() && nest.characterId === WORD_COMMAND_NEST_CHARACTER_ID ? nest : null;
}

/** The open-ground point the cast was aimed at, or null when it was aimed at a unit. */
function targetGround(ctx: CastBehaviourTickContext): { x: number; y: number } | null {
    return ctx.target?.type === 'pixel' ? ctx.target.position ?? null : null;
}

/** Bound Lanternite max health: its unit's base, raised by the owner's pet health bonus. */
function boundLanterniteMaxHp(owner: Unit): number {
    const def = getPetDef(WORD_COMMAND_PET_DEF_ID);
    const base = def ? getDefaultHp(def.unitCharacterId) : 1;
    return applyPassiveBonusToBase(base, owner.passiveBonuses?.[PassiveStatKey.PetMaxHealth]);
}

/** Spawns the Lanternites the caster is missing round the nest, or just one at a ground point, each in its own Shield of Light. */
const bindLanternites = CastBehaviours.SpawnUnits({
    positions: (ctx) => {
        const eng = ctx.engine as EngineContext;
        const missing = WORD_COMMAND_PET_COUNT - countLivingPetsOfDef(ctx.caster, eng.units, WORD_COMMAND_PET_DEF_ID);
        if (missing <= 0) return [];
        const ground = targetGround(ctx);
        if (ground) return Array.from({ length: Math.min(missing, WORD_COMMAND_GROUND_PET_COUNT) }, () => ({ ...ground }));
        const nest = targetNest(ctx);
        if (!nest) return [];
        return pickCloneSpawnPositions(nest, {
            count: missing,
            minDistanceFromCenter: nest.radius + WORD_COMMAND_SPAWN_RING_INNER,
            radius: nest.radius + WORD_COMMAND_SPAWN_RING_OUTER,
            minSpacing: WORD_COMMAND_SPAWN_MIN_SPACING,
            isFree: (x, y) => eng.terrainManager?.isPassable(x, y) ?? true,
            occupied: eng.units.filter((u) => u.isAlive() && u.id !== nest.id).map((u) => ({ x: u.x, y: u.y })),
            randomInt: (min, max) => eng.generateRandomInteger(min, max),
        });
    },
    spawnOne: (ctx, at) => {
        const eng = ctx.engine;
        const def = getPetDef(WORD_COMMAND_PET_DEF_ID);
        if (!def || !eng.spawnUnit) return undefined;
        return spawnPetForOwner({ spawnUnit: eng.spawnUnit.bind(eng) }, ctx.caster, {
            petDefId: def.id,
            at,
            abilityIds: def.abilityIds,
            maxHp: boundLanterniteMaxHp(ctx.caster),
            spawnSource: 'abilitySpawn',
        });
    },
    onSpawned: (ctx, pet, _index, at) => {
        const eng = ctx.engine as EngineContext;
        pet.addBuff(
            new ShieldBuff(WORD_COMMAND_SHIELD_HP, 0, 'light', 0, { unitId: ctx.caster.id, abilityId: CARD_ID }),
            eng.gameTime,
            eng.roundNumber,
            eng.eventBus,
        );
        eng.addEffect(lightPulse(at.x, at.y));
    },
    onBatchSpawned: (ctx, spawned) => {
        const nest = targetNest(ctx);
        if (nest && spawned.length > 0) (ctx.engine as EngineContext).addEffect(lightPulse(nest.x, nest.y));
    },
});

export const WordCommandAbility = defineAbility({
    id: CARD_ID,
    name: 'Word: Command',
    flavorText: 'One word, and the little lights remember who they serve.',
    image: WORD_COMMAND_IMAGE,
    resourceCost: { resourceId: 'light', amount: WORD_COMMAND_LIGHT_COST },
    rechargeTurns: 1,
    maxUses: 1,
    recoveries: [{ chargeType: 'roundCharge', chargesPerRecovery: 1, usesRecovered: 1 }],
    prefireTime: WORD_COMMAND_WINDUP,
    windupMovement: 'heavy',
    clearMovementOnComplete: true,
    abilityTimings: [
        {
            id: 'windup',
            start: 0,
            end: WORD_COMMAND_WINDUP,
            abilityPhase: AbilityPhase.Windup,
            timelineLabel: 'Speak',
            castBehaviours: [lightSpellCircle(WORD_COMMAND_SPELL_CIRCLE_INTENSITY)],
        },
        {
            id: 'active',
            start: WORD_COMMAND_WINDUP,
            end: ACTIVE_END,
            abilityPhase: AbilityPhase.Active,
            timelineLabel: 'Bind',
            doNotRefund: true,
            targetDef: {
                kind: 'select',
                label: WORD_COMMAND_TARGET_LABEL,
                hitbox: WORD_COMMAND_HITBOX,
                filter: 'any',
                requireCharacterIds: [WORD_COMMAND_NEST_CHARACTER_ID],
                // No nest under the cursor: the pick is the ground there.
                allowMiss: true,
                validatePick: unitOrOpenGroundValidator,
            },
            behaviour: bindLanternites,
        },
        { id: 'cooldown', start: ACTIVE_END, end: COOLDOWN_END, abilityPhase: AbilityPhase.Cooldown },
    ],
    targets: [],

    getRange(_caster: Unit): { minRange: number; maxRange: number } {
        return { minRange: 0, maxRange: WORD_COMMAND_RANGE };
    },

    beginActiveCast(engine: unknown, caster: Unit, _targets: ResolvedTarget[], _active: ActiveAbility): void {
        spawnCasterChargeUpEffect(engine as { addEffect(effect: Effect): void }, caster, WORD_COMMAND_WINDUP, {
            color: WORD_COMMAND_COLOR,
        });
    },

    // The reach ring, and every nest in reach ringed in gold.
    renderTargetingPreviewSelectedTargets(gr, caster, _currentTargets, _mouseWorld, units): void {
        gr.circle(caster.x, caster.y, WORD_COMMAND_RANGE);
        gr.stroke({ color: WORD_COMMAND_COLOR, width: 1, alpha: 0.45 });
        for (const u of units) {
            if (!u.isAlive() || u.characterId !== WORD_COMMAND_NEST_CHARACTER_ID) continue;
            if (Math.hypot(u.x - caster.x, u.y - caster.y) > WORD_COMMAND_RANGE) continue;
            gr.circle(u.x, u.y, u.radius + 6);
            gr.stroke({ color: WORD_COMMAND_COLOR, width: 2, alpha: 0.7 });
        }
    },

    getTooltipText(): string[] {
        return [
            `Summon {${WORD_COMMAND_PET_COUNT}} leafy friends from a nest or one from the spores in the ground`,
            `They strike {${LANTERNITE_STRIKE_ATTACKS_PER_ROUND}} times a round`,
            `Each gains a {*${WORD_COMMAND_SHIELD_HP}} shield`,
        ];
    },
});

export const WordCommandCard: CardDef = {
    abilityId: CARD_ID,
};
