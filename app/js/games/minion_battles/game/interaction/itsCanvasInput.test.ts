import { describe, expect, it, vi } from 'vitest';
import { resetGameObjectIdCounter } from '../GameObject';
import { CELL_SIZE } from '../../terrain/TerrainGrid';
import { getAbility } from '../../abilities/AbilityRegistry';
import { getSelectTargetDefsFromTimings, getAbilityMaxRange } from '../../abilities/targeting';
import { SwingBatCard } from '../../card_defs/0115_SwingBat/0115Ability';
import { ForcePushCard } from '../../card_defs/09_gravity_core/0902_ForcePush/0902Ability';
import {
    buildTinyBattleEngine,
    spawnTinyPlayerUnit,
    TINY_BATTLE_PLAYER_ID,
} from '../../testing/harness/buildTinyBattleEngine';
import { createTargetDummyAtWorld } from '../../testing/fixtures/targetDummies';
import { initializeAbilityRuntimeForUnit } from '../../abilities/abilityUses';
import {
    handleItsCanvasClick,
    handleItsCanvasRightClick,
    resolveItsSelectTargetForClick,
    shouldDeferItsCanvasInputToOrderUi,
} from './itsCanvasInput';
import { Camera } from '../Camera';
import type { BattleSession } from '../BattleSession';
import type { MovementReInput } from './itsOrderBuilders';
import { FINAL_MOVE_LABEL } from './finalMovePause';

const SWING_BAT_ID = SwingBatCard.abilityId;
const FORCE_PUSH_ID = ForcePushCard.abilityId;

