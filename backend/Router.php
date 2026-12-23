<?php

namespace App;

use App\Http\Handlers\CreateAccountHandler;
use App\Http\Handlers\SetAccountPreferenceHandler;
use App\Http\Handlers\CreateLobbyHandler;
use App\Http\Handlers\GetCurrentUserHandler;
use App\Http\Handlers\GetLobbyHandler;
use App\Http\Handlers\GetActiveLobbiesHandler;
use App\Http\Handlers\GetLobbyStateHandler;
use App\Http\Handlers\GetMessagesHandler;
use App\Http\Handlers\ClaimQuestContinuationHandler;
use App\Http\Handlers\ClaimMissionRetryHandler;
use App\Http\Handlers\UpdateLobbySettingsHandler;
use App\Http\Handlers\JoinLobbyHandler;
use App\Http\Handlers\LeaveLobbyHandler;
use App\Http\Handlers\ListLobbiesHandler;
use App\Http\Handlers\LoginHandler;
use App\Http\Handlers\LogoutHandler;
use App\Http\Handlers\SetLobbyStateHandler;
use App\Http\Handlers\UpdateGameStateHandler;
use App\Http\Handlers\AppendLobbyLogBatchHandler;
use App\Http\Handlers\AppendLobbyLogHandler;
use App\Http\Handlers\Battle\AppendFingerprintsHandler;
use App\Http\Handlers\Battle\AppendOrderHandler;
use App\Http\Handlers\Battle\GetFingerprintsRangeHandler;
use App\Http\Handlers\Battle\GetHeartbeatHandler;
use App\Http\Handlers\Battle\GetInitialStateHandler;
use App\Http\Handlers\Battle\AppendAdminCommandHandler;
use App\Http\Handlers\Battle\AppendReactionClaimHandler;
use App\Http\Handlers\Battle\MergeAppliedOrdersHandler;
use App\Http\Handlers\Battle\PersistHostCyclesHandler;
use App\Http\Handlers\Battle\GetOrdersRangeHandler;
use App\Http\Handlers\Battle\GetSnapshotHandler;
use App\Http\Handlers\Battle\SaveInitialStateHandler;
use App\Http\Handlers\Battle\SaveSnapshotHandler;
use App\Http\Handlers\ResetGameToInitialSnapshotHandler;
use App\Http\Handlers\NotFoundHandler;
use App\Http\Handlers\PostMessageHandler;
use App\Http\Handlers\StatsHandler;
use App\Http\Handlers\CreateCampaignHandler;
use App\Http\Handlers\GetCampaignHandler;
use App\Http\Handlers\UpdateCampaignHandler;
use App\Http\Handlers\ListCharactersHandler;
use App\Http\Handlers\CreateCharacterHandler;
use App\Http\Handlers\GetCharacterHandler;
use App\Http\Handlers\DeleteCharacterHandler;
use App\Http\Handlers\UpdateCharacterHandler;
use App\Http\Handlers\ResearchCharacterNodeHandler;
use App\Http\Handlers\GetAdminAccountDetailsHandler;
use App\Http\Handlers\GrantAccountItemHandler;
use App\Http\Handlers\GrantAccountKnowledgeHandler;
use App\Http\Handlers\RecordTutorialProgressHandler;
use App\Http\Handlers\GrantBattleStartKnowledgeHandler;
use App\Http\Handlers\GrantAccountResourceHandler;
use App\Http\Handlers\GrantCampaignResourceHandler;
use App\Http\Handlers\ResetCampaignResourcesHandler;
use App\Http\Handlers\RemoveAccountItemHandler;
use App\Http\Handlers\ListAdminAccountsHandler;
use App\Http\Handlers\SetEmergencyRecoveryHandler;
use App\Http\Handlers\SetAdminFavoriteHandler;
use App\Http\Handlers\Admin\ListAdminLobbiesHandler;
use App\Http\Handlers\Admin\GetAdminLobbyLogHandler;
use App\Http\Handlers\Admin\GetAdminLobbyReplayHandler;
use App\Http\Handlers\Admin\CleanUpAdminLobbiesHandler;
use App\Http\Handlers\Admin\DeleteAdminLobbyHandler;
use App\Http\Handlers\Admin\DeleteAdminLobbyLogHandler;
use App\Http\Handlers\Admin\GetAdminLobbyUserStateIndexHandler;
use App\Http\Handlers\Admin\GetCiStatusHandler;
use App\Http\Handlers\Terrain\ListTerrainSegmentsHandler;
use App\Http\Handlers\Terrain\GetTerrainSegmentHandler;
use App\Http\Handlers\Terrain\SaveTerrainSegmentHandler;
use App\Http\Handlers\Terrain\ListWorldMapTilesHandler;
use App\Http\Handlers\Terrain\SaveWorldMapTileSvgHandler;
use App\Http\Handlers\Battle\PostUserStateHandler;
use App\Http\Handlers\Battle\GetUserStateHandler;
use App\Http\Handlers\LobbyDebug\LobbyDebugHandler;

