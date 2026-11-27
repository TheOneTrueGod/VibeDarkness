<?php

/**
 * Standalone check (no PHPUnit in this repo): `php backend/tests/StaticAssetResponderTest.php`.
 * Exits non-zero on failure.
 *
 * StaticAssetResponder parses byte ranges (so <audio> can stream and seek) and cache validators
 * (so repeat visits get a 304 instead of re-downloading hashed assets).
 */

declare(strict_types=1);

require __DIR__ . '/../../vendor/autoload.php';

use App\Http\StaticAssetResponder;

$failures = 0;

function check(bool $ok, string $label): void
{
    global $failures;
    echo ($ok ? 'PASS ' : 'FAIL ') . $label . "\n";
    if (!$ok) {
        $failures++;
    }
}

$size = 1000;

check(StaticAssetResponder::parseRange(null, $size) === null, 'no Range header serves the whole file');
check(StaticAssetResponder::parseRange('bytes=0-', $size) === [0, 999], 'open-ended range runs to the end');
check(StaticAssetResponder::parseRange('bytes=100-199', $size) === [100, 199], 'closed range is inclusive');
check(StaticAssetResponder::parseRange('bytes=900-5000', $size) === [900, 999], 'range end is clamped to the file');
check(StaticAssetResponder::parseRange('bytes=-100', $size) === [900, 999], 'suffix range is the last N bytes');
check(StaticAssetResponder::parseRange('bytes=-5000', $size) === [0, 999], 'oversized suffix range is the whole file');
check(StaticAssetResponder::parseRange('bytes=1000-', $size) === false, 'range starting past the end is unsatisfiable');
check(StaticAssetResponder::parseRange('bytes=200-100', $size) === false, 'backwards range is unsatisfiable');
check(StaticAssetResponder::parseRange('bytes=0-1,5-9', $size) === null, 'multi-range falls back to the whole file');
check(StaticAssetResponder::parseRange('items=0-1', $size) === null, 'non-byte unit falls back to the whole file');

$etag = '"abc-3e8"';
$mtime = 1_700_000_000;
check(StaticAssetResponder::isNotModified($etag, null, $etag, $mtime), 'matching ETag is not modified');
check(StaticAssetResponder::isNotModified('"x", ' . $etag, null, $etag, $mtime), 'ETag list containing a match is not modified');
check(!StaticAssetResponder::isNotModified('"other"', null, $etag, $mtime), 'different ETag is modified');
check(
    StaticAssetResponder::isNotModified(null, gmdate('D, d M Y H:i:s', $mtime) . ' GMT', $etag, $mtime),
    'If-Modified-Since at the file time is not modified',
);
check(
    !StaticAssetResponder::isNotModified(null, gmdate('D, d M Y H:i:s', $mtime - 60) . ' GMT', $etag, $mtime),
    'If-Modified-Since before the file time is modified',
);
check(!StaticAssetResponder::isNotModified(null, null, $etag, $mtime), 'no validators is modified');

check(StaticAssetResponder::mimeType('song-abc.mp3') === 'audio/mpeg', 'mp3 is audio/mpeg');
check(StaticAssetResponder::mimeType('font.WOFF2') === 'font/woff2', 'extension match ignores case');

exit($failures === 0 ? 0 : 1);
