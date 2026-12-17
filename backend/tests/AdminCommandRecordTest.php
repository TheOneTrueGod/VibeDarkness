<?php

/**
 * Standalone check (no PHPUnit in this repo): `php backend/tests/AdminCommandRecordTest.php`.
 * Exits non-zero on failure.
 *
 * Admin join in progress (Step 5): an admin command is recorded in the replayed order stream through
 * AppendAdminCommandHandler::record. It appends one finalized row, is idempotent per commandId, rejects non-admin
 * issuers and closed ticks, is carried to applied by the ordinary batch merge, grants the issuer the unit it took
 * over, and is refused by the ordinary order endpoint's guard.
 */

declare(strict_types=1);

require __DIR__ . '/../../vendor/autoload.php';

use App\BattleStorage;
use App\Http\Handlers\Battle\AppendAdminCommandHandler;
use App\Http\Handlers\Battle\AppendOrderAccept;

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

$root = sys_get_temp_dir() . '/admin_command_test_' . bin2hex(random_bytes(6));
mkdir($root, 0755, true);
$s = new BattleStorage($root);
$lobby = 'L1';
$game = 'g1';

// The host has completed tick 9 and is paused for the batch at tick 10.
$s->appendFingerprints($lobby, $game, [['tick' => 9, 'fp' => '1111111111111111', 'paused' => true]]);

$takeControl = ['kind' => 'takeControl', 'unitId' => 'unit_boss'];

// 1. Record: success, one finalized pending row with the expected body.
$before = $s->getOrdersRevision($lobby, $game);
$r = AppendAdminCommandHandler::record($s, $lobby, $game, 'p1', true, 'adm_p1_a_1', 10, $takeControl);
check($r['success'] === true, 'an admin command is recorded');
check($r['idHash'] === BattleStorage::adminCommandIdHash('adm_p1_a_1'), 'row id is deterministic');
check($r['idHash'] === sha1('admin_command|adm_p1_a_1'), 'idHash is sha1 of admin_command|commandId');
check(($r['atTick'] ?? null) === 10, 'reply carries the atTick');
check($s->getOrdersRevision($lobby, $game) > $before, 'recording bumps the orders revision');
$rows = $s->getOrdersRange($lobby, $game, null, null);
check(count($rows) === 1, 'one row in the stream');
$row = $rows[0];
check(($row['atTick'] ?? null) === 10 && ($row['playerId'] ?? null) === 'p1', 'row is at the plane tick for the issuer');
check(($row['finalized'] ?? null) === true, 'row is finalized');
check(($row['order']['unitId'] ?? null) === 'admin:adm_p1_a_1', 'unitId is admin:<commandId>');
check(($row['order']['abilityId'] ?? null) === 'admin_command', 'abilityId is admin_command');
check(($row['order']['endTurn'] ?? null) === false, 'endTurn is false');
check(($row['order']['adminCommand']['commandId'] ?? null) === 'adm_p1_a_1', 'payload carries the commandId');
check(($row['order']['adminCommand']['issuerPlayerId'] ?? null) === 'p1', 'payload carries the issuer');
check(($row['order']['adminCommand']['command']['kind'] ?? null) === 'takeControl', 'payload carries the command');
check(BattleStorage::isAdminCommandOrder($row['order']), 'row is recognised as an admin command');
check(!BattleStorage::isAdminCommandOrder(['unitId' => 'u', 'abilityId' => 'wait', 'targets' => []]), 'an ordinary order is not an admin command');

// 2. Idempotent: a repeat with another atTick returns alreadyRecorded and the ORIGINAL atTick.
$rev = $s->getOrdersRevision($lobby, $game);
$again = AppendAdminCommandHandler::record($s, $lobby, $game, 'p1', true, 'adm_p1_a_1', 11, $takeControl);
check($again['success'] === true && ($again['alreadyRecorded'] ?? false) === true, 'a repeat is alreadyRecorded');
check(($again['atTick'] ?? null) === 10, 'a repeat returns the original atTick');
check(count($s->getOrdersRange($lobby, $game, null, null)) === 1, 'a repeat stays one row');
check($s->getOrdersRevision($lobby, $game) === $rev, 'a repeat keeps the revision');

