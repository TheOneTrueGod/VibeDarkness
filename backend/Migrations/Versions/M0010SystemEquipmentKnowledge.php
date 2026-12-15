<?php

namespace App\Migrations\Versions;

use App\Migrations\Migration;
use App\Migrations\MigrationContext;

/**
 * Grants the `SystemEquipment` knowledge (browse and swap equipment on character select) to existing
 * accounts that have finished Chapter 1. Completion is stored reliably as the `CompletedChapter1`
 * knowledge (granted by the alpha wolf mission), so only those accounts are touched. Accounts that
 * already know an equipment slot (`EquipmentSlotUtility1` / `EquipmentSlotCustomizationCore`) also
 * get it: they reached the equipment systems and must not lose swapping. Idempotent.
 */
final class M0010SystemEquipmentKnowledge extends Migration
{
    private const KEY = 'SystemEquipment';
    private const QUALIFYING_KEYS = ['CompletedChapter1', 'EquipmentSlotUtility1', 'EquipmentSlotCustomizationCore'];

    public function version(): int
    {
        return 10;
    }

    public function name(): string
    {
        return 'system_equipment_knowledge';
    }

    public function description(): string
    {
        return 'Grant SystemEquipment knowledge to accounts that finished Chapter 1.';
    }

    public function touchedDirs(): array
    {
        return ['accounts'];
    }

    public function plan(MigrationContext $context): array
    {
        $lines = [];
        $n = 0;
        foreach (self::accountIds($context->storageDir . '/accounts') as $id) {
            $data = self::readJson($context->storageDir . '/accounts/' . $id . '.json');
            if ($data !== null && self::needsGrant($data)) {
                $n++;
                $lines[] = "account {$id}: grant " . self::KEY;
            }
        }
        $lines[] = "Would change {$n} account(s).";
        return $lines;
    }

    public function up(MigrationContext $context): void
    {
        $granted = 0;
        foreach (self::accountIds($context->storageDir . '/accounts') as $id) {
            $path = $context->storageDir . '/accounts/' . $id . '.json';
            $data = self::readJson($path);
            if ($data === null || !self::needsGrant($data)) {
                continue;
            }
            $knowledge = is_array($data['knowledge'] ?? null) ? $data['knowledge'] : [];
            $knowledge[self::KEY] = ['acquiredAt' => time()];
            $data['knowledge'] = $knowledge;
            file_put_contents($path, json_encode($data, JSON_PRETTY_PRINT));
            $granted++;
        }
        $context->log("Granted " . self::KEY . " to {$granted} account(s).");
    }

    /** @param array<string, mixed> $data */
    public static function needsGrant(array $data): bool
    {
        $knowledge = $data['knowledge'] ?? null;
        if (!is_array($knowledge) || !empty($knowledge[self::KEY])) {
            return false;
        }
        foreach (self::QUALIFYING_KEYS as $key) {
            if (!empty($knowledge[$key])) {
                return true;
            }
        }
        return false;
    }

    /** @return list<string> account ids (numeric *.json files; excludes accounts_index.json) */
    private static function accountIds(string $dir): array
    {
        $out = [];
        foreach (is_dir($dir) ? (scandir($dir) ?: []) : [] as $f) {
            if (str_ends_with($f, '.json') && ctype_digit(substr($f, 0, -5))) {
                $out[] = substr($f, 0, -5);
            }
        }
        return $out;
    }

    /** @return array<string, mixed>|null */
    private static function readJson(string $path): ?array
    {
        $d = json_decode((string) file_get_contents($path), true);
        return is_array($d) ? $d : null;
    }
}
