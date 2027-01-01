/**
 * TriggerManager — runs mission `TriggerDef`s each sim tick: detects events, checks conditions,
 * and executes actions through a host (LevelEventManager supplies spawning and messaging).
 *
 * State (fire counts, enable overrides, who is inside each region) is plain data and round-trips
 * through `toJSON` / `restoreFromJSON` inside the level-event checkpoint fields.
 */

import { swapUnitPositions } from '../../abilities/CastBehaviours/SwapPlacesBehaviour';
import { CELL_SIZE } from '../../terrain/TerrainGrid';
import type { TerrainType } from '../../terrain/TerrainType';
import type { EngineContext } from '../EngineContext';
import { FIXED_DT } from '../gameConstants';
import type { Unit } from '../units/Unit';
import { Effect } from '../effects/Effect';
import { LIGHT_WAVE_EFFECT_TYPE } from '../effect_defs/dayLightEffects';
import { createEchoEffects } from '../effect_defs/echoEffects';
import { createSpeechEffects } from '../effect_defs/speechEffects';
import { pushDarkEdge } from '../directors/nightfall/nightfallOps';
import { isDarkCreatureCharacterId } from '../units/unit_defs/unitDef';
import type { EnemySpawnDef, SpawnWaveEntry } from '../../storylines/types';
import { evaluateTriggerCondition, type MissionConditionContext } from './missionConditions';
import { getBattleVariable, setBattleVariable } from '../battleVariables';
import type {
    TriggerAction,
    TriggerActionExtinguishSpecialTiles,
    TriggerActionLightWave,
    TriggerActionPlayEcho,
    TriggerActionSpawnWave,
    TriggerActionSpeak,
    TriggerActionSwapUnits,
    TriggerActionWakeSpecialTiles,
    TriggerDef,
    TriggerEvent,
    TriggerRegion,
    TriggerUnitFilter,
} from './triggerTypes';

/** What actions need from the engine. */
export interface TriggerActionHost {
    spawnWave(spawns: SpawnWaveEntry[], extraEnemySpawns: EnemySpawnDef[] | undefined): void;
    emitMessage(text: string, npcId?: string): void;
    revealObjectives(ids: readonly string[]): void;
    /** Show a visual effect (render-only). */
    addEffect(effect: Effect): void;
    /** Kill a unit outright (no damage roll; shields and armour do not apply). */
    killUnit(unit: Unit): void;
    /** End the battle in victory with this mission result. */
    declareVictory(missionResult: string): void;
    /** Wake a dormant special tile for good (see `wakeSpecialTile`). */
    wakeSpecialTile(tileId: string): void;
    /** Light a dormant special tile or put it out again without waking it (one step of a flicker). */
    setSpecialTileFlickerLit(tileId: string, lit: boolean): void;
    /**
     * Put a special tile out for good: back to dormant, activation progress cleared. With `lock`, also
     * `activationLocked`, so proximity can never relight it.
     */
    extinguishSpecialTile(tileId: string, lock: boolean): void;
    /** Lock a special tile against proximity activation (`activationLocked`), clearing any progress ring. */
    lockSpecialTileActivation(tileId: string): void;
    /** Repaint floor cells, blocked ground included. Optional, like `startTimeStop`, for bare test hosts. */
    paintTerrain?(cells: readonly { col: number; row: number }[], terrain: TerrainType): void;
    /** Stop time for `seconds` of tick time with nobody exempt. */
    startTimeStop?(seconds: number): void;
}

/**
 * How a tile flickers on (`wakeSpecialTiles` with `flickerSeconds`): seconds after its turn starts, and whether it
 * is lit then. The last step wakes it for good; the step before it is dark, so the wake is a real dormant-to-awake
 * change and `special_tile_activated` fires.
 */
export const TILE_FLICKER_PATTERN: readonly { atSeconds: number; lit: boolean }[] = [
    { atSeconds: 0, lit: true },
    { atSeconds: 0.08, lit: false },
    { atSeconds: 0.16, lit: true },
    { atSeconds: 0.28, lit: false },
    { atSeconds: 0.4, lit: true },
];

