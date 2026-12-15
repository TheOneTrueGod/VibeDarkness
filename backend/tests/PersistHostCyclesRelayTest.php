<?php

/**
 * Standalone check (no PHPUnit in this repo): `php backend/tests/PersistHostCyclesRelayTest.php`.
 * Exits non-zero on failure.
 *
 * Mesh orders: the host relays a joiner's order row through persist-cycles with a per-row `playerId`.
 * parseOrderRows defaults the player to the host and rejects non-members; AppendOrderAccept::tryAppend
 * stores the relayed player's id and enforces the unit-owner check for that player.
 */

declare(strict_types=1);

require __DIR__ . '/../../vendor/autoload.php';

use App\BattleStorage;
use App\Http\Handlers\Battle\AppendOrderAccept;
use App\Http\Handlers\Battle\PersistHostCyclesHandler;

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

$members = ['host' => true, 'p2' => true];
$isMember = static fn(string $pid): bool => isset($members[$pid]);
$order = static fn(string $unit): array => ['unitId' => $unit, 'abilityId' => 'wait', 'targets' => [], 'endTurn' => true];

// 1. parseOrderRows: default to host, keep a member, reject a non-member.
$parsed = PersistHostCyclesHandler::parseOrderRows(
    [['atTick' => 10, 'order' => $order('u1'), 'idHash' => 'a']],
    'host',
    $isMember,
);
check(isset($parsed['rows']) && $parsed['rows'][0]['playerId'] === 'host', 'a row without playerId means the host');

$parsed = PersistHostCyclesHandler::parseOrderRows(
    [['atTick' => 10, 'order' => $order('u2'), 'idHash' => 'b', 'playerId' => 'p2']],
    'host',
    $isMember,
);
check(isset($parsed['rows']) && $parsed['rows'][0]['playerId'] === 'p2', 'a lobby member playerId is kept');

$parsed = PersistHostCyclesHandler::parseOrderRows(
    [['atTick' => 10, 'order' => $order('u2'), 'idHash' => 'c', 'playerId' => 'stranger']],
    'host',
    $isMember,
);
check(isset($parsed['error']) && $parsed['error'] === 'order playerId not in lobby', 'a non-member playerId is rejected');

$parsed = PersistHostCyclesHandler::parseOrderRows(
    [['atTick' => 10, 'order' => ['unitId' => 'u1', 'abilityId' => 'admin_command']]],
    'host',
    $isMember,
);
check(isset($parsed['error']), 'admin commands are still refused');

// 2. tryAppend with a relayed player id.
$root = sys_get_temp_dir() . '/persist_relay_test_' . bin2hex(random_bytes(6));
mkdir($root, 0755, true);
$s = new BattleStorage($root);
$lobby = 'L1';
$game = 'g1';

$s->appendFingerprints($lobby, $game, [['tick' => 9, 'fp' => '1111111111111111', 'paused' => true]]);
$s->saveSnapshot($lobby, $game, 9, [
    'gameTick' => 9,
    'waitingForOrders' => [
        'atTick' => 10,
        'waiters' => [
            ['unitId' => 'u_host', 'ownerId' => 'host'],
            ['unitId' => 'u_p2', 'ownerId' => 'p2'],
        ],
    ],
    'units' => [],
]);

$ok = AppendOrderAccept::tryAppend($s, $lobby, $game, 'p2', [
    'atTick' => 10,
    'order' => $order('u_p2'),
    'idHash' => 'relayed1',
    'finalized' => true,
]);
check($ok['rejectedReason'] === null, 'a relayed row for the unit owner is accepted');
$rows = $s->getOrdersRange($lobby, $game, null, null);
check(count($rows) === 1 && ($rows[0]['playerId'] ?? null) === 'p2', 'the stored row carries the relayed player id');

$bad = AppendOrderAccept::tryAppend($s, $lobby, $game, 'p2', [
    'atTick' => 10,
    'order' => $order('u_host'),
    'idHash' => 'relayed2',
    'finalized' => true,
]);
check(($bad['rejectedReason'] ?? '') === 'not_unit_owner', 'a relayed row for another player\'s unit is not_unit_owner');
check(count($s->getOrdersRange($lobby, $game, null, null)) === 1, 'the rejected row writes nothing');

// 3. A row the next snapshot covers (host tail still 9, snapshot 20 follows in the same request).
$late = static fn(string $hash, int $tick, ?int $covered): array => AppendOrderAccept::tryAppend($s, $lobby, $game, 'p2', [
    'atTick' => $tick,
    'order' => $order('u_p2'),
    'idHash' => $hash,
    'finalized' => true,
], false, $covered);
check($late('late1', 15, null)['rejectedReason'] === 'tick_ahead_of_host', 'without a covering snapshot the row is ahead of the host');
check($late('late2', 21, 20)['rejectedReason'] === 'tick_ahead_of_host', 'a row past the covering snapshot is still ahead of the host');
check($late('late3', 9, 20)['rejectedReason'] === 'tick_in_past', 'a covering snapshot does not reopen past ticks');

$append = new ReflectionMethod(PersistHostCyclesHandler::class, 'appendRow');
$append->setAccessible(true);
$covered = $append->invoke(null, $s, $lobby, $game, [
    'atTick' => 10,
    'order' => $order('u_p2'),
    'idHash' => 'late4',
    'finalized' => true,
    'playerId' => 'p2',
], 20);
check($covered['rejectedReason'] === null, 'a relayed row the snapshot covers is accepted');
$stored = array_values(array_filter(
    $s->getOrdersRange($lobby, $game, null, null),
    static fn(array $r): bool => ($r['idHash'] ?? null) === 'late4',
));
check(count($stored) === 1 && ($stored[0]['playerId'] ?? null) === 'p2', 'the covered row is stored under the relayed player id');

removeTree($root);
echo $failures === 0 ? "All checks passed\n" : "{$failures} check(s) failed\n";
exit($failures === 0 ? 0 : 1);
