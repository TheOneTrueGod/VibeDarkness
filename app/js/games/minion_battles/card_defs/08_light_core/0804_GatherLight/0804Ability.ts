/**
 * Gather Light — the caster marks a 3x3 patch up to three tiles away (modelled on Gather Stone).
 * Every lit tile in the patch gets Darkness 1 (light entering it is 1 dimmer, until a round of DayLight
 * clears it; see `engine.addTileDarkness`) and gives the caster {@link GATHER_LIGHT_LIGHT_PER_TILE}
 * Light. The patch can only be picked when at least one of its tiles is lit, and a patch with no lit
 * tile left when the cast resolves does nothing. Yellow orbs fly in from each darkened tile.
 *
 * The aim preview forecasts the cast (`renderPreviewExtras` on the `mark` select): "+N" and the Light icon,
 * centred in the patch, say how much Light it will give (capped at the caster's room).
 *
 * The `gather_light` research node widens the patch to a 13-tile diamond (research-variant pattern of
 * Gather Stone: `getAbilityTimings` returns the timings built on the wide hitbox).
 *
 * When the Light Imbuement research node is owned, the windup also draws the Light spell circle (a soft
 * glow) and the cast applies LightImbueBuff so the next Swing Mace swaps to Imbued Mace (0803) for one use.
 */

import { ROUND_DURATION } from '../../../game/gameConstants';
import type { AbilityStatic, IAbilityPreviewGraphics } from '../../../abilities/Ability';
import { AbilityPhase, type AbilityTimingInterval } from '../../../abilities/abilityTimings';
import type { ActiveAbility, ResolvedTarget } from '../../../game/types';
import { tileAreaHitbox, tileShapes } from '../../../hitboxes/TileAreaHitboxSpec';
import { drawResourceGainForecast, drawTileAreaTelegraph } from '../../../abilities/previewHelpers';
import { themedTelegraphStyle } from '../../../abilities/telegraphStyles';
import { getCastElapsedAt } from '../../../game/time/actorClock';
import { CastBehaviours } from '../../../abilities/CastBehaviours';
import { defineAbility } from '../../../abilities/defineAbility';
import {
    spawnGatherLightOrbs,
    spawnGatherLightWindupRing,
    GATHER_LIGHT_PREFIRE_TIME,
    type EngineWithGatherLight,
} from '../../../abilities/gatherLightHelpers';
import type { AbilityEngineContext } from '../../../abilities/AbilityEngineContext';
import { getAbilityModifier, hasResearchNode } from '../../../abilities/abilityModifierHelpers';
import { LightImbueBuff } from '../../../buffs/LightImbueBuff';
import { LIGHT_RESOURCE_COLOR_NUMBER } from '../../../resources/Light';
import { IMBUED_BAT_ABILITY_ID } from '../0803_ImbuedBat/0803Constants';
import {
    LIGHT_TREE_ID,
    LIGHT_NODE_IMBUEMENT,
} from '../../../../../researchTrees/trees/light';
import {
    GATHER_LIGHT_ABILITY_ID,
    GATHER_LIGHT_LIGHT_PER_TILE,
    GATHER_LIGHT_TILE_DARKNESS,
    GATHER_LIGHT_MAX_TILE_OFFSET,
    GATHER_LIGHT_AREA_HALF_TILES,
    GATHER_LIGHT_WIDE_DISC_RADIUS,
    GATHER_LIGHT_CAST_RANGE,
    GATHER_LIGHT_WIDE_TAG,
} from './0804Constants';
import type { Unit } from '../../../game/units/Unit';
import { GATHER_LIGHT_SPELL_CIRCLE_INTENSITY, lightSpellCircle } from '../lightSpellCircle';

const CARD_ID = GATHER_LIGHT_ABILITY_ID;
const MAX_USES = 2;
const ACTIVE_DURATION = 0.05;
const COOLDOWN_DURATION = 0.45;
/** One-tick interactive select at t=0, before any cast time elapses. */
export const GATHER_LIGHT_MARK_INTERVAL = 1 / 60;
export const GATHER_LIGHT_RING_COLOR = 0x9933cc;

/** True when the caster's owner has researched Light Imbuement (battle or tooltip bag). */
export function hasLightImbuementResearch(gameState: unknown, caster?: Unit): boolean {
    const eng = gameState as AbilityEngineContext | undefined;
    if (hasResearchNode(eng, caster, LIGHT_TREE_ID, LIGHT_NODE_IMBUEMENT)) {
        return true;
    }
    const trees = (gameState as { researchTrees?: Record<string, string[]> } | undefined)?.researchTrees;
    return trees?.[LIGHT_TREE_ID]?.includes(LIGHT_NODE_IMBUEMENT) ?? false;
}

