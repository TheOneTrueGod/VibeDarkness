<?php

namespace App\Http\Handlers\Battle;

use App\AccountService;
use App\BattleStorage;
use App\LobbyManager;
use App\PlayerAccount;
use InvalidArgumentException;
use RuntimeException;

/**
 * POST /api/lobbies/{id}/games/{gameId}/orders/admin-command
 *
 * Host-only: record one ACCEPTED admin command (join a character, summon, take over, heal, kill, ...).
 *
 * Same architecture as {@see AppendReactionClaimHandler}: the command is a finalized order row in
 * `pending_orders.jsonl` at the plane's `atTick`, carried by the ordinary `orders/merge-applied` into
 * `applied_orders.jsonl`, so refresh, late joiners, Lobby Archive replays and "Replay from start" rebuild it from the
 * same stream as every other order. Row body (must match `buildAdminCommandOrder` in
 * `game/admin/adminCommandTypes.ts`):
 *   { unitId: 'admin:<commandId>', abilityId: 'admin_command', targets: [], endTurn: false,
 *     adminCommand: { commandId, issuerPlayerId, command } }
 * with `playerId = issuerPlayerId` and `idHash = sha1('admin_command|' . commandId)`.
 *
 * Checks: route is the active game; host and issuer are in the lobby; `hostPlayerId` is the lobby host; the issuer's
 * ACCOUNT ROLE is admin; commandId matches the id pattern; `command.kind` is a string. The unit-owner check is skipped
 * (the row's unitId is synthetic) but the tick window of any order still applies. A repeat for a known commandId
 * returns `alreadyRecorded: true` with the ORIGINAL atTick.
 *
 * Body: { hostPlayerId, issuerPlayerId, commandId, atTick, command }.
 * Reply: { success, idHash, atTick, alreadyRecorded?, rejectedReason? }.
 */
class AppendAdminCommandHandler
{
    private const COMMAND_ID_PATTERN = '/^[A-Za-z0-9_-]{1,80}$/';

    public static function handle(LobbyManager $manager, AccountService $accountService, array $matches): array
    {
        $lobbyId = $matches[1];
        $gameId = $matches[2];
        $data = \getJsonBody();

        $hostPlayerId = isset($data['hostPlayerId']) ? (string) $data['hostPlayerId'] : '';
        $issuerPlayerId = isset($data['issuerPlayerId']) ? (string) $data['issuerPlayerId'] : '';
        $commandId = isset($data['commandId']) ? (string) $data['commandId'] : '';
        $atTick = $data['atTick'] ?? null;
        $command = $data['command'] ?? null;

        if ($hostPlayerId === '' || $issuerPlayerId === '' || $commandId === '' || !is_numeric($atTick) || !is_array($command)) {
            http_response_code(400);
            return ['success' => false, 'idHash' => null, 'atTick' => null, 'error' => 'hostPlayerId, issuerPlayerId, commandId, atTick and command are required'];
        }
        if (!$manager->isPlayerInLobby($lobbyId, $hostPlayerId) || !$manager->isPlayerInLobby($lobbyId, $issuerPlayerId)) {
            http_response_code(403);
            return ['success' => false, 'idHash' => null, 'atTick' => null, 'error' => 'Player not in lobby'];
        }
        $lobby = $manager->getLobby($lobbyId);
        if ($lobby === null) {
            http_response_code(404);
            return ['success' => false, 'idHash' => null, 'atTick' => null, 'error' => 'Lobby not found'];
        }
        if (!$manager->isBattleRouteForActiveGame($lobbyId, $gameId)) {
            http_response_code(403);
            return ['success' => false, 'idHash' => null, 'atTick' => null, 'error' => 'Lobby game id does not match route'];
        }
        if ($lobby->getHostId() !== $hostPlayerId) {
            http_response_code(403);
            return ['success' => false, 'idHash' => null, 'atTick' => null, 'error' => 'Only the host can record an admin command'];
        }

        $issuerAccount = ctype_digit($issuerPlayerId) ? $accountService->getAccountById((int) $issuerPlayerId) : null;
        $issuerIsAdmin = $issuerAccount !== null && $issuerAccount->getRole() === PlayerAccount::ROLE_ADMIN;

        try {
            $storage = new BattleStorage();
            $result = self::record($storage, $lobbyId, $gameId, $issuerPlayerId, $issuerIsAdmin, $commandId, (int) $atTick, $command);
        } catch (InvalidArgumentException $e) {
            http_response_code(400);
            return ['success' => false, 'idHash' => null, 'atTick' => null, 'error' => $e->getMessage()];
        } catch (RuntimeException $e) {
            http_response_code(500);
            return ['success' => false, 'idHash' => null, 'atTick' => null, 'error' => $e->getMessage()];
        }

        return $result;
    }

    /**
     * Storage-level record (also what the PHP test drives, without HTTP).
     *
     * @param array<string,mixed> $command
     * @return array{success:bool,idHash:?string,atTick:?int,alreadyRecorded?:bool,rejectedReason?:string,pendingLineId?:?string}
     */
    public static function record(
        BattleStorage $storage,
        string $lobbyId,
        string $gameId,
        string $issuerPlayerId,
        bool $issuerIsAdmin,
        string $commandId,
        int $atTick,
        array $command,
    ): array {
        if (!$issuerIsAdmin) {
            return ['success' => false, 'idHash' => null, 'atTick' => null, 'rejectedReason' => 'not_admin'];
        }
        if (preg_match(self::COMMAND_ID_PATTERN, $commandId) !== 1) {
            return ['success' => false, 'idHash' => null, 'atTick' => null, 'rejectedReason' => 'bad_command_id'];
        }
        if (!isset($command['kind']) || !is_string($command['kind']) || $command['kind'] === '') {
            return ['success' => false, 'idHash' => null, 'atTick' => null, 'rejectedReason' => 'bad_command'];
        }

        $idHash = BattleStorage::adminCommandIdHash($commandId);
        $existing = $storage->findOrderRowByIdHash($lobbyId, $gameId, $idHash);
        if ($existing !== null) {
            return ['success' => true, 'idHash' => $idHash, 'atTick' => $existing['atTick'], 'alreadyRecorded' => true];
        }

        $order = [
            'unitId' => 'admin:' . $commandId,
            'abilityId' => 'admin_command',
            'targets' => [],
            'endTurn' => false,
            'adminCommand' => [
                'commandId' => $commandId,
                'issuerPlayerId' => $issuerPlayerId,
                'command' => $command,
            ],
        ];
        $result = AppendOrderAccept::tryAppend($storage, $lobbyId, $gameId, $issuerPlayerId, [
            'atTick' => $atTick,
            'order' => $order,
            'idHash' => $idHash,
            'finalized' => true,
        ], true);
        if ($result['rejectedReason'] !== null) {
            return ['success' => false, 'idHash' => $idHash, 'atTick' => null, 'rejectedReason' => $result['rejectedReason']];
        }

        return ['success' => true, 'idHash' => $idHash, 'atTick' => $atTick, 'pendingLineId' => $result['pendingLineId']];
    }
}
