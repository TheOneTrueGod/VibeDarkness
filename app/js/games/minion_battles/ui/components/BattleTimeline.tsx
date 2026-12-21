import React, { createContext, useCallback, useContext, useMemo, useState } from 'react';
import { ROUND_DURATION } from '../../game/gameConstants';
import { DOT_TICKS_PER_ROUND } from '../../game/dotTick';
import { Maximize2, Minimize2, Heart, Shield } from 'lucide-react';
import type { PlayerState } from '../../../../types';
import type { GameEngine } from '../../game/GameEngine';
import type { GhostPlanData } from '../../game/types';
import type { TeamId } from '../../game/teams';
import PlayerTile from './PlayerTile';
import {
    resolvePlayerTileIndicatorColor,
    type PlayerTileOrderContext,
} from './playerTileIndicator';
import { getAbility } from '../../abilities/AbilityRegistry';
import type { AbilityStatic } from '../../abilities/Ability';
import type { Unit } from '../../game/units/Unit';
import { getUnitSpriteUrl, isDarkCreatureCharacterId } from '../../game/units/unit_defs/unitDef';
import { UnitPortraitIcon } from './UnitPortraitIcon';
import { AbilityIconBox } from './AbilityIconBox';
import { getTotalShieldHp } from '../../game/units/unitShield';
import { SHIELD_RESOURCE_COLOR } from '../../resources/resourceDisplayDefs';
import { TimelinePhaseSegment } from './TimelinePhaseSegment';
import { TimelineHoverFlyout, type TimelineHoverFlyoutProps } from './TimelineHoverFlyout';
import { UnitBuffIconRow } from './buffs/BuffIconRow';
import { ResourceBarRow } from './resources/ResourceBarRow';
import { timelineShowsUnitName } from './timelineUnitName';
import {
    AbilityPhase,
    buildPrimaryTimelineSegments,
    computeVisiblePrimarySegments,
    visibleConditionalCancelMarks,
    visibleReactionMarks,
    type TimelineCancelMark,
    type TimelineReactionMark,
    getEnemyActionWindowFromIntervals,
    getTotalAbilityDurationForCast,
    normalizeAbilityTimingsToIntervals,
    resolveAbilityTimingEntries,
    type AbilityTimingInterval,
    type BattleTimelinePhaseId,
} from '../../abilities/abilityTimings';
import { WaitAbility } from '../../abilities/WaitAbility';
import { getUnitControlState } from '../../game/units/unitControlState';
import { EXPOSED_BUFF_TYPE } from '../../buffs/ExposedBuff';
import { SUMMONING_SICKNESS_BUFF_TYPE, SUMMONING_SICKNESS_LABEL } from '../../buffs/SummoningSicknessBuff';
import { getCastElapsed } from '../../game/time/actorClock';
import { LOCK_TIMELINE_LABEL, isLockOpen, lockRowOpacity } from '../../game/activeFrameLock/lockPresentation';
import { playerKnowsReactions } from '../../game/reactions/playerKnowledge';
import { useHudAnchorRef } from './hudAnchors';
import { getTimelineVisibility, resolveLocalTeamId } from './timelineVisibility';

export type TimelinePanelHover =
    | {
          rowKey: string;
          segmentIndex: number;
          unit: Unit;
          ability: AbilityStatic;
          /** Present when hovering a player timeline phase segment (see TimelineHoverFlyout). */
          phaseLabel?: string;
          phaseDescription?: string;
      }
    | null;

/** Track height tall enough that timeline tick labels fit inside overflow-hidden rails. */
const TIMELINE_TRACK_HEIGHT_CLASS = 'h-[3.5rem]';
/** The Enemies track is twice as tall so each enemy can sit on its own height (see `enemyLaneTopPercent`). */
const ENEMY_TIMELINE_TRACK_HEIGHT_CLASS = 'h-[7rem]';

/** Highest and lowest centre line for an enemy's markers, as % of the Enemies track height (clear of the tick labels). */
const ENEMY_LANE_TOP_MIN_PERCENT = 16;
const ENEMY_LANE_TOP_MAX_PERCENT = 68;

const NO_HIGHLIGHTED_UNITS: ReadonlySet<string> = new Set();
/**
 * Enemy marker icon while the targeting preview highlights that enemy: a ring in the canvas highlight red
 * (see `renderMeleeTrackingHighlights`), off the icon by a white border since the icon itself is red, and
 * above its neighbours. A box shadow, so nothing moves.
 */
const ENEMY_ICON_HIGHLIGHT_CLASS = 'z-40 border-white shadow-[0_0_0_2px_#ff2222,0_0_10px_3px_rgba(255,34,34,0.8)]';

/**
 * Vertical centre of one enemy's markers on the Enemies track, as % of its height.
 * Hashed from the unit id so each enemy keeps the same height from frame to frame and
 * enemies acting at the same time do not stack on one line.
 */
export function enemyLaneTopPercent(unitId: string): number {
    let hash = 2166136261;
    for (let i = 0; i < unitId.length; i++) {
        hash ^= unitId.charCodeAt(i);
        hash = Math.imul(hash, 16777619);
    }
    // Avalanche (murmur3 fmix32): ids that differ only in their last character (`unit_3`, `unit_4`) would
    // otherwise differ only in the low bits and land at almost the same height.
    hash ^= hash >>> 16;
    hash = Math.imul(hash, 0x85ebca6b);
    hash ^= hash >>> 13;
    hash = Math.imul(hash, 0xc2b2ae35);
    hash ^= hash >>> 16;
    const fraction = (hash >>> 0) / 4294967296;
    return ENEMY_LANE_TOP_MIN_PERCENT + fraction * (ENEMY_LANE_TOP_MAX_PERCENT - ENEMY_LANE_TOP_MIN_PERCENT);
}

/**
 * Half-second ticks and time labels below the axis so numbers are not clipped by the row.
 * Horizontal line sits in the upper third; labels sit in padded space along the bottom.
 */
/** Elapsed time in the current round, plus that round's number, for every timeline ruler. */
interface TimelineRoundClock {
    /** Seconds elapsed in the current round. */
    roundTime: number;
    /** 1-based round in progress. The round-end mark names the round that starts there. */
    roundNumber: number;
}

const TimelineRoundTimeContext = createContext<TimelineRoundClock | null>(null);

const QUARTER_ROUND_SECONDS = ROUND_DURATION / 4;
const EIGHTH_ROUND_SECONDS = ROUND_DURATION / DOT_TICKS_PER_ROUND;
/** ¼, ½, and ¾. The round boundary is labeled with the upcoming round number instead. */
const QUARTER_FRACTION_LABELS = ['¼', '½', '¾'] as const;

type TimelineRoundMark = {
    /** Seconds from now until this boundary. */
    t: number;
    /** Round boundary (full line) or a ¼ / ½ / ¾ mark (bar down to the axis only). */
    kind: 'round' | 'quarter';
    label: string;
};

/**
 * Quarter-round boundaries inside the window, as seconds from now.
 * `k` counts quarters from the start of the current round, so k = 4 is the next round.
 */
function quarterRoundMarkers(roundTime: number, windowSeconds: number, roundNumber: number): TimelineRoundMark[] {
    const markers: TimelineRoundMark[] = [];
    const eps = 1e-6;
    for (let k = Math.floor(roundTime / QUARTER_ROUND_SECONDS) + 1; ; k++) {
        const t = k * QUARTER_ROUND_SECONDS - roundTime;
        if (t > windowSeconds + eps) break;
        if (t <= eps) continue;
        const slot = ((k % 4) + 4) % 4;
        if (slot === 0) {
            markers.push({ t, kind: 'round', label: `Round ${roundNumber + k / 4}` });
        } else {
            markers.push({ t, kind: 'quarter', label: QUARTER_FRACTION_LABELS[slot - 1] });
        }
    }
    return markers;
}

