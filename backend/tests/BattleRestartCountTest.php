<?php

/**
 * Standalone check (no PHPUnit in this repo): `php backend/tests/BattleRestartCountTest.php`.
 * Exits non-zero on failure.
 *
 * Admin Restart (resetMinionBattleMissionAfterStory) bumps battleRestartCount every time, so clients
 * can tell two restarts in a row apart (the reset strips synchash/gameTick). The count survives
 * host game-state writes.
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
$host = 'restart_test_host_' . bin2hex(random_bytes(3));
$lobbyId = '';

try {
    $created = $m->createLobby('Restart Test', $host, 'Host Name');
    $lobbyId = (string) $created['lobby']['id'];
    $m->setLobbyState($lobbyId, $host, 'in_game', 'minion_battles');
    $gameId = (string) $m->getLobby($lobbyId)->getGameId();
    $m->updateGameState($lobbyId, $gameId, $host, [
        'gamePhase' => 'battle',
        'selectedMissionId' => 'test_mission',
    ]);

    $before = $m->getGameStateData($lobbyId, $gameId) ?? [];
    check(!array_key_exists('battleRestartCount', $before), 'a battle that was never restarted has no restart count');

    $first = $m->resetMinionBattleMissionAfterStory($lobbyId, $gameId) ?? [];
    check(($first['battleRestartCount'] ?? null) === 1, 'the first restart sets the count to 1');

    $second = $m->resetMinionBattleMissionAfterStory($lobbyId, $gameId) ?? [];
    check(($second['battleRestartCount'] ?? null) === 2, 'a second restart in a row bumps the count to 2');
    check(($second['gamePhase'] ?? null) === 'battle', 'a restart keeps the game in battle');

    $m->updateGameState($lobbyId, $gameId, $host, ['someHostField' => true]);
    $afterWrite = $m->getGameStateData($lobbyId, $gameId) ?? [];
    check(($afterWrite['battleRestartCount'] ?? null) === 2, 'the count survives a host game-state write');
} finally {
    if ($lobbyId !== '') {
        removeLobbyDir($lobbyId);
    }
}

exit($failures > 0 ? 1 : 0);
