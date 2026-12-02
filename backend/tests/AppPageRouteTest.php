<?php

/**
 * Standalone check (no PHPUnit in this repo): `php backend/tests/AppPageRouteTest.php`.
 * Exits non-zero on failure.
 *
 * AppPageRoute sends deep links to client routes to the app page, while API calls, built assets
 * and missing files keep their own handling.
 */

declare(strict_types=1);

require __DIR__ . '/../../vendor/autoload.php';

use App\Http\AppPageRoute;

$failures = 0;

function check(bool $ok, string $label): void
{
    global $failures;
    echo ($ok ? 'PASS ' : 'FAIL ') . $label . "\n";
    if (!$ok) {
        $failures++;
    }
}

foreach (
    [
        '/',
        '/index.html',
        '/lobby/ABC123',
        '/campaign',
        '/campaign/ideas/storybook/resources',
        '/players',
        '/players/1/characters/char_4c60b261f87a80fb/upgrades',
        '/some/future/route',
    ] as $pagePath
) {
    check(AppPageRoute::matches('GET', $pagePath), "GET $pagePath serves the app page");
}

check(AppPageRoute::matches('HEAD', '/players'), 'HEAD of a page path serves the app page');
check(!AppPageRoute::matches('POST', '/players'), 'POST never serves the app page');

foreach (
    [
        '/api/account/me',
        '/api',
        '/lobby_debug',
        '/lobby_debug/summary',
        '/assets/index-abc123.js',
        '/assets/missing-deadbeef.mp3',
        '/favicon.ico',
        '/robots.txt',
        '/js/old.js',
        '/storage/accounts.json',
    ] as $otherPath
) {
    check(!AppPageRoute::matches('GET', $otherPath), "GET $otherPath is not an app page");
}

if ($failures > 0) {
    echo "\n$failures failure(s)\n";
    exit(1);
}
echo "\nAll passed\n";
