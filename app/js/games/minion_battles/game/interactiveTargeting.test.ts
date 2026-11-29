/**
 * Engine-level unit tests for interactive sequential targeting (Steps 1–2).
 *
 * These tests exercise the pause/resume mechanism added in unitAbilityTick.ts
 * without going through BattleSession or the UI layer.
 *
 * Scenario A: Engine pauses when a SelectTargetDef interval is entered on a
 *             preview order (targetsByLabel: {}).
 * Scenario B: Engine resumes and fires the blocked interval after the target is
 *             injected into targetsByLabel, then pauses again for the second
 *             punch, and both enemies take damage.
 * Scenario F: After final target injected, engine runs final hit then pauses (not waitingForOrders).
 * Scenario G: Light Blast playahead pauses before active interval; inject damages enemy.
 * Scenario H: Committed vs preview Light Blast damage timing matches within FIXED_DT.
 * Scenario I: Swing Mace deferred preview pauses before cast (windup lunge).
 * Scenario J: Swing Mace preview with positional target runs windup lunge before hit interval.
 */

import { describe, it, expect, vi, beforeAll } from 'vitest';
import { bumpEpoch, enterPreview, toCanonical, type SimTimeline } from './interaction/simTimeline';
import { resetGameObjectIdCounter } from './GameObject';
import { CELL_SIZE } from '../terrain/TerrainGrid';
import { GameEngine } from './GameEngine';
import type { Unit } from './units/Unit';
import type { BattleOrder, ResolvedTarget, SerializedGameState } from './types';
import {
    buildFinalizedSequentialTargetingOrder,
    buildPositionalTargetsFromLabels,
    isPurePassOrder,
    InteractiveTargetingSession,
} from './interaction/InteractiveTargetingSession';
import { spawnBrightLight } from '../abilities/brightKeyword';
import { findPreviewDeferredSelectLabel } from './interaction/selectTargetLookahead';
import { getEndedEarlyPreviewStop, isITSPreviewComplete } from './interaction/isITSPreviewComplete';
import { knockbackCtxFromEngine, tryApplyKnockbackByTier } from '../crowdControl/knockbackKeywords';
import { FIXED_DT, ITS_ENDED_EARLY_PLAYAHEAD_MAX_TICKS } from './gameConstants';
import { hitPauseTicks } from '../buffs/hitPause';
import { DEFAULT_HIT_STOP_SECONDS } from './time/timeConstants';
import { getAbility, registerAbilityForTest } from '../abilities/AbilityRegistry';
import { AbilityPhase } from '../abilities/abilityTimings';
import { defineAbility } from '../abilities/defineAbility';
import { CastBehaviours } from '../abilities/CastBehaviours';
import { nullHitbox } from '../hitboxes';
import { SwingBatCard } from '../card_defs/0115_SwingBat/0115Ability';
import { LIGHT_BLAST_DAMAGE, LIGHT_BLAST_LIGHT_COST } from '../card_defs/08_light_core/0801_LightBlast/0801Ability';
import { BloodMendAbility_0301, BLOOD_MEND_WINDUP_DURATION } from '../card_defs/03_blood_mage/0301_BloodMend/0301Ability';
import { SHIELD_BUFF_TYPE } from '../buffs/ShieldBuff';
import type { WindupLungePayload } from '../abilities/WindupLunge';
import { DEFAULT_MELEE_LUNGE, DEFAULT_UNIT_RADIUS } from './units/unit_defs/unitConstants';
import {
    buildMeleeSelectOrderTargets,
    clampSelectTarget,
    getSelectTargetDefsFromTimings,
    resolveSelectTargetLockOnCandidates,
} from '../abilities/targeting';
import {
    buildTinyBattleEngine,
    spawnTinyPlayerUnit,
    TINY_BATTLE_PLAYER_ID,
} from '../testing/harness/buildTinyBattleEngine';
import { createTargetDummyAtWorld } from '../testing/fixtures/targetDummies';
import { initializeAbilityRuntimeForUnit } from '../abilities/abilityUses';
import { Light } from '../resources/Light';
import type { MinionBattlesApi } from '../api/minionBattlesApi';
import type { PlayerState } from '../../../types';
import { BattleSession } from './BattleSession';
import { persistInPlaceCommittedTargetingOrderFor } from './sessionOrders';
import { BattleNet } from './battlenet/BattleNet';
import type { LobbyClient } from '../../../LobbyClient';
import { OrderManager } from './managers/OrderManager';
import { hashOrderId } from './battlenet/helpers/orderHashing';
import { TerrainType } from '../terrain/TerrainType';
import { Movement } from '../resources/Movement';
import { WAIT_ABILITY_MODE_MEDIUM } from '../abilities/WaitAbility';
import { ONE_PIXEL_TARGET } from '../card_defs/throwSharedTimings';
import { computeAbilityModifiersFromResearch } from '../../../researchTrees/evaluator';
import { getAbilityTagsForId } from '../abilities/Ability';
import {
    EARTH_NODE_RAPID_THROW,
    EARTH_TREE_ID,
} from '../../../researchTrees/trees/earth';
import { resolveItsSelectTargetForClick } from './interaction/itsCanvasInput';
import { stubNetAdapter } from './testNetAdapter';

/** Digging Claws ability id — matches `0534Ability.ts`. */
const DIGGING_CLAWS_ABILITY_ID = '0534';
const DIGGING_CLAWS_DASH_LABEL = 'Direction to dash';
/** Rock column block used by earth-core digging-claws scenarios. */
const DC_ROCK_START_COL = 5;
const DC_ROCK_END_COL = 6;
const DC_ROCK_START_ROW = 2;
const DC_ROCK_END_ROW = 8;

/** Double Punch ability id — matches `DoublePunchAbility.id` in `0116Ability.ts`. */
const DOUBLE_PUNCH_ABILITY_ID = '0116';
/** Punch (0120) — single melee strike used for edge-range lock-on regression. */
const PUNCH_ABILITY_ID = '0120';
const PUNCH_TARGET_LABEL = 'Target';
/** Logical reach from `0120Ability.ts` / `defineMeleeStrike` (exclusive of unit-radius padding). */
const PUNCH_MAX_RANGE = 30;
/** Windup lunge distance from `0120Ability.ts` — extends `getRange().maxRange` by this much. */
const PUNCH_LUNGE_DISTANCE = 10;
/** SelectTargetDef labels on Double Punch timings. */
const DOUBLE_PUNCH_TARGET_1_LABEL = 'Target 1';
const DOUBLE_PUNCH_TARGET_2_LABEL = 'Target 2';

/** Matches `0801Ability` `PREFIRE_TIME`. */
const LIGHT_BLAST_ID = '0801';
const LIGHT_BLAST_PREFIRE = 0.4;
/** SelectTargetDef label on Light Blast timings. */
const LIGHT_BLAST_TARGET_LABEL = 'Target';
/** Blood Mend (0301) ability id and its SelectTargetDef label — matches `0301Ability.ts`. */
const BLOOD_MEND_ABILITY_ID = BloodMendAbility_0301.id;
const BLOOD_MEND_TARGET_LABEL = 'Ally';

beforeAll(() => {
    if (globalThis.requestAnimationFrame === undefined) {
        vi.stubGlobal(
            'requestAnimationFrame',
            (cb: FrameRequestCallback) => setTimeout(() => cb(performance.now()), 0) as unknown as number,
        );
        vi.stubGlobal('cancelAnimationFrame', (id: number) =>
            clearTimeout(id as unknown as ReturnType<typeof setTimeout>),
        );
    }
});

// Do not unstub: tests here start sessions whose engine loop keeps a pending requestAnimationFrame timeout at
// file teardown; unstubbing makes it throw `requestAnimationFrame is not defined` as an unhandled error.
// Each test file runs in its own isolated worker, so the stub cannot leak into other files.

function makeApiStub(): MinionBattlesApi {
    return {
        setCurrentPlayerId: vi.fn(),
        sendMessage: vi.fn().mockResolvedValue({ messageId: 1 }),
    } as unknown as MinionBattlesApi;
}

/**
 * A teammate pass with the fixed 2 s (medium) wait, which outlasts a short preview, so the teammate cannot join a parallel pause during the
 * playahead (which would correctly force a rollback commit).
 */
function makeLongPassOrder(unitId: string): BattleOrder {
    return { ...makePurePassOrder(unitId), abilityMode: WAIT_ABILITY_MODE_MEDIUM };
}

function makePurePassOrder(unitId: string): BattleOrder {
    return {
        unitId,
        abilityId: 'wait',
        targets: [],
        endTurn: true,
    };
}

interface LightBlastSessionFixture {
    session: BattleSession;
    engine: GameEngine;
    casterUnitId: string;
    remoteUnitId: string;
    atTick: number;
    blastPixel: { x: number; y: number };
}

/** Host session paused at a parallel batch with Light Blast on the local caster. */
async function mountLightBlastSessionFixture(
    opts?: { onVictory?: (missionResult: string, hungerLoss?: number) => void },
): Promise<LightBlastSessionFixture> {
    const session = new BattleSession({
        api: makeApiStub(),
        missionId: 'dark_awakening',
        playerId: 'p1',
        isHost: true,
        ...(opts?.onVictory ? { onVictory: opts.onVictory } : {}),
    });
    const players: Record<string, PlayerState> = {
        p1: { id: 'p1', name: 'P1', color: '#fff' },
        p2: { id: 'p2', name: 'P2', color: '#000' },
    };
    const characterSelections = { p1: 'warrior', p2: 'ranger' };

    await session.load({
        players,
        characterSelections,
        battleSeed: 1,
    });
    const engine = session.getEngine()!;
    engine.stop();

    for (let i = 0; i < 400; i++) {
        (engine as unknown as { fixedUpdate(dt: number): void }).fixedUpdate(FIXED_DT);
        const batch = engine.waitingForOrders;
        if (batch?.waiters.some((w) => w.ownerId === 'p1') && batch.waiters.length >= 2) {
            const casterUnitId = engine.state.orderMgr.getActiveOrderWaiterForPlayer('p1')?.unitId;
            const remoteUnitId = batch.waiters.find((w) => w.ownerId === 'p2')?.unitId;
            if (casterUnitId && remoteUnitId) {
                const caster = engine.getUnit(casterUnitId)!;
                caster.abilities = [LIGHT_BLAST_ID];
                initializeAbilityRuntimeForUnit(caster);
                const light = new Light();
                caster.attachResource(light, engine.eventBus);
                light.add(LIGHT_BLAST_LIGHT_COST);

                const blastPixel = { x: caster.x + 30, y: caster.y };
                const enemy = createTargetDummyAtWorld(engine, blastPixel.x, blastPixel.y, {
                    id: 'enemy_commit_test',
                    hp: 100,
                });
                initializeAbilityRuntimeForUnit(enemy);
                engine.addUnit(enemy, 'initialGameSpawn');

                return {
                    session,
                    engine,
                    casterUnitId,
                    remoteUnitId,
                    atTick: batch.atTick,
                    blastPixel,
                };
            }
        }
    }
    throw new Error('expected parallel pause for p1 and p2');
}

function runLightBlastPreviewToDone(
    session: BattleSession,
    casterUnitId: string,
    blastPixel: { x: number; y: number },
): void {
    const engine = session.getEngine()!;
    const caster = engine.getUnit(casterUnitId)!;
    const its = session.interactiveTargeting;

    its.begin(
        {
            unitId: casterUnitId,
            abilityId: LIGHT_BLAST_ID,
            targets: [],
            endTurn: true,
        },
        session,
    );

    const paused = stepUntil(engine, () => engine.waitingForTargetInput?.label === LIGHT_BLAST_TARGET_LABEL, 120);
    expect(paused).toBe(true);

    its.resolveTarget(
        LIGHT_BLAST_TARGET_LABEL,
        { type: 'pixel', position: blastPixel },
        session,
    );

    const done = stepUntil(
        engine,
        () => engine.isPaused && caster.activeAbilities.length === 0 && engine.waitingForOrders == null,
        300,
    );
    expect(done).toBe(true);
}

/** Swing Mace — matches `SwingBatCard.abilityId` in `0115Ability.ts`. */
const SWING_BAT_ABILITY_ID = SwingBatCard.abilityId;
/** SelectTargetDef label on Swing Mace timings. */
const SWING_BAT_TARGET_LABEL = 'Target';
/** Matches `0115Ability` windup interval end. */
const SWING_BAT_WINDUP_END = 0.2;
/** Hitbox reach before lunge extension — matches `0115Ability` `BASE_MAX_RANGE`. */
const SWING_BAT_HITBOX_MAX_RANGE = 25;

interface SwingBatFixture {
    engine: ReturnType<typeof buildTinyBattleEngine>;
    player: Unit;
    aimPixel: { x: number; y: number };
}

/** Player with Swing Mace; aim point at max lunge+hitbox range east. */
function buildSwingBatFixture(): SwingBatFixture {
    resetGameObjectIdCounter(1);

    const engine = buildTinyBattleEngine({
        gridW: 16,
        gridH: 10,
        localPlayerId: TINY_BATTLE_PLAYER_ID,
        grass: true,
    });

    const playerX = 5 * CELL_SIZE + CELL_SIZE / 2;
    const playerY = 5 * CELL_SIZE + CELL_SIZE / 2;
    const player = spawnTinyPlayerUnit(engine, {
        playerId: TINY_BATTLE_PLAYER_ID,
        x: playerX,
        y: playerY,
        abilities: [SWING_BAT_ABILITY_ID],
    });

    const aimPixel = {
        x: playerX + SWING_BAT_HITBOX_MAX_RANGE + DEFAULT_MELEE_LUNGE,
        y: playerY,
    };

    return { engine, player, aimPixel };
}

// ──────────────────────────────────────────────────────────────────────────────
// Helpers
// ──────────────────────────────────────────────────────────────────────────────

/** Step engine forward one tick at a time until predicate returns true or limit reached. */
function stepUntil(
    engine: ReturnType<typeof buildTinyBattleEngine>,
    predicate: () => boolean,
    maxTicks = 300,
): boolean {
    for (let i = 0; i < maxTicks; i++) {
        if (predicate()) return true;
        engine.stepSimulationFixedTicks(1);
    }
    return predicate();
}

function getCastElapsed(engine: GameEngine, player: Unit, abilityId: string): number {
    const active = player.activeAbilities.find(a => a.abilityId === abilityId);
    if (!active) return -1;
    return engine.gameTime - active.startTime;
}

/**
 * A select at cast time `selectStart` pauses at the end of the gate tick. That tick processes the
 * cast up to `selectStart` (so effects at or before it are already applied), and the select enters on
 * the following tick. The global clock at the pause is therefore within one fixed tick after the start.
 */
function expectSelectPausedAtGate(elapsed: number, selectStart: number): void {
    expect(elapsed).toBeGreaterThanOrEqual(selectStart - 1e-9);
    expect(elapsed).toBeLessThanOrEqual(selectStart + FIXED_DT + 1e-9);
}

interface LightBlastFixture {
    engine: ReturnType<typeof buildTinyBattleEngine>;
    player: Unit;
    enemy: Unit;
    blastPixel: { x: number; y: number };
}

/** Player with Light Blast + light resource; enemy dummy inside blast radius at `blastPixel`. */
function buildLightBlastFixture(): LightBlastFixture {
    resetGameObjectIdCounter(1);

    const engine = buildTinyBattleEngine({
        gridW: 12,
        gridH: 10,
        localPlayerId: TINY_BATTLE_PLAYER_ID,
        grass: true,
    });

    const playerX = 5 * CELL_SIZE + CELL_SIZE / 2;
    const playerY = 5 * CELL_SIZE + CELL_SIZE / 2;
    const player = spawnTinyPlayerUnit(engine, {
        playerId: TINY_BATTLE_PLAYER_ID,
        x: playerX,
        y: playerY,
        abilities: [LIGHT_BLAST_ID],
    });

    const light = new Light();
    player.attachResource(light, engine.eventBus);
    light.add(LIGHT_BLAST_LIGHT_COST);

    const blastPixel = { x: playerX + 30, y: playerY };
    const enemy = createTargetDummyAtWorld(engine, blastPixel.x, blastPixel.y, {
        id: 'enemy_1',
        hp: 100,
    });
    initializeAbilityRuntimeForUnit(enemy);
    engine.addUnit(enemy, 'initialGameSpawn');

    return { engine, player, enemy, blastPixel };
}

function stepUntilEnemyDamaged(
    engine: GameEngine,
    player: Unit,
    enemy: Unit,
    abilityId: string,
    initialHp: number,
    maxTicks = 300,
): { damaged: boolean; elapsedAtDamage: number | null } {
    for (let i = 0; i < maxTicks; i++) {
        engine.stepSimulationFixedTicks(1);
        if (enemy.hp < initialHp) {
            return { damaged: true, elapsedAtDamage: getCastElapsed(engine, player, abilityId) };
        }
        if (player.activeAbilities.length === 0) break;
    }
    return { damaged: false, elapsedAtDamage: null };
}

interface DoublePunchParityFixture {
    engine: GameEngine;
    player: Unit;
    e1: Unit;
    e2: Unit;
}

/** Identical Double Punch layout: player centre, e1 right, e2 below (Scenario B geometry). */
function buildDoublePunchParityFixture(): DoublePunchParityFixture {
    resetGameObjectIdCounter(1);

    const engine = buildTinyBattleEngine({
        gridW: 12,
        gridH: 10,
        localPlayerId: TINY_BATTLE_PLAYER_ID,
        grass: true,
    });

    const playerX = 5 * CELL_SIZE + CELL_SIZE / 2;
    const playerY = 5 * CELL_SIZE + CELL_SIZE / 2;
    const player = spawnTinyPlayerUnit(engine, {
        playerId: TINY_BATTLE_PLAYER_ID,
        x: playerX,
        y: playerY,
        abilities: [DOUBLE_PUNCH_ABILITY_ID],
    });

    const e1 = createTargetDummyAtWorld(engine, playerX + 42, playerY, { id: 'enemy_1', hp: 100 });
    initializeAbilityRuntimeForUnit(e1);
    engine.addUnit(e1, 'initialGameSpawn');

    const e2 = createTargetDummyAtWorld(engine, playerX, playerY + 45, { id: 'enemy_2', hp: 100 });
    initializeAbilityRuntimeForUnit(e2);
    engine.addUnit(e2, 'initialGameSpawn');

    stepUntil(engine, () => engine.waitingForOrders != null);

    return { engine, player, e1, e2 };
}

function doublePunchAbilityActive(player: Unit): boolean {
    return player.activeAbilities.some((a) => a.abilityId === DOUBLE_PUNCH_ABILITY_ID);
}

function stepUntilDoublePunchComplete(engine: GameEngine, player: Unit): void {
    const done = stepUntil(engine, () => !doublePunchAbilityActive(player), 300);
    expect(done).toBe(true);
}

function stepEngineToGameTick(engine: GameEngine, targetTick: number): void {
    const extra = targetTick - engine.gameTick;
    expect(extra).toBeGreaterThanOrEqual(0);
    if (extra > 0) {
        engine.stepSimulationFixedTicks(extra);
    }
    expect(engine.gameTick).toBe(targetTick);
}

function alignEnginesToSameTick(engineA: GameEngine, engineB: GameEngine): number {
    const targetTick = Math.max(engineA.gameTick, engineB.gameTick);
    for (const engine of [engineA, engineB]) {
        // Committed runs freeze at `waitingForOrders`; unfreeze so both can reach `targetTick`.
        if (engine.waitingForOrders != null) {
            engine.state.orderMgr.waitingForOrders = null;
            engine.isPaused = false;
        }
        stepEngineToGameTick(engine, targetTick);
    }
    return targetTick;
}

function injectInteractiveTarget(
    engine: GameEngine,
    player: Unit,
    label: string,
    target: ResolvedTarget,
): void {
    const active = player.activeAbilities.find((a) => a.abilityId === DOUBLE_PUNCH_ABILITY_ID);
    expect(active).toBeDefined();
    if (!active!.targetsByLabel) active!.targetsByLabel = {};
    active!.targetsByLabel[label] = target;
    engine.waitingForTargetInput = null;
    engine.isPaused = false;
}

/** Mirrors `InteractiveTargetingSession.resolveTarget` positional-target injection. */
function injectInteractiveMeleeTarget(
    engine: GameEngine,
    player: Unit,
    abilityId: string,
    label: string,
    labelTarget: ResolvedTarget,
    orderPositionalTargets: ResolvedTarget[],
): void {
    const active = player.activeAbilities.find((a) => a.abilityId === abilityId);
    expect(active).toBeDefined();
    if (orderPositionalTargets.length > 0) {
        active!.targets = orderPositionalTargets.map((t) => ({ ...t }));
    }
    if (!active!.targetsByLabel) active!.targetsByLabel = {};
    const primaryIdx = active!.targets.findIndex(
        (t) => t.type === labelTarget.type
            && (t.type === 'unit'
                ? t.unitId === (labelTarget as { unitId?: string }).unitId
                : t.position?.x === (labelTarget as { position?: { x: number } }).position?.x
                    && t.position?.y === (labelTarget as { position?: { y: number } }).position?.y),
    );
    active!.targetsByLabel[label] = primaryIdx >= 0 ? active!.targets[primaryIdx]! : labelTarget;
    engine.waitingForTargetInput = null;
    engine.isPaused = false;
}

function waitForTargetLabel(engine: GameEngine, label: string): void {
    const paused = stepUntil(
        engine,
        () => engine.waitingForTargetInput?.label === label,
        120,
    );
    expect(paused).toBe(true);
}

function assertRuntimeParity(committed: GameEngine, interactive: GameEngine): void {
    expect(interactive.getRuntimeFingerprintHex()).toBe(committed.getRuntimeFingerprintHex());
    for (const unitA of committed.units) {
        const unitB = interactive.getUnit(unitA.id);
        expect(unitB).toBeDefined();
        expect(unitB!.hp).toBe(unitA.hp);
        expect(Math.floor(unitB!.x)).toBe(Math.floor(unitA.x));
        expect(Math.floor(unitB!.y)).toBe(Math.floor(unitA.y));
    }
}

interface DoublePunchOrderExtras {
    movePath?: { col: number; row: number }[];
    movementByLabel?: Record<string, { movePath: { col: number; row: number }[] }>;
}

function runCommittedDoublePunch(
    fixture: DoublePunchParityFixture,
    extras: DoublePunchOrderExtras = {},
): GameEngine {
    const { engine, player, e1, e2 } = fixture;

    engine.state.orderMgr.applyOrder({
        unitId: player.id,
        abilityId: DOUBLE_PUNCH_ABILITY_ID,
        targets: [
            { type: 'unit', unitId: e1.id },
            { type: 'unit', unitId: e2.id },
        ],
        endTurn: true,
        ...extras,
    });

    stepUntilDoublePunchComplete(engine, player);
    return engine;
}

