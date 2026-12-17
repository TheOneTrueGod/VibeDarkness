<?php

/**
 * Standalone check (no PHPUnit in this repo): `php backend/tests/AdminJoinInProgressTest.php`.
 * Exits non-zero on failure.
 *
 * An admin may join a full lobby (a battle in progress) with adminJoinInProgress; the capacity check
 * is skipped only for that flag, and a rejoin stays a rejoin. Non-admin gating is the handler's job
 * (it only forwards the flag for ROLE_ADMIN accounts), so it is checked at the manager boundary here.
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
    if (is_dir($dir)) {
        foreach (new RecursiveIteratorIterator(
            new RecursiveDirectoryIterator($dir, FilesystemIterator::SKIP_DOTS),
            RecursiveIteratorIterator::CHILD_FIRST,
        ) as $f) {
            $f->isDir() ? rmdir($f->getPathname()) : unlink($f->getPathname());
        }
        rmdir($dir);
    }
    $file = dirname(__DIR__, 2) . '/storage/lobbies/' . $lobbyId . '.json';
    if (is_file($file)) {
        unlink($file);
    }
}

$m = LobbyManager::getInstance();
$suffix = bin2hex(random_bytes(3));
$host = 'ajip_host_' . $suffix;
$guest = 'ajip_guest_' . $suffix;
$admin = 'ajip_admin_' . $suffix;
$lobbyId = null;

try {
    // A two-slot lobby that is already full.
    $created = $m->createLobby('Mission: Test', $host, 'Host Name', 2);
    $lobbyId = (string) $created['lobby']['id'];
    $m->joinLobby($lobbyId, $guest, 'Guest Name');

    // Without the flag, an outsider is refused.
    $refused = $m->joinLobby($lobbyId, $admin, 'Admin Name');
    check(($refused['error'] ?? null) === 'Lobby is full', 'a full lobby refuses a join without the flag');
    check($m->getLobby($lobbyId)->getPlayer($admin) === null, 'the refused player was not added');

    // With the flag (the handler only forwards it for admins), the join succeeds past capacity.
    $joined = $m->joinLobby($lobbyId, $admin, 'Admin Name', false, true);
    check(!isset($joined['error']) && ($joined['isRejoin'] ?? true) === false, 'adminJoinInProgress joins a full lobby');
    $lobby = $m->getLobby($lobbyId);
    check($lobby->getPlayer($admin) !== null, 'the admin is now a lobby player');
    check($lobby->getPlayerCount() === 3, 'the lobby holds more players than maxPlayers');

    // A rejoin stays a rejoin, with or without the flag.
    $rejoin = $m->joinLobby($lobbyId, $admin, 'Admin Name');
    check(($rejoin['isRejoin'] ?? false) === true, 'an existing player rejoining is a rejoin without the flag');
    $rejoinFlag = $m->joinLobby($lobbyId, $admin, 'Admin Name', false, true);
    check(($rejoinFlag['isRejoin'] ?? false) === true, 'an existing player rejoining is a rejoin with the flag');
    check($m->getLobby($lobbyId)->getPlayerCount() === 3, 'rejoining adds no extra player');

    // The flag does not weaken the capacity check for later non-flagged joins.
    $other = 'ajip_other_' . $suffix;
    $stillFull = $m->joinLobby($lobbyId, $other, 'Other Name');
    check(($stillFull['error'] ?? null) === 'Lobby is full', 'a later join without the flag is still refused');
} finally {
    if ($lobbyId !== null) {
        removeLobbyDir($lobbyId);
    }
}

exit($failures === 0 ? 0 : 1);