/**
 * How a tile flickers off (`extinguishSpecialTiles` with `flickerSeconds`): `TILE_FLICKER_PATTERN` played backwards
 * in time with light and dark swapped, so a lit tile stutters dark, lit, dark, lit and ends dark. The last step puts
 * it out for good.
 */
export const TILE_EXTINGUISH_PATTERN: readonly { atSeconds: number; lit: boolean }[] = (() => {
    const last = TILE_FLICKER_PATTERN[TILE_FLICKER_PATTERN.length - 1]!.atSeconds;
    return [...TILE_FLICKER_PATTERN].reverse().map((step) => ({ atSeconds: last - step.atSeconds, lit: !step.lit }));
})();

/** One step of a scheduled tile flicker. Plain data: serialized with the trigger state. */
export interface PendingTileFlicker {
    tileId: string;
    at: number;
    lit: boolean;
    /** The last step: wake the tile for good (`kind: 'wake'`) or put it out for good (`kind: 'extinguish'`). */
    final: boolean;
    /** What the final step does. Missing means `'wake'` (checkpoints from before extinguishing existed). */
    kind?: 'wake' | 'extinguish';
    /** `extinguish` only: the final step also locks the tile against proximity activation. */
    lock?: boolean;
}

/** A scheduled trade of two units' places (`swapUnits`). Plain data: serialized with the trigger state. */
export interface PendingUnitSwap {
    unitId: string;
    withUnitId: string;
    /** Sim tick the trade happens on. Ticks, so it runs through a Time Stop. */
    atTick: number;
}

/** Rings on both spots of a trade. */
const SWAP_PULSE_COLORS: readonly number[] = [0xffffff, 0xcfe8ff, 0x9fb8e8];
const SWAP_PULSE_SECONDS = 0.45;

type RectRegion = Extract<TriggerRegion, { type: 'rect' }>;

function tileInRect(tile: { col: number; row: number }, region: RectRegion | undefined): boolean {
    return !region || (tile.col >= region.col && tile.col < region.col + region.width
        && tile.row >= region.row && tile.row < region.row + region.height);
}

/** A fixed pseudo-random rank for a cell, so tiles flicker on in a scattered but deterministic order. */
function cellScatterRank(col: number, row: number): number {
    let h = (Math.imul(col, 73856093) ^ Math.imul(row, 19349663)) >>> 0;
    h = Math.imul(h ^ (h >>> 13), 0x5bd1e995) >>> 0;
    return (h ^ (h >>> 15)) >>> 0;
}

/** A light wave in flight (from a `lightWave` action). Plain data: serialized with the trigger state. */
export interface ActiveLightWave {
    origins: { x: number; y: number }[];
    startTime: number;
    radiusPx: number;
    durationSeconds: number;
    destroysDarkCreatures: boolean;
}

/** Radius of a light wave's front `elapsed` seconds after release. */
export function lightWaveFrontRadius(wave: Pick<ActiveLightWave, 'radiusPx' | 'durationSeconds'>, elapsed: number): number {
    if (wave.durationSeconds <= 0) return wave.radiusPx;
    return wave.radiusPx * Math.min(1, Math.max(0, elapsed / wave.durationSeconds));
}

/** One occurrence of an event, with the unit that caused it (if any). */
interface TriggerFiring {
    triggeringUnit: Unit | null;
}

export interface SerializedTriggerState {
    fireCounts: Record<string, number>;
    enabledOverrides: Record<string, boolean>;
    /** `${triggerId}#${eventIndex}` -> unit ids inside that event's region at the last check. */
    insideUnitIds: Record<string, string[]>;
    /** Battle time each trigger first fired (for `triggerFired.afterSeconds`). */
    firedAt?: Record<string, number>;
    lightWaves?: ActiveLightWave[];
    tileFlickers?: PendingTileFlicker[];
    unitSwaps?: PendingUnitSwap[];
}

export function isUnitInRegion(unit: Pick<Unit, 'x' | 'y'>, region: TriggerRegion): boolean {
    if (region.type === 'circle') {
        const dx = unit.x - region.x;
        const dy = unit.y - region.y;
        return dx * dx + dy * dy <= region.radiusPx * region.radiusPx;
    }
    const col = Math.floor(unit.x / CELL_SIZE);
    const row = Math.floor(unit.y / CELL_SIZE);
    return col >= region.col && col < region.col + region.width && row >= region.row && row < region.row + region.height;
}