/** Engine-side in-place commit: clear preview flags and unpause (no BattleNet / no restore). */
function simulateInPlaceCommitEngineStep(engine: GameEngine): void {
    engine.isSequentialTargetingPreview = false;
    engine.sequentialTargetingPreviewCast = null;
    engine.waitingForTargetInput = null;
    engine.isPaused = false;
}

function runInteractiveDoublePunch(
    fixture: DoublePunchParityFixture,
    extras: DoublePunchOrderExtras & {
        movementByLabelAtTarget2Pause?: { movePath: { col: number; row: number }[] };
    } = {},
): GameEngine {
    const { engine, player, e1, e2 } = fixture;

    engine.isSequentialTargetingPreview = true;
    engine.sequentialTargetingPreviewCast = {
        unitId: player.id,
        abilityId: DOUBLE_PUNCH_ABILITY_ID,
        startRound: engine.roundNumber, beganAtGameTime: engine.gameTime,
    };

    engine.state.orderMgr.applyOrder({
        unitId: player.id,
        abilityId: DOUBLE_PUNCH_ABILITY_ID,
        targets: [],
        targetsByLabel: {},
        endTurn: true,
        ...(extras.movePath ? { movePath: extras.movePath } : {}),
    });

    waitForTargetLabel(engine, DOUBLE_PUNCH_TARGET_1_LABEL);
    injectInteractiveTarget(engine, player, DOUBLE_PUNCH_TARGET_1_LABEL, { type: 'unit', unitId: e1.id });

    waitForTargetLabel(engine, DOUBLE_PUNCH_TARGET_2_LABEL);
    if (extras.movementByLabelAtTarget2Pause) {
        const active = player.activeAbilities.find((a) => a.abilityId === DOUBLE_PUNCH_ABILITY_ID);
        expect(active).toBeDefined();
        if (!active!.movementByLabel) active!.movementByLabel = {};
        active!.movementByLabel[DOUBLE_PUNCH_TARGET_2_LABEL] = extras.movementByLabelAtTarget2Pause;
    }
    injectInteractiveTarget(engine, player, DOUBLE_PUNCH_TARGET_2_LABEL, { type: 'unit', unitId: e2.id });

    stepUntilDoublePunchComplete(engine, player);
    return engine;
}

// ──────────────────────────────────────────────────────────────────────────────
// Tests
// ──────────────────────────────────────────────────────────────────────────────

