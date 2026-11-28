/**
 * Gather Light (0804) committed-run E2E contracts.
 *
 * The caster marks a patch (3x3, or the 13-tile diamond with the `gather_light` research node) a couple
 * of tiles away. Every lit tile in it gets Darkness 1 and gives the caster 0.5 Light.
 */

import type { ScenarioDefinition } from '../../types';
import type { GameEngine } from '../../../game/GameEngine';
import {
    buildTinyBattleEngine,
    placePlayerFromLoadout,
    spawnTinyPlayerUnit,
    TINY_BATTLE_PLAYER_ID,
} from '../../harness/buildTinyBattleEngine';
import {
    GATHER_LIGHT_ABILITY_ID,
    GATHER_LIGHT_LIGHT_PER_TILE,
    GATHER_LIGHT_TILE_DARKNESS,
} from '../../../card_defs/08_light_core/0804_GatherLight/0804Constants';
import { CORE_ITEM_IDS } from '../../../character_defs/items';
import {
    LIGHT_NODE_CORE,
    LIGHT_NODE_GATHER_LIGHT,
    LIGHT_TREE_ID,
} from '../../../../../researchTrees/trees/light';
import { Light } from '../../../resources/Light';
import { LightSource } from '../../../game/lightSources/LightSource';
import { CELL_SIZE } from '../../../terrain/TerrainGrid';

const P = TINY_BATTLE_PLAYER_ID;
const BASELINE_GLOBAL_LIGHT = 3;
const EPSILON = 1e-6;

const CASTER_X = 5 * CELL_SIZE + CELL_SIZE / 2;
const CASTER_Y = 5 * CELL_SIZE + CELL_SIZE / 2;
/** Patch centre: two tiles below the caster, inside the 3-tile reach. */
const PATCH_TARGET = { x: CASTER_X, y: 7 * CELL_SIZE + CELL_SIZE / 2 };

const BASE_PATCH_TILES = 9;
const WIDE_PATCH_TILES = 13;
const BASE_PATCH_LIGHT = BASE_PATCH_TILES * GATHER_LIGHT_LIGHT_PER_TILE;
const WIDE_PATCH_LIGHT = WIDE_PATCH_TILES * GATHER_LIGHT_LIGHT_PER_TILE;

type TinyEngine = ReturnType<typeof buildTinyBattleEngine>;

function gatherLightOrders(engine: GameEngine) {
    const player = engine.getLocalPlayerUnit()!;
    return [{
        unitId: player.id,
        abilityId: GATHER_LIGHT_ABILITY_ID,
        targets: [{ type: 'pixel' as const, position: PATCH_TARGET }],
    }];
}

function buildPatchEngine(researchNodes: string[], lightMax: number): TinyEngine {
    const engine = buildTinyBattleEngine({ gridW: 12, gridH: 12, localPlayerId: P, grass: true });
    engine.setMissionLightConfig(true, BASELINE_GLOBAL_LIGHT);
    const { player } = placePlayerFromLoadout(engine, {
        playerId: P,
        world: { x: CASTER_X, y: CASTER_Y },
        equipment: [CORE_ITEM_IDS.LightCore],
        researchTrees: { [LIGHT_TREE_ID]: researchNodes },
    });
    // The pool is 5 by default; the wide patch gains more than that.
    const light = player.getResource('light') as Light;
    light.max = lightMax;
    light.current = 0;
    // Settle the displayed light grid so every tile of the patch reads as lit when the cast resolves.
    engine.applyInstantLightingPass();
    return engine;
}

function patchState(engine: GameEngine) {
    const light = engine.getLocalPlayerUnit()?.getResource('light');
    return { light: light?.current ?? NaN, entries: engine.state.tileDarkness.entries() };
}

function patchPasses(engine: GameEngine, tiles: number, expectedLight: number): boolean {
    const { light, entries } = patchState(engine);
    return (
        entries.length === tiles &&
        entries.every((e) => e.amount === GATHER_LIGHT_TILE_DARKNESS) &&
        Math.abs(light - expectedLight) < EPSILON
    );
}

function patchFailure(engine: GameEngine, tiles: number, expectedLight: number): string {
    const { light, entries } = patchState(engine);
    return [
        `light.current=${light} (expected ${expectedLight})`,
        `darkened tiles=${entries.length} (expected ${tiles})`,
        `amounts=${[...new Set(entries.map((e) => e.amount))].join(',') || 'none'} (expected ${GATHER_LIGHT_TILE_DARKNESS})`,
    ].join('; ');
}

