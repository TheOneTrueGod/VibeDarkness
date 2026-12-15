/**
 * Turns raw combat log entries into what the panel draws: quarter-round dividers and grouped rows.
 *
 * Buckets: a round is `ROUND_DURATION` seconds of engine world time (`entry.gameTime`; round N starts at
 * `(N - 1) * ROUND_DURATION`), so bucket = floor(gameTime / (ROUND_DURATION / 4)). A divider opens every bucket
 * that has hits, the first included; empty buckets are skipped.
 *
 * Grouping: within one bucket, entries with the same attacker unit, target unit, source (kind + abilityId /
 * buffType / terrainEffectType) and amount collapse into one row at the first one's position, with a count and
 * summed totals.
 */

import { ROUND_DURATION } from '../../../game/gameConstants';
import type { DamageSource } from '../../../game/EventBus';
import type { CombatLogEntry } from '../../../game/combatLog/CombatLogStore';

/** Dividers per round. */
export const COMBAT_LOG_BUCKETS_PER_ROUND = 4;

/** Float slack so a hit at exactly 2.5s (accumulated as 2.4999999) lands in its bucket. */
const BUCKET_EPSILON = 1e-6;

export interface CombatLogDividerItem {
    type: 'divider';
    /** Rounds elapsed at the bucket start: "0", "1/4", "1/2", "3/4", "1", "1 1/4"... */
    label: string;
    bucket: number;
}

export interface CombatLogRowItem {
    type: 'row';
    /** The first entry of the group (its position and look). */
    entry: CombatLogEntry;
    /** Entries in the group (1 = not grouped). */
    count: number;
    /** Sum of `amount` over the group. */
    totalAmount: number;
    totalIncomingDamage: number;
    totalShieldAbsorbed: number;
    totalArmourRemoved: number;
}

export type CombatLogItem = CombatLogDividerItem | CombatLogRowItem;

/** Quarter-round bucket of a world time (seconds). */
export function combatLogBucket(gameTime: number, roundDuration: number = ROUND_DURATION): number {
    const quarter = roundDuration / COMBAT_LOG_BUCKETS_PER_ROUND;
    return Math.max(0, Math.floor(gameTime / quarter + BUCKET_EPSILON));
}

const FRACTIONS = ['', '1/4', '1/2', '3/4'] as const;

/** "0", "1/4", "1/2", "3/4", "1", "1 1/4"... */
export function combatLogBucketLabel(bucket: number): string {
    const whole = Math.floor(bucket / COMBAT_LOG_BUCKETS_PER_ROUND);
    const fraction = FRACTIONS[bucket % COMBAT_LOG_BUCKETS_PER_ROUND]!;
    if (!fraction) return String(whole);
    return whole === 0 ? fraction : `${whole} ${fraction}`;
}

function sourceKey(source: DamageSource | null): string {
    if (!source) return '-';
    return [source.kind, source.abilityId ?? '', source.buffType ?? '', source.terrainEffectType ?? ''].join('|');
}

function groupKey(entry: CombatLogEntry): string {
    return [entry.kind ?? 'damage', entry.sourceUnitId ?? '-', entry.targetUnitId, sourceKey(entry.source), entry.amount].join('#');
}

/** Dividers and grouped rows, oldest first, for `entries` (oldest first). */
export function buildCombatLogItems(
    entries: readonly CombatLogEntry[],
    roundDuration: number = ROUND_DURATION,
): CombatLogItem[] {
    const items: CombatLogItem[] = [];
    let currentBucket: number | null = null;
    let groups = new Map<string, CombatLogRowItem>();
    for (const entry of entries) {
        const bucket = combatLogBucket(entry.gameTime, roundDuration);
        if (bucket !== currentBucket) {
            currentBucket = bucket;
            groups = new Map();
            items.push({ type: 'divider', label: combatLogBucketLabel(bucket), bucket });
        }
        const key = groupKey(entry);
        const group = groups.get(key);
        if (group) {
            group.count++;
            group.totalAmount += entry.amount;
            group.totalIncomingDamage += entry.incomingDamage;
            group.totalShieldAbsorbed += entry.shieldAbsorbed;
            group.totalArmourRemoved += entry.armourRemoved;
            continue;
        }
        const row: CombatLogRowItem = {
            type: 'row',
            entry,
            count: 1,
            totalAmount: entry.amount,
            totalIncomingDamage: entry.incomingDamage,
            totalShieldAbsorbed: entry.shieldAbsorbed,
            totalArmourRemoved: entry.armourRemoved,
        };
        groups.set(key, row);
        items.push(row);
    }
    return items;
}
