/**
 * Real time mode: turns keys and canvas clicks into `RealtimeInput`s. Takes the place of
 * `PlayerInteractionManager` on the real-time page; aiming reuses `AbilityTargetingTool`.
 * It only reads the engine: every change to the battle goes through `net.sendInput`.
 */
import type { AbilityStatic } from '../../abilities/Ability';
import { getAbility } from '../../abilities/AbilityRegistry';
import { handBySection, type AbilityBarSection } from '../../abilities/abilitySources';
import { resolveModeAbilityId, resolveSlotMode } from '../../abilities/resolveAbilityMode';
import type { BattleTargetingState } from '../../ui/pages/battlePhase/battlePhaseTargetingState';
import type { Camera } from '../Camera';
import type { GameEngine } from '../GameEngine';
import type { GameRenderer } from '../GameRenderer';
import type {
    IPlayerInteractionManager,
    PlayerInteractionContext,
    PlayerInteractionSession,
    PlayerInteractionUIState,
} from '../interaction/InteractionTool';
import { AbilityTargetingTool } from '../interaction/tools/AbilityTargetingTool';
import type { SteerAxis, SteerDirection } from '../realtime/realtimeTypes';
import type { RealtimeNet } from '../realtimenet/realtimeNetTypes';
import type { ResolvedTarget } from '../types';
import type { Unit } from '../units/Unit';
import { getRealtimeKeyAction, type WalkKey } from './realtimeKeymap';

/** Least time between move updates while the right button is held. */
const MOVE_DRAG_INTERVAL_MS = 100;
/** A held, motionless cursor re-sends only when the world point under it has moved this far. */
const MOVE_DRAG_MIN_DISTANCE = 2;
/** Same pick-up radius as the turn-based right-click pursuit (`DefaultTool`). */
const PURSUIT_HIT_RADIUS = 20;
/** Screen offset that is sure to invalidate the targeting tool's lock-on cache. */
const LOCK_ON_REFRESH_OFFSET_PX = 4096;

export interface RealtimeInputControllerOptions {
    getEngine: () => GameEngine | null;
    /** Pass a getter when the camera is rebuilt with the engine (every `BattleSession` snapshot load). */
    camera: Camera | (() => Camera | null);
    renderer: GameRenderer | (() => GameRenderer | null);
    session: PlayerInteractionSession;
    playerId: string;
    net: Pick<RealtimeNet, 'sendInput' | 'togglePause'>;
    /** Clock for the drag throttle, in ms. */
    now?: () => number;
}

export interface RealtimeInputUiState {
    selectedCardIndex: number | null;
    selectedAbility: AbilityStatic | null;
    /** Picks made so far for the selected card. */
    currentTargets: ResolvedTarget[];
    /** Modes picked on the card strips, by slot ability id. */
    abilityModeByAbilityId: Record<string, string>;
}

/** The parts of a DOM `KeyboardEvent` the controller reads. */
export interface RealtimeKeyEvent {
    code: string;
    repeat?: boolean;
    ctrlKey?: boolean;
    altKey?: boolean;
    metaKey?: boolean;
    target?: unknown;
    preventDefault?: () => void;
}

interface Selection {
    cardIndex: number;
    tool: AbilityTargetingTool;
}

function isTextField(target: unknown): boolean {
    const el = target as { tagName?: string; isContentEditable?: boolean } | null | undefined;
    if (!el) return false;
    return el.isContentEditable === true || el.tagName === 'INPUT' || el.tagName === 'TEXTAREA' || el.tagName === 'SELECT';
}

export class RealtimeInputController {
    private readonly heldWalkKeys = new Set<WalkKey>();
    /** The last `steer` sent; null when the unit was told to stop or nothing was sent. */
    private sentSteer: { unitId: string; dir: SteerDirection } | null = null;
    private lastMove: { atMs: number; x: number; y: number; targetUnitId?: string } | null = null;
    private selection: Selection | null = null;
    private currentTargets: ResolvedTarget[] = [];
    private abilityModes: Record<string, string> = {};
    private mouseScreen: { x: number; y: number } | null = null;
    private uiState: RealtimeInputUiState = this.buildUiState();
    private readonly listeners = new Set<() => void>();
    private detachListeners: (() => void) | null = null;

