/**
 * Read-only summary of what a mission spawns and when, for the Mission Overview popover.
 *
 * Reads the mission's level events and triggers (plain data) and groups spawns into: the starting
 * enemies, one-shot waves by round, continuous spawns, and gated / triggered spawns. Each group sums
 * HP (with player-count scaling, like `LevelEventManager`) and estimated damage per round
 * (`abilityDamagePerRound.ts`). Non-spawn triggered effects are listed as text.
 */
import { estimateUnitDamagePerRound } from '../../abilities/abilityDamagePerRound';
import { enemyHealthMultiplierFor } from '../../game/units/enemyHealthScaling';
import { ROUND_DURATION } from '../../game/gameConstants';
import type { TeamId } from '../../game/teams';
import type { SpokenLine, TriggerDef, TriggerRegion, TriggerUnitFilter } from '../../game/triggers/triggerTypes';
import { getBaseSpawnDefs, getUnitDefEntry, resolveEnemySpawnStats, type UnitDefId } from '../../game/units/unit_defs/unitDef';
import { CELL_SIZE } from '../../terrain/TerrainGrid';
import { TERRAIN_PROPERTIES } from '../../terrain/TerrainType';
import type { EnemySpawnDef, LevelEvent, MissionBattleConfig, SpawnWaveEntry } from '../types';

/** One authoring spawn the overview can drop onto the preview map (raw counts, not the per-round rate). */
export interface MissionSpawnPlacement {
    spawns: SpawnWaveEntry[];
    extraEnemySpawns?: EnemySpawnDef[];
    /**
     * When set, entries are placed around the preview player. That player stands in for the unit
     * that would have entered the region (`spawnWave.nearTriggeringUnit` on a trigger).
     */
    nearUnitRadiusTiles?: number;
}

export type SpawnGroupKind = 'start' | 'round' | 'continuous' | 'triggered';

export interface SpawnSummaryUnit {
    characterId: string;
    name: string;
    teamId: TeamId;
    /** Units spawned. Continuous spawns give a per-round rate, so this can be fractional. */
    count: number;
    hpEach: number;
    stackSize: number;
    /** Estimated damage per round for one unit; `null` when its abilities do not report damage. */
    damagePerRoundEach: number | null;
}

export interface SpawnSummaryGroup {
    key: string;
    kind: SpawnGroupKind;
    /** Short heading, e.g. "Round 3" or "Every 0.5 rounds". */
    label: string;
    /** Extra detail: trigger, gate, window, or round timing. */
    detail?: string;
    /** First round the group can spawn in (round groups; undefined when it depends on a trigger). */
    round?: number;
    units: SpawnSummaryUnit[];
    /** Sums over enemy-team units only. Continuous groups sum one round of spawns. */
    totalHp: number;
    totalDamagePerRound: number;
    /** Enemy units counted whose damage is unknown. */
    unknownDamageCount: number;
    /**
     * Concrete spawns behind this row. The overview's Spawn button places these on the preview map.
     * Empty for the starting row (those units are already on the map).
     */
    placements: MissionSpawnPlacement[];
}

export interface MissionSpawnSummary {
    starting: SpawnSummaryGroup;
    rounds: SpawnSummaryGroup[];
    continuous: SpawnSummaryGroup[];
    triggered: SpawnSummaryGroup[];
    /** Triggered non-spawn effects (messages, objective reveals, tile changes, world modifiers). */
    otherEffects: string[];
}

/** A unit already on the map at tick 0 (from the preview engine), with base HP before player scaling. */
export interface StartingUnitInput {
    characterId: string;
    name: string;
    teamId: TeamId;
    baseHp: number;
    stackSize: number;
    abilities: readonly string[];
}

type MissionSpawnSource = Pick<MissionBattleConfig, 'levelEvents' | 'triggers' | 'battleObjectives'>;

const BASE_SPAWN_DEFS = getBaseSpawnDefs();

export function unitName(characterId: string, fallback?: string): string {
    return fallback ?? getUnitDefEntry(characterId as UnitDefId)?.displayName ?? characterId;
}