export function unitMatchesTriggerFilter(unit: Unit, filter: TriggerUnitFilter | undefined): boolean {
    if (!filter) return true;
    if (filter.owner === 'anyPlayer' && !unit.isPlayerControlled()) return false;
    if (filter.owner === 'ai' && unit.isPlayerControlled()) return false;
    if (filter.teamId !== undefined && unit.teamId !== filter.teamId) return false;
    if (filter.characterId !== undefined && unit.characterId !== filter.characterId) return false;
    if (filter.tag !== undefined && !unit.tags.includes(filter.tag)) return false;
    return true;
}

/** Rewrite spawn entries to appear around a unit (keeps each entry's own `inDarkness`). */
function spawnsNearUnit(spawns: SpawnWaveEntry[], unit: Unit, radiusTiles: number): SpawnWaveEntry[] {
    return spawns.map((entry) => ({
        ...entry,
        spawnBehaviour: 'anywhere',
        spawnTarget: { x: unit.x, y: unit.y, radius: radiusTiles },
    }));
}

/** The story pause reason of a `speak` that holds the battle. */
export const SPEECH_PAUSE_REASON = 'speech';

/** The least the manager reads; the rest of the engine is there in a battle and missing in bare tests. */
type TriggerContext = MissionConditionContext &
    Partial<Pick<EngineContext, 'gameTick' | 'timeManager' | 'startStoryPause' | 'storyPauseActive'>> & {
        readonly storyPauseEndsAt?: number | null;
    };

export class TriggerManager {
    private triggers: TriggerDef[] = [];
    private fireCounts: Record<string, number> = {};
    private enabledOverrides: Record<string, boolean> = {};
    private insideUnitIds: Record<string, Set<string>> = {};
    private firedAt: Record<string, number> = {};
    private lightWaves: ActiveLightWave[] = [];
    private tileFlickers: PendingTileFlicker[] = [];
    private unitSwaps: PendingUnitSwap[] = [];

    constructor(private readonly ctx: TriggerContext) {}

    /** Fresh battle: set definitions and clear all runtime state. */
    registerTriggers(triggers: TriggerDef[]): void {
        this.triggers = triggers;
        this.fireCounts = {};
        this.enabledOverrides = {};
        this.insideUnitIds = {};
        this.firedAt = {};
        this.lightWaves = [];
        this.tileFlickers = [];
        this.unitSwaps = [];
    }

    /** Checkpoint restore: set definitions, keep the restored runtime state. */
    setTriggers(triggers: TriggerDef[]): void {
        this.triggers = triggers;
    }

    /** The mission's trigger definitions (read-only). */
    getTriggers(): readonly TriggerDef[] {
        return this.triggers;
    }

    /** Whether the trigger has fired; with `afterSeconds`, at least that much battle time ago. */
    hasFired(triggerId: string, afterSeconds?: number): boolean {
        if ((this.fireCounts[triggerId] ?? 0) <= 0) return false;
        if (afterSeconds === undefined) return true;
        const at = this.firedAt[triggerId];
        return at !== undefined && this.now() - at >= afterSeconds;
    }

    private now(): number {
        return this.ctx.gameTime ?? 0;
    }

    isEnabled(trigger: TriggerDef): boolean {
        return this.enabledOverrides[trigger.id] ?? trigger.enabled !== false;
    }

    /** Detect events and run triggers. Call once per sim tick. */
    process(host: TriggerActionHost): void {
        for (const trigger of this.triggers) {
            const firings = this.collectFirings(trigger);
            for (const firing of firings) {
                if (!this.isEnabled(trigger)) break;
                if (trigger.fireOnce !== false && this.hasFired(trigger.id)) break;
                if (!this.conditionsHold(trigger)) continue;
                this.fireCounts[trigger.id] = (this.fireCounts[trigger.id] ?? 0) + 1;
                this.firedAt[trigger.id] ??= this.now();
                for (const action of trigger.actions) this.runAction(action, firing, host);
            }
        }
        this.advanceLightWaves(host);
        this.advanceTileFlickers(host);
        this.advanceUnitSwaps(host);
    }

