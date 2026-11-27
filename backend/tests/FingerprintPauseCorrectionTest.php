<?php

/**
 * Standalone check (no PHPUnit in this repo): `php backend/tests/FingerprintPauseCorrectionTest.php`.
 * Exits non-zero on failure.
 *
 * A same-hash running -> paused fingerprint row is a pause correction (appended, readers upgrade).
 * The reverse direction and any different hash stay conflicts; first fp wins.
 */

declare(strict_types=1);

require __DIR__ . '/../../vendor/autoload.php';

use App\BattleStorage;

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

/** @return list<array<string,mixed>> */
function fileLines(string $root, string $lobby, string $game): array
{
    $matches = glob($root . '/lobbies/' . $lobby . '/fingerprints.jsonl') ?: [];
    if (count($matches) === 0) {
        $matches = glob($root . '/**/fingerprints.jsonl') ?: [];
    }
    $out = [];
    foreach (file($matches[0], FILE_IGNORE_NEW_LINES | FILE_SKIP_EMPTY_LINES) ?: [] as $l) {
        $out[] = json_decode($l, true);
    }
    return $out;
}

$root = sys_get_temp_dir() . '/fp_pause_correction_test_' . bin2hex(random_bytes(6));
mkdir($root, 0755, true);
$s = new BattleStorage($root);
$game = 'g1';
$fpA = 'aaaaaaaaaaaaaaaa';
$fpB = 'bbbbbbbbbbbbbbbb';

// 1. false then true, same fp: correction.
$lobby = 'L1';
$r1 = $s->appendFingerprints($lobby, $game, [['tick' => 1708, 'fp' => $fpA, 'paused' => false]]);
check($r1['appended'] === 1 && $r1['pauseCorrections'] === 0, 'first row appended');
$r2 = $s->appendFingerprints($lobby, $game, [['tick' => 1708, 'fp' => $fpA, 'paused' => true]]);
check($r2['pauseCorrections'] === 1 && $r2['conflicts'] === 0, 'false then true is a pause correction');
$range = $s->getFingerprintsRange($lobby, $game, 1708, 1708);
check(count($range) === 1 && $range[0]['paused'] === true && $range[0]['fp'] === $fpA, 'range reports paused');
$latest = $s->getLatestFingerprint($lobby, $game);
check($latest !== null && $latest['tick'] === 1708 && $latest['paused'] === true, 'latest reports paused');
$lines = fileLines($root, $lobby, $game);
check(count($lines) === 2 && $lines[0]['paused'] === false && $lines[1]['paused'] === true, 'file has two lines, first untouched');

// A later running retry cannot undo the correction.
$r2b = $s->appendFingerprints($lobby, $game, [['tick' => 1708, 'fp' => $fpA, 'paused' => false]]);
check($r2b['conflicts'] === 1 && $r2b['pauseCorrections'] === 0, 'running retry after correction is a conflict');
$range = $s->getFingerprintsRange($lobby, $game, 1708, 1708);
check($range[0]['paused'] === true, 'running retry does not downgrade');

// 2. One call with [false, true].
$lobby = 'L2';
$r = $s->appendFingerprints($lobby, $game, [
    ['tick' => 50, 'fp' => $fpA, 'paused' => false],
    ['tick' => 50, 'fp' => $fpA, 'paused' => true],
]);
check($r['appended'] === 1 && $r['pauseCorrections'] === 1 && $r['conflicts'] === 0, 'single call [false, true] corrects');
$range = $s->getFingerprintsRange($lobby, $game, 50, 50);
check($range[0]['paused'] === true, 'single call ends paused');

// 3. true then false: conflict.
$lobby = 'L3';
$s->appendFingerprints($lobby, $game, [['tick' => 60, 'fp' => $fpA, 'paused' => true]]);
$r = $s->appendFingerprints($lobby, $game, [['tick' => 60, 'fp' => $fpA, 'paused' => false]]);
check($r['conflicts'] === 1 && $r['pauseCorrections'] === 0 && $r['appended'] === 0, 'true then false is a conflict');
$range = $s->getFingerprintsRange($lobby, $game, 60, 60);
check($range[0]['paused'] === true, 'stays paused');
check(count(fileLines($root, $lobby, $game)) === 1, 'conflict writes nothing');

// 4. Different fp: conflict, original fp kept.
$lobby = 'L4';
$s->appendFingerprints($lobby, $game, [['tick' => 70, 'fp' => $fpA, 'paused' => false]]);
$r = $s->appendFingerprints($lobby, $game, [['tick' => 70, 'fp' => $fpB, 'paused' => true]]);
check($r['conflicts'] === 1 && $r['pauseCorrections'] === 0, 'different fp is a conflict');
$range = $s->getFingerprintsRange($lobby, $game, 70, 70);
check($range[0]['fp'] === $fpA && $range[0]['paused'] === false, 'original fp and flag kept');
$latest = $s->getLatestFingerprint($lobby, $game);
check($latest !== null && $latest['fp'] === $fpA, 'latest keeps original fp');

// 5. Identical row: duplicate.
$lobby = 'L5';
$s->appendFingerprints($lobby, $game, [['tick' => 80, 'fp' => $fpA, 'paused' => false]]);
$r = $s->appendFingerprints($lobby, $game, [['tick' => 80, 'fp' => $fpA, 'paused' => false]]);
check($r['duplicates'] === 1 && $r['pauseCorrections'] === 0 && $r['conflicts'] === 0, 'identical row is a duplicate');

removeTree($root);
echo $failures === 0 ? "All checks passed\n" : "{$failures} check(s) failed\n";
exit($failures === 0 ? 0 : 1);