function fromWaveEntry(entry: SpawnWaveEntry, countScale: number, playerCount: number): SpawnSummaryUnit | null {
    const base = BASE_SPAWN_DEFS[entry.characterId];
    if (!base) return null;
    const stats = resolveEnemySpawnStats({ ...base, ...entry });
    return {
        characterId: entry.characterId,
        name: unitName(entry.characterId, entry.name ?? base.name),
        teamId: base.teamId,
        count: Math.max(0, entry.spawnCount ?? 1) * countScale,
        hpEach: Math.round(stats.hp * (base.teamId === 'enemy' ? enemyHealthMultiplierFor(entry.characterId, playerCount) : 1)),
        stackSize: stats.stackSize,
        damagePerRoundEach: estimateUnitDamagePerRound(base.abilities, stats.stackSize),
    };
}

function fromEnemySpawnDef(def: EnemySpawnDef, playerCount: number): SpawnSummaryUnit {
    const stats = resolveEnemySpawnStats(def);
    return {
        characterId: def.characterId,
        name: unitName(def.characterId, def.name),
        teamId: def.teamId,
        count: 1,
        hpEach: Math.round(stats.hp * (def.teamId === 'enemy' ? enemyHealthMultiplierFor(def.characterId, playerCount) : 1)),
        stackSize: stats.stackSize,
        damagePerRoundEach: estimateUnitDamagePerRound(def.abilities, stats.stackSize),
    };
}

/** Merges rows of the same unit, team, HP and stack size. */
function mergeUnits(units: SpawnSummaryUnit[]): SpawnSummaryUnit[] {
    const byKey = new Map<string, SpawnSummaryUnit>();
    for (const u of units) {
        const key = `${u.characterId}|${u.name}|${u.teamId}|${u.hpEach}|${u.stackSize}`;
        const existing = byKey.get(key);
        if (existing) existing.count += u.count;
        else byKey.set(key, { ...u });
    }
    return [...byKey.values()];
}

function placementOf(spawns: SpawnWaveEntry[], extra?: EnemySpawnDef[], nearUnitRadiusTiles?: number): MissionSpawnPlacement {
    const placement: MissionSpawnPlacement = extra && extra.length > 0 ? { spawns, extraEnemySpawns: extra } : { spawns };
    if (nearUnitRadiusTiles != null) placement.nearUnitRadiusTiles = nearUnitRadiusTiles;
    return placement;
}

function makeGroup(
    key: string,
    kind: SpawnGroupKind,
    label: string,
    units: SpawnSummaryUnit[],
    extra: { detail?: string; round?: number; placements?: MissionSpawnPlacement[] } = {},
): SpawnSummaryGroup {
    const merged = mergeUnits(units);
    let totalHp = 0;
    let totalDamagePerRound = 0;
    let unknownDamageCount = 0;
    for (const u of merged) {
        if (u.teamId !== 'enemy') continue;
        totalHp += u.hpEach * u.count;
        if (u.damagePerRoundEach == null) unknownDamageCount += u.count;
        else totalDamagePerRound += u.damagePerRoundEach * u.count;
    }
    return {
        key,
        kind,
        label,
        units: merged,
        totalHp,
        totalDamagePerRound,
        unknownDamageCount,
        detail: extra.detail,
        round: extra.round,
        placements: extra.placements ?? [],
    };
}

/** Round a one-shot trigger fires in. Rounds start at 1, so `atRound: 0` fires in round 1. */
export function roundOfTrigger(trigger: { atRound: number } | { afterSeconds: number }): number {
    if ('atRound' in trigger) return Math.max(1, trigger.atRound);
    return Math.floor(trigger.afterSeconds / ROUND_DURATION) + 1;
}

export function describeRegion(region: TriggerRegion): string {
    if (region.type === 'rect') {
        return `rect at tile (${region.col}, ${region.row}), ${region.width}x${region.height} tiles`;
    }
    const tiles = Math.round((region.radiusPx / CELL_SIZE) * 10) / 10;
    return `circle at tile (${Math.floor(region.x / CELL_SIZE)}, ${Math.floor(region.y / CELL_SIZE)}), radius ${tiles} tiles`;
}