/**
 * Eighth-round boundaries that are not already a labeled quarter or round mark,
 * as seconds from now. Those are the odd eighths: 1/8, 3/8, 5/8, 7/8.
 */
export function eighthRoundTickTimes(roundTime: number, windowSeconds: number): number[] {
    const ticks: number[] = [];
    const eps = 1e-6;
    for (let k = Math.floor(roundTime / EIGHTH_ROUND_SECONDS) + 1; ; k++) {
        const t = k * EIGHTH_ROUND_SECONDS - roundTime;
        if (t > windowSeconds + eps) break;
        if (t <= eps) continue;
        if (k % 2 === 0) continue;
        ticks.push(t);
    }
    return ticks;
}

function TimelineTimeRuler({ windowSeconds }: { windowSeconds: number }) {
    const roundClock = useContext(TimelineRoundTimeContext);
    if (windowSeconds <= 0) {
        return null;
    }
    const roundMarkers =
        roundClock != null
            ? quarterRoundMarkers(roundClock.roundTime, windowSeconds, roundClock.roundNumber)
            : [];
    const eighthTicks =
        roundClock != null ? eighthRoundTickTimes(roundClock.roundTime, windowSeconds) : [];
    const ticks: number[] = [];
    const step = 0.5;
    for (let t = 0; t <= windowSeconds + step / 4; t += step) {
        ticks.push(t);
    }
    const lastTick = ticks[ticks.length - 1] ?? 0;
    const axisTopPercent = 36;

    return (
        <div data-classname="TimelineTimeRuler" className="pointer-events-none absolute inset-y-0 left-1 right-1 overflow-hidden" aria-hidden>
            <div
                className="absolute left-0 right-0 h-px bg-gray-600"
                style={{ top: `${axisTopPercent}%` }}
            />
            {roundMarkers.map((marker) => {
                const left = `${(marker.t / windowSeconds) * 100}%`;
                // End-of-round line runs the full track. Quarter marks are a bar that stops on the axis.
                const barStyle: React.CSSProperties =
                    marker.kind === 'round'
                        ? { top: 0, bottom: 0 }
                        : { top: 0, height: `${axisTopPercent}%` };
                return (
                    <div
                        key={`${marker.kind}-${marker.t}`}
                        className="absolute inset-y-0 w-0"
                        style={{ left }}
                        data-testid={
                            marker.kind === 'round' ? undefined : 'timeline-quarter-round-marker'
                        }
                    >
                        <div
                            className="absolute left-0 w-px -translate-x-1/2 bg-amber-400/50"
                            style={barStyle}
                        />
                        <span
                            className={`absolute whitespace-nowrap font-semibold leading-none ${
                                marker.kind === 'round'
                                    ? 'text-[9px] text-amber-300/90'
                                    : 'bg-black px-0.5 py-px text-[11px] text-yellow-300'
                            }`}
                            style={
                                marker.kind === 'round'
                                    ? { top: 2, transform: 'translateX(calc(-50% - 2px))' }
                                    : { top: 3, transform: 'translateX(-50%)' }
                            }
                        >
                            {marker.label}
                        </span>
                    </div>
                );
            })}
            {eighthTicks.map((t) => (
                <div
                    key={`eighth-${t}`}
                    data-testid="timeline-eighth-round-tick"
                    className="absolute h-2 w-px -translate-x-1/2 bg-yellow-400"
                    style={{ left: `${(t / windowSeconds) * 100}%`, top: `calc(${axisTopPercent}% - 0.5rem)` }}
                />
            ))}
            {ticks.map((t) => {
                const leftPercent = (t / windowSeconds) * 100;
                const atStart = Math.abs(t) < 1e-6;
                const atEnd = Math.abs(t - lastTick) < 1e-6 && !atStart;

                const leftCss = atStart ? '0%' : atEnd ? '100%' : `${leftPercent}%`;
                let tickTf = 'translate(-50%, -1px)';
                if (atStart) tickTf = 'translateY(-1px)';
                if (atEnd) tickTf = 'translate(-100%, -1px)';

                let labelTf = 'translateX(-50%)';
                if (atStart) labelTf = 'none';
                if (atEnd) labelTf = 'translateX(-100%)';

                const tickStyle: React.CSSProperties = {
                    left: leftCss,
                    top: `${axisTopPercent}%`,
                    transform: tickTf,
                };
                const labelStyle: React.CSSProperties = {
                    left: leftCss,
                    bottom: 4,
                    transform: labelTf,
                };

                return (
                    <div key={t}>
                        <div className="absolute flex w-0 flex-col items-center" style={tickStyle}>
                            <div className="h-2 w-px bg-gray-500" />
                        </div>
                        <span
                            className="absolute text-[10px] leading-snug whitespace-nowrap text-gray-500"
                            style={labelStyle}
                        >
                            {t}
                        </span>
                    </div>
                );
            })}
        </div>
    );
}

function intervalsForAbility(ability: AbilityStatic, unit?: Unit, engine?: GameEngine): AbilityTimingInterval[] {
    return normalizeAbilityTimingsToIntervals(resolveAbilityTimingEntries(ability, unit, engine));
}

function enemyWindowsForAbility(
    ability: AbilityStatic,
    unit?: Unit,
    engine?: GameEngine,
): {
    actionStart: number;
    actionEnd: number;
    cooldownStart: number | null;
    cooldownEnd: number | null;
} {
    const intervals = intervalsForAbility(ability, unit, engine);
    const action = getEnemyActionWindowFromIntervals(intervals) ?? { actionStart: 0, actionEnd: 0 };
    const cdInterval = intervals.find((it) => it.abilityPhase === AbilityPhase.Cooldown);
    return {
        ...action,
        cooldownStart: cdInterval?.start ?? null,
        cooldownEnd: cdInterval?.end ?? null,
    };
}

type BattleTimelineLayout = 'strip' | 'rail';

const RAIL_COMPACT_STORAGE_KEY = 'minionBattles.battleTimelineRailCompact';

interface BattleTimelineProps {
    engine: GameEngine;
    players: Record<string, PlayerState>;
    localPlayerId: string;
    /** How many seconds into the future the timeline should show. Default 2s. */
    windowSeconds?: number;
    /** When the local player has a card selected (previewing), show how it would look on the timeline if they used it now. */
    previewAbility?: AbilityStatic | null;
    /** Unit currently receiving an order in parallel batch; timeline preview applies to this unit only. */
    previewOrderUnitId?: string | null;
    /** Other players' live ability selections shared via WebRTC; shown at lower opacity on their rows. */
    ghostPlans?: Record<string, GhostPlanData | null>;
    /**
     * When local ITS playahead is active, use the mark-batch pause plane + orders for player indicators
     * instead of the live preview engine.
     */
    playerTileOrderContext?: PlayerTileOrderContext | null;
    /**
     * Ability id to outline in green on the timeline while ITS playahead is running.
     * Null at a pause plane so the icon returns to the ordinary border.
     */
    playaheadAbilityId?: string | null;
    /**
     * Units to highlight, normally the ones the targeting preview highlights on the canvas
     * (`GameRenderer.targetingHighlights`). Only enemies already on the timeline show it.
     */
    highlightedUnitIds?: ReadonlySet<string>;
    /** When true, small PlayerTiles show WebRTC connected/disconnected (local player always connected). */
    showWebRtcConnectionStatus?: boolean;
    /**
     * `strip` — full-width bar (e.g. below canvas). `rail` — left sidebar: fill parent height, scroll rows internally.
     */
    layout?: BattleTimelineLayout;
}

function playerControlledUnitsForOwner(engine: GameEngine, playerId: string): Unit[] {
    return engine.units
        .filter((u) => u.ownerId === playerId && u.isPlayerControlled())
        .slice()
        .sort((a, b) => a.id.localeCompare(b.id));
}

