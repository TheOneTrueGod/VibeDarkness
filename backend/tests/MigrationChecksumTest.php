<?php

/**
 * Standalone check (no PHPUnit in this repo): `php backend/tests/MigrationChecksumTest.php`.
 * Exits non-zero on failure.
 *
 * Migration checksums ignore line endings, so the same committed migration hashes the same from a
 * Windows (CRLF) checkout and a Unix (LF) one, and ledgers recorded with the old raw-bytes hash of
 * either form do not raise a false "modified after it ran" warning.
 */

declare(strict_types=1);

require __DIR__ . '/../../vendor/autoload.php';

use App\Migrations\MigrationRunner;

$failures = 0;

function check(bool $ok, string $label): void
{
    global $failures;
    echo ($ok ? 'PASS ' : 'FAIL ') . $label . "\n";
    if (!$ok) {
        $failures++;
    }
}

$dir = sys_get_temp_dir() . '/migration_checksum_test_' . bin2hex(random_bytes(4));
mkdir($dir);
$lfText = "<?php\n\nfinal class Example\n{\n}\n";
$crlfText = str_replace("\n", "\r\n", $lfText);
$lf = $dir . '/lf.php';
$crlf = $dir . '/crlf.php';
$edited = $dir . '/edited.php';
file_put_contents($lf, $lfText);
file_put_contents($crlf, $crlfText);
file_put_contents($edited, $lfText . "// changed\n");

try {
    check(
        MigrationRunner::fileChecksum($lf) === MigrationRunner::fileChecksum($crlf),
        'LF and CRLF copies of a file have the same checksum'
    );
    check(
        MigrationRunner::fileChecksumMatches(MigrationRunner::fileChecksum($lf), $crlf),
        'a new-style checksum matches the file in either line ending'
    );
    $oldLfHash = hash('sha256', $lfText);
    $oldCrlfHash = hash('sha256', $crlfText);
    check(MigrationRunner::fileChecksumMatches($oldLfHash, $crlf), 'old raw LF hash matches a CRLF copy');
    check(MigrationRunner::fileChecksumMatches($oldCrlfHash, $lf), 'old raw CRLF hash matches an LF copy');
    check(!MigrationRunner::fileChecksumMatches($oldLfHash, $edited), 'an edited file still reports drift');
    check(
        !MigrationRunner::fileChecksumMatches(MigrationRunner::fileChecksum($lf), $edited),
        'an edited file does not match the new-style checksum'
    );
} finally {
    foreach ([$lf, $crlf, $edited] as $f) {
        @unlink($f);
    }
    @rmdir($dir);
}

exit($failures === 0 ? 0 : 1);