describe('interactive sequential targeting', () => {
    /**
     * Scenario A — engine pauses at first SelectTargetDef interval.
     *
     * Submit a preview order for Double Punch (0116) with targetsByLabel: {} (empty, no
     * pre-filled targets). The engine should block the "punch1" interval and set
     * engine.waitingForTargetInput to { label: 'Target 1', ... }.
     */
    it('Scenario A: engine sets waitingForTargetInput when SelectTargetDef interval is entered', () => {
        resetGameObjectIdCounter(1);

        const engine = buildTinyBattleEngine({
            gridW: 12,
            gridH: 10,
            localPlayerId: TINY_BATTLE_PLAYER_ID,
            grass: true,
        });

        // Place player and two enemies within punch range (MAX_RANGE = 30 px).
        const playerX = 5 * CELL_SIZE + CELL_SIZE / 2;
        const playerY = 5 * CELL_SIZE + CELL_SIZE / 2;
        const player = spawnTinyPlayerUnit(engine, {
            playerId: TINY_BATTLE_PLAYER_ID,
            x: playerX,
            y: playerY,
            abilities: ['0116'],
        });

        // Enemies within 30 px of player (same cell is fine for test purposes).
        const e1 = createTargetDummyAtWorld(engine, playerX + 20, playerY, { id: 'enemy_1', hp: 100 });
        initializeAbilityRuntimeForUnit(e1);
        engine.addUnit(e1, 'initialGameSpawn');

        const e2 = createTargetDummyAtWorld(engine, playerX + 25, playerY, { id: 'enemy_2', hp: 100 });
        initializeAbilityRuntimeForUnit(e2);
        engine.addUnit(e2, 'initialGameSpawn');

        // Advance until the engine pauses waiting for player orders.
        const gotWaitingForOrders = stepUntil(engine, () => engine.waitingForOrders != null);
        expect(gotWaitingForOrders).toBe(true);

        // Queue the preview order: targetsByLabel: {} signals interactive mode.
        engine.state.orderMgr.applyOrder({
            unitId: player.id,
            abilityId: '0116',
            targets: [],
            targetsByLabel: {},
            endTurn: true,
        });

        // Step forward up to 120 ticks (≈2 seconds of sim time at 60 Hz);
        // the punch1 interval fires at ability-elapsed 0.2 s = 12 ticks.
        // We step one tick at a time and stop as soon as waitingForTargetInput is set.
        let pausedForTarget = false;
        for (let i = 0; i < 120; i++) {
            engine.stepSimulationFixedTicks(1);
            if (engine.waitingForTargetInput !== null) {
                pausedForTarget = true;
                break;
            }
        }

        expect(pausedForTarget).toBe(true);
        expect(engine.waitingForTargetInput).not.toBeNull();
        expect(engine.waitingForTargetInput!.label).toBe('Target 1');
        expect(engine.waitingForTargetInput!.unitId).toBe(player.id);
        expect(engine.waitingForTargetInput!.abilityId).toBe('0116');
        // The isPaused flag should be set (blocks the live loop).
        expect(engine.isPaused).toBe(true);

        engine.destroy();
    });

    /**
     * Pre-tick lookahead gate: while waitingForTargetInput is set, stepSimulationFixedTicks
     * must not advance gameTime or gameTick (frozen until the player picks).
     */
    it('stepSimulationFixedTicks does not advance gameTime while waitingForTargetInput', () => {
        resetGameObjectIdCounter(1);

        const engine = buildTinyBattleEngine({
            gridW: 12,
            gridH: 10,
            localPlayerId: TINY_BATTLE_PLAYER_ID,
            grass: true,
        });

        const playerX = 5 * CELL_SIZE + CELL_SIZE / 2;
        const playerY = 5 * CELL_SIZE + CELL_SIZE / 2;
        const player = spawnTinyPlayerUnit(engine, {
            playerId: TINY_BATTLE_PLAYER_ID,
            x: playerX,
            y: playerY,
            abilities: ['0116'],
        });

        const e1 = createTargetDummyAtWorld(engine, playerX + 20, playerY, { id: 'enemy_1', hp: 100 });
        initializeAbilityRuntimeForUnit(e1);
        engine.addUnit(e1, 'initialGameSpawn');

        stepUntil(engine, () => engine.waitingForOrders != null);

        engine.state.orderMgr.applyOrder({
            unitId: player.id,
            abilityId: '0116',
            targets: [],
            targetsByLabel: {},
            endTurn: true,
        });

        stepUntil(engine, () => engine.waitingForTargetInput !== null);

        const frozenTime = engine.gameTime;
        const frozenTick = engine.gameTick;
        engine.stepSimulationFixedTicks(5);
        expect(engine.gameTime).toBe(frozenTime);
        expect(engine.gameTick).toBe(frozenTick);

        engine.destroy();
    });

    /**
     * Scenario B — engine resumes and fires both punch intervals after targets are injected.
     *
     * Continues from the state of Scenario A. After injecting Target 1, the engine should
     * transition to waiting for Target 2, then after injecting Target 2 both enemies take damage.
     */
    it('Scenario B: engine resumes after target injection and both enemies take damage', () => {
        resetGameObjectIdCounter(1);

        const engine = buildTinyBattleEngine({
            gridW: 12,
            gridH: 10,
            localPlayerId: TINY_BATTLE_PLAYER_ID,
            grass: true,
        });

        // Place player in the centre and two enemies at right angles so each punch
        // hits only its own target.
        //
        // The meleeLineHitbox(30, 20) has effective reach = 30 + DEFAULT_UNIT_RADIUS (20) = 50 px
        // (full maxRange) and hit tolerance = unit.radius (18) + lineThickness (20) = 38 px.
        //
        // To ensure punch1 (aimed right at e1) does NOT hit e2, e2 must be > 38 px below the
        // horizontal line. e2 is placed at +45 px below (distance 45 > 38). ✓
        //
        // To ensure punch2 (aimed down at e2) does NOT hit e1, e1 must be > 38 px to the right
        // of the vertical line. e1 is placed at +42 px to the right (distance 42 > 38). ✓
        const playerX = 5 * CELL_SIZE + CELL_SIZE / 2;
        const playerY = 5 * CELL_SIZE + CELL_SIZE / 2;
        const player = spawnTinyPlayerUnit(engine, {
            playerId: TINY_BATTLE_PLAYER_ID,
            x: playerX,
            y: playerY,
            abilities: ['0116'],
        });

        // e1: 42 px to the right of player (within rightward punch1 line, outside downward punch2 line).
        const e1 = createTargetDummyAtWorld(engine, playerX + 42, playerY, { id: 'enemy_1', hp: 100 });
        initializeAbilityRuntimeForUnit(e1);
        engine.addUnit(e1, 'initialGameSpawn');

        // e2: 45 px below player (within downward punch2 line, outside rightward punch1 line).
        const e2 = createTargetDummyAtWorld(engine, playerX, playerY + 45, { id: 'enemy_2', hp: 100 });
        initializeAbilityRuntimeForUnit(e2);
        engine.addUnit(e2, 'initialGameSpawn');

        const e1InitialHp = e1.hp;
        const e2InitialHp = e2.hp;

        // Advance until waiting for orders.
        stepUntil(engine, () => engine.waitingForOrders != null);

        // Submit preview order — targetsByLabel: {} enables interactive mode.
        engine.state.orderMgr.applyOrder({
            unitId: player.id,
            abilityId: '0116',
            targets: [],
            targetsByLabel: {},
            endTurn: true,
        });

        // ── Resolve Target 1 ──
        let pausedForTarget1 = false;
        for (let i = 0; i < 120; i++) {
            engine.stepSimulationFixedTicks(1);
            if (engine.waitingForTargetInput?.label === 'Target 1') {
                pausedForTarget1 = true;
                break;
            }
        }
        expect(pausedForTarget1).toBe(true);

        // Inject e1 as Target 1 and resume engine.
        const active = player.activeAbilities.find(a => a.abilityId === '0116');
        expect(active).not.toBeUndefined();
        active!.targetsByLabel!['Target 1'] = { type: 'unit', unitId: e1.id };
        engine.waitingForTargetInput = null;
        engine.isPaused = false;

        // ── Advance until engine waits for Target 2 ──
        let pausedForTarget2 = false;
        for (let i = 0; i < 120; i++) {
            engine.stepSimulationFixedTicks(1);
            const wt = engine.waitingForTargetInput as GameEngine['waitingForTargetInput'];
            if (wt?.label === 'Target 2') {
                pausedForTarget2 = true;
                break;
            }
        }
        expect(pausedForTarget2).toBe(true);

        // Verify punch1 fired and e1 took damage before the Target 2 lookahead pause.
        expect(e1.hp).toBeLessThan(e1InitialHp);

        // ── Resolve Target 2 ──
        active!.targetsByLabel!['Target 2'] = { type: 'unit', unitId: e2.id };
        engine.waitingForTargetInput = null;
        engine.isPaused = false;

        // ── Advance until the ability completes ──
        for (let i = 0; i < 300; i++) {
            engine.stepSimulationFixedTicks(1);
            if (player.activeAbilities.length === 0) break;
        }

        // Both enemies should have taken damage from their respective punches.
        expect(e2.hp).toBeLessThan(e2InitialHp);

        engine.destroy();
    });

    /**
     * Scenario C — non-interactive ability is completely unaffected.
     *
     * Submit a normal ability order for 0120 (PunchNEW) WITHOUT targetsByLabel set.
     * Committed orders leave targetsByLabel undefined, so waitingForTargetInput
     * must remain null for the entire cast.
     */
    it('Scenario C: normal order without targetsByLabel never sets waitingForTargetInput', () => {
        resetGameObjectIdCounter(1);

        const engine = buildTinyBattleEngine({
            gridW: 12,
            gridH: 10,
            localPlayerId: TINY_BATTLE_PLAYER_ID,
            grass: true,
        });

        const playerX = 5 * CELL_SIZE + CELL_SIZE / 2;
        const playerY = 5 * CELL_SIZE + CELL_SIZE / 2;
        const player = spawnTinyPlayerUnit(engine, {
            playerId: TINY_BATTLE_PLAYER_ID,
            x: playerX,
            y: playerY,
            abilities: ['0120'],
        });

        // A single enemy within punch range.
        const enemy = createTargetDummyAtWorld(engine, playerX + 20, playerY, { id: 'enemy_1', hp: 100 });
        initializeAbilityRuntimeForUnit(enemy);
        engine.addUnit(enemy, 'initialGameSpawn');

        // Advance until waiting for orders.
        stepUntil(engine, () => engine.waitingForOrders != null);

        // Submit a normal order — no targetsByLabel field (leave it undefined).
        engine.state.orderMgr.applyOrder({
            unitId: player.id,
            abilityId: '0120',
            targets: [{ type: 'unit', unitId: enemy.id }],
            endTurn: true,
        });

        // Step the entire ability duration without waitingForTargetInput ever becoming non-null.
        let targetInputWasSet = false;
        for (let i = 0; i < 200; i++) {
            engine.stepSimulationFixedTicks(1);
            if (engine.waitingForTargetInput !== null) {
                targetInputWasSet = true;
                break;
            }
            // Stop once the ability finishes.
            if (player.activeAbilities.length === 0 && engine.waitingForOrders != null) break;
        }

        expect(targetInputWasSet).toBe(false);
        expect(engine.waitingForTargetInput).toBeNull();

        engine.destroy();
    });

    /**
     * Scenario D — movePath in preview order is carried through to the unit's movement state.
     *
     * Submit a preview order for Double Punch (0116) with targetsByLabel: {} AND a
     * movePath pointing two cells to the left of the player's starting position.
     * After the order fires (next tick), the unit should have an active movement path
     * set toward the target cell. (Double Punch locks movement speed to 0 during the
     * cast, so the unit won't physically translate, but the movement path is set and
     * will execute after the cast completes — confirming movePath flows through.)
     */
    it('Scenario D: movePath in preview order is applied to unit movement state', () => {
        resetGameObjectIdCounter(1);

        const engine = buildTinyBattleEngine({
            gridW: 12,
            gridH: 10,
            localPlayerId: TINY_BATTLE_PLAYER_ID,
            grass: true,
        });

        // Place player in the middle of the grid.
        const playerX = 5 * CELL_SIZE + CELL_SIZE / 2;
        const playerY = 5 * CELL_SIZE + CELL_SIZE / 2;
        const player = spawnTinyPlayerUnit(engine, {
            playerId: TINY_BATTLE_PLAYER_ID,
            x: playerX,
            y: playerY,
            abilities: ['0116'],
        });

        // Two enemies within punch range so the ability can fire.
        const e1 = createTargetDummyAtWorld(engine, playerX + 42, playerY, { id: 'enemy_1', hp: 100 });
        initializeAbilityRuntimeForUnit(e1);
        engine.addUnit(e1, 'initialGameSpawn');

        const e2 = createTargetDummyAtWorld(engine, playerX, playerY + 45, { id: 'enemy_2', hp: 100 });
        initializeAbilityRuntimeForUnit(e2);
        engine.addUnit(e2, 'initialGameSpawn');

        // Advance until the engine pauses waiting for player orders.
        stepUntil(engine, () => engine.waitingForOrders != null);

        // Move target: two cells to the left (col 2, row 5).
        const moveTargetCol = 2;
        const moveTargetRow = 5;

        // Submit a preview order with movePath AND targetsByLabel: {} sentinel.
        engine.state.orderMgr.applyOrder({
            unitId: player.id,
            abilityId: '0116',
            targets: [],
            targetsByLabel: {},
            endTurn: true,
            movePath: [{ col: moveTargetCol, row: moveTargetRow }],
        });

        // Step one tick so applyOrderLogic fires (order scheduled at batch.atTick = gameTick + 1).
        engine.stepSimulationFixedTicks(1);

        // The unit's movement path should be set toward the target cell.
        // (Double Punch locks movement speed to 0 during the cast, so no translation yet,
        // but the path must be present so movement executes once the cast ends.)
        expect(player.movement).not.toBeNull();
        expect(player.movement?.path).toHaveLength(1);
        expect(player.movement?.path[0]).toEqual({ col: moveTargetCol, row: moveTargetRow });

        engine.destroy();
    });

    /**
     * Scenario E — committed-run order with movementByLabel applies movement at interval fire time.
     *
     * Submit a normal (non-preview) order for Double Punch (0116) with:
     * - movePath pointing toward column A (initial slide during windup)
     * - movementByLabel for 'Target 2' pointing toward column B (applied when punch2 fires)
     * - targets pre-filled positionally (no SelectTargetDef blocking)
     *
     * Assert:
     * 1. After order application, unit.movement points toward col A.
     * 2. After punch1 fires (label 'Target 1' has no movementByLabel entry), unit.movement
     *    still points toward col A (unchanged).
     * 3. After punch2 fires (local 0.5 s, plus the attacker's punch-1 hitstop), unit.movement switches to point toward col B.
     *
     * NOTE: Double Punch locks movement speed to 0 until 0.6 s, so the unit won't translate
     * physically — but setMovement is called and the path changes as expected.
     */
    it('Scenario E: movementByLabel applies movement at the correct interval fire time (committed run)', () => {
        resetGameObjectIdCounter(1);

        const engine = buildTinyBattleEngine({
            gridW: 12,
            gridH: 10,
            localPlayerId: TINY_BATTLE_PLAYER_ID,
            grass: true,
        });

        // Player placed in the middle.
        const playerX = 5 * CELL_SIZE + CELL_SIZE / 2;
        const playerY = 5 * CELL_SIZE + CELL_SIZE / 2;
        const player = spawnTinyPlayerUnit(engine, {
            playerId: TINY_BATTLE_PLAYER_ID,
            x: playerX,
            y: playerY,
            abilities: ['0116'],
        });

        // Two enemies within punch range.
        const e1 = createTargetDummyAtWorld(engine, playerX + 42, playerY, { id: 'enemy_1', hp: 100 });
        initializeAbilityRuntimeForUnit(e1);
        engine.addUnit(e1, 'initialGameSpawn');

        const e2 = createTargetDummyAtWorld(engine, playerX, playerY + 45, { id: 'enemy_2', hp: 100 });
        initializeAbilityRuntimeForUnit(e2);
        engine.addUnit(e2, 'initialGameSpawn');

        // Advance until the engine pauses waiting for player orders.
        stepUntil(engine, () => engine.waitingForOrders != null);

        // Movement A: toward col 2 (left of player)
        const moveColA = 2;
        const moveRowA = 5;
        // Movement B: toward col 8 (right of player, different row)
        const moveColB = 8;
        const moveRowB = 3;

        // Submit a normal (non-preview) order — targetsByLabel omitted on committed path.
        // movePath = path toward A; movementByLabel['Target 2'] = path toward B.
        engine.state.orderMgr.applyOrder({
            unitId: player.id,
            abilityId: '0116',
            // Pre-fill targets positionally (e1 for punch1, e2 for punch2).
            targets: [
                { type: 'unit', unitId: e1.id },
                { type: 'unit', unitId: e2.id },
            ],
            endTurn: true,
            movePath: [{ col: moveColA, row: moveRowA }],
            movementByLabel: {
                'Target 2': { movePath: [{ col: moveColB, row: moveRowB }] },
            },
        });

        // Step one tick — applyOrderLogic fires.
        engine.stepSimulationFixedTicks(1);

        // Assert 1: unit.movement should point toward col A.
        expect(player.movement).not.toBeNull();
        expect(player.movement?.path[player.movement.path.length - 1]).toEqual({ col: moveColA, row: moveRowA });

        const activeAbility = player.activeAbilities.find(a => a.abilityId === '0116');
        expect(activeAbility).not.toBeUndefined();

        // Step until just after punch1 fires (elapsed > 0.25 s) but before punch2.
        // After punch1, 'Target 1' has no movementByLabel entry, so movement path stays A.
        // Punch 1 hitstops the attacker, so punch 2's local 0.5 s is that many world seconds later.
        const punch1HitstopWorldSeconds = hitPauseTicks(DEFAULT_HIT_STOP_SECONDS, 1) * FIXED_DT;
        let passedPunch1 = false;
        let passedPunch2 = false;
        for (let i = 0; i < 300; i++) {
            engine.stepSimulationFixedTicks(1);
            const elapsed = engine.gameTime - activeAbility!.startTime;
            if (elapsed > 0.25 && !passedPunch1) {
                passedPunch1 = true;
                // Verify movement still points toward A (punch1 has no movementByLabel entry).
                expect(player.movement?.path[player.movement.path.length - 1]).toEqual({ col: moveColA, row: moveRowA });
            }
            if (elapsed > 0.51 + punch1HitstopWorldSeconds && !passedPunch2) {
                passedPunch2 = true;
                // Assert: after punch2 interval enters (0.5 s), movement path switches to B.
                expect(player.movement?.path[player.movement.path.length - 1]).toEqual({ col: moveColB, row: moveRowB });
            }
            // Stop once the ability completes so we can check damage.
            if (player.activeAbilities.length === 0) break;
        }

        expect(passedPunch1).toBe(true);
        expect(passedPunch2).toBe(true);

        // Assert: both enemies took damage.
        expect(e1.hp).toBeLessThan(100);
        expect(e2.hp).toBeLessThan(100);

        engine.destroy();
    });

    /**
     * Scenario E-preview — interactive movement re-input defers path change until interval fires.
     *
     * Preview order with base movePath toward col A. At the Target 2 pause, write
     * `active.movementByLabel['Target 2']` toward col B (same as resolveMovement). While
     * paused, movement path must still point at A; after Target 2 resolves and punch2 fires,
     * path switches to B.
     */
    it('Scenario E-preview: movementByLabel on preview cast applies at interval fire time, not while paused', () => {
        resetGameObjectIdCounter(1);

        const engine = buildTinyBattleEngine({
            gridW: 12,
            gridH: 10,
            localPlayerId: TINY_BATTLE_PLAYER_ID,
            grass: true,
        });

        const playerX = 5 * CELL_SIZE + CELL_SIZE / 2;
        const playerY = 5 * CELL_SIZE + CELL_SIZE / 2;
        const player = spawnTinyPlayerUnit(engine, {
            playerId: TINY_BATTLE_PLAYER_ID,
            x: playerX,
            y: playerY,
            abilities: ['0116'],
        });

        const e1 = createTargetDummyAtWorld(engine, playerX + 42, playerY, { id: 'enemy_1', hp: 100 });
        initializeAbilityRuntimeForUnit(e1);
        engine.addUnit(e1, 'initialGameSpawn');

        const e2 = createTargetDummyAtWorld(engine, playerX, playerY + 45, { id: 'enemy_2', hp: 100 });
        initializeAbilityRuntimeForUnit(e2);
        engine.addUnit(e2, 'initialGameSpawn');

        const moveColA = 2;
        const moveRowA = 5;
        const moveColB = 8;
        const moveRowB = 3;

        stepUntil(engine, () => engine.waitingForOrders != null);

        engine.state.orderMgr.applyOrder({
            unitId: player.id,
            abilityId: '0116',
            targets: [],
            targetsByLabel: {},
            endTurn: true,
            movePath: [{ col: moveColA, row: moveRowA }],
        });

        engine.stepSimulationFixedTicks(1);
        expect(player.movement?.path[player.movement.path.length - 1]).toEqual({ col: moveColA, row: moveRowA });

        const active = player.activeAbilities.find(a => a.abilityId === '0116');
        expect(active).not.toBeUndefined();

        // Resolve Target 1 and advance to Target 2 pause.
        stepUntil(engine, () => engine.waitingForTargetInput?.label === 'Target 1');
        active!.targetsByLabel!['Target 1'] = { type: 'unit', unitId: e1.id };
        engine.waitingForTargetInput = null;
        engine.isPaused = false;

        let pausedForTarget2 = false;
        for (let i = 0; i < 120; i++) {
            engine.stepSimulationFixedTicks(1);
            const wt = engine.waitingForTargetInput as GameEngine['waitingForTargetInput'];
            if (wt?.label === 'Target 2') {
                pausedForTarget2 = true;
                break;
            }
        }
        expect(pausedForTarget2).toBe(true);

        // Movement re-input at Target 2 pause (resolveMovement writes here, not setMovement).
        if (!active!.movementByLabel) active!.movementByLabel = {};
        active!.movementByLabel['Target 2'] = { movePath: [{ col: moveColB, row: moveRowB }] };

        // While paused, path must still be A — not applied until punch2 fires.
        expect(player.movement?.path[player.movement.path.length - 1]).toEqual({ col: moveColA, row: moveRowA });

        active!.targetsByLabel!['Target 2'] = { type: 'unit', unitId: e2.id };
        engine.waitingForTargetInput = null;
        engine.isPaused = false;

        let pathSwitchedToB = false;
        for (let i = 0; i < 120; i++) {
            engine.stepSimulationFixedTicks(1);
            const dest = player.movement?.path[player.movement.path.length - 1];
            if (dest?.col === moveColB && dest.row === moveRowB) {
                pathSwitchedToB = true;
                break;
            }
        }

        expect(pathSwitchedToB).toBe(true);
        expect(player.movement?.path[player.movement.path.length - 1]).toEqual({ col: moveColB, row: moveRowB });

        engine.destroy();
    });

    /**
     * Scenario F — Step-5 stop condition: final hit plays before engine pauses.
     *
     * Submit a preview order for Double Punch (0116) with targetsByLabel: {}.
     * Inject Target 1 and Target 2 interactively. After injecting the final target
     * the engine should:
     *   - NOT be immediately paused (resolveTarget no longer sets isPaused = true for last target)
     *   - run a few more ticks so the second punch interval fires (e2 takes damage)
     *   - then settle into isPaused = true once the caster's activeAbility ends
     *   - NOT advance to `waitingForOrders` (the round does not end in this preview)
     */
    it('Scenario F: after final target injected, engine runs final hit then pauses (not waitingForOrders)', () => {
        resetGameObjectIdCounter(1);

        const engine = buildTinyBattleEngine({
            gridW: 12,
            gridH: 10,
            localPlayerId: TINY_BATTLE_PLAYER_ID,
            grass: true,
        });

        const playerX = 5 * CELL_SIZE + CELL_SIZE / 2;
        const playerY = 5 * CELL_SIZE + CELL_SIZE / 2;
        const player = spawnTinyPlayerUnit(engine, {
            playerId: TINY_BATTLE_PLAYER_ID,
            x: playerX,
            y: playerY,
            abilities: ['0116'],
        });

        // e1 to the right (punch1 hits it), e2 below (punch2 hits it).
        const e1 = createTargetDummyAtWorld(engine, playerX + 42, playerY, { id: 'enemy_1', hp: 100 });
        initializeAbilityRuntimeForUnit(e1);
        engine.addUnit(e1, 'initialGameSpawn');

        const e2 = createTargetDummyAtWorld(engine, playerX, playerY + 45, { id: 'enemy_2', hp: 100 });
        initializeAbilityRuntimeForUnit(e2);
        engine.addUnit(e2, 'initialGameSpawn');

        const e2InitialHp = e2.hp;

        // Advance until waiting for orders, then queue preview order.
        stepUntil(engine, () => engine.waitingForOrders != null);

        // Mark the preview cast so the Step-5 stop condition activates.
        engine.isSequentialTargetingPreview = true;
        engine.sequentialTargetingPreviewCast = { unitId: player.id, abilityId: '0116', startRound: engine.roundNumber, beganAtGameTime: engine.gameTime };

        engine.state.orderMgr.applyOrder({
            unitId: player.id,
            abilityId: '0116',
            targets: [],
            targetsByLabel: {},
            endTurn: true,
        });

        // Wait for Target 1 pause.
        stepUntil(engine, () => engine.waitingForTargetInput?.label === 'Target 1');
        expect(engine.waitingForTargetInput?.label).toBe('Target 1');

        // Inject Target 1 and unpause (simulating resolveTarget behaviour).
        const active = player.activeAbilities.find(a => a.abilityId === '0116');
        expect(active).not.toBeUndefined();
        active!.targetsByLabel!['Target 1'] = { type: 'unit', unitId: e1.id };
        engine.waitingForTargetInput = null;
        engine.isPaused = false;

        // Wait for Target 2 pause.
        stepUntil(engine, () => engine.waitingForTargetInput?.label === 'Target 2');
        expect((engine.waitingForTargetInput as GameEngine['waitingForTargetInput'])?.label).toBe('Target 2');

        // Inject Target 2 and unpause — this simulates the new resolveTarget (Step 5):
        // always unpause, never set isPaused = true on last target.
        active!.targetsByLabel!['Target 2'] = { type: 'unit', unitId: e2.id };
        engine.waitingForTargetInput = null;
        engine.isPaused = false;  // New behaviour: always unpause, even on last target.

        // Engine should NOT be immediately paused (final hit has not fired yet).
        expect(engine.isPaused).toBe(false);

        // Step forward: the second punch interval fires and e2 takes damage.
        // Then the Step-5 stop condition detects the ability ended and sets isPaused = true.
        const settled = stepUntil(engine, () => engine.isPaused, 300);
        expect(settled).toBe(true);

        // e2 must have taken damage (final hit played before the pause).
        expect(e2.hp).toBeLessThan(e2InitialHp);

        // The engine must not have reached a parallel-order pause (round did not end).
        expect(engine.waitingForOrders).toBeNull();

        engine.destroy();
    });

    /**
     * Scenario G — Light Blast playahead pauses before the active interval and damages on inject.
     */
    it('Scenario G: Light Blast playahead pauses before active interval and damages on target inject', () => {
        const { engine, player, enemy, blastPixel } = buildLightBlastFixture();
        const initialHp = enemy.hp;

        stepUntil(engine, () => engine.waitingForOrders != null);

        engine.state.orderMgr.applyOrder({
            unitId: player.id,
            abilityId: LIGHT_BLAST_ID,
            targets: [],
            targetsByLabel: {},
            endTurn: true,
        });

        const paused = stepUntil(
            engine,
            () => engine.waitingForTargetInput?.label === 'Target',
            120,
        );
        expect(paused).toBe(true);
        expect(engine.waitingForTargetInput!.label).toBe('Target');
        // Select gate: the world has processed everything up to the select's start, and the select enters
        // on the next tick. The pause sits at the end of the gate tick, so elapsed is in [s, s + FIXED_DT].
        expectSelectPausedAtGate(getCastElapsed(engine, player, LIGHT_BLAST_ID), LIGHT_BLAST_PREFIRE);

        const active = player.activeAbilities.find(a => a.abilityId === LIGHT_BLAST_ID);
        expect(active).not.toBeUndefined();
        active!.targetsByLabel!['Target'] = { type: 'pixel', position: blastPixel };
        engine.waitingForTargetInput = null;
        engine.isPaused = false;

        const { damaged } = stepUntilEnemyDamaged(
            engine,
            player,
            enemy,
            LIGHT_BLAST_ID,
            initialHp,
        );
        expect(damaged).toBe(true);
        expect(enemy.hp).toBeLessThan(initialHp);

        engine.destroy();
    });

    /**
     * Scenario H — committed and preview Light Blast paths deal damage at the same cast elapsed.
     */
    it('Scenario H: Light Blast committed and preview paths match damage timing within FIXED_DT', () => {
        const runCommitted = (): number | null => {
            const { engine, player, enemy, blastPixel } = buildLightBlastFixture();
            const initialHp = enemy.hp;

            stepUntil(engine, () => engine.waitingForOrders != null);
            engine.state.orderMgr.applyOrder({
                unitId: player.id,
                abilityId: LIGHT_BLAST_ID,
                targets: [{ type: 'pixel', position: blastPixel }],
                endTurn: true,
            });

            const { damaged, elapsedAtDamage } = stepUntilEnemyDamaged(
                engine,
                player,
                enemy,
                LIGHT_BLAST_ID,
                initialHp,
            );
            engine.destroy();
            expect(damaged).toBe(true);
            return elapsedAtDamage;
        };

        const runPreview = (): number | null => {
            const { engine, player, enemy, blastPixel } = buildLightBlastFixture();
            const initialHp = enemy.hp;

            stepUntil(engine, () => engine.waitingForOrders != null);
            engine.state.orderMgr.applyOrder({
                unitId: player.id,
                abilityId: LIGHT_BLAST_ID,
                targets: [],
                targetsByLabel: {},
                endTurn: true,
            });

            stepUntil(engine, () => engine.waitingForTargetInput?.label === 'Target', 120);

            const active = player.activeAbilities.find(a => a.abilityId === LIGHT_BLAST_ID);
            expect(active).not.toBeUndefined();
            active!.targetsByLabel!['Target'] = { type: 'pixel', position: blastPixel };
            engine.waitingForTargetInput = null;
            engine.isPaused = false;

            const { damaged, elapsedAtDamage } = stepUntilEnemyDamaged(
                engine,
                player,
                enemy,
                LIGHT_BLAST_ID,
                initialHp,
            );
            engine.destroy();
            expect(damaged).toBe(true);
            return elapsedAtDamage;
        };

        const committedElapsed = runCommitted();
        const previewElapsed = runPreview();

        expect(committedElapsed).not.toBeNull();
        expect(previewElapsed).not.toBeNull();
        expect(Math.abs(committedElapsed! - previewElapsed!)).toBeLessThanOrEqual(FIXED_DT);
    });

    /**
     * Scenario I — Swing Mace defers preview until target (windup lunge needs beginActiveCast input).
     */
    it('Scenario I: Swing Mace deferred preview pauses before cast with zero ticks advanced', () => {
        const { engine, player, aimPixel: _aimPixel } = buildSwingBatFixture();
        stepUntil(engine, () => engine.waitingForOrders != null);

        const ability = getAbility(SWING_BAT_ABILITY_ID);
        expect(ability).toBeDefined();
        expect(findPreviewDeferredSelectLabel(ability!, player, engine)).toBe(SWING_BAT_TARGET_LABEL);

        const tickAtDefer = engine.gameTick;
        engine.isSequentialTargetingPreview = true;
        engine.signalWaitingForTarget(SWING_BAT_TARGET_LABEL, player.id, SWING_BAT_ABILITY_ID);
        engine.isPaused = true;

        expect(engine.waitingForTargetInput?.label).toBe(SWING_BAT_TARGET_LABEL);
        expect(player.activeAbilities.some((a) => a.abilityId === SWING_BAT_ABILITY_ID)).toBe(false);
        expect(engine.gameTick).toBe(tickAtDefer);

        engine.destroy();
    });

    /**
     * Scenario K — full positional targets [unit, aimPixel] with 1 enemy lock-on:
     * windup lunge aims at click pixel, not the unit position.
     *
     * Regression: old code looked for aim pixel at slice(startIdx + numLockOns) which
     * missed the pixel when fewer enemies than numTargets slots were locked on.
     */
    it('Scenario K: Swing Mace with 1 enemy lock-on and trailing aim pixel lunges toward click pixel', () => {
        const { engine, player, aimPixel } = buildSwingBatFixture();

        const enemy = createTargetDummyAtWorld(engine, player.x + 20, player.y, {
            id: 'enemy_k',
            hp: 100,
        });
        initializeAbilityRuntimeForUnit(enemy);
        engine.addUnit(enemy, 'initialGameSpawn');

        stepUntil(engine, () => engine.waitingForOrders != null);

        // 1 enemy lock-on, numTargets=3 for Swing Mace → targets = [unit, aimPixel].
        const targets: ResolvedTarget[] = [
            { type: 'unit', unitId: enemy.id },
            { type: 'pixel', position: aimPixel },
        ];

        engine.isSequentialTargetingPreview = true;
        engine.state.orderMgr.applyOrder({
            unitId: player.id,
            abilityId: SWING_BAT_ABILITY_ID,
            targets,
            targetsByLabel: { [SWING_BAT_TARGET_LABEL]: targets[0]! },
            endTurn: true,
        });

        const castStarted = stepUntil(
            engine,
            () => player.activeAbilities.some((a) => a.abilityId === SWING_BAT_ABILITY_ID),
            30,
        );
        expect(castStarted).toBe(true);

        const active = player.activeAbilities.find((a) => a.abilityId === SWING_BAT_ABILITY_ID);
        expect(active).toBeDefined();
        const payload = active!.castPayload as WindupLungePayload | undefined;
        expect(payload).toBeDefined();

        // Lunge must aim at the click pixel, not the lock-on unit's position.
        expect(payload!.lungeTargetX).toBeCloseTo(aimPixel.x, 0);
        expect(payload!.lungeTargetY).toBeCloseTo(aimPixel.y, 0);
        expect(payload!.lungeTargetUnitId).toBeUndefined();
        expect(payload!.effectiveLungeDistance).toBeGreaterThan(0);

        engine.destroy();
    });

    /**
     * Lunge + movementByLabel: path chosen during targeting must not apply at hit entry
     * (stale pre-lunge origin). It applies at cooldown with a repath from the post-lunge cell.
     */
    it('Swing Mace movementByLabel applies at cooldown from post-lunge cell, not at hit entry', () => {
        const { engine, player, aimPixel } = buildSwingBatFixture();
        const tm = engine.terrainManager!;
        const startGrid = tm.grid.worldToGrid(player.x, player.y);
        // Destination west of start — opposite the eastward lunge — so a pre-lunge path is wrong after slide.
        const destCol = startGrid.col - 3;
        const destRow = startGrid.row;
        const stalePathFromStart = tm.findGridPath(startGrid.col, startGrid.row, destCol, destRow);
        expect(stalePathFromStart).not.toBeNull();
        expect(stalePathFromStart!.length).toBeGreaterThan(0);

        stepUntil(engine, () => engine.waitingForOrders != null);

        const target: ResolvedTarget = { type: 'pixel', position: aimPixel };
        engine.isSequentialTargetingPreview = true;
        engine.state.orderMgr.applyOrder({
            unitId: player.id,
            abilityId: SWING_BAT_ABILITY_ID,
            targets: [target],
            targetsByLabel: { [SWING_BAT_TARGET_LABEL]: target },
            endTurn: true,
            movementByLabel: {
                [SWING_BAT_TARGET_LABEL]: { movePath: stalePathFromStart!.map((p) => ({ ...p })) },
            },
        });

        const castStarted = stepUntil(
            engine,
            () => player.activeAbilities.some((a) => a.abilityId === SWING_BAT_ABILITY_ID),
            30,
        );
        expect(castStarted).toBe(true);

        // Through windup into hit: movement must stay cleared (deferred), entry still queued.
        const reachedHit = stepUntil(
            engine,
            () => {
                const elapsed = getCastElapsed(engine, player, SWING_BAT_ABILITY_ID);
                return elapsed >= SWING_BAT_WINDUP_END && elapsed < 0.3;
            },
            60,
        );
        expect(reachedHit).toBe(true);
        const activeAtHit = player.activeAbilities.find((a) => a.abilityId === SWING_BAT_ABILITY_ID);
        expect(activeAtHit?.movementByLabel?.[SWING_BAT_TARGET_LABEL]).toBeDefined();
        expect(player.movement).toBeNull();
        // Windup lunge slides in world space (may remain in the same grid cell).
        expect(player.x).toBeGreaterThan(startGrid.col * CELL_SIZE);

        // Cooldown entry flushes + repaths from the post-lunge pose.
        const reachedCooldown = stepUntil(
            engine,
            () => getCastElapsed(engine, player, SWING_BAT_ABILITY_ID) >= 0.3,
            60,
        );
        expect(reachedCooldown).toBe(true);
        expect(player.movement).not.toBeNull();
        expect(player.movement!.path[player.movement!.path.length - 1]).toEqual({
            col: destCol,
            row: destRow,
        });
        // Player-move repath collapses a clear grass line to the destination cell —
        // sparse paths: even the pre-computed path from start is just the goal cell when the line is clear.
        expect(player.movement!.path).toEqual([{ col: destCol, row: destRow }]);
        expect(stalePathFromStart).toEqual([{ col: destCol, row: destRow }]);
        const activeAfter = player.activeAbilities.find((a) => a.abilityId === SWING_BAT_ABILITY_ID);
        expect(activeAfter?.movementByLabel).toBeUndefined();

        engine.destroy();
    });

    /**
     * Lunge + order movePath (right-click before cast): walkIntent survives windup invalidate;
     * path resumes from the post-lunge cell once movement lock lifts (speed > 0 after windup).
     */
    it('Swing Mace order movePath resumes from post-lunge cell at cooldown', () => {
        const { engine, player, aimPixel } = buildSwingBatFixture();
        const tm = engine.terrainManager!;
        const startGrid = tm.grid.worldToGrid(player.x, player.y);
        const destCol = startGrid.col - 3;
        const destRow = startGrid.row;
        const movePath = tm.findGridPath(startGrid.col, startGrid.row, destCol, destRow);
        expect(movePath).not.toBeNull();
        expect(movePath!.length).toBeGreaterThan(0);

        stepUntil(engine, () => engine.waitingForOrders != null);

        const target: ResolvedTarget = { type: 'pixel', position: aimPixel };
        engine.isSequentialTargetingPreview = true;
        engine.state.orderMgr.applyOrder({
            unitId: player.id,
            abilityId: SWING_BAT_ABILITY_ID,
            targets: [target],
            targetsByLabel: { [SWING_BAT_TARGET_LABEL]: target },
            endTurn: true,
            movePath: movePath!.map((p) => ({ ...p })),
        });

        const castStarted = stepUntil(
            engine,
            () => player.activeAbilities.some((a) => a.abilityId === SWING_BAT_ABILITY_ID),
            30,
        );
        expect(castStarted).toBe(true);
        expect(player.walkIntent?.dest).toEqual({ col: destCol, row: destRow });

        // Mid-windup: path cleared by lunge invalidate; intent kept; unit has slid east.
        const reachedMidWindup = stepUntil(
            engine,
            () => {
                const elapsed = getCastElapsed(engine, player, SWING_BAT_ABILITY_ID);
                return elapsed > 0.05 && elapsed < SWING_BAT_WINDUP_END;
            },
            60,
        );
        expect(reachedMidWindup).toBe(true);
        expect(player.walkIntent?.dest).toEqual({ col: destCol, row: destRow });
        expect(player.movement).toBeNull();
        expect(player.x).toBeGreaterThan(startGrid.col * CELL_SIZE);

        // After movement lock (windup) ends, auto-repath from post-lunge cell to walkIntent.
        const reachedAfterLock = stepUntil(
            engine,
            () => getCastElapsed(engine, player, SWING_BAT_ABILITY_ID) >= 0.3,
            60,
        );
        expect(reachedAfterLock).toBe(true);
        expect(player.movement).not.toBeNull();
        expect(player.movement!.path[player.movement!.path.length - 1]).toEqual({
            col: destCol,
            row: destRow,
        });
        expect(player.movement!.path).toEqual([{ col: destCol, row: destRow }]);
        expect(player.walkIntent?.dest).toEqual({ col: destCol, row: destRow });

        engine.destroy();
    });

    /**
     * Scenario J — preview order with positional targets runs windup lunge before the hit interval.
     */
    it('Scenario J: Swing Mace preview with positional target advances during windup lunge', () => {
        const { engine, player, aimPixel } = buildSwingBatFixture();
        const startX = player.x;
        const startY = player.y;

        stepUntil(engine, () => engine.waitingForOrders != null);

        const target: ResolvedTarget = { type: 'pixel', position: aimPixel };
        const selectLabels = [SWING_BAT_TARGET_LABEL];
        const collectedTargets = { [SWING_BAT_TARGET_LABEL]: target };

        engine.isSequentialTargetingPreview = true;
        engine.state.orderMgr.applyOrder({
            unitId: player.id,
            abilityId: SWING_BAT_ABILITY_ID,
            targets: buildPositionalTargetsFromLabels(selectLabels, collectedTargets),
            targetsByLabel: collectedTargets,
            endTurn: true,
        });

        const castStarted = stepUntil(
            engine,
            () => player.activeAbilities.some((a) => a.abilityId === SWING_BAT_ABILITY_ID),
            30,
        );
        expect(castStarted).toBe(true);

        const active = player.activeAbilities.find((a) => a.abilityId === SWING_BAT_ABILITY_ID);
        expect(active).toBeDefined();
        const payload = active!.castPayload as WindupLungePayload | undefined;
        expect(payload?.effectiveLungeDistance).toBeGreaterThan(0);

        const windupTicks = Math.ceil(SWING_BAT_WINDUP_END / FIXED_DT) - 1;
        if (windupTicks > 0) {
            engine.stepSimulationFixedTicks(windupTicks);
        }
        expect(getCastElapsed(engine, player, SWING_BAT_ABILITY_ID)).toBeLessThan(SWING_BAT_WINDUP_END);
        expect(Math.hypot(player.x - startX, player.y - startY)).toBeGreaterThan(1);

        engine.destroy();
    });

    /**
     * Scenario L — Punch lock-on at thick-line edge beyond center-to-center maxRange:
     * hitbox highlights the enemy but clampSelectTarget downgrades label to a range pixel.
     * order.targets must still carry the unit lock-on so MeleeAttack guaranteed hits fire.
     */
    it('Scenario L: Punch ITS preview damages enemy at lock-on edge beyond clamp range', () => {
        resetGameObjectIdCounter(1);

        const engine = buildTinyBattleEngine({
            gridW: 12,
            gridH: 10,
            localPlayerId: TINY_BATTLE_PLAYER_ID,
            grass: true,
        });

        const playerX = 5 * CELL_SIZE + CELL_SIZE / 2;
        const playerY = 5 * CELL_SIZE + CELL_SIZE / 2;
        const player = spawnTinyPlayerUnit(engine, {
            playerId: TINY_BATTLE_PLAYER_ID,
            x: playerX,
            y: playerY,
            abilities: [PUNCH_ABILITY_ID],
        });

        // Just outside center-to-center maxRange (30 + 20 + 10 lunge = 60) but still inside thick-line lock-on.
        const edgeDistance = PUNCH_MAX_RANGE + DEFAULT_UNIT_RADIUS + PUNCH_LUNGE_DISTANCE + 1;
        const enemy = createTargetDummyAtWorld(engine, playerX + edgeDistance, playerY, {
            id: 'enemy_edge',
            hp: 100,
        });
        initializeAbilityRuntimeForUnit(enemy);
        engine.addUnit(enemy, 'initialGameSpawn');

        const ability = getAbility(PUNCH_ABILITY_ID);
        expect(ability).toBeDefined();
        const selectDefs = getSelectTargetDefsFromTimings(ability!, player, engine);
        const selectDef = selectDefs.find((d) => d.label === PUNCH_TARGET_LABEL);
        expect(selectDef).toBeDefined();

        const clickWorld = { x: enemy.x, y: enemy.y };
        const candidates = resolveSelectTargetLockOnCandidates(
            ability!,
            player,
            selectDef!,
            clickWorld,
            engine,
        );
        expect(candidates.length).toBeGreaterThan(0);

        let resolved: ResolvedTarget = { type: 'unit', unitId: candidates[0]!.id };
        resolved = clampSelectTarget(ability!, player, selectDef!, {}, [], resolved, engine);
        expect(resolved.type).toBe('pixel');

        const lockOnCandidates = candidates.map((u) => ({ unitId: u.id }));
        const numTargets = selectDef!.numTargets ?? selectDef!.hitbox.numTargets;
        const orderPositionalTargets = buildMeleeSelectOrderTargets(
            resolved,
            lockOnCandidates,
            clickWorld,
            numTargets,
        );
        expect(orderPositionalTargets[0]?.type).toBe('unit');

        stepUntil(engine, () => engine.waitingForOrders != null);

        engine.isSequentialTargetingPreview = true;
        engine.state.orderMgr.applyOrder({
            unitId: player.id,
            abilityId: PUNCH_ABILITY_ID,
            targets: [],
            targetsByLabel: {},
            endTurn: true,
        });

        const paused = stepUntil(
            engine,
            () => engine.waitingForTargetInput?.label === PUNCH_TARGET_LABEL,
            120,
        );
        expect(paused).toBe(true);

        const labelTarget: ResolvedTarget = { type: 'unit', unitId: lockOnCandidates[0]!.unitId };
        injectInteractiveMeleeTarget(
            engine,
            player,
            PUNCH_ABILITY_ID,
            PUNCH_TARGET_LABEL,
            labelTarget,
            orderPositionalTargets,
        );

        const initialHp = enemy.hp;
        const damaged = stepUntil(
            engine,
            () => enemy.hp < initialHp,
            200,
        );
        expect(damaged).toBe(true);

        engine.destroy();
    });
});