function resolveTimelineOrderContext(
    engine: GameEngine,
    override: PlayerTileOrderContext | null | undefined,
): PlayerTileOrderContext {
    if (override) {
        return override;
    }
    return {
        waitingForOrders: engine.waitingForOrders,
        pendingOrders: engine.state.orderMgr.pendingOrders,
    };
}

function hpBarColorClass(hp: number, maxHp: number, alive: boolean): string {
    if (!alive || maxHp <= 0) return 'bg-gray-600';
    const pct = (hp / maxHp) * 100;
    if (pct > 60) return 'bg-green-500';
    if (pct > 30) return 'bg-yellow-500';
    return 'bg-red-500';
}

/** A unit's ability resource bars (not movement, not slot-reserving ones), small enough for a timeline row. */
function TimelineResourceBars({ unit }: { unit: Unit }) {
    const resources = unit.resources.filter((r) => r.id !== 'movement_points' && !r.reservesSlotsOf);
    if (resources.length === 0) return null;
    return (
        <div data-testid="timeline-resource-bars" className="flex min-w-0 flex-wrap items-center gap-x-2 gap-y-0.5">
            {resources.map((r) => (
                <ResourceBarRow key={r.id} resource={r} compact />
            ))}
        </div>
    );
}

function UnitRailIcon({
    unit,
    playerColor,
    playerNameFallback,
}: {
    unit: Unit;
    playerColor: string;
    playerNameFallback: string;
}) {
    return (
        <UnitPortraitIcon
            unit={unit}
            alt={unit.name}
            fallbackColor={playerColor}
            fallbackLetter={
                timelineShowsUnitName(unit) ? ((unit.name || playerNameFallback)?.[0]?.toUpperCase() ?? '?') : '?'
            }
        />
    );
}

/**
 * A player unit's track with no cast to show: the time ruler, plus a black controlled bar while it cannot act
 * (stunned, grabbed, lifted, engine-piloted...), labelled with the reason. See `getUnitControlState`.
 */
function IdleTimelineTrack({ unit, engine, windowSeconds }: { unit: Unit | null; engine: GameEngine; windowSeconds: number }) {
    const control = unit ? getUnitControlState(unit, engine) : null;
    const widthPct = control
        ? Math.min(100, Math.max(0, ((control.until - engine.gameTime) / windowSeconds) * 100))
        : 0;
    return (
        <div className={`relative overflow-hidden rounded-md bg-dark-800/80 ${TIMELINE_TRACK_HEIGHT_CLASS}`}>
            <TimelineTimeRuler windowSeconds={windowSeconds} />
            {control && (
                <div className="absolute inset-y-0 left-1 right-1">
                    <TimelinePhaseSegment
                        phase="controlled"
                        leftPercent={0}
                        widthPercent={widthPct}
                        label={control.label}
                        description="Cannot act until this ends."
                        isHighlighted={false}
                        onPointerEnter={() => {}}
                    />
                </div>
            )}
        </div>
    );
}

/** A bar on the Enemies row for a timed enemy buff: Exposed, Summoning sickness. */
interface EnemyBuffMarker {
    unit: Unit;
    endFromNow: number;
    /** Hover text prefix, e.g. 'Exposed' (rendered as "Exposed for 1.0s"). */
    label: string;
    tone: 'amber' | 'sky';
    /** Enemy only heard / felt, not seen: drawn as "?" with no label. */
    sensed: boolean;
}

/** Literal class names per tone (Tailwind cannot see built-up strings). */
const ENEMY_BUFF_TONE_CLASSES: Record<EnemyBuffMarker['tone'], { fill: string; edge: string; icon: string }> = {
    amber: { fill: 'bg-amber-400/20', edge: 'bg-amber-400/80', icon: 'bg-amber-500' },
    sky: { fill: 'bg-sky-400/20', edge: 'bg-sky-400/80', icon: 'bg-sky-500' },
};

const ENEMY_BUFF_MARKER_DEFS: readonly { type: string; label: string; tone: EnemyBuffMarker['tone'] }[] = [
    { type: EXPOSED_BUFF_TYPE, label: 'Exposed', tone: 'amber' },
    { type: SUMMONING_SICKNESS_BUFF_TYPE, label: SUMMONING_SICKNESS_LABEL, tone: 'sky' },
];

function collectEnemyBuffMarkers(engine: GameEngine, localTeamId: TeamId): EnemyBuffMarker[] {
    const now = engine.gameTime;
    const result: EnemyBuffMarker[] = [];
    for (const unit of engine.units) {
        if (!unit.isAlive() || unit.teamId !== 'enemy') continue;
        const visibility = getTimelineVisibility(engine, localTeamId, unit);
        if (visibility === 'hidden') continue;
        for (const def of ENEMY_BUFF_MARKER_DEFS) {
            const buff = unit.buffs.find((b) => b._type === def.type);
            if (!buff) continue;
            const remaining = buff.duration.value - (now - buff.appliedAtTime);
            if (remaining <= 0) continue;
            result.push({
                unit,
                endFromNow: remaining,
                label: def.label,
                tone: def.tone,
                sensed: visibility === 'sensed',
            });
        }
    }
    return result;
}

/** Red danger bar on the enemy row for a reaction frame; the first one is the tutorial's `reactionMark` anchor. */
function ReactionMarkBar({
    mark,
    windowSeconds,
    isAnchor,
    topPercent,
    onPointerEnter,
}: {
    mark: TimelineReactionMark;
    windowSeconds: number;
    isAnchor: boolean;
    /** Vertical centre on the Enemies track, as % (the owning enemy's lane). */
    topPercent: number;
    onPointerEnter: () => void;
}) {
    const anchorRef = useHudAnchorRef('reactionMark');
    return (
        <div
            ref={isAnchor ? anchorRef : undefined}
            data-testid="timeline-reaction-mark"
            className="absolute z-40 flex -translate-y-1/2 cursor-default items-center"
            style={{
                top: `${topPercent}%`,
                left: `${(mark.start / windowSeconds) * 100}%`,
                width: `${(mark.duration / windowSeconds) * 100}%`,
                minWidth: 6,
                height: 28,
            }}
            title={`${mark.label}: ${mark.description}`}
            onPointerEnter={onPointerEnter}
        >
            <div className="h-[8px] w-full rounded-full bg-red-500 ring-1 ring-red-200" />
        </div>
    );
}

