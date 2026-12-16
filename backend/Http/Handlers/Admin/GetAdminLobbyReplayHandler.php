<?php

namespace App\Http\Handlers\Admin;

use App\AccountService;
use App\BattleStorage;
use App\LobbyManager;
use App\SessionHelper;

/**
 * GET /api/admin/lobbies/{lobbyId}/replay
 * Everything a manager's client needs to rebuild and replay a lobby's battle without joining it.
 */
class GetAdminLobbyReplayHandler
{
    public static function handle(LobbyManager $manager, AccountService $accountService, array $matches): array
    {
        header('Cache-Control: no-store, no-cache, must-revalidate');

        $adminAccountId = SessionHelper::getAccountId();
        if ($adminAccountId === null || $adminAccountId < 1) {
            http_response_code(401);
            return ['success' => false, 'error' => 'Not logged in'];
        }

        $adminAccount = $accountService->getAccountById($adminAccountId);
        if ($adminAccount === null) {
            http_response_code(404);
            return ['success' => false, 'error' => 'Account not found'];
        }
        if (!$adminAccount->canViewManagerScreens()) {
            http_response_code(403);
            return ['success' => false, 'error' => 'Managers only'];
        }

        $lobbyId = $matches[1];
        if (!preg_match('#^[A-Z0-9]+$#', $lobbyId)) {
            http_response_code(400);
            return ['success' => false, 'error' => 'Invalid lobby id'];
        }

        $result = self::buildReplay(dirname(__DIR__, 4) . '/storage', $lobbyId);
        if ($result === null) {
            http_response_code(404);
            return ['success' => false, 'error' => 'Lobby not found'];
        }

        return ['success' => true] + $result;
    }

    /**
     * @param string $storageRoot The `storage` dir (not `storage/lobbies`).
     * @return array<string,mixed>|null null when the lobby does not exist; otherwise
     *   `['replay' => array]` or `['replay' => null, 'reason' => 'no_battle']`. Never creates directories.
     */
    public static function buildReplay(string $storageRoot, string $lobbyId): ?array
    {
        $lobbyDir = $storageRoot . '/lobbies/' . $lobbyId;
        $lobbyState = self::readJson($lobbyDir . '/lobby_state.json');
        if ($lobbyState === null) {
            return null;
        }

        $gameId = self::resolveGameId($lobbyDir, $lobbyState);
        $gameData = $gameId !== null ? self::readJson($lobbyDir . '/game_' . $gameId . '.json') : null;
        $missionId = $gameData['selectedMissionId'] ?? null;

        $noBattle = ['replay' => null, 'reason' => 'no_battle'];
        if ($gameId === null || !is_string($missionId) || $missionId === '' || !preg_match('#^[A-Za-z0-9_\-]+$#', $gameId)) {
            return $noBattle;
        }

        $storage = new BattleStorage($storageRoot);
        $initial = $storage->getInitialState($lobbyId, $gameId);
        if ($initial === null) {
            return $noBattle;
        }

        $orders = $storage->getOrdersRange($lobbyId, $gameId, null, null);

        $endTick = null;
        $consider = static function ($tick) use (&$endTick): void {
            if (is_int($tick) || (is_string($tick) && ctype_digit($tick))) {
                $t = (int) $tick;
                if ($endTick === null || $t > $endTick) {
                    $endTick = $t;
                }
            }
        };
        $fp = $storage->getLatestFingerprint($lobbyId, $gameId);
        if ($fp !== null) {
            $consider($fp['tick']);
        }
        // Host snapshots (the newest 20 survive pruning) let the client bridge holes in the order log.
        $checkpoints = [];
        $snapshots = glob($lobbyDir . '/snapshots/*.json');
        foreach ($snapshots !== false ? $snapshots : [] as $file) {
            $name = basename($file, '.json');
            $consider($name);
            if (!ctype_digit($name)) {
                continue;
            }
            $envelope = self::readJson($file);
            $state = $envelope['state'] ?? null;
            if (is_array($state)) {
                $checkpoints[] = ['tick' => (int) $name, 'state' => $state];
            }
        }
        usort($checkpoints, static fn(array $a, array $b): int => $a['tick'] <=> $b['tick']);
        foreach ($orders as $rec) {
            if (is_array($rec)) {
                $consider($rec['atTick'] ?? null);
            }
        }

        $players = [];
        $rawPlayers = $lobbyState['players'] ?? [];
        foreach (is_array($rawPlayers) ? $rawPlayers : [] as $id => $p) {
            if (!is_array($p)) {
                continue;
            }
            $players[] = [
                'id' => (string) $id,
                'name' => $p['name'] ?? '',
                'color' => $p['color'] ?? null,
                'isHost' => (bool) ($p['isHost'] ?? false),
            ];
        }

        return ['replay' => [
            'lobbyId' => $lobbyId,
            'gameId' => $gameId,
            'missionId' => $missionId,
            'initialState' => $initial['state'],
            'orders' => array_values($orders),
            'players' => $players,
            'endTick' => $endTick,
            'checkpoints' => $checkpoints,
        ]];
    }

    private static function resolveGameId(string $lobbyDir, array $lobbyState): ?string
    {
        $fromLobby = $lobbyState['gameId'] ?? null;
        if (is_string($fromLobby) && $fromLobby !== '') {
            return $fromLobby;
        }
        $files = glob($lobbyDir . '/game_*.json');
        if ($files === false || count($files) !== 1) {
            return null;
        }
        $data = self::readJson($files[0]);
        $id = $data['gameId'] ?? null;
        return is_string($id) && $id !== '' ? $id : null;
    }

    private static function readJson(string $path): ?array
    {
        if (!is_file($path)) {
            return null;
        }
        $raw = @file_get_contents($path);
        if ($raw === false || $raw === '') {
            return null;
        }
        $decoded = json_decode($raw, true);
        return is_array($decoded) ? $decoded : null;
    }
}
