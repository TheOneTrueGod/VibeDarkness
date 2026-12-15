import { describe, it, expect, vi, beforeAll, afterAll } from 'vitest';
import { AbilityPhase, type AbilityTimingInterval } from '../../abilities/abilityTimings';
import { withComboCancelAtPhaseStart } from '../../abilities/comboCancel/comboCancelTimings';
import { defineAbility } from '../../abilities/defineAbility';
import { registerAbilityForTest } from '../../abilities/AbilityRegistry';
import { resetGameObjectIdCounter } from '../GameObject';
import { CELL_SIZE } from '../../terrain/TerrainGrid';
import type { GameEngine } from '../GameEngine';
import type { Unit } from '../units/Unit';
import {
    buildTinyBattleEngine,
    spawnTinyPlayerUnit,
    TINY_BATTLE_PLAYER_ID,
} from '../../testing/harness/buildTinyBattleEngine';
import { CastBehaviours } from '../../abilities/CastBehaviours';
import { FINAL_MOVE_LABEL, findFinalMovePauseElapsed, isAtFinalMovePause } from './finalMovePause';

/**
 * Final-move pause ("Pause for final move" option): the pause point, the preview-only lookahead pause,
 * and the queued move starting at the same tick in preview and committed runs.
 */

const ABILITY_ID = 'test_final_move_pause';
const CLEAR_ON_COMPLETE_ID = 'test_final_move_clear_on_complete';
const COOLDOWN_START = 0.4;
const DASH_ID = 'test_final_move_dash';
const PLAIN_DASH_ID = 'test_final_move_plain_dash';
const DASH_END = 0.4;

const TIMINGS: AbilityTimingInterval[] = [
    { id: 'windup', start: 0, end: 0.2, abilityPhase: AbilityPhase.Windup },
    { id: 'active', start: 0.2, end: COOLDOWN_START, abilityPhase: AbilityPhase.Active },
    { id: 'cooldown', start: COOLDOWN_START, end: 0.8, abilityPhase: AbilityPhase.Cooldown },
];

function register(id: string, clearMovementOnComplete: boolean): void {
    registerAbilityForTest(defineAbility({
        id,
        name: 'Final Move Test',
        image: '',
        resourceCost: null,
        rechargeTurns: 0,
        prefireTime: 0.2,
        targets: [],
        getRange: () => ({ minRange: 0, maxRange: 200 }),
        getTooltipText: () => [],
        abilityTimings: TIMINGS,
        ...(clearMovementOnComplete ? { clearMovementOnComplete: true } : {}),
    }));
}

/** A Dodge-like ability: one Active dash window, no Cooldown phase. */
function registerDash(id: string, optIn: boolean): void {
    const dash = CastBehaviours.Dash().withMaxDistance(60);
    if (optIn) dash.withFinalMovePause();
    registerAbilityForTest(defineAbility({
        id,
        name: 'Final Move Dash',
        image: '',
        resourceCost: null,
        rechargeTurns: 0,
        prefireTime: DASH_END,
        targets: [],
        getRange: () => ({ minRange: 0, maxRange: 200 }),
        getTooltipText: () => [],
        abilityTimings: [
            { id: 'dash', start: 0, end: DASH_END, abilityPhase: AbilityPhase.Active, behaviour: dash },
        ],
    }));
}

const START = { col: 4, row: 5 };
const DEST = { col: 9, row: 5 };
const FINAL_MOVE = {
    movePath: [5, 6, 7, 8, 9].map((col) => ({ col, row: 5 })),
};