    /** For `BattleCanvas`'s `targetingStateRef`: fresh on every read, so the render loop never lags. */
    readonly targetingStateRef: { readonly current: BattleTargetingState };

    constructor(private readonly options: RealtimeInputControllerOptions) {
        const readTargetingState = (): BattleTargetingState => this.getTargetingState();
        this.targetingStateRef = {
            get current() {
                return readTargetingState();
            },
        };
    }

    // -------------------------------------------------------------------------
    // Lifetime

    /** Listen for keys, focus loss and tab hiding. Returns the detach function (also run by `destroy`). */
    attach(win: Window = window, doc: Document = document): () => void {
        this.detachListeners?.();
        const keyDown = (e: KeyboardEvent): void => this.onKeyDown(e);
        const keyUp = (e: KeyboardEvent): void => this.onKeyUp(e);
        const blur = (): void => this.releaseAllKeys();
        const visibility = (): void => {
            if (doc.visibilityState === 'hidden') this.releaseAllKeys();
        };
        win.addEventListener('keydown', keyDown);
        win.addEventListener('keyup', keyUp);
        win.addEventListener('blur', blur);
        doc.addEventListener('visibilitychange', visibility);
        this.detachListeners = () => {
            this.detachListeners = null;
            win.removeEventListener('keydown', keyDown);
            win.removeEventListener('keyup', keyUp);
            win.removeEventListener('blur', blur);
            doc.removeEventListener('visibilitychange', visibility);
        };
        return this.detachListeners;
    }

    destroy(): void {
        this.releaseAllKeys();
        this.detachListeners?.();
        this.listeners.clear();
    }

    /** After a new engine is loaded (rebase): the snapshot may not match the keys held now, so say them again. */
    handleEngineReplaced(): void {
        this.lastMove = null;
        const unit = this.getUnit();
        this.sentSteer = null;
        if (!unit) return;
        const dir = this.heldDirection();
        this.options.net.sendInput({ kind: 'steer', unitId: unit.id, dir });
        if (dir) this.sentSteer = { unitId: unit.id, dir };
    }

    // -------------------------------------------------------------------------
    // Keyboard

    onKeyDown(event: RealtimeKeyEvent): void {
        if (isTextField(event.target)) return;
        const action = getRealtimeKeyAction(event);
        if (!action) return;
        // Space would otherwise scroll the page or press a focused button.
        event.preventDefault?.();
        if (event.repeat) return;
        switch (action.kind) {
            case 'steer':
                this.heldWalkKeys.add(action.walk);
                this.sendSteer();
                break;
            case 'card':
                this.selectCardInSection(action.section, action.place);
                break;
            case 'pause':
                this.options.net.togglePause();
                break;
            case 'cancel':
                this.cancel();
                break;
        }
    }

    onKeyUp(event: RealtimeKeyEvent): void {
        // Only the code: a key released with Ctrl held, or inside a text field, is still released.
        const action = getRealtimeKeyAction({ code: event.code });
        if (action?.kind === 'pause' && !isTextField(event.target)) event.preventDefault?.();
        if (action?.kind !== 'steer') return;
        if (this.heldWalkKeys.delete(action.walk)) this.sendSteer();
    }

    releaseAllKeys(): void {
        if (this.heldWalkKeys.size === 0) return;
        this.heldWalkKeys.clear();
        this.sendSteer();
    }

    private heldDirection(): SteerDirection | null {
        const axis = (negative: WalkKey, positive: WalkKey): SteerAxis =>
            (Number(this.heldWalkKeys.has(positive)) - Number(this.heldWalkKeys.has(negative))) as SteerAxis;
        const dir = { x: axis('left', 'right'), y: axis('up', 'down') };
        return dir.x === 0 && dir.y === 0 ? null : dir;
    }