function renderEnemyTimelineTrack(
    windowSeconds: number,
    markers: {
        unit: Unit;
        ability: AbilityStatic;
        startFromNow: number;
        endFromNow: number;
        cooldownStartFromNow: number | null;
        cooldownEndFromNow: number | null;
        reactionMarks: TimelineReactionMark[];
        sensed: boolean;
    }[],
    exposedMarkers: EnemyBuffMarker[],
    setHover: (next: TimelinePanelHover) => void,
    highlightedUnitIds: ReadonlySet<string>,
): React.ReactNode {
    const highlightedLaneIds = new Set(
        [...exposedMarkers, ...markers].map((m) => m.unit.id).filter((id) => highlightedUnitIds.has(id)),
    );
    return (
        <div className={`relative overflow-hidden rounded-md bg-dark-800/80 ${ENEMY_TIMELINE_TRACK_HEIGHT_CLASS}`}>
            <TimelineTimeRuler windowSeconds={windowSeconds} />
            <div className="absolute inset-y-0 left-1 right-1 overflow-hidden rounded-md">
                {[...highlightedLaneIds].map((unitId) => (
                    <div
                        key={`highlight-${unitId}`}
                        data-testid="timeline-enemy-highlight"
                        data-unit-id={unitId}
                        className="pointer-events-none absolute inset-x-0 h-3 -translate-y-1/2 border-y border-[#ff2222]/60 bg-[#ff2222]/15"
                        style={{ top: `${enemyLaneTopPercent(unitId)}%` }}
                    />
                ))}
                {exposedMarkers.map((m) => {
                    const highlighted = highlightedUnitIds.has(m.unit.id);
                    const laneTop = `${enemyLaneTopPercent(m.unit.id)}%`;
                    const clampedEnd = Math.min(m.endFromNow, windowSeconds);
                    const widthPercent = (clampedEnd / windowSeconds) * 100;
                    // A merely sensed enemy never shows its portrait, name initial or buff label.
                    const iconUrl = m.sensed ? null : getUnitSpriteUrl(m.unit.characterId);
                    const markerDark = !m.sensed && isDarkCreatureCharacterId(m.unit.characterId);
                    const nameInitial =
                        !m.sensed && timelineShowsUnitName(m.unit) ? m.unit.name?.[0]?.toUpperCase() ?? '?' : '?';
                    const buffTitle = m.sensed ? 'Unseen enemy' : `${m.label} for ${clampedEnd.toFixed(1)}s`;
                    const tone = ENEMY_BUFF_TONE_CLASSES[m.tone];
                    return (
                        <React.Fragment key={`buff-${m.label}-${m.unit.id}`}>
                            <div
                                className="pointer-events-none absolute left-0 z-10 h-[4px] -translate-y-1/2"
                                style={{ top: laneTop, width: `${widthPercent}%` }}
                                title={buffTitle}
                            >
                                <div className={`absolute inset-0 ${tone.fill}`} />
                                <div className={`absolute inset-y-0 right-0 w-0.5 ${tone.edge}`} />
                            </div>
                            <div
                                className={`absolute flex h-5 w-5 -translate-x-1/2 -translate-y-1/2 pointer-events-none items-center justify-center overflow-hidden rounded-sm border ${tone.icon} ${highlighted ? ENEMY_ICON_HIGHLIGHT_CLASS : 'z-30 border-black'}`}
                                style={{ top: laneTop, left: `clamp(8px, ${widthPercent}%, calc(100% - 8px))` }}
                                title={buffTitle}
                            >
                                {iconUrl ? (
                                    <span className="relative block h-full w-full">
                                        <img src={iconUrl} alt="" className="h-full w-full object-contain" />
                                        {markerDark && (
                                            <span className="pointer-events-none absolute inset-0 mix-blend-multiply bg-[#9966cc]/20" />
                                        )}
                                    </span>
                                ) : (
                                    <span className="text-[10px] font-bold text-white">{nameInitial}</span>
                                )}
                            </div>
                        </React.Fragment>
                    );
                })}
                {markers.map((marker, idx) => {
                    const startPercent = (marker.startFromNow / windowSeconds) * 100;
                    const duration = marker.endFromNow - marker.startFromNow;
                    const widthPercent = (duration / windowSeconds) * 100;
                    const endPercent = (marker.endFromNow / windowSeconds) * 100;
                    const showAction = marker.endFromNow > 0 && widthPercent > 0;

                    let cdStartPct: number | null = null;
                    let cdWidthPct: number | null = null;
                    let cdEndPct: number | null = null;
                    if (marker.cooldownStartFromNow !== null && marker.cooldownEndFromNow !== null && marker.cooldownEndFromNow > 0) {
                        const cdStart = Math.max(0, marker.cooldownStartFromNow);
                        const cdEnd = Math.min(windowSeconds, marker.cooldownEndFromNow);
                        if (cdEnd > cdStart) {
                            cdStartPct = (cdStart / windowSeconds) * 100;
                            cdWidthPct = ((cdEnd - cdStart) / windowSeconds) * 100;
                            cdEndPct = (cdEnd / windowSeconds) * 100;
                        }
                    }

                    // A merely sensed enemy never shows its portrait, name initial or ability details.
                    const iconUrl = marker.sensed ? null : getUnitSpriteUrl(marker.unit.characterId);
                    const markerDark = !marker.sensed && isDarkCreatureCharacterId(marker.unit.characterId);
                    const nameInitial =
                        !marker.sensed && timelineShowsUnitName(marker.unit)
                            ? marker.unit.name?.[0]?.toUpperCase() ?? '?'
                            : '?';
                    const rowKey = `enemy:${marker.unit.id}:${idx}`;
                    const lanePercent = enemyLaneTopPercent(marker.unit.id);
                    const laneTop = `${lanePercent}%`;
                    const highlighted = highlightedUnitIds.has(marker.unit.id);

                    const onMarkerEnter = () => {
                        if (marker.sensed) return;
                        setHover({
                            rowKey,
                            segmentIndex: 0,
                            unit: marker.unit,
                            ability: marker.ability,
                        });
                    };

                    const iconLeft = showAction
                        ? `clamp(8px, ${endPercent}%, calc(100% - 8px))`
                        : cdEndPct !== null
                          ? `clamp(8px, ${cdEndPct}%, calc(100% - 8px))`
                          : null;
                    const iconBg = showAction ? 'bg-red-600' : 'bg-gray-600';

                    return (
                        <React.Fragment key={`${marker.unit.id}-${idx}`}>
                            {cdStartPct !== null && cdWidthPct !== null && (
                                <div
                                    className="pointer-events-none absolute z-20 flex -translate-y-1/2 items-center"
                                    style={{ top: laneTop, left: `${cdStartPct}%`, width: `${cdWidthPct}%`, minWidth: 4, height: 28 }}
                                >
                                    <div className="h-[2px] w-full rounded-full bg-gray-500" />
                                </div>
                            )}
                            {showAction && (
                                <div
                                    className="absolute z-20 flex -translate-y-1/2 cursor-default items-center"
                                    style={{ top: laneTop, left: `${startPercent}%`, width: `${widthPercent}%`, minWidth: 4, height: 28 }}
                                    onPointerEnter={onMarkerEnter}
                                >
                                    {/* Same look as the buff bars: a translucent fill ending in a solid edge. */}
                                    <div className="relative h-[8px] w-full">
                                        <div className="absolute inset-0 bg-red-500/30" />
                                        <div className="absolute inset-y-0 right-0 w-0.5 bg-red-500/90" />
                                    </div>
                                </div>
                            )}
                            {marker.reactionMarks.map((mark, markIndex) => (
                                <ReactionMarkBar
                                    key={`reaction-${mark.start}`}
                                    mark={mark}
                                    windowSeconds={windowSeconds}
                                    isAnchor={idx === 0 && markIndex === 0}
                                    topPercent={lanePercent}
                                    onPointerEnter={() =>
                                        setHover({
                                            rowKey,
                                            segmentIndex: 1 + markIndex,
                                            unit: marker.unit,
                                            ability: marker.ability,
                                            phaseLabel: mark.label,
                                            phaseDescription: mark.description,
                                        })
                                    }
                                />
                            ))}
                            {iconLeft !== null && (
                                <div
                                    className={`absolute flex h-5 w-5 -translate-x-1/2 -translate-y-1/2 cursor-default items-center justify-center overflow-hidden rounded-sm border ${iconBg} ${highlighted ? ENEMY_ICON_HIGHLIGHT_CLASS : 'z-30 border-black'}`}
                                    style={{ top: laneTop, left: iconLeft }}
                                    title={marker.sensed ? 'Unseen enemy' : undefined}
                                    onPointerEnter={onMarkerEnter}
                                >
                                    {iconUrl ? (
                                        <span className="relative block h-full w-full">
                                            <img src={iconUrl} alt="" className="h-full w-full object-contain" />
                                            {markerDark ? (
                                                <span className="pointer-events-none absolute inset-0 mix-blend-multiply bg-[#9966cc]/20" />
                                            ) : null}
                                        </span>
                                    ) : (
                                        <span className="text-[10px] font-bold text-white">{nameInitial}</span>
                                    )}
                                </div>
                            )}
                        </React.Fragment>
                    );
                })}
            </div>
        </div>
    );
}