function buildEngine(abilityId: string): { engine: GameEngine; player: Unit } {
    resetGameObjectIdCounter(1);
    const engine = buildTinyBattleEngine({ gridW: 12, gridH: 10, localPlayerId: TINY_BATTLE_PLAYER_ID, grass: true });
    const player = spawnTinyPlayerUnit(engine, {
        playerId: TINY_BATTLE_PLAYER_ID,
        x: START.col * CELL_SIZE + CELL_SIZE / 2,
        y: START.row * CELL_SIZE + CELL_SIZE / 2,
        abilities: [abilityId],
    });
    for (let i = 0; i < 300 && engine.waitingForOrders == null; i++) engine.stepSimulationFixedTicks(1);
    expect(engine.waitingForOrders).not.toBeNull();
    return { engine, player };
}

function startPreview(engine: GameEngine, player: Unit, abilityId: string, pauseForFinalMove: boolean): void {
    engine.isSequentialTargetingPreview = true;
    engine.sequentialTargetingPreviewCast = {
        unitId: player.id,
        abilityId,
        startRound: engine.roundNumber,
        beganAtGameTime: engine.gameTime,
        ...(pauseForFinalMove ? { pauseForFinalMove: true } : {}),
    };
    engine.state.orderMgr.applyOrder({ unitId: player.id, abilityId, targets: [], targetsByLabel: {}, endTurn: true });
}

/** What ITS does at the pause: right-click (resolveMovement) then Move (resolveFinalMove). */
function answerFinalMove(engine: GameEngine, player: Unit, abilityId: string, withMove: boolean): void {
    if (withMove) {
        const active = player.activeAbilities.find((a) => a.abilityId === abilityId)!;
        active.movementByLabel = { ...(active.movementByLabel ?? {}), [FINAL_MOVE_LABEL]: { ...FINAL_MOVE } };
        // Ghost path, as InteractiveTargetingSession.resolveMovement sets it.
        player.setMovement(FINAL_MOVE.movePath, undefined, engine.gameTick);
    }
    engine.sequentialTargetingPreviewCast!.finalMoveResolved = true;
    engine.waitingForTargetInput = null;
    engine.isPaused = false;
}

function castActive(player: Unit, abilityId: string): boolean {
    return player.activeAbilities.some((a) => a.abilityId === abilityId);
}

function castElapsed(engine: GameEngine, player: Unit, abilityId: string): number {
    const active = player.activeAbilities.find((a) => a.abilityId === abilityId)!;
    return engine.gameTime - active.startTime;
}

/** Steps until the cast ends, recording the runtime fingerprint at each tick. */
function runToEnd(engine: GameEngine, player: Unit, abilityId: string, onPause?: () => void): Map<number, string> {
    const fingerprints = new Map<number, string>();
    for (let i = 0; i < 200 && (castActive(player, abilityId) || i === 0); i++) {
        engine.stepSimulationFixedTicks(1);
        if (isAtFinalMovePause(engine)) onPause?.();
        fingerprints.set(engine.gameTick, engine.getRuntimeFingerprintHex());
    }
    return fingerprints;
}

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
    register(ABILITY_ID, false);
    register(CLEAR_ON_COMPLETE_ID, true);
    registerDash(DASH_ID, true);
    registerDash(PLAIN_DASH_ID, false);
});

afterAll(() => {
    vi.unstubAllGlobals();
});

describe('findFinalMovePauseElapsed', () => {
    it('is the start of the first Cooldown interval', () => {
        expect(findFinalMovePauseElapsed(TIMINGS)).toBe(COOLDOWN_START);
    });

    it('is the Combo window frame when the ability has one', () => {
        const withCombo = withComboCancelAtPhaseStart(TIMINGS, AbilityPhase.Cooldown);
        const linger = withCombo.find((t) => t.id.endsWith('_combo_cancel_linger'))!;
        expect(linger.start).toBe(COOLDOWN_START);
        // The cooldown moved one linger later; the pause stays on the combo frame.
        expect(withCombo.find((t) => t.abilityPhase === AbilityPhase.Cooldown)!.start).toBeGreaterThan(COOLDOWN_START);
        expect(findFinalMovePauseElapsed(withCombo)).toBe(COOLDOWN_START);
    });

    it('is null without a Cooldown phase', () => {
        expect(findFinalMovePauseElapsed(TIMINGS.filter((t) => t.abilityPhase !== AbilityPhase.Cooldown))).toBeNull();
    });
});

