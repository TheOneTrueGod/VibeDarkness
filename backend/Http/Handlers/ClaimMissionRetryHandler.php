<?php

namespace App\Http\Handlers;

use App\LobbyManager;
use App\AccountService;
use App\SessionHelper;

/**
 * POST /api/lobbies/{id}/retry-mission
 *
 * Race-safe claim/create of the retry lobby after a defeat. Every party member calls this with the
 * lost lobby's id; the first creates the retry lobby, later callers join the same one.
 */
class ClaimMissionRetryHandler
{
    public static function handle(LobbyManager $manager, AccountService $accountService, array $matches): array
    {
        $sourceLobbyId = $matches[1];
        $accountId = SessionHelper::getAccountId();

        if ($accountId === null || $accountId < 1) {
            http_response_code(401);
            return ['success' => false, 'error' => 'Not logged in'];
        }

        $account = $accountService->getAccountById($accountId);
        if ($account === null) {
            http_response_code(404);
            return ['success' => false, 'error' => 'Account not found'];
        }

        $result = $manager->claimMissionRetryLobby(
            $sourceLobbyId,
            (string) $account->getId(),
            $account->getName()
        );

        if (isset($result['error'])) {
            http_response_code(400);
            return ['success' => false, 'error' => $result['error']];
        }

        $lobbyId = (string) ($result['lobby']['id'] ?? '');
        if ($lobbyId !== '') {
            $accountService->recordRecentLobby($accountId, $lobbyId);
        }

        return [
            'success' => true,
            'lobby' => $result['lobby'],
            'player' => $result['player'],
            'account' => $account->toArray(),
            'created' => (bool) ($result['created'] ?? false),
        ];
    }
}