function collectEnemyMarkers(
    engine: GameEngine,
    windowSeconds: number,
    localPlayerId: string,
): {
    unit: Unit;
    ability: AbilityStatic;
    startFromNow: number;
    endFromNow: number;
    cooldownStartFromNow: number | null;
    cooldownEndFromNow: number | null;
    reactionMarks: TimelineReactionMark[];
    sensed: boolean;
}[] {
    const markers: {
        unit: Unit;
        ability: AbilityStatic;
        startFromNow: number;
        endFromNow: number;
        cooldownStartFromNow: number | null;
        cooldownEndFromNow: number | null;
        reactionMarks: TimelineReactionMark[];
        sensed: boolean;
    }[] = [];
    // Reaction marks only mean something to a player who knows Reactions.
    const showReactionMarks = playerKnowsReactions(engine, localPlayerId);
    const localTeamId = resolveLocalTeamId(engine, localPlayerId);

    for (const unit of engine.units) {
        if (!unit.isAlive() || unit.teamId !== 'enemy') continue;
        const visibility = getTimelineVisibility(engine, localTeamId, unit);
        if (visibility === 'hidden') continue;
        const sensed = visibility === 'sensed';
        for (const active of unit.activeAbilities) {
            const ability = getAbility(active.abilityId);
            if (!ability) continue;
            const { actionStart, actionEnd, cooldownStart, cooldownEnd } = enemyWindowsForAbility(ability, unit, engine);
            if (actionEnd <= actionStart) continue;
            const elapsed = getCastElapsed(unit, active, engine);
            const startFromNow = actionStart - elapsed;
            const endFromNow = actionEnd - elapsed;
            const cooldownStartFromNow = cooldownStart !== null ? cooldownStart - elapsed : null;
            const cooldownEndFromNow = cooldownEnd !== null ? cooldownEnd - elapsed : null;

            // Reaction marks name the ability, so a merely sensed enemy gets none.
            const reactionMarks = showReactionMarks && !sensed
                ? visibleReactionMarks(intervalsForAbility(ability, unit, engine), elapsed, windowSeconds)
                : [];

            const actionVisible = endFromNow > 0 && startFromNow < windowSeconds;
            const cooldownVisible = cooldownEndFromNow !== null && cooldownEndFromNow > 0 &&
                (cooldownStartFromNow ?? 0) < windowSeconds;
            if (!actionVisible && !cooldownVisible && reactionMarks.length === 0) continue;

            markers.push({
                unit,
                ability,
                startFromNow: Math.max(0, startFromNow),
                endFromNow: Math.min(windowSeconds, endFromNow),
                cooldownStartFromNow,
                cooldownEndFromNow,
                reactionMarks,
                sensed,
            });
        }
    }
    return markers;
}

function renderEnemyRow(
    engine: GameEngine,
    windowSeconds: number,
    layout: BattleTimelineLayout,
    setHover: (next: TimelinePanelHover) => void,
    localPlayerId: string,
    highlightedUnitIds: ReadonlySet<string>,
): React.ReactNode {
    const markers = collectEnemyMarkers(engine, windowSeconds, localPlayerId);
    const exposedMarkers = collectEnemyBuffMarkers(engine, resolveLocalTeamId(engine, localPlayerId));

    const labelRow = (
        <div className="flex min-w-0 items-center gap-2 text-xs">
            <div className="flex h-7 w-7 shrink-0 items-center justify-center rounded-sm bg-red-700 text-xs font-bold text-black">
                E
            </div>
            <span
                className={
                    layout === 'rail' ? 'min-w-0 truncate text-gray-200' : 'text-gray-200'
                }
            >
                Enemies
            </span>
        </div>
    );

    const track = renderEnemyTimelineTrack(windowSeconds, markers, exposedMarkers, setHover, highlightedUnitIds);

    if (layout === 'rail') {
        return (
            <div className="flex min-w-0 flex-col gap-1.5">
                {labelRow}
                {track}
            </div>
        );
    }

    return (
        <div className="contents">
            {labelRow}
            {track}
        </div>
    );
}

function castTimelineView(
    ability: AbilityStatic,
    unit: Unit,
    engine: GameEngine,
    elapsed: number,
    windowSeconds: number,
): {
    segments: ReturnType<typeof computeVisiblePrimarySegments>;
    cancelMarks: TimelineCancelMark[];
} {
    const intervals = intervalsForAbility(ability, unit, engine);
    return {
        segments: computeVisiblePrimarySegments(buildPrimaryTimelineSegments(intervals), elapsed, windowSeconds),
        cancelMarks: visibleConditionalCancelMarks(intervals, elapsed, windowSeconds),
    };
}

function renderPlayerTimelineTrack(
    rowKey: string,
    unit: Unit,
    windowSeconds: number,
    segments: {
        phaseId: BattleTimelinePhaseId;
        start: number;
        duration: number;
        label: string;
        description: string;
    }[],
    cancelMarks: TimelineCancelMark[],
    hasTimeline: boolean,
    displayAbility: AbilityStatic,
    previewLevel: 'none' | 'preview' | 'ghost',
    hover: TimelinePanelHover,
    setHover: (next: TimelinePanelHover) => void,
    playaheadAbilityId: string | null,
): React.ReactNode {
    const segmentsOpacityClass = previewLevel === 'preview' ? 'opacity-70' : previewLevel === 'ghost' ? 'opacity-40' : '';
    // Icon stays fully opaque for ghost plans — the faded segments already signal "ghost" status,
    // and dark-coloured SVGs would disappear against the dark background at lower opacity.
    const iconOpacityClass = previewLevel === 'preview' ? 'opacity-70' : '';
    const playaheadIcon = playaheadAbilityId != null && displayAbility.id === playaheadAbilityId;
    const iconBorderClass = playaheadIcon
        ? 'border-green-500 shadow-md shadow-green-500/40'
        : 'border-dark-600';
    return (
        <div className={`relative overflow-hidden rounded-md bg-dark-800/80 ${TIMELINE_TRACK_HEIGHT_CLASS}`}>
            <TimelineTimeRuler windowSeconds={windowSeconds} />
            {hasTimeline && (
                <>
                    <div
                        className={`absolute inset-y-0 left-1 right-1 overflow-hidden rounded-md ${segmentsOpacityClass}`}
                    >
                        {segments.map((seg, idx) => (
                            <TimelinePhaseSegment
                                key={idx}
                                phase={seg.phaseId}
                                leftPercent={(seg.start / windowSeconds) * 100}
                                widthPercent={(seg.duration / windowSeconds) * 100}
                                label={seg.label}
                                description={seg.description}
                                isHighlighted={
                                    hover?.rowKey === rowKey && hover.segmentIndex === idx
                                }
                                onPointerEnter={() =>
                                    setHover({
                                        rowKey,
                                        segmentIndex: idx,
                                        unit,
                                        ability: displayAbility,
                                        phaseLabel: seg.label,
                                        phaseDescription: seg.description,
                                    })
                                }
                            />
                        ))}
                        {cancelMarks.map((mark, markIndex) => (
                            <TimelinePhaseSegment
                                key={`cancel-${markIndex}`}
                                phase="cancel"
                                leftPercent={(mark.start / windowSeconds) * 100}
                                widthPercent={(mark.duration / windowSeconds) * 100}
                                label={mark.label}
                                description={mark.description}
                                isHighlighted={
                                    hover?.rowKey === rowKey && hover.segmentIndex === segments.length + markIndex
                                }
                                onPointerEnter={() =>
                                    setHover({
                                        rowKey,
                                        segmentIndex: segments.length + markIndex,
                                        unit,
                                        ability: displayAbility,
                                        phaseLabel: mark.label,
                                        phaseDescription: mark.description,
                                    })
                                }
                            />
                        ))}
                    </div>
                    {/* Keep icon inside the track so the sidebar does not gain horizontal scroll */}
                    <div
                        className={`pointer-events-none absolute top-[36%] right-1 z-10 flex h-7 w-7 -translate-y-1/2 items-center justify-center rounded-md border bg-surface-light text-[10px] text-gray-100 shadow-sm ${iconBorderClass} ${iconOpacityClass}`}
                        title={displayAbility.name}
                    >
                        <AbilityIconBox html={displayAbility.image} className="h-5 w-5" />
                    </div>
                </>
            )}
        </div>
    );
}

