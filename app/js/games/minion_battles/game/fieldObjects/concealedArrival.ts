/**
 * A gameplay object can exist immediately while its resting picture stays hidden
 * until a flight finishes. Game time reveals it if the battle keeps running.
 * Wall time reveals it when the sim is halted, because an order pause freezes game time.
 *
 * The flight itself is a separate effect. This clock only answers whether the resting picture should show.
 */

const MS_PER_SECOND = 1000;

export class ConcealedArrivalClock {
    private seenAtMs = new Map<string, number>();

    hasArrived(
        id: string,
        spawnedAtGameTime: number,
        gameTime: number,
        flightSeconds: number,
        nowMs: number = performance.now(),
    ): boolean {
        return this.progress(id, spawnedAtGameTime, gameTime, flightSeconds, nowMs) >= 1;
    }

    /**
     * Share (0–1) of a `seconds`-long motion that has played: the further along of game time since
     * `startedAtGameTime` and wall time since this clock first saw `id`. Use a fresh `id` per motion.
     */
    progress(
        id: string,
        startedAtGameTime: number,
        gameTime: number,
        seconds: number,
        nowMs: number = performance.now(),
    ): number {
        if (!(seconds > 0) || gameTime >= startedAtGameTime + seconds) return 1;
        let seenAt = this.seenAtMs.get(id);
        if (seenAt == null) {
            seenAt = nowMs;
            this.seenAtMs.set(id, seenAt);
        }
        const byGame = (gameTime - startedAtGameTime) / seconds;
        const byWall = (nowMs - seenAt) / (seconds * MS_PER_SECOND);
        return Math.min(1, Math.max(0, byGame, byWall));
    }

    /** Drop clocks for objects that are no longer in the world. */
    forgetExcept(liveIds: ReadonlySet<string>): void {
        for (const id of this.seenAtMs.keys()) {
            if (!liveIds.has(id)) this.seenAtMs.delete(id);
        }
    }
}
