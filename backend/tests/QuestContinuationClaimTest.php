<?php

/**
 * Standalone check (no PHPUnit in this repo): `php backend/tests/QuestContinuationClaimTest.php`.
 * Exits non-zero on failure.
 *
 * Quest Continue: the continuation lobby keeps each carried player's character look (portrait) and
 * display name, so battle units are not drawn with the default portrait and size.
 */

declare(strict_types=1);

require __DIR__ . '/../../vendor/autoload.php';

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

function removeLobbyDir(string $lobbyId): void
{
    $dir = dirname(__DIR__, 2) . '/storage/lobbies/' . $lobbyId;
    if (!is_dir($dir)) {
        return;
    }
    foreach (new RecursiveIteratorIterator(
        new RecursiveDirectoryIterator($dir, FilesystemIterator::SKIP_DOTS),
        RecursiveIteratorIterator::CHILD_FIRST,
    ) as $f) {
        $f->isDir() ? rmdir($f->getPathname()) : unlink($f->getPathname());
    }
    rmdir($dir);
    $file = dirname(__DIR__, 2) . '/storage/lobbies/' . $lobbyId . '.json';
    if (is_file($file)) {
        unlink($file);
    }
}

$m = LobbyManager::getInstance();
$host = 'quest_cont_host_' . bin2hex(random_bytes(3));
$guest = 'quest_cont_guest_' . bin2hex(random_bytes(3));
$leaver = 'quest_cont_leaver_' . bin2hex(random_bytes(3));
$createdLobbyIds = [];

try {
    $created = $m->createLobby('Quest: Test', $host, 'Host Name');
    $sourceId = (string) $created['lobby']['id'];
    $createdLobbyIds[] = $sourceId;
    $m->joinLobby($sourceId, $guest, 'Guest Name');
    $m->setLobbyState($sourceId, $host, 'in_game', 'minion_battles');
    $sourceGameId = (string) $m->getLobby($sourceId)->getGameId();
    $m->updateGameState($sourceId, $sourceGameId, $host, [
        'gamePhase' => 'battle',
        'selectedMissionId' => 'test_mission',
        'characterSelections' => [$host => 'char_host', $guest => 'char_guest'],
        'characterPortraitIds' => [$host => 'mage', $guest => 'rogue', $leaver => 'ranger'],
        'characterDisplayNames' => [$host => 'Hosty', $guest => 'Guesty', $leaver => 'Gone'],
    ]);

    $result = $m->claimQuestContinuationLobby($sourceId, $guest, 'Guest Name', [
        'lobbyName' => 'Quest: Test — continue',
        'nextMissionId' => 'next_mission',
        'questDefId' => 'quest_def',
        'questRunId' => 'run_1',
        'questSlotIndex' => 1,
        'requiredPlayers' => [
            ['playerName' => 'Host Name', 'characterId' => 'char_host'],
            ['playerName' => 'Guest Name', 'characterId' => 'char_guest'],
        ],
        'characterSelections' => [$host => 'char_host', $guest => 'char_guest'],
    ]);
    check(!isset($result['error']), 'the claim succeeds');
    $nextId = (string) ($result['lobby']['id'] ?? '');
    $createdLobbyIds[] = $nextId;

    $nextLobby = $m->getLobby($nextId);
    $state = $nextLobby !== null ? ($m->getGameStateData($nextId, (string) $nextLobby->getGameId()) ?? []) : [];
    check(($state['characterSelections'] ?? null) === [$host => 'char_host', $guest => 'char_guest'], 'the characters are kept');
    check(($state['characterPortraitIds'] ?? null) === [$host => 'mage', $guest => 'rogue'], 'the carried players keep their portraits');
    check(($state['characterDisplayNames'] ?? null) === [$host => 'Hosty', $guest => 'Guesty'], 'the carried players keep their display names');
} finally {
    foreach ($createdLobbyIds as $id) {
        if ($id !== '') {
            removeLobbyDir($id);
        }
    }
}

exit($failures > 0 ? 1 : 0);
