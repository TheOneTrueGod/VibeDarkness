/**
 * Standalone Garden nodes: high-level, deterministic scenarios for nodes grown from the ground
 * (`growGroundedGardenTree`) with no Garden Heart anywhere. A lone Thornspitter wakes, casts and hops inside its leash;
 * a grounded chain passes no damage on; a lone Hive Gourd keeps birthing. Assertions are about behaviour, not tuned
 * numbers.
 *
 * Harness notes (same as `gardenHeart.ts`): the runner auto-answers order pauses with `wait`; scripted hits run from a
 * small driver called at the top of `assertPass` (idempotent per stage); a far-future `wait` order keeps the runner
 * from treating a quiet battle as idle.
 */
import type { ScenarioDefinition } from '../../types';
import type { GameEngine } from '../../../game/GameEngine';
import type { Unit } from '../../../game/units/Unit';
import type { DamageTakenEvent } from '../../../game/EventBus';
import { CELL_SIZE } from '../../../terrain/TerrainGrid';
import { growGroundedGardenTree, type GardenGrowContext } from '../../../game/gardenHeart/growGardenTree';
import type { GardenNodeSpec } from '../../../game/gardenHeart/gardenTreeLayouts';
import {
    getNodeGroundAnchor,
    hasLivingChildren,
    peekNodeTreeState,
} from '../../../game/units/components/nodeTree';
import { peekBurrowHopState } from '../../../game/units/components/burrowHop';
import { peekSpawnerState } from '../../../game/units/components/spawnerComponent';
import { getTetherSegment } from '../../../game/tethers/tether';
import {
    HIVE_GOURD_ID,
    POD_MORTAR_ID,
    THORNSPITTER_ID,
    THORN_FANS_ABILITY_ID,
} from '../../../card_defs/16_enemy_garden_heart/gardenHeartConstants';
import { buildTinyBattleEngine, spawnTinyPlayerUnit, TINY_BATTLE_PLAYER_ID } from '../../harness/buildTinyBattleEngine';
import '../../../abilities/AbilityRegistry';

const SECTION = 'Garden Nodes';
const P1 = TINY_BATTLE_PLAYER_ID;
const TPS = 60;
const cell = (n: number): number => n * CELL_SIZE + CELL_SIZE / 2;
const holdOpen = (engine: GameEngine, unit: Unit, seconds: number): void => {
    engine.state.orderMgr.queueOrder(Math.round(seconds * TPS), { unitId: unit.id, abilityId: 'wait', targets: [] });
};
const growCtx = (engine: GameEngine): GardenGrowContext => engine as unknown as GardenGrowContext;
const waitOrder = (engine: GameEngine) => [{ unitId: engine.getLocalPlayerUnit()!.id, abilityId: 'wait', targets: [] }];

// ---------------------------------------------------------------------------------------------------------------
// Lone Thornspitter
// ---------------------------------------------------------------------------------------------------------------

interface LoneRun {
    node: Unit;
    anchor: { x: number; y: number };
    cast: boolean;
    hopped: boolean;
    maxFromAnchor: number;
}
const loneRuns = new WeakMap<GameEngine, LoneRun>();

export const gardenNodeLoneThornspitterScenario: ScenarioDefinition = {
    id: 'garden_node_lone_thornspitter',
    title: 'Garden nodes: a grounded Thornspitter wakes at the hero, casts Thorn Fans and hops, staying on its leash',
    category: 'general',
    generalSection: SECTION,
    // The first hop comes 5-7 s in and takes about a second and a half.
    maxDurationMs: 12000,
    buildEngine() {
        const engine = buildTinyBattleEngine({ gridW: 20, gridH: 10, localPlayerId: P1, grass: true });
        engine.enemyScalingPlayerCount = 1;
        // 6 tiles away: in sight and inside the Thornspitter's range. Its thorns and hop blasts must not end the scenario.
        const player = spawnTinyPlayerUnit(engine, { playerId: P1, x: cell(8), y: cell(5), abilities: [] });
        player.maxHp = player.hp = 9999;
        const anchor = { x: cell(14), y: cell(5) };
        const layout: GardenNodeSpec[] = [{ key: 'spit', kind: THORNSPITTER_ID, parent: null, angleDeg: 0, distancePx: 0 }];
        const node = growGroundedGardenTree(growCtx(engine), anchor, layout).get('spit')!;
        const run: LoneRun = { node, anchor, cast: false, hopped: false, maxFromAnchor: 0 };
        engine.eventBus.on('ability_used', (e) => {
            if (e.abilityId === THORN_FANS_ABILITY_ID) run.cast = true;
        });
        loneRuns.set(engine, run);
        holdOpen(engine, player, 11);
        return engine;
    },
    getInitialOrders: waitOrder,
    assertPass(engine) {
        const run = loneRuns.get(engine)!;
        if (peekBurrowHopState(run.node)?.burrow) run.hopped = true;
        run.maxFromAnchor = Math.max(run.maxFromAnchor, Math.hypot(run.node.x - run.anchor.x, run.node.y - run.anchor.y));
        const leash = peekNodeTreeState(run.node)!.tetherMaxLength ?? 0;
        // Pass once it has cast and finished a hop (back on the ground), never having strayed past its leash.
        return (
            run.cast &&
            run.hopped &&
            !peekBurrowHopState(run.node)?.burrow &&
            run.maxFromAnchor <= leash + 1 &&
            run.node.isAlive() &&
            getNodeGroundAnchor(run.node) !== null
        );
    },
    failureMessage(engine) {
        const run = loneRuns.get(engine);
        return `cast=${run?.cast} hopped=${run?.hopped} maxFromAnchor=${run?.maxFromAnchor.toFixed(1)} leash=${run ? peekNodeTreeState(run.node)?.tetherMaxLength : '?'}`;
    },
};