    /**
     * Event occurrences this tick. Region membership is tracked even while a trigger is disabled
     * or spent, so a unit already standing inside never counts as entering later.
     */
    private collectFirings(trigger: TriggerDef): TriggerFiring[] {
        const firings: TriggerFiring[] = [];
        trigger.events.forEach((event, eventIndex) => {
            firings.push(...this.collectEventFirings(`${trigger.id}#${eventIndex}`, event));
        });
        return firings;
    }

    private collectEventFirings(key: string, event: TriggerEvent): TriggerFiring[] {
        switch (event.type) {
            case 'unitEntersRegion': {
                const previous = this.insideUnitIds[key] ?? new Set<string>();
                const current = new Set<string>();
                const firings: TriggerFiring[] = [];
                for (const unit of this.ctx.units) {
                    if (!unit.isAlive() || !unitMatchesTriggerFilter(unit, event.unit)) continue;
                    if (!isUnitInRegion(unit, event.region)) continue;
                    current.add(unit.id);
                    if (!previous.has(unit.id)) firings.push({ triggeringUnit: unit });
                }
                this.insideUnitIds[key] = current;
                return firings;
            }
            case 'everyTick':
                return [{ triggeringUnit: null }];
        }
    }

    private conditionsHold(trigger: TriggerDef): boolean {
        return (trigger.conditions ?? []).every((c) =>
            evaluateTriggerCondition(this.ctx, c, (id, afterSeconds) => this.hasFired(id, afterSeconds)),
        );
    }

    private runAction(action: TriggerAction, firing: TriggerFiring, host: TriggerActionHost): void {
        switch (action.type) {
            case 'spawnWave':
                host.spawnWave(this.resolveSpawns(action, firing), action.extraEnemySpawns);
                return;
            case 'message':
                host.emitMessage(action.text, action.npcId);
                return;
            case 'revealObjectives':
                host.revealObjectives(action.objectiveIds);
                return;
            case 'setTriggerEnabled':
                this.enabledOverrides[action.triggerId] = action.enabled;
                return;
            case 'setBattleVariable':
                setBattleVariable(this.ctx, action.variable, action.value);
                return;
            case 'addBattleVariable':
                setBattleVariable(this.ctx, action.variable, getBattleVariable(this.ctx, action.variable) + action.amount);
                return;
            case 'paintTerrain':
                host.paintTerrain?.(action.cells, action.terrain);
                return;
            case 'timeStop':
                host.startTimeStop?.(action.seconds);
                return;
            case 'pulse':
                host.addEffect(new Effect({
                    ...action.at,
                    duration: action.seconds,
                    effectType: 'Pulse',
                    effectData: { maxRadius: action.radiusPx, ...(action.colors ? { colors: [...action.colors] } : {}) },
                    pauseBehaviour: 'hold',
                }));
                return;
            case 'swapUnits':
                this.scheduleUnitSwaps(action);
                return;
            case 'playEcho':
                this.playEcho(action, host);
                return;
            case 'addUnitTag':
                for (const unit of this.ctx.units) {
                    if (!unit.isAlive() || !unitMatchesTriggerFilter(unit, action.units)) continue;
                    if (!unit.tags.includes(action.tag)) unit.tags = [...unit.tags, action.tag];
                }
                return;
            case 'lightWave':
                this.startLightWave(action, host);
                return;
            case 'wakeSpecialTiles':
                this.wakeSpecialTiles(action, host);
                return;
            case 'extinguishSpecialTiles':
                this.extinguishSpecialTiles(action, host);
                return;
            case 'speak':
                this.speak(action, host);
                return;
            case 'defeatUnits':
                // Listed first: what a death raises in its place is not part of it.
                for (const unit of this.ctx.units.filter((u) => u.isAlive() && u.characterId === action.characterId)) {
                    host.killUnit(unit);
                }
                return;
            case 'pushDarkEdge':
                // The op needs the battle's directors; without them (a bare test context) it does nothing.
                pushDarkEdge(this.ctx as unknown as EngineContext, action.tiles * CELL_SIZE, action.seconds);
                return;
            case 'victory':
                host.declareVictory(action.missionResult ?? 'victory');
                return;
        }
    }