function renderPlayerUnitTimelineUnified(
    engine: GameEngine,
    unit: Unit,
    playerId: string,
    player: PlayerState,
    windowSeconds: number,
    localPlayerId: string,
    previewAbility: AbilityStatic | null | undefined,
    previewOrderUnitId: string | null | undefined,
    ghostPlans: Record<string, GhostPlanData | null> | undefined,
    compact: boolean,
    /** When global rail is expanded, toggles this row between expanded (timeline + hp bar) and compact strip. */
    toggleRowContractOrExpand: (() => void) | null,
    hover: TimelinePanelHover,
    setHover: (next: TimelinePanelHover) => void,
    playaheadAbilityId: string | null = null,
): React.ReactNode {
    const now = engine.gameTime;
    const rowKey = `player:${playerId}:${unit.id}`;
    const alive = unit.isAlive();
    const hpPct = unit.maxHp > 0 ? Math.round((unit.hp / unit.maxHp) * 100) : 0;
    const hpInjuryPct = unit.maxHp > 0 ? (unit.hpInjury / unit.maxHp) * 100 : 0;
    const barClass = hpBarColorClass(unit.hp, unit.maxHp, alive);
    const effectiveMaxHp = Math.ceil(unit.getEffectiveMaxHp());
    const totalShieldHp = getTotalShieldHp(unit);
    // Shield overlay width, expressed as % of the bar's full maxHp span, capped at the
    // available capacity so it never bleeds into injury.
    const injuryStartGlobal = unit.maxHp - unit.hpInjury;
    const shieldGlobalWidth = Math.max(0, Math.min(totalShieldHp, injuryStartGlobal));
    const shieldPct = unit.maxHp > 0 ? (shieldGlobalWidth / unit.maxHp) * 100 : 0;

    const showPreview = !!(
        playerId === localPlayerId &&
        previewOrderUnitId &&
        unit.id === previewOrderUnitId &&
        previewAbility
    );

    const ghostPlanRaw =
        !showPreview && playerId !== localPlayerId
            ? (ghostPlans?.[playerId] ?? null)
            : null;
    const ghostPlan = ghostPlanRaw?.sequentialTargeting ? null : ghostPlanRaw;
    const ghostAbility = ghostPlan?.unitId === unit.id ? getAbility(ghostPlan.abilityId) : null;

    const active = unit.activeAbilities[0];
    const ability = active ? getAbility(active.abilityId) : null;

    let segments: {
        phaseId: BattleTimelinePhaseId;
        start: number;
        duration: number;
        label: string;
        description: string;
    }[] = [];
    let cancelMarks: TimelineCancelMark[] = [];
    let previewLevel: 'none' | 'preview' | 'ghost' = 'none';

    let isWaitLockout = false;
    if (active && ability) {
        // A real cast in progress (including ITS playahead) always wins over a stale
        // order-submission preview — the engine state is live and must drive the timeline.
        const view = castTimelineView(ability, unit, engine, getCastElapsed(unit, active, engine), windowSeconds);
        segments = view.segments;
        cancelMarks = view.cancelMarks;
    } else if (showPreview && previewAbility) {
        const view = castTimelineView(previewAbility, unit, engine, 0, windowSeconds);
        segments = view.segments;
        cancelMarks = view.cancelMarks;
        previewLevel = 'preview';
    } else if (unit.isInWaitLockout() && unit.waitMaxEndTime !== null) {
        const waitDuration = getTotalAbilityDurationForCast(WaitAbility, unit, engine);
        const elapsed = Math.max(0, waitDuration - (unit.waitMaxEndTime - now));
        const view = castTimelineView(WaitAbility, unit, engine, elapsed, windowSeconds);
        segments = view.segments;
        cancelMarks = view.cancelMarks;
        isWaitLockout = true;
    } else if (ghostAbility) {
        const view = castTimelineView(ghostAbility, unit, engine, 0, windowSeconds);
        segments = view.segments;
        cancelMarks = view.cancelMarks;
        previewLevel = 'ghost';
    }

    const displayAbility =
        ability ?? (isWaitLockout ? WaitAbility : null) ?? (showPreview ? previewAbility : null) ?? ghostAbility ?? null;
    const hasTimeline = !!(displayAbility && segments.length > 0 && alive);

    const track =
        hasTimeline && displayAbility
            ? renderPlayerTimelineTrack(
                  rowKey,
                  unit,
                  windowSeconds,
                  segments,
                  cancelMarks,
                  true,
                  displayAbility,
                  previewLevel,
                  hover,
                  setHover,
                  playaheadAbilityId,
              )
            : <IdleTimelineTrack unit={alive ? unit : null} engine={engine} windowSeconds={windowSeconds} />;

    const iconEl = (
        <UnitRailIcon unit={unit} playerColor={player.color} playerNameFallback={player.name} />
    );

    if (compact) {
        return (
            <div
                key={unit.id}
                className="relative min-w-0 overflow-hidden rounded-md border border-white py-1 pr-1"
            >
                <div className="pointer-events-none absolute inset-0 bg-black" aria-hidden />
                <div
                    className={`pointer-events-none absolute left-0 top-0 bottom-0 rounded-l-md ${barClass} opacity-35`}
                    style={{ width: `${hpPct}%` }}
                    aria-hidden
                />
                <div className="relative z-10 flex min-w-0 items-center gap-2 pl-1">
                    {iconEl}
                    {timelineShowsUnitName(unit) && (
                        <span className="min-w-0 max-w-[45%] shrink truncate text-[11px] text-gray-100" title={unit.name}>
                            {unit.name}
                        </span>
                    )}
                    <div className="min-w-0 flex-1">
                        <UnitBuffIconRow
                            unit={unit}
                            gameTime={engine.gameTime}
                            roundNumber={engine.roundNumber}
                            align="end"
                        />
                    </div>
                    <span className="shrink-0 text-[10px] text-gray-400">
                        ({Math.ceil(unit.hp)}/{effectiveMaxHp})
                    </span>
                    {toggleRowContractOrExpand != null && (
                        <button
                            type="button"
                            className="flex shrink-0 items-center justify-center rounded p-0.5 text-primary hover:bg-dark-700/90"
                            onClick={toggleRowContractOrExpand}
                            aria-label="Expand unit row"
                            title="Expand"
                        >
                            <Maximize2 className="h-3.5 w-3.5" aria-hidden strokeWidth={2} />
                        </button>
                    )}
                </div>
                <div className="relative z-10 pl-1 pt-0.5">
                    <TimelineResourceBars unit={unit} />
                </div>
            </div>
        );
    }

    return (
        <div key={unit.id} className="flex min-w-0 flex-col gap-1 border-b border-dark-700/40 pb-2 last:border-b-0">
            <div className="flex min-w-0 items-center gap-2">
                {iconEl}
                {timelineShowsUnitName(unit) && (
                    <span className="min-w-0 max-w-[45%] shrink truncate text-xs font-medium text-gray-100" title={unit.name}>
                        {unit.name}
                    </span>
                )}
                <div className="min-w-0 flex-1">
                    <UnitBuffIconRow
                        unit={unit}
                        gameTime={engine.gameTime}
                        roundNumber={engine.roundNumber}
                        align="end"
                    />
                </div>
                {toggleRowContractOrExpand != null && (
                    <button
                        type="button"
                        className="flex shrink-0 items-center justify-center rounded p-0.5 text-primary hover:bg-dark-700/90"
                        onClick={toggleRowContractOrExpand}
                        aria-label="Contract unit row"
                        title="Contract"
                    >
                        <Minimize2 className="h-3.5 w-3.5" aria-hidden strokeWidth={2} />
                    </button>
                )}
            </div>
            <div className="flex min-w-0 items-center gap-2 pl-0">
                <span className="flex shrink-0 items-center gap-1 text-[10px] text-gray-400">
                    <Heart size={10} className="shrink-0 text-red-400" aria-hidden />
                    <span className="tabular-nums">{Math.ceil(unit.hp)}/{effectiveMaxHp}</span>
                </span>
                <div className="relative h-1.5 min-w-0 flex-1 overflow-hidden rounded-full bg-green-950">
                    <div className={`absolute left-0 top-0 h-full rounded-full ${barClass}`} style={{ width: `${hpPct}%` }} />
                    {shieldPct > 0 && (
                        <div
                            className="absolute left-0 top-0 h-full rounded-full"
                            style={{ width: `${shieldPct}%`, backgroundColor: SHIELD_RESOURCE_COLOR, opacity: 0.55 }}
                        />
                    )}
                    {hpInjuryPct > 0 && (
                        <div
                            className="absolute top-0 h-full rounded-full bg-black"
                            style={{ right: 0, width: `${hpInjuryPct}%` }}
                        />
                    )}
                </div>
                {totalShieldHp > 0 && (
                    <span
                        className="flex shrink-0 items-center gap-1 text-[10px] tabular-nums"
                        style={{ color: SHIELD_RESOURCE_COLOR }}
                    >
                        {Math.ceil(totalShieldHp)}
                        <Shield size={10} className="shrink-0" aria-hidden />
                    </span>
                )}
            </div>
            <TimelineResourceBars unit={unit} />
            {track}
        </div>
    );
}