describe('final-move pause lookahead', () => {
    it('pauses the preview cast once, just before it crosses the end of its active frames', () => {
        const { engine, player } = buildEngine(ABILITY_ID);
        startPreview(engine, player, ABILITY_ID, true);
        let pauses = 0;
        runToEnd(engine, player, ABILITY_ID, () => {
            pauses++;
            const elapsed = castElapsed(engine, player, ABILITY_ID);
            expect(elapsed).toBeLessThan(COOLDOWN_START);
            expect(elapsed).toBeGreaterThan(COOLDOWN_START - 2 / 60);
            expect(engine.waitingForTargetInput).toEqual({ label: FINAL_MOVE_LABEL, unitId: player.id, abilityId: ABILITY_ID });
            // Held while unanswered.
            engine.stepSimulationFixedTicks(3);
            expect(isAtFinalMovePause(engine)).toBe(true);
            answerFinalMove(engine, player, ABILITY_ID, false);
        });
        expect(pauses).toBe(1);
        expect(castActive(player, ABILITY_ID)).toBe(false);
        engine.destroy();
    });

    it('does not pause when the option is off', () => {
        const { engine, player } = buildEngine(ABILITY_ID);
        startPreview(engine, player, ABILITY_ID, false);
        let pauses = 0;
        runToEnd(engine, player, ABILITY_ID, () => pauses++);
        expect(pauses).toBe(0);
        expect(castActive(player, ABILITY_ID)).toBe(false);
        engine.destroy();
    });

    it('never pauses a committed (non-preview) cast', () => {
        const { engine, player } = buildEngine(ABILITY_ID);
        engine.state.orderMgr.applyOrder({ unitId: player.id, abilityId: ABILITY_ID, targets: [], endTurn: true });
        let pauses = 0;
        runToEnd(engine, player, ABILITY_ID, () => pauses++);
        expect(pauses).toBe(0);
        engine.destroy();
    });
});

describe('final move', () => {
    it('starts the queued move on the tick the cast crosses the pause point', () => {
        const { engine, player } = buildEngine(ABILITY_ID);
        engine.state.orderMgr.applyOrder({
            unitId: player.id,
            abilityId: ABILITY_ID,
            targets: [],
            endTurn: true,
            movementByLabel: { [FINAL_MOVE_LABEL]: { ...FINAL_MOVE } },
        });
        for (let i = 0; i < 120 && player.movement == null; i++) engine.stepSimulationFixedTicks(1);
        expect(player.movement).not.toBeNull();
        // Started on the crossing tick: the cast is within one tick past the end of its active frames.
        const elapsed = castElapsed(engine, player, ABILITY_ID);
        expect(elapsed).toBeGreaterThanOrEqual(COOLDOWN_START - 1e-6);
        expect(elapsed).toBeLessThan(COOLDOWN_START + 1 / 60);
        expect(player.activeAbilities[0]!.movementByLabel?.[FINAL_MOVE_LABEL]).toBeUndefined();
        engine.destroy();
    });

    it('matches the committed run tick by tick (preview pause + right-click vs the finalized order)', () => {
        const preview = buildEngine(ABILITY_ID);
        startPreview(preview.engine, preview.player, ABILITY_ID, true);
        const previewFps = runToEnd(preview.engine, preview.player, ABILITY_ID, () =>
            answerFinalMove(preview.engine, preview.player, ABILITY_ID, true));

        const canon = buildEngine(ABILITY_ID);
        canon.engine.state.orderMgr.applyOrder({
            unitId: canon.player.id,
            abilityId: ABILITY_ID,
            targets: [],
            endTurn: true,
            movementByLabel: { [FINAL_MOVE_LABEL]: { ...FINAL_MOVE } },
        });
        const canonFps = runToEnd(canon.engine, canon.player, ABILITY_ID);

        // The preview spends extra steps paused; compare at every game tick both reached.
        let compared = 0;
        for (const [tick, fp] of canonFps) {
            const other = previewFps.get(tick);
            if (other === undefined) continue;
            expect(other, `tick ${tick}`).toBe(fp);
            compared++;
        }
        expect(compared).toBeGreaterThan(20);
        expect(preview.player.x).toBe(canon.player.x);
        expect(canon.player.x).toBeGreaterThan(START.col * CELL_SIZE + CELL_SIZE / 2);
        preview.engine.destroy();
        canon.engine.destroy();
    });

    it('survives clearMovementOnComplete: the move is applied again after the cast ends', () => {
        const { engine, player } = buildEngine(CLEAR_ON_COMPLETE_ID);
        engine.state.orderMgr.applyOrder({
            unitId: player.id,
            abilityId: CLEAR_ON_COMPLETE_ID,
            targets: [],
            endTurn: true,
            movementByLabel: { [FINAL_MOVE_LABEL]: { ...FINAL_MOVE } },
        });
        runToEnd(engine, player, CLEAR_ON_COMPLETE_ID);
        expect(castActive(player, CLEAR_ON_COMPLETE_ID)).toBe(false);
        expect(player.movement).not.toBeNull();
        const last = player.movement!.path[player.movement!.path.length - 1];
        expect(last).toEqual(DEST);
        engine.destroy();
    });
});

