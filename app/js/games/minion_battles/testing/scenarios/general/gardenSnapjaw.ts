/**
 * Snapjaw scenarios: a grounded Snapjaw (`growGroundedGardenTree`, no Garden Heart) gapes at the hero, lunges past its
 * short leash, bites, hangs on, and is reeled back inside the leash. A second scenario checks the Wild bite spares
 * plant kin and that nearest-in-range tracking skips kin.
 *
 * Harness notes (same as `gardenNodesStandalone.ts`): the runner auto-answers order pauses with `wait`; a far-future
 * `wait` order keeps the runner from treating a quiet battle as idle; `assertPass` reads state each tick.
 */
import type { ScenarioDefinition } from '../../types';
import type { GameEngine } from '../../../game/GameEngine';
import type { Unit } from '../../../game/units/Unit';
import { CELL_SIZE } from '../../../terrain/TerrainGrid';
import { growGroundedGardenTree, type GardenGrowContext } from '../../../game/gardenHeart/growGardenTree';
import type { GardenNodeSpec } from '../../../game/gardenHeart/gardenTreeLayouts';
import { getNodeLeashStretch, peekNodeTreeState } from '../../../game/units/components/nodeTree';
import {
    POD_MORTAR_ID,
    SNAPJAW_ID,
    SNAP_BITE_ABILITY_ID,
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
// Bite, latch, reel
// ---------------------------------------------------------------------------------------------------------------

interface BiteRun {
    node: Unit;
    anchor: { x: number; y: number };
    used: number;
    biteHits: number;
    /** The Snapjaw was past its leash once it had bitten (the leash really stretched). */
    stretchedAfterBite: boolean;
    /** Back inside the leash with no stretch left, after having stretched. */
    reeledBack: boolean;
}
const biteRuns = new WeakMap<GameEngine, BiteRun>();

export const gardenSnapjawBiteScenario: ScenarioDefinition = {
    id: 'garden_node_snapjaw_bite',
    title: 'Garden nodes: a Snapjaw gapes, lunges past its leash to bite the hero, hangs on, is reeled back inside its leash, and bites again',
    category: 'general',
    generalSection: SECTION,
    // Gape 2 s + lunge + latch 1 s + reel 0.5 s + cooldown 1 s is about 4.8 s a bite; a burrow hop (5-7 s in) can delay the second.
    maxDurationMs: 18000,
    buildEngine() {
        const engine = buildTinyBattleEngine({ gridW: 20, gridH: 10, localPlayerId: P1, grass: true });
        engine.enemyScalingPlayerCount = 1;
        // 4 tiles from the anchor: inside the bite's 200 px range, well past the 2-tile leash.
        const player = spawnTinyPlayerUnit(engine, { playerId: P1, x: cell(10), y: cell(5), abilities: [] });
        player.maxHp = player.hp = 9999;
        const anchor = { x: cell(14), y: cell(5) };
        const layout: GardenNodeSpec[] = [{ key: 'snap', kind: SNAPJAW_ID, parent: null, angleDeg: 0, distancePx: 0 }];
        const node = growGroundedGardenTree(growCtx(engine), anchor, layout).get('snap')!;
        const run: BiteRun = { node, anchor, used: 0, biteHits: 0, stretchedAfterBite: false, reeledBack: false };
        engine.eventBus.on('ability_used', (e) => {
            if (e.abilityId === SNAP_BITE_ABILITY_ID) run.used += 1;
        });
        engine.eventBus.on('damage_taken', (e) => {
            if (e.unitId === player.id && e.sourceUnitId === node.id) run.biteHits += 1;
        });
        biteRuns.set(engine, run);
        holdOpen(engine, player, 17);
        return engine;
    },
    getInitialOrders: waitOrder,
    assertPass(engine) {
        const run = biteRuns.get(engine)!;
        const state = peekNodeTreeState(run.node);
        const leash = state?.tetherMaxLength ?? 0;
        const dist = Math.hypot(run.node.x - run.anchor.x, run.node.y - run.anchor.y);
        if (run.biteHits >= 1 && !run.stretchedAfterBite && dist > leash + 1) run.stretchedAfterBite = true;
        if (run.stretchedAfterBite && !run.reeledBack && dist <= leash + 1 && getNodeLeashStretch(run.node) === null) {
            run.reeledBack = true;
        }
        return (
            run.used >= 1 &&
            Math.abs(leash - 2 * CELL_SIZE) <= 1 &&
            run.stretchedAfterBite &&
            run.reeledBack &&
            run.biteHits >= 2 &&
            run.node.isAlive()
        );
    },
    failureMessage(engine) {
        const run = biteRuns.get(engine);
        if (!run) return 'no run';
        const leash = peekNodeTreeState(run.node)?.tetherMaxLength;
        const dist = Math.hypot(run.node.x - run.anchor.x, run.node.y - run.anchor.y);
        return `used=${run.used} biteHits=${run.biteHits} stretchedAfterBite=${run.stretchedAfterBite} reeledBack=${run.reeledBack} leash=${leash} dist=${dist.toFixed(1)} stretch=${getNodeLeashStretch(run.node)}`;
    },
};

// ---------------------------------------------------------------------------------------------------------------
// Spares kin
// ---------------------------------------------------------------------------------------------------------------

interface KinRun {
    node: Unit;
    kin: Unit;
    biteHits: number;
    kinHitBySnapjaw: boolean;
}
const kinRuns = new WeakMap<GameEngine, KinRun>();

export const gardenSnapjawSparesKinScenario: ScenarioDefinition = {
    id: 'garden_node_snapjaw_spares_kin',
    title: 'Garden nodes: a Snapjaw bites the hero past a nearer plant-kin node and never damages the kin',
    category: 'general',
    generalSection: SECTION,
    maxDurationMs: 6000,
    buildEngine() {
        const engine = buildTinyBattleEngine({ gridW: 20, gridH: 10, localPlayerId: P1, grass: true });
        engine.enemyScalingPlayerCount = 1;
        // Hero 4 tiles west of the Snapjaw; a Pod Mortar (kin) 2 tiles north of it: nearer, and also in range.
        const player = spawnTinyPlayerUnit(engine, { playerId: P1, x: cell(10), y: cell(5), abilities: [] });
        player.maxHp = player.hp = 9999;
        const snapLayout: GardenNodeSpec[] = [{ key: 'snap', kind: SNAPJAW_ID, parent: null, angleDeg: 0, distancePx: 0 }];
        const kinLayout: GardenNodeSpec[] = [{ key: 'kin', kind: POD_MORTAR_ID, parent: null, angleDeg: 0, distancePx: 0 }];
        const node = growGroundedGardenTree(growCtx(engine), { x: cell(14), y: cell(5) }, snapLayout).get('snap')!;
        const kin = growGroundedGardenTree(growCtx(engine), { x: cell(14), y: cell(3) }, kinLayout).get('kin')!;
        const run: KinRun = { node, kin, biteHits: 0, kinHitBySnapjaw: false };
        engine.eventBus.on('damage_taken', (e) => {
            if (e.sourceUnitId !== node.id) return;
            if (e.unitId === player.id) run.biteHits += 1;
            if (e.unitId === kin.id) run.kinHitBySnapjaw = true;
        });
        kinRuns.set(engine, run);
        holdOpen(engine, player, 5.5);
        return engine;
    },
    getInitialOrders: waitOrder,
    assertPass(engine) {
        const run = kinRuns.get(engine)!;
        return run.biteHits >= 1 && !run.kinHitBySnapjaw && run.node.isAlive() && run.kin.isAlive();
    },
    failureMessage(engine) {
        const run = kinRuns.get(engine);
        return `biteHits=${run?.biteHits} kinHitBySnapjaw=${run?.kinHitBySnapjaw}`;
    },
};

export const GARDEN_SNAPJAW_SCENARIOS: ScenarioDefinition[] = [
    gardenSnapjawBiteScenario,
    gardenSnapjawSparesKinScenario,
];
