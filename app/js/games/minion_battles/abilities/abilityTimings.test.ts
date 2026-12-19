import { describe, expect, it } from 'vitest';
import {
    AbilityPhase,
    activeTimingIds,
    buildPrimaryTimelineSegments,
    TIMELINE_CANCEL_MARK_LABEL,
    TIMELINE_CANCEL_SECTION_SECONDS,
    TIMELINE_REACTION_MARK_LABEL,
    TIMELINE_REACTION_SECTION_SECONDS,
    visibleReactionMarks,
    visibleConditionalCancelMarks,
    computeTickElapsed,
    elapsedIsInCoopCooldown,
    enteredTimingIds,
    exitedTimingIds,
    getTotalAbilityDuration,
    getTotalAbilityDurationForCast,
    getTotalAbilityDurationFromIntervals,
    getTrackTargetCutoffElapsed,
    normalizeAbilityTimingsToIntervals,
    normalizeLegacyAbilityTimings,
    resolveAbilityTimingEntries,
    trackingWindowEnd,
    withJuggernautBeforeCooldown,
} from './abilityTimings';

describe('trackingWindowEnd', () => {
    it('is the latest end of the tracking-tagged intervals, or 0 without any', () => {
        expect(trackingWindowEnd([
            { id: 'w', start: 0, end: 2, abilityPhase: AbilityPhase.Windup },
        ])).toBe(0);
        expect(trackingWindowEnd([
            { id: 't1', start: 0, end: 0.5, abilityPhase: AbilityPhase.Windup, tags: ['tracking'] },
            { id: 't2', start: 0.5, end: 0.75, abilityPhase: AbilityPhase.Windup, tags: ['tracking', 'juggernaut'] },
            { id: 'w', start: 0.75, end: 1.5, abilityPhase: AbilityPhase.Windup, tags: ['juggernaut'] },
        ])).toBe(0.75);
    });
});

describe('normalizeLegacyAbilityTimings', () => {
    it('produces sequential half-open intervals whose max end equals sum of durations', () => {
        const legacy = [
            { duration: 0.25, abilityPhase: AbilityPhase.Windup },
            { duration: 0.25, abilityPhase: AbilityPhase.Active },
            { duration: 1.0, abilityPhase: AbilityPhase.Cooldown },
        ];
        const intervals = normalizeLegacyAbilityTimings(legacy);
        expect(intervals.map((i) => i.start)).toEqual([0, 0.25, 0.5]);
        expect(intervals.map((i) => i.end)).toEqual([0.25, 0.5, 1.5]);
        expect(getTotalAbilityDurationFromIntervals(intervals)).toBe(1.5);
    });
});

describe('activeTimingIds (half-open)', () => {
    const intervals = [
        { id: 'a', start: 0, end: 1, abilityPhase: AbilityPhase.Windup },
        { id: 'b', start: 1, end: 2, abilityPhase: AbilityPhase.Active },
    ];

    it('treats elapsed === end as inactive', () => {
        expect(activeTimingIds(1, intervals).has('a')).toBe(false);
        expect(activeTimingIds(1, intervals).has('b')).toBe(true);
    });

    it('includes start boundary', () => {
        expect(activeTimingIds(0, intervals).has('a')).toBe(true);
    });
});

