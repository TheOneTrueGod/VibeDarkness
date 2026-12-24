/**
 * BattleRules - per-battle rule switches latched into engine state at battle start.
 *
 * Nothing reads the lobby setting during a battle; the server writes these once when the lobby
 * leaves character select and the engine copies them at battle start. Defaults are omitted from
 * saved JSON so existing checkpoints and fingerprints are unchanged.
 */

export interface BattleRules {
    /** Active Frame Time Lock mode (see `game/activeFrameLock/AGENTS.md`). */
    readonly activeFrameLock: boolean;
    /** Real time mode (see `game/realtime/AGENTS.md`). */
    readonly realTime: boolean;
    /** World speed the battle starts at; 1 = normal. The live value is `TimeManager.basePace`. */
    readonly basePace: number;
}

export const BASE_PACE_MIN = 0.1;
export const BASE_PACE_MAX = 1;

export const DEFAULT_BATTLE_RULES: BattleRules = Object.freeze({
    activeFrameLock: false,
    realTime: false,
    basePace: 1,
});

/**
 * Parse an untrusted payload. Missing or mistyped fields fall back to the default, `basePace` is
 * clamped to its range, and real time forces the Active Frame Time Lock off.
 */
export function parseBattleRules(raw: unknown): BattleRules {
    if (!raw || typeof raw !== 'object') return DEFAULT_BATTLE_RULES;
    const r = raw as Record<string, unknown>;
    const realTime = typeof r.realTime === 'boolean' ? r.realTime : DEFAULT_BATTLE_RULES.realTime;
    const activeFrameLock =
        !realTime && typeof r.activeFrameLock === 'boolean' ? r.activeFrameLock : DEFAULT_BATTLE_RULES.activeFrameLock;
    const basePace =
        typeof r.basePace === 'number' && Number.isFinite(r.basePace)
            ? Math.min(BASE_PACE_MAX, Math.max(BASE_PACE_MIN, r.basePace))
            : DEFAULT_BATTLE_RULES.basePace;
    const rules: BattleRules = { activeFrameLock, realTime, basePace };
    return isDefaultBattleRules(rules) ? DEFAULT_BATTLE_RULES : Object.freeze(rules);
}

export function isDefaultBattleRules(rules: BattleRules): boolean {
    return (
        rules.activeFrameLock === DEFAULT_BATTLE_RULES.activeFrameLock &&
        rules.realTime === DEFAULT_BATTLE_RULES.realTime &&
        rules.basePace === DEFAULT_BATTLE_RULES.basePace
    );
}

/** Only the non-default fields, so `{ activeFrameLock: true }` battles save exactly what they save today. */
export function serializeBattleRules(rules: BattleRules): Partial<BattleRules> {
    return {
        ...(rules.activeFrameLock !== DEFAULT_BATTLE_RULES.activeFrameLock && {
            activeFrameLock: rules.activeFrameLock,
        }),
        ...(rules.realTime !== DEFAULT_BATTLE_RULES.realTime && { realTime: rules.realTime }),
        ...(rules.basePace !== DEFAULT_BATTLE_RULES.basePace && { basePace: rules.basePace }),
    };
}
