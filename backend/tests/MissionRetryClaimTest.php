<?php

/**
 * Standalone check (no PHPUnit in this repo): `php backend/tests/MissionRetryClaimTest.php`.
 * Exits non-zero on failure.
 *
 * Defeat Retry: every party member claims the retry lobby from the lost lobby. The first claim creates
 * it; later claims join the same one. The retry lobby keeps the mission and characters, readies the
 * whole party, requires every character player, and skips the pre-mission story.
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
$host = 'retry_test_host_' . bin2hex(random_bytes(3));
$guest = 'retry_test_guest_' . bin2hex(random_bytes(3));
$outsider = 'retry_test_outsider_' . bin2hex(random_bytes(3));
$createdLobbyIds = [];

try {
    // A two-player lobby that has played (and lost) a mission.
    $created = $m->createLobby('Mission: Test', $host, 'Host Name');
    $sourceId = (string) $created['lobby']['id'];
    $createdLobbyIds[] = $sourceId;
    $m->joinLobby($sourceId, $guest, 'Guest Name');
    $m->setLobbyState($sourceId, $host, 'in_game', 'minion_battles');
    $sourceGameId = (string) $m->getLobby($sourceId)->getGameId();
    $m->updateGameState($sourceId, $sourceGameId, $host, [
        'gamePhase' => 'battle',
        'selectedMissionId' => 'test_mission',
        'characterSelections' => [$host => 'char_host', $guest => 'char_guest'],
        'missionPrepLoadoutsByPlayer' => [$host => ['a1', 'a2']],
        'storyGrantedEquipment' => [$guest => ['item_x']],
        'battleSeed' => 1234,
    ]);

    // Outsiders cannot claim.
    $denied = $m->claimMissionRetryLobby($sourceId, $outsider, 'Outsider');
    check(isset($denied['error']), 'a player outside the lost lobby cannot claim its retry');

    // First claim (the guest, not the host) creates the retry lobby.
    $first = $m->claimMissionRetryLobby($sourceId, $guest, 'Guest Name');
    check(!isset($first['error']) && ($first['created'] ?? false) === true, 'the first claim creates the retry lobby');
    $retryId = (string) ($first['lobby']['id'] ?? '');
    $createdLobbyIds[] = $retryId;
    check($retryId !== '' && $retryId !== $sourceId, 'the retry lobby is a new lobby');

    // Second claim joins the same lobby.
    $second = $m->claimMissionRetryLobby($sourceId, $host, 'Host Name');
    check(!isset($second['error']) && ($second['created'] ?? true) === false, 'a later claim joins instead of creating');
    check((string) ($second['lobby']['id'] ?? '') === $retryId, 'every party member lands in the same retry lobby');

    $retryLobby = $m->getLobby($retryId);
    check($retryLobby !== null && $retryLobby->getPlayer($host) !== null && $retryLobby->getPlayer($guest) !== null, 'both players are in the retry lobby');
    check($retryLobby !== null && $retryLobby->isFull(), 'the retry lobby is sized to the party');

    $state = $m->getGameStateData($retryId, (string) $retryLobby->getGameId()) ?? [];
    check(($state['gamePhase'] ?? null) === 'character_select', 'the retry lobby starts in character select');
    check(($state['skipPreMissionStory'] ?? null) === true, 'the retry lobby skips the pre-mission story');
    check(($state['selectedMissionId'] ?? null) === 'test_mission', 'the mission is kept');
    check(($state['characterSelections'] ?? null) === [$host => 'char_host', $guest => 'char_guest'], 'the characters are kept');
    check(($state['missionPrepLoadoutsByPlayer'] ?? null) === [$host => ['a1', 'a2']], 'prep loadouts are kept');
    check(($state['storyGrantedEquipment'] ?? null) === [$guest => ['item_x']], 'story-granted equipment is kept');
    $ready = $state['characterSelectReadyPlayerIds'] ?? [];
    sort($ready);
    $expectedReady = [$host, $guest];
    sort($expectedReady);
    check($ready === $expectedReady, 'the whole party starts ready');
    $requiredNames = array_map(static fn($r) => $r['playerName'], $state['requiredPlayers'] ?? []);
    sort($requiredNames);
    check($requiredNames === ['Guest Name', 'Host Name'], 'every character player is required before the battle starts');
    check(!array_key_exists('battleSeed', $state), 'the lost battle seed is not reused');

    $sourceState = $m->getGameStateData($sourceId, $sourceGameId) ?? [];
    check(($sourceState['retryLobbyId'] ?? null) === $retryId, 'the lost lobby is stamped with the retry lobby id');
} finally {
    foreach ($createdLobbyIds as $id) {
        if ($id !== '') {
            removeLobbyDir($id);
        }
    }
}

exit($failures > 0 ? 1 : 0);
