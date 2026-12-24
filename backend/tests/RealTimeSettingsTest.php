<?php

/**
 * Standalone check (no PHPUnit in this repo): `php backend/tests/RealTimeSettingsTest.php`.
 * Exits non-zero on failure.
 *
 * Real time lobby settings: allowed values, the battleRules latch (real time wins over the Active Frame
 * Time Lock, and nothing changes when it is off), and both keys locked once the battle has started.
 */

declare(strict_types=1);

require __DIR__ . '/../../vendor/autoload.php';

use App\LobbyManager;
use App\LobbySettings;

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

// Pure helpers.
$defaults = LobbySettings::normalize([]);
check($defaults['realTime'] === false && $defaults['realTimeSpeedPercent'] === 50, 'real time defaults to off at 50 percent');
foreach ([25, 50, 75, 100] as $percent) {
    check(LobbySettings::normalize(['realTimeSpeedPercent' => $percent])['realTimeSpeedPercent'] === $percent, "normalize keeps $percent percent");
}
check(LobbySettings::normalize(['realTimeSpeedPercent' => 60])['realTimeSpeedPercent'] === 50, 'normalize: a disallowed speed falls back');
check(LobbySettings::normalize(['realTimeSpeedPercent' => '75'])['realTimeSpeedPercent'] === 50, 'normalize: a mistyped speed falls back');
check(LobbySettings::applyPatch(LobbySettings::DEFAULTS, ['realTimeSpeedPercent' => 60]) === null, 'applyPatch: a disallowed speed is refused');
check(LobbySettings::applyPatch(LobbySettings::DEFAULTS, ['realTime' => true, 'realTimeSpeedPercent' => 0]) === null, 'applyPatch: a disallowed speed refuses the whole patch');

$m = LobbyManager::getInstance();
$host = 'realtime_test_host_' . bin2hex(random_bytes(3));
$createdLobbyIds = [];

/** Creates a lobby and returns its id. */
$createLobby = function (string $name) use ($m, $host, &$createdLobbyIds): string {
    $created = $m->createLobby($name, $host, 'Host Name');
    $lobbyId = (string) $created['lobby']['id'];
    $createdLobbyIds[] = $lobbyId;
    return $lobbyId;
};

/** Puts a lobby into character_select and returns the game id. */
$startGame = function (string $lobbyId) use ($m, $host): string {
    $m->setLobbyState($lobbyId, $host, 'in_game', 'minion_battles');
    return (string) $m->getLobby($lobbyId)->getGameId();
};

$battleRules = function (string $lobbyId, string $gameId) use ($m): ?array {
    return $m->getGameStateData($lobbyId, $gameId)['battleRules'] ?? null;
};

try {
    // Real time on, Active Frame Time Lock also on: real time wins.
    $onId = $createLobby('Real time on');
    $onGame = $startGame($onId);
    $res = $m->updateLobbySettings($onId, $host, ['realTime' => true, 'activeFrameTimeLock' => true, 'realTimeSpeedPercent' => 75]);
    check(!isset($res['error']), 'the real time settings can change during character_select');
    $m->updateGameState($onId, $onGame, $host, ['gamePhase' => 'battle']);
    check($battleRules($onId, $onGame) === ['activeFrameLock' => false, 'realTime' => true, 'basePace' => 0.75], 'real time latches its rules and turns the lock off');

    // Locked once the battle has rules.
    $before = $m->getLobbySettings($onId);
    $toggle = $m->updateLobbySettings($onId, $host, ['realTime' => false]);
    $speed = $m->updateLobbySettings($onId, $host, ['realTimeSpeedPercent' => 25]);
    $mixed = $m->updateLobbySettings($onId, $host, ['meshOrders' => true, 'realTime' => false]);
    check(($toggle['status'] ?? null) === 409 && ($speed['status'] ?? null) === 409 && ($mixed['status'] ?? null) === 409, 'a patch with a real time key is refused once the battle has rules');
    check($m->getLobbySettings($onId) === $before, 'a refused patch writes nothing');
    $other = $m->updateLobbySettings($onId, $host, ['meshOrders' => true]);
    check(($other['values']['meshOrders'] ?? null) === true, 'other settings still change during a battle');

    // Back out of the game: unlocked again.
    $m->setLobbyState($onId, $host, 'home');
    $after = $m->updateLobbySettings($onId, $host, ['realTime' => false]);
    check(($after['values']['realTime'] ?? null) === false, 'the keys unlock when no game is active');

    // Real time off: exactly today's rules, whatever the speed is set to.
    $offId = $createLobby('Real time off');
    $m->updateLobbySettings($offId, $host, ['realTimeSpeedPercent' => 25, 'activeFrameTimeLock' => true]);
    $offGame = $startGame($offId);
    $m->updateGameState($offId, $offGame, $host, ['gamePhase' => 'battle']);
    check($battleRules($offId, $offGame) === ['activeFrameLock' => true], 'with real time off the rules are unchanged');
} finally {
    foreach ($createdLobbyIds as $id) {
        if ($id !== '') {
            removeLobbyDir($id);
        }
    }
}

exit($failures > 0 ? 1 : 0);