    /** Standing tiles of `defId` inside `region` and in `groupId`, in the fixed scattered order flickers run in. */
    private matchSpecialTiles({ defId, region, groupId }: { defId: string; region?: RectRegion; groupId?: string }) {
        return (this.ctx.specialTiles ?? [])
            .filter((t) => t.defId === defId && t.hp > 0 && tileInRect(t, region)
                && (groupId === undefined || t.groupId === groupId))
            .sort((a, b) => cellScatterRank(a.col, a.row) - cellScatterRank(b.col, b.row) || a.col - b.col || a.row - b.row);
    }

    /** Ids of tiles with a pending flicker whose final step is `kind`. */
    private pendingFlickerIds(kind: 'wake' | 'extinguish'): Set<string> {
        return new Set(this.tileFlickers.filter((f) => (f.kind ?? 'wake') === kind).map((f) => f.tileId));
    }

    /** Drop every pending flicker step of these tiles (a newer wake / extinguish replaces it). */
    private cancelTileFlickers(tileIds: ReadonlySet<string>): void {
        if (tileIds.size === 0) return;
        this.tileFlickers = this.tileFlickers.filter((f) => !tileIds.has(f.tileId));
    }

    /**
     * Schedule each tile's flicker `pattern` (its turn spread evenly over `spread` seconds, in the given order),
     * then run the steps due now.
     */
    private scheduleTileFlickers(
        tileIds: readonly string[],
        spread: number,
        pattern: readonly { atSeconds: number; lit: boolean }[],
        final: Pick<PendingTileFlicker, 'kind' | 'lock'>,
        host: TriggerActionHost,
    ): void {
        const now = this.now();
        const last = pattern.length - 1;
        tileIds.forEach((tileId, i) => {
            const start = now + (tileIds.length > 1 ? (spread * i) / (tileIds.length - 1) : 0);
            pattern.forEach((step, j) => {
                this.tileFlickers.push({ tileId, at: start + step.atSeconds, lit: step.lit, final: j === last, ...final });
            });
        });
        // Steps due now run this tick.
        this.advanceTileFlickers(host);
    }

    private wakeSpecialTiles(action: TriggerActionWakeSpecialTiles, host: TriggerActionHost): void {
        // A tile still flickering off counts as dormant: the wake replaces its pending extinguish.
        const goingOut = this.pendingFlickerIds('extinguish');
        const tiles = this.matchSpecialTiles(action).filter((t) => t.dormant || goingOut.has(t.id));
        const ids = tiles.map((t) => t.id);
        this.cancelTileFlickers(new Set(ids.filter((id) => goingOut.has(id))));
        const spread = Math.max(0, action.flickerSeconds ?? 0);
        if (spread === 0) {
            for (const id of ids) host.wakeSpecialTile(id);
            return;
        }
        this.scheduleTileFlickers(ids, spread, TILE_FLICKER_PATTERN, {}, host);
    }

    private extinguishSpecialTiles(action: TriggerActionExtinguishSpecialTiles, host: TriggerActionHost): void {
        const lock = action.lock === true;
        const matched = this.matchSpecialTiles(action);
        // Lock first, so no tile can be relit by proximity while the flicker plays (dark steps leave it dormant).
        if (lock) for (const tile of matched) host.lockSpecialTileActivation(tile.id);
        // A tile still flickering on counts as awake: the extinguish replaces its pending wake.
        const comingOn = this.pendingFlickerIds('wake');
        const ids = matched.filter((t) => !t.dormant || comingOn.has(t.id)).map((t) => t.id);
        this.cancelTileFlickers(new Set(ids.filter((id) => comingOn.has(id))));
        const spread = Math.max(0, action.flickerSeconds ?? 0);
        if (spread === 0) {
            for (const id of ids) host.extinguishSpecialTile(id, lock);
            return;
        }
        this.scheduleTileFlickers(ids, spread, TILE_EXTINGUISH_PATTERN, { kind: 'extinguish', ...(lock ? { lock } : {}) }, host);
    }