describe('interactive sequential targeting in-place commit', () => {
    /**
     * In-place mode contract (engine-only): preview runs to the Step-5 stop pause, then
     * clearing preview flags + unpausing reaches `waitingForOrders` without a mark restore
     * (monotonic gameTick, damage preserved). Finalized order matches rollback construction.
     */
    it('preview stop pause then in-place commit reaches waitingForOrders without restore', () => {
        const { engine, player, e1, e2 } = buildDoublePunchParityFixture();
        const markTick = engine.gameTick;

        const baseOrder: BattleOrder = {
            unitId: player.id,
            abilityId: DOUBLE_PUNCH_ABILITY_ID,
            targets: [],
            endTurn: true,
        };

        const collectedTargets: Record<string, ResolvedTarget> = {
            [DOUBLE_PUNCH_TARGET_1_LABEL]: { type: 'unit', unitId: e1.id },
            [DOUBLE_PUNCH_TARGET_2_LABEL]: { type: 'unit', unitId: e2.id },
        };
        const selectLabels = [DOUBLE_PUNCH_TARGET_1_LABEL, DOUBLE_PUNCH_TARGET_2_LABEL];

        engine.isSequentialTargetingPreview = true;
        engine.sequentialTargetingPreviewCast = {
            unitId: player.id,
            abilityId: DOUBLE_PUNCH_ABILITY_ID,
            startRound: engine.roundNumber, beganAtGameTime: engine.gameTime,
        };

        engine.state.orderMgr.applyOrder({
            ...baseOrder,
            targetsByLabel: {},
        });

        waitForTargetLabel(engine, DOUBLE_PUNCH_TARGET_1_LABEL);
        injectInteractiveTarget(engine, player, DOUBLE_PUNCH_TARGET_1_LABEL, collectedTargets[DOUBLE_PUNCH_TARGET_1_LABEL]);

        waitForTargetLabel(engine, DOUBLE_PUNCH_TARGET_2_LABEL);
        injectInteractiveTarget(engine, player, DOUBLE_PUNCH_TARGET_2_LABEL, collectedTargets[DOUBLE_PUNCH_TARGET_2_LABEL]);

        const stopPauseReached = stepUntil(
            engine,
            () => engine.isPaused
                && !doublePunchAbilityActive(player)
                && engine.waitingForOrders == null,
            300,
        );
        expect(stopPauseReached).toBe(true);

        const tickAtStopPause = engine.gameTick;
        expect(tickAtStopPause).toBeGreaterThan(markTick);

        const e1HpAfterPreview = e1.hp;
        const e2HpAfterPreview = e2.hp;
        expect(e1HpAfterPreview).toBeLessThan(e1.maxHp);
        expect(e2HpAfterPreview).toBeLessThan(e2.maxHp);

        const finalizedOrder = buildFinalizedSequentialTargetingOrder(
            selectLabels,
            collectedTargets,
            baseOrder,
        );
        const rollbackPathOrder = buildFinalizedSequentialTargetingOrder(
            selectLabels,
            { ...collectedTargets },
            { ...baseOrder },
        );
        expect(finalizedOrder).toEqual(rollbackPathOrder);
        expect(finalizedOrder.targets).toEqual([
            collectedTargets[DOUBLE_PUNCH_TARGET_1_LABEL],
            collectedTargets[DOUBLE_PUNCH_TARGET_2_LABEL],
        ]);

        simulateInPlaceCommitEngineStep(engine);

        const reachedOrderPause = stepUntil(engine, () => engine.waitingForOrders != null, 120);
        expect(reachedOrderPause).toBe(true);
        expect(engine.gameTick).toBeGreaterThanOrEqual(tickAtStopPause);
        expect(e1.hp).toBe(e1HpAfterPreview);
        expect(e2.hp).toBe(e2HpAfterPreview);

        engine.destroy();
    });
});

describe('interactive sequential targeting fingerprint parity', () => {
    const PARITY_MOVE_COL_A = 2;
    const PARITY_MOVE_ROW_A = 5;
    const PARITY_MOVE_COL_B = 8;
    const PARITY_MOVE_ROW_B = 3;

    it('committed and interactive Double Punch runs match runtime fingerprint at the same gameTick', () => {
        const committed = runCommittedDoublePunch(buildDoublePunchParityFixture());
        const interactive = runInteractiveDoublePunch(buildDoublePunchParityFixture());
        alignEnginesToSameTick(committed, interactive);

        assertRuntimeParity(committed, interactive);

        committed.destroy();
        interactive.destroy();
    });

    it('committed and interactive Double Punch with movementByLabel match runtime fingerprint at the same gameTick', () => {
        const movementExtras: DoublePunchOrderExtras = {
            movePath: [{ col: PARITY_MOVE_COL_A, row: PARITY_MOVE_ROW_A }],
            movementByLabel: {
                [DOUBLE_PUNCH_TARGET_2_LABEL]: {
                    movePath: [{ col: PARITY_MOVE_COL_B, row: PARITY_MOVE_ROW_B }],
                },
            },
        };

        const committed = runCommittedDoublePunch(buildDoublePunchParityFixture(), movementExtras);
        const interactive = runInteractiveDoublePunch(buildDoublePunchParityFixture(), {
            movePath: movementExtras.movePath,
            movementByLabelAtTarget2Pause: movementExtras.movementByLabel![DOUBLE_PUNCH_TARGET_2_LABEL],
        });
        alignEnginesToSameTick(committed, interactive);

        assertRuntimeParity(committed, interactive);

        committed.destroy();
        interactive.destroy();
    });
});

describe('commit-time in-place decision (Step 1)', () => {
    it('isPurePassOrder accepts endTurn wait with no movement or targets', () => {
        expect(isPurePassOrder(makePurePassOrder('unit_p2'))).toBe(true);
    });

    it('isPurePassOrder rejects wait with movePath', () => {
        expect(
            isPurePassOrder({
                unitId: 'unit_p2',
                abilityId: 'wait',
                targets: [],
                endTurn: true,
                movePath: [{ col: 6, row: 5 }],
            }),
        ).toBe(false);
    });

    it('isPurePassOrder rejects real abilities', () => {
        expect(
            isPurePassOrder({
                unitId: 'unit_p2',
                abilityId: DOUBLE_PUNCH_ABILITY_ID,
                targets: [],
                endTurn: true,
            }),
        ).toBe(false);
    });

    it('(a) other waiter confirmed at mark still rolls back when preview skips other-player parallel pause', async () => {
        const fixture = await mountLightBlastSessionFixture();
        const { session, casterUnitId, remoteUnitId, blastPixel } = fixture;
        const engine = session.getEngine()!;

        engine.state.orderMgr.applyOrder(makePurePassOrder(remoteUnitId));

        const restoreSpy = vi.spyOn(session, 'restoreFromInMemorySnapshot');
        const rewindEvents: Array<{ type: string }> = [];
        const unsubRewind = session.subscribe((ev) => {
            if (ev.type === 'sequential_targeting_rewind') rewindEvents.push(ev);
        });
        session.setNetAdapter(stubNetAdapter({
            isOrderSubmitPathAvailable: () => true,
            submitOrder: vi.fn().mockResolvedValue(undefined),
            saveSnapshotOnPause: vi.fn().mockResolvedValue(undefined),
            persistCommittedOrder: vi.fn((_order: BattleOrder, _atTick: number, _token?: unknown) => ({ queued: true, landed: Promise.resolve(true) })),
        }));

        runLightBlastPreviewToDone(session, casterUnitId, blastPixel);

        const its = session.interactiveTargeting;
        expect(its['assumedWaitUnitIds'] as Set<string>).not.toContain(remoteUnitId);
        expect(its['assumedRemoteWaitDuringPreview']).toBe(true);
        expect(its.wouldCommitInPlace(session)).toBe(false);

        await its.commit(session);

        expect(restoreSpy).toHaveBeenCalledTimes(1);
        expect(rewindEvents).toHaveLength(1);
        // Finishing the turn rolls back the preview, but the banner reads "Turn Committed".
        expect(rewindEvents[0]).toMatchObject({ reason: 'turn_committed' });

        unsubRewind();
        restoreSpy.mockRestore();
        session.destroy();
    });

    it('(a-host) host preview sets uncertainty when playahead drops other-player parallel pause', async () => {
        const fixture = await mountLightBlastSessionFixture();
        const { session, engine, casterUnitId, remoteUnitId, blastPixel } = fixture;

        const remote = engine.getUnit(remoteUnitId)!;
        remote.abilities = [PUNCH_ABILITY_ID];
        initializeAbilityRuntimeForUnit(remote);

        const enemy = engine.getUnit('enemy_commit_test')!;
        engine.state.orderMgr.applyOrder({
            unitId: remoteUnitId,
            abilityId: PUNCH_ABILITY_ID,
            targets: [{ type: 'unit', unitId: enemy.id }],
            endTurn: true,
        });

        runLightBlastPreviewToDone(session, casterUnitId, blastPixel);

        const its = session.interactiveTargeting;
        expect(its['assumedWaitUnitIds'] as Set<string>).not.toContain(remoteUnitId);
        expect(its['assumedRemoteWaitDuringPreview']).toBe(true);
        expect(its.wouldCommitInPlace(session)).toBe(false);
        session.destroy();
    });

    it('(a2) noteMultiplayerUncertaintyDuringPreview is no-op when preview inactive', () => {
        const session = new BattleSession({
            api: makeApiStub(),
            missionId: 'dark_awakening',
            playerId: 'p1',
            isHost: true,
        });
        expect(session.interactiveTargeting.noteMultiplayerUncertaintyDuringPreview()).toBe(false);
        expect(session.interactiveTargeting.wouldCommitInPlace(session)).toBe(false);
        session.destroy();
    });

    it('(b) pure-pass held order mid-preview commits via rollback when assumed wait was queued', async () => {
        const fixture = await mountLightBlastSessionFixture();
        const { session, casterUnitId, remoteUnitId, atTick, blastPixel } = fixture;
        const passOrder = makePurePassOrder(remoteUnitId);
        const passKey = hashOrderId('p2', atTick, passOrder);

        const restoreSpy = vi.spyOn(session, 'restoreFromInMemorySnapshot');
        const rewindEvents: Array<{ type: string }> = [];
        const unsubRewind = session.subscribe((ev) => {
            if (ev.type === 'sequential_targeting_rewind') rewindEvents.push(ev);
        });
        session.setNetAdapter(stubNetAdapter({
            isOrderSubmitPathAvailable: () => true,
            submitOrder: vi.fn().mockResolvedValue(undefined),
        }));

        runLightBlastPreviewToDone(session, casterUnitId, blastPixel);

        const its = session.interactiveTargeting;
        expect(its['assumedWaitUnitIds'] as Set<string>).toContain(remoteUnitId);
        expect(its['assumedRemoteWaitDuringPreview']).toBe(true);
        its.holdRemoteOrder(atTick, passOrder, passKey);
        expect(its.wouldCommitInPlace(session)).toBe(false);

        const queueSpy = vi.spyOn(OrderManager.prototype, 'queueOrder');

        await its.commit(session);

        expect(restoreSpy).toHaveBeenCalledTimes(1);
        expect(rewindEvents).toHaveLength(1);
        expect(queueSpy).toHaveBeenCalledTimes(1);
        expect(queueSpy).toHaveBeenCalledWith(atTick, passOrder);

        unsubRewind();
        queueSpy.mockRestore();
        restoreSpy.mockRestore();
        session.destroy();
    });

    it('(c) held real ability commits via rollback and applies the held order once', async () => {
        const fixture = await mountLightBlastSessionFixture();
        const { session, casterUnitId, remoteUnitId, atTick, blastPixel } = fixture;
        const realOrder: BattleOrder = {
            unitId: remoteUnitId,
            abilityId: DOUBLE_PUNCH_ABILITY_ID,
            targets: [],
            endTurn: true,
        };
        const realKey = hashOrderId('p2', atTick, realOrder);

        const restoreSpy = vi.spyOn(session, 'restoreFromInMemorySnapshot');
        const rewindEvents: Array<{ type: string }> = [];
        const unsubRewind = session.subscribe((ev) => {
            if (ev.type === 'sequential_targeting_rewind') rewindEvents.push(ev);
        });
        session.setNetAdapter(stubNetAdapter({
            isOrderSubmitPathAvailable: () => true,
            submitOrder: vi.fn().mockResolvedValue(undefined),
        }));

        runLightBlastPreviewToDone(session, casterUnitId, blastPixel);

        const its = session.interactiveTargeting;
        its.holdRemoteOrder(atTick, realOrder, realKey);
        expect(its.wouldCommitInPlace(session)).toBe(false);

        const queueSpy = vi.spyOn(OrderManager.prototype, 'queueOrder');

        await its.commit(session);

        expect(restoreSpy).toHaveBeenCalledTimes(1);
        expect(rewindEvents).toHaveLength(1);
        expect(queueSpy).toHaveBeenCalledTimes(1);
        expect(queueSpy).toHaveBeenCalledWith(atTick, realOrder);

        unsubRewind();
        queueSpy.mockRestore();
        restoreSpy.mockRestore();
        session.destroy();
    });

    it('(d) held wait with movePath commits via rollback', async () => {
        const fixture = await mountLightBlastSessionFixture();
        const { session, casterUnitId, remoteUnitId, atTick, blastPixel } = fixture;
        const moveWait: BattleOrder = {
            unitId: remoteUnitId,
            abilityId: 'wait',
            targets: [],
            endTurn: true,
            movePath: [{ col: 6, row: 5 }],
        };
        const moveKey = hashOrderId('p2', atTick, moveWait);

        const restoreSpy = vi.spyOn(session, 'restoreFromInMemorySnapshot');
        session.setNetAdapter(stubNetAdapter({
            isOrderSubmitPathAvailable: () => true,
            submitOrder: vi.fn().mockResolvedValue(undefined),
        }));

        runLightBlastPreviewToDone(session, casterUnitId, blastPixel);

        const its = session.interactiveTargeting;
        its.holdRemoteOrder(atTick, moveWait, moveKey);
        expect(its.wouldCommitInPlace(session)).toBe(false);

        await its.commit(session);

        expect(restoreSpy).toHaveBeenCalledTimes(1);

        restoreSpy.mockRestore();
        session.destroy();
    });

    /**
     * Lobby BBA219: Light Blast preview spawned `ls_1`, rollback left a module counter at 1,
     * committed run used `ls_2` while the peer used `ls_1` → fingerprint mismatch with matching seeds.
     */
    it('Light Blast preview rollback reuses the same auto light id as a clean run from the mark', async () => {
        const fixture = await mountLightBlastSessionFixture();
        const { session, casterUnitId, remoteUnitId, atTick, blastPixel } = fixture;
        const engine = session.getEngine()!;
        const mark = engine.toJSON();
        const terrain = engine.terrainManager;

        const realOrder: BattleOrder = {
            unitId: remoteUnitId,
            abilityId: DOUBLE_PUNCH_ABILITY_ID,
            targets: [],
            endTurn: true,
        };
        const realKey = hashOrderId('p2', atTick, realOrder);

        session.setNetAdapter(stubNetAdapter({
            isOrderSubmitPathAvailable: () => true,
            submitOrder: vi.fn().mockResolvedValue(undefined),
        }));

        runLightBlastPreviewToDone(session, casterUnitId, blastPixel);

        const its = session.interactiveTargeting;
        its.holdRemoteOrder(atTick, realOrder, realKey);
        expect(its.wouldCommitInPlace(session)).toBe(false);

        await its.commit(session);

        const afterRollback = session.getEngine()!;
        expect(afterRollback.lightSources.filter((ls) => ls.id.startsWith('ls_'))).toHaveLength(0);

        const beforeRollbackSpawn = new Set(afterRollback.lightSources.map((ls) => ls.id));
        spawnBrightLight(afterRollback, blastPixel.x, blastPixel.y, 3);
        const rollbackPathId = afterRollback.lightSources.find((ls) => !beforeRollbackSpawn.has(ls.id))?.id;
        expect(rollbackPathId).toMatch(/^ls_\d+$/);

        const clean = GameEngine.fromJSON(mark, 'p1', terrain);
        const beforeCleanSpawn = new Set(clean.lightSources.map((ls) => ls.id));
        spawnBrightLight(clean, blastPixel.x, blastPixel.y, 3);
        const cleanId = clean.lightSources.find((ls) => !beforeCleanSpawn.has(ls.id))?.id;

        expect(rollbackPathId).toBe(cleanId);

        session.destroy();
    });
});

