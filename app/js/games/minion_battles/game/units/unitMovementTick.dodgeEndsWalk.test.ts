/**
 * A cast that moves its own caster (dash, lunge) ends a walk ordered before that cast, so the unit does not
 * head back to the old destination once the ability lets go (endWalkQueuedBeforeCast). A walk ordered in
 * the same order as the cast is kept. Orders go through OrderManager and re-send the standing walk, as the
 * order UI does (DefaultTool.seedFromUnit).
 */
import { describe, expect, it } from 'vitest';
import '../../abilities/AbilityRegistry';
import type { BattleOrder } from '../types';
import type { GameEngine } from '../GameEngine';
import { Movement } from '../../resources/Movement';
import { DodgeAbility } from '../../card_defs/0101_Dodge/0101Ability';
import { CARD_ID as PUNCH_ID } from '../../card_defs/0120_PunchNEW/0120Ability';
import { SWING_SWORD_HITBOX, SWING_SWORD_LUNGE, SwingSwordAbility } from '../../card_defs/0112_SwingSword/0112Ability';
import {
    buildTinyBattleEngine,
    placePlayerAndDummy,
    spawnTinyPlayerUnit,
    TINY_BATTLE_PLAYER_ID,
} from '../../testing/harness/buildTinyBattleEngine';
import { CELL_SIZE } from '../../terrain/TerrainGrid';
import { resetGameObjectIdCounter } from '../GameObject';
import { Camera } from '../Camera';
import { DefaultTool } from '../interaction/tools/DefaultTool';

const P = TINY_BATTLE_PLAYER_ID;
const cell = (c: number) => c * CELL_SIZE + CELL_SIZE / 2;
const START = { col: 8, row: 4 };
const OLD_WALK = [{ col: 2, row: 4 }];
const SWORD_ID = SwingSwordAbility.id;

function buildEngine(): GameEngine {
    resetGameObjectIdCounter(1);
    return buildTinyBattleEngine({ gridW: 16, gridH: 8, localPlayerId: P, grass: true });
}

/** Step the sim, answering any order pause with a plain wait (no new move). */
function run(engine: GameEngine, ticks: number): void {
    for (let i = 0; i < ticks; i++) {
        const batch = engine.waitingForOrders;
        if (batch) {
            for (const w of batch.waiters) {
                engine.state.orderMgr.applyOrder({ unitId: w.unitId, abilityId: 'wait', targets: [], endTurn: true });
            }
            engine.tryResumeParallel();
        }
        engine.stepSimulationFixedTicks(1);
    }
}

function orderWalk(engine: GameEngine, unitId: string): void {
    engine.state.orderMgr.applyOrder({ unitId, abilityId: 'wait', targets: [], movePath: OLD_WALK, endTurn: true });
    run(engine, 5);
}

function dodgeEast(engine: GameEngine, unitId: string, x: number, y: number, movePath: BattleOrder['movePath']): void {
    engine.state.orderMgr.applyOrder({
        unitId,
        abilityId: DodgeAbility.id,
        targets: [{ type: 'pixel', position: { x: x + 200, y } }],
        movePath,
        endTurn: true,
    });
}