const GATHER_LIGHT_IMAGE =`<svg width="64" height="64" xmlns="http://www.w3.org/2000/svg">
  <defs>
    <radialGradient id="gatherGlow" cx="0.5" cy="0.5" r="0.5">
      <stop offset="0%" stop-color="#ffffff"/>
      <stop offset="45%" stop-color="#ffe066"/>
      <stop offset="100%" stop-color="#9933cc" stop-opacity="0.0"/>
    </radialGradient>
  </defs>
  <circle cx="32" cy="32" r="22" fill="url(#gatherGlow)" opacity="0.95"/>
  <circle cx="32" cy="32" r="14" fill="none" stroke="#9933cc" stroke-width="2" opacity="0.7"/>
  <circle cx="32" cy="32" r="6" fill="#ffffff" opacity="0.95"/>
</svg>`;

const TELEGRAPH_STYLE = themedTelegraphStyle(CARD_ID);

function buildHitbox(shape: ReturnType<typeof tileShapes.square>) {
    return tileAreaHitbox({
        anchor: { kind: 'chebyshev', maxTileOffset: GATHER_LIGHT_MAX_TILE_OFFSET },
        shape,
        castRange: GATHER_LIGHT_CAST_RANGE,
        style: TELEGRAPH_STYLE,
        gridLines: true,
    });
}

/** The 3x3 patch. */
const BASE_HITBOX = buildHitbox(tileShapes.square(GATHER_LIGHT_AREA_HALF_TILES));
/** The `gather_light` research patch: a 13-tile diamond. */
const WIDE_HITBOX = buildHitbox(tileShapes.disc(GATHER_LIGHT_WIDE_DISC_RADIUS));

type GatherHitbox = typeof BASE_HITBOX;

function isWide(modifier: { addTags?: readonly string[] } | undefined): boolean {
    return modifier?.addTags?.includes(GATHER_LIGHT_WIDE_TAG) ?? false;
}

function hitboxFor(caster: Unit): GatherHitbox {
    return isWide(getAbilityModifier(undefined, caster, CARD_ID)) ? WIDE_HITBOX : BASE_HITBOX;
}

/** Pixel target position from resolved targets (the `mark` select's pixel). */
function getPixelTargetPosition(targets: ResolvedTarget[], index: number = 0): { x: number; y: number } | null {
    const target = targets[index];
    if (!target || target.type !== 'pixel' || !target.position) return null;
    return target.position;
}

interface LightQueryEngine {
    getLightAt(col: number, row: number): number | null;
    terrainManager?: { isInBounds(col: number, row: number): boolean } | null;
}

/** The in-bounds cells of `cells` whose light is above 0 right now (the brightness players see). */
function litCells(engine: unknown, cells: readonly { col: number; row: number }[]): { col: number; row: number }[] {
    const eng = engine as LightQueryEngine;
    const tm = eng.terrainManager;
    return cells.filter(({ col, row }) =>
        (!tm || tm.isInBounds(col, row)) && (eng.getLightAt(col, row) ?? 0) > 0);
}

/** Light the cast gives for darkening `litCount` tiles, flat research bonus included; none lit = nothing. */
function lightGainFor(engine: unknown, caster: Unit, litCount: number): number {
    if (litCount === 0) return 0;
    return GATHER_LIGHT_LIGHT_PER_TILE * litCount + (getAbilityModifier(engine, caster, CARD_ID)?.resourceGainFlat ?? 0);
}

function buildTimings(hitbox: GatherHitbox): AbilityTimingInterval[] {
    return [
        {
            // The player marks the patch before any cast time elapses (deferred-first-select), then the
            // windup telegraphs it. start:0 select intervals are Active-phase by convention.
            id: 'mark',
            start: 0,
            end: GATHER_LIGHT_MARK_INTERVAL,
            abilityPhase: AbilityPhase.Active,
            targetDef: {
                kind: 'select',
                label: 'Gather area',
                hitbox,
                filter: 'any',
                allowMiss: true,
                // A patch with no lit tile has nothing to gather.
                validatePick({ caster, engine, pick }) {
                    const pixel = pick.type === 'pixel' ? pick.position : null;
                    return pixel ? litCells(engine, hitbox.resolveCells(caster, pixel)).length > 0 : false;
                },
                renderPreviewExtras(gr, { caster, aim, engine }) {
                    const cells = hitbox.resolveCells(caster, aim);
                    drawResourceGainForecast(gr, caster, {
                        resourceId: 'light',
                        gain: lightGainFor(engine, caster, litCells(engine, cells).length),
                        cells,
                        color: LIGHT_RESOURCE_COLOR_NUMBER,
                    });
                },
            },
        },
        {
            id: 'windup',
            start: GATHER_LIGHT_MARK_INTERVAL,
            end: GATHER_LIGHT_PREFIRE_TIME,
            abilityPhase: AbilityPhase.Windup,
            castBehaviours: [
                // Light spell circle, only when this cast imbues the weapon (Light Imbuement research).
                lightSpellCircle(GATHER_LIGHT_SPELL_CIRCLE_INTENSITY, { when: (ctx) => hasLightImbuementResearch(ctx.engine, ctx.caster) }),
                {
                    timingStart: 'start',
                    behaviour: CastBehaviours.Instant((ctx) => {
                        spawnGatherLightWindupRing(ctx.engine as EngineWithGatherLight, ctx.caster, GATHER_LIGHT_RING_COLOR);
                    }),
                },
            ],
        },
        {
            id: 'active',
            start: GATHER_LIGHT_PREFIRE_TIME,
            end: GATHER_LIGHT_PREFIRE_TIME + ACTIVE_DURATION,
            abilityPhase: AbilityPhase.Active,
            doNotRefund: true,
            castBehaviours: [
                {
                    timingStart: 'start',
                    behaviour: CastBehaviours.Instant((ctx) => {
                        const eng = ctx.engine as EngineWithGatherLight;
                        const pixel = getPixelTargetPosition([ctx.target], 0);
                        // Tiles that went dark between the pick and now no longer count; none left = nothing.
                        const cells = pixel ? litCells(eng, hitbox.resolveCells(ctx.caster, pixel)) : [];
                        if (cells.length === 0) return;
                        for (const { col, row } of cells) {
                            eng.addTileDarkness(col, row, GATHER_LIGHT_TILE_DARKNESS, {
                                unitId: ctx.caster.id,
                                abilityId: CARD_ID,
                            });
                        }
                        ctx.caster.getResource('light')?.add(lightGainFor(eng, ctx.caster, cells.length));
                        spawnGatherLightOrbs(eng, ctx.caster, cells);
                        if (hasLightImbuementResearch(eng, ctx.caster)) {
                            ctx.caster.addBuff(
                                new LightImbueBuff(),
                                eng.gameTime,
                                eng.roundNumber ?? 1,
                                eng.eventBus,
                            );
                        }
                    }),
                },
            ],
        },
        {
            id: 'cooldown',
            start: GATHER_LIGHT_PREFIRE_TIME + ACTIVE_DURATION,
            end: GATHER_LIGHT_PREFIRE_TIME + ACTIVE_DURATION + COOLDOWN_DURATION,
            abilityPhase: AbilityPhase.Cooldown,
        },
    ];
}