    private sendSteer(): void {
        const unit = this.getUnit();
        if (!unit) {
            this.sentSteer = null;
            return;
        }
        const dir = this.heldDirection();
        const sent = this.sentSteer?.unitId === unit.id ? this.sentSteer.dir : null;
        if (sent?.x === dir?.x && sent?.y === dir?.y) return;
        this.sentSteer = dir ? { unitId: unit.id, dir } : null;
        this.options.net.sendInput({ kind: 'steer', unitId: unit.id, dir });
    }

    // -------------------------------------------------------------------------
    // Cards

    private selectCardInSection(section: AbilityBarSection, place: number): void {
        const unit = this.getUnit();
        if (!unit) return;
        const index = handBySection(unit, this.getHand(unit).map((card) => card.slotAbilityId))[section][place];
        if (index !== undefined) this.selectCard(index);
    }

    /** Select the card at this place in the whole hand; the same card again puts it away. */
    selectCard(index: number): void {
        const unit = this.getUnit();
        if (!unit) return;
        const ability = this.getHand(unit)[index]?.ability;
        if (!ability) return;
        const same =
            this.selection?.cardIndex === index
            && this.selection.tool.ability.id === ability.id
            && this.selection.tool.casterUnitId === unit.id;
        this.setSelection(same ? null : { cardIndex: index, tool: new AbilityTargetingTool(ability, index, unit.id) });
    }

    /** Record a mode picked on a card's strip (`slotAbilityId` is the card's own id). */
    setAbilityMode(slotAbilityId: string, mode: string): void {
        if (this.abilityModes[slotAbilityId] === mode) return;
        this.abilityModes = { ...this.abilityModes, [slotAbilityId]: mode };
        this.emit();
    }

    /** Esc: drop the picks made so far, else put the card away, else drop a buffered cast. */
    cancel(): void {
        if (this.selection) {
            if (this.currentTargets.length > 0) this.resetPicks();
            else this.setSelection(null);
            return;
        }
        const unit = this.getUnit();
        if (unit) this.options.net.sendInput({ kind: 'cancelCast', unitId: unit.id });
    }

    /** The cards of the bottom bar in the hand's order (same filtering as `useAbilityHand`), with the ability each shows. */
    private getHand(unit: Unit): { slotAbilityId: string; ability: AbilityStatic }[] {
        const hand: { slotAbilityId: string; ability: AbilityStatic }[] = [];
        for (const slotId of unit.abilities) {
            if (unit.abilityRuntime[slotId]?.active === false) continue;
            const slotAbility = getAbility(slotId);
            if (!slotAbility) continue;
            const mode = slotAbility.abilityModes
                ? resolveSlotMode(unit, slotAbility, this.abilityModes[slotId])
                : undefined;
            const ability = getAbility(resolveModeAbilityId(slotAbility, mode)) ?? slotAbility;
            if (!(unit.abilityRuntime[ability.id] ?? unit.abilityRuntime[slotId])) continue;
            hand.push({ slotAbilityId: slotId, ability });
        }
        return hand;
    }

    private castMode(unit: Unit, ability: AbilityStatic): string | undefined {
        const picked = this.abilityModes[ability.id];
        return ability.abilityModes ? resolveSlotMode(unit, ability, picked) : picked;
    }

    /**
     * Keep the selection on what its card now shows (the hand or a mode fallback can change it). Kept
     * as is while there is no live unit, e.g. while a rebase replaces the engine.
     */
    private syncSelection(deferNotify = false): void {
        const selection = this.selection;
        const unit = this.getUnit();
        if (!selection || !unit) return;
        const ability = this.getHand(unit)[selection.cardIndex]?.ability;
        if (ability?.id === selection.tool.ability.id && unit.id === selection.tool.casterUnitId) return;
        this.setSelection(
            ability
                ? { cardIndex: selection.cardIndex, tool: new AbilityTargetingTool(ability, selection.cardIndex, unit.id) }
                : null,
            deferNotify,
        );
    }