describe('movement behaviours opt into the end-of-move pause (Dodge)', () => {
    const dashIntervals = (id: string) => [
        { id: 'dash', start: 0, end: DASH_END, abilityPhase: AbilityPhase.Active, behaviour: getAbilityTimingBehaviour(id) },
    ] as AbilityTimingInterval[];

    function getAbilityTimingBehaviour(id: string) {
        const dash = CastBehaviours.Dash();
        if (id === DASH_ID) dash.withFinalMovePause();
        return dash;
    }

    it('pauses where an opted-in dash ends; a plain dash has no pause point', () => {
        expect(findFinalMovePauseElapsed(dashIntervals(DASH_ID))).toBe(DASH_END);
        expect(findFinalMovePauseElapsed(dashIntervals(PLAIN_DASH_ID))).toBeNull();
    });

    it('pauses the preview once just before the dash ends, and applies the queued move after it', () => {
        const { engine, player } = buildEngine(DASH_ID);
        startPreview(engine, player, DASH_ID, true);
        let pauses = 0;
        runToEnd(engine, player, DASH_ID, () => {
            pauses++;
            expect(castElapsed(engine, player, DASH_ID)).toBeLessThan(DASH_END);
            answerFinalMove(engine, player, DASH_ID, true);
        });
        expect(pauses).toBe(1);
        expect(player.movement).not.toBeNull();
        expect(player.movement!.path[player.movement!.path.length - 1]).toEqual(DEST);
        engine.destroy();
    });

    it('does not pause a dash that did not opt in', () => {
        const { engine, player } = buildEngine(PLAIN_DASH_ID);
        startPreview(engine, player, PLAIN_DASH_ID, true);
        let pauses = 0;
        runToEnd(engine, player, PLAIN_DASH_ID, () => pauses++);
        expect(pauses).toBe(0);
        engine.destroy();
    });

    it('committed run applies the carried move when the dash completes', () => {
        const { engine, player } = buildEngine(DASH_ID);
        engine.state.orderMgr.applyOrder({
            unitId: player.id,
            abilityId: DASH_ID,
            targets: [],
            endTurn: true,
            movementByLabel: { [FINAL_MOVE_LABEL]: { ...FINAL_MOVE } },
        });
        runToEnd(engine, player, DASH_ID);
        expect(player.movement).not.toBeNull();
        expect(player.movement!.path[player.movement!.path.length - 1]).toEqual(DEST);
        engine.destroy();
    });
});