describe('resolveItsSelectTargetForClick', () => {
    it('lock-on beats pixel when an enemy is in the hitbox', () => {
        resetGameObjectIdCounter(1);
        const engine = buildTinyBattleEngine({
            gridW: 20,
            gridH: 12,
            localPlayerId: TINY_BATTLE_PLAYER_ID,
            grass: true,
        });
        const playerX = 5 * CELL_SIZE + CELL_SIZE / 2;
        const playerY = 5 * CELL_SIZE + CELL_SIZE / 2;
        const player = spawnTinyPlayerUnit(engine, {
            playerId: TINY_BATTLE_PLAYER_ID,
            x: playerX,
            y: playerY,
            abilities: [SWING_BAT_ID],
        });
        const enemy = createTargetDummyAtWorld(engine, playerX + 30, playerY, {
            id: 'enemy_in_range',
            hp: 100,
        });
        initializeAbilityRuntimeForUnit(enemy);
        engine.addUnit(enemy, 'initialGameSpawn');

        const ability = getAbility(SWING_BAT_ID)!;
        const selectDef = getSelectTargetDefsFromTimings(ability, player, engine)[0]!;
        const clickWorld = { x: playerX + 200, y: playerY + 200 };

        const resolution = resolveItsSelectTargetForClick(
            ability,
            player,
            selectDef,
            { x: playerX + 30, y: playerY },
            clickWorld,
            {},
            engine,
        );

        expect(resolution).not.toBeNull();
        // The label target is the step's primary lock-on, carrying the step's clicked aim.
        expect(resolution!.labelTarget).toEqual({
            type: 'unit',
            unitId: enemy.id,
            lockRole: 'primary',
            stepAim: clickWorld,
        });
        expect(resolution!.resolved.type).toBe('unit');
        engine.destroy();
    });

    it('falls back to pixel when allowMiss is not false and no lock-on candidates', () => {
        resetGameObjectIdCounter(1);
        const engine = buildTinyBattleEngine({
            gridW: 20,
            gridH: 12,
            localPlayerId: TINY_BATTLE_PLAYER_ID,
            grass: true,
        });
        const playerX = 5 * CELL_SIZE + CELL_SIZE / 2;
        const playerY = 5 * CELL_SIZE + CELL_SIZE / 2;
        const player = spawnTinyPlayerUnit(engine, {
            playerId: TINY_BATTLE_PLAYER_ID,
            x: playerX,
            y: playerY,
            abilities: [SWING_BAT_ID],
        });

        const ability = getAbility(SWING_BAT_ID)!;
        const selectDef = getSelectTargetDefsFromTimings(ability, player, engine)[0]!;
        const clickWorld = { x: playerX + 40, y: playerY };

        const resolution = resolveItsSelectTargetForClick(
            ability,
            player,
            selectDef,
            clickWorld,
            clickWorld,
            {},
            engine,
        );

        expect(resolution).not.toBeNull();
        expect(resolution!.labelTarget).toEqual({ type: 'pixel', position: clickWorld });
        expect(resolution!.resolved).toEqual({ type: 'pixel', position: clickWorld });
        engine.destroy();
    });

    it('returns null when allowMiss is false and no lock-on candidates', () => {
        resetGameObjectIdCounter(1);
        const engine = buildTinyBattleEngine({
            gridW: 20,
            gridH: 12,
            localPlayerId: TINY_BATTLE_PLAYER_ID,
            grass: true,
        });
        const playerX = 5 * CELL_SIZE + CELL_SIZE / 2;
        const playerY = 5 * CELL_SIZE + CELL_SIZE / 2;
        const player = spawnTinyPlayerUnit(engine, {
            playerId: TINY_BATTLE_PLAYER_ID,
            x: playerX,
            y: playerY,
            abilities: [FORCE_PUSH_ID],
        });

        const ability = getAbility(FORCE_PUSH_ID)!;
        const selectDef = getSelectTargetDefsFromTimings(ability, player, engine)[0]!;
        expect(selectDef.allowMiss).toBe(false);
        const clickWorld = { x: playerX + 40, y: playerY };

        const resolution = resolveItsSelectTargetForClick(
            ability,
            player,
            selectDef,
            clickWorld,
            clickWorld,
            {},
            engine,
        );

        expect(resolution).toBeNull();
        engine.destroy();
    });

    it('clamps an out-of-range pixel pick to ability max range', () => {
        resetGameObjectIdCounter(1);
        const engine = buildTinyBattleEngine({
            gridW: 40,
            gridH: 20,
            localPlayerId: TINY_BATTLE_PLAYER_ID,
            grass: true,
        });
        const playerX = 5 * CELL_SIZE + CELL_SIZE / 2;
        const playerY = 5 * CELL_SIZE + CELL_SIZE / 2;
        const player = spawnTinyPlayerUnit(engine, {
            playerId: TINY_BATTLE_PLAYER_ID,
            x: playerX,
            y: playerY,
            abilities: [SWING_BAT_ID],
        });

        const ability = getAbility(SWING_BAT_ID)!;
        const selectDef = getSelectTargetDefsFromTimings(ability, player, engine)[0]!;
        const farClick = { x: playerX + 500, y: playerY };

        const resolution = resolveItsSelectTargetForClick(
            ability,
            player,
            selectDef,
            farClick,
            farClick,
            {},
            engine,
        );

        expect(resolution).not.toBeNull();
        const resolved = resolution!.resolved;
        expect(resolved.type).toBe('pixel');
        if (resolved.type === 'pixel') {
            expect(resolved.position).toBeDefined();
            const pos = resolved.position!;
            const dx = pos.x - playerX;
            const dy = pos.y - playerY;
            const dist = Math.sqrt(dx * dx + dy * dy);
            const maxRange = getAbilityMaxRange(ability, player);
            expect(maxRange).not.toBeNull();
            expect(dist).toBeLessThanOrEqual(maxRange! + 1);
            expect(dist).toBeLessThan(500);
        }
        engine.destroy();
    });

    it('builds melee order targets with lock-on unit plus aim pixel', () => {
        resetGameObjectIdCounter(1);
        const engine = buildTinyBattleEngine({
            gridW: 20,
            gridH: 12,
            localPlayerId: TINY_BATTLE_PLAYER_ID,
            grass: true,
        });
        const playerX = 5 * CELL_SIZE + CELL_SIZE / 2;
        const playerY = 5 * CELL_SIZE + CELL_SIZE / 2;
        const player = spawnTinyPlayerUnit(engine, {
            playerId: TINY_BATTLE_PLAYER_ID,
            x: playerX,
            y: playerY,
            abilities: [SWING_BAT_ID],
        });
        const enemy = createTargetDummyAtWorld(engine, playerX + 30, playerY, {
            id: 'enemy_lock_on',
            hp: 100,
        });
        initializeAbilityRuntimeForUnit(enemy);
        engine.addUnit(enemy, 'initialGameSpawn');

        const ability = getAbility(SWING_BAT_ID)!;
        const selectDef = getSelectTargetDefsFromTimings(ability, player, engine)[0]!;
        const clickWorld = { x: playerX + 35, y: playerY + 2 };

        const resolution = resolveItsSelectTargetForClick(
            ability,
            player,
            selectDef,
            clickWorld,
            clickWorld,
            {},
            engine,
        );

        expect(resolution).not.toBeNull();
        expect(resolution!.orderTargets).toEqual([
            { type: 'unit', unitId: enemy.id, lockRole: 'primary', stepAim: clickWorld },
            { type: 'pixel', position: clickWorld },
        ]);
        engine.destroy();
    });
});