    private setSelection(selection: Selection | null, deferNotify = false): void {
        this.selection?.tool.onDeactivate();
        this.selection = selection;
        this.currentTargets = [];
        this.emit(deferNotify);
    }

    private resetPicks(): void {
        this.selection?.tool.onDeactivate();
        this.currentTargets = [];
        this.emit();
    }

    // -------------------------------------------------------------------------
    // Canvas

    onCanvasClick(screenX: number, screenY: number): void {
        this.mouseScreen = { x: screenX, y: screenY };
        this.syncSelection();
        const ctx = this.getContext();
        const tool = this.selection?.tool;
        if (!ctx || !tool || this.getUnit()?.id !== tool.casterUnitId) return;
        const manager = this.createToolManager(ctx, tool);
        // Units walk under a motionless cursor, and the tool only recomputes its lock-on when the cursor
        // moves: move it away and back so the click hits what is there now.
        tool.onCanvasMouseMove(screenX + LOCK_ON_REFRESH_OFFSET_PX, screenY, ctx, manager);
        tool.onCanvasMouseMove(screenX, screenY, ctx, manager);
        tool.onCanvasClick(screenX, screenY, ctx, manager);
    }

    onCanvasMouseMove(screenX: number, screenY: number): void {
        this.mouseScreen = { x: screenX, y: screenY };
        this.syncSelection();
        const ctx = this.getContext();
        const tool = this.selection?.tool;
        if (!ctx || !tool) return;
        tool.onCanvasMouseMove(screenX, screenY, ctx, this.createToolManager(ctx, tool));
    }

    /** Set a move target. `previewOnly` marks the repeats while the button is held. */
    onCanvasRightClick(
        screenX: number,
        screenY: number,
        _shiftKey = false,
        _ctrlKey = false,
        previewOnly = false,
    ): void {
        if (this.heldWalkKeys.size > 0) return;
        const engine = this.getEngine();
        const camera = this.getCamera();
        const unit = this.getUnit();
        if (!engine || !camera || !unit) return;
        const atMs = (this.options.now ?? (() => performance.now()))();
        if (previewOnly && this.lastMove && atMs - this.lastMove.atMs < MOVE_DRAG_INTERVAL_MS) return;

        const world = camera.screenToWorld(screenX, screenY);
        const x = Math.max(0, Math.min(world.x, engine.getWorldWidth()));
        const y = Math.max(0, Math.min(world.y, engine.getWorldHeight()));
        const targetUnitId = engine.units.find(
            (u) => u.id !== unit.id && u.isAlive() && Math.hypot(u.x - x, u.y - y) <= PURSUIT_HIT_RADIUS,
        )?.id;
        const last = this.lastMove;
        if (
            previewOnly
            && last
            && last.targetUnitId === targetUnitId
            && (targetUnitId !== undefined || Math.hypot(last.x - x, last.y - y) < MOVE_DRAG_MIN_DISTANCE)
        ) {
            return;
        }
        this.lastMove = { atMs, x, y, targetUnitId };
        this.options.net.sendInput({
            kind: 'moveTo',
            unitId: unit.id,
            at: { x, y },
            ...(targetUnitId !== undefined ? { targetUnitId } : {}),
        });
    }

    // -------------------------------------------------------------------------
    // State for the canvas and HUD

