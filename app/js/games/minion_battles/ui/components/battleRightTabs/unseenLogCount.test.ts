import { describe, expect, it } from 'vitest';
import { countUnseenLogLines, nextLastSeenId, unseenLogBadge } from './unseenLogCount';

const lines = (...ids: number[]) => ids.map((id) => ({ id }));

/** Feeds the log through a series of (ids, visible) steps and returns the unseen count after each. */
function counts(steps: readonly [number[], boolean][]): number[] {
    let lastSeen = 0;
    return steps.map(([ids, visible]) => {
        lastSeen = nextLastSeenId(lastSeen, lines(...ids), visible);
        return countUnseenLogLines(lines(...ids), lastSeen);
    });
}

describe('unseen combat log lines', () => {
    it('counts lines added while hidden and clears when the log is opened', () => {
        expect(counts([
            [[1, 2], true],
            [[1, 2, 3, 4], false],
            [[1, 2, 3, 4], true],
            [[1, 2, 3, 4, 5], false],
        ])).toEqual([0, 2, 0, 1]);
    });

    it('still counts new lines when pruning keeps the list the same length', () => {
        expect(counts([[[1, 2, 3], true], [[3, 4, 5], false]])).toEqual([0, 2]);
    });

    it('drops lines a rewind removed and counts the replayed ones', () => {
        expect(counts([
            [[1, 2, 3], true],
            [[1, 2, 3, 4], false],
            [[1], false],
            [[1, 5, 6], false],
        ])).toEqual([0, 1, 0, 2]);
    });

    it('counts from the start after the log empties and its ids begin again', () => {
        expect(counts([[[7, 8], true], [[], false], [[1, 2], false]])).toEqual([0, 0, 2]);
    });

    it('caps the badge and hides it at zero', () => {
        expect(unseenLogBadge(0)).toBeNull();
        expect(unseenLogBadge(99)).toBe('99');
        expect(unseenLogBadge(100)).toBe('99+');
    });
});