// 3. Non-admin issuer and malformed input are rejected, writing nothing.
$na = AppendAdminCommandHandler::record($s, $lobby, $game, 'p2', false, 'adm_p2_a_1', 10, $takeControl);
check($na['success'] === false && ($na['rejectedReason'] ?? '') === 'not_admin', 'a non-admin issuer is rejected');
$bad = AppendAdminCommandHandler::record($s, $lobby, $game, 'p1', true, 'bad id!', 10, $takeControl);
check($bad['success'] === false, 'a bad commandId is rejected');
$nokind = AppendAdminCommandHandler::record($s, $lobby, $game, 'p1', true, 'adm_p1_a_2', 10, ['unitId' => 'x']);
check($nokind['success'] === false, 'a command without a kind is rejected');
check(count($s->getOrdersRange($lobby, $game, null, null)) === 1, 'rejections write nothing');

// 4. The batch merge moves the row to applied.
$s->mergeFinalizedPendingForBatch($lobby, $game, 10);
$split = $s->getOrdersRangeSplit($lobby, $game, null, null);
check(count($split['pending']) === 0, 'nothing left pending after the merge');
check(count($split['applied']) === 1 && BattleStorage::isAdminCommandOrder($split['applied'][0]['order'] ?? null), 'the admin row is in applied_orders after the merge');
$found = $s->findOrderRowByIdHash($lobby, $game, BattleStorage::adminCommandIdHash('adm_p1_a_1'));
check($found !== null && $found['atTick'] === 10, 'findOrderRowByIdHash finds an applied row');
$again2 = AppendAdminCommandHandler::record($s, $lobby, $game, 'p1', true, 'adm_p1_a_1', 12, $takeControl);
check(($again2['alreadyRecorded'] ?? false) === true && ($again2['atTick'] ?? null) === 10, 'a repeat after the merge is still alreadyRecorded');

// 5. Past ticks are rejected like any order.
$s->appendFingerprints($lobby, $game, [['tick' => 20, 'fp' => 'abcdabcdabcdabcd', 'paused' => false]]);
$late = AppendAdminCommandHandler::record($s, $lobby, $game, 'p1', true, 'adm_p1_a_3', 12, $takeControl);
check($late['success'] === false && ($late['rejectedReason'] ?? '') === 'tick_in_past', 'a command for a closed tick is a rejection');
check($s->findOrderRowByIdHash($lobby, $game, BattleStorage::adminCommandIdHash('adm_p1_a_3')) === null, 'a rejected command writes nothing');

// 6. Owner check: after a recorded takeControl, the issuer's ordinary order passes although the snapshot says otherwise.
$s->saveSnapshot($lobby, $game, 20, [
    'gameTick' => 20,
    'units' => [['id' => 'unit_boss', 'ownerId' => 'ai']],
]);
$s->appendFingerprints($lobby, $game, [['tick' => 21, 'fp' => 'ffffffffffffffff', 'paused' => true]]);
$tc = AppendAdminCommandHandler::record($s, $lobby, $game, 'p1', true, 'adm_p1_a_4', 22, ['kind' => 'takeControl', 'unitId' => 'unit_boss']);
check($tc['success'] === true, 'a takeControl is recorded after the snapshot');
$ordinary = static fn(string $player, string $unit, int $tick): array => AppendOrderAccept::tryAppend($s, $lobby, $game, $player, [
    'atTick' => $tick,
    'order' => ['unitId' => $unit, 'abilityId' => 'wait', 'targets' => [], 'endTurn' => true],
    'idHash' => 'ord_' . $player . '_' . $unit . '_' . $tick,
    'finalized' => true,
]);
$ok = $ordinary('p1', 'unit_boss', 22);
check($ok['rejectedReason'] === null && $ok['appended'] === true, 'the issuer may order the unit they took over');
$no = $ordinary('p2', 'unit_boss', 22);
check($no['rejectedReason'] === 'not_unit_owner', 'another player still cannot order that unit');
$other = $ordinary('p1', 'unit_other', 22);
check(in_array($other['rejectedReason'], ['unknown_unit', 'not_unit_owner'], true), 'the issuer cannot order an unrelated unit');

// 7. The ordinary order guard: an admin body is recognised so POST /orders can refuse it.
check(BattleStorage::isAdminCommandOrder([
    'unitId' => 'admin:x', 'abilityId' => 'admin_command', 'targets' => [], 'endTurn' => false,
    'adminCommand' => ['commandId' => 'x', 'issuerPlayerId' => 'p1', 'command' => ['kind' => 'killUnit', 'unitId' => 'u']],
]), 'POST /orders guard recognises an admin body');

removeTree($root);
echo $failures === 0 ? "All checks passed\n" : "{$failures} check(s) failed\n";
exit($failures === 0 ? 0 : 1);
