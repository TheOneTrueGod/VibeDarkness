<?php

/**
 * Standalone check (no PHPUnit in this repo): `php backend/tests/AdminLobbyReplayTest.php`.
 * Exits non-zero on failure.
 */

declare(strict_types=1);

require __DIR__ . '/../../vendor/autoload.php';

use App\BattleStorage;
use App\Http\Handlers\Admin\GetAdminLobbyReplayHandler;

$failures = 0;

function check(bool $ok, string $label): void
{
    global $failures;
    echo ($ok ? 'PASS ' : 'FAIL ') . $label . "\n";
    if (!$ok) {
        $failures++;
    }
}

function removeTree(string $dir): void
{
    foreach (new RecursiveIteratorIterator(
        new RecursiveDirectoryIterator($dir, FilesystemIterator::SKIP_DOTS),
        RecursiveIteratorIterator::CHILD_FIRST,
    ) as $f) {
        $f->isDir() ? rmdir($f->getPathname()) : unlink($f->getPathname());
    }
    rmdir($dir);
}

function makeRoot(): string
{
    $root = sys_get_temp_dir() . '/admin_replay_test_' . bin2hex(random_bytes(6));
    mkdir($root . '/lobbies/L1/snapshots', 0755, true);
    return $root;
}

function put(string $root, string $name, mixed $data): void
{
    file_put_contents($root . '/lobbies/L1/' . $name, is_string($data) ? $data : json_encode($data));
}

function writeLobby(string $root, bool $withGame = true, bool $withInitial = true): void
{
    put($root, 'lobby_state.json', [
        'hostId' => '1',
        'gameId' => 'g1',
        'players' => [
            '1' => ['name' => 'Host', 'color' => '#111111', 'isHost' => true, 'reconnectToken' => 'secret'],
            '2' => ['name' => 'Guest', 'color' => '#222222', 'isHost' => false, 'reconnectToken' => 'secret2'],
        ],
    ]);
    if ($withGame) {
        put($root, 'game_g1.json', ['gameId' => 'g1', 'selectedMissionId' => 'quest_x', 'gamePhase' => 'battle']);
    }
    if ($withInitial) {
        put($root, 'initial_state.json', ['state' => ['tick' => 0, 'units' => []], 'initialFingerprint' => 'abc']);
    }
}

// 1. Happy path
$root = makeRoot();
writeLobby($root);
$s = new BattleStorage($root);
$s->appendOrder('L1', 'g1', ['atTick' => 2, 'playerId' => '1', 'order' => ['unitId' => 'u1', 'abilityId' => 'wait', 'targets' => [], 'endTurn' => true], 'idHash' => 'applied', 'finalized' => true]);
$s->mergeFinalizedPendingForBatch('L1', 'g1', 2);
$s->appendOrder('L1', 'g1', ['atTick' => 5, 'playerId' => '2', 'order' => ['unitId' => 'u2', 'abilityId' => 'wait', 'targets' => [], 'endTurn' => true], 'idHash' => 'pending', 'finalized' => true]);
put($root, 'fingerprints.jsonl', "{\"tick\":10,\"fp\":\"a\",\"paused\":false}\n{\"tick\":40,\"fp\":\"b\",\"paused\":false}\n\n");
put($root, 'snapshots/100.json', '{"tick":100,"state":{"gameTick":100}}');
put($root, 'snapshots/60.json', '{"tick":60,"state":{"gameTick":60}}');
$res = GetAdminLobbyReplayHandler::buildReplay($root, 'L1');
$r = $res['replay'] ?? null;
check($r !== null, 'happy path returns a replay');
check(($r['lobbyId'] ?? null) === 'L1' && ($r['gameId'] ?? null) === 'g1' && ($r['missionId'] ?? null) === 'quest_x', 'ids and mission id');
check(($r['initialState'] ?? null) === ['tick' => 0, 'units' => []], 'initialState is the state object');
$hashes = array_map(static fn($o) => $o['idHash'], $r['orders'] ?? []);
sort($hashes);
check($hashes === ['applied', 'pending'], 'pending and applied orders both included');
check(count($r['players'] ?? []) === 2 && $r['players'][0] === ['id' => '1', 'name' => 'Host', 'color' => '#111111', 'isHost' => true], 'players trimmed and in order');
check(!str_contains(json_encode($r), 'reconnectToken'), 'no reconnectToken leaked');
check(($r['endTick'] ?? null) === 100, 'endTick is max of fingerprint, snapshots, orders');
check(($r['checkpoints'] ?? null) === [
    ['tick' => 60, 'state' => ['gameTick' => 60]],
    ['tick' => 100, 'state' => ['gameTick' => 100]],
], 'snapshots become checkpoints, ascending by tick');
removeTree($root);

// 2. endTick from orders / fingerprints alone, and null when none
$root = makeRoot();
writeLobby($root);
$res = GetAdminLobbyReplayHandler::buildReplay($root, 'L1');
check(is_array($res['replay'] ?? null) && array_key_exists('endTick', $res['replay']) && $res['replay']['endTick'] === null, 'endTick null with no ticks');
(new BattleStorage($root))->appendOrder('L1', 'g1', ['atTick' => 7, 'playerId' => '1', 'order' => ['unitId' => 'u1'], 'idHash' => 'o', 'finalized' => true]);
$res = GetAdminLobbyReplayHandler::buildReplay($root, 'L1');
check(($res['replay']['endTick'] ?? null) === 7, 'endTick from orders alone');
removeTree($root);

// 3. Missing initial_state
$root = makeRoot();
writeLobby($root, true, false);
$res = GetAdminLobbyReplayHandler::buildReplay($root, 'L1');
check($res !== null && $res['replay'] === null && $res['reason'] === 'no_battle', 'missing initial_state -> null replay');
removeTree($root);

// 4. Missing game file (no mission id)
$root = makeRoot();
writeLobby($root, false, true);
$res = GetAdminLobbyReplayHandler::buildReplay($root, 'L1');
check($res !== null && $res['replay'] === null && $res['reason'] === 'no_battle', 'no mission id -> null replay');
removeTree($root);

// 5. Game id falls back to the single game file; unknown lobby -> null and no dir created
$root = makeRoot();
writeLobby($root);
$state = json_decode(file_get_contents($root . '/lobbies/L1/lobby_state.json'), true);
unset($state['gameId']);
put($root, 'lobby_state.json', $state);
$res = GetAdminLobbyReplayHandler::buildReplay($root, 'L1');
check(($res['replay']['gameId'] ?? null) === 'g1', 'gameId falls back to the single game file');
check(GetAdminLobbyReplayHandler::buildReplay($root, 'NOPE') === null, 'unknown lobby -> null');
check(!is_dir($root . '/lobbies/NOPE'), 'unknown lobby dir is not created');
removeTree($root);

echo $failures === 0 ? "All checks passed\n" : "{$failures} check(s) failed\n";
exit($failures === 0 ? 0 : 1);