describe('non-host in-place commit (Fix C + Fix B)', () => {
    function makeNonHostP2Session(): BattleSession {
        const nonHostSession = new BattleSession({
            api: makeApiStub(),
            missionId: 'dark_awakening',
            playerId: 'p2',
            isHost: false,
        });
        nonHostSession.updateLobbyContext(
            {
                p1: { id: 'p1', name: 'P1', color: '#fff' },
                p2: { id: 'p2', name: 'P2', color: '#000' },
            },
            { p1: 'warrior', p2: 'ranger' },
        );
        return nonHostSession;
    }

    it('wouldCommitInPlace is false when assumed remote wait was queued during preview', async () => {
        const fixture = await mountLightBlastSessionFixture();
        const { session, casterUnitId, remoteUnitId, atTick } = fixture;

        const nonHostSession = makeNonHostP2Session();

        const engine = session.getEngine()!;
        const mark = engine.toJSON();
        mark.checkpointRuntimeFingerprintHex = engine.getRuntimeFingerprintHex();

        const its = nonHostSession.interactiveTargeting;
        its['_isActive'] = true;
        its['_abilityId'] = LIGHT_BLAST_ID;
        its['_unitId'] = casterUnitId;
        its['mark'] = mark;
        its['originalOrder'] = {
            unitId: casterUnitId,
            abilityId: LIGHT_BLAST_ID,
            targets: [],
            endTurn: true,
        };
        its['assumedWaitUnitIds'] = new Set([remoteUnitId]);
        its['assumedRemoteWaitDuringPreview'] = true;
        const passOrder = makePurePassOrder(remoteUnitId);
        its.holdRemoteOrder(atTick, passOrder, hashOrderId('p1', atTick, passOrder));

        nonHostSession.setNetAdapter(stubNetAdapter({
            isOrderSubmitPathAvailable: () => true,
            submitOrder: vi.fn().mockResolvedValue(undefined),
        }));

        expect(its.wouldCommitInPlace(nonHostSession)).toBe(false);

        session.destroy();
        nonHostSession.destroy();
    });

    it('non-host playahead past the mark with no dropped pause commits in_place (old non-host rollback rule removed)', async () => {
        const fixture = await mountLightBlastSessionFixture();
        const { session, remoteUnitId } = fixture;

        const nonHostSession = makeNonHostP2Session();
        const hostEngine = session.getEngine()!;

        const caster = hostEngine.getUnit(remoteUnitId)!;
        caster.abilities = [LIGHT_BLAST_ID];
        initializeAbilityRuntimeForUnit(caster);
        const light = new Light();
        caster.attachResource(light, hostEngine.eventBus);
        light.add(LIGHT_BLAST_LIGHT_COST);

        const mark = hostEngine.toJSON();
        mark.checkpointRuntimeFingerprintHex = hostEngine.getRuntimeFingerprintHex();
        const markTick = mark.gameTick;

        const its = nonHostSession.interactiveTargeting;
        its['_isActive'] = true;
        its['_abilityId'] = LIGHT_BLAST_ID;
        its['_unitId'] = remoteUnitId;
        its['mark'] = mark;
        its['originalOrder'] = {
            unitId: remoteUnitId,
            abilityId: LIGHT_BLAST_ID,
            targets: [],
            endTurn: true,
        };

        nonHostSession.setNetAdapter(stubNetAdapter({
            isOrderSubmitPathAvailable: () => true,
            submitOrder: vi.fn().mockResolvedValue(undefined),
        }));

        vi.spyOn(nonHostSession, 'getEngine').mockReturnValue({
            gameTick: markTick + 26,
            waitingForOrders: mark.waitingForOrders,
        } as ReturnType<BattleSession['getEngine']>);

        expect(its.getCommitMode(nonHostSession)).toBe('in_place');
        expect(its.wouldCommitInPlace(nonHostSession)).toBe(true);

        // A dropped other-player pause earlier in the playahead turns the same state into a plane commit.
        its.commitPlane = {
            gameTick: markTick + 10,
            snapshot: mark,
            waiters: [],
            naturalCompletionUnitIds: [],
        };
        its['assumedRemoteWaitDuringPreview'] = true;
        its.previewRunId = 7;
        its._playaheadUncertaintyRunId = 7;
        expect(its.getCommitMode(nonHostSession)).toBe('plane');
        expect(its.wouldCommitInPlace(nonHostSession)).toBe(false);

        // A missing-pick drop first leaves no plane: rollback to the mark.
        its.commitPlane = null;
        its.commitPlaneUnavailable = true;
        expect(its.getCommitMode(nonHostSession)).toBe('rollback');

        session.destroy();
        nonHostSession.destroy();
    });

    it('non-host: server-confirmed other waiter in mark.orders no longer forces rollback under playahead (was EC110E exception)', async () => {
        const fixture = await mountLightBlastSessionFixture();
        const { session, casterUnitId, remoteUnitId } = fixture;

        const nonHostSession = makeNonHostP2Session();
        const hostEngine = session.getEngine()!;

        hostEngine.state.orderMgr.applyOrder(makePurePassOrder(casterUnitId));

        const mark = hostEngine.toJSON();
        mark.checkpointRuntimeFingerprintHex = hostEngine.getRuntimeFingerprintHex();
        const markTick = mark.gameTick;

        const its = nonHostSession.interactiveTargeting;
        its['_isActive'] = true;
        its['_abilityId'] = LIGHT_BLAST_ID;
        its['_unitId'] = remoteUnitId;
        its['mark'] = mark;
        its['originalOrder'] = {
            unitId: remoteUnitId,
            abilityId: LIGHT_BLAST_ID,
            targets: [],
            endTurn: true,
        };

        nonHostSession.setNetAdapter(stubNetAdapter({
            isOrderSubmitPathAvailable: () => true,
            submitOrder: vi.fn().mockResolvedValue(undefined),
        }));

        vi.spyOn(nonHostSession, 'getEngine').mockReturnValue({
            gameTick: markTick + 26,
            waitingForOrders: mark.waitingForOrders,
        } as ReturnType<BattleSession['getEngine']>);

        expect(its.getCommitMode(nonHostSession)).toBe('in_place');

        session.destroy();
        nonHostSession.destroy();
    });

    it('rollback-only: assumed-wait held pure-pass row no longer toggles in-place under playahead', async () => {
        const fixture = await mountLightBlastSessionFixture();
        const { session, casterUnitId, remoteUnitId, atTick } = fixture;

        const nonHostSession = makeNonHostP2Session();
        const hostEngine = session.getEngine()!;
        const mark = hostEngine.toJSON();
        mark.checkpointRuntimeFingerprintHex = hostEngine.getRuntimeFingerprintHex();
        const markTick = mark.gameTick;

        const passOrder = makePurePassOrder(casterUnitId);
        const passKey = hashOrderId('p1', atTick, passOrder);

        nonHostSession.setNetAdapter(stubNetAdapter({
            isOrderSubmitPathAvailable: () => true,
            submitOrder: vi.fn().mockResolvedValue(undefined),
        }));

        const its = nonHostSession.interactiveTargeting;
        its['_isActive'] = true;
        its['_abilityId'] = LIGHT_BLAST_ID;
        its['_unitId'] = remoteUnitId;
        its['mark'] = mark;
        its['originalOrder'] = {
            unitId: remoteUnitId,
            abilityId: LIGHT_BLAST_ID,
            targets: [],
            endTurn: true,
        };
        its['assumedWaitUnitIds'] = new Set([casterUnitId]);
        its['assumedRemoteWaitDuringPreview'] = true;

        vi.spyOn(nonHostSession, 'getEngine').mockReturnValue({
            gameTick: markTick + 26,
            waitingForOrders: mark.waitingForOrders,
        } as ReturnType<BattleSession['getEngine']>);

        expect(its.wouldCommitInPlace(nonHostSession)).toBe(false);

        its.holdRemoteOrder(atTick, passOrder, passKey);
        expect(its.wouldCommitInPlace(nonHostSession)).toBe(false);

        session.destroy();
        nonHostSession.destroy();
    });

    it('Fix B phase-3: deferred queue row suppresses order_submit_failed on rollback commit', async () => {
        const fixture = await mountLightBlastSessionFixture();
        const { session, casterUnitId, remoteUnitId, atTick, blastPixel } = fixture;

        const failEvents: Array<{ type: string }> = [];
        session.subscribe((ev) => {
            if (ev.type === 'order_submit_failed') failEvents.push(ev);
        });

        session.setNetAdapter(stubNetAdapter({
            isOrderSubmitPathAvailable: () => true,
            submitOrder: vi.fn().mockResolvedValue(undefined),
            hasDeferredOrderFor: vi.fn().mockReturnValue(true),
        }));

        runLightBlastPreviewToDone(session, casterUnitId, blastPixel);

        const its = session.interactiveTargeting;
        const realOrder: BattleOrder = {
            unitId: remoteUnitId,
            abilityId: DOUBLE_PUNCH_ABILITY_ID,
            targets: [],
            endTurn: true,
        };
        its.holdRemoteOrder(atTick, realOrder, hashOrderId('p2', atTick, realOrder));
        expect(its.wouldCommitInPlace(session)).toBe(false);

        await its.commit(session);

        expect(failEvents).toHaveLength(0);

        session.destroy();
    });

    it('Fix B regression: recovering window (isOrderSubmitPathAvailable false) still reaches submitOrder instead of dropping the order', async () => {
        const fixture = await mountLightBlastSessionFixture();
        const { session, casterUnitId, remoteUnitId, atTick, blastPixel } = fixture;

        const failEvents: Array<{ type: string }> = [];
        session.subscribe((ev) => {
            if (ev.type === 'order_submit_failed') failEvents.push(ev);
        });

        // isOrderSubmitPathAvailable() is false during a BattleNet recovery/awaiting-ack window.
        // submitCommittedTargetingOrder must still call submitOrder (which itself defers the
        // order via BattleNet's own recovery-defer gate) rather than short-circuiting before
        // ever reaching that gate — the pre-fix regression dropped the order and showed the
        // "Your order was not accepted" banner even though BattleNet would have deferred it.
        const submitOrder = vi.fn().mockResolvedValue(undefined);
        session.setNetAdapter(stubNetAdapter({
            isOrderSubmitPathAvailable: () => false,
            submitOrder,
            hasDeferredOrderFor: vi.fn().mockReturnValue(true),
        }));

        runLightBlastPreviewToDone(session, casterUnitId, blastPixel);

        const its = session.interactiveTargeting;
        const realOrder: BattleOrder = {
            unitId: remoteUnitId,
            abilityId: DOUBLE_PUNCH_ABILITY_ID,
            targets: [],
            endTurn: true,
        };
        its.holdRemoteOrder(atTick, realOrder, hashOrderId('p2', atTick, realOrder));
        expect(its.wouldCommitInPlace(session)).toBe(false);

        await its.commit(session);

        expect(submitOrder).toHaveBeenCalled();
        expect(failEvents).toHaveLength(0);

        session.destroy();
    });

    it('DF0266: phase-3 treats registered dedupe as success when sim consumed pending row', async () => {
        const fixture = await mountLightBlastSessionFixture();
        const { session, casterUnitId, remoteUnitId, atTick, blastPixel } = fixture;

        const failEvents: Array<{ type: string }> = [];
        session.subscribe((ev) => {
            if (ev.type === 'order_submit_failed') failEvents.push(ev);
        });

        session.setNetAdapter(stubNetAdapter({
            isOrderSubmitPathAvailable: () => true,
            submitOrder: vi.fn(async (order: BattleOrder, tick: number) => {
                // Simulates optimistic apply + tryResumeParallel consuming the pending row.
                session.seedRemoteOrderDedupeKeys([hashOrderId('p1', tick, order)]);
            }),
            hasDeferredOrderFor: vi.fn().mockReturnValue(false),
        }));

        runLightBlastPreviewToDone(session, casterUnitId, blastPixel);

        const its = session.interactiveTargeting;
        const realOrder: BattleOrder = {
            unitId: remoteUnitId,
            abilityId: DOUBLE_PUNCH_ABILITY_ID,
            targets: [],
            endTurn: true,
        };
        its.holdRemoteOrder(atTick, realOrder, hashOrderId('p2', atTick, realOrder));
        expect(its.wouldCommitInPlace(session)).toBe(false);

        await its.commit(session);

        expect(failEvents).toHaveLength(0);

        session.destroy();
    });

    it('Fix B phase-3: emits order_submit_failed when submit did not land and no deferred row', async () => {
        const fixture = await mountLightBlastSessionFixture();
        const { session, casterUnitId, remoteUnitId, atTick, blastPixel } = fixture;

        const failEvents: Array<{ type: string }> = [];
        session.subscribe((ev) => {
            if (ev.type === 'order_submit_failed') failEvents.push(ev);
        });

        session.setNetAdapter(stubNetAdapter({
            isOrderSubmitPathAvailable: () => true,
            submitOrder: vi.fn().mockResolvedValue(undefined),
            hasDeferredOrderFor: vi.fn().mockReturnValue(false),
        }));

        runLightBlastPreviewToDone(session, casterUnitId, blastPixel);

        const its = session.interactiveTargeting;
        const realOrder: BattleOrder = {
            unitId: remoteUnitId,
            abilityId: DOUBLE_PUNCH_ABILITY_ID,
            targets: [],
            endTurn: true,
        };
        its.holdRemoteOrder(atTick, realOrder, hashOrderId('p2', atTick, realOrder));

        await its.commit(session);

        expect(failEvents).toHaveLength(1);
        expect(failEvents[0]?.type).toBe('order_submit_failed');

        session.destroy();
    });

    it('8AF2AB: retargets stale mark batch to heartbeat orderBatchAtTick on rollback commit', async () => {
        const fixture = await mountLightBlastSessionFixture();
        const { session, casterUnitId, remoteUnitId, atTick, blastPixel } = fixture;
        const STALE_MARK_BATCH = atTick - 1;
        const HEARTBEAT_BATCH = atTick;

        const failEvents: Array<{ type: string }> = [];
        session.subscribe((ev) => {
            if (ev.type === 'order_submit_failed') failEvents.push(ev);
        });

        const submitOrder = vi.fn(async (order: BattleOrder, tick: number) => {
            const eng = session.getEngine();
            if (eng) {
                eng.state.orderMgr.queueOrder(tick, { ...order, endTurn: true });
            }
        });
        session.setNetAdapter(stubNetAdapter({
            isOrderSubmitPathAvailable: () => true,
            isOrderBatchTickSubmittable: (tick: number) => tick >= HEARTBEAT_BATCH,
            getHeartbeatOrderBatchAtTick: () => HEARTBEAT_BATCH,
            isLocalPlayerExpectedToAct: () => true,
            submitOrder,
            hasDeferredOrderFor: vi.fn().mockReturnValue(false),
        }));

        runLightBlastPreviewToDone(session, casterUnitId, blastPixel);

        const its = session.interactiveTargeting;
        const realOrder: BattleOrder = {
            unitId: remoteUnitId,
            abilityId: DOUBLE_PUNCH_ABILITY_ID,
            targets: [],
            endTurn: true,
        };
        its.holdRemoteOrder(HEARTBEAT_BATCH, realOrder, hashOrderId('p2', HEARTBEAT_BATCH, realOrder));
        const mark = its['mark'] as SerializedGameState | null;
        if (mark?.waitingForOrders) {
            mark.waitingForOrders.atTick = STALE_MARK_BATCH;
        }

        await its.commit(session);

        expect(failEvents).toHaveLength(0);
        expect(submitOrder).toHaveBeenCalledWith(expect.objectContaining({ unitId: casterUnitId }), HEARTBEAT_BATCH);

        session.destroy();
    });

    it('EC110E end-to-end: non-host playahead commit succeeds without soft-align or order_submit_failed', async () => {
        const fixture = await mountLightBlastSessionFixture();
        const { session: hostSession, casterUnitId, remoteUnitId, atTick, blastPixel } = fixture;
        const hostEngine = hostSession.getEngine()!;

        const hostPassOrder = makePurePassOrder(casterUnitId);
        const hostPassKey = hashOrderId('p1', atTick, hostPassOrder);
        hostEngine.state.orderMgr.applyOrder(hostPassOrder);

        const snapshot = hostEngine.toJSON();
        snapshot.checkpointRuntimeFingerprintHex = hostEngine.getRuntimeFingerprintHex();

        const nonHostSession = makeNonHostP2Session();
        await nonHostSession.load({
            players: {
                p1: { id: 'p1', name: 'P1', color: '#fff' },
                p2: { id: 'p2', name: 'P2', color: '#000' },
            },
            characterSelections: { p1: 'warrior', p2: 'ranger' },
            battleSeed: 1,
        });
        nonHostSession.getEngine()!.stop();
        nonHostSession.restoreFromInMemorySnapshot(snapshot);
        nonHostSession.getEngine()!.stop();

        const engine = nonHostSession.getEngine()!;
        const localCaster = engine.getUnit(remoteUnitId)!;
        localCaster.abilities = [LIGHT_BLAST_ID];
        initializeAbilityRuntimeForUnit(localCaster);
        const light = new Light();
        localCaster.attachResource(light, engine.eventBus);
        light.add(LIGHT_BLAST_LIGHT_COST);

        const enemy = createTargetDummyAtWorld(engine, blastPixel.x, blastPixel.y, {
            id: 'enemy_ec110e_e2e',
            hp: 100,
        });
        initializeAbilityRuntimeForUnit(enemy);
        engine.addUnit(enemy, 'initialGameSpawn');

        nonHostSession.applyRemoteOrders([
            { atTick, order: hostPassOrder, idHash: hostPassKey, playerId: 'p1' },
        ]);

        const hostTick = atTick - 1;
        const hostFp =
            nonHostSession.getFingerprintRange(hostTick, hostTick)[0]?.fp ?? 'aaaaaaaaaaaaaaaa';
        const appendBattleOrder = vi.fn(async (_l: string, _g: string, body: { idHash?: string }) => ({
            accepted: true,
            idHash: body.idHash ?? 'guest_order',
        }));
        const lobbyApi = {
            appendLobbyLog: vi.fn(async () => ({ success: true })),
            appendLobbyLogBatch: vi.fn(async () => ({ success: true })),
            appendBattleOrder,
            getBattleOrdersRange: vi.fn(async () => ({ orders: [] })),
            mergeBattleAppliedOrders: vi.fn(async () => ({ success: true, merged: 0 })),
            getBattleHeartbeat: vi.fn(async () => ({
                hostTick,
                hostFingerprint: hostFp,
                hostPaused: true,
                ordersTipTick: hostTick,
                orderBatchAtTick: atTick,
                pausedAtTick: atTick,
                expectingFromPlayerIds: ['p2'],
                initialFingerprint: nonHostSession.getInitialFingerprint(),
                heartbeatSeq: 0,
            })),
            saveBattleInitialState: vi.fn(async () => {}),
            getBattleInitialState: vi.fn(async () => ({
                state: snapshot,
                initialFingerprint: nonHostSession.getInitialFingerprint(),
            })),
            saveBattleSnapshot: vi.fn(async () => {}),
            getBattleSnapshot: vi.fn(async () => ({
                tick: hostTick,
                state: snapshot,
                synchash: null,
            })),
            appendBattleFingerprints: vi.fn(async () => ({ appended: 0 })),
            getBattleFingerprintsRange: vi.fn(async () => ({ records: [] })),
        };
        const net = new BattleNet({
            api: lobbyApi as unknown as LobbyClient,
            session: nonHostSession,
            isHost: false,
            lobbyId: 'l1',
            gameId: 'g1',
            playerId: 'p2',
        });
        nonHostSession.setNetAdapter(net);

        const softAlignSpy = vi.spyOn(net, 'softAlignToHostPausePlane').mockImplementation(() => {});
        const loadSpy = vi.spyOn(nonHostSession, 'loadFromSnapshot');

        await net.pollOnce();
        softAlignSpy.mockRestore();

        const markTick = engine.gameTick;
        const its = nonHostSession.interactiveTargeting;
        its.begin(
            {
                unitId: remoteUnitId,
                abilityId: LIGHT_BLAST_ID,
                targets: [],
                endTurn: true,
            },
            nonHostSession,
        );
        const targetPaused = stepUntil(
            engine,
            () => engine.waitingForTargetInput?.label === LIGHT_BLAST_TARGET_LABEL,
            120,
        );
        expect(targetPaused).toBe(true);
        its.resolveTarget(
            LIGHT_BLAST_TARGET_LABEL,
            { type: 'pixel', position: blastPixel },
            nonHostSession,
        );
        const playaheadReached = stepUntil(
            engine,
            () => engine.gameTick > markTick && engine.waitingForOrders != null,
            500,
        );
        expect(playaheadReached).toBe(true);

        const softAlignMidPreview = vi.spyOn(net, 'softAlignToHostPausePlane');
        await net.pollOnce();
        expect(softAlignMidPreview).not.toHaveBeenCalled();
        expect(loadSpy).not.toHaveBeenCalled();

        const failEvents: Array<{ type: string }> = [];
        nonHostSession.subscribe((ev) => {
            if (ev.type === 'order_submit_failed') failEvents.push(ev);
        });

        await nonHostSession.interactiveTargeting.commit(nonHostSession);

        if (appendBattleOrder.mock.calls.length === 0) {
            await net.pollOnce();
        }

        expect(failEvents).toHaveLength(0);
        expect(appendBattleOrder).toHaveBeenCalled();
        const postedAtTick = (appendBattleOrder.mock.calls[0]?.[2] as { atTick?: number } | undefined)?.atTick;
        expect(postedAtTick).toBe(atTick);
        expect(net.getOrderSyncSummary().queued).toBe(0);

        hostSession.destroy();
        nonHostSession.destroy();
    });
});

describe('Reset/Replay pre-restore refresh (Step 2)', () => {
    it('ITS mark stays isolated from live aiContext / activeAbilities across replay', async () => {
        const fixture = await mountLightBlastSessionFixture();
        const { session, casterUnitId, blastPixel } = fixture;
        const enemyId = 'enemy_commit_test';

        session.setNetAdapter(stubNetAdapter({
            refreshRemoteOrdersForTargetingPreview: vi.fn().mockResolvedValue(undefined),
        }));

        const its = session.interactiveTargeting;
        its.begin(
            {
                unitId: casterUnitId,
                abilityId: LIGHT_BLAST_ID,
                targets: [],
                endTurn: true,
            },
            session,
        );

        const mark = its['mark'] as SerializedGameState;
        const markEnemy = mark.units.find((u) => (u as { id?: string }).id === enemyId) as {
            id: string;
            x: number;
            y: number;
            aiContext: Record<string, unknown>;
            activeAbilities: unknown[];
        };
        expect(markEnemy).toBeDefined();
        const markX = markEnemy.x;
        const markY = markEnemy.y;
        const markAiCtx = markEnemy.aiContext;
        const markActiveAbilities = markEnemy.activeAbilities;

        // Live preview must not mutate the frozen mark via shared refs.
        const liveEnemy = session.getEngine()!.getUnit(enemyId)!;
        liveEnemy.aiContext = { ...liveEnemy.aiContext, targetUnitId: 'poison' };
        (liveEnemy.aiContext as Record<string, unknown>).probe = 'mutated';
        expect(markAiCtx).not.toBe(liveEnemy.aiContext);
        expect((markAiCtx as Record<string, unknown>).probe).toBeUndefined();

        const paused = stepUntil(
            session.getEngine()!,
            () => session.getEngine()!.waitingForTargetInput?.label === LIGHT_BLAST_TARGET_LABEL,
            120,
        );
        expect(paused).toBe(true);
        its.resolveTarget(LIGHT_BLAST_TARGET_LABEL, { type: 'pixel', position: blastPixel }, session);
        stepUntil(
            session.getEngine()!,
            () => isITSPreviewComplete(session.getEngine()!),
            300,
        );

        // Several restores — previously aliased activeAbilities into the mark.
        for (let i = 0; i < 3; i++) {
            await its.replay(session);
            stepUntil(
                session.getEngine()!,
                () => isITSPreviewComplete(session.getEngine()!),
                300,
            );
        }

        expect(markEnemy.x).toBe(markX);
        expect(markEnemy.y).toBe(markY);
        expect(markEnemy.activeAbilities).toBe(markActiveAbilities);
        expect(markEnemy.activeAbilities).toHaveLength(0);

        await its.reset(session);
        its.begin(
            {
                unitId: casterUnitId,
                abilityId: LIGHT_BLAST_ID,
                targets: [],
                endTurn: true,
            },
            session,
        );
        const enemyAfterReset = session.getEngine()!.getUnit(enemyId)!;
        expect(enemyAfterReset.x).toBe(markX);
        expect(enemyAfterReset.y).toBe(markY);

        session.destroy();
    });

    it('replay holds order apply until rewind presentation completes', async () => {
        const fixture = await mountLightBlastSessionFixture();
        const { session, casterUnitId, blastPixel } = fixture;

        session.setNetAdapter(stubNetAdapter({
            refreshRemoteOrdersForTargetingPreview: vi.fn().mockResolvedValue(undefined),
        }));

        const rewindReasons: string[] = [];
        session.subscribe((ev) => {
            if (ev.type === 'sequential_targeting_rewind') {
                rewindReasons.push(ev.reason);
                session.deferRewindPresentationUntilNotified();
            }
        });

        runLightBlastPreviewToDone(session, casterUnitId, blastPixel);
        const its = session.interactiveTargeting;
        const markTick = its.savedLocalTick;
        expect(markTick).not.toBeNull();

        const applySpy = vi.spyOn(OrderManager.prototype, 'applyOrder');
        const replayPromise = its.replay(session);

        await vi.waitFor(() => {
            const eng = session.getEngine();
            expect(eng).not.toBeNull();
            expect(eng!.isPaused).toBe(true);
            expect(eng!.gameTick).toBe(markTick);
            expect(eng!.waitingForOrders).not.toBeNull();
        });
        expect(applySpy).not.toHaveBeenCalled();
        // Replay is a plain rollback, not a turn commit.
        expect(rewindReasons).toEqual(['rollback']);

        session.notifyRewindPresentationComplete();
        await replayPromise;

        expect(applySpy).toHaveBeenCalled();
        expect(session.getEngine()!.waitingForOrders).toBeNull();

        applySpy.mockRestore();
        session.destroy();
    });

    it('held order registered before reset() is pending after restore', async () => {
        const fixture = await mountLightBlastSessionFixture();
        const { session, casterUnitId, remoteUnitId, atTick } = fixture;
        const passOrder = makePurePassOrder(remoteUnitId);
        const passKey = hashOrderId('p2', atTick, passOrder);

        session.setNetAdapter(stubNetAdapter({
            refreshRemoteOrdersForTargetingPreview: vi.fn().mockResolvedValue(undefined),
        }));

        const previewEngine = session.getEngine()!;
        const its = session.interactiveTargeting;

        its.begin(
            {
                unitId: casterUnitId,
                abilityId: LIGHT_BLAST_ID,
                targets: [],
                endTurn: true,
            },
            session,
        );

        const paused = stepUntil(
            previewEngine,
            () => previewEngine.waitingForTargetInput?.label === LIGHT_BLAST_TARGET_LABEL,
            120,
        );
        expect(paused).toBe(true);

        its.holdRemoteOrder(atTick, passOrder, passKey);

        await its.reset(session);

        const restoredEngine = session.getEngine()!;
        expect(its.isActive).toBe(false);
        expect(
            restoredEngine.state.orderMgr.hasPendingEndTurnOrderForUnit(remoteUnitId, atTick),
        ).toBe(true);

        session.destroy();
    });
});

