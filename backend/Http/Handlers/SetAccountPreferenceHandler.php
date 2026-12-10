<?php

namespace App\Http\Handlers;

use App\AccountPreferences;
use App\AccountService;
use App\LobbyManager;
use App\SessionHelper;

/**
 * POST /api/account/preferences { key, value }
 *
 * The signed-in player sets one of their own preferences. Only keys and values AccountPreferences
 * allows are accepted. Returns the updated account.
 */
class SetAccountPreferenceHandler
{
    public static function handle(LobbyManager $manager, AccountService $accountService, array $matches): array
    {
        $accountId = SessionHelper::getAccountId();
        if ($accountId === null || $accountId < 1) {
            http_response_code(401);
            return ['success' => false, 'error' => 'Not logged in'];
        }

        $body = json_decode((string) file_get_contents('php://input'), true);
        if (!is_array($body)) {
            http_response_code(400);
            return ['success' => false, 'error' => 'Invalid JSON'];
        }

        $key = trim((string) ($body['key'] ?? ''));
        $value = $body['value'] ?? null;
        if (!AccountPreferences::isValid($key, $value)) {
            http_response_code(400);
            return ['success' => false, 'error' => 'Unknown preference or value'];
        }

        $accountService->setPreferenceOnAccount($accountId, $key, $value);
        $account = $accountService->getAccountById($accountId);

        return [
            'success' => true,
            'user' => $account?->toArray(),
        ];
    }
}
