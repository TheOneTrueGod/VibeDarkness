<?php

namespace App;

/**
 * Per-lobby settings the host controls (the rules, not the data: see LobbyManager::updateLobbySettings).
 *
 * TypeScript mirror: app/js/lobbySettings/lobbySettings.ts. To add a setting, add it to both.
 * Every value is a boolean today; normalize() keeps a value only when its type matches the default's.
 */
final class LobbySettings
{
    public const DEFAULTS = ['meshOrders' => false, 'activeFrameTimeLock' => false];

    /**
     * Every known key, in DEFAULTS order. A missing or mistyped value falls back to the default;
     * unknown keys are dropped.
     *
     * @param array<string, mixed> $raw
     * @return array<string, mixed>
     */
    public static function normalize(array $raw): array
    {
        $out = [];
        foreach (self::DEFAULTS as $key => $default) {
            $out[$key] = (array_key_exists($key, $raw) && self::sameType($raw[$key], $default))
                ? $raw[$key]
                : $default;
        }
        return $out;
    }

    /**
     * $values with the patch applied. Null when the patch has no known key, or a known key with a
     * mistyped value (the whole patch is refused). Unknown keys beside valid ones are ignored.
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
            if (!self::sameType($patch[$key], $default)) {
                return null;
            }
            $result[$key] = $patch[$key];
            $known++;
        }
        return $known > 0 ? $result : null;
    }

    private static function sameType(mixed $value, mixed $default): bool
    {
        return gettype($value) === gettype($default);
    }
}