/** Gate text from `afterObjective` / `afterTrigger` / `until*`, or undefined when ungated. */
export function describeGates(evt: LevelEvent, objectiveLabels: Map<string, string>): { opens?: string; closes?: string } {
    const objective = (id: string) => `objective "${objectiveLabels.get(id) ?? id}"`;
    const opens = evt.afterObjective
        ? `after ${objective(evt.afterObjective)}`
        : evt.afterTrigger
          ? `after trigger "${evt.afterTrigger}"`
          : undefined;
    const closes = evt.untilObjective
        ? `until ${objective(evt.untilObjective)}`
        : evt.untilTrigger
          ? `until trigger "${evt.untilTrigger}"`
          : undefined;
    return { opens, closes };
}

export function joinDetail(...parts: (string | undefined)[]): string | undefined {
    const text = parts.filter(Boolean).join(' · ');
    return text || undefined;
}

export function formatRounds(n: number): string {
    return Number.isInteger(n) ? String(n) : String(Math.round(n * 100) / 100);
}

export function summarizeMissionSpawns(
    mission: MissionSpawnSource,
    opts: { startingUnits: readonly StartingUnitInput[]; playerCount: number },
): MissionSpawnSummary {
    const objectiveLabels = new Map((mission.battleObjectives ?? []).map((o) => [o.id, o.label]));

    const starting = makeGroup(
        'start',
        'start',
        'Starting enemies',
        opts.startingUnits.map((u) => ({
            characterId: u.characterId,
            name: u.name,
            teamId: u.teamId,
            count: 1,
            hpEach: Math.round(u.baseHp * (u.teamId === 'enemy' ? enemyHealthMultiplierFor(u.characterId, opts.playerCount) : 1)),
            stackSize: u.stackSize,
            damagePerRoundEach: estimateUnitDamagePerRound(u.abilities, u.stackSize),
        })),
        { detail: 'On the map at the start (no spawn-in)' },
    );

    const roundUnits = new Map<number, SpawnSummaryUnit[]>();
    const roundPlacements = new Map<number, MissionSpawnPlacement[]>();
    const roundDetails = new Map<number, Set<string>>();
    const continuous: SpawnSummaryGroup[] = [];
    const triggered: SpawnSummaryGroup[] = [];
    const otherEffects: string[] = [];

    const waveUnits = (spawns: SpawnWaveEntry[], extra: EnemySpawnDef[] | undefined, countScale = 1) => [
        ...spawns.map((e) => fromWaveEntry(e, countScale, opts.playerCount)).filter((u): u is SpawnSummaryUnit => u != null),
        ...(extra ?? []).map((d) => fromEnemySpawnDef(d, opts.playerCount)),
    ];

    (mission.levelEvents ?? []).forEach((evt, i) => {
        const gates = describeGates(evt, objectiveLabels);
        const gated = Boolean(gates.opens);
        switch (evt.type) {
            case 'spawnWave': {
                const round = roundOfTrigger(evt.trigger);
                const timing = 'afterSeconds' in evt.trigger ? `after ${evt.trigger.afterSeconds}s` : undefined;
                const units = waveUnits(evt.spawns, evt.extraEnemySpawns);
                const placement = placementOf(evt.spawns, evt.extraEnemySpawns);
                if (gated) {
                    triggered.push(
                        makeGroup(`evt-${i}`, 'triggered', 'Triggered wave', units, {
                            detail: joinDetail(gates.opens, `no earlier than round ${round}`, gates.closes),
                            placements: [placement],
                        }),
                    );
                } else {
                    roundUnits.set(round, [...(roundUnits.get(round) ?? []), ...units]);
                    roundPlacements.set(round, [...(roundPlacements.get(round) ?? []), placement]);
                    const details = roundDetails.get(round) ?? new Set<string>();
                    if (timing) details.add(timing);
                    if (gates.closes) details.add(gates.closes);
                    roundDetails.set(round, details);
                }
                break;
            }
            case 'continuousSpawn': {
                const { intervalRounds, startRound, endRound } = evt.trigger;
                const perRound = intervalRounds > 0 ? 1 / intervalRounds : 0;
                const window =
                    startRound != null || endRound != null
                        ? `rounds ${formatRounds(startRound ?? intervalRounds)}–${endRound != null ? formatRounds(endRound) : 'end'}`
                        : undefined;
                const cap = evt.maxUnits != null ? `cap ${evt.maxUnits} units` : undefined;
                const kindCap = evt.maxAliveOfKind != null ? `at most ${evt.maxAliveOfKind} alive` : undefined;
                const group = makeGroup(
                    `evt-${i}`,
                    gated ? 'triggered' : 'continuous',
                    `Every ${formatRounds(intervalRounds)} round${intervalRounds === 1 ? '' : 's'}`,
                    waveUnits(evt.spawns, undefined, perRound),
                    {
                        detail: joinDetail('per-round rate', window, gates.opens, gates.closes, cap, kindCap),
                        placements: [placementOf(evt.spawns)],
                    },
                );
                (gated ? triggered : continuous).push(group);
                break;
            }
            case 'proximitySpawn': {
                const t = evt.trigger;
                const region: TriggerRegion = { type: 'circle', x: t.centerWorldX, y: t.centerWorldY, radiusPx: t.radiusPx };
                const units = waveUnits(evt.spawnWaveEntries ?? [], evt.extraEnemySpawns);
                if (units.length > 0) {
                    triggered.push(
                        makeGroup(`evt-${i}`, 'triggered', 'Proximity spawn', units, {
                            detail: joinDetail(
                                `when a creature enters the ${describeRegion(region)}`,
                                evt.fireOnce === false ? 'repeats' : 'once',
                                gates.opens,
                                gates.closes,
                            ),
                            placements: [placementOf(evt.spawnWaveEntries ?? [], evt.extraEnemySpawns)],
                        }),
                    );
                }
                if (evt.revealObjectiveIds?.length) {
                    otherEffects.push(`Proximity (${describeRegion(region)}): reveals objectives ${evt.revealObjectiveIds.join(', ')}`);
                }
                break;
            }
            case 'convertSpecialTile':
                otherEffects.push(
                    `Round ${Math.max(1, evt.trigger.atRound)}: tile (${evt.col}, ${evt.row}) becomes ${evt.replacementDefId}`,
                );
                break;
            case 'setWorldModifiers': {
                const actions = evt.actions
                    .map((a) => (a.action === 'add' ? `add ${a.modifier.name}` : `${a.action} ${a.modifierId}`))
                    .join(', ');
                otherEffects.push(`Round ${roundOfTrigger(evt.trigger)}: world modifiers — ${actions}`);
                break;
            }
            case 'victoryCheck':
                break;
        }
        if (evt.emittedMessage && evt.type !== 'victoryCheck') {
            otherEffects.push(`Message (${evt.type}): "${evt.emittedMessage}"`);
        }
    });

    for (const trigger of mission.triggers ?? []) {
        summarizeTrigger(trigger, (units, detail, placement) => {
            triggered.push(
                makeGroup(`trigger-${trigger.id}-${triggered.length}`, 'triggered', `Trigger "${trigger.id}"`, units, {
                    detail,
                    placements: [placement],
                }),
            );
        }, otherEffects, (spawns, extra) => waveUnits(spawns, extra));
    }

    const rounds = [...roundUnits.entries()]
        .sort(([a], [b]) => a - b)
        .map(([round, units]) =>
            makeGroup(`round-${round}`, 'round', round === 1 ? 'Round 1 (battle start)' : `Round ${round}`, units, {
                round,
                detail: joinDetail(...(roundDetails.get(round) ?? [])),
                placements: roundPlacements.get(round) ?? [],
            }),
        );

    return { starting, rounds, continuous, triggered, otherEffects };
}