    getTargetingState(): BattleTargetingState {
        // Read from render code too, so listeners are told after it returns.
        this.syncSelection(true);
        const camera = this.getCamera();
        const mouseWorld =
            camera && this.mouseScreen ? camera.screenToWorld(this.mouseScreen.x, this.mouseScreen.y) : { x: 0, y: 0 };
        const unit = this.getUnit();
        const tool = this.selection?.tool;
        const aiming = !!tool && unit?.id === tool.casterUnitId;
        const abilityMode = aiming ? this.castMode(unit, tool.ability) : undefined;
        return {
            selectedAbility: aiming ? tool.ability : null,
            currentTargets: aiming ? this.currentTargets : [],
            mouseWorld,
            // No pause plane in real time: the previews take the caster from `previewOrderUnitId`.
            waitingForOrders: null,
            previewOrderUnitId: aiming ? tool.casterUnitId : null,
            nonconfirmedOrder: null,
            ...(abilityMode !== undefined ? { abilityMode } : {}),
        };
    }

    /** The same object until something changes (safe for `useSyncExternalStore`). */
    getUiState(): RealtimeInputUiState {
        return this.uiState;
    }

    subscribe(listener: () => void): () => void {
        this.listeners.add(listener);
        return () => {
            this.listeners.delete(listener);
        };
    }

    private buildUiState(): RealtimeInputUiState {
        return {
            selectedCardIndex: this.selection?.cardIndex ?? null,
            selectedAbility: this.selection?.tool.ability ?? null,
            currentTargets: this.currentTargets,
            abilityModeByAbilityId: this.abilityModes,
        };
    }

    private emit(deferNotify = false): void {
        this.uiState = this.buildUiState();
        const notify = (): void => {
            for (const listener of this.listeners) listener();
        };
        if (deferNotify) queueMicrotask(notify);
        else notify();
    }

    // -------------------------------------------------------------------------
    // Engine access and the targeting tool's host

    private getEngine(): GameEngine | null {
        return this.options.getEngine();
    }

    private getCamera(): Camera | null {
        const { camera } = this.options;
        return typeof camera === 'function' ? camera() : camera;
    }

    private getUnit(): Unit | null {
        return this.getEngine()?.getLocalPlayerUnit() ?? null;
    }

    private getContext(): PlayerInteractionContext | null {
        const { renderer: source, session, playerId } = this.options;
        const engine = this.getEngine();
        const camera = this.getCamera();
        const renderer = typeof source === 'function' ? source() : source;
        if (!engine || !camera || !renderer) return null;
        return { engine, camera, renderer, session, playerId };
    }

    /** What `AbilityTargetingTool` sees as its manager: a finished order is a `cast`, and the card stays. */
    private createToolManager(ctx: PlayerInteractionContext, tool: AbilityTargetingTool): IPlayerInteractionManager {
        return {
            canUseOrderUi: true,
            waitingForOrders: null,
            adminTargetPick: null,
            submitOrder: (abilityId, targets, targetsByLabel) => {
                const unit = ctx.engine.getUnit(tool.casterUnitId);
                if (!unit) return;
                const abilityMode = this.castMode(unit, tool.ability);
                this.options.net.sendInput({
                    kind: 'cast',
                    unitId: unit.id,
                    abilityId,
                    targets: [...targets],
                    ...(abilityMode !== undefined ? { abilityMode } : {}),
                    ...(targetsByLabel && Object.keys(targetsByLabel).length > 0
                        ? { targetsByLabel: { ...targetsByLabel } }
                        : {}),
                });
            },
            // The tool is done with this cast: clear its picks and leave the card armed.
            deactivateTool: () => this.resetPicks(),
            setCurrentTargets: (targets) => {
                this.currentTargets = targets;
                this.emit();
            },
            getUIState: (): PlayerInteractionUIState => ({
                selectedAbility: tool.ability,
                selectedCardIndex: tool.cardIndex,
                nonconfirmedOrder: null,
                currentTargets: this.currentTargets,
                mouseWorld: this.getTargetingState().mouseWorld,
                previewOrderUnitId: tool.casterUnitId,
                selectedTile: null,
                tileInspectSeq: 0,
            }),
            updateNonconfirmedMovement: () => {},
            setAdminTargetPick: () => {},
            clearAdminTargetPick: () => {},
        };
    }
}