describe('enteredTimingIds / exitedTimingIds', () => {
    const intervals = [
        { id: 'w', start: 0, end: 0.3, abilityPhase: AbilityPhase.Windup },
        { id: 'c', start: 0.3, end: 1, abilityPhase: AbilityPhase.Cooldown },
    ];

    it('detects crossing into second interval', () => {
        const entered = enteredTimingIds(0.2, 0.31, intervals);
        expect(entered.has('c')).toBe(true);
        expect(entered.has('w')).toBe(false);
    });

    it('detects exit at end boundary', () => {
        const exited = exitedTimingIds(0.29, 0.3, intervals);
        expect(exited.has('w')).toBe(true);
    });

    it('detects start=0 interval entry on first cast tick (prevElapsed=0)', () => {
        const startZero = [
            { id: 'active', start: 0, end: 0.1, abilityPhase: AbilityPhase.Active },
        ];
        const entered = enteredTimingIds(0, 1 / 60, startZero);
        expect(entered.has('active')).toBe(true);
    });

    it('does not re-enter when prevElapsed equals interval start (throw rock active at 0.3)', () => {
        const throwRockLike = [
            { id: 'windup', start: 0, end: 0.3, abilityPhase: AbilityPhase.Windup },
            { id: 'active', start: 0.3, end: 0.4, abilityPhase: AbilityPhase.Active },
        ];
        const dt = 1 / 60;
        const firstCross = enteredTimingIds(0.3 - dt, 0.3, throwRockLike);
        expect(firstCross.has('active')).toBe(true);
        const secondTick = enteredTimingIds(0.3, 0.3 + dt, throwRockLike);
        // Raw enteredTimingIds re-fires at prev===start; unitAbilityTick dedupes onSetup.
        expect(secondTick.has('active')).toBe(true);
    });

    it('detects knock active entry at t=0.25 stepping at 1/60', () => {
        const knockLike = [
            { id: 'windup', start: 0, end: 0.25, abilityPhase: AbilityPhase.Windup },
            { id: 'active', start: 0.25, end: 0.35, abilityPhase: AbilityPhase.Active },
            { id: 'cooldown', start: 0.35, end: 1.3, abilityPhase: AbilityPhase.Cooldown },
        ];
        const intervals = normalizeAbilityTimingsToIntervals(knockLike);
        const dt = 1 / 60;
        let activeEntries = 0;
        for (let step = 1; step <= 20; step++) {
            const next = step * dt;
            const prev = next - dt;
            const entered = enteredTimingIds(prev, next, intervals);
            if ([...entered].some((id) => id.includes('active'))) activeEntries++;
        }
        // First crossing + one duplicate at prev===start (deduped in unitAbilityTick).
        expect(activeEntries).toBe(2);
    });
});

describe('enteredTimingIds for a cast opened mid-fight (startTime = accumulated gameTime)', () => {
    const dt = 1 / 60;
    const intervals = normalizeAbilityTimingsToIntervals([
        { id: 'w', start: 0, end: 0.2, abilityPhase: AbilityPhase.Windup },
        { id: 'a', start: 0.2, end: 0.2 + dt, abilityPhase: AbilityPhase.Active },
        { id: 'c', start: 0.2 + dt, end: 1, abilityPhase: AbilityPhase.Cooldown },
    ]);

    // A cast opened between ticks takes `startTime = engine.gameTime`, where gameTime is a sum of many `+= dt`.
    // `(gameTime + dt) - startTime - dt` is then a few ULPs off 0 (e.g. ~3e-18), and the start-0 interval must still
    // enter, as it would for a cast starting at gameTime 0. (Later one-tick intervals are not checked: drift between
    // one tick's nextElapsed and the next tick's recomputed prevElapsed can still skip them, rarely.)
    it('enters the start-0 interval for any cast start tick', () => {
        const misses: string[] = [];
        let castStart = 0;
        for (let startTick = 0; startTick < 1200; startTick++) {
            const entries = new Map<string, number>();
            let gameTime = castStart;
            for (let step = 1; step <= 70; step++) {
                gameTime += dt;
                const { prevElapsed, nextElapsed } = computeTickElapsed(gameTime, dt, castStart);
                for (const id of enteredTimingIds(prevElapsed, nextElapsed, intervals)) {
                    entries.set(id, (entries.get(id) ?? 0) + 1);
                }
            }
            if (!entries.has('w')) misses.push(`w@tick${startTick}`);
            castStart += dt;
        }
        expect(misses).toEqual([]);
    });
});

