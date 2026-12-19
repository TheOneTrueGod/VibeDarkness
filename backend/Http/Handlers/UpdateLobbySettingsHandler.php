<?php

namespace App\Http\Handlers;

use App\LobbyManager;
use App\AccountService;
use App\SessionHelper;

/**
 * POST /api/lobbies/{id}/settings   body: { settings: { <key>: <value>, ... } }
 *
 * Host only. The player is the session account, never a body field.
 * Returns { success, lobbySettings: { lobbyId, revision, values } }.
 */
class UpdateLobbySettingsHandler
{
    public static function handle(LobbyManager $manager, AccountService $accountService, array $matches): array
    {
        $lobbyId = $matches[1];
        $accountId = SessionHelper::getAccountId();

        if ($accountId === null || $accountId < 1) {
            http_response_code(401);
            return ['success' => false, 'error' => 'Not logged in'];
        }

        $data = \getJsonBody();
        $patch = $data['settings'] ?? null;
        if (!is_array($patch)) {
            http_response_code(400);
            return ['success' => false, 'error' => 'settings required'];
        }

        $result = $manager->updateLobbySettings($lobbyId, (string) $accountId, $patch);
        if (isset($result['error'])) {
            http_response_code((int) ($result['status'] ?? 400));
            return ['success' => false, 'error' => $result['error']];
        }

        return ['success' => true, 'lobbySettings' => $result];
    }
}
