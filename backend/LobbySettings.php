<?php

namespace App;

/**
 * Per-lobby settings the host controls (the rules, not the data: see LobbyManager::updateLobbySettings).
 *
 * TypeScript mirror: app/js/lobbySettings/lobbySettings.ts. To add a setting, add it to both.
 * normalize() keeps a value only when its type matches the default's and, for keys in ALLOWED_VALUES,
 * it is one of the listed values.
 */
final class LobbySettings
{
    public const DEFAULTS = [
        'meshOrders' => false,
        'activeFrameTimeLock' => false,
        'realTime' => false,
        'realTimeSpeedPercent' => 50,
    ];

    /** Keys restricted to a fixed set of values. */
    public const ALLOWED_VALUES = ['realTimeSpeedPercent' => [25, 50, 75, 100]];

    /**
     * Every known key, in DEFAULTS order. A missing, mistyped or disallowed value falls back to the
     * default; unknown keys are dropped.
     *
     * @param array<string, mixed> $raw
     * @return array<string, mixed>
     */
    public static function normalize(array $raw): array
    {
        $out = [];
        foreach (self::DEFAULTS as $key => $default) {
            $out[$key] = (array_key_exists($key, $raw) && self::isValid($key, $raw[$key], $default))
                ? $raw[$key]
                : $default;
        }
        return $out;
    }

    /**
     * $values with the patch applied. Null when the patch has no known key, or a known key with a
     * mistyped or disallowed value (the whole patch is refused). Unknown keys beside valid ones are ignored.
     *
     * @param array<string, mixed> $values
     * @param array<string, mixed> $patch
     * @return array<string, mixed>|null
     */
    public static function applyPatch(array $values, array $patch): ?array
    {
        $result = self::normalize($values);
        $known = 0;
        foreach (self::DEFAULTS as $key => $default) {
            if (!array_key_exists($key, $patch)) {
                continue;
            }
            if (!self::isValid($key, $patch[$key], $default)) {
                return null;
            }
            $result[$key] = $patch[$key];
            $known++;
        }
        return $known > 0 ? $result : null;
    }

    private static function isValid(string $key, mixed $value, mixed $default): bool
    {
        return gettype($value) === gettype($default)
            && (!isset(self::ALLOWED_VALUES[$key]) || in_array($value, self::ALLOWED_VALUES[$key], true));
    }
}