    /** Runs every flicker step that is due, in time order; the last step of a tile wakes it or puts it out for good. */
    private advanceTileFlickers(host: TriggerActionHost): void {
        if (this.tileFlickers.length === 0) return;
        const now = this.now();
        const due = this.tileFlickers.filter((f) => f.at <= now + 1e-9).sort((a, b) => a.at - b.at);
        if (due.length === 0) return;
        this.tileFlickers = this.tileFlickers.filter((f) => f.at > now + 1e-9);
        for (const step of due) {
            if (!step.final) host.setSpecialTileFlickerLit(step.tileId, step.lit);
            else if (step.kind === 'extinguish') host.extinguishSpecialTile(step.tileId, step.lock === true);
            else host.wakeSpecialTile(step.tileId);
        }
    }

    /** Pair the two groups in engine order and schedule their trades. `process` runs the ones due now this tick. */
    private scheduleUnitSwaps(action: TriggerActionSwapUnits): void {
        const living = this.ctx.units.filter((u) => u.isAlive());
        const units = living.filter((u) => unitMatchesTriggerFilter(u, action.units));
        const partners = living.filter(
            (u) => !units.includes(u) && unitMatchesTriggerFilter(u, action.withUnits)
                && (!action.region || isUnitInRegion(u, action.region)),
        );
        const now = this.ctx.gameTick ?? 0;
        // The interval is seconds at normal speed: a slowed battle waits more ticks.
        const basePace = this.ctx.timeManager?.basePace ?? 1;
        const intervalTicks = Math.max(0, action.intervalSeconds) / FIXED_DT / basePace;
        const pairs = Math.min(units.length, partners.length);
        for (let i = 0; i < pairs; i++) {
            this.unitSwaps.push({
                unitId: units[i]!.id,
                withUnitId: partners[i]!.id,
                atTick: now + Math.round(intervalTicks * (i + 1)),
            });
        }
    }

    /** Trade the places of every pair that is due. A pair with a dead or missing member is dropped. */
    private advanceUnitSwaps(host: TriggerActionHost): void {
        if (this.unitSwaps.length === 0) return;
        const now = this.ctx.gameTick ?? 0;
        const due = this.unitSwaps.filter((s) => s.atTick <= now);
        if (due.length === 0) return;
        this.unitSwaps = this.unitSwaps.filter((s) => s.atTick > now);
        for (const swap of due) {
            const a = this.ctx.units.find((u) => u.id === swap.unitId);
            const b = this.ctx.units.find((u) => u.id === swap.withUnitId);
            if (!a?.isAlive() || !b?.isAlive()) continue;
            swapUnitPositions(a, b);
            for (const unit of [a, b]) {
                host.addEffect(new Effect({
                    x: unit.x,
                    y: unit.y,
                    duration: SWAP_PULSE_SECONDS,
                    effectType: 'Pulse',
                    effectData: { colors: [...SWAP_PULSE_COLORS] },
                }));
            }
        }
    }

    /** Show the lines over their speakers; with `holdBattle`, a story pause as long as all of them together. */
    private speak(action: TriggerActionSpeak, host: TriggerActionHost): void {
        const { effects, seconds } = createSpeechEffects(action.lines, (characterId) =>
            this.ctx.units.find((u) => u.characterId === characterId && u.isAlive()),
        );
        for (const effect of effects) host.addEffect(effect);
        if (!action.holdBattle || seconds <= 0) return;
        // Not a Time Stop, which is capped. A hold already running is never cut short.
        const left = this.ctx.storyPauseActive ? (this.ctx.storyPauseEndsAt ?? 0) - this.now() : 0;
        this.ctx.startStoryPause?.(SPEECH_PAUSE_REASON, Math.max(seconds, left));
    }

    private playEcho(action: TriggerActionPlayEcho, host: TriggerActionHost): void {
        const index = getBattleVariable(this.ctx, action.counterVariable);
        const echo = action.echoes[index];
        if (!echo) return;
        setBattleVariable(this.ctx, action.counterVariable, index + 1);
        host.startTimeStop?.(echo.seconds);
        for (const effect of createEchoEffects(echo, action.at)) host.addEffect(effect);
    }

