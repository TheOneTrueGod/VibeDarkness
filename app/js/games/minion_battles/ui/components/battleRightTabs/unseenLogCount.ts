/**
 * Counts the combat log lines added while the log was hidden. By entry id, not list length: the store prunes old
 * entries, drops entries after a rewind and starts over with a new engine. Entries are oldest first, ids rising.
 */

export interface LogLine {
    id: number;
}

const UNSEEN_MAX = 99;

/**
 * The newest id the player has seen. While the log is hidden it only ever moves down, to the newest entry left, so
 * that ids handed out again (or a log that shrank) cannot hide later lines.
 */
export function nextLastSeenId(lastSeenId: number, entries: readonly LogLine[], logVisible: boolean): number {
    const newestId = entries[entries.length - 1]?.id ?? 0;
    return logVisible ? newestId : Math.min(lastSeenId, newestId);
}

export function countUnseenLogLines(entries: readonly LogLine[], lastSeenId: number): number {
    return entries.reduce((count, entry) => (entry.id > lastSeenId ? count + 1 : count), 0);
}

/** Badge text, or null for no badge. */
export function unseenLogBadge(count: number): string | null {
    if (count <= 0) return null;
    return count > UNSEEN_MAX ? `${UNSEEN_MAX}+` : String(count);
}