export const gatherLightCommittedScenario: ScenarioDefinition = {
    id: 'gather_light_committed_e2e',
    title: 'Gather Light (0804): darkens a lit 3x3 patch and grants 0.5 Light per tile',
    category: 'ability',
    maxDurationMs: 4000,
    renderLighting: true,

    buildEngine: () => buildPatchEngine([LIGHT_NODE_CORE], 5),
    getInitialOrders: gatherLightOrders,
    assertPass: (engine) => patchPasses(engine, BASE_PATCH_TILES, BASE_PATCH_LIGHT),
    failureMessage: (engine) => patchFailure(engine, BASE_PATCH_TILES, BASE_PATCH_LIGHT),
};

/** Extra scenario: the research node changes the patch shape and the payout, a different branch of the ability. */
export const gatherLightWideScenario: ScenarioDefinition = {
    id: 'gather_light_wide_e2e',
    title: 'Gather Light (0804) + Gather Light research: a 13-tile diamond, 6.5 Light',
    category: 'ability',
    maxDurationMs: 4000,
    renderLighting: true,

    buildEngine: () => buildPatchEngine([LIGHT_NODE_CORE, LIGHT_NODE_GATHER_LIGHT], 50),
    getInitialOrders: gatherLightOrders,
    assertPass: (engine) => patchPasses(engine, WIDE_PATCH_TILES, WIDE_PATCH_LIGHT),
    failureMessage: (engine) => patchFailure(engine, WIDE_PATCH_TILES, WIDE_PATCH_LIGHT),
};

const TEAM_TORCH_ID = 'gather_light_team_torch';

/** A plain caster with room for the Light, plus a team-owned torch one tile away (an old Devour target). */
function buildTorchEngine(): TinyEngine {
    const engine = buildTinyBattleEngine({ gridW: 12, gridH: 12, localPlayerId: P, grass: true });
    engine.setMissionLightConfig(true, BASELINE_GLOBAL_LIGHT);

    const player = spawnTinyPlayerUnit(engine, {
        playerId: P,
        x: CASTER_X,
        y: CASTER_Y,
        abilities: [GATHER_LIGHT_ABILITY_ID],
    });
    const light = new Light();
    light.max = 50;
    player.attachResource(light, engine.eventBus);

    engine.addLightSource(new LightSource({
        id: TEAM_TORCH_ID,
        x: CASTER_X + CELL_SIZE,
        y: CASTER_Y,
        lightAmount: 4,
        radius: 2,
        decay: { roundCreated: 0, initialLightAmount: 4, initialRadius: 2, roundsTotal: 1000 },
        ownerUnitId: player.id,
        ownerAbilityId: '0601',
        teamId: player.teamId,
    }));
    // Settle the displayed light grid so the patch reads as lit when the cast resolves.
    engine.applyInstantLightingPass();
    return engine;
}

/** Active positive emitters other than the seeded torch: anything the cast left behind. */
function countOtherLightSources(engine: TinyEngine): number {
    return engine.lightSources.filter(
        (ls) => ls.active && ls.id !== TEAM_TORCH_ID && ls.lightAmount > 0 && ls.overlapMethod?.method !== 'base',
    ).length;
}

function torchActive(engine: TinyEngine): boolean {
    return engine.lightSources.some((ls) => ls.id === TEAM_TORCH_ID && ls.active);
}

function lightNow(engine: TinyEngine): number | string {
    return engine.getLocalPlayerUnit()?.getResource('light')?.current ?? 'missing';
}

/** Gather Light pays only for the patch: it leaves no light source and does not eat a nearby team torch. */
export const gatherLightNoLightSourceScenario: ScenarioDefinition = {
    id: 'gather_light_no_light_source_e2e',
    title: 'Gather Light (0804): pays the patch Light only, leaves no light source, spares a nearby torch',
    category: 'ability',
    maxDurationMs: 4000,
    renderLighting: true,

    buildEngine: buildTorchEngine,
    getInitialOrders: gatherLightOrders,

    assertPass(engine) {
        const light = engine.getLocalPlayerUnit()?.getResource('light');
        if (!light || Math.abs(light.current - BASE_PATCH_LIGHT) >= EPSILON) return false;
        return torchActive(engine) && countOtherLightSources(engine) === 0;
    },

    failureMessage(engine) {
        return [
            `light.current=${lightNow(engine)} (expected ${BASE_PATCH_LIGHT})`,
            `team torch active=${torchActive(engine)} (expected true)`,
            `other light sources=${countOtherLightSources(engine)} (expected 0)`,
        ].join('; ');
    },
};
