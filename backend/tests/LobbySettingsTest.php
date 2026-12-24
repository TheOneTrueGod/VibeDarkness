<?php

/**
 * Standalone check (no PHPUnit in this repo): `php backend/tests/LobbySettingsTest.php`.
 * Exits non-zero on failure.
 *
 * Lobby settings: defaults at revision 0, host-only patches that bump the revision and post one
 * lobby_settings_changed message, validation, a file separate from lobby_state.json, and carry-over
 * to the next lobby of the same party (quest continue, defeat Retry).
 */

declare(strict_types=1);

require __DIR__ . '/../../vendor/autoload.php';

use App\AccountService;
use App\Http\Handlers\GetLobbyStateHandler;
use App\LobbyManager;
use App\LobbySettings;
use App\Storage\FlatFilePlayerAccountStorage;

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

function settingsMessages(\App\Lobby $lobby): array
{
    return array_values(array_filter(
        $lobby->toArrayForStorage()['messages'] ?? [],
        static fn($m) => ($m['type'] ?? '') === 'lobby_settings_changed'
    ));
}

// Pure helpers.
check(LobbySettings::normalize([]) === ['meshOrders' => false, 'activeFrameTimeLock' => false, 'realTime' => false, 'realTimeSpeedPercent' => 50], 'normalize: empty input gives the defaults');
check(LobbySettings::normalize(['meshOrders' => 'no', 'junk' => 1]) === ['meshOrders' => false, 'activeFrameTimeLock' => false, 'realTime' => false, 'realTimeSpeedPercent' => 50], 'normalize: mistyped value falls back, unknown key dropped');
check(LobbySettings::normalize(['meshOrders' => true]) === ['meshOrders' => true, 'activeFrameTimeLock' => false, 'realTime' => false, 'realTimeSpeedPercent' => 50], 'normalize: a valid value is kept');
check(LobbySettings::applyPatch(LobbySettings::DEFAULTS, ['meshOrders' => true]) === ['meshOrders' => true, 'activeFrameTimeLock' => false, 'realTime' => false, 'realTimeSpeedPercent' => 50], 'applyPatch: applies a valid patch');
check(LobbySettings::applyPatch(['meshOrders' => true], ['junk' => true]) === null, 'applyPatch: no known key is refused');
check(LobbySettings::applyPatch(LobbySettings::DEFAULTS, ['activeFrameTimeLock' => true]) === ['meshOrders' => false, 'activeFrameTimeLock' => true, 'realTime' => false, 'realTimeSpeedPercent' => 50], 'applyPatch: Active Frame Time Lock defaults to off and can be turned on');
check(LobbySettings::applyPatch(['meshOrders' => true], ['meshOrders' => 0]) === null, 'applyPatch: a mistyped value is refused');
check(LobbySettings::applyPatch(['meshOrders' => false], ['meshOrders' => true, 'junk' => 1]) === ['meshOrders' => true, 'activeFrameTimeLock' => false, 'realTime' => false, 'realTimeSpeedPercent' => 50], 'applyPatch: unknown keys beside a valid one are ignored');

$m = LobbyManager::getInstance();
$host = 'settings_test_host_' . bin2hex(random_bytes(3));
$guest = 'settings_test_guest_' . bin2hex(random_bytes(3));
$createdLobbyIds = [];