/**
 * Matches request method and path to handler functions.
 * Routes are checked in order; first match wins. More specific paths must come first.
 */
class Router
{
    /** @var array<int, array{0: string, 1: string, 2: class-string}> method, path regex, handler class */
    private array $routes;

    public function __construct()
    {
        $this->routes = [
            ['GET',  '#^/lobby_debug(?:/([a-z_]+))?$#', LobbyDebugHandler::class],
            ['POST', '#^/lobby_debug(?:/([a-z_]+))?$#', LobbyDebugHandler::class],
            ['POST', '#^/api/account/login$#', LoginHandler::class],
            ['POST', '#^/api/account/create$#', CreateAccountHandler::class],
            ['GET', '#^/api/account/me$#', GetCurrentUserHandler::class],
            ['POST', '#^/api/account/logout$#', LogoutHandler::class],
            ['GET', '#^/api/account/characters$#', ListCharactersHandler::class],
            ['POST', '#^/api/account/characters$#', CreateCharacterHandler::class],
            ['POST', '#^/api/account/tutorial-progress$#', RecordTutorialProgressHandler::class],
            ['POST', '#^/api/account/preferences$#', SetAccountPreferenceHandler::class],
            ['POST', '#^/api/account/battle-start-knowledge$#', GrantBattleStartKnowledgeHandler::class],
            ['GET', '#^/api/admin/ci-status$#', GetCiStatusHandler::class],
            ['GET',    '#^/api/admin/lobbies$#',                                      ListAdminLobbiesHandler::class],
            ['POST',   '#^/api/admin/lobbies/cleanup$#',                              CleanUpAdminLobbiesHandler::class],
            ['DELETE', '#^/api/admin/lobbies/([A-Z0-9]+)$#',                          DeleteAdminLobbyHandler::class],
            ['GET',    '#^/api/admin/lobbies/([A-Z0-9]+)/log$#',                      GetAdminLobbyLogHandler::class],
            ['GET',    '#^/api/admin/lobbies/([A-Z0-9]+)/replay$#',                   GetAdminLobbyReplayHandler::class],
            ['DELETE', '#^/api/admin/lobbies/([A-Z0-9]+)/log$#',                      DeleteAdminLobbyLogHandler::class],
            ['GET',    '#^/api/admin/lobbies/([A-Z0-9]+)/user-state-index$#',         GetAdminLobbyUserStateIndexHandler::class],
            ['GET', '#^/api/admin/accounts$#', ListAdminAccountsHandler::class],
            ['GET', '#^/api/admin/accounts/(\d+)$#', GetAdminAccountDetailsHandler::class],
            ['POST', '#^/api/admin/accounts/(\d+)/items$#', GrantAccountItemHandler::class],
            ['POST', '#^/api/admin/accounts/(\d+)/items/remove$#', RemoveAccountItemHandler::class],
            ['POST', '#^/api/admin/accounts/(\d+)/knowledge$#', GrantAccountKnowledgeHandler::class],
            ['POST', '#^/api/admin/accounts/(\d+)/resources$#', GrantAccountResourceHandler::class],
            ['POST', '#^/api/admin/accounts/(\d+)/emergency-recovery$#', SetEmergencyRecoveryHandler::class],
            ['POST', '#^/api/admin/accounts/(\d+)/favorite$#', SetAdminFavoriteHandler::class],
            ['POST', '#^/api/admin/campaigns/([a-z0-9]+|[a-f0-9]{16})/resources/reset$#', ResetCampaignResourcesHandler::class],
            ['POST', '#^/api/admin/campaigns/([a-z0-9]+|[a-f0-9]{16})/resources$#', GrantCampaignResourceHandler::class],
            ['GET', '#^/api/characters/([a-zA-Z0-9_]+)$#', GetCharacterHandler::class],
            ['PATCH', '#^/api/characters/([a-zA-Z0-9_]+)$#', UpdateCharacterHandler::class],
            ['POST', '#^/api/characters/([a-zA-Z0-9_]+)/research$#', ResearchCharacterNodeHandler::class],
            ['DELETE', '#^/api/characters/([a-zA-Z0-9_]+)$#', DeleteCharacterHandler::class],
            ['POST', '#^/api/campaigns$#', CreateCampaignHandler::class],
            ['GET', '#^/api/campaigns/([a-z0-9]+)$#', GetCampaignHandler::class],
            ['PATCH', '#^/api/campaigns/([a-z0-9]+)$#', UpdateCampaignHandler::class],
            ['GET', '#^/api/active-lobbies$#', GetActiveLobbiesHandler::class],
            ['GET', '#^/api/lobbies$#', ListLobbiesHandler::class],
            ['POST', '#^/api/lobbies$#', CreateLobbyHandler::class],
            ['GET', '#^/api/lobbies/([A-Z0-9]+)/state$#', GetLobbyStateHandler::class],
            ['POST', '#^/api/lobbies/([A-Z0-9]+)/lobby-log/batch$#', AppendLobbyLogBatchHandler::class],
            ['POST', '#^/api/lobbies/([A-Z0-9]+)/lobby-log$#', AppendLobbyLogHandler::class],
            ['POST', '#^/api/lobbies/([A-Z0-9]+)/state$#', SetLobbyStateHandler::class],
            ['POST', '#^/api/lobbies/([A-Z0-9]+)/games/([A-Za-z0-9_-]+)/state$#', UpdateGameStateHandler::class],
            ['POST', '#^/api/lobbies/([A-Z0-9]+)/games/([A-Za-z0-9_-]+)/reset-to-initial-snapshot$#', ResetGameToInitialSnapshotHandler::class],
            ['POST', '#^/api/lobbies/([A-Z0-9]+)/games/([A-Za-z0-9_-]+)/orders/merge-applied$#', MergeAppliedOrdersHandler::class],
            ['POST', '#^/api/lobbies/([A-Z0-9]+)/games/([A-Za-z0-9_-]+)/orders/reaction-claim$#', AppendReactionClaimHandler::class],
            ['POST', '#^/api/lobbies/([A-Z0-9]+)/games/([A-Za-z0-9_-]+)/orders/admin-command$#', AppendAdminCommandHandler::class],
            ['POST', '#^/api/lobbies/([A-Z0-9]+)/games/([A-Za-z0-9_-]+)/persist-cycles$#', PersistHostCyclesHandler::class],
            ['POST', '#^/api/lobbies/([A-Z0-9]+)/games/([A-Za-z0-9_-]+)/orders$#', AppendOrderHandler::class],
            ['GET', '#^/api/lobbies/([A-Z0-9]+)/games/([A-Za-z0-9_-]+)/orders$#', GetOrdersRangeHandler::class],
            ['GET', '#^/api/lobbies/([A-Z0-9]+)/games/([A-Za-z0-9_-]+)/heartbeat$#', GetHeartbeatHandler::class],
            ['POST', '#^/api/lobbies/([A-Z0-9]+)/games/([A-Za-z0-9_-]+)/snapshot$#', SaveSnapshotHandler::class],
            ['GET', '#^/api/lobbies/([A-Z0-9]+)/games/([A-Za-z0-9_-]+)/snapshot$#', GetSnapshotHandler::class],
            ['POST', '#^/api/lobbies/([A-Z0-9]+)/games/([A-Za-z0-9_-]+)/initial-state$#', SaveInitialStateHandler::class],
            ['GET', '#^/api/lobbies/([A-Z0-9]+)/games/([A-Za-z0-9_-]+)/initial-state$#', GetInitialStateHandler::class],
            ['POST', '#^/api/lobbies/([A-Z0-9]+)/games/([A-Za-z0-9_-]+)/fingerprints$#', AppendFingerprintsHandler::class],
            ['GET', '#^/api/lobbies/([A-Z0-9]+)/games/([A-Za-z0-9_-]+)/fingerprints$#', GetFingerprintsRangeHandler::class],
            ['POST', '#^/api/lobbies/([A-Z0-9]+)/user-state/([a-zA-Z0-9._-]+)$#', PostUserStateHandler::class],
            ['GET',  '#^/api/lobbies/([A-Z0-9]+)/user-state/([a-zA-Z0-9._-]+)$#',  GetUserStateHandler::class],
            ['GET', '#^/api/lobbies/([A-Z0-9]+)/messages$#', GetMessagesHandler::class],
            ['POST', '#^/api/lobbies/([A-Z0-9]+)/messages$#', PostMessageHandler::class],
            ['POST', '#^/api/lobbies/([A-Z0-9]+)/continue-quest$#', ClaimQuestContinuationHandler::class],
            ['POST', '#^/api/lobbies/([A-Z0-9]+)/retry-mission$#', ClaimMissionRetryHandler::class],
            ['POST', '#^/api/lobbies/([A-Z0-9]+)/settings$#', UpdateLobbySettingsHandler::class],
            ['POST', '#^/api/lobbies/([A-Z0-9]+)/join$#', JoinLobbyHandler::class],
            ['POST', '#^/api/lobbies/([A-Z0-9]+)/leave$#', LeaveLobbyHandler::class],
            ['GET', '#^/api/lobbies/([A-Z0-9]+)$#', GetLobbyHandler::class],
            ['GET', '#^/api/terrain-segments$#', ListTerrainSegmentsHandler::class],
            ['GET', '#^/api/terrain-segments/([a-z0-9_-]+)$#', GetTerrainSegmentHandler::class],
            ['PUT', '#^/api/terrain-segments/([a-z0-9_-]+)$#', SaveTerrainSegmentHandler::class],
            ['GET', '#^/api/terrain-world$#', ListWorldMapTilesHandler::class],
            ['PUT', '#^/api/terrain-world/([a-z0-9_-]+)/svg$#', SaveWorldMapTileSvgHandler::class],
            ['GET', '#^/api/stats$#', StatsHandler::class],
        ];
    }

    /**
     * Dispatch the request to the matching handler. Returns response array.
     */
    public function dispatch(string $method, string $path, LobbyManager $manager, AccountService $accountService): array
    {
        foreach ($this->routes as [$routeMethod, $pattern, $handlerClass]) {
            if ($method !== $routeMethod) {
                continue;
            }
            $matches = [];
            if (preg_match($pattern, $path, $matches)) {
                return $handlerClass::handle($manager, $accountService, $matches);
            }
        }
        return NotFoundHandler::handle($manager, $accountService, []);
    }
}