// ---------------------------------------------------------------------------------------------------------------
// Grounded chain: Thornspitter -> Pod Mortar -> ground
// ---------------------------------------------------------------------------------------------------------------

interface ChainRun {
    player: Unit;
    mortar: Unit;
    bud: Unit;
    stage: number;
    shelledHit?: { lost: number; resisted: number; shelled: boolean };
    openHit?: { lost: number; resisted: number; shelled: boolean };
    playerHpAtStart: number;
    mortarHpBeforeBudKill: number;
    mortarHpAfterBudKill: number;
    mortarHasStemAfterKill: boolean;
    playerHpAfterKills: number;
}
const chainRuns = new WeakMap<GameEngine, ChainRun>();

function hitMortar(engine: GameEngine, run: ChainRun, amount: number): { lost: number; resisted: number; shelled: boolean } {
    const before = run.mortar.hp;
    const shelled = hasLivingChildren(run.mortar);
    let resisted = 0;
    const listener = (e: DamageTakenEvent): void => {
        if (e.unitId === run.mortar.id) resisted = e.resisted ?? 0;
    };
    engine.eventBus.on('damage_taken', listener);
    run.mortar.takeDamage(amount, 'tester', engine.eventBus);
    engine.eventBus.off('damage_taken', listener);
    return { lost: before - run.mortar.hp, resisted, shelled };
}

function driveChain(engine: GameEngine): ChainRun {
    const run = chainRuns.get(engine)!;
    // All of it before the first hop (5 s), so nothing moves under the scripted hits.
    if (run.stage === 0 && engine.gameTick >= 2) {
        run.shelledHit = hitMortar(engine, run, 25);
        run.stage = 1;
    }
    if (run.stage === 1 && engine.gameTick >= 30) {
        run.mortarHpBeforeBudKill = run.mortar.hp;
        run.bud.takeDamage(run.bud.maxHp * 10, 'tester', engine.eventBus); // the Bud dies: the Mortar's Shell opens
        run.mortarHpAfterBudKill = run.mortar.hp;
        run.stage = 2;
    }
    if (run.stage === 2 && engine.gameTick >= 60) {
        run.openHit = hitMortar(engine, run, 25);
        run.stage = 3;
    }
    if (run.stage === 3 && engine.gameTick >= 90) {
        run.mortar.takeDamage(run.mortar.maxHp * 10, 'tester', engine.eventBus);
        run.mortarHasStemAfterKill = getTetherSegment(engine, run.mortar) !== undefined;
        run.playerHpAfterKills = run.player.hp;
        run.stage = 4;
    }
    return run;
}