/** "a unit enters the …" / "its conditions hold", joined with "or", for a trigger's events. */
export function describeTriggerEvents(trigger: TriggerDef): string {
    return trigger.events
        .map((e) => (e.type === 'everyTick' ? 'its conditions hold' : `a unit enters the ${describeRegion(e.region)}`))
        .join(' or ');
}

/** Who says a `speak` line: the unit, marked when something else talks through it. */
export function speakerName(line: SpokenLine): string {
    const name = unitName(line.characterId);
    return line.voice === 'shadow' ? `${name} (shadow voice)` : name;
}

/** A unit filter in words, from its set fields ("any unit" when empty). */
function describeUnitFilter(filter: TriggerUnitFilter): string {
    const owner = filter.owner === 'anyPlayer' ? 'heroes' : filter.owner === 'ai' ? 'AI units' : undefined;
    const name = filter.characterId !== undefined ? unitName(filter.characterId) : undefined;
    const parts = [owner, filter.teamId && `team ${filter.teamId}`, name, filter.tag && `tag ${filter.tag}`].filter(Boolean);
    return parts.join(', ') || 'any unit';
}

/** Short flags for a trigger: disabled at start, once / repeats, and how many conditions it checks. */
export function describeTriggerFlags(trigger: TriggerDef): (string | undefined)[] {
    return [
        trigger.enabled === false ? 'starts disabled' : undefined,
        trigger.fireOnce === false ? 'repeats' : 'once',
        trigger.conditions?.length ? `${trigger.conditions.length} condition${trigger.conditions.length === 1 ? '' : 's'}` : undefined,
    ];
}

