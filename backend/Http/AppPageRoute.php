<?php

namespace App\Http;

/**
 * Decides which requests get the single-page app (dist/index.html) instead of the API router.
 *
 * Any GET/HEAD for a page path is answered with the app page, so a deep link to a client route
 * (/players/1/characters/x/upgrades, /campaign/ideas/..., /lobby/ABC) loads the app, which then
 * routes itself. New client routes need no server change.
 *
 * Not page paths:
 * - /api/... and /lobby_debug/...: the API router answers these.
 * - /assets/...: built files. A missing one must stay a 404, never HTML: a browser that cached
 *   an HTML body under a hashed asset name would keep it for a year (immutable caching).
 * - Anything whose last segment has a file extension (favicon.ico, robots.txt, old /js/x.js):
 *   a missing file should 404, not return the app page with the wrong type.
 */
final class AppPageRoute
{
    public static function matches(string $method, string $path): bool
    {
        if ($method !== 'GET' && $method !== 'HEAD') {
            return false;
        }
        if (preg_match('#^/(api|lobby_debug|assets)(/|$)#', $path)) {
            return false;
        }
        $lastSegment = substr($path, strrpos($path, '/') + 1);
        if (preg_match('#\.[A-Za-z0-9]+$#', $lastSegment) && $lastSegment !== 'index.html') {
            return false;
        }
        return true;
    }
}