describe('computeTickElapsed (lookahead vs real-tick call-site parity)', () => {
    const dt = 1 / 60;

    /**
     * Simulates the two call-site patterns side by side: the pre-tick lookahead
     * (selectTargetLookahead.ts) computes `computeTickElapsed(gameTime + dt, ...)` BEFORE
     * gameTime advances; the real tick (unitAbilityTick.ts) computes
     * `computeTickElapsed(gameTime, ...)` AFTER it advances. Both must agree bit-for-bit
     * at every step, and the fake 'active' interval must be detected as entered.
     */
    function stepAndCheckParity(duration: number, maxSteps: number): number {
        const intervals = normalizeAbilityTimingsToIntervals([
            { id: 'w', start: 0, end: duration, abilityPhase: AbilityPhase.Windup },
            { id: 'a', start: duration, end: duration + dt, abilityPhase: AbilityPhase.Active },
        ]);
        const startTime = 0;
        let gameTime = startTime;
        let activeEntries = 0;

        for (let step = 1; step <= maxSteps; step++) {
            const lookahead = computeTickElapsed(gameTime + dt, dt, startTime);
            gameTime += dt;
            const real = computeTickElapsed(gameTime, dt, startTime);

            expect(lookahead.nextElapsed).toBe(real.nextElapsed);
            expect(lookahead.prevElapsed).toBe(real.prevElapsed);

            if (enteredTimingIds(real.prevElapsed, real.nextElapsed, intervals).has('a')) {
                activeEntries++;
            }
        }
        return activeEntries;
    }

    // Durations reached via the SAME repeated-`+= dt` accumulation GameEngine.fixedUpdate
    // uses for gameTime — n * dt (single multiplication) can land a couple of ULPs off the
    // accumulated value, which would make the 1-tick-wide interval window fall *between*
    // two sweep steps for reasons unrelated to computeTickElapsed itself. n = 1..120 covers
    // up to 2s — well past Protect's historical 6-tick / 0.1s failure and any plausible
    // windup/active/cooldown length.
    function accumulatedTicksElapsed(n: number): number {
        let t = 0;
        for (let i = 0; i < n; i++) t += dt;
        return t;
    }
    const alignedTickCounts = Array.from({ length: 120 }, (_, i) => i + 1);

    it.each(alignedTickCounts)(
        'prevElapsed/nextElapsed agree bit-for-bit for aligned duration n=%i ticks',
        (n) => {
            const activeEntries = stepAndCheckParity(accumulatedTicksElapsed(n), n + 2);
            // The interval must be detected as entering at least once (one crossing, plus
            // occasionally a duplicate at prev===start — see the "knock active entry" test
            // above). The parity assertions inside stepAndCheckParity are the actual
            // regression guard for this sweep.
            expect(activeEntries).toBeGreaterThanOrEqual(1);
        },
    );

    // Non-tick-aligned durations for contrast — these never land exactly on a step
    // boundary, exercising the "ordinary" floating case alongside the aligned sweep above.
    it.each([0.05, 0.137, 1 / 3, 2.5])(
        'prevElapsed/nextElapsed agree bit-for-bit for non-aligned duration %f',
        (duration) => {
            const activeEntries = stepAndCheckParity(duration, Math.ceil(duration / dt) + 3);
            expect(activeEntries).toBeGreaterThanOrEqual(1);
        },
    );
});

describe('getTotalAbilityDuration', () => {
    it('uses max(end) when intervals overlap', () => {
        const ability = {
            id: 'test',
            abilityTimings: [
                { id: 'x', start: 0, end: 3, abilityPhase: AbilityPhase.Windup },
                { id: 'y', start: 2, end: 4, abilityPhase: AbilityPhase.Active },
            ],
        };
        expect(getTotalAbilityDuration(ability)).toBe(4);
    });

    it('throws when abilityTimings is empty', () => {
        expect(() =>
            getTotalAbilityDuration({ id: 'empty', abilityTimings: [] }),
        ).toThrow(/non-empty abilityTimings/);
    });
});

describe('resolveAbilityTimingEntries / getTotalAbilityDurationForCast', () => {
    it('uses getAbilityTimings when provided', () => {
        const ability = {
            id: 'dyn',
            abilityTimings: [{ id: 'a', start: 0, end: 1, abilityPhase: AbilityPhase.Windup }],
            getAbilityTimings: () => [
                { id: 'b', start: 0, end: 2.5, abilityPhase: AbilityPhase.Active },
            ],
        };
        expect(resolveAbilityTimingEntries(ability)).toEqual(ability.getAbilityTimings());
        expect(getTotalAbilityDuration(ability)).toBe(1);
        expect(getTotalAbilityDurationForCast(ability)).toBe(2.5);
    });
});

