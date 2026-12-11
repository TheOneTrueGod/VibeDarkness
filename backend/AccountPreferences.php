<?php

namespace App;

/**
 * Per-account player preferences (client settings that follow the player across devices), stored on the
 * account as `preferences[key] = value`. A player may set only the keys listed here, each to one of its
 * allowed values; unknown keys and values are rejected.
 *
 * Keep in sync with the client store for each key (e.g. `abilityTooltipComplexity` in
 * `app/js/games/minion_battles/ui/abilityTooltipComplexity.ts`).
 */
final class AccountPreferences
{
    /** @var array<string, list<string>> Preference key => allowed values. */
    public const ALLOWED = [
        'abilityTooltipComplexity' => ['minimal', 'veryLow', 'low', 'high'],
    ];

    public static function isValid(string $key, mixed $value): bool
    {
        $allowed = self::ALLOWED[$key] ?? null;
        return $allowed !== null && is_string($value) && in_array($value, $allowed, true);
    }

    /**
     * Keeps only valid entries of a stored map.
     *
     * @return array<string, string>
     */
    public static function sanitize(mixed $prefs): array
    {
        if (!is_array($prefs)) {
            return [];
        }
        $out = [];
        foreach ($prefs as $key => $value) {
            if (is_string($key) && self::isValid($key, $value)) {
                $out[$key] = $value;
            }
        }
        return $out;
    }
}