const BASE_TIMINGS = buildTimings(BASE_HITBOX);
const WIDE_TIMINGS = buildTimings(WIDE_HITBOX);

export const GatherLightAbility: AbilityStatic = defineAbility({
    id: CARD_ID,
    name: 'Gather Light',
    image: GATHER_LIGHT_IMAGE,
    resourceCost: null,
    rechargeTurns: 0,
    maxUses: MAX_USES,
    // Holds two casts but recovers one a round.
    recoverySeconds: ROUND_DURATION,
    prefireTime: GATHER_LIGHT_PREFIRE_TIME,
    windupMovement: 'medium',
    targets: [],
    /** Prep: Imbued Mace comes free when Light Imbuement research grants 0803 (tagged `secondary`). */
    attachedAbilityIds: [IMBUED_BAT_ABILITY_ID],
    abilityTimings: BASE_TIMINGS,
    getAbilityTimings(caster?: Unit): AbilityTimingInterval[] {
        return caster && isWide(getAbilityModifier(undefined, caster, CARD_ID)) ? WIDE_TIMINGS : BASE_TIMINGS;
    },
    aiSettings: { minRange: 0, maxRange: GATHER_LIGHT_CAST_RANGE },

    getRange: () => ({ minRange: 0, maxRange: GATHER_LIGHT_CAST_RANGE }),

    getTooltipText(gameState?: unknown): string[] {
        const mod = getAbilityModifier(gameState, undefined, CARD_ID);
        const wide = isWide(mod);
        const area = wide ? 'a 13-tile diamond' : 'a 3x3';
        const perTile = GATHER_LIGHT_LIGHT_PER_TILE;
        const lines = [`{Darkness ${GATHER_LIGHT_TILE_DARKNESS}} on each lit tile in ${area}, and gain {${perTile}} Light per tile`];
        const bonus = mod?.resourceGainFlat ?? 0;
        if (bonus > 0) lines.push(`Gain {${bonus}} more Light when a tile darkens`);
        if (hasLightImbuementResearch(gameState)) lines.push('Imbue your weapon');
        return lines;
    },

    renderTargetingPreview(
        gr: IAbilityPreviewGraphics,
        caster: Unit,
        _currentTargets: ResolvedTarget[],
        mouseWorld: { x: number; y: number },
    ): void {
        drawTileAreaTelegraph(gr, hitboxFor(caster).resolveCells(caster, mouseWorld), TELEGRAPH_STYLE);
    },

    renderActivePreview(
        gr: IAbilityPreviewGraphics,
        caster: Unit,
        activeAbility: ActiveAbility,
        gameTime: number,
    ): void {
        const elapsed = getCastElapsedAt(activeAbility, gameTime);
        if (elapsed >= GATHER_LIGHT_PREFIRE_TIME) return;
        const pixel = getPixelTargetPosition(activeAbility.targets, 0);
        if (!pixel) return;
        const t = Math.min(1, elapsed / GATHER_LIGHT_PREFIRE_TIME);
        drawTileAreaTelegraph(gr, hitboxFor(caster).resolveCells(caster, pixel), {
            ...TELEGRAPH_STYLE,
            fillAlpha: 0.2 + 0.6 * t,
            strokeAlpha: 0.85,
        });
    },
});