describe('shouldDeferItsCanvasInputToOrderUi', () => {
    it('returns true when ITS preview is active on combo cancel without select input', () => {
        resetGameObjectIdCounter(1);
        const engine = buildTinyBattleEngine({
            gridW: 12,
            gridH: 8,
            localPlayerId: TINY_BATTLE_PLAYER_ID,
            grass: true,
        });
        const player = spawnTinyPlayerUnit(engine, {
            playerId: TINY_BATTLE_PLAYER_ID,
            x: 120,
            y: 160,
            abilities: ['throw_charged_rock'],
        });
        player.activeAbilities = [{
            abilityId: 'throw_charged_rock',
            startTime: engine.gameTime,
            targets: [],
            conditionalCancelPaused: true,
            conditionalCancelTagFilter: ['Combo'],
        }];
        engine.waitingForTargetInput = null;
        engine.sequentialTargetingPreviewCast = {
            unitId: player.id,
            abilityId: 'throw_charged_rock',
            startRound: engine.roundNumber, beganAtGameTime: engine.gameTime,
        };

        expect(
            shouldDeferItsCanvasInputToOrderUi(engine, {
                isActive: true,
                unitId: player.id,
                previewOrderQueued: true,
            }),
        ).toBe(true);

        engine.destroy();
    });

    it('returns false while a combo follow-up preview order has not applied yet (previous cast still paused)', () => {
        resetGameObjectIdCounter(1);
        const engine = buildTinyBattleEngine({
            gridW: 12,
            gridH: 8,
            localPlayerId: TINY_BATTLE_PLAYER_ID,
            grass: true,
        });
        const player = spawnTinyPlayerUnit(engine, {
            playerId: TINY_BATTLE_PLAYER_ID,
            x: 120,
            y: 160,
            abilities: ['throw_charged_rock'],
        });
        player.activeAbilities = [{
            abilityId: 'throw_charged_rock',
            startTime: engine.gameTime,
            targets: [],
            conditionalCancelPaused: true,
            conditionalCancelTagFilter: ['Combo'],
        }];
        engine.waitingForTargetInput = null;
        engine.sequentialTargetingPreviewCast = {
            unitId: player.id,
            abilityId: 'throw_charged_rock',
            startRound: engine.roundNumber, beganAtGameTime: engine.gameTime,
        };

        expect(
            shouldDeferItsCanvasInputToOrderUi(engine, {
                isActive: true,
                unitId: player.id,
                previewOrderQueued: false,
            }),
        ).toBe(false);

        engine.destroy();
    });

    it('returns false when ITS must commit at the combo window after an assumed pass', () => {
        resetGameObjectIdCounter(1);
        const engine = buildTinyBattleEngine({
            gridW: 12,
            gridH: 8,
            localPlayerId: TINY_BATTLE_PLAYER_ID,
            grass: true,
        });
        const player = spawnTinyPlayerUnit(engine, {
            playerId: TINY_BATTLE_PLAYER_ID,
            x: 120,
            y: 160,
            abilities: ['throw_charged_rock'],
        });
        player.activeAbilities = [{
            abilityId: 'throw_charged_rock',
            startTime: engine.gameTime,
            targets: [],
            conditionalCancelPaused: true,
            conditionalCancelTagFilter: ['Combo'],
        }];
        engine.waitingForTargetInput = null;

        expect(
            shouldDeferItsCanvasInputToOrderUi(engine, {
                isActive: true,
                unitId: player.id,
                previewOrderQueued: true,
                shouldForceItsCommitAtComboWindow: () => true,
            }),
        ).toBe(false);

        engine.destroy();
    });

    it('returns false while ITS is waiting for a select-target label', () => {
        resetGameObjectIdCounter(1);
        const engine = buildTinyBattleEngine({
            gridW: 12,
            gridH: 8,
            localPlayerId: TINY_BATTLE_PLAYER_ID,
            grass: true,
        });
        const player = spawnTinyPlayerUnit(engine, {
            playerId: TINY_BATTLE_PLAYER_ID,
            x: 120,
            y: 160,
            abilities: ['throw_charged_rock'],
        });
        player.activeAbilities = [{
            abilityId: 'throw_charged_rock',
            startTime: engine.gameTime,
            targets: [],
            conditionalCancelPaused: true,
            conditionalCancelTagFilter: ['Combo'],
        }];
        engine.waitingForTargetInput = {
            label: 'Target location',
            unitId: player.id,
            abilityId: 'throw_charged_rock',
        };

        expect(
            shouldDeferItsCanvasInputToOrderUi(engine, {
                isActive: true,
                unitId: player.id,
                previewOrderQueued: true,
            }),
        ).toBe(false);

        engine.destroy();
    });
});

