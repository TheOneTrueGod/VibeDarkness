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
}

export const DEFAULT_BATTLE_RULES: BattleRules = Object.freeze({ activeFrameLock: false });

/** Parse an untrusted payload; missing or mistyped fields fall back to the default. */
export function parseBattleRules(raw: unknown): BattleRules {
    if (!raw || typeof raw !== 'object') return DEFAULT_BATTLE_RULES;
    const r = raw as Record<string, unknown>;
    const activeFrameLock = typeof r.activeFrameLock === 'boolean' ? r.activeFrameLock : DEFAULT_BATTLE_RULES.activeFrameLock;
    if (activeFrameLock === DEFAULT_BATTLE_RULES.activeFrameLock) return DEFAULT_BATTLE_RULES;
    return Object.freeze({ activeFrameLock });
}

export function isDefaultBattleRules(rules: BattleRules): boolean {
    return rules.activeFrameLock === DEFAULT_BATTLE_RULES.activeFrameLock;
}