describe('getTrackTargetCutoffElapsed', () => {
    // Two Active-phase intervals so the labelled one ('strike2') survives applyCoopTailSplit
    // unchanged (its own end defines the tail boundary) — see coop tail split tests below for
    // why a plain trailing Cooldown interval id would not survive normalization intact.
    const intervals = [
        { id: 'windup', start: 0, end: 0.6, abilityPhase: AbilityPhase.Windup },
        { id: 'strike', start: 0.6, end: 0.7, abilityPhase: AbilityPhase.Active },
        { id: 'strike2', start: 0.7, end: 0.8, abilityPhase: AbilityPhase.Active },
    ];

    it('falls back to prefireTime when trackTargetUntilLabel is unset', () => {
        const ability = { id: 'x', abilityTimings: intervals, prefireTime: 0.6 };
        expect(getTrackTargetCutoffElapsed(ability)).toBe(0.6);
    });

    it('falls back to prefireTime when the labelled interval is not found', () => {
        const ability = {
            id: 'x',
            abilityTimings: intervals,
            prefireTime: 0.6,
            trackTargetUntilLabel: 'no_such_label',
        };
        expect(getTrackTargetCutoffElapsed(ability)).toBe(0.6);
    });

    it('resolves to the start of the labelled interval when found', () => {
        const ability = {
            id: 'x',
            abilityTimings: intervals,
            prefireTime: 0.6,
            trackTargetUntilLabel: 'strike2',
        };
        expect(getTrackTargetCutoffElapsed(ability)).toBe(0.7);
    });

    it('resolves against getAbilityTimings when provided (per-cast override)', () => {
        const ability = {
            id: 'x',
            abilityTimings: intervals,
            prefireTime: 0.6,
            trackTargetUntilLabel: 'cooldown',
            getAbilityTimings: () => [
                { id: 'windup', start: 0, end: 1, abilityPhase: AbilityPhase.Windup },
                { id: 'cooldown', start: 1, end: 2, abilityPhase: AbilityPhase.Cooldown },
            ],
        };
        expect(getTrackTargetCutoffElapsed(ability)).toBe(1);
    });
});

describe('buildPrimaryTimelineSegments (first-listed wins on overlap)', () => {
    it('picks earlier-declared interval for overlap region', () => {
        const intervals = [
            { id: 'first', start: 0, end: 2, abilityPhase: AbilityPhase.Windup },
            { id: 'second', start: 1, end: 3, abilityPhase: AbilityPhase.Active },
        ];
        const merged = buildPrimaryTimelineSegments(intervals);
        const overlap = merged.find((s) => s.start === 1 && s.end === 2);
        expect(overlap?.sourceId).toBe('first');
        expect(overlap?.abilityPhase).toBe(AbilityPhase.Windup);
    });
});

describe('visibleConditionalCancelMarks', () => {
    const intervals = [
        { id: 'hold', start: 0, end: 1.5, abilityPhase: AbilityPhase.Active, conditionalCancel: { condition: () => true } },
        { id: 'after', start: 1.5, end: 3, abilityPhase: AbilityPhase.Active },
    ];

    it('marks the end of a cancel interval that is still ahead in the window', () => {
        const marks = visibleConditionalCancelMarks(intervals, 0, 2);
        expect(marks).toHaveLength(1);
        expect(marks[0]?.start).toBeCloseTo(1.5 - TIMELINE_CANCEL_SECTION_SECONDS);
        expect(marks[0]?.duration).toBeCloseTo(TIMELINE_CANCEL_SECTION_SECONDS);
        expect(marks[0]?.label).toBe(TIMELINE_CANCEL_MARK_LABEL);
        expect(marks[0]?.description).toBe('Another ability can end the rest of this cast. Passing keeps it going.');
    });

    it('names the tag filter when the cancel only accepts some abilities', () => {
        const tagged = [{
            id: 'hold',
            start: 0,
            end: 1,
            abilityPhase: AbilityPhase.Active,
            conditionalCancel: { condition: () => true, abilityTagFilter: ['melee' as const] },
        }];
        expect(visibleConditionalCancelMarks(tagged, 0, 2)[0]?.description).toBe(
            'An ability tagged melee can end the rest of this cast.',
        );
    });

    it('drops a cancel that has already passed or sits past the window', () => {
        expect(visibleConditionalCancelMarks(intervals, 1.5, 2)).toEqual([]);
        expect(visibleConditionalCancelMarks(intervals, 0, 1)).toEqual([]);
    });
});