describe('caster displacement vs a walk ordered earlier', () => {
    it('Dodge ends the earlier walk even when the order re-sends it', () => {
        const engine = buildEngine();
        const player = spawnTinyPlayerUnit(engine, { playerId: P, x: cell(START.col), y: cell(START.row), abilities: [DodgeAbility.id] });
        player.attachResource(new Movement(), engine.eventBus);

        orderWalk(engine, player.id);
        expect(player.walkIntent?.dest).toEqual(OLD_WALK[0]);
        const xBeforeDodge = player.x;

        dodgeEast(engine, player.id, player.x, player.y, OLD_WALK);
        run(engine, 60);

        expect(player.walkIntent).toBeNull();
        expect(player.movement).toBeNull();
        expect(player.x).toBeGreaterThan(xBeforeDodge + 100);
        engine.destroy();
    });

    it('Dodge keeps a new walk ordered in the same order', () => {
        const engine = buildEngine();
        const player = spawnTinyPlayerUnit(engine, { playerId: P, x: cell(START.col), y: cell(START.row), abilities: [DodgeAbility.id] });
        player.attachResource(new Movement(), engine.eventBus);

        orderWalk(engine, player.id);
        const newWalk = [{ col: 12, row: 1 }];
        dodgeEast(engine, player.id, player.x, player.y, newWalk);
        run(engine, 30);

        expect(player.walkIntent?.dest).toEqual(newWalk[0]);
        engine.destroy();
    });

    function punchFromGap(gapPx: number) {
        const engine = buildEngine();
        const { player, dummy } = placePlayerAndDummy(engine, {
            playerId: P,
            playerWorld: { x: cell(START.col), y: cell(START.row) },
            dummyWorld: { x: cell(START.col) + gapPx, y: cell(START.row) },
            abilities: [PUNCH_ID],
        });
        orderWalk(engine, player.id);
        expect(player.walkIntent?.dest).toEqual(OLD_WALK[0]);
        engine.state.orderMgr.applyOrder({
            unitId: player.id,
            abilityId: PUNCH_ID,
            targets: [{ type: 'unit', unitId: dummy.id }],
            movePath: OLD_WALK,
            endTurn: true,
        });
        return { engine, player };
    }

    it('a punch that lunges ends the earlier walk', () => {
        const { engine, player } = punchFromGap(70);
        run(engine, 120);
        expect(player.walkIntent).toBeNull();
        expect(player.movement).toBeNull();
        engine.destroy();
    });

    it('a punch already in reach does not move the caster, so the walk carries on', () => {
        const { engine, player } = punchFromGap(34);
        run(engine, 30);
        expect(player.walkIntent?.dest).toEqual(OLD_WALK[0]);
        engine.destroy();
    });

    it('a right-click while paused, then a lunging Swing Sword: the caster lunges, then walks there', () => {
        // Lobby AE190D tick 3814. The right-click draws the walk on the unit while the engine still sits on
        // the tick before the batch; the sword order re-sends that walk and its cast starts on the batch tick.
        const engine = buildEngine();
        const { player, dummy } = placePlayerAndDummy(engine, {
            playerId: P,
            playerWorld: { x: cell(START.col), y: cell(START.row) },
            // At full reach, so the windup lunge has to travel.
            dummyWorld: { x: cell(START.col) + SWING_SWORD_HITBOX.maxRange + SWING_SWORD_LUNGE - 4, y: cell(START.row) },
            abilities: [SWORD_ID],
        });
        player.attachResource(new Movement(), engine.eventBus);
        for (let i = 0; i < 200 && !engine.waitingForOrders; i++) engine.stepSimulationFixedTicks(1);
        const batch = engine.waitingForOrders!;
        expect(batch.atTick).toBe(engine.gameTick + 1);

        const camera = new Camera(800, 600, engine.getWorldWidth(), engine.getWorldHeight());
        camera.x = player.x;
        camera.y = player.y;
        const tool = new DefaultTool();
        const manager = {
            canUseOrderUi: true,
            waitingForOrders: batch,
            // The UI sends the right-click on its own first (no end of turn), as PlayerInteractionManager does.
            updateNonconfirmedMovement: (
                movePath: { col: number; row: number }[],
                _targetUnitId: string | undefined,
                moveTargetPixel?: { x: number; y: number },
            ) => {
                engine.state.orderMgr.applyOrder({
                    unitId: player.id, abilityId: 'wait', targets: [], movePath, moveTargetPixel, endTurn: false,
                });
            },
        };
        const dest = { col: 2, row: 4 };
        const screen = camera.worldToScreen(cell(dest.col), cell(dest.row));
        tool.onCanvasRightClick(screen.x, screen.y, false, false, { engine, camera, playerId: P } as never, manager as never);
        expect(player.walkIntent?.dest).toEqual(dest);

        const aim = { x: dummy.x, y: dummy.y };
        engine.state.orderMgr.applyOrder({
            unitId: player.id,
            abilityId: SWORD_ID,
            targets: [{ type: 'unit', unitId: dummy.id, lockRole: 'primary', stepAim: aim }, { type: 'pixel', position: aim }],
            targetsByLabel: { Target: { type: 'unit', unitId: dummy.id, lockRole: 'primary', stepAim: aim } },
            movePath: tool.pendingMovePath!,
            ...(tool.pendingMoveTargetPixel ? { moveTargetPixel: tool.pendingMoveTargetPixel } : {}),
            endTurn: true,
        });
        engine.tryResumeParallel();
        const xBeforeLunge = player.x;
        let furthestEast = player.x;
        for (let i = 0; i < 30; i++) {
            run(engine, 1);
            furthestEast = Math.max(furthestEast, player.x);
        }
        // The lunge carried it east into the dummy, and the walk west survived it.
        expect(furthestEast).toBeGreaterThan(xBeforeLunge + 5);
        expect(dummy.hp).toBeLessThan(dummy.maxHp);
        expect(player.walkIntent?.dest).toEqual(dest);
        run(engine, 200);
        expect(player.x).toBeLessThan(cell(START.col) - CELL_SIZE * 3);
        engine.destroy();
    });

    it('serializes walkIntent.issuedTick and ActiveAbility.castTick', () => {
        const engine = buildEngine();
        const player = spawnTinyPlayerUnit(engine, { playerId: P, x: cell(START.col), y: cell(START.row), abilities: [DodgeAbility.id] });
        player.attachResource(new Movement(), engine.eventBus);
        orderWalk(engine, player.id);
        const json = player.toJSON() as { walkIntent?: { issuedTick?: number } };
        expect(json.walkIntent?.issuedTick).toBe(player.walkIntent?.issuedTick);
        expect(typeof json.walkIntent?.issuedTick).toBe('number');

        dodgeEast(engine, player.id, player.x, player.y, undefined);
        const castJson = player.toJSON() as { activeAbilities: { castTick?: number }[] };
        expect(castJson.activeAbilities[0]?.castTick).toBe(engine.gameTick);
        engine.destroy();
    });
});