describe('terminal outcome during ITS preview (auto-commit before surfacing UI)', () => {
    /**
     * Install an always-active eliminateAllEnemies victory check and reduce the field to a
     * single one-blast-kill enemy, so the preview cast latches victory during playahead.
     */
    function armVictoryOnDummyKill(engine: GameEngine): void {
        engine.setLevelEvents([
            {
                type: 'victoryCheck',
                trigger: { afterRound: 0 },
                conditions: [{ type: 'eliminateAllEnemies' }],
            },
        ]);
        for (const unit of engine.units) {
            if (unit.teamId === 'enemy' && unit.id !== 'enemy_commit_test') {
                unit.hp = 0;
            }
        }
        const dummy = engine.getUnit('enemy_commit_test')!;
        dummy.hp = LIGHT_BLAST_DAMAGE;
    }

    function beginBlastPreviewAndKill(
        session: BattleSession,
        casterUnitId: string,
        blastPixel: { x: number; y: number },
    ): void {
        const engine = session.getEngine()!;
        const its = session.interactiveTargeting;
        its.begin(
            {
                unitId: casterUnitId,
                abilityId: LIGHT_BLAST_ID,
                targets: [],
                endTurn: true,
            },
            session,
        );
        const paused = stepUntil(engine, () => engine.waitingForTargetInput?.label === LIGHT_BLAST_TARGET_LABEL, 120);
        expect(paused).toBe(true);
        its.resolveTarget(LIGHT_BLAST_TARGET_LABEL, { type: 'pixel', position: blastPixel }, session);
        const terminal = stepUntil(engine, () => engine.state.levelEventManager.isTerminal, 300);
        expect(terminal).toBe(true);
    }

    it('host in-place: victory during preview persists the order, then fires onVictory', async () => {
        const onVictory = vi.fn();
        const fixture = await mountLightBlastSessionFixture({ onVictory });
        const { session, casterUnitId, remoteUnitId, atTick, blastPixel } = fixture;
        const engine = session.getEngine()!;

        // Other waiter confirmed before begin → no assumed waits → in-place commit allowed.
        engine.state.orderMgr.applyOrder(makePurePassOrder(remoteUnitId));

        const persistCommittedOrder = vi.fn((_order: BattleOrder, _atTick: number, _token?: unknown) => ({ queued: true, landed: Promise.resolve(true) }));
        session.setNetAdapter(stubNetAdapter({
            isOrderSubmitPathAvailable: () => true,
            persistCommittedOrder,
        }));
        const restoreSpy = vi.spyOn(session, 'restoreFromInMemorySnapshot');

        armVictoryOnDummyKill(engine);
        beginBlastPreviewAndKill(session, casterUnitId, blastPixel);

        // Victory UI must wait for the async auto-commit to persist the order first.
        await vi.waitFor(() => {
            expect(persistCommittedOrder).toHaveBeenCalledTimes(1);
            expect(onVictory).toHaveBeenCalledWith('victory', expect.any(Number), expect.objectContaining({ objectives: expect.any(Array) }));
        });
        const [committedOrder, committedAtTick] = persistCommittedOrder.mock.calls[0] as [BattleOrder, number];
        expect(committedOrder.unitId).toBe(casterUnitId);
        expect(committedOrder.abilityId).toBe(LIGHT_BLAST_ID);
        expect(committedAtTick).toBe(atTick);
        expect(persistCommittedOrder.mock.invocationCallOrder[0]).toBeLessThan(
            onVictory.mock.invocationCallOrder[0],
        );

        // In-place: same engine, preview flags cleared, session inactive.
        expect(restoreSpy).not.toHaveBeenCalled();
        expect(session.getEngine()).toBe(engine);
        expect(engine.isSequentialTargetingPreview).toBe(false);
        expect(session.interactiveTargeting.isActive).toBe(false);

        restoreSpy.mockRestore();
        session.destroy();
    });

    it('rollback: victory during preview restores the mark and resubmits without firing onVictory early', async () => {
        const onVictory = vi.fn();
        const fixture = await mountLightBlastSessionFixture({ onVictory });
        const { session, casterUnitId, remoteUnitId, atTick, blastPixel } = fixture;
        const engine = session.getEngine()!;

        const submitOrder = vi.fn().mockResolvedValue(undefined);
        session.setNetAdapter(stubNetAdapter({
            isOrderSubmitPathAvailable: () => true,
            submitOrder,
        }));
        const restoreSpy = vi.spyOn(session, 'restoreFromInMemorySnapshot');

        armVictoryOnDummyKill(engine);

        const its = session.interactiveTargeting;
        its.begin(
            {
                unitId: casterUnitId,
                abilityId: LIGHT_BLAST_ID,
                targets: [],
                endTurn: true,
            },
            session,
        );
        const paused = stepUntil(engine, () => engine.waitingForTargetInput?.label === LIGHT_BLAST_TARGET_LABEL, 120);
        expect(paused).toBe(true);
        // Held real ability order forces the rollback path at commit time.
        const heldReal: BattleOrder = {
            unitId: remoteUnitId,
            abilityId: DOUBLE_PUNCH_ABILITY_ID,
            targets: [],
            endTurn: true,
        };
        its.holdRemoteOrder(atTick, heldReal, hashOrderId('p2', atTick, heldReal));
        its.resolveTarget(LIGHT_BLAST_TARGET_LABEL, { type: 'pixel', position: blastPixel }, session);
        const terminal = stepUntil(engine, () => engine.state.levelEventManager.isTerminal, 300);
        expect(terminal).toBe(true);

        await vi.waitFor(() => {
            expect(submitOrder).toHaveBeenCalledTimes(1);
        });

        // Preview terminal state was discarded: mark restored, order resubmitted, no early victory UI.
        expect(restoreSpy).toHaveBeenCalledTimes(1);
        expect(onVictory).not.toHaveBeenCalled();
        const restoredEngine = session.getEngine()!;
        expect(restoredEngine).not.toBe(engine);
        expect(restoredEngine.state.levelEventManager.isTerminal).toBe(false);
        expect(session.interactiveTargeting.isActive).toBe(false);

        restoreSpy.mockRestore();
        session.destroy();
    });
});

describe('interactive sequential targeting — conditional cancel stop point', () => {
    function buildDiggingClawsRockFixture() {
        resetGameObjectIdCounter(1);
        const engine = buildTinyBattleEngine({
            gridW: 14,
            gridH: 10,
            localPlayerId: TINY_BATTLE_PLAYER_ID,
            grass: true,
        });
        for (let col = DC_ROCK_START_COL; col <= DC_ROCK_END_COL; col++) {
            for (let row = DC_ROCK_START_ROW; row <= DC_ROCK_END_ROW; row++) {
                engine.terrainManager!.grid.set(col, row, TerrainType.Rock);
            }
        }
        // Digging Claws breaks the rock it enters, so it ends inside a wall only when it starts in one it
        // cannot break: the caster stands in a Brick tile (no brick access) set into the rock block.
        engine.terrainManager!.grid.set(DC_ROCK_START_COL, 5, TerrainType.Brick);
        const playerX = DC_ROCK_START_COL * CELL_SIZE + CELL_SIZE / 2;
        const playerY = 5 * CELL_SIZE + CELL_SIZE / 2;
        const player = spawnTinyPlayerUnit(engine, {
            playerId: TINY_BATTLE_PLAYER_ID,
            x: 2 * CELL_SIZE + CELL_SIZE / 2,
            y: playerY,
            abilities: [DIGGING_CLAWS_ABILITY_ID],
        });
        player.attachResource(new Movement(), engine.eventBus);
        // Run to the first order pause in the open, then entomb the caster: wall-unstick would push a
        // unit that starts in the wall out before it could act.
        stepUntil(engine, () => engine.waitingForOrders != null);
        player.x = playerX;
        player.y = playerY;
        const targetInRock = {
            x: DC_ROCK_START_COL * CELL_SIZE + CELL_SIZE / 2 - 10,
            y: playerY,
        };
        return { engine, player, targetInRock };
    }

    it('host ITS preview reaches isITSPreviewComplete when Digging Claws dash ends in rock', () => {
        const { engine, player, targetInRock } = buildDiggingClawsRockFixture();

        stepUntil(engine, () => engine.waitingForOrders != null);

        engine.isSequentialTargetingPreview = true;
        engine.sequentialTargetingPreviewCast = {
            unitId: player.id,
            abilityId: DIGGING_CLAWS_ABILITY_ID,
            startRound: engine.roundNumber, beganAtGameTime: engine.gameTime,
        };

        engine.state.orderMgr.applyOrder({
            unitId: player.id,
            abilityId: DIGGING_CLAWS_ABILITY_ID,
            targets: [{ type: 'pixel', position: targetInRock }],
            targetsByLabel: { [DIGGING_CLAWS_DASH_LABEL]: { type: 'pixel', position: targetInRock } },
            endTurn: true,
        });

        const settled = stepUntil(
            engine,
            () =>
                player.activeAbilities.some((a) => a.conditionalCancelPaused)
                && engine.waitingForOrders != null,
            400,
        );

        expect(settled).toBe(true);
        expect(isITSPreviewComplete(engine)).toBe(true);
        expect(engine.isSequentialTargetingPreview).toBe(true);
        expect(engine.sequentialTargetingPreviewCast).not.toBeNull();
        expect(engine.isPaused).toBe(true);
        expect(engine.state.orderMgr.getActiveOrderWaiterForPlayer(TINY_BATTLE_PLAYER_ID)).not.toBeNull();
        expect(engine.terrainManager!.isPassable(player.x, player.y)).toBe(false);

        engine.destroy();
    });

    /** Host session in ITS preview, frozen at Digging Claws' conditional-cancel pause in rock. */
    async function mountDiggingClawsConditionalCancelPreview() {
        const session = new BattleSession({
            api: makeApiStub(),
            missionId: 'dark_awakening',
            playerId: TINY_BATTLE_PLAYER_ID,
            isHost: true,
        });
        await session.load({
            players: { [TINY_BATTLE_PLAYER_ID]: { id: TINY_BATTLE_PLAYER_ID, name: 'P1', color: '#fff' } },
            characterSelections: { [TINY_BATTLE_PLAYER_ID]: 'warrior' },
            battleSeed: 1,
        });
        const engine = session.getEngine()!;
        engine.stop();

        for (let col = DC_ROCK_START_COL; col <= DC_ROCK_END_COL; col++) {
            for (let row = DC_ROCK_START_ROW; row <= DC_ROCK_END_ROW; row++) {
                engine.terrainManager!.grid.set(col, row, TerrainType.Rock);
            }
        }
        // Digging Claws breaks the rock it enters, so it ends inside a wall only when it starts in one it
        // cannot break: the caster stands in a Brick tile (no brick access) set into the rock block.
        engine.terrainManager!.grid.set(DC_ROCK_START_COL, 5, TerrainType.Brick);

        const player = engine.getLocalPlayerUnit()!;
        const playerX = DC_ROCK_START_COL * CELL_SIZE + CELL_SIZE / 2;
        const playerY = 5 * CELL_SIZE + CELL_SIZE / 2;
        player.x = 2 * CELL_SIZE + CELL_SIZE / 2;
        player.y = playerY;
        player.abilities = [DIGGING_CLAWS_ABILITY_ID];
        initializeAbilityRuntimeForUnit(player);
        player.attachResource(new Movement(), engine.eventBus);

        stepUntil(engine, () => engine.waitingForOrders != null);
        // Entomb the caster only now: wall-unstick would push a unit that starts in the wall out.
        player.x = playerX;
        player.y = playerY;

        const targetInRock = {
            x: DC_ROCK_START_COL * CELL_SIZE + CELL_SIZE / 2 - 10,
            y: playerY,
        };
        const its = session.interactiveTargeting;
        its.begin(
            {
                unitId: player.id,
                abilityId: DIGGING_CLAWS_ABILITY_ID,
                targets: [],
                endTurn: true,
            },
            session,
        );
        expect(engine.waitingForTargetInput?.label).toBe(DIGGING_CLAWS_DASH_LABEL);

        its.resolveTarget(
            DIGGING_CLAWS_DASH_LABEL,
            { type: 'pixel', position: targetInRock },
            session,
        );

        const settled = stepUntil(
            engine,
            () =>
                player.activeAbilities.some((a) => a.conditionalCancelPaused)
                && engine.waitingForOrders != null,
            400,
        );

        expect(settled).toBe(true);
        expect(isITSPreviewComplete(engine)).toBe(true);
        expect(its.isActive).toBe(true);
        expect(engine.isSequentialTargetingPreview).toBe(true);

        return { session, engine, player, its };
    }

    it('host BattleSession ITS Done then commit when Digging Claws triggers conditional cancel in rock', async () => {
        const { session, engine, player, its } = await mountDiggingClawsConditionalCancelPreview();
        const markBatchAtTick = its.getDiagState().markBatchAtTick;

        const persistCommittedOrder = vi.fn((_order: BattleOrder, _atTick: number, _token?: unknown) => ({ queued: true, landed: Promise.resolve(true) }));
        session.setNetAdapter(stubNetAdapter({
            isOrderSubmitPathAvailable: () => true,
            persistCommittedOrder,
        }));

        await its.commit(session);

        // The cast is finalized for the mark batch; the conditional-cancel pause is a new batch
        // at the preview's own pause plane (same as a non-ITS cast reaching the pause).
        expect(persistCommittedOrder).toHaveBeenCalledTimes(1);
        expect(persistCommittedOrder).toHaveBeenCalledWith(
            expect.objectContaining({ endTurn: true }),
            markBatchAtTick,
            // In-place commit persists with the run's commit token (Step 7).
            expect.objectContaining({ engineEpoch: expect.any(Number) }),
        );
        expect(engine.waitingForOrders?.atTick).toBe(engine.gameTick + 1);
        expect(its.isActive).toBe(false);
        expect(engine.isSequentialTargetingPreview).toBe(false);
        expect(engine.isPaused).toBe(true);
        expect(player.activeAbilities.some((a) => a.conditionalCancelPaused)).toBe(true);
        expect(engine.state.orderMgr.getActiveOrderWaiterForPlayer(TINY_BATTLE_PLAYER_ID)).not.toBeNull();

        session.destroy();
    });

    it('host follow-up at conditional-cancel pause is accepted after promotion flushes the preview checkpoint (lobby E27AE2)', async () => {
        const { session, engine, player, its } = await mountDiggingClawsConditionalCancelPreview();

        session.setNetAdapter(stubNetAdapter({
            isOrderSubmitPathAvailable: () => true,
            persistCommittedOrder: vi.fn((_order: BattleOrder, _atTick: number, _token?: unknown) => ({ queued: true, landed: Promise.resolve(true) })),
        }));
        await its.commit(session);

        // promotePreview flushes the preview's latest checkpoint, so the heartbeat host tick
        // jumps to the engine tick; batches at or before it are stale (BattleNet.isOrderBatchTickSubmittable).
        const hostTickAfterFlush = engine.gameTick;
        const submitOrder = vi.fn().mockResolvedValue(undefined);
        session.setNetAdapter(stubNetAdapter({
            isOrderSubmitPathAvailable: () => true,
            isOrderBatchTickSubmittable: (atTick: number) => atTick > hostTickAfterFlush,
            isLocalPlayerExpectedToAct: () => true,
            submitOrder,
        }));
        const failures: unknown[] = [];
        const unsub = session.subscribe((ev) => {
            if (ev.type === 'order_submit_failed') failures.push(ev);
        });

        await session.submitPlayerOrder(
            { unitId: player.id, abilityId: 'wait', targets: [], endTurn: true },
            { canSubmitOrders: true },
        );

        expect(failures).toHaveLength(0);
        expect(submitOrder).toHaveBeenCalledWith(
            expect.objectContaining({ abilityId: 'wait' }),
            hostTickAfterFlush + 1,
        );

        unsub();
        session.destroy();
    });

    /**
     * Scenario L — Blood Mend (0301) self-cast preview: the pre-tick lookahead
     * must pause for the
     * 'Ally' SelectTargetDef before the 'active' interval enters. Reproduces the
     * live-lobby report of "Select-target interval entered without resolved
     * label during interactive preview" (unitAbilityTick.ts console.error).
     */
    it('Scenario L: Blood Mend (0301) self-cast preview pauses before active interval; invariant never violated', () => {
        resetGameObjectIdCounter(1);

        const engine = buildTinyBattleEngine({
            gridW: 12,
            gridH: 10,
            localPlayerId: TINY_BATTLE_PLAYER_ID,
            grass: true,
        });

        const playerX = 5 * CELL_SIZE + CELL_SIZE / 2;
        const playerY = 5 * CELL_SIZE + CELL_SIZE / 2;
        const player = spawnTinyPlayerUnit(engine, {
            playerId: TINY_BATTLE_PLAYER_ID,
            x: playerX,
            y: playerY,
            abilities: [BLOOD_MEND_ABILITY_ID],
        });

        const errorSpy = vi.spyOn(console, 'error').mockImplementation(() => {});

        stepUntil(engine, () => engine.waitingForOrders != null);

        engine.isSequentialTargetingPreview = true;
        engine.sequentialTargetingPreviewCast = {
            unitId: player.id,
            abilityId: BLOOD_MEND_ABILITY_ID,
            startRound: engine.roundNumber, beganAtGameTime: engine.gameTime,
        };

        engine.state.orderMgr.applyOrder({
            unitId: player.id,
            abilityId: BLOOD_MEND_ABILITY_ID,
            targets: [],
            targetsByLabel: {},
            endTurn: true,
        });

        const paused = stepUntil(
            engine,
            () => engine.waitingForTargetInput?.label === BLOOD_MEND_TARGET_LABEL,
            120,
        );
        expect(paused).toBe(true);
        expectSelectPausedAtGate(getCastElapsed(engine, player, BLOOD_MEND_ABILITY_ID), BLOOD_MEND_WINDUP_DURATION);

        const active = player.activeAbilities.find((a) => a.abilityId === BLOOD_MEND_ABILITY_ID);
        expect(active).not.toBeUndefined();
        active!.targetsByLabel!['Ally'] = { type: 'unit', unitId: player.id };
        engine.waitingForTargetInput = null;
        engine.isPaused = false;

        const done = stepUntil(
            engine,
            () => player.activeAbilities.length === 0,
            300,
        );
        expect(done).toBe(true);

        const shield = player.buffs.find((b) => b._type === SHIELD_BUFF_TYPE);
        expect(shield).toBeDefined();

        expect(errorSpy).not.toHaveBeenCalled();
        errorSpy.mockRestore();

        engine.destroy();
    });
});