describe('visibleReactionMarks', () => {
    const frame = (at: 'start' | 'end') => ({ at, area: () => null });
    const intervals = [
        { id: 'aim', start: 1, end: 2, abilityPhase: AbilityPhase.Windup, reactionFrame: frame('start') },
        { id: 'blast', start: 2, end: 3, abilityPhase: AbilityPhase.Active, reactionFrame: frame('end') },
        { id: 'plain', start: 3, end: 4, abilityPhase: AbilityPhase.Cooldown },
    ];

    it('ends a mark on each frame (start or end of its interval)', () => {
        const marks = visibleReactionMarks(intervals, 0, 5);
        expect(marks).toHaveLength(2);
        expect(marks[0]?.start + marks[0]!.duration).toBeCloseTo(1);
        expect(marks[1]?.start + marks[1]!.duration).toBeCloseTo(3);
        expect(marks[0]?.duration).toBeCloseTo(TIMELINE_REACTION_SECTION_SECONDS);
        expect(marks[0]?.label).toBe(TIMELINE_REACTION_MARK_LABEL);
        expect(marks[0]?.description).toBe('Reactable: spend 1 Reflex to act here.');
    });

    it('drops frames already passed or past the window, and clips to the window', () => {
        expect(visibleReactionMarks(intervals, 1, 5).map((m) => m.start + m.duration)).toEqual([2]);
        expect(visibleReactionMarks(intervals, 0, 0.5)).toEqual([]);
        const clipped = visibleReactionMarks(intervals, 0, 1.05);
        expect(clipped).toHaveLength(1);
        expect(clipped[0]!.start + clipped[0]!.duration).toBeCloseTo(1);
    });

    it('is empty when no interval has a reaction frame', () => {
        expect(visibleReactionMarks([intervals[2]!], 0, 5)).toEqual([]);
    });
});

describe('normalizeAbilityTimingsToIntervals (mixed)', () => {
    it('places legacy rows after cursor then applies coop tail split on recovery', () => {
        const entries = [
            { id: 'a', start: 0, end: 1, abilityPhase: AbilityPhase.Active },
            { duration: 0.5, abilityPhase: AbilityPhase.Cooldown },
        ];
        const out = normalizeAbilityTimingsToIntervals(entries);
        expect(out[0]).toMatchObject({ start: 0, end: 1, abilityPhase: AbilityPhase.Active });
        expect(getTotalAbilityDurationFromIntervals(out)).toBe(1.5);
        expect(out.some((i) => i.abilityPhase === AbilityPhase.CoopCooldown)).toBe(true);
        expect(out.find((i) => i.start === 1 && i.end === 1.25)?.abilityPhase).toBe(AbilityPhase.Cooldown);
        expect(out.find((i) => i.start === 1.25 && i.end === 1.5)?.abilityPhase).toBe(AbilityPhase.CoopCooldown);
    });
});

describe('coop tail split + elapsedIsInCoopCooldown', () => {
    it('elapsedIsInCoopCooldown respects earliest-declared winner on overlap', () => {
        const intervals = normalizeAbilityTimingsToIntervals([
            { id: 'w', start: 0, end: 0.2, abilityPhase: AbilityPhase.Windup },
            { id: 'x', start: 0.2, end: 0.3, abilityPhase: AbilityPhase.Active },
            { id: 'y', start: 0.3, end: 1.6, abilityPhase: AbilityPhase.Cooldown },
        ]);
        expect(elapsedIsInCoopCooldown(1.4, intervals)).toBe(true);
        expect(elapsedIsInCoopCooldown(0.5, intervals)).toBe(false);
    });

    it('timeline exposes coopCooldown phase id on terminal tail', () => {
        const intervals = normalizeAbilityTimingsToIntervals([
            { id: 'w', start: 0, end: 0.2, abilityPhase: AbilityPhase.Windup },
            { id: 'x', start: 0.2, end: 0.3, abilityPhase: AbilityPhase.Active },
            { id: 'y', start: 0.3, end: 1.6, abilityPhase: AbilityPhase.Cooldown },
        ]);
        const merged = buildPrimaryTimelineSegments(intervals);
        expect(merged.some((s) => s.phaseId === 'coopCooldown')).toBe(true);
    });
});

describe('withJuggernautBeforeCooldown', () => {
    it('tags every interval except Cooldown / CoopCooldown, keeping existing tags', () => {
        const out = withJuggernautBeforeCooldown([
            { id: 'windup', start: 0, end: 0.5, abilityPhase: AbilityPhase.Windup },
            { id: 'dodge', start: 0.5, end: 0.6, abilityPhase: AbilityPhase.Active, tags: ['iframe'] },
            { id: 'already', start: 0.6, end: 0.7, abilityPhase: AbilityPhase.Active, tags: ['juggernaut'] },
            { id: 'cooldown', start: 0.7, end: 1, abilityPhase: AbilityPhase.Cooldown },
            { id: 'coop', start: 1, end: 1.2, abilityPhase: AbilityPhase.CoopCooldown },
        ]);
        expect(out.map((i) => i.tags ?? [])).toEqual([
            ['juggernaut'],
            ['iframe', 'juggernaut'],
            ['juggernaut'],
            [],
            [],
        ]);
    });
});
