<?php

/**
 * Standalone check (no PHPUnit in this repo): `php backend/tests/QuestTemporaryBuffStampTest.php`.
 * Exits non-zero on failure.
 *
 * A lobby on a quest run stamps each selected character's temporary buffs into the game state as
 * `playerTemporaryBuffsByPlayer`; a lobby that is not on that run does not.
 */

declare(strict_types=1);

require __DIR__ . '/../../vendor/autoload.php';

use App\CharacterManager;
use App\LobbyManager;

$failures = 0;

function check(bool $ok, string $label): void
{
    global $failures;
    echo ($ok ? 'PASS ' : 'FAIL ') . $label . "\n";
    if (!$ok) {
        $failures++;
    }
}

$method = new ReflectionMethod(LobbyManager::class, 'mergePlayerEquipmentIntoState');
$manager = LobbyManager::getInstance();
$characters = CharacterManager::getInstance();
$character = $characters->createCharacter(999999, ['name' => 'Buff Test']);
$id = $character->getId();
$buffs = [['sourceId' => 'a:b', 'passiveBonus' => ['attack' => ['add' => 1]]]];

try {
    $characters->updateCharacter($id, [
        'upsertActiveQuestRun' => [
            'runId' => 'run_1',
            'questDefId' => 'q',
            'status' => 'active',
            'questCharacter' => ['temporaryBuffs' => $buffs],
        ],
    ]);
    $state = ['characterSelections' => ['p1' => $id], 'questRunId' => 'run_1'];
    $merged = $method->invoke($manager, $state);
    check(($merged['playerTemporaryBuffsByPlayer'] ?? null) === ['p1' => $buffs], 'buffs of the lobby run are stamped');

    $other = $method->invoke($manager, ['characterSelections' => ['p1' => $id], 'playerTemporaryBuffsByPlayer' => ['p1' => $buffs]]);
    check(!isset($other['playerTemporaryBuffsByPlayer']), 'a lobby off the run has no buffs');
} finally {
    $characters->deleteCharacter($id);
}

exit($failures === 0 ? 0 : 1);