function summarizeTrigger(
    trigger: TriggerDef,
    pushSpawn: (units: SpawnSummaryUnit[], detail: string, placement: MissionSpawnPlacement) => void,
    otherEffects: string[],
    waveUnits: (spawns: SpawnWaveEntry[], extra: EnemySpawnDef[] | undefined) => SpawnSummaryUnit[],
): void {
    const when = describeTriggerEvents(trigger);
    const flags = describeTriggerFlags(trigger);
    for (const action of trigger.actions) {
        switch (action.type) {
            case 'spawnWave':
                pushSpawn(
                    waveUnits(action.spawns, action.extraEnemySpawns),
                    joinDetail(`when ${when}`, action.nearTriggeringUnit ? `near the triggering unit (${action.nearTriggeringUnit.radiusTiles} tiles)` : undefined, ...flags) ?? '',
                    placementOf(action.spawns, action.extraEnemySpawns, action.nearTriggeringUnit?.radiusTiles),
                );
                break;
            case 'message':
                otherEffects.push(`Trigger "${trigger.id}": message "${action.text}"`);
                break;
            case 'revealObjectives':
                otherEffects.push(`Trigger "${trigger.id}": reveals objectives ${action.objectiveIds.join(', ')}`);
                break;
            case 'setTriggerEnabled':
                otherEffects.push(`Trigger "${trigger.id}": ${action.enabled ? 'enables' : 'disables'} trigger "${action.triggerId}"`);
                break;
            case 'extinguishSpecialTiles':
                otherEffects.push(
                    `Trigger "${trigger.id}": puts out ${action.defId} tiles${action.region ? ' in a region' : ''}`
                    + (action.lock ? ' and locks them' : ''),
                );
                break;
            case 'paintTerrain':
                otherEffects.push(`Trigger "${trigger.id}": turns ${action.cells.length} tiles into ${TERRAIN_PROPERTIES[action.terrain].name}`);
                break;
            case 'addBattleVariable':
                otherEffects.push(`Trigger "${trigger.id}": adds ${action.amount} to ${action.variable}`);
                break;
            case 'timeStop':
                otherEffects.push(`Trigger "${trigger.id}": stops time for ${action.seconds}s`);
                break;
            case 'pulse':
                otherEffects.push(`Trigger "${trigger.id}": a pulse of light at a set point`);
                break;
            case 'swapUnits':
                otherEffects.push(`Trigger "${trigger.id}": swaps ${describeUnitFilter(action.units)} with ${describeUnitFilter(action.withUnits)}, one pair every ${action.intervalSeconds}s`);
                break;
            case 'playEcho':
                otherEffects.push(`Trigger "${trigger.id}": plays the next of ${action.echoes.length} echoes`);
                break;
            case 'speak':
                otherEffects.push(
                    `Trigger "${trigger.id}": lines over heads${action.holdBattle ? ' (the battle waits)' : ''} — `
                    + action.lines.map((line) => `${speakerName(line)}: "${line.text}"`).join(' / '),
                );
                break;
            case 'defeatUnits':
                otherEffects.push(`Trigger "${trigger.id}": defeats every ${unitName(action.characterId)}`);
                break;
            case 'pushDarkEdge':
                otherEffects.push(`Trigger "${trigger.id}": throws the dark edge back ${action.tiles} tiles over ${action.seconds}s`);
                break;
        }
    }
}
