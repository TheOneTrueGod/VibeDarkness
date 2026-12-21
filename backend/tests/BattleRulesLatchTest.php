<?php

/**
 * Standalone check (no PHPUnit in this repo): `php backend/tests/BattleRulesLatchTest.php`.
 * Exits non-zero on failure.
 *
 * Active Frame Time Lock plumbing: browser-remembered `initialSettings` applied to a new lobby (a copy
 * wins), and `battleRules` latched into the game JSON once, when the lobby first leaves character_select.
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

$m = LobbyManager::getInstance();
$host = 'latch_test_host_' . bin2hex(random_bytes(3));
$createdLobbyIds = [];

/** Starts a lobby in character_select and returns [lobbyId, gameId]. */
$startLobby = function (string $name) use ($m, $host, &$createdLobbyIds): array {
    $created = $m->createLobby($name, $host, 'Host Name');
    $lobbyId = (string) $created['lobby']['id'];
    $createdLobbyIds[] = $lobbyId;
    $m->setLobbyState($lobbyId, $host, 'in_game', 'minion_battles');
    return [$lobbyId, (string) $m->getLobby($lobbyId)->getGameId()];
};

try {
    // initialSettings.
    $a = $m->createLobby('Initial A', $host, 'Host Name');
    $aId = (string) $a['lobby']['id'];
    $createdLobbyIds[] = $aId;
    $m->applyInitialLobbySettings($aId, ['activeFrameTimeLock' => true, 'junk' => 1]);
    $snap = $m->getLobbySettings($aId);
    check($snap['revision'] === 1 && $snap['values']['activeFrameTimeLock'] === true && $snap['values']['meshOrders'] === true, 'initialSettings applied as revision 1, other values stay default');

    $b = $m->createLobby('Initial B', $host, 'Host Name');
    $bId = (string) $b['lobby']['id'];
    $createdLobbyIds[] = $bId;
    $m->applyInitialLobbySettings($bId, ['activeFrameTimeLock' => 'yes']);
    $m->applyInitialLobbySettings($bId, ['junk' => true]);
    $m->applyInitialLobbySettings($bId, ['activeFrameTimeLock' => false]);
    check($m->getLobbySettings($bId)['revision'] === 0, 'invalid, unknown and all-default initial patches write nothing');

    // A copy wins over remembered defaults (the handler applies initialSettings only when not copying;
    // copyLobbySettings itself overwrites whatever was there).
    $src = $m->createLobby('Copy source', $host, 'Host Name');
    $srcId = (string) $src['lobby']['id'];
    $createdLobbyIds[] = $srcId;
    $m->updateLobbySettings($srcId, $host, ['meshOrders' => false]);
    $dst = $m->createLobby('Copy target', $host, 'Host Name');
    $dstId = (string) $dst['lobby']['id'];
    $createdLobbyIds[] = $dstId;
    $m->applyInitialLobbySettings($dstId, ['activeFrameTimeLock' => true]);
    $m->copyLobbySettings($srcId, $dstId);
    $copied = $m->getLobbySettings($dstId)['values'];
    check($copied['meshOrders'] === false && $copied['activeFrameTimeLock'] === false, 'a copy replaces the remembered defaults');

    // battleRules latch, setting on.
    [$onId, $onGame] = $startLobby('Latch on');
    $m->updateLobbySettings($onId, $host, ['activeFrameTimeLock' => true]);
    $before = $m->getGameStateData($onId, $onGame);
    check(!array_key_exists('battleRules', $before ?? []), 'no battleRules while in character_select');
    $m->updateGameState($onId, $onGame, $host, ['gamePhase' => 'character_select', 'selectedMissionId' => 'm']);
    check(!array_key_exists('battleRules', $m->getGameStateData($onId, $onGame) ?? []), 'a character_select update does not latch');
    $m->updateGameState($onId, $onGame, $host, ['gamePhase' => 'battle']);
    $state = $m->getGameStateData($onId, $onGame);
    check(($state['battleRules'] ?? null) === ['activeFrameLock' => true], 'battleRules written from the setting when leaving character_select');

    // Not overwritten later, even after the setting changes.
    $m->updateLobbySettings($onId, $host, ['activeFrameTimeLock' => false]);
    $m->updateGameState($onId, $onGame, $host, ['gamePhase' => 'post_mission_story']);
    $m->updateGameState($onId, $onGame, $host, ['gamePhase' => 'battle']);
    check(($m->getGameStateData($onId, $onGame)['battleRules'] ?? null) === ['activeFrameLock' => true], 'battleRules is not overwritten by a later setting change or phase change');

    // Setting off (default).
    [$offId, $offGame] = $startLobby('Latch off');
    $m->updateGameState($offId, $offGame, $host, ['gamePhase' => 'battle']);
    check(($m->getGameStateData($offId, $offGame)['battleRules'] ?? null) === ['activeFrameLock' => false], 'battleRules is false when the setting is off');
    check(LobbySettings::DEFAULTS['activeFrameTimeLock'] === false, 'the setting defaults to off');
} finally {
    foreach ($createdLobbyIds as $id) {
        if ($id !== '') {
            removeLobbyDir($id);
        }
    }
}

exit($failures > 0 ? 1 : 0);
