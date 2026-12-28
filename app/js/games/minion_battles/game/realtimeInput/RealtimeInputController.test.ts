import { afterEach, describe, expect, it } from 'vitest';

import { getAbility, registerAbilityForTest } from '../../abilities/AbilityRegistry';
import type { AbilitySource } from '../../abilities/abilitySources';
import { CARD_ID as DOUBLE_PUNCH } from '../../card_defs/0116_DoublePunch/0116Ability';
import { CARD_ID as PUNCH } from '../../card_defs/0120_PunchNEW/0120Ability';
import { CELL_SIZE } from '../../terrain/TerrainGrid';
import {
    buildTinyBattleEngine,
    spawnTinyPlayerUnit,
    TINY_BATTLE_PLAYER_ID,
} from '../../testing/harness/buildTinyBattleEngine';
import { Camera } from '../Camera';
import type { GameEngine } from '../GameEngine';
import type { GameRenderer } from '../GameRenderer';
import type { PlayerInteractionSession } from '../interaction/InteractionTool';
import type { RealtimeInput } from '../realtime/realtimeTypes';
import { RealtimeInputController } from './RealtimeInputController';
import { getRealtimeKeyAction, REALTIME_CARD_KEY_LABELS } from './realtimeKeymap';

const SELF_CAST = 'rt_test_self_cast';
registerAbilityForTest({
    ...getAbility(PUNCH)!,
    id: SELF_CAST,
    abilityTimings: [],
    getAbilityTimings: undefined,
    targets: [],
    getTargets: undefined,
} as unknown as NonNullable<ReturnType<typeof getAbility>>);

describe('realtimeKeymap', () => {
    it('gives each section of the bar its own keys, in the order of their badges', () => {
        expect(getRealtimeKeyAction({ code: 'KeyQ' })).toEqual({ kind: 'card', section: 'weapon', place: 0 });
        expect(getRealtimeKeyAction({ code: 'Digit5' })).toEqual({ kind: 'card', section: 'power', place: 4 });
        expect(getRealtimeKeyAction({ code: 'KeyR' })).toEqual({ kind: 'card', section: 'utility', place: 1 });
        const labels = Object.values(REALTIME_CARD_KEY_LABELS).flat();
        expect(new Set(labels).size).toBe(labels.length);
    });

    it('keeps the walk keys when card keys are added', () => {
        for (const code of ['KeyW', 'KeyA', 'KeyS', 'KeyD']) {
            expect(getRealtimeKeyAction({ code })?.kind).toBe('steer');
        }
    });

    it('leaves modified keys to the browser', () => {
        expect(getRealtimeKeyAction({ code: 'KeyR', ctrlKey: true })).toBeNull();
        expect(getRealtimeKeyAction({ code: 'KeyW', metaKey: true })).toBeNull();
        expect(getRealtimeKeyAction({ code: 'Digit1', altKey: true })).toBeNull();
    });
});