try {
    $created = $m->createLobby('Settings test', $host, 'Host Name');
    $lobbyId = (string) $created['lobby']['id'];
    $createdLobbyIds[] = $lobbyId;
    $m->joinLobby($lobbyId, $guest, 'Guest Name');
    $settingsFile = dirname(__DIR__, 2) . '/storage/lobbies/' . $lobbyId . '/lobby_settings.json';

    $snap = $m->getLobbySettings($lobbyId);
    check($snap === ['lobbyId' => $lobbyId, 'revision' => 0, 'values' => ['meshOrders' => false, 'activeFrameTimeLock' => false, 'realTime' => false, 'realTimeSpeedPercent' => 50]], 'defaults at revision 0 with no file');
    check(!is_file($settingsFile), 'reading creates no file');

    $messagesBefore = count(settingsMessages($m->getLobby($lobbyId)));
    $res = $m->updateLobbySettings($lobbyId, $host, ['meshOrders' => true]);
    check(($res['revision'] ?? null) === 1 && ($res['values']['meshOrders'] ?? null) === true && ($res['lobbyId'] ?? null) === $lobbyId, 'host change returns the new snapshot at revision 1');
    check($m->getLobbySettings($lobbyId) === $res, 'the change persists');
    check(is_file($settingsFile), 'it is stored in lobby_settings.json');
    $msgs = settingsMessages($m->getLobby($lobbyId));
    check(count($msgs) === $messagesBefore + 1 && ($msgs[count($msgs) - 1]['data'] ?? null) === $res, 'one lobby_settings_changed message carries the snapshot');

    // What joining and reloading clients actually read: GET .../state.
    $state = GetLobbyStateHandler::handle(
        $m,
        new AccountService(new FlatFilePlayerAccountStorage()),
        ['', $lobbyId],
    );
    check(($state['success'] ?? null) === true && ($state['gameState']['lobbySettings'] ?? null) === $res, 'GET state returns the snapshot in gameState.lobbySettings');

    $same = $m->updateLobbySettings($lobbyId, $host, ['meshOrders' => true]);
    check(($same['revision'] ?? null) === 1, 'the same value again keeps the revision');
    check(count(settingsMessages($m->getLobby($lobbyId))) === $messagesBefore + 1, 'the same value again posts no message');

    $denied = $m->updateLobbySettings($lobbyId, $guest, ['meshOrders' => false]);
    check(($denied['status'] ?? null) === 403 && isset($denied['error']), 'a guest gets 403');
    check($m->getLobbySettings($lobbyId)['values']['meshOrders'] === true, 'a refused guest change writes nothing');

    $before = file_get_contents($settingsFile);
    $unknown = $m->updateLobbySettings($lobbyId, $host, ['nope' => true]);
    $mistyped = $m->updateLobbySettings($lobbyId, $host, ['meshOrders' => 'yes']);
    check(($unknown['status'] ?? null) === 400 && ($mistyped['status'] ?? null) === 400, 'an unknown key and a mistyped value both give 400');
    check(file_get_contents($settingsFile) === $before && $m->getLobbySettings($lobbyId)['revision'] === 1, 'a 400 writes nothing');

    $missing = $m->updateLobbySettings('ZZZZZZ9', $host, ['meshOrders' => false]);
    check(($missing['status'] ?? null) === 404, 'an unknown lobby gives 404');
    check(!is_dir(dirname(__DIR__, 2) . '/storage/lobbies/ZZZZZZ9'), 'an unknown lobby id creates no directory');

    // Another message later does not disturb the settings (they live beside lobby_state.json).
    $lobby = $m->getLobby($lobbyId);
    $lobby->addMessage('ping', ['fromPlayerId' => $guest]);
    $m->persistLobby($lobby);
    check($m->getLobbySettings($lobbyId)['revision'] === 1 && $m->getLobbySettings($lobbyId)['values']['meshOrders'] === true, 'a later message does not affect the settings');

    // Carry-over (copy), and the retry claim that uses it.
    $copyTarget = $m->createLobby('Copy target', $host, 'Host Name');
    $copyId = (string) $copyTarget['lobby']['id'];
    $createdLobbyIds[] = $copyId;
    $m->copyLobbySettings($lobbyId, $copyId);
    $copied = $m->getLobbySettings($copyId);
    check($copied['revision'] === 1 && $copied['values']['meshOrders'] === true, 'copy carries non-default values at revision 1');

    $plain = $m->createLobby('Plain source', $host, 'Host Name');
    $plainId = (string) $plain['lobby']['id'];
    $createdLobbyIds[] = $plainId;
    $plainTarget = $m->createLobby('Plain target', $host, 'Host Name');
    $plainTargetId = (string) $plainTarget['lobby']['id'];
    $createdLobbyIds[] = $plainTargetId;
    $m->copyLobbySettings($plainId, $plainTargetId);
    check($m->getLobbySettings($plainTargetId)['revision'] === 0, 'copying defaults writes nothing');

    $m->setLobbyState($lobbyId, $host, 'in_game', 'minion_battles');
    $gameId = (string) $m->getLobby($lobbyId)->getGameId();
    $m->updateGameState($lobbyId, $gameId, $host, [
        'gamePhase' => 'battle',
        'selectedMissionId' => 'test_mission',
        'characterSelections' => [$host => 'char_host', $guest => 'char_guest'],
    ]);
    $retry = $m->claimMissionRetryLobby($lobbyId, $guest, 'Guest Name');
    $retryId = (string) ($retry['lobby']['id'] ?? '');
    $createdLobbyIds[] = $retryId;
    check($retryId !== '' && $m->getLobbySettings($retryId)['values']['meshOrders'] === true, 'the retry lobby starts with the lost lobby\'s settings');
} finally {
    foreach ($createdLobbyIds as $id) {
        if ($id !== '') {
            removeLobbyDir($id);
        }
    }
}

exit($failures > 0 ? 1 : 0);
