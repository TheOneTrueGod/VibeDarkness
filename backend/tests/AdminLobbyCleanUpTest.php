<?php

/**
 * Standalone check (no PHPUnit in this repo): `php backend/tests/AdminLobbyCleanUpTest.php`.
 * Exits non-zero on failure.
 */

declare(strict_types=1);

require __DIR__ . '/../../vendor/autoload.php';

use App\BattleStorage;
use App\Http\Handlers\Admin\CleanUpAdminLobbiesHandler;

$failures = 0;

function check(bool $ok, string $label): void
{
    global $failures;
    echo ($ok ? 'PASS ' : 'FAIL ') . $label . "\n";
    if (!$ok) {
        $failures++;
    }
}

const CUTOFF = 1_000_000;

$root = sys_get_temp_dir() . '/admin_cleanup_test_' . bin2hex(random_bytes(6));

function addLobby(string $root, string $id, ?array $state): void
{
    mkdir("$root/lobbies/$id/snapshots", 0755, true);
    file_put_contents("$root/lobbies/$id/snapshots/60.json", '{}');
    if ($state !== null) {
        file_put_contents("$root/lobbies/$id/lobby_state.json", json_encode($state));
    }
}

addLobby($root, 'OLD1', ['createdAt' => CUTOFF - 0.5]);
addLobby($root, '123456', ['createdAt' => CUTOFF - 500]);
addLobby($root, 'EDGE', ['createdAt' => CUTOFF]);
addLobby($root, 'NEW1', ['createdAt' => CUTOFF + 1]);
addLobby($root, 'LIVE', ['createdAt' => CUTOFF - 500]);
addLobby($root, 'NODATE', ['players' => []]);
addLobby($root, 'NOSTATE', null);

$result = CleanUpAdminLobbiesHandler::cleanUp($root, CUTOFF, ['LIVE']);
sort($result['deletedIds'], SORT_STRING);

check($result === ['deletedIds' => ['123456', 'OLD1'], 'failedIds' => []], 'reports only the old, idle lobbies');
check(!file_exists("$root/lobbies/OLD1") && !file_exists("$root/lobbies/123456"), 'old lobby folders are gone, nested files included');
foreach (['EDGE', 'NEW1', 'LIVE', 'NODATE', 'NOSTATE'] as $kept) {
    check(is_file("$root/lobbies/$kept/snapshots/60.json"), "$kept is kept");
}
check(CleanUpAdminLobbiesHandler::cleanUp($root . '/missing', CUTOFF, []) === ['deletedIds' => [], 'failedIds' => []], 'no storage folder is fine');

$storage = new BattleStorage($root);
foreach (['EDGE', 'NEW1', 'LIVE', 'NODATE', 'NOSTATE'] as $id) {
    $storage->deleteLobbyStorage($id);
}
rmdir("$root/lobbies");
rmdir($root);

exit($failures === 0 ? 0 : 1);