describe('interactive sequential targeting — Throw Rock Rapid Throw combo', () => {
    const THROW_ROCK_ABILITY_ID = 'throw_rock';
    const THROW_ROCK_TARGET_LABEL = ONE_PIXEL_TARGET[0]!.label;
    const RAPID_THROW_LEVEL_ONE = 1;

    function buildThrowRockComboFixture(opts?: { withCombo?: boolean }) {
        resetGameObjectIdCounter(1);
        const engine = buildTinyBattleEngine({
            gridW: 14,
            gridH: 10,
            localPlayerId: TINY_BATTLE_PLAYER_ID,
            grass: true,
        });
        const playerX = 3 * CELL_SIZE + CELL_SIZE / 2;
        const playerY = 5 * CELL_SIZE + CELL_SIZE / 2;
        const dummyX = playerX + 160;
        const player = spawnTinyPlayerUnit(engine, {
            playerId: TINY_BATTLE_PLAYER_ID,
            x: playerX,
            y: playerY,
            abilities: [THROW_ROCK_ABILITY_ID],
        });
        const dummy = createTargetDummyAtWorld(engine, dummyX, playerY, {
            id: 'throw_rock_dummy',
            hp: 100,
        });
        initializeAbilityRuntimeForUnit(dummy);
        engine.addUnit(dummy, 'initialGameSpawn');

        if (opts?.withCombo !== false) {
            player.abilityModifiers = computeAbilityModifiersFromResearch(
                { [EARTH_TREE_ID]: [EARTH_NODE_RAPID_THROW] },
                getAbilityTagsForId,
                player.abilities,
                { [EARTH_TREE_ID]: { [EARTH_NODE_RAPID_THROW]: RAPID_THROW_LEVEL_ONE } },
            );
        }

        return { engine, player, dummy, aimPixel: { x: dummy.x, y: dummy.y } };
    }

    /** The pick is requested by the pre-tick lookahead right before the throw, not at ITS begin. */
    function stepToThrowRockPick(engine: GameEngine): void {
        expect(stepUntil(
            engine,
            () => engine.waitingForTargetInput?.label === THROW_ROCK_TARGET_LABEL,
            200,
        )).toBe(true);
    }

    function queueThrowRockPreview(engine: GameEngine, player: Unit): void {
        engine.isSequentialTargetingPreview = true;
        engine.sequentialTargetingPreviewCast = {
            unitId: player.id,
            abilityId: THROW_ROCK_ABILITY_ID,
            startRound: engine.roundNumber, beganAtGameTime: engine.gameTime,
        };
        engine.state.orderMgr.applyOrder({
            unitId: player.id,
            abilityId: THROW_ROCK_ABILITY_ID,
            targets: [],
            targetsByLabel: {},
            endTurn: true,
        });
    }

    it('pauses at the first pixel select with Rapid Throw comboMax (does not skip to combo cancel)', () => {
        const { engine, player } = buildThrowRockComboFixture();
        expect(player.abilityModifiers[THROW_ROCK_ABILITY_ID]?.comboMax).toBeGreaterThan(0);

        const gotWaitingForOrders = stepUntil(engine, () => engine.waitingForOrders != null);
        expect(gotWaitingForOrders).toBe(true);

        queueThrowRockPreview(engine, player);

        const paused = stepUntil(
            engine,
            () => engine.waitingForTargetInput != null
                || player.activeAbilities.some((a) => a.conditionalCancelPaused),
            120,
        );
        expect(paused).toBe(true);
        expect(player.activeAbilities.some((a) => a.conditionalCancelPaused)).toBe(false);
        expect(engine.waitingForTargetInput).not.toBeNull();
        expect(engine.waitingForTargetInput!.label).toBe(THROW_ROCK_TARGET_LABEL);
        expect(engine.waitingForTargetInput!.abilityId).toBe(THROW_ROCK_ABILITY_ID);

        engine.destroy();
    });

    it('resolves a pixel click at the first Throw Rock select, then reaches the Combo Cancel window', () => {
        const { engine, player, aimPixel } = buildThrowRockComboFixture();

        const gotWaitingForOrders = stepUntil(engine, () => engine.waitingForOrders != null);
        expect(gotWaitingForOrders).toBe(true);

        queueThrowRockPreview(engine, player);

        const selectPaused = stepUntil(
            engine,
            () => engine.waitingForTargetInput?.label === THROW_ROCK_TARGET_LABEL,
            120,
        );
        expect(selectPaused).toBe(true);

        const ability = getAbility(THROW_ROCK_ABILITY_ID)!;
        const selectDef = getSelectTargetDefsFromTimings(ability, player, engine)[0]!;
        expect(selectDef.label).toBe(THROW_ROCK_TARGET_LABEL);

        const resolution = resolveItsSelectTargetForClick(
            ability,
            player,
            selectDef,
            aimPixel,
            aimPixel,
            {},
            engine,
        );
        expect(resolution).not.toBeNull();
        expect(resolution!.labelTarget.type).toBe('pixel');

        const active = player.activeAbilities.find((a) => a.abilityId === THROW_ROCK_ABILITY_ID);
        expect(active).toBeDefined();
        if (!active!.targetsByLabel) active!.targetsByLabel = {};
        active!.targets = [resolution!.labelTarget];
        active!.targetsByLabel[THROW_ROCK_TARGET_LABEL] = resolution!.labelTarget;
        engine.waitingForTargetInput = null;
        engine.isPaused = false;

        const comboPaused = stepUntil(
            engine,
            () => player.activeAbilities.some((a) => a.conditionalCancelPaused),
            200,
        );
        expect(comboPaused).toBe(true);
        expect(isITSPreviewComplete(engine)).toBe(true);

        engine.destroy();
    });

    it('ITS begin does not defer the first Throw Rock pick: it is requested just before the throw', () => {
        const { engine, player, aimPixel } = buildThrowRockComboFixture();
        expect(findPreviewDeferredSelectLabel(
            getAbility(THROW_ROCK_ABILITY_ID)!,
            player,
            engine,
        )).toBeNull();

        const gotWaitingForOrders = stepUntil(engine, () => engine.waitingForOrders != null);
        expect(gotWaitingForOrders).toBe(true);

        const session = {
            getEngine: () => engine,
            isOrderBatchTickSubmittable: () => true,
            isLocalPlayerExpectedToAct: () => true,
            postBattleSyncLobbyLog: vi.fn(),
            isHost: () => true,
            getEngineTick: () => engine.gameTick,
            getLocalPlayerId: () => TINY_BATTLE_PLAYER_ID,
            enterItsPreview: vi.fn(),
        } as unknown as BattleSession;

        const its = new InteractiveTargetingSession();
        const began = its.begin(
            {
                unitId: player.id,
                abilityId: THROW_ROCK_ABILITY_ID,
                targets: [],
                endTurn: true,
            },
            session,
        );
        expect(began).toBe(true);
        // The cast starts (windup plays) and only pauses once the throw is about to happen.
        expect(engine.waitingForTargetInput).toBeNull();
        stepToThrowRockPick(engine);
        expect(player.activeAbilities.some((a) => a.abilityId === THROW_ROCK_ABILITY_ID)).toBe(true);

        const ability = getAbility(THROW_ROCK_ABILITY_ID)!;
        const selectDef = getSelectTargetDefsFromTimings(ability, player, engine)[0]!;
        const resolution = resolveItsSelectTargetForClick(
            ability,
            player,
            selectDef,
            aimPixel,
            aimPixel,
            {},
            engine,
        );
        expect(resolution).not.toBeNull();

        its.resolveTarget(
            THROW_ROCK_TARGET_LABEL,
            resolution!.labelTarget,
            session,
            resolution!.orderTargets,
        );

        const comboPaused = stepUntil(
            engine,
            () => player.activeAbilities.some((a) => a.conditionalCancelPaused),
            200,
        );
        expect(comboPaused).toBe(true);
        expect(isITSPreviewComplete(engine)).toBe(true);

        engine.destroy();
    });

    it('host combo follow-up enters its own ITS preview and commits at the combo pause batch (lobby E27AE2)', async () => {
        const session = new BattleSession({
            api: makeApiStub(),
            missionId: 'dark_awakening',
            playerId: TINY_BATTLE_PLAYER_ID,
            isHost: true,
        });
        await session.load({
            players: { [TINY_BATTLE_PLAYER_ID]: { id: TINY_BATTLE_PLAYER_ID, name: 'P1', color: '#fff' } },
            characterSelections: { [TINY_BATTLE_PLAYER_ID]: 'warrior' },
            battleSeed: 1,
        });
        const engine = session.getEngine()!;
        engine.stop();

        const player = engine.getLocalPlayerUnit()!;
        player.abilities = [THROW_ROCK_ABILITY_ID];
        player.abilityModifiers = computeAbilityModifiersFromResearch(
            { [EARTH_TREE_ID]: [EARTH_NODE_RAPID_THROW] },
            getAbilityTagsForId,
            player.abilities,
            { [EARTH_TREE_ID]: { [EARTH_NODE_RAPID_THROW]: RAPID_THROW_LEVEL_ONE } },
        );
        initializeAbilityRuntimeForUnit(player);
        const aimPixel = { x: player.x + 160, y: player.y };

        const persistCommittedOrder = vi.fn((_order: BattleOrder, _atTick: number, _token?: unknown) => ({ queued: true, landed: Promise.resolve(true) }));
        session.setNetAdapter(stubNetAdapter({
            isOrderSubmitPathAvailable: () => true,
            persistCommittedOrder,
            queueFingerprint: vi.fn(),
            saveSnapshotOnPause: vi.fn(),
            mergeAppliedOrdersForBatch: vi.fn(),
        }));

        stepUntil(engine, () => engine.waitingForOrders?.waiters.some((w) => w.unitId === player.id) ?? false);
        const its = session.interactiveTargeting;
        const throwRockOrder: BattleOrder = { unitId: player.id, abilityId: THROW_ROCK_ABILITY_ID, targets: [], endTurn: true };
        let lastComboCount: number | undefined;
        const pickTargetAndPlayOut = () => {
            stepToThrowRockPick(engine);
            its.resolveTarget(THROW_ROCK_TARGET_LABEL, { type: 'pixel', position: aimPixel }, session);
            return stepUntil(engine, () => {
                const active = player.activeAbilities.find((a) => a.abilityId === THROW_ROCK_ABILITY_ID);
                if (active) lastComboCount = active.comboCount;
                return isITSPreviewComplete(engine);
            }, 400);
        };

        // Throw 1: ITS preview runs to the Combo window.
        const throwOneBatchAtTick = engine.waitingForOrders!.atTick;
        await session.submitPlayerOrder(throwRockOrder, { canSubmitOrders: true });
        expect(its.isActive).toBe(true);
        expect(pickTargetAndPlayOut()).toBe(true);
        expect(player.activeAbilities.some((a) => a.conditionalCancelPaused)).toBe(true);

        // Combo card: commits throw 1 in place, then the follow-up begins its own ITS preview.
        const comboBatchAtTick = engine.waitingForOrders!.atTick;
        await session.submitPlayerOrder(throwRockOrder, { canSubmitOrders: true });
        expect(persistCommittedOrder).toHaveBeenCalledTimes(1);
        expect(persistCommittedOrder.mock.calls[0]![1]).toBe(throwOneBatchAtTick);
        expect(comboBatchAtTick).toBeGreaterThan(throwOneBatchAtTick);
        expect(its.isActive).toBe(true);
        expect(its.abilityId).toBe(THROW_ROCK_ABILITY_ID);
        // Throw 1 is still parked on its pause until the follow-up's first pick — not a combo window.
        expect(isITSPreviewComplete(engine)).toBe(false);

        // Throw 2: chain ends at comboMax, so the preview completes without another pause.
        expect(pickTargetAndPlayOut()).toBe(true);
        expect(lastComboCount).toBe(RAPID_THROW_LEVEL_ONE + 1);
        await its.commit(session);

        expect(persistCommittedOrder).toHaveBeenCalledTimes(2);
        expect(persistCommittedOrder.mock.calls[1]![0]).toMatchObject({
            abilityId: THROW_ROCK_ABILITY_ID,
            endTurn: true,
        });
        expect(persistCommittedOrder.mock.calls[1]![1]).toBe(comboBatchAtTick);
        expect(its.isActive).toBe(false);

        session.destroy();
    });

    it('does not force ITS commit at combo when playahead assumed no remote pass', () => {
        const { engine, player, aimPixel } = buildThrowRockComboFixture();
        const gotWaitingForOrders = stepUntil(engine, () => engine.waitingForOrders != null);
        expect(gotWaitingForOrders).toBe(true);

        const session = {
            getEngine: () => engine,
            isOrderBatchTickSubmittable: () => true,
            isLocalPlayerExpectedToAct: () => true,
            postBattleSyncLobbyLog: vi.fn(),
            isHost: () => true,
            getEngineTick: () => engine.gameTick,
            getLocalPlayerId: () => TINY_BATTLE_PLAYER_ID,
            enterItsPreview: vi.fn(),
        } as unknown as BattleSession;

        const its = new InteractiveTargetingSession();
        expect(its.begin(
            {
                unitId: player.id,
                abilityId: THROW_ROCK_ABILITY_ID,
                targets: [],
                endTurn: true,
            },
            session,
        )).toBe(true);
        expect(its.shouldForceItsCommitAtComboWindow()).toBe(false);
        stepToThrowRockPick(engine);

        const ability = getAbility(THROW_ROCK_ABILITY_ID)!;
        const selectDef = getSelectTargetDefsFromTimings(ability, player, engine)[0]!;
        const resolution = resolveItsSelectTargetForClick(
            ability,
            player,
            selectDef,
            aimPixel,
            aimPixel,
            {},
            engine,
        );
        expect(resolution).not.toBeNull();
        its.resolveTarget(
            THROW_ROCK_TARGET_LABEL,
            resolution!.labelTarget,
            session,
            resolution!.orderTargets,
        );

        const comboPaused = stepUntil(
            engine,
            () => player.activeAbilities.some((a) => a.conditionalCancelPaused),
            200,
        );
        expect(comboPaused).toBe(true);
        expect(isITSPreviewComplete(engine)).toBe(true);
        expect(its.shouldForceItsCommitAtComboWindow()).toBe(false);

        engine.destroy();
    });

    it('notes an assumed remote pass and forces ITS commit when playahead reaches the combo window', () => {
        const TINY_BATTLE_REMOTE_PLAYER_ID = 'tiny_p2';
        const { engine, player, dummy, aimPixel } = buildThrowRockComboFixture();
        spawnTinyPlayerUnit(engine, {
            playerId: TINY_BATTLE_REMOTE_PLAYER_ID,
            name: 'Bob',
            x: dummy.x - 16,
            y: dummy.y,
            abilities: [PUNCH_ABILITY_ID],
        });

        const gotWaitingForOrders = stepUntil(engine, () => engine.waitingForOrders != null);
        expect(gotWaitingForOrders).toBe(true);
        expect(engine.waitingForOrders?.waiters.some((w) => w.ownerId === TINY_BATTLE_REMOTE_PLAYER_ID)).toBe(true);

        const session = {
            getEngine: () => engine,
            isOrderBatchTickSubmittable: () => true,
            isLocalPlayerExpectedToAct: () => true,
            postBattleSyncLobbyLog: vi.fn(),
            isHost: () => true,
            getEngineTick: () => engine.gameTick,
            getLocalPlayerId: () => TINY_BATTLE_PLAYER_ID,
            enterItsPreview: vi.fn(),
        } as unknown as BattleSession;

        const its = new InteractiveTargetingSession();
        expect(its.begin(
            {
                unitId: player.id,
                abilityId: THROW_ROCK_ABILITY_ID,
                targets: [],
                endTurn: true,
            },
            session,
        )).toBe(true);
        expect(its.hasAssumedRemoteWaitDuringPreview).toBe(true);
        expect(its.shouldForceItsCommitAtComboWindow()).toBe(true);
        stepToThrowRockPick(engine);

        const ability = getAbility(THROW_ROCK_ABILITY_ID)!;
        const selectDef = getSelectTargetDefsFromTimings(ability, player, engine)[0]!;
        const resolution = resolveItsSelectTargetForClick(
            ability,
            player,
            selectDef,
            aimPixel,
            aimPixel,
            {},
            engine,
        );
        expect(resolution).not.toBeNull();
        its.resolveTarget(
            THROW_ROCK_TARGET_LABEL,
            resolution!.labelTarget,
            session,
            resolution!.orderTargets,
        );

        const comboPaused = stepUntil(
            engine,
            () => player.activeAbilities.some((a) => a.conditionalCancelPaused),
            200,
        );
        expect(comboPaused).toBe(true);
        expect(isITSPreviewComplete(engine)).toBe(true);
        expect(its.shouldForceItsCommitAtComboWindow()).toBe(true);

        engine.destroy();
    });

    /** Stateful session timeline stub using the real simTimeline transitions. */
    function makeTimelineSessionStub() {
        let timeline: SimTimeline = { kind: 'canonical', engineEpoch: 0 };
        return {
            getTimeline: () => timeline,
            enterItsPreview: vi.fn((runId: number, markTick: number, batchAtTick: number) => {
                timeline = enterPreview(timeline, { runId, markTick, batchAtTick });
            }),
            promotePreview: vi.fn((runId: number) => {
                if (timeline.kind === 'preview' && timeline.runId === runId) timeline = toCanonical(timeline);
            }),
            discardPreview: vi.fn((runId: number) => {
                if (timeline.kind === 'preview' && timeline.runId === runId) timeline = bumpEpoch(toCanonical(timeline));
            }),
        };
    }

    describe('timeline lifecycle', () => {
        it('after abort, isInteractiveTargetingPreviewActive is false and new begin() succeeds', () => {
            const fixture = buildThrowRockComboFixture();
            let { engine, player } = fixture;
            const gotWaitingForOrders = stepUntil(engine, () => engine.waitingForOrders != null);
            expect(gotWaitingForOrders).toBe(true);

            const session = {
                getEngine: () => engine, // abort() leaves the engine as is; resync replaces it
                isOrderBatchTickSubmittable: () => true,
                isLocalPlayerExpectedToAct: () => true,
                postBattleSyncLobbyLog: vi.fn(),
                isHost: () => true,
                getEngineTick: () => engine.gameTick,
                getLocalPlayerId: () => TINY_BATTLE_PLAYER_ID,
                ...makeTimelineSessionStub(),
            } as unknown as BattleSession;

            const its = new InteractiveTargetingSession();
            expect(its.begin(
                {
                    unitId: player.id,
                    abilityId: THROW_ROCK_ABILITY_ID,
                    targets: [],
                    endTurn: true,
                },
                session,
            )).toBe(true);

            expect(session.getTimeline().kind).toBe('preview');
            its.abort(session);
            expect(its.isActive).toBe(false);
            expect(session.discardPreview).toHaveBeenCalledTimes(1);
            expect(session.getTimeline().kind).toBe('canonical');

            // abort() does not restore the engine (it is replaced on resync), so the aborted preview's
            // order stays queued on the old one. Continue on a freshly built engine.
            engine.destroy();
            ({ engine, player } = buildThrowRockComboFixture());
            expect(stepUntil(engine, () => engine.waitingForOrders != null)).toBe(true);

            // After abort, can begin a new preview (no "already in preview" throw)
            expect(its.begin(
                {
                    unitId: player.id,
                    abilityId: THROW_ROCK_ABILITY_ID,
                    targets: [],
                    endTurn: true,
                },
                session,
            )).toBe(true);

            engine.destroy();
        });

        it('after endPreviewForTerminalOutcome, isInteractiveTargetingPreviewActive is false', () => {
            const { engine, player } = buildThrowRockComboFixture();
            const gotWaitingForOrders = stepUntil(engine, () => engine.waitingForOrders != null);
            expect(gotWaitingForOrders).toBe(true);

            const session = {
                getEngine: () => engine,
                isOrderBatchTickSubmittable: () => true,
                isLocalPlayerExpectedToAct: () => true,
                postBattleSyncLobbyLog: vi.fn(),
                isHost: () => true,
                getEngineTick: () => engine.gameTick,
                getLocalPlayerId: () => TINY_BATTLE_PLAYER_ID,
                ...makeTimelineSessionStub(),
            } as unknown as BattleSession;

            const its = new InteractiveTargetingSession();
            expect(its.begin(
                {
                    unitId: player.id,
                    abilityId: THROW_ROCK_ABILITY_ID,
                    targets: [],
                    endTurn: true,
                },
                session,
            )).toBe(true);

            its.endPreviewForTerminalOutcome(session);
            expect(its.isActive).toBe(false);
            // Terminal teardown keeps the live engine → promotion, not discard.
            expect(session.promotePreview).toHaveBeenCalledTimes(1);
            expect(session.discardPreview).not.toHaveBeenCalled();
            expect(session.getTimeline().kind).toBe('canonical');

            engine.destroy();
        });
    });
});

