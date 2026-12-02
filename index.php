<?php

/**
 * HTTP API Entry Point
 *
 * Sets CORS, handles OPTIONS, serves static files from dist/, then delegates to Router.
 * Run with: php -S localhost:8000 index.php
 *
 * In development, use `npm run dev` (Vite dev server) which proxies /api to this server.
 * In production, run `npm run build` first, then use this server to serve both
 * the built frontend (dist/) and the API.
 */

$scriptStart = microtime(true);

require __DIR__ . '/vendor/autoload.php';
require __DIR__ . '/backend/Http/helpers.php';

use App\AccountService;
use App\Http\AppPageRoute;
use App\Http\StaticAssetResponder;
use App\RequestTimingLog;
use App\SessionHelper;
use App\LobbyManager;
use App\Router;
use App\Storage\FlatFilePlayerAccountStorage;

$path = parse_url($_SERVER['REQUEST_URI'], PHP_URL_PATH);
$method = $_SERVER['REQUEST_METHOD'];

// Static: serve built frontend assets from dist/. This runs before the session starts: a session
// holds its file lock for the whole response, which would queue every other request from the same
// browser (API polls included) behind a multi-megabyte music download.
if (preg_match('/^\/assets\//', $path)) {
    // parse_url() leaves the path percent-encoded; decode it so names with spaces
    // (e.g. "The Britons-<hash>.mp3" requested as "The%20Britons-...") resolve.
    $assetsRoot = realpath(__DIR__ . '/dist/assets');
    $filePath = realpath(__DIR__ . '/dist' . rawurldecode($path));
    // realpath() also collapses "..", so this rejects traversal outside dist/assets.
    if (
        $assetsRoot !== false
        && $filePath !== false
        && strpos($filePath, $assetsRoot . DIRECTORY_SEPARATOR) === 0
        && is_file($filePath)
    ) {
        StaticAssetResponder::send($filePath);
        exit;
    }
}

// Static: Vite public/ files (favicon etc.), copied to the dist/ root and requested from the site root.
// Production Apache serves these itself (deploy/apache.htaccess); this covers `php -S`.
if (preg_match('#^/([^/]+\.(ico|png|svg|txt|webmanifest))$#', $path, $publicMatch)) {
    $publicFile = __DIR__ . '/dist/' . $publicMatch[1];
    if (is_file($publicFile)) {
        StaticAssetResponder::send($publicFile, false);
        exit;
    }
}

// App page: every GET for a page path (not /api, /lobby_debug, /assets or a file name) gets
// dist/index.html, so deep links to any client route load the app. See AppPageRoute.
// "no-cache" makes browsers revalidate the page on every visit: it names the hashed asset files,
// so after a deploy it must point at the new ones (which are themselves cached for a year).
if (AppPageRoute::matches($method, $path)) {
    $pageFile = __DIR__ . '/dist/index.html';
    if (!file_exists($pageFile)) {
        // Fallback: old app/index.html if dist is not built.
        $pageFile = __DIR__ . '/app/index.html';
    }
    if (file_exists($pageFile)) {
        header('Content-Type: text/html; charset=utf-8');
        header('Cache-Control: no-cache');
        if ($method !== 'HEAD') {
            readfile($pageFile);
        }
        exit;
    }
}

SessionHelper::start();

// CORS
header('Access-Control-Allow-Origin: *');
header('Access-Control-Allow-Methods: GET, POST, PATCH, OPTIONS');
header('Access-Control-Allow-Headers: Content-Type, X-Lobby-Debug-Token, X-Client-Sent-At');
header('Content-Type: application/json');

if ($_SERVER['REQUEST_METHOD'] === 'OPTIONS') {
    http_response_code(200);
    exit;
}

// Legacy static: app, css, js assets (for old builds or dev fallback)
if (preg_match('/^\/(app|css|js)\//', $path)) {
    $filePath = __DIR__ . $path;
    if (file_exists($filePath)) {
        $mimeTypes = [
            'html' => 'text/html',
            'css' => 'text/css',
            'js' => 'application/javascript',
            'json' => 'application/json',
            'png' => 'image/png',
            'jpg' => 'image/jpeg',
            'gif' => 'image/gif',
            'svg' => 'image/svg+xml',
        ];
        $ext = pathinfo($filePath, PATHINFO_EXTENSION);
        $mime = $mimeTypes[$ext] ?? 'text/plain';
        header("Content-Type: {$mime}");
        readfile($filePath);
        exit;
    }
}

// API: route via Router
$lobbyManager = LobbyManager::getInstance();
$accountStorage = new FlatFilePlayerAccountStorage();
$accountService = new AccountService($accountStorage);
$router = new Router();

// Development only (APP_ENV=development): one timing line per API request, hourly log files.
RequestTimingLog::begin($scriptStart, $method, $path);

try {
    $response = $router->dispatch($method, $path, $lobbyManager, $accountService);
    echo json_encode($response);
} catch (\Throwable $e) {
    http_response_code(500);
    echo json_encode([
        'success' => false,
        'error' => $e->getMessage(),
    ]);
}