function renderPlayerRow(
    engine: GameEngine,
    playerId: string,
    player: PlayerState,
    windowSeconds: number,
    localPlayerId: string,
    previewAbility: AbilityStatic | null | undefined,
    ghostPlans: Record<string, GhostPlanData | null> | undefined,
    layout: BattleTimelineLayout,
    hover: TimelinePanelHover,
    setHover: (next: TimelinePanelHover) => void,
    playaheadAbilityId: string | null = null,
): React.ReactNode {
    const now = engine.gameTime;
    const unit = engine.units.find((u) => u.ownerId === playerId && u.isAlive());
    const rowKey = `player:${playerId}`;

    const avatar = (
        <div
            className="flex h-7 w-7 shrink-0 items-center justify-center rounded-sm text-xs font-bold text-black"
            style={{ backgroundColor: player.color }}
            title={player.name}
        >
            {player.name?.[0]?.toUpperCase() ?? '?'}
        </div>
    );

    if (!unit) {
        const stripLabel = (
            <div className="flex min-w-0 items-center gap-2 text-xs">
                {avatar}
                <span
                    className={layout === 'rail' ? 'min-w-0 truncate text-gray-200' : 'text-gray-200'}
                    title={player.name}
                >
                    {player.name}
                </span>
            </div>
        );

        const emptyTrack = (
            <div className={`relative overflow-hidden rounded-md bg-dark-800/80 ${TIMELINE_TRACK_HEIGHT_CLASS}`}>
                <TimelineTimeRuler windowSeconds={windowSeconds} />
            </div>
        );

        if (layout === 'rail') {
            return (
                <div key={playerId} className="flex min-w-0 flex-col gap-1.5">
                    {stripLabel}
                    {emptyTrack}
                </div>
            );
        }

        return (
            <div className="contents" key={playerId}>
                {stripLabel}
                {emptyTrack}
            </div>
        );
    }

    const active = unit.activeAbilities[0];
    const ability = active ? getAbility(active.abilityId) : null;
    const isLocalPlayer = playerId === localPlayerId;
    const showPreview = !!(isLocalPlayer && previewAbility);

    const ghostPlanRaw =
        !showPreview && playerId !== localPlayerId
            ? (ghostPlans?.[playerId] ?? null)
            : null;
    const ghostPlan = ghostPlanRaw?.sequentialTargeting ? null : ghostPlanRaw;
    const ghostAbility = ghostPlan?.unitId === unit.id ? getAbility(ghostPlan.abilityId) : null;

    let segments: {
        phaseId: BattleTimelinePhaseId;
        start: number;
        duration: number;
        label: string;
        description: string;
    }[] = [];
    let cancelMarks: TimelineCancelMark[] = [];
    let previewLevel: 'none' | 'preview' | 'ghost' = 'none';

    let isWaitLockout = false;
    if (active && ability) {
        // A real cast in progress (including ITS playahead) always wins over a stale
        // order-submission preview — the engine state is live and must drive the timeline.
        const view = castTimelineView(ability, unit, engine, getCastElapsed(unit, active, engine), windowSeconds);
        segments = view.segments;
        cancelMarks = view.cancelMarks;
    } else if (showPreview && previewAbility) {
        const view = castTimelineView(previewAbility, unit, engine, 0, windowSeconds);
        segments = view.segments;
        cancelMarks = view.cancelMarks;
        previewLevel = 'preview';
    } else if (unit.isInWaitLockout() && unit.waitMaxEndTime !== null) {
        const waitDuration = getTotalAbilityDurationForCast(WaitAbility, unit, engine);
        const elapsed = Math.max(0, waitDuration - (unit.waitMaxEndTime - now));
        const view = castTimelineView(WaitAbility, unit, engine, elapsed, windowSeconds);
        segments = view.segments;
        cancelMarks = view.cancelMarks;
        isWaitLockout = true;
    } else if (ghostAbility) {
        const view = castTimelineView(ghostAbility, unit, engine, 0, windowSeconds);
        segments = view.segments;
        cancelMarks = view.cancelMarks;
        previewLevel = 'ghost';
    }

    const displayAbility =
        ability ?? (isWaitLockout ? WaitAbility : null) ?? (showPreview ? previewAbility : null) ?? ghostAbility ?? null;
    const hasTimeline = !!(displayAbility && segments.length > 0);

    const track =
        hasTimeline && displayAbility
            ? renderPlayerTimelineTrack(
                  rowKey,
                  unit,
                  windowSeconds,
                  segments,
                  cancelMarks,
                  true,
                  displayAbility,
                  previewLevel,
                  hover,
                  setHover,
                  playaheadAbilityId,
              )
            : <IdleTimelineTrack unit={unit} engine={engine} windowSeconds={windowSeconds} />;

    if (layout === 'rail') {
        return (
            <div key={playerId} className="flex min-w-0 flex-col gap-1.5">
                <div className="flex min-w-0 items-center gap-2 text-xs">
                    {avatar}
                    <span className="min-w-0 truncate text-gray-200" title={player.name}>
                        {player.name}
                        {player.isHost && (
                            <span className="ml-1 text-[10px] text-primary">(HOST)</span>
                        )}
                    </span>
                </div>
                {track}
            </div>
        );
    }

    // Active Frame Time Lock: dim the row of a unit the open lock freezes.
    const rowOpacity = lockRowOpacity(engine, unit.id);
    return (
        <div className="contents" key={playerId}>
            <div
                className="flex min-w-0 items-center gap-2 text-xs"
                style={rowOpacity < 1 ? { opacity: rowOpacity } : undefined}
            >
                {avatar}
                <span className="min-w-0 truncate text-gray-200" title={player.name}>
                    {player.name}
                    {player.isHost && (
                        <span className="ml-1 text-[10px] text-primary">(HOST)</span>
                    )}
                </span>
            </div>
            {rowOpacity < 1 ? (
                <div className="min-w-0" style={{ opacity: rowOpacity }}>{track}</div>
            ) : track}
        </div>
    );
}

/** Small label shown while an Active Frame Time Lock is open (frozen units are dimmed). */
function TimeLockBadge() {
    return (
        <span
            data-classname="TimeLockBadge"
            className="rounded bg-slate-500/30 px-1.5 py-0.5 text-[10px] font-semibold uppercase tracking-wide text-slate-200"
            title="Active Frame Time Lock: only the casting unit, its attack and what it struck are moving"
        >
            {LOCK_TIMELINE_LABEL}
        </span>
    );
}