describe('handleItsCanvasRightClick', () => {
    function mountItsPausePlane() {
        resetGameObjectIdCounter(1);
        const engine = buildTinyBattleEngine({ gridW: 12, gridH: 8, localPlayerId: TINY_BATTLE_PLAYER_ID, grass: true });
        const player = spawnTinyPlayerUnit(engine, {
            playerId: TINY_BATTLE_PLAYER_ID,
            x: 2 * CELL_SIZE + CELL_SIZE / 2,
            y: 4 * CELL_SIZE + CELL_SIZE / 2,
            abilities: [SWING_BAT_ID],
        });
        engine.waitingForTargetInput = { label: 'move', unitId: player.id, abilityId: SWING_BAT_ID };
        const camera = new Camera(800, 600, engine.getWorldWidth(), engine.getWorldHeight());
        camera.x = player.x;
        camera.y = player.y;
        const collectedMovementByLabel: Record<string, MovementReInput> = {};
        // Stores the move like InteractiveTargetingSession.resolveMovement does.
        const resolveMovement = vi.fn<(label: string, payload: MovementReInput) => void>((label, payload) => {
            collectedMovementByLabel[label] = payload;
        });
        const session = {
            interactiveTargeting: {
                isActive: true,
                unitId: player.id,
                previewOrderQueued: false,
                resolveMovement,
                collectedMovementByLabel,
                movementWaypointsByLabel: {},
            },
            getEngine: () => engine,
            getCamera: () => camera,
        } as unknown as BattleSession;
        const rightClickWorld = (x: number, y: number, ctrlKey = false, shiftKey = false) => {
            const screen = camera.worldToScreen(x, y);
            handleItsCanvasRightClick(session, screen.x, screen.y, shiftKey, ctrlKey);
        };
        return { engine, resolveMovement, rightClickWorld };
    }

    it('targets the exact clicked pixel', () => {
        const { engine, resolveMovement, rightClickWorld } = mountItsPausePlane();
        const px = { x: 7 * CELL_SIZE + 6, y: 4 * CELL_SIZE + 31 };
        rightClickWorld(px.x, px.y);
        const payload = resolveMovement.mock.calls[0]![1];
        expect(payload.movePath[payload.movePath.length - 1]).toEqual({ col: 7, row: 4 });
        expect(payload.moveTargetPixel?.x).toBeCloseTo(px.x, 3);
        expect(payload.moveTargetPixel?.y).toBeCloseTo(px.y, 3);
        engine.destroy();
    });

    it("targets a pixel inside the caster's own cell", () => {
        const { engine, resolveMovement, rightClickWorld } = mountItsPausePlane();
        const px = { x: 2 * CELL_SIZE + 3, y: 4 * CELL_SIZE + 4 };
        rightClickWorld(px.x, px.y);
        const payload = resolveMovement.mock.calls[0]![1];
        expect(payload.movePath).toEqual([{ col: 2, row: 4 }]);
        expect(payload.moveTargetPixel?.x).toBeCloseTo(px.x, 3);
        expect(payload.moveTargetPixel?.y).toBeCloseTo(px.y, 3);
        engine.destroy();
    });

    it('ctrl snaps to the tile centre (no pixel)', () => {
        const { engine, resolveMovement, rightClickWorld } = mountItsPausePlane();
        rightClickWorld(7 * CELL_SIZE + 6, 4 * CELL_SIZE + 31, true);
        expect(resolveMovement.mock.calls[0]![1].moveTargetPixel).toBeUndefined();
        engine.destroy();
    });

    it('shift adds a waypoint to the move already queued at this pause (as on a normal turn)', () => {
        const { engine, resolveMovement, rightClickWorld } = mountItsPausePlane();
        const cell = (col: number, row: number) => ({ x: col * CELL_SIZE + CELL_SIZE / 2, y: row * CELL_SIZE + CELL_SIZE / 2 });
        const first = { x: 6 * CELL_SIZE + 5, y: 4 * CELL_SIZE + 33 };
        const second = { x: 6 * CELL_SIZE + 30, y: 1 * CELL_SIZE + 6 };
        rightClickWorld(first.x, first.y);
        rightClickWorld(second.x, second.y, false, true);
        expect(resolveMovement).toHaveBeenCalledTimes(2);
        const path = resolveMovement.mock.calls[1]![1].movePath;
        // Through the first destination, then on to the shift-clicked one.
        expect(path[0]).toMatchObject({ col: 6, row: 4 });
        expect(path[0]!.x).toBeCloseTo(first.x, 3);
        expect(path[0]!.y).toBeCloseTo(first.y, 3);
        expect(path[path.length - 1]).toEqual({ col: 6, row: 1 });
        expect(resolveMovement.mock.calls[1]![1].moveTargetPixel?.x).toBeCloseTo(second.x, 3);
        expect(resolveMovement.mock.calls[1]![1].moveTargetPixel?.y).toBeCloseTo(second.y, 3);
        // A third shift-click keeps extending the same move.
        rightClickWorld(cell(9, 1).x, cell(9, 1).y, false, true);
        const longer = resolveMovement.mock.calls[2]![1].movePath;
        expect(longer.slice(0, path.length)).toMatchObject(path);
        expect(longer[longer.length - 1]).toEqual({ col: 9, row: 1 });
        engine.destroy();
    });

    it('shift with no move queued yet starts one at the clicked tile', () => {
        const { engine, resolveMovement, rightClickWorld } = mountItsPausePlane();
        rightClickWorld(5 * CELL_SIZE + 4, 4 * CELL_SIZE + 4, false, true);
        const path = resolveMovement.mock.calls[0]![1].movePath;
        expect(path[path.length - 1]).toEqual({ col: 5, row: 4 });
        engine.destroy();
    });
});

