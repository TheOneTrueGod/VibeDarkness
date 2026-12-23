<?php

namespace App\Http\Handlers\Admin;

use App\AccountService;
use App\BattleStorage;
use App\LobbyManager;
use App\PlayerAccount;
use App\SessionHelper;

/**
 * POST /api/admin/lobbies/cleanup  { olderThanDays: int }
 *
 * Admin-only: permanently delete the on-disk archive of every lobby created more than `olderThanDays` ago.
 * Lobbies that are still being played are kept, whatever their age.
 */
class CleanUpAdminLobbiesHandler
{
    private const MIN_AGE_DAYS = 1;
    private const SECONDS_PER_DAY = 86400;

    public static function handle(LobbyManager $manager, AccountService $accountService, array $matches): array
    {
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
        if ($adminAccount->getRole() !== PlayerAccount::ROLE_ADMIN) {
            http_response_code(403);
            return ['success' => false, 'error' => 'Admins only'];
        }

        $olderThanDays = \getJsonBody()['olderThanDays'] ?? null;
        if (!is_int($olderThanDays) || $olderThanDays < self::MIN_AGE_DAYS) {
            http_response_code(400);
            return ['success' => false, 'error' => 'olderThanDays must be a whole number of at least ' . self::MIN_AGE_DAYS];
        }

        $activeLobbyIds = array_column($manager->getActiveLobbies(), 'lobby_id');
        $result = self::cleanUp(
            dirname(__DIR__, 4) . '/storage',
            time() - $olderThanDays * self::SECONDS_PER_DAY,
            $activeLobbyIds,
        );
        return ['success' => true] + $result;
    }

    /**
     * Delete lobbies created before `$createdBefore`. Folders without a readable creation time are left alone.
     *
     * @param list<string> $activeLobbyIds never deleted
     * @return array{deletedIds: list<string>, failedIds: list<string>}
     */
    public static function cleanUp(string $storageRoot, int $createdBefore, array $activeLobbyIds): array
    {
        $deletedIds = [];
        $failedIds = [];
        $storage = new BattleStorage($storageRoot);
        $lobbiesRoot = $storageRoot . '/lobbies';

        foreach (is_dir($lobbiesRoot) ? scandir($lobbiesRoot) : [] as $lobbyId) {
            if (preg_match('/^[A-Z0-9]+$/', $lobbyId) !== 1 || in_array($lobbyId, $activeLobbyIds, true)) {
                continue;
            }
            $stateFile = $lobbiesRoot . '/' . $lobbyId . '/lobby_state.json';
            $data = is_file($stateFile) ? json_decode((string) file_get_contents($stateFile), true) : null;
            $createdAt = is_array($data) ? ($data['createdAt'] ?? null) : null;
            if (!is_numeric($createdAt) || $createdAt >= $createdBefore) {
                continue;
            }
            if ($storage->deleteLobbyStorage($lobbyId)) {
                $deletedIds[] = $lobbyId;
            } else {
                $failedIds[] = $lobbyId;
            }
        }

        return ['deletedIds' => $deletedIds, 'failedIds' => $failedIds];
    }
}