    private startLightWave(action: TriggerActionLightWave, host: TriggerActionHost): void {
        const origins = (this.ctx.specialTiles ?? [])
            .filter((t) => t.defId === action.fromSpecialTiles && t.hp > 0)
            .map((t) => ({ x: t.col * CELL_SIZE + CELL_SIZE / 2, y: t.row * CELL_SIZE + CELL_SIZE / 2 }));
        if (origins.length === 0) return;
        this.lightWaves.push({
            origins,
            startTime: this.now(),
            radiusPx: action.radiusPx,
            durationSeconds: action.durationSeconds,
            destroysDarkCreatures: action.destroysDarkCreatures === true,
        });
        for (const origin of origins) {
            host.addEffect(new Effect({
                x: origin.x,
                y: origin.y,
                duration: action.durationSeconds,
                effectType: LIGHT_WAVE_EFFECT_TYPE,
                effectData: { maxRadius: action.radiusPx, ...(action.color !== undefined ? { color: action.color } : {}) },
            }));
        }
    }

    /** Grow each wave's front; dark creatures it has reached die. Finished waves are dropped. */
    private advanceLightWaves(host: TriggerActionHost): void {
        if (this.lightWaves.length === 0) return;
        const now = this.now();
        for (const wave of this.lightWaves) {
            if (!wave.destroysDarkCreatures) continue;
            const front = lightWaveFrontRadius(wave, now - wave.startTime);
            for (const unit of this.ctx.units) {
                if (!unit.isAlive() || !isDarkCreatureCharacterId(unit.characterId)) continue;
                const reach = front + (unit.radius ?? 0);
                const hit = wave.origins.some((o) => (unit.x - o.x) ** 2 + (unit.y - o.y) ** 2 <= reach * reach);
                if (hit) host.killUnit(unit);
            }
        }
        this.lightWaves = this.lightWaves.filter((w) => now - w.startTime < w.durationSeconds);
    }

    private resolveSpawns(action: TriggerActionSpawnWave, firing: TriggerFiring): SpawnWaveEntry[] {
        if (!action.nearTriggeringUnit || !firing.triggeringUnit) return action.spawns;
        return spawnsNearUnit(action.spawns, firing.triggeringUnit, action.nearTriggeringUnit.radiusTiles);
    }

    toJSON(): SerializedTriggerState {
        return {
            fireCounts: { ...this.fireCounts },
            enabledOverrides: { ...this.enabledOverrides },
            insideUnitIds: Object.fromEntries(
                Object.entries(this.insideUnitIds).map(([k, ids]) => [k, [...ids].sort()]),
            ),
            ...(Object.keys(this.firedAt).length > 0 ? { firedAt: { ...this.firedAt } } : {}),
            ...(this.lightWaves.length > 0
                ? { lightWaves: this.lightWaves.map((w) => ({ ...w, origins: w.origins.map((o) => ({ ...o })) })) }
                : {}),
            ...(this.tileFlickers.length > 0 ? { tileFlickers: this.tileFlickers.map((f) => ({ ...f })) } : {}),
            ...(this.unitSwaps.length > 0 ? { unitSwaps: this.unitSwaps.map((s) => ({ ...s })) } : {}),
        };
    }

    restoreFromJSON(data: SerializedTriggerState | undefined): void {
        this.fireCounts = { ...(data?.fireCounts ?? {}) };
        this.enabledOverrides = { ...(data?.enabledOverrides ?? {}) };
        this.insideUnitIds = Object.fromEntries(
            Object.entries(data?.insideUnitIds ?? {}).map(([k, ids]) => [k, new Set(ids)]),
        );
        this.firedAt = { ...(data?.firedAt ?? {}) };
        this.lightWaves = (data?.lightWaves ?? []).map((w) => ({ ...w, origins: w.origins.map((o) => ({ ...o })) }));
        this.tileFlickers = (data?.tileFlickers ?? []).map((f) => ({ ...f }));
        this.unitSwaps = (data?.unitSwaps ?? []).map((s) => ({ ...s }));
    }
}