describe('ITS preview cast ended early before targets collected (lobbies 0AD6EA / 3B8D37)', () => {
    const lightBlastOrder = (unitId: string): BattleOrder => ({
        unitId,
        abilityId: LIGHT_BLAST_ID,
        targets: [],
        endTurn: true,
    });

    /** A real tier knockback (same path a Bramble Spike takes): launches the unit and interrupts its casts. */
    function knockCasterWithTier(eng: GameEngine, caster: Unit, tier = 4): void {
        const result = tryApplyKnockbackByTier(
            caster,
            tier,
            { unitId: 'thornbinder', abilityId: '0008' },
            caster.x - 30,
            caster.y,
            knockbackCtxFromEngine(eng),
        );
        expect(result.outcome).toBe('applied');
    }

    /** Begin the Light Blast preview, tick once so the cast is active, then knock the caster back. */
    function beginAndKnockCaster(session: BattleSession, casterUnitId: string): Unit {
        const eng = session.getEngine()!;
        expect(session.interactiveTargeting.begin(lightBlastOrder(casterUnitId), session)).toBe(true);
        eng.stepSimulationFixedTicks(1);
        const caster = eng.getUnit(casterUnitId)!;
        expect(caster.activeAbilities.some((a) => a.abilityId === LIGHT_BLAST_ID)).toBe(true);
        knockCasterWithTier(eng, caster);
        return caster;
    }

    it('an interrupt during windup does not rewind: the preview plays on while knocked back, then is done once the caster can act', async () => {
        const { session, engine, casterUnitId } = await mountLightBlastSessionFixture();
        const its = session.interactiveTargeting;
        const restoreSpy = vi.spyOn(session, 'restoreFromInMemorySnapshot');

        expect(its.begin(lightBlastOrder(casterUnitId), session)).toBe(true);
        // Order queued for the batch tick but not applied yet: not ended early.
        expect(its.getPreviewCastEndedEarly(engine)).toBeNull();

        engine.stepSimulationFixedTicks(1);
        const caster = engine.getUnit(casterUnitId)!;
        expect(caster.activeAbilities.some((a) => a.abilityId === LIGHT_BLAST_ID)).toBe(true);
        expect(its.getPreviewCastEndedEarly(engine)).toBeNull();

        knockCasterWithTier(engine, caster);
        engine.stepSimulationFixedTicks(1);

        const ended = its.getPreviewCastEndedEarly(engine);
        expect(ended?.reason).toBe('interrupted');
        expect(ended?.source).toEqual({ unitId: 'thornbinder', abilityId: '0008' });
        expect(its.allTargetsCollected()).toBe(false);
        expect(engine.waitingForTargetInput).toBeNull();
        // Knocked back: the cast left activeAbilities but the preview is not complete.
        expect(caster.knockback).not.toBeNull();
        expect(isITSPreviewComplete(engine)).toBe(false);
        expect(its.isActive).toBe(true);

        // Plays forward until the caster can act again (well inside the 100-tick cap for tier 4).
        expect(stepUntil(engine, () => isITSPreviewComplete(engine), 200)).toBe(true);
        expect(['caster_ready', 'parallel_pause']).toContain(getEndedEarlyPreviewStop(engine));
        expect(caster.knockback).toBeNull();
        expect(its.isActive).toBe(true);
        expect(restoreSpy).not.toHaveBeenCalled();

        restoreSpy.mockRestore();
        session.destroy();
    });

    it('commit in place persists an order listing the missing label and the caster pauses for orders on the stop tick', async () => {
        const { session, engine, casterUnitId, remoteUnitId, atTick } = await mountLightBlastSessionFixture();
        // Other waiter confirmed before begin with a wait that outlasts the preview: no assumed waits and no
        // teammate pause during the playahead, so the commit stays in place.
        engine.state.orderMgr.applyOrder(makeLongPassOrder(remoteUnitId));
        const persistCommittedOrder = vi.fn((_order: BattleOrder, _atTick: number, _token?: unknown) => ({ queued: true, landed: Promise.resolve(true) }));
        session.setNetAdapter(stubNetAdapter({
            isOrderSubmitPathAvailable: () => true,
            persistCommittedOrder,
            // The host checkpoints and fingerprints at the caster's next order pause after the commit.
            saveSnapshotOnPause: vi.fn().mockResolvedValue(undefined),
            queueFingerprint: vi.fn(),
        }));
        const restoreSpy = vi.spyOn(session, 'restoreFromInMemorySnapshot');
        const its = session.interactiveTargeting;

        beginAndKnockCaster(session, casterUnitId);
        expect(stepUntil(engine, () => isITSPreviewComplete(engine), 200)).toBe(true);
        expect(its.wouldCommitInPlace(session)).toBe(true);

        await its.commit(session, 'ui_done');

        expect(restoreSpy).not.toHaveBeenCalled();
        expect(persistCommittedOrder).toHaveBeenCalledTimes(1);
        const [committed, committedAtTick] = persistCommittedOrder.mock.calls[0] as [BattleOrder, number];
        expect(committed.unitId).toBe(casterUnitId);
        expect(committed.abilityId).toBe(LIGHT_BLAST_ID);
        expect(committedAtTick).toBe(atTick);
        expect(committed.missingSelectLabels).toEqual([LIGHT_BLAST_TARGET_LABEL]);
        expect(committed.targets).toEqual([]);

        expect(its.isActive).toBe(false);
        expect(session.getEngine()).toBe(engine);
        expect(engine.isSequentialTargetingPreview).toBe(false);

        // The caster's order pause forms on the stop tick itself, as a canonical replay of the order would.
        expect(engine.isPaused).toBe(true);
        expect(engine.waitingForOrders?.atTick).toBe(engine.gameTick + 1);
        expect(engine.waitingForOrders?.waiters.some((w) => w.unitId === casterUnitId)).toBe(true);
        session.destroy();
    });

    it('host in-place commit does not wait for the save: unpaused and promoted while persist is pending', async () => {
        const { session, engine, casterUnitId, remoteUnitId } = await mountLightBlastSessionFixture();
        engine.state.orderMgr.applyOrder(makeLongPassOrder(remoteUnitId));
        // The save never lands: `landed` stays pending forever.
        const persistCommittedOrder = vi.fn((_order: BattleOrder, _atTick: number, _token?: unknown) => ({
            queued: true,
            landed: new Promise<boolean>(() => {}),
        }));
        session.setNetAdapter(stubNetAdapter({
            isOrderSubmitPathAvailable: () => true,
            persistCommittedOrder,
            saveSnapshotOnPause: vi.fn().mockResolvedValue(undefined),
            queueFingerprint: vi.fn(),
        }));
        const promoteSpy = vi.spyOn(session, 'promotePreview');
        beginAndKnockCaster(session, casterUnitId);
        expect(stepUntil(engine, () => isITSPreviewComplete(engine), 200)).toBe(true);
        const its = session.interactiveTargeting;
        expect(its.wouldCommitInPlace(session)).toBe(true);

        await its.commit(session, 'ui_done');

        expect(persistCommittedOrder).toHaveBeenCalledTimes(1);
        expect(promoteSpy).toHaveBeenCalledTimes(1);
        expect(its.isCommitInFlight).toBe(false);
        expect(its.isActive).toBe(false);
        expect(engine.isSequentialTargetingPreview).toBe(false);
        session.destroy();
    });

    it('guest in-place commit still awaits submitOrder', async () => {
        let releaseSubmit: () => void = () => {};
        const submitOrder = vi.fn(() => new Promise<void>((resolve) => {
            releaseSubmit = resolve;
        }));
        const netAdapter = {
            isOrderSubmitPathAvailable: () => true,
            submitOrder,
            hasDeferredOrderFor: () => false,
        };
        const fakeSession = {
            netAdapter,
            config: { isHost: false, playerId: 'p2' },
            appliedRemoteOrderKeys: new Set<string>(),
        } as unknown as BattleSession;
        const order = { unitId: 'u1', abilityId: 'wait' } as unknown as BattleOrder;

        let settled = false;
        const pending = persistInPlaceCommittedTargetingOrderFor(fakeSession, order, 10).then((r) => {
            settled = true;
            return r;
        });
        await Promise.resolve();
        await Promise.resolve();
        expect(submitOrder).toHaveBeenCalledTimes(1);
        expect(settled).toBe(false);

        releaseSubmit();
        const result = await pending;
        expect(result.queued).toBe(true);
        expect(await result.landed).toBe(true);
    });

    it('a long stun stops at the 100-tick playahead cap', async () => {
        const { session, engine, casterUnitId } = await mountLightBlastSessionFixture();
        const its = session.interactiveTargeting;
        const caster = beginAndKnockCaster(session, casterUnitId);
        // Keep the real interrupt (and its source) but stay stunned far past the cap, without drifting.
        caster.knockback!.knockbackVector = { x: 0, y: 0 };
        caster.knockback!.knockbackSlideTime = 30;
        const endedAtTick = engine.gameTick;

        expect(stepUntil(engine, () => isITSPreviewComplete(engine), ITS_ENDED_EARLY_PLAYAHEAD_MAX_TICKS + 40)).toBe(true);
        expect(getEndedEarlyPreviewStop(engine)).toBe('cap');
        expect(caster.knockback).not.toBeNull();
        const atTick = its.getPreviewCastEndedEarly(engine)?.atTick;
        expect(atTick).not.toBeNull();
        expect(engine.gameTick - atTick!).toBe(ITS_ENDED_EARLY_PLAYAHEAD_MAX_TICKS);
        expect(atTick!).toBeGreaterThanOrEqual(endedAtTick);
        session.destroy();
    });

    it('reset during the ended-early playahead restores the mark', async () => {
        const { session, engine, casterUnitId } = await mountLightBlastSessionFixture();
        const its = session.interactiveTargeting;
        const markTick = engine.gameTick;
        const batchAtTick = engine.waitingForOrders!.atTick;

        beginAndKnockCaster(session, casterUnitId);
        engine.stepSimulationFixedTicks(5);
        expect(its.getPreviewCastEndedEarly(engine)).not.toBeNull();

        await its.reset(session);

        expect(its.isActive).toBe(false);
        const restored = session.getEngine()!;
        expect(restored.isSequentialTargetingPreview).toBe(false);
        expect(restored.gameTick).toBe(markTick);
        expect(restored.waitingForOrders?.atTick).toBe(batchAtTick);
        expect(restored.waitingForOrders?.waiters.some((w) => w.unitId === casterUnitId)).toBe(true);
        session.destroy();
    });

    it('caster death completes the preview and is reported as caster_died', async () => {
        const { session, engine, casterUnitId } = await mountLightBlastSessionFixture();
        const its = session.interactiveTargeting;
        expect(its.begin(lightBlastOrder(casterUnitId), session)).toBe(true);
        engine.stepSimulationFixedTicks(1);
        const caster = engine.getUnit(casterUnitId)!;
        expect(its.getPreviewCastEndedEarly(engine)).toBeNull();

        caster.hp = 0;

        expect(isITSPreviewComplete(engine)).toBe(true);
        expect(its.getPreviewCastEndedEarly(engine)).toEqual({ reason: 'caster_died', atTick: null });
        session.destroy();
    });

    it('is not reported once every target is collected and the cast completes naturally', async () => {
        const { session, engine, casterUnitId, blastPixel } = await mountLightBlastSessionFixture();
        runLightBlastPreviewToDone(session, casterUnitId, blastPixel);

        expect(isITSPreviewComplete(engine)).toBe(true);
        expect(session.interactiveTargeting.getPreviewCastEndedEarly(engine)).toBeNull();
        session.destroy();
    });

    it('is not reported while the preview is paused on its select', async () => {
        const { session, engine, casterUnitId } = await mountLightBlastSessionFixture();
        const its = session.interactiveTargeting;
        its.begin(lightBlastOrder(casterUnitId), session);

        const paused = stepUntil(engine, () => engine.waitingForTargetInput?.label === LIGHT_BLAST_TARGET_LABEL, 120);
        expect(paused).toBe(true);
        expect(its.getPreviewCastEndedEarly(engine)).toBeNull();
        session.destroy();
    });
});

describe('ITS missing-pick resume (beginResume at a missing-pick pause)', () => {
    const TWO_PICK_ID = 'test_resume_two_pick';
    const PICK_1 = 'Pick 1';
    const PICK_2 = 'Pick 2';
    const PICK_1_START = 0.3;
    const PICK_2_START = 0.5;

    beforeAll(() => {
        registerAbilityForTest(defineAbility({
            id: TWO_PICK_ID,
            name: 'Resume Two Pick Test',
            image: '',
            resourceCost: null,
            rechargeTurns: 0,
            prefireTime: PICK_1_START,
            targets: [],
            getRange: () => ({ minRange: 0, maxRange: 200 }),
            getTooltipText: () => [],
            abilityTimings: [
                { id: 'windup', start: 0, end: PICK_1_START, abilityPhase: AbilityPhase.Windup },
                {
                    id: 'pick1',
                    start: PICK_1_START,
                    end: PICK_1_START + FIXED_DT,
                    abilityPhase: AbilityPhase.Active,
                    targetDef: { kind: 'select', label: PICK_1, hitbox: nullHitbox, filter: 'any', allowMiss: true },
                    castBehaviours: [{ timingStart: 'start', behaviour: CastBehaviours.Instant(() => {}) }],
                },
                { id: 'between', start: PICK_1_START + FIXED_DT, end: PICK_2_START, abilityPhase: AbilityPhase.Windup },
                {
                    id: 'pick2',
                    start: PICK_2_START,
                    end: PICK_2_START + FIXED_DT,
                    abilityPhase: AbilityPhase.Active,
                    targetDef: { kind: 'select', label: PICK_2, hitbox: nullHitbox, filter: 'any', allowMiss: true },
                    castBehaviours: [{ timingStart: 'start', behaviour: CastBehaviours.Instant(() => {}) }],
                },
                { id: 'cooldown', start: PICK_2_START + FIXED_DT, end: PICK_2_START + 0.3, abilityPhase: AbilityPhase.Cooldown },
            ],
        }));
    });

    /** Steps until the caster's cast is paused at a missing-pick pause. Other waiters are passed. */
    function driveToMissingPickPause(eng: GameEngine, casterUnitId: string): boolean {
        for (let i = 0; i < 400; i++) {
            const caster = eng.getUnit(casterUnitId)!;
            const batch = eng.waitingForOrders;
            const awaiting = caster.activeAbilities.some((a) => a.awaitingPickLabel !== undefined);
            if (batch && awaiting) return true;
            if (batch) {
                for (const waiter of batch.waiters) {
                    if (waiter.unitId !== casterUnitId) eng.state.orderMgr.applyOrder(makeLongPassOrder(waiter.unitId));
                }
            }
            eng.stepSimulationFixedTicks(1);
        }
        return false;
    }

    /** Light Blast (or the two-pick test ability) committed without its picks, driven to the missing-pick pause. */
    async function mountMissingPickFixture(
        abilityId: string,
        missingSelectLabels: string[],
    ): Promise<LightBlastSessionFixture> {
        const fixture = await mountLightBlastSessionFixture();
        const { engine, casterUnitId, remoteUnitId } = fixture;
        const caster = engine.getUnit(casterUnitId)!;
        if (abilityId !== LIGHT_BLAST_ID) {
            caster.abilities = [abilityId];
            initializeAbilityRuntimeForUnit(caster);
        }
        engine.state.orderMgr.applyOrder(makeLongPassOrder(remoteUnitId));
        engine.state.orderMgr.applyOrder({
            unitId: casterUnitId,
            abilityId,
            targets: [],
            targetsByLabel: {},
            missingSelectLabels,
            endTurn: true,
        });
        expect(driveToMissingPickPause(engine, casterUnitId)).toBe(true);
        // Confirm any other waiter so the resumed preview needs no assumed wait (commit stays in place).
        for (const waiter of engine.waitingForOrders!.waiters) {
            if (waiter.unitId !== casterUnitId
                && !engine.state.orderMgr.hasPendingEndTurnOrderForUnit(waiter.unitId, engine.waitingForOrders!.atTick)) {
                engine.state.orderMgr.applyOrder(makeLongPassOrder(waiter.unitId));
            }
        }
        // The teammate's wait started earlier and could end mid-preview, which would (correctly) force a rollback
        // commit. Keep it busy for the whole resumed preview so these tests exercise the in-place path.
        const remote = engine.getUnit(remoteUnitId)!;
        if (remote.isInWaitLockout()) {
            remote.waitMinEndTime = engine.gameTime + 10;
            remote.waitMaxEndTime = engine.gameTime + 10;
        }
        return fixture;
    }

    function installPersistAdapter(session: BattleSession) {
        const persistCommittedOrder = vi.fn((_order: BattleOrder, _atTick: number, _token?: unknown) => ({ queued: true, landed: Promise.resolve(true) }));
        session.setNetAdapter(stubNetAdapter({
            isOrderSubmitPathAvailable: () => true,
            persistCommittedOrder,
            // The host checkpoints and fingerprints at the caster's order pause formed on commit.
            saveSnapshotOnPause: vi.fn().mockResolvedValue(undefined),
            queueFingerprint: vi.fn(),
        }));
        return persistCommittedOrder;
    }

    function knockCaster(eng: GameEngine, caster: Unit): void {
        const result = tryApplyKnockbackByTier(
            caster,
            4,
            { unitId: 'thornbinder', abilityId: '0008' },
            caster.x - 30,
            caster.y,
            knockbackCtxFromEngine(eng),
        );
        expect(result.outcome).toBe('applied');
    }

    it('resume at a pause shows the cursor immediately, without ticking', async () => {
        const { session, engine, casterUnitId } = await mountMissingPickFixture(LIGHT_BLAST_ID, [LIGHT_BLAST_TARGET_LABEL]);
        const its = session.interactiveTargeting;
        const tickBefore = engine.gameTick;

        expect(its.beginResume(casterUnitId, session)).toBe(true);

        expect(its.isActive).toBe(true);
        expect(its.isResumeMode).toBe(true);
        expect(its.selectLabels).toEqual([LIGHT_BLAST_TARGET_LABEL]);
        expect(its.currentLabel).toBe(LIGHT_BLAST_TARGET_LABEL);
        expect(its.previewOrderQueued).toBe(false);
        expect(engine.waitingForTargetInput?.label).toBe(LIGHT_BLAST_TARGET_LABEL);
        expect(engine.isPaused).toBe(true);
        expect(engine.gameTick).toBe(tickBefore);
        expect(engine.sequentialTargetingPreviewCast?.resumeCastStartTime).toBeDefined();
        session.destroy();
    });

    it('beginResume is refused when no cast is awaiting a pick', async () => {
        const { session, casterUnitId } = await mountLightBlastSessionFixture();
        expect(session.interactiveTargeting.beginResume(casterUnitId, session)).toBe(false);
        expect(session.interactiveTargeting.isActive).toBe(false);
        session.destroy();
    });

    it('picking and committing in place persists an updateTargets order and the cast completes with the pick', async () => {
        const { session, engine, casterUnitId, blastPixel } = await mountMissingPickFixture(
            LIGHT_BLAST_ID,
            [LIGHT_BLAST_TARGET_LABEL],
        );
        const persistCommittedOrder = installPersistAdapter(session);
        const its = session.interactiveTargeting;
        const restoreSpy = vi.spyOn(session, 'restoreFromInMemorySnapshot');

        expect(its.beginResume(casterUnitId, session)).toBe(true);
        its.resolveTarget(LIGHT_BLAST_TARGET_LABEL, { type: 'pixel', position: blastPixel }, session);
        expect(its.previewOrderQueued).toBe(true);
        expect(stepUntil(engine, () => isITSPreviewComplete(engine), 300)).toBe(true);
        expect(its.getPreviewCastEndedEarly(engine)).toBeNull();
        expect(its.wouldCommitInPlace(session)).toBe(true);

        await its.commit(session, 'ui_done');

        expect(restoreSpy).not.toHaveBeenCalled();
        expect(persistCommittedOrder).toHaveBeenCalledTimes(1);
        const [committed] = persistCommittedOrder.mock.calls[0] as [BattleOrder, number];
        expect(committed.updateTargets).toBe(true);
        expect(committed.unitId).toBe(casterUnitId);
        expect(committed.abilityId).toBe(LIGHT_BLAST_ID);
        expect(committed.targetsByLabel?.[LIGHT_BLAST_TARGET_LABEL]).toEqual({ type: 'pixel', position: blastPixel });
        expect(committed.missingSelectLabels).toBeUndefined();
        expect(its.isActive).toBe(false);
        expect(engine.isSequentialTargetingPreview).toBe(false);

        // The cast used the pick: it hit the dummy standing at the picked pixel.
        const enemy = engine.getUnit('enemy_commit_test')!;
        expect(enemy.hp).toBeLessThan(100);
        session.destroy();
    });

    it('a two-missing-pick cast collects the second pick through the local lookahead and commits both in one order', async () => {
        const { session, engine, casterUnitId } = await mountMissingPickFixture(TWO_PICK_ID, [PICK_1, PICK_2]);
        const persistCommittedOrder = installPersistAdapter(session);
        const its = session.interactiveTargeting;
        const caster = engine.getUnit(casterUnitId)!;
        const pixel1 = { x: caster.x + 20, y: caster.y };
        const pixel2 = { x: caster.x + 40, y: caster.y };

        expect(its.beginResume(casterUnitId, session)).toBe(true);
        expect(its.selectLabels).toEqual([PICK_1, PICK_2]);
        expect(engine.waitingForTargetInput?.label).toBe(PICK_1);

        its.resolveTarget(PICK_1, { type: 'pixel', position: pixel1 }, session);
        // The preview update order cleared the cast's missing labels, so Pick 2 pauses locally.
        expect(stepUntil(engine, () => engine.waitingForTargetInput?.label === PICK_2, 120)).toBe(true);
        const cast = caster.activeAbilities.find((a) => a.abilityId === TWO_PICK_ID);
        expect(cast?.missingSelectLabels).toBeUndefined();
        expect(cast?.awaitingPickLabel).toBeUndefined();

        its.resolveTarget(PICK_2, { type: 'pixel', position: pixel2 }, session);
        expect(stepUntil(engine, () => isITSPreviewComplete(engine), 300)).toBe(true);
        expect(its.getPreviewCastEndedEarly(engine)).toBeNull();

        await its.commit(session, 'ui_done');

        expect(persistCommittedOrder).toHaveBeenCalledTimes(1);
        const [committed] = persistCommittedOrder.mock.calls[0] as [BattleOrder, number];
        expect(committed.updateTargets).toBe(true);
        expect(Object.keys(committed.targetsByLabel ?? {}).sort()).toEqual([PICK_1, PICK_2]);
        expect(committed.missingSelectLabels).toBeUndefined();
        session.destroy();
    });

    it('a resumed preview that ends early commits the still-missing label', async () => {
        const { session, engine, casterUnitId } = await mountMissingPickFixture(TWO_PICK_ID, [PICK_1, PICK_2]);
        const persistCommittedOrder = installPersistAdapter(session);
        const its = session.interactiveTargeting;
        const caster = engine.getUnit(casterUnitId)!;

        expect(its.beginResume(casterUnitId, session)).toBe(true);
        its.resolveTarget(PICK_1, { type: 'pixel', position: { x: caster.x + 20, y: caster.y } }, session);
        // Pick 1 enters, then the caster is knocked back before the Pick 2 gate.
        engine.stepSimulationFixedTicks(2);
        expect(caster.activeAbilities.some((a) => a.abilityId === TWO_PICK_ID)).toBe(true);
        knockCaster(engine, caster);
        engine.stepSimulationFixedTicks(1);

        const ended = its.getPreviewCastEndedEarly(engine);
        expect(ended?.reason).toBe('interrupted');
        expect(stepUntil(engine, () => isITSPreviewComplete(engine), 200)).toBe(true);
        expect(its.wouldCommitInPlace(session)).toBe(true);

        await its.commit(session, 'ui_done');

        expect(persistCommittedOrder).toHaveBeenCalledTimes(1);
        const [committed] = persistCommittedOrder.mock.calls[0] as [BattleOrder, number];
        expect(committed.updateTargets).toBe(true);
        expect(Object.keys(committed.targetsByLabel ?? {})).toEqual([PICK_1]);
        expect(committed.missingSelectLabels).toEqual([PICK_2]);
        session.destroy();
    });

    it('reset lands back at the pause with awaitingPickLabel intact', async () => {
        const { session, engine, casterUnitId, blastPixel } = await mountMissingPickFixture(
            LIGHT_BLAST_ID,
            [LIGHT_BLAST_TARGET_LABEL],
        );
        const its = session.interactiveTargeting;
        const markTick = engine.gameTick;
        const batchAtTick = engine.waitingForOrders!.atTick;

        expect(its.beginResume(casterUnitId, session)).toBe(true);
        its.resolveTarget(LIGHT_BLAST_TARGET_LABEL, { type: 'pixel', position: blastPixel }, session);
        engine.stepSimulationFixedTicks(5);

        await its.reset(session);

        expect(its.isActive).toBe(false);
        expect(its.isResumeMode).toBe(false);
        const restored = session.getEngine()!;
        expect(restored.isSequentialTargetingPreview).toBe(false);
        expect(restored.gameTick).toBe(markTick);
        expect(restored.waitingForOrders?.atTick).toBe(batchAtTick);
        expect(restored.waitingForOrders?.waiters.some((w) => w.unitId === casterUnitId)).toBe(true);
        const cast = restored.getUnit(casterUnitId)!.activeAbilities.find((a) => a.abilityId === LIGHT_BLAST_ID);
        expect(cast?.awaitingPickLabel).toBe(LIGHT_BLAST_TARGET_LABEL);
        expect(cast?.missingSelectLabels).toEqual([LIGHT_BLAST_TARGET_LABEL]);
        session.destroy();
    });
});

describe('ITS rollback commit latency', () => {
    it('rewinds while the refresh is in flight and does not wait for the order POST', async () => {
        const fixture = await mountLightBlastSessionFixture();
        const { session, casterUnitId, blastPixel } = fixture;

        let releaseRefresh: () => void = () => {};
        const refreshRemoteOrdersForTargetingPreview = vi.fn(
            () => new Promise<void>((resolve) => {
                releaseRefresh = resolve;
            }),
        );
        // The server never answers: the commit must still finish once the order is handed off.
        const submitOrder = vi.fn(() => new Promise<void>(() => {}));
        session.setNetAdapter(stubNetAdapter({
            isOrderSubmitPathAvailable: () => true,
            refreshRemoteOrdersForTargetingPreview,
            submitOrder,
        }));
        const restoreSpy = vi.spyOn(session, 'restoreFromInMemorySnapshot');

        // Host with a second player: the preview assumed their pass, so rollback is certain.
        runLightBlastPreviewToDone(session, casterUnitId, blastPixel);
        const its = session.interactiveTargeting;
        const commit = its.commit(session);

        await vi.waitFor(() => expect(restoreSpy).toHaveBeenCalledTimes(1));
        expect(refreshRemoteOrdersForTargetingPreview).toHaveBeenCalledTimes(1);
        expect(submitOrder).not.toHaveBeenCalled();
        expect(its.isCommitInFlight).toBe(true);

        releaseRefresh();
        await commit;

        expect(submitOrder).toHaveBeenCalledTimes(1);
        expect(its.isActive).toBe(false);
        expect(its.isCommitInFlight).toBe(false);

        restoreSpy.mockRestore();
        session.destroy();
    });
});