export default function BattleTimeline(props: BattleTimelineProps) {
    const roundTime = props.engine.gameTime - (props.engine.roundNumber - 1) * ROUND_DURATION;
    const roundClock: TimelineRoundClock = { roundTime, roundNumber: props.engine.roundNumber };
    return (
        <TimelineRoundTimeContext.Provider value={roundClock}>
            <BattleTimelineBody {...props} />
        </TimelineRoundTimeContext.Provider>
    );
}

function BattleTimelineBody({
    engine,
    players,
    localPlayerId,
    windowSeconds = 2,
    previewAbility = null,
    previewOrderUnitId = null,
    ghostPlans,
    playerTileOrderContext = null,
    showWebRtcConnectionStatus = false,
    layout = 'strip',
    playaheadAbilityId = null,
    highlightedUnitIds = NO_HIGHLIGHTED_UNITS,
}: BattleTimelineProps) {
    const orderContext = useMemo(
        () => resolveTimelineOrderContext(engine, playerTileOrderContext),
        [engine, playerTileOrderContext],
    );
    const [panelHover, setPanelHover] = useState<TimelinePanelHover>(null);
    const [railCompact, setRailCompact] = useState(() => {
        try {
            return typeof localStorage !== 'undefined' && localStorage.getItem(RAIL_COMPACT_STORAGE_KEY) === '1';
        } catch {
            return false;
        }
    });
    /** When the rail is in expanded mode (`railCompact === false`), each unit row can collapse to the compact strip. */
    const [railCollapsedUnitIds, setRailCollapsedUnitIds] = useState<Record<string, true>>({});
    const toggleRailCollapsedUnitId = useCallback((unitId: string) => {
        setRailCollapsedUnitIds((prev) => {
            const next = { ...prev };
            if (unitId in next) {
                delete next[unitId];
            } else {
                next[unitId] = true;
            }
            return next;
        });
    }, []);

    const handlePanelPointerLeave = useCallback((e: React.PointerEvent<HTMLDivElement>) => {
        // relatedTarget is EventTarget | null — can be Window or other non-Node targets; contains() requires a Node.
        const next = e.relatedTarget;
        if (next instanceof Node && e.currentTarget.contains(next)) {
            return;
        }
        setPanelHover(null);
    }, []);

    const orderedPlayers = useMemo(() => {
        const entries = Object.entries(players);
        entries.sort((a, b) => {
            if (a[0] === localPlayerId) return -1;
            if (b[0] === localPlayerId) return 1;
            return a[1].name.localeCompare(b[1].name);
        });
        return entries;
    }, [players, localPlayerId]);

    const flyout = (() => {
        if (!panelHover) return null;
        const flyoutProps: TimelineHoverFlyoutProps = {
            unit: panelHover.unit,
            ability: panelHover.ability,
            phaseLabel: panelHover.phaseLabel,
            phaseDescription: panelHover.phaseDescription,
        };
        return (
            <div
                className="pointer-events-none absolute top-1/2 left-full z-[200] ml-5 -translate-y-1/2"
                aria-hidden
            >
                <TimelineHoverFlyout {...flyoutProps} />
            </div>
        );
    })();

    const lockOpen = isLockOpen(engine);
    const stripBody = (
        <>
            {lockOpen && (
                <div className="col-span-2 flex items-center">
                    <TimeLockBadge />
                </div>
            )}
            {renderEnemyRow(engine, windowSeconds, 'strip', setPanelHover, localPlayerId, highlightedUnitIds)}
            {orderedPlayers.map(([playerId, player]) =>
                renderPlayerRow(
                    engine,
                    playerId,
                    player,
                    windowSeconds,
                    localPlayerId,
                    previewAbility,
                    ghostPlans,
                    'strip',
                    panelHover,
                    setPanelHover,
                    playaheadAbilityId,
                ),
            )}
        </>
    );

    if (layout === 'rail') {
        return (
            <div
                className="relative flex h-full min-h-0 min-w-0 flex-col bg-dark-900/95"
                onPointerLeave={handlePanelPointerLeave}
            >
                <div className="flex shrink-0 items-center justify-between gap-2 border-b border-dark-700/80 px-2 py-1.5">
                    <span className="text-[10px] font-semibold uppercase tracking-wide text-gray-500">
                        Party and actions
                    </span>
                    {lockOpen && <TimeLockBadge />}
                    <button
                        type="button"
                        className="shrink-0 rounded px-2 py-0.5 text-[10px] font-medium text-primary hover:bg-dark-700"
                        onClick={() => {
                            setRailCompact((c) => {
                                const next = !c;
                                if (next) {
                                    setRailCollapsedUnitIds({});
                                }
                                try {
                                    localStorage.setItem(RAIL_COMPACT_STORAGE_KEY, next ? '1' : '0');
                                } catch {
                                    /* ignore */
                                }
                                return next;
                            });
                        }}
                    >
                        {railCompact ? 'Expanded' : 'Compact'}
                    </button>
                </div>
                <div className="min-h-0 min-w-0 flex-1 overflow-y-auto px-2 py-2 [scrollbar-gutter:stable]">
                    <div className="flex min-w-0 flex-col gap-3">
                        {renderEnemyRow(engine, windowSeconds, 'rail', setPanelHover, localPlayerId, highlightedUnitIds)}
                        <hr
                            className="border-0 border-t border-gray-500/80"
                            aria-hidden
                        />
                        {orderedPlayers.map(([playerId, player]) => {
                            const units = playerControlledUnitsForOwner(engine, playerId);
                            return (
                                <div key={playerId} className="flex min-w-0 flex-col gap-1.5">
                                    <PlayerTile
                                        variant="small"
                                        player={player}
                                        indicatorColor={resolvePlayerTileIndicatorColor(
                                            playerId,
                                            orderContext,
                                            ghostPlans?.[playerId] ?? null,
                                        )}
                                        webRtcConnected={
                                            showWebRtcConnectionStatus
                                                ? playerId === localPlayerId || player.isConnected !== false
                                                : undefined
                                        }
                                    />
                                    {units.length === 0 ? (
                                        <div className="rounded-md bg-dark-800/50 px-2 py-1 text-[10px] text-gray-500">
                                            No unit in battle
                                        </div>
                                    ) : (
                                        <div className="flex flex-col gap-2">
                                            {units.map((unit) => {
                                                const compactThisUnit =
                                                    railCompact || !!railCollapsedUnitIds[unit.id];
                                                const rowToggle = railCompact
                                                    ? null
                                                    : () => toggleRailCollapsedUnitId(unit.id);
                                                const rowEl = renderPlayerUnitTimelineUnified(
                                                    engine,
                                                    unit,
                                                    playerId,
                                                    player,
                                                    windowSeconds,
                                                    localPlayerId,
                                                    previewAbility,
                                                    previewOrderUnitId,
                                                    ghostPlans,
                                                    compactThisUnit,
                                                    rowToggle,
                                                    panelHover,
                                                    setPanelHover,
                                                    playaheadAbilityId,
                                                );
                                                const rowOpacity = lockRowOpacity(engine, unit.id);
                                                return rowOpacity < 1 ? (
                                                    <div key={unit.id} style={{ opacity: rowOpacity }}>{rowEl}</div>
                                                ) : rowEl;
                                            })}
                                        </div>
                                    )}
                                </div>
                            );
                        })}
                    </div>
                </div>
                {flyout}
            </div>
        );
    }

    return (
        <div className="w-full flex-shrink-0 bg-dark-900/95 px-3 py-2">
            <div
                className="relative w-full min-w-0"
                onPointerLeave={handlePanelPointerLeave}
            >
                <div className="grid grid-cols-[auto,1fr] gap-x-3 gap-y-2">{stripBody}</div>
                {flyout}
            </div>
        </div>
    );
}