describe('RealtimeInputController', () => {
    const engines: GameEngine[] = [];

    afterEach(() => {
        for (const engine of engines.splice(0)) engine.destroy();
    });

    const WEAPON: AbilitySource = { abilityId: DOUBLE_PUNCH, slot: 'weapon', itemId: null };

    function mount(abilities: string[] = [DOUBLE_PUNCH, SELF_CAST], abilitySources: AbilitySource[] = [WEAPON]) {
        const build = () => {
            const engine = buildTinyBattleEngine({
                gridW: 10,
                gridH: 8,
                localPlayerId: TINY_BATTLE_PLAYER_ID,
            });
            const unit = spawnTinyPlayerUnit(engine, {
                playerId: TINY_BATTLE_PLAYER_ID,
                x: 2.5 * CELL_SIZE,
                y: 4.5 * CELL_SIZE,
                abilities,
            });
            unit.abilitySources = abilitySources;
            engines.push(engine);
            return { engine, unit };
        };
        const world = build();
        const camera = new Camera(800, 600, world.engine.getWorldWidth(), world.engine.getWorldHeight());
        const sent: RealtimeInput[] = [];
        const state = { engine: world.engine, pauses: 0, timeMs: 0 };
        const controller = new RealtimeInputController({
            getEngine: () => state.engine,
            camera,
            renderer: {} as GameRenderer,
            session: {} as PlayerInteractionSession,
            playerId: TINY_BATTLE_PLAYER_ID,
            net: {
                sendInput: (input) => sent.push(input),
                togglePause: () => state.pauses++,
            },
            now: () => state.timeMs,
        });
        const down = (code: string, extra: { repeat?: boolean; target?: unknown } = {}) =>
            controller.onKeyDown({ code, ...extra });
        const up = (code: string) => controller.onKeyUp({ code });
        const screenOf = (x: number, y: number) => camera.worldToScreen(x, y);
        const click = (x: number, y: number) => {
            const p = screenOf(x, y);
            controller.onCanvasClick(p.x, p.y);
        };
        const rightClick = (x: number, y: number, previewOnly = false) => {
            const p = screenOf(x, y);
            controller.onCanvasRightClick(p.x, p.y, false, false, previewOnly);
        };
        return { controller, sent, state, unit: world.unit, build, down, up, click, rightClick };
    }

    it('sends steer only when the direction changes, and opposite keys cancel out', () => {
        const { sent, unit, down, up } = mount();
        down('KeyW');
        down('KeyW', { repeat: true });
        down('KeyD');
        down('KeyS');
        down('KeyA');
        up('KeyS');
        up('KeyW');
        up('KeyA');
        up('KeyD');
        expect(sent.map((i) => (i.kind === 'steer' ? i.dir : i))).toEqual([
            { x: 0, y: -1 },
            { x: 1, y: -1 },
            { x: 1, y: 0 },
            null, // W+S and A+D
            { x: 0, y: -1 }, // S up
            null, // W up, A+D left
            { x: 1, y: 0 }, // A up
            null,
        ]);
        expect(sent.every((i) => i.kind === 'steer' && i.unitId === unit.id)).toBe(true);
    });

    it('releases the walk keys on blur and ignores keys typed into a text field', () => {
        const { controller, sent, down } = mount();
        down('KeyD', { target: { tagName: 'INPUT' } });
        expect(sent).toEqual([]);

        const win = new EventTarget();
        const doc = new EventTarget();
        controller.attach(win as unknown as Window, doc as unknown as Document);
        down('KeyD');
        win.dispatchEvent(new Event('blur'));
        expect(sent[sent.length - 1]).toMatchObject({ kind: 'steer', dir: null });
    });

    it('says the held direction again after the engine is replaced, and keeps the selected card', () => {
        const { controller, sent, state, build, down } = mount();
        down('KeyQ');
        down('KeyD');
        state.engine = build().engine;
        sent.length = 0;
        controller.handleEngineReplaced();
        expect(sent).toMatchObject([{ kind: 'steer', dir: { x: 1, y: 0 } }]);
        expect(controller.getUiState().selectedCardIndex).toBe(0);
        expect(controller.getTargetingState().selectedAbility?.id).toBe(DOUBLE_PUNCH);
    });

    it('toggles pause with Space', () => {
        const { state, down } = mount();
        down('Space');
        down('Space', { repeat: true });
        expect(state.pauses).toBe(1);
    });

    it('selects a card by key and puts it away with the same key or Esc', () => {
        const { controller, sent, unit, down } = mount();
        down('Digit1');
        expect(controller.getTargetingState()).toMatchObject({ previewOrderUnitId: unit.id });
        expect(controller.getUiState().selectedCardIndex).toBe(1);
        down('Digit1');
        expect(controller.getUiState().selectedCardIndex).toBeNull();
        down('KeyQ');
        down('Escape');
        expect(controller.getUiState().selectedCardIndex).toBeNull();
        expect(sent).toEqual([]);
        down('Escape');
        expect(sent).toEqual([{ kind: 'cancelCast', unitId: unit.id }]);
    });

    it('finds the card of a key by its section, wherever it is in the hand', () => {
        const { controller, down } = mount([SELF_CAST, DOUBLE_PUNCH, PUNCH], [
            WEAPON,
            { abilityId: PUNCH, slot: 'utility', itemId: null },
        ]);
        const pressed = (code: string) => {
            down(code);
            return controller.getTargetingState().selectedAbility?.id;
        };
        expect(pressed('KeyQ')).toBe(DOUBLE_PUNCH);
        expect(pressed('Digit1')).toBe(SELF_CAST);
        expect(pressed('KeyE')).toBe(PUNCH);
        // No second item: the key does nothing.
        expect(pressed('KeyR')).toBe(PUNCH);
        expect(controller.getUiState().selectedCardIndex).toBe(2);
    });

    it('waits for a left click on an ability with no target, then keeps the card selected', () => {
        const { controller, sent, unit, down, click } = mount();
        down('Digit1');
        expect(sent).toEqual([]);
        click(unit.x + 40, unit.y);
        click(unit.x + 40, unit.y);
        expect(sent).toHaveLength(2);
        expect(sent[0]).toMatchObject({ kind: 'cast', unitId: unit.id, abilityId: SELF_CAST, targets: [] });
        expect(controller.getUiState().selectedCardIndex).toBe(1);
    });

    it('collects every pick before sending one cast, and Esc drops the picks first', () => {
        const { controller, sent, unit, down, click } = mount();
        down('KeyQ');
        click(unit.x + 20, unit.y);
        expect(controller.getUiState().currentTargets).toHaveLength(1);
        down('Escape');
        expect(controller.getUiState()).toMatchObject({ selectedCardIndex: 0, currentTargets: [] });

        click(unit.x + 20, unit.y);
        expect(sent).toEqual([]);
        click(unit.x, unit.y + 20);
        expect(sent).toHaveLength(1);
        const cast = sent[0]!;
        expect(cast.kind === 'cast' && cast.abilityId).toBe(DOUBLE_PUNCH);
        expect(cast.kind === 'cast' && cast.targets).toHaveLength(2);
        expect(cast.kind === 'cast' && Object.keys(cast.targetsByLabel ?? {})).toEqual(['Target 1', 'Target 2']);
        expect(controller.getUiState()).toMatchObject({ selectedCardIndex: 0, currentTargets: [] });
    });

    it('sends a move on right click, but not while a walk key is held', () => {
        const { sent, unit, down, up, rightClick } = mount();
        rightClick(unit.x + 100, unit.y);
        expect(sent).toHaveLength(1);
        expect(sent[0]).toMatchObject({ kind: 'moveTo', unitId: unit.id });
        down('KeyW');
        sent.length = 0;
        rightClick(unit.x + 100, unit.y);
        expect(sent).toEqual([]);
        up('KeyW');
    });

    it('names the clicked unit as the move target', () => {
        const { sent, state, unit, rightClick } = mount();
        const other = spawnTinyPlayerUnit(state.engine, {
            playerId: 'other_player',
            x: unit.x + 120,
            y: unit.y,
            abilities: [],
        });
        rightClick(other.x, other.y);
        expect(sent[0]).toMatchObject({ kind: 'moveTo', targetUnitId: other.id });
    });

    it('sends at most 10 move updates a second while the button is dragged', () => {
        const { sent, state, unit, rightClick } = mount();
        // BattleCanvas repeats about every 60 ms.
        for (let step = 0; step < 17; step++) {
            state.timeMs = step * 60;
            rightClick(unit.x + 40 + step * 5, unit.y, true);
        }
        expect(sent.length).toBeGreaterThan(1);
        expect(sent.length).toBeLessThanOrEqual(10);
    });

    it('tells subscribers when the selection changes', () => {
        const { controller, down } = mount();
        let calls = 0;
        const unsubscribe = controller.subscribe(() => calls++);
        down('KeyQ');
        expect(calls).toBe(1);
        unsubscribe();
        down('KeyQ');
        expect(calls).toBe(1);
    });
});