export const gardenNodeGroundedChainScenario: ScenarioDefinition = {
    id: 'garden_node_grounded_chain',
    title: 'Garden nodes: in a grounded Thornspitter -> Pod Mortar chain, killing the Bud opens the Mortar and no kill passes damage on',
    category: 'general',
    generalSection: SECTION,
    maxDurationMs: 3000,
    buildEngine() {
        const engine = buildTinyBattleEngine({ gridW: 20, gridH: 10, localPlayerId: P1, grass: true });
        engine.enemyScalingPlayerCount = 1;
        // Far from the chain: it plays no part.
        const player = spawnTinyPlayerUnit(engine, { playerId: P1, x: cell(1), y: cell(1), abilities: [] });
        const layout: GardenNodeSpec[] = [
            { key: 'mortar', kind: POD_MORTAR_ID, parent: null, angleDeg: 0, distancePx: 0 },
            { key: 'bud', kind: THORNSPITTER_ID, parent: 'mortar', angleDeg: 0, distancePx: 3 * CELL_SIZE },
        ];
        const grown = growGroundedGardenTree(growCtx(engine), { x: cell(12), y: cell(7) }, layout);
        const mortar = grown.get('mortar')!;
        const bud = grown.get('bud')!;
        mortar.hp = mortar.maxHp = 1000; // survives the scripted hits
        chainRuns.set(engine, {
            player,
            mortar,
            bud,
            stage: 0,
            playerHpAtStart: player.hp,
            mortarHpBeforeBudKill: -1,
            mortarHpAfterBudKill: -1,
            mortarHasStemAfterKill: true,
            playerHpAfterKills: -1,
        });
        holdOpen(engine, player, 2.5);
        return engine;
    },
    getInitialOrders: waitOrder,
    assertPass(engine) {
        const run = driveChain(engine);
        if (run.stage < 4) return false;
        const first = run.shelledHit!;
        const second = run.openHit!;
        return (
            first.shelled &&
            first.resisted > 0 &&
            first.lost < 25 && // the Bud's Shell took the edge off
            !second.shelled &&
            second.resisted === 0 &&
            second.lost === 25 && // open once the Bud died: full damage
            run.mortarHpAfterBudKill === run.mortarHpBeforeBudKill && // killing the Bud costs the Mortar nothing
            !run.mortar.isAlive() &&
            !run.mortarHasStemAfterKill &&
            run.playerHpAfterKills === run.playerHpAtStart // no kill reached the hero (or anyone else)
        );
    },
    failureMessage(engine) {
        const run = chainRuns.get(engine);
        if (!run) return 'no run';
        return `stage=${run.stage} shelledHit=${JSON.stringify(run.shelledHit)} openHit=${JSON.stringify(run.openHit)} mortarHp=${run.mortarHpBeforeBudKill}->${run.mortarHpAfterBudKill} stemAfterKill=${run.mortarHasStemAfterKill} playerHp=${run.playerHpAtStart}->${run.playerHpAfterKills}`;
    },
};

// ---------------------------------------------------------------------------------------------------------------
// Lone Hive Gourd
// ---------------------------------------------------------------------------------------------------------------

interface GourdRun {
    gourd: Unit;
}
const gourdRuns = new WeakMap<GameEngine, GourdRun>();

export const gardenNodeLoneHiveGourdScenario: ScenarioDefinition = {
    id: 'garden_node_lone_hive_gourd',
    title: 'Garden nodes: a grounded Hive Gourd births a swarmling within its interval',
    category: 'general',
    generalSection: SECTION,
    maxDurationMs: 9000,
    buildEngine() {
        const engine = buildTinyBattleEngine({ gridW: 20, gridH: 10, localPlayerId: P1, grass: true });
        engine.enemyScalingPlayerCount = 1;
        const player = spawnTinyPlayerUnit(engine, { playerId: P1, x: cell(2), y: cell(5), abilities: [] });
        player.maxHp = player.hp = 9999; // the swarmling hunts the hero
        const layout: GardenNodeSpec[] = [{ key: 'gourd', kind: HIVE_GOURD_ID, parent: null, angleDeg: 0, distancePx: 0 }];
        const gourd = growGroundedGardenTree(growCtx(engine), { x: cell(14), y: cell(5) }, layout).get('gourd')!;
        gourdRuns.set(engine, { gourd });
        holdOpen(engine, player, 8);
        return engine;
    },
    getInitialOrders: waitOrder,
    assertPass(engine) {
        const { gourd } = gourdRuns.get(engine)!;
        const ids = peekSpawnerState(gourd)?.spawnedIds ?? [];
        const child = ids.length > 0 ? engine.getUnit(ids[0]!) : undefined;
        return !!child && child.characterId === 'swarmling' && child.teamId === gourd.teamId;
    },
    failureMessage(engine) {
        const run = gourdRuns.get(engine);
        return `spawned=${run ? (peekSpawnerState(run.gourd)?.spawnedIds.length ?? 'no spawner') : '?'}`;
    },
};

export const GARDEN_NODES_STANDALONE_SCENARIOS: ScenarioDefinition[] = [
    gardenNodeLoneThornspitterScenario,
    gardenNodeGroundedChainScenario,
    gardenNodeLoneHiveGourdScenario,
];
