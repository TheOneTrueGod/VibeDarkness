<?php

namespace App\Migrations\Versions;

use App\CharacterManager;
use App\Migrations\Migration;
use App\Migrations\MigrationContext;
use App\SaveData\CharacterMigrations;
use App\SaveData\StorageRoot;

/**
 * Bring every character to save version 11: Punch, now the secondary ability of every weapon, goes after the
 * weapon's own abilities in the saved order. The logic lives in CharacterMigrations::v10ToV11 (it also runs
 * lazily on load); this migration sweeps all stored files once so nothing waits to be loaded.
 */
final class M0012PunchAfterWeapons extends Migration
{
    public function version(): int
    {
        return 12;
    }

    public function name(): string
    {
        return 'punch_after_weapons';
    }

    public function description(): string
    {
        return 'Put Punch after the weapon abilities in every saved ability order.';
    }

    public function touchedDirs(): array
    {
        return ['characters'];
    }

    public function plan(MigrationContext $context): array
    {
        $lines = [];
        $n = 0;
        $dir = $context->storageDir . '/characters';
        foreach (self::characterIds($dir) as $id) {
            $data = json_decode((string) file_get_contents($dir . '/' . $id . '.json'), true);
            if (!is_array($data)) {
                continue;
            }
            $result = CharacterMigrations::migrate($data);
            if ($result['changed']) {
                $n++;
                $lines[] = sprintf(
                    'character %s (%s): abilities %s',
                    $id,
                    (string) ($data['name'] ?? ''),
                    implode(',', $result['data']['lastMissionAbilityIds'] ?? [])
                );
            }
        }
        $lines[] = "Would change {$n} character(s).";
        return $lines;
    }

    public function up(MigrationContext $context): void
    {
        // Loading through the manager runs the on-load migrations and persists changed files.
        StorageRoot::setOverride($context->storageDir);
        try {
            $n = 0;
            foreach (self::characterIds($context->storageDir . '/characters') as $id) {
                if (CharacterManager::getInstance()->getCharacter($id) !== null) {
                    $n++;
                }
            }
            $context->log("Checked {$n} character(s).");
        } finally {
            StorageRoot::setOverride(null);
        }
    }

    /** @return list<string> ids of *.json files in the characters directory */
    private static function characterIds(string $dir): array
    {
        $out = [];
        foreach (is_dir($dir) ? (scandir($dir) ?: []) : [] as $f) {
            if (str_ends_with($f, '.json')) {
                $out[] = substr($f, 0, -5);
            }
        }
        return $out;
    }
}
