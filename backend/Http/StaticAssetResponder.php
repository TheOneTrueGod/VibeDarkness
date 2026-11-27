<?php

namespace App\Http;

/**
 * Serves one built frontend file from dist/ with the headers browsers need to cache and
 * stream it: Content-Length, long-lived Cache-Control (Vite puts a content hash in every name),
 * ETag / Last-Modified revalidation, and byte-range (206) responses so <audio> can stream and seek.
 *
 * index.php calls this before the PHP session starts. A session would hold the session-file lock
 * for the whole transfer, so every other request from that browser would wait behind the download.
 */
final class StaticAssetResponder
{
    private const CHUNK_BYTES = 65536;

    /** dist/assets: one year, safe because a file's name changes whenever its contents do. */
    private const CACHE_CONTROL_HASHED = 'public, max-age=31536000, immutable';

    /** dist/ root files (Vite public/, e.g. favicon.ico) keep their name, so cache briefly and revalidate. */
    private const CACHE_CONTROL_UNHASHED = 'public, max-age=86400';

    private const MIME_TYPES = [
        'html' => 'text/html',
        'css' => 'text/css',
        'js' => 'application/javascript',
        'map' => 'application/json',
        'json' => 'application/json',
        'png' => 'image/png',
        'jpg' => 'image/jpeg',
        'jpeg' => 'image/jpeg',
        'gif' => 'image/gif',
        'webp' => 'image/webp',
        'svg' => 'image/svg+xml',
        'ico' => 'image/x-icon',
        'woff' => 'font/woff',
        'woff2' => 'font/woff2',
        'ttf' => 'font/ttf',
        'mp3' => 'audio/mpeg',
        'ogg' => 'audio/ogg',
        'wav' => 'audio/wav',
        'md' => 'text/markdown',
    ];

    public static function mimeType(string $filePath): string
    {
        $ext = strtolower(pathinfo($filePath, PATHINFO_EXTENSION));
        return self::MIME_TYPES[$ext] ?? 'application/octet-stream';
    }

    /**
     * Parse a single "bytes=" Range header against a file of $size bytes.
     *
     * @return array{0:int,1:int}|null|false [start, end] inclusive; null when there is no usable
     *         range (serve the whole file); false when the range cannot be satisfied (416).
     */
    public static function parseRange(?string $header, int $size): array|null|false
    {
        if ($header === null || $header === '') {
            return null;
        }
        // Multi-range requests are rare; answering with the whole file is allowed.
        if (!preg_match('/^bytes=(\d*)-(\d*)$/', trim($header), $m)) {
            return null;
        }
        [, $first, $last] = $m;
        if ($first === '' && $last === '') {
            return null;
        }
        if ($size === 0) {
            return false;
        }
        if ($first === '') {
            // Suffix range: the last N bytes.
            $suffix = (int) $last;
            if ($suffix === 0) {
                return false;
            }
            return [max(0, $size - $suffix), $size - 1];
        }
        $start = (int) $first;
        $end = $last === '' ? $size - 1 : min((int) $last, $size - 1);
        if ($start >= $size || $end < $start) {
            return false;
        }
        return [$start, $end];
    }

    /** Whether the request's validators match, so a 304 can be sent instead of the body. */
    public static function isNotModified(?string $ifNoneMatch, ?string $ifModifiedSince, string $etag, int $mtime): bool
    {
        if ($ifNoneMatch !== null && $ifNoneMatch !== '') {
            foreach (explode(',', $ifNoneMatch) as $candidate) {
                $candidate = trim($candidate);
                if ($candidate === '*' || $candidate === $etag || $candidate === 'W/' . $etag) {
                    return true;
                }
            }
            return false;
        }
        if ($ifModifiedSince !== null && $ifModifiedSince !== '') {
            $since = strtotime($ifModifiedSince);
            return $since !== false && $mtime <= $since;
        }
        return false;
    }

    /**
     * Send $filePath (already validated to be inside dist/) and end the response.
     * $hashedName: true for dist/assets files, whose names change with their contents.
     */
    public static function send(string $filePath, bool $hashedName = true): void
    {
        $size = (int) filesize($filePath);
        $mtime = (int) filemtime($filePath);
        $etag = sprintf('"%x-%x"', $mtime, $size);
        $headOnly = ($_SERVER['REQUEST_METHOD'] ?? 'GET') === 'HEAD';

        // Binary bodies must go out byte-for-byte, matching Content-Length.
        @ini_set('zlib.output_compression', 'Off');
        while (ob_get_level() > 0) {
            ob_end_clean();
        }

        header('Content-Type: ' . self::mimeType($filePath));
        header('Cache-Control: ' . ($hashedName ? self::CACHE_CONTROL_HASHED : self::CACHE_CONTROL_UNHASHED));
        header('ETag: ' . $etag);
        header('Last-Modified: ' . gmdate('D, d M Y H:i:s', $mtime) . ' GMT');
        header('Accept-Ranges: bytes');

        if (self::isNotModified(
            $_SERVER['HTTP_IF_NONE_MATCH'] ?? null,
            $_SERVER['HTTP_IF_MODIFIED_SINCE'] ?? null,
            $etag,
            $mtime,
        )) {
            http_response_code(304);
            return;
        }

        $range = self::parseRange($_SERVER['HTTP_RANGE'] ?? null, $size);
        if ($range === false) {
            http_response_code(416);
            header("Content-Range: bytes */{$size}");
            return;
        }
        [$start, $end] = $range ?? [0, $size - 1];
        $length = $size === 0 ? 0 : $end - $start + 1;
        if ($range !== null) {
            http_response_code(206);
            header("Content-Range: bytes {$start}-{$end}/{$size}");
        }
        header('Content-Length: ' . $length);
        if ($headOnly || $length === 0) {
            return;
        }

        @set_time_limit(0);
        $handle = fopen($filePath, 'rb');
        if ($handle === false) {
            return;
        }
        fseek($handle, $start);
        $remaining = $length;
        while ($remaining > 0 && !feof($handle) && !connection_aborted()) {
            $chunk = fread($handle, min(self::CHUNK_BYTES, $remaining));
            if ($chunk === false || $chunk === '') {
                break;
            }
            echo $chunk;
            flush();
            $remaining -= strlen($chunk);
        }
        fclose($handle);
    }
}