describe('handleItsCanvasClick tile selection', () => {
    function mountIts(waitingLabel: string | null) {
        resetGameObjectIdCounter(1);
        const engine = buildTinyBattleEngine({ gridW: 12, gridH: 8, localPlayerId: TINY_BATTLE_PLAYER_ID, grass: true });
        const player = spawnTinyPlayerUnit(engine, {
            playerId: TINY_BATTLE_PLAYER_ID,
            x: 2 * CELL_SIZE + CELL_SIZE / 2,
            y: 4 * CELL_SIZE + CELL_SIZE / 2,
            abilities: [SWING_BAT_ID],
        });
        engine.waitingForTargetInput = waitingLabel
            ? { label: waitingLabel, unitId: player.id, abilityId: SWING_BAT_ID }
            : null;
        const camera = new Camera(800, 600, engine.getWorldWidth(), engine.getWorldHeight());
        const selectTileAtScreen = vi.fn<(x: number, y: number) => boolean>(() => true);
        const resolveTarget = vi.fn();
        const session = {
            interactiveTargeting: {
                isActive: true,
                unitId: player.id,
                abilityId: SWING_BAT_ID,
                previewOrderQueued: false,
                collectedTargets: {},
                resolveTarget,
            },
            getEngine: () => engine,
            getCamera: () => camera,
            getInteractionManager: () => ({ selectTileAtScreen }),
        } as unknown as BattleSession;
        return { engine, session, selectTileAtScreen, resolveTarget };
    }

    it('selects a tile while the preview plays (no target input), still swallowing the click', () => {
        const { engine, session, selectTileAtScreen } = mountIts(null);
        expect(handleItsCanvasClick(session, 120, 80)).toBe(true);
        expect(selectTileAtScreen).toHaveBeenCalledWith(120, 80);
        engine.destroy();
    });

    it('selects a tile at the final-move pause', () => {
        const { engine, session, selectTileAtScreen } = mountIts(FINAL_MOVE_LABEL);
        expect(handleItsCanvasClick(session, 50, 60)).toBe(true);
        expect(selectTileAtScreen).toHaveBeenCalledWith(50, 60);
        engine.destroy();
    });

    it('does not select a tile at an aim pause', () => {
        const { engine, session, selectTileAtScreen } = mountIts('target');
        expect(handleItsCanvasClick(session, 50, 60)).toBe(true);
        expect(selectTileAtScreen).not.toHaveBeenCalled();
        engine.destroy();
    });
});
