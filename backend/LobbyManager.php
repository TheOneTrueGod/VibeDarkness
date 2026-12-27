<?php

namespace App;

use App\Game\BaseGame;
use App\Game\MinionBattlesGame;

/**
 * Singleton manager for all game lobbies.
 * Handles lobby creation, lookup, and cleanup. All communication is HTTP (polling).
 */
class LobbyManager
{
    private static ?LobbyManager $instance = null;
    private array $lobbies = [];

    private const ACTIVE_LOBBY_TTL_SECONDS = 600; // 10 minutes
    private const ACTIVE_LOBBY_MAX = 5;
    /**
     * Sanity cap on a stored loadout: the configurable slots (`PREP_ABILITY_SLOT_COUNT` in
     * questPrepLoadout.ts) plus the equipment abilities, whose number depends on the items.
     * Battle setup enforces the real slot count.
     */
    private const MAX_PREP_LOADOUT_IDS = 16;

    /**
     * Keys a lobby member may write for themselves without being the host.
     * Each value is a map; only the caller's own entry is merged in.
     *
     * @var list<string>
     */
    private const PLAYER_OWNED_GAME_STATE_KEYS = [
        'missionPrepLoadoutsByPlayer',
        'questPrepLoadoutsByPlayer',
        'questAbilityLoadoutsByCharacterId',
    ];

    private function __construct() {}

    public static function getInstance(): LobbyManager
    {
        if (self::$instance === null) {
            self::$instance = new LobbyManager();
        }
        return self::$instance;
    }

    /**
     * Create a new lobby
     */
    public function createLobby(
        string $name,
        string $hostPlayerId,
        string $hostPlayerName,
        int $maxPlayers = 8,
        bool $isPublic = true
    ): array {
        $lobbyId = $this->generateLobbyId();
        
        $lobby = new Lobby($lobbyId, $name, $hostPlayerId, $maxPlayers, $isPublic);
        
        // Create the host player
        $hostPlayer = new Player($hostPlayerId, $hostPlayerName, true);
        $lobby->addPlayer($hostPlayer);
        
        $this->lobbies[$lobbyId] = $lobby;
        $lobby->addMessage('player_join', [
            'playerId' => $hostPlayer->getId(),
            'playerName' => $hostPlayer->getName(),
            'color' => $hostPlayer->getColor(),
            'isHost' => true,
        ]);
        $this->persistLobby($lobby);

        return [
            'lobby' => $lobby->toArray(true),
            'player' => $hostPlayer->toArray(true),
        ];
    }

    /**
     * Idempotent quest-mission continue: claim or create the next quest lobby.
     * Reserved for the party unless ALLOW_JOIN_MID_QUEST is set.
     * Uses an exclusive lock on the source lobby so concurrent Continue clicks converge.
     *
     * @param array{
     *   lobbyName: string,
     *   nextMissionId: string,
     *   questDefId: string,
     *   questRunId: string,
     *   questSlotIndex: int,
     *   questRunSeed?: int|float,
     *   questResolvedSlots?: list<array{kind: string, missionId: string, ...}>,
     *   requiredPlayers: list<array{playerName: string, characterId: string}>,
     *   characterSelections?: array<string, string>,
     *   questAbilityLoadoutsByCharacterId?: array<string, list<string>>
     * } $payload
     * @return array{lobby: array, player: array, created: bool}|array{error: string}
     */
    public function claimQuestContinuationLobby(
        string $sourceLobbyId,
        string $playerId,
        string $playerName,
        array $payload
    ): array {
        $sourceLobby = $this->getLobby($sourceLobbyId);
        if ($sourceLobby === null) {
            return ['error' => 'Source lobby not found'];
        }
        if ($sourceLobby->getPlayer($playerId) === null) {
            return ['error' => 'Not a member of the source lobby'];
        }

        $requiredPlayers = [];
        if (isset($payload['requiredPlayers']) && is_array($payload['requiredPlayers'])) {
            foreach ($payload['requiredPlayers'] as $entry) {
                if (!is_array($entry)) {
                    continue;
                }
                $name = trim((string) ($entry['playerName'] ?? ''));
                $characterId = trim((string) ($entry['characterId'] ?? ''));
                if ($name === '' || $characterId === '') {
                    continue;
                }
                $requiredPlayers[] = [
                    'playerName' => $name,
                    'characterId' => $characterId,
                ];
            }
        }
        if ($requiredPlayers === []) {
            return ['error' => 'requiredPlayers is required for quest continuation'];
        }
        $allowedNames = array_map(static fn($e) => $e['playerName'], $requiredPlayers);
        if (!in_array($playerName, $allowedNames, true)) {
            return ['error' => 'Only quest party members can continue'];
        }

        $nextMissionId = trim((string) ($payload['nextMissionId'] ?? ''));
        $questDefId = trim((string) ($payload['questDefId'] ?? ''));
        $questRunId = trim((string) ($payload['questRunId'] ?? ''));
        $questSlotIndex = $payload['questSlotIndex'] ?? null;
        $lobbyName = trim((string) ($payload['lobbyName'] ?? ''));
        if ($nextMissionId === '' || $questDefId === '' || $questRunId === '') {
            return ['error' => 'Missing quest continuation fields'];
        }
        if (!is_int($questSlotIndex) && !(is_string($questSlotIndex) && ctype_digit((string) $questSlotIndex))) {
            if (!is_numeric($questSlotIndex)) {
                return ['error' => 'Invalid questSlotIndex'];
            }
        }
        $questSlotIndex = (int) $questSlotIndex;
        if ($questSlotIndex < 0) {
            return ['error' => 'Invalid questSlotIndex'];
        }
        if ($lobbyName === '') {
            $lobbyName = 'Quest continue';
        }

        $lockPath = $this->lobbyDir($sourceLobbyId) . '/continue_claim.lock';
        $fp = fopen($lockPath, 'c+');
        if ($fp === false) {
            return ['error' => 'Failed to lock quest continuation'];
        }
        if (!flock($fp, LOCK_EX)) {
            fclose($fp);
            return ['error' => 'Failed to lock quest continuation'];
        }

        try {
            // Re-load under lock — another request may have claimed already.
            $sourceLobby = $this->getLobby($sourceLobbyId);
            if ($sourceLobby === null) {
                return ['error' => 'Source lobby not found'];
            }
            $sourceGameId = $sourceLobby->getGameId();
            if ($sourceGameId === null || $sourceGameId === '') {
                return ['error' => 'Source lobby has no active game'];
            }

            $sourceState = $this->readMissionGamePayload($sourceLobbyId, $sourceGameId);
            if ($sourceState === null) {
                return ['error' => 'Source game state missing'];
            }

            $existingNextId = $sourceState['nextLobbyId'] ?? null;
            if (is_string($existingNextId) && $existingNextId !== '') {
                $existing = $this->getLobby($existingNextId);
                if ($existing !== null) {
                    $join = $this->joinLobby($existingNextId, $playerId, $playerName);
                    if ($join === null) {
                        return ['error' => 'Continuation lobby not found'];
                    }
                    if (isset($join['error'])) {
                        return ['error' => (string) $join['error']];
                    }
                    return [
                        'lobby' => $join['lobby'],
                        'player' => $join['player'],
                        'created' => false,
                    ];
                }
            }

            // Later quest missions reserve the party unless ALLOW_JOIN_MID_QUEST opens the lobby.
            $reserveParty = !\ALLOW_JOIN_MID_QUEST;
            $maxPlayers = $reserveParty
                ? max(count($requiredPlayers), 1)
                : \OPEN_LOBBY_MAX_PLAYERS;
            $created = $this->createLobby($lobbyName, $playerId, $playerName, $maxPlayers, !$reserveParty);
            $this->copyLobbySettings($sourceLobbyId, (string) $created['lobby']['id']);
            $newLobbyId = (string) $created['lobby']['id'];

            if (!$this->setLobbyState($newLobbyId, $playerId, 'in_game', 'minion_battles')) {
                return ['error' => 'Failed to start continuation game'];
            }

            $newLobby = $this->getLobby($newLobbyId);
            if ($newLobby === null || $newLobby->getGameId() === null) {
                return ['error' => 'Continuation lobby missing game'];
            }
            $newGameId = $newLobby->getGameId();

            $characterSelections = [];
            if (isset($payload['characterSelections']) && is_array($payload['characterSelections'])) {
                foreach ($payload['characterSelections'] as $pid => $cid) {
                    if (is_string($pid) && is_string($cid) && $cid !== '') {
                        $characterSelections[$pid] = $cid;
                    }
                }
            }

            $abilityLoadouts = [];
            if (
                isset($payload['questAbilityLoadoutsByCharacterId'])
                && is_array($payload['questAbilityLoadoutsByCharacterId'])
            ) {
                foreach ($payload['questAbilityLoadoutsByCharacterId'] as $cid => $ids) {
                    if (!is_string($cid) || !is_array($ids)) {
                        continue;
                    }
                    $abilityLoadouts[$cid] = array_values(array_filter(
                        $ids,
                        static fn($id) => is_string($id) && $id !== ''
                    ));
                }
            }

            $gamePatch = [
                'gamePhase' => 'character_select',
                'selectedMissionId' => $nextMissionId,
                'questDefId' => $questDefId,
                'questRunId' => $questRunId,
                'questSlotIndex' => $questSlotIndex,
                'requiredPlayers' => $requiredPlayers,
                'characterSelections' => $characterSelections,
            ];
            if (isset($payload['questRunSeed']) && is_numeric($payload['questRunSeed'])) {
                $gamePatch['questRunSeed'] = (int) $payload['questRunSeed'];
            }

            // Validate and include questResolvedSlots if present
            $questResolvedSlots = $payload['questResolvedSlots'] ?? null;
            if (is_array($questResolvedSlots) && count($questResolvedSlots) > 0 && count($questResolvedSlots) <= 20) {
                $validatedSlots = [];
                $isValid = true;
                foreach ($questResolvedSlots as $slot) {
                    if (!is_array($slot)) {
                        $isValid = false;
                        break;
                    }
                    $kind = $slot['kind'] ?? null;
                    $missionId = $slot['missionId'] ?? null;
                    if (!is_string($kind) || ($kind !== 'fixed' && $kind !== 'generated')) {
                        $isValid = false;
                        break;
                    }
                    if (!is_string($missionId) || trim($missionId) === '') {
                        $isValid = false;
                        break;
                    }
                    $validatedSlots[] = $slot;
                }
                if ($isValid && count($validatedSlots) > 0) {
                    $gamePatch['questResolvedSlots'] = $validatedSlots;
                }
            }

            if ($abilityLoadouts !== []) {
                $gamePatch['questAbilityLoadoutsByCharacterId'] = $abilityLoadouts;
            }

            $gamePatch += self::carriedCharacterIdentity($sourceState, $characterSelections);

            if (!$this->mergeGameStateUnchecked($newLobbyId, $newGameId, $gamePatch)) {
                return ['error' => 'Failed to configure continuation lobby'];
            }

            if (!$this->mergeGameStateUnchecked($sourceLobbyId, $sourceGameId, [
                'nextLobbyId' => $newLobbyId,
            ])) {
                return ['error' => 'Failed to stamp nextLobbyId on source lobby'];
            }

            $freshLobby = $this->getLobby($newLobbyId);
            $freshPlayer = $freshLobby?->getPlayer($playerId);
            if ($freshLobby === null || $freshPlayer === null) {
                return ['error' => 'Continuation lobby unavailable after create'];
            }

            return [
                'lobby' => $freshLobby->toArray(true),
                'player' => $freshPlayer->toArray(true),
                'created' => true,
            ];
        } finally {
            flock($fp, LOCK_UN);
            fclose($fp);
        }
    }

    /**
     * Per-player character identity maps (player id => value) a Continue lobby carries with the
     * character selections. They are normally written only by a `character_select` message, which a
     * pre-filled selection never sends; without them battle units fall back to the default portrait.
     *
     * @var array<string, string> camelCase key => legacy snake_case key
     */
    private const CARRIED_CHARACTER_IDENTITY_KEYS = [
        'characterPortraitIds' => 'character_portrait_ids',
        'characterDisplayNames' => 'character_display_names',
    ];

    /**
     * The identity maps from {@see CARRIED_CHARACTER_IDENTITY_KEYS}, read from the source game state and
     * kept only for the players whose selections are carried. Empty maps are left out.
     *
     * @param array<string, mixed> $sourceState
     * @param array<string, string> $characterSelections
     * @return array<string, array<string, string>>
     */
    private static function carriedCharacterIdentity(array $sourceState, array $characterSelections): array
    {
        $patch = [];
        foreach (self::CARRIED_CHARACTER_IDENTITY_KEYS as $key => $legacyKey) {
            $map = $sourceState[$key] ?? $sourceState[$legacyKey] ?? null;
            if (!is_array($map)) {
                continue;
            }
            $kept = [];
            foreach ($characterSelections as $pid => $_characterId) {
                $value = $map[$pid] ?? null;
                if (is_string($value) && $value !== '') {
                    $kept[(string) $pid] = $value;
                }
            }
            if ($kept !== []) {
                $patch[$key] = $kept;
            }
        }
        return $patch;
    }

    /**
     * Mission-setup keys a retry lobby copies from the lost lobby, so the retry plays with the same
     * mission, characters, loadouts, quest stamp and story outcomes (story grants included).
     *
     * @var list<string>
     */
    private const RETRY_COPIED_GAME_STATE_KEYS = [
        'selectedMissionId',
        'characterSelections',
        'characterPortraitIds',
        'characterDisplayNames',
        'questDefId',
        'questRunId',
        'questSlotIndex',
        'questRunSeed',
        'questResolvedSlots',
        'questPrepLoadoutsByPlayer',
        'questAbilityLoadoutsByCharacterId',
        'missionPrepLoadoutsByPlayer',
        'playerStoryChoices',
        'playerEquippedItems',
        'groupVoteVotes',
        'groupVoteApplied',
        'storyGrantedEquipment',
        'storyGrantsApplied',
    ];

    /**
     * Idempotent mission retry after a defeat: claim or create one retry lobby for the whole party.
     * The first caller creates it and stamps `retryLobbyId` on the lost lobby; later callers join it.
     * The retry lobby is private, sized to the lost lobby's players, keeps their characters and
     * loadouts, starts with everyone ready, and skips the pre-mission story, so the host moves
     * straight into battle once the whole party has arrived.
     *
     * @return array{lobby: array, player: array, created: bool}|array{error: string}
     */
    public function claimMissionRetryLobby(string $sourceLobbyId, string $playerId, string $playerName): array
    {
        $sourceLobby = $this->getLobby($sourceLobbyId);
        if ($sourceLobby === null) {
            return ['error' => 'Source lobby not found'];
        }
        if ($sourceLobby->getPlayer($playerId) === null) {
            return ['error' => 'Not a member of the source lobby'];
        }

        $lockPath = $this->lobbyDir($sourceLobbyId) . '/retry_claim.lock';
        $fp = fopen($lockPath, 'c+');
        if ($fp === false || !flock($fp, LOCK_EX)) {
            if ($fp !== false) {
                fclose($fp);
            }
            return ['error' => 'Failed to lock mission retry'];
        }

        try {
            // Re-load under lock — another party member may have claimed already.
            $sourceLobby = $this->getLobby($sourceLobbyId);
            if ($sourceLobby === null) {
                return ['error' => 'Source lobby not found'];
            }
            $sourceGameId = $sourceLobby->getGameId();
            if ($sourceGameId === null || $sourceGameId === '') {
                return ['error' => 'Source lobby has no active game'];
            }
            $sourceState = $this->readMissionGamePayload($sourceLobbyId, $sourceGameId);
            if ($sourceState === null) {
                return ['error' => 'Source game state missing'];
            }

            $existingRetryId = $sourceState['retryLobbyId'] ?? null;
            if (is_string($existingRetryId) && $existingRetryId !== '' && $this->getLobby($existingRetryId) !== null) {
                $join = $this->joinLobby($existingRetryId, $playerId, $playerName);
                if ($join === null) {
                    return ['error' => 'Retry lobby not found'];
                }
                if (isset($join['error'])) {
                    return ['error' => (string) $join['error']];
                }
                return ['lobby' => $join['lobby'], 'player' => $join['player'], 'created' => false];
            }

            $missionId = $sourceState['selectedMissionId'] ?? $sourceState['selected_mission_id'] ?? null;
            if (!is_string($missionId) || $missionId === '') {
                return ['error' => 'Source lobby has no mission to retry'];
            }

            $gamePatch = [];
            foreach (self::RETRY_COPIED_GAME_STATE_KEYS as $key) {
                if (array_key_exists($key, $sourceState) && $sourceState[$key] !== null) {
                    $gamePatch[$key] = $sourceState[$key];
                }
            }
            $gamePatch['selectedMissionId'] = $missionId;
            $selections = $sourceState['characterSelections'] ?? $sourceState['character_selections'] ?? [];
            $selections = is_array($selections) ? $selections : [];
            $gamePatch['characterSelections'] = $selections;

            // The party is the lost lobby's players: each is pre-readied, and each one playing a
            // character is required, so the host waits for the whole party before starting.
            $partyPlayerIds = [];
            $requiredPlayers = [];
            foreach ($sourceLobby->getPlayers() as $pid => $player) {
                $pid = (string) $pid;
                $partyPlayerIds[] = $pid;
                $characterId = $selections[$pid] ?? null;
                if (is_string($characterId) && !$this->isNonCharacterSelection($characterId)) {
                    $requiredPlayers[] = ['playerName' => $player->getName(), 'characterId' => $characterId];
                }
            }
            $sourceRequired = $sourceState['requiredPlayers'] ?? null;
            $gamePatch['requiredPlayers'] = is_array($sourceRequired) && $sourceRequired !== []
                ? $sourceRequired
                : $requiredPlayers;
            $gamePatch['characterSelectReadyPlayerIds'] = $partyPlayerIds;
            $gamePatch['gamePhase'] = 'character_select';
            $gamePatch['skipPreMissionStory'] = true;
            $gamePatch['retryOfLobbyId'] = $sourceLobbyId;

            $lobbyName = 'Retry: ' . $sourceLobby->getName();
            $maxPlayers = max(count($partyPlayerIds), 1);
            $created = $this->createLobby($lobbyName, $playerId, $playerName, $maxPlayers, false);
            $this->copyLobbySettings($sourceLobbyId, (string) $created['lobby']['id']);
            $newLobbyId = (string) $created['lobby']['id'];

            if (!$this->setLobbyState($newLobbyId, $playerId, 'in_game', 'minion_battles')) {
                return ['error' => 'Failed to start retry game'];
            }
            $newLobby = $this->getLobby($newLobbyId);
            $newGameId = $newLobby?->getGameId();
            if ($newGameId === null || $newGameId === '') {
                return ['error' => 'Retry lobby missing game'];
            }
            if (!$this->mergeGameStateUnchecked($newLobbyId, $newGameId, $gamePatch)) {
                return ['error' => 'Failed to configure retry lobby'];
            }
            if (!$this->mergeGameStateUnchecked($sourceLobbyId, $sourceGameId, ['retryLobbyId' => $newLobbyId])) {
                return ['error' => 'Failed to stamp retryLobbyId on source lobby'];
            }

            $freshLobby = $this->getLobby($newLobbyId);
            $freshPlayer = $freshLobby?->getPlayer($playerId);
            if ($freshLobby === null || $freshPlayer === null) {
                return ['error' => 'Retry lobby unavailable after create'];
            }
            return [
                'lobby' => $freshLobby->toArray(true),
                'player' => $freshPlayer->toArray(true),
                'created' => true,
            ];
        } finally {
            flock($fp, LOCK_UN);
            fclose($fp);
        }
    }

    /**
     * Quest-party join gate. Applies only to the second and later missions of a quest
     * (questSlotIndex >= QUEST_PARTY_RESERVATION_MIN_SLOT_INDEX), and only when
     * ALLOW_JOIN_MID_QUEST is false. Opening missions and ordinary lobbies stay open
     * even if they still carry a requiredPlayers list.
     */
    private function requiredPlayersJoinError(Lobby $lobby, string $playerName): ?string
    {
        if (\ALLOW_JOIN_MID_QUEST) {
            return null;
        }
        $gameId = $lobby->getGameId();
        if ($gameId === null || $gameId === '') {
            return null;
        }
        $state = $this->readMissionGamePayload($lobby->getId(), $gameId);
        if ($state === null) {
            return null;
        }
        $slot = $state['questSlotIndex'] ?? null;
        if (!is_numeric($slot) || (int) $slot < \QUEST_PARTY_RESERVATION_MIN_SLOT_INDEX) {
            return null;
        }
        $required = $state['requiredPlayers'] ?? null;
        if (!is_array($required) || $required === []) {
            return null;
        }
        foreach ($required as $entry) {
            if (!is_array($entry)) {
                continue;
            }
            $name = trim((string) ($entry['playerName'] ?? ''));
            if ($name !== '' && $name === $playerName) {
                return null;
            }
        }
        return \QUEST_PARTY_LOBBY_RESERVED_ERROR;
    }

    /**
     * Read mission game_<id>.json without merging battle checkpoints.
     *
     * @return array<string, mixed>|null
     */
    private function readMissionGamePayload(string $lobbyId, string $gameId): ?array
    {
        $path = $this->getStoragePath() . '/' . $lobbyId . '/game_' . $gameId . '.json';
        if (!is_file($path)) {
            return null;
        }
        $json = file_get_contents($path);
        if ($json === false || $json === '') {
            return null;
        }
        $data = json_decode($json, true);
        return is_array($data) ? $data : null;
    }

    /**
     * Merge updates into mission game JSON without a host check (internal / claim path).
     *
     * @param array<string, mixed> $updates
     */
    private function mergeGameStateUnchecked(string $lobbyId, string $gameId, array $updates): bool
    {
        $lobby = $this->getLobby($lobbyId);
        if ($lobby === null || $lobby->getGameId() !== $gameId) {
            return false;
        }
        $currentState = $this->readMissionGamePayload($lobbyId, $gameId);
        if ($currentState === null) {
            return false;
        }
        $newState = array_merge($currentState, $updates);
        $this->persistGameState($lobbyId, $gameId, $newState);
        return true;
    }

    /**
     * Get a lobby by ID. If not in memory (e.g. created via HTTP), load from shared storage.
     */
    public function getLobby(string $lobbyId): ?Lobby
    {
        if (isset($this->lobbies[$lobbyId])) {
            return $this->lobbies[$lobbyId];
        }
        return $this->loadLobbyFromStorage($lobbyId);
    }

    /**
     * Get all public lobbies
     */
    public function getPublicLobbies(): array
    {
        $this->cleanupInactiveLobbies();
        
        return array_values(array_filter(
            array_map(fn($lobby) => $lobby->toArray(), $this->lobbies),
            fn($lobby) => $lobby['isPublic']
        ));
    }

    /**
     * Path to the flat file storing active lobbies (shared across processes).
     */
    private function getActiveLobbiesFilePath(): string
    {
        $dir = dirname(__DIR__) . '/storage';
        if (!is_dir($dir)) {
            mkdir($dir, 0755, true);
        }
        return $dir . '/active_lobbies.json';
    }

    /**
     * Load active lobbies list from file. Returns list of entries with lobby_id, last_update, player_ids.
     *
     * @return list<array{lobby_id: string, last_update: int, player_ids: list<string>}>
     */
    private function loadActiveLobbiesFromFile(): array
    {
        $path = $this->getActiveLobbiesFilePath();
        if (!is_file($path)) {
            return [];
        }
        $json = @file_get_contents($path);
        if ($json === false) {
            return [];
        }
        $data = json_decode($json, true);
        if (!is_array($data)) {
            return [];
        }
        $list = [];
        foreach ($data as $entry) {
            if (is_array($entry) && isset($entry['lobby_id'], $entry['last_update'], $entry['player_ids'])) {
                $list[] = [
                    'lobby_id' => (string) $entry['lobby_id'],
                    'last_update' => (int) $entry['last_update'],
                    'player_ids' => array_values(array_map('strval', (array) $entry['player_ids'])),
                ];
            }
        }
        return $list;
    }

    /**
     * Save active lobbies list to file (exclusive lock for concurrent safety).
     *
     * @param list<array{lobby_id: string, last_update: int, player_ids: list<string>}> $list
     */
    private function saveActiveLobbiesToFile(array $list): void
    {
        $path = $this->getActiveLobbiesFilePath();
        file_put_contents($path, json_encode($list, JSON_PRETTY_PRINT), LOCK_EX);
    }

    /**
     * Record that a lobby had a get-state call. Updates the active-lobbies file (last 5, prune after 10 min).
     * Uses exclusive file lock for the whole read-modify-write so concurrent requests don't overwrite each other.
     */
    public function recordLobbyActivity(string $lobbyId, Lobby $lobby): void
    {
        $now = time();
        $playerIds = array_values(array_map(fn(Player $p) => $p->getId(), $lobby->getPlayers()));

        $path = $this->getActiveLobbiesFilePath();
        $fp = fopen($path, 'c+');
        if ($fp === false) {
            return;
        }
        if (!flock($fp, LOCK_EX)) {
            fclose($fp);
            return;
        }
        $json = stream_get_contents($fp);
        $list = [];
        if ($json !== false && $json !== '') {
            $data = json_decode($json, true);
            if (is_array($data)) {
                foreach ($data as $entry) {
                    if (is_array($entry) && isset($entry['lobby_id'], $entry['last_update'], $entry['player_ids'])) {
                        $list[] = [
                            'lobby_id' => (string) $entry['lobby_id'],
                            'last_update' => (int) $entry['last_update'],
                            'player_ids' => array_values(array_map('strval', (array) $entry['player_ids'])),
                        ];
                    }
                }
            }
        }
        $list = array_values(array_filter(
            $list,
            fn($entry) => ($now - $entry['last_update']) < self::ACTIVE_LOBBY_TTL_SECONDS
        ));
        $list = array_values(array_filter($list, fn($entry) => $entry['lobby_id'] !== $lobbyId));
        array_unshift($list, [
            'lobby_id' => $lobbyId,
            'last_update' => $now,
            'player_ids' => $playerIds,
        ]);
        $list = array_slice($list, 0, self::ACTIVE_LOBBY_MAX);
        $out = json_encode($list, JSON_PRETTY_PRINT);
        ftruncate($fp, 0);
        rewind($fp);
        fwrite($fp, $out);
        fflush($fp);
        flock($fp, LOCK_UN);
        fclose($fp);
    }

    /**
     * Get active lobbies (lobbies that had a get-state call in the last 10 minutes). Max 5.
     * Returns list of { lobby_id, last_update, player_ids } with name, lobbyState, gameType,
     * hostPlayerName, and selectedMissionId when the lobby has them.
     */
    public function getActiveLobbies(): array
    {
        $now = time();
        $list = $this->loadActiveLobbiesFromFile();
        $list = array_values(array_filter(
            $list,
            fn($entry) => ($now - $entry['last_update']) < self::ACTIVE_LOBBY_TTL_SECONDS
        ));

        $result = [];
        foreach ($list as $entry) {
            $row = [
                'lobby_id' => $entry['lobby_id'],
                'last_update' => $entry['last_update'],
                'player_ids' => $entry['player_ids'],
            ];
            $lobby = $this->getLobby($entry['lobby_id']);
            if ($lobby !== null) {
                $row['name'] = $lobby->getName();
                $row['lobbyState'] = $lobby->getLobbyState();
                $row['gameType'] = $lobby->getGameType();
                $host = $lobby->getHost();
                if ($host !== null) {
                    $row['hostPlayerName'] = $host->getName();
                }
                $gameId = $lobby->getGameId();
                if ($gameId !== null && $gameId !== '') {
                    $game = $this->readMissionGamePayload($lobby->getId(), $gameId);
                    $missionId = is_array($game)
                        ? ($game['selectedMissionId'] ?? $game['selected_mission_id'] ?? null)
                        : null;
                    if (is_string($missionId) && $missionId !== '') {
                        $row['selectedMissionId'] = $missionId;
                    }
                }
            }
            $result[] = $row;
        }
        return $result;
    }

    /**
     * Join an existing lobby
     */
    public function joinLobby(
        string $lobbyId,
        string $playerId,
        string $playerName,
        bool $adminBypassQuestParty = false,
        bool $adminJoinInProgress = false
    ): ?array {
        $lobby = $this->getLobby($lobbyId);
        
        if ($lobby === null) {
            return null;
        }

        // Reconnecting players already occupy a slot — check before isFull (solo lobbies otherwise reject refresh).
        $existingPlayer = $lobby->getPlayer($playerId);
        if ($existingPlayer) {
            return [
                'lobby' => $lobby->toArray(true),
                'player' => $existingPlayer->toArray(true),
                'isRejoin' => true,
            ];
        }

        // An admin joining a battle in progress ignores both capacity and the quest-party roster.
        if (!$adminJoinInProgress && $lobby->isFull()) {
            return ['error' => 'Lobby is full'];
        }

        // Later quest missions: only rostered party members may join, unless an admin bypasses.
        if (!$adminBypassQuestParty && !$adminJoinInProgress) {
            $joinBlock = $this->requiredPlayersJoinError($lobby, $playerName);
            if ($joinBlock !== null) {
                return ['error' => $joinBlock];
            }
        }

        $player = new Player($playerId, $playerName);
        
        if (!$lobby->addPlayer($player, $adminJoinInProgress)) {
            return ['error' => 'Failed to join lobby'];
        }

        $lobby->addMessage('player_join', [
            'playerId' => $player->getId(),
            'playerName' => $player->getName(),
            'color' => $player->getColor(),
            'isHost' => false,
        ]);
        $this->persistLobby($lobby);

        return [
            'lobby' => $lobby->toArray(true),
            'player' => $player->toArray(true),
            'isRejoin' => false,
        ];
    }

    /**
     * Permanently remove a player from a lobby
     */
    public function leaveLobby(string $lobbyId, string $playerId): bool
    {
        $lobby = $this->getLobby($lobbyId);

        if ($lobby === null) {
            return false;
        }

        $player = $lobby->getPlayer($playerId);
        if ($player === null) {
            return false;
        }

        $playerName = $player->getName();
        $wasHost = $player->isHost();
        $lobby->addMessage('player_leave', ['playerId' => $playerId, 'playerName' => $playerName]);
        $lobby->removePlayer($playerId);

        if ($wasHost && !$lobby->isEmpty()) {
            $newHost = $lobby->getHost();
            if ($newHost !== null) {
                $lobby->addMessage('host_changed', ['newHostId' => $newHost->getId()]);
            }
        }

        $this->persistLobby($lobby);

        if ($lobby->isEmpty()) {
            unset($this->lobbies[$lobbyId]);
        }

        return true;
    }

    /**
     * Admin-only: force-unload a live lobby (empty players, drop from memory + active list).
     * Keeps on-disk lobby archive artifacts for Lobby Archive.
     */
    public function adminDeleteActiveLobby(string $lobbyId): bool
    {
        $lobby = $this->getLobby($lobbyId);
        $found = $lobby !== null;
        if ($lobby !== null) {
            foreach ($lobby->getPlayers() as $player) {
                $lobby->removePlayer($player->getId());
            }
            $this->persistLobby($lobby);
            unset($this->lobbies[$lobbyId]);
        }
        $this->removeLobbyFromActiveLobbiesFile($lobbyId);
        return $found;
    }

    /**
     * Remove one lobby id from the shared active-lobbies file (if present).
     */
    private function removeLobbyFromActiveLobbiesFile(string $lobbyId): void
    {
        $path = $this->getActiveLobbiesFilePath();
        $fp = fopen($path, 'c+');
        if ($fp === false) {
            return;
        }
        if (!flock($fp, LOCK_EX)) {
            fclose($fp);
            return;
        }
        $json = stream_get_contents($fp);
        $list = [];
        if ($json !== false && $json !== '') {
            $data = json_decode($json, true);
            if (is_array($data)) {
                foreach ($data as $entry) {
                    if (
                        is_array($entry)
                        && isset($entry['lobby_id'], $entry['last_update'], $entry['player_ids'])
                        && (string) $entry['lobby_id'] !== $lobbyId
                    ) {
                        $list[] = [
                            'lobby_id' => (string) $entry['lobby_id'],
                            'last_update' => (int) $entry['last_update'],
                            'player_ids' => array_values(array_map('strval', (array) $entry['player_ids'])),
                        ];
                    }
                }
            }
        }
        $out = json_encode($list, JSON_PRETTY_PRINT);
        ftruncate($fp, 0);
        rewind($fp);
        fwrite($fp, $out !== false ? $out : '[]');
        fflush($fp);
        flock($fp, LOCK_UN);
        fclose($fp);
    }

    /**
     * Get recent messages for a lobby (for polling clients).
     * If $afterMessageId is null, returns the most recent $limit messages.
     * Otherwise returns up to $limit messages after that id.
     */
    public function getMessages(string $lobbyId, ?int $afterMessageId, int $limit = 10): array
    {
        $lobby = $this->getLobby($lobbyId);
        if ($lobby === null) {
            return [];
        }
        return $lobby->getMessages($afterMessageId, $limit);
    }

    /**
     * Add a chat message and persist (for HTTP clients).
     * @return array{messageId: int, chatEntry: array}|null
     */
    public function addChatMessage(string $lobbyId, string $playerId, string $message): ?array
    {
        $lobby = $this->getLobby($lobbyId);
        if ($lobby === null) {
            return null;
        }
        $chatEntry = $lobby->addChatMessage($playerId, $message);
        $this->persistLobby($lobby);
        return [
            'messageId' => $lobby->getLastMessageId(),
            'chatEntry' => $chatEntry,
        ];
    }

    /**
     * Add an NPC chat message and persist (for level events).
     * @return array{messageId: int, chatEntry: array}|null
     */
    public function addNpcChatMessage(string $lobbyId, string $npcId, string $message): ?array
    {
        $lobby = $this->getLobby($lobbyId);
        if ($lobby === null) {
            return null;
        }
        $chatEntry = $lobby->addNpcChatMessage($npcId, $message);
        $this->persistLobby($lobby);
        return [
            'messageId' => $lobby->getLastMessageId(),
            'chatEntry' => $chatEntry,
        ];
    }

    /**
     * Record a click and add to message log (for HTTP clients).
     */
    public function recordClick(string $lobbyId, string $playerId, float $x, float $y): ?int
    {
        $lobby = $this->getLobby($lobbyId);
        if ($lobby === null) {
            return null;
        }
        $player = $lobby->getPlayer($playerId);
        if ($player === null) {
            return null;
        }
        $player->setLastClick($x, $y);
        $messageId = $lobby->addMessage('click', [
            'playerId' => $player->getId(),
            'playerName' => $player->getName(),
            'color' => $player->getColor(),
            'x' => $x,
            'y' => $y,
        ]);
        $this->persistLobby($lobby);
        return $messageId;
    }

    /**
     * Verify a player is in the lobby (for message API auth).
     */
    public function isPlayerInLobby(string $lobbyId, string $playerId): bool
    {
        $lobby = $this->getLobby($lobbyId);
        return $lobby !== null && $lobby->getPlayer($playerId) !== null;
    }

    /**
     * Registry: game type id => class with static createInitialState(string $lobbyId, array $playerIds).
     * @var array<string, class-string<BaseGame>>
     */
    private const GAME_REGISTRY = [
        'minion_battles' => MinionBattlesGame::class,
    ];

    /**
     * Set lobby state (host only). state: 'home' | 'in_game'.
     * When in_game, $gameId is treated as game type id (e.g. minion_battles); a unique instance id is generated
     * and the game state file is created at storage/lobbies/<lobby_id>/game_<instance_id>.json.
     */
    public function setLobbyState(string $lobbyId, string $playerId, string $state, ?string $gameId = null): bool
    {
        $lobby = $this->getLobby($lobbyId);
        if ($lobby === null) {
            return false;
        }
        $player = $lobby->getPlayer($playerId);
        if ($player === null || !$player->isHost()) {
            return false;
        }
        if ($state === 'in_game') {
            if (empty($gameId) || !is_string($gameId)) {
                return false;
            }
            $gameTypeId = $gameId;
            $gameClass = self::GAME_REGISTRY[$gameTypeId] ?? null;
            if ($gameClass === null) {
                return false;
            }
            $instanceId = $this->generateGameInstanceId($lobbyId);
            $playerIds = array_keys($lobby->getPlayers());
            $initialState = $gameClass::createInitialState($lobbyId, $playerIds);
            $initialState['gameId'] = $instanceId;
            $initialState['gameType'] = $gameTypeId;
            $this->persistGameState($lobbyId, $instanceId, $initialState);
            $lobby->setLobbyState('in_game', $instanceId, $gameTypeId);
        } else {
            $lobby->setLobbyState($state, null, null);
        }
        $this->persistLobby($lobby);
        return true;
    }

    private function generateGameInstanceId(string $lobbyId): string
    {
        $dir = $this->getStoragePath() . '/' . $lobbyId;
        if (!is_dir($dir)) {
            return preg_replace('/[^a-zA-Z0-9_-]/', '_', str_replace('.', '_', uniqid('', true)));
        }
        do {
            $id = preg_replace('/[^a-zA-Z0-9_-]/', '_', str_replace('.', '_', uniqid('', true)));
        } while (is_file($dir . '/game_' . $id . '.json'));
        return $id;
    }

    private function persistGameState(string $lobbyId, string $gameId, array $state): void
    {
        $dir = $this->getStoragePath() . '/' . $lobbyId;
        if (!is_dir($dir)) {
            mkdir($dir, 0755, true);
        }
        $path = $dir . '/game_' . $gameId . '.json';
        file_put_contents($path, json_encode($state, JSON_PRETTY_PRINT));
    }

    /**
     * Ensure the merged Minion Battles game JSON has a deterministic battle seed once the
     * lobby first leaves character_select. The seed is a 32-bit unsigned value generated
     * server-side and shared by all peers so deterministic init (RNG, spawn picks, etc.)
     * matches across host and clients. Idempotent: only assigns when missing/null.
     */
    private function ensureBattleSeed(array &$gameState): void
    {
        $existing = $gameState['battleSeed'] ?? null;
        if ($existing === null) {
            $gameState['battleSeed'] = random_int(0, 0xFFFFFFFF);
        }
    }

    /**
     * Latch the per-battle rules (the "Active Frame Time Lock" and "Real time" lobby settings) into the
     * game JSON once, next to the battle seed. Real time wins over the lock. Only when missing, so
     * changing the lobby setting mid-battle (or a later phase change) never alters a battle's rules.
     * The settings are read once, at the moment the lobby first leaves character_select.
     */
    private function ensureBattleRules(array &$gameState, string $lobbyId): void
    {
        if (isset($gameState['battleRules'])) {
            return;
        }
        $values = $this->getLobbySettings($lobbyId)['values'];
        if ($values['realTime']) {
            $gameState['battleRules'] = [
                'activeFrameLock' => false,
                'realTime' => true,
                'basePace' => $values['realTimeSpeedPercent'] / 100,
            ];
            return;
        }
        $gameState['battleRules'] = ['activeFrameLock' => (bool) ($values['activeFrameTimeLock'] ?? false)];
    }

    /**
     * Admin-only: remove all battle checkpoint files and strip engine runtime fields from the
     * persisted game JSON. Keeps lobby/story payload (mission votes, character selections, story
     * choices, equipment maps, etc.) as after pre-mission story; sets gamePhase to battle so
     * clients re-run mission.initializeGameState from the mission definition on next sync.
     *
     * @return array<string, mixed>|null Merged game state from getGameStateData, or null if the game file is missing
     */
    public function resetMinionBattleMissionAfterStory(string $lobbyId, string $gameId): ?array
    {
        $basePath = $this->getStoragePath() . '/' . $lobbyId;
        $storage = new BattleStorage();
        $storage->clearGameStorage($lobbyId, $gameId);

        $path = $basePath . '/game_' . $gameId . '.json';
        if (!is_file($path)) {
            return null;
        }
        $json = file_get_contents($path);
        $data = json_decode($json !== false ? $json : 'null', true);
        if (!is_array($data)) {
            return null;
        }

        $stripKeys = [
            'randomSeed', 'gameTime', 'gameTick', 'game_tick', 'roundNumber', 'round_number',
            'snapshotIndex', 'snapshot_index', 'units', 'projectiles', 'effects', 'cards',
            'waitingForOrders', 'waiting_for_orders', 'orders', 'specialTiles', 'special_tiles',
            'aiControllerId', 'ai_controller_id', 'firedEventIndices', 'fired_event_indices',
            'victoryCheckFirstEmitDone', 'victory_check_first_emit_done',
            'continuousSpawnLastSpawnedAt', 'continuous_spawn_last_spawned_at', 'synchash',
        ];
        foreach ($stripKeys as $k) {
            unset($data[$k]);
        }

        $data['gamePhase'] = 'battle';
        unset($data['game_phase']);

        // Clients key the battle view on this (the reset strips synchash/gameTick, so two restarts in a
        // row would otherwise look identical and the client would keep the old engine running).
        $data['battleRestartCount'] = (int) ($data['battleRestartCount'] ?? 0) + 1;

        // Phase is now non-character_select; preserve existing seed if present, otherwise mint one.
        $this->ensureBattleSeed($data);
        $this->ensureBattleRules($data, $lobbyId);

        $this->persistGameState($lobbyId, $gameId, $data);

        return $this->getGameStateData($lobbyId, $gameId);
    }

    /**
     * Clean up inactive lobbies
     */
    public function cleanupInactiveLobbies(): int
    {
        $removed = 0;
        
        foreach ($this->lobbies as $id => $lobby) {
            if ($lobby->isInactive() || $lobby->isEmpty()) {
                unset($this->lobbies[$id]);
                $removed++;
            }
        }
        
        return $removed;
    }

    /**
     * Generate a unique lobby ID
     */
    private function generateLobbyId(): string
    {
        $storageDir = $this->getStoragePath();
        do {
            $id = strtoupper(substr(bin2hex(random_bytes(4)), 0, 6));
        } while (
            isset($this->lobbies[$id])
            || is_dir($storageDir . '/' . $id)
            || is_file($storageDir . '/' . $id . '.json')
        );
        
        return $id;
    }

    private function getStoragePath(): string
    {
        $path = dirname(__DIR__) . '/storage/lobbies';
        if (!is_dir($path)) {
            mkdir($path, 0755, true);
        }
        return $path;
    }

    private function lobbyPersistedArtifactExists(string $lobbyId): bool
    {
        return is_dir($this->getStoragePath() . '/' . $lobbyId)
            && is_file($this->getStoragePath() . '/' . $lobbyId . '/lobby_state.json');
    }

    private function lobbyDir(string $lobbyId): string
    {
        $dir = $this->getStoragePath() . '/' . $lobbyId;
        if (!is_dir($dir)) {
            @mkdir($dir, 0755, true);
        }
        return $dir;
    }

    // ---- Lobby settings (host-controlled; see LobbySettings) ----

    /** Settings that are fixed once the battle has latched its rules (see ensureBattleRules). */
    private const LOCKED_DURING_BATTLE = ['realTime', 'realTimeSpeedPercent'];

    private function hasLatchedBattleRules(Lobby $lobby): bool
    {
        $gameId = $lobby->getGameId();
        if ($gameId === null) {
            return false;
        }
        return isset($this->readMissionGamePayload($lobby->getId(), $gameId)['battleRules']);
    }

    private function lobbySettingsPath(string $lobbyId): ?string
    {
        // Existing lobbies only: lobbyDir() would otherwise create a directory for any id.
        if (preg_match('/^[A-Z0-9]+$/', $lobbyId) !== 1 || $this->getLobby($lobbyId) === null) {
            return null;
        }
        return $this->lobbyDir($lobbyId) . '/lobby_settings.json';
    }

    /**
     * @return array{revision: int, values: array<string, mixed>}
     */
    private function readLobbySettingsFile(string $path): array
    {
        $defaults = ['revision' => 0, 'values' => LobbySettings::DEFAULTS];
        if (!is_file($path)) {
            return $defaults;
        }
        $fp = @fopen($path, 'rb');
        if ($fp === false) {
            return $defaults;
        }
        $json = false;
        if (flock($fp, LOCK_SH)) {
            $json = stream_get_contents($fp);
            flock($fp, LOCK_UN);
        }
        fclose($fp);
        $data = is_string($json) && $json !== '' ? json_decode($json, true) : null;
        if (!is_array($data)) {
            return $defaults;
        }
        $revision = $data['revision'] ?? 0;
        return [
            'revision' => is_int($revision) && $revision > 0 ? $revision : 0,
            'values' => LobbySettings::normalize(is_array($data['values'] ?? null) ? $data['values'] : []),
        ];
    }

    /**
     * Current settings snapshot. No file or a broken one = defaults at revision 0.
     *
     * @return array{lobbyId: string, revision: int, values: array<string, mixed>}
     */
    public function getLobbySettings(string $lobbyId): array
    {
        $path = $this->lobbySettingsPath($lobbyId);
        $stored = $path === null
            ? ['revision' => 0, 'values' => LobbySettings::DEFAULTS]
            : $this->readLobbySettingsFile($path);
        return ['lobbyId' => $lobbyId, 'revision' => $stored['revision'], 'values' => $stored['values']];
    }

    /**
     * Host-only patch. Bumps the revision only when a value changed; a change also posts a
     * lobby_settings_changed message (data = the snapshot). A patch touching LOCKED_DURING_BATTLE is
     * refused (409) once the active game has latched its battleRules.
     *
     * @param array<string, mixed> $patch
     * @return array{lobbyId: string, revision: int, values: array<string, mixed>}|array{error: string, status: int}
     */
    public function updateLobbySettings(string $lobbyId, string $playerId, array $patch): array
    {
        $lobby = $this->getLobby($lobbyId);
        $path = $this->lobbySettingsPath($lobbyId);
        if ($lobby === null || $path === null) {
            return ['error' => 'Lobby not found', 'status' => 404];
        }
        if ($lobby->getHostId() !== $playerId) {
            return ['error' => 'Only the host can change lobby settings', 'status' => 403];
        }
        if (array_intersect_key($patch, array_flip(self::LOCKED_DURING_BATTLE)) !== [] && $this->hasLatchedBattleRules($lobby)) {
            return ['error' => 'This setting cannot change once the battle has started', 'status' => 409];
        }

        $fp = fopen($path, 'c+');
        if ($fp === false || !flock($fp, LOCK_EX)) {
            if ($fp !== false) {
                fclose($fp);
            }
            return ['error' => 'Failed to lock lobby settings', 'status' => 500];
        }

        $changed = false;
        try {
            $json = stream_get_contents($fp);
            $data = is_string($json) && $json !== '' ? json_decode($json, true) : null;
            $revision = is_array($data) && is_int($data['revision'] ?? null) && $data['revision'] > 0 ? $data['revision'] : 0;
            $values = LobbySettings::normalize(is_array($data) && is_array($data['values'] ?? null) ? $data['values'] : []);

            $next = LobbySettings::applyPatch($values, $patch);
            if ($next === null) {
                return ['error' => 'No valid setting in patch', 'status' => 400];
            }
            if ($next !== $values) {
                $changed = true;
                $revision++;
                $values = $next;
                ftruncate($fp, 0);
                rewind($fp);
                fwrite($fp, json_encode(['revision' => $revision, 'values' => $values], JSON_PRETTY_PRINT));
                fflush($fp);
            }
        } finally {
            flock($fp, LOCK_UN);
            fclose($fp);
        }

        $snapshot = ['lobbyId' => $lobbyId, 'revision' => $revision, 'values' => $values];
        if ($changed) {
            $lobby->addMessage('lobby_settings_changed', $snapshot);
            $this->persistLobby($lobby);
        }
        return $snapshot;
    }

    /**
     * Carries the values that differ from the defaults to a new lobby for the same party (revision 1).
     * Nothing is written when the source has only defaults.
     */
    public function copyLobbySettings(string $fromLobbyId, string $toLobbyId): void
    {
        $values = $this->getLobbySettings($fromLobbyId)['values'];
        if ($values === LobbySettings::DEFAULTS) {
            return;
        }
        $path = $this->lobbySettingsPath($toLobbyId);
        if ($path === null) {
            return;
        }
        file_put_contents(
            $path,
            json_encode(['revision' => 1, 'values' => LobbySettings::normalize($values)], JSON_PRETTY_PRINT),
            LOCK_EX
        );
    }

    /**
     * Applies browser-remembered defaults (the sticky settings) to a brand-new lobby as revision 1.
     * An invalid patch, or one that changes nothing, is ignored. Call before copyLobbySettings so a copy wins.
     *
     * @param array<string, mixed> $patch
     */
    public function applyInitialLobbySettings(string $lobbyId, array $patch): void
    {
        $next = LobbySettings::applyPatch(LobbySettings::DEFAULTS, $patch);
        if ($next === null || $next === LobbySettings::DEFAULTS) {
            return;
        }
        $path = $this->lobbySettingsPath($lobbyId);
        if ($path === null) {
            return;
        }
        file_put_contents(
            $path,
            json_encode(['revision' => 1, 'values' => $next], JSON_PRETTY_PRINT),
            LOCK_EX
        );
    }

    /**
     * Persist lobby to shared storage (used for getLobby when not in memory)
     */
    public function persistLobby(Lobby $lobby): void
    {
        $payload = json_encode($lobby->toArrayForStorage(), JSON_PRETTY_PRINT);
        $lobbyDir = $this->lobbyDir($lobby->getId());

        file_put_contents($lobbyDir . '/lobby_state.json', $payload);
    }

    /**
     * Load a lobby from shared storage (e.g. lobby created in another request)
     */
    private function loadLobbyFromStorage(string $lobbyId): ?Lobby
    {
        $path = $this->getStoragePath() . '/' . $lobbyId . '/lobby_state.json';
        if (!is_file($path)) {
            return null;
        }

        $json = file_get_contents($path);
        if ($json === false || $json === '') {
            return null;
        }

        $data = json_decode($json, true);
        if (!is_array($data)) {
            return null;
        }

        $lobby = Lobby::fromArray($data);
        $this->lobbies[$lobbyId] = $lobby;
        return $lobby;
    }

    /** True when `$gameId` is the lobby's active in-game session id (HTTP guard). */
    public function lobbyActiveGameMatches(string $lobbyId, string $gameId): bool
    {
        $lobby = $this->getLobby($lobbyId);
        return $lobby !== null && $lobby->getGameId() === $gameId;
    }

    public function isBattleRouteForActiveGame(string $lobbyId, string $gameId): bool
    {
        $lobby = $this->getLobby($lobbyId);
        return $lobby !== null
            && $lobby->getLobbyState() === 'in_game'
            && $lobby->getGameId() === $gameId;
    }

    /**
     * @param array<string, mixed> $checkpoint
     */
    private function checkpointEngineStateLooksUsable(array $checkpoint): bool
    {
        $state = $checkpoint['state'] ?? null;
        if (!is_array($state)) {
            return false;
        }
        $units = $state['units'] ?? null;

        return is_array($units) && count($units) > 0;
    }

    /**
     * Build lobby `game` payload from one checkpoint file plus phase metadata from game_<id>.json.
     *
     * @param array<string, mixed> $checkpoint
     * @return array<string, mixed>
     */
    private function mergeCheckpointPayloadWithLobbyMeta(string $lobbyId, string $gameId, array $checkpoint, int $filenameTick): array
    {
        $basePath = $this->getStoragePath() . '/' . $lobbyId;
        $state = $checkpoint['state'] ?? [];
        if (!is_array($state)) {
            $state = [];
        }
        $synchash = $checkpoint['synchash'] ?? null;
        $result = array_merge($state, [
            'gameTick' => $checkpoint['gameTick'] ?? $filenameTick,
            'orders' => $checkpoint['orders'] ?? [],
            'synchash' => $synchash,
        ]);
        // Merge phase metadata from main game file (checkpoints only have engine state)
        $basePathFile = $basePath . '/game_' . $gameId . '.json';
        if (is_file($basePathFile)) {
            $baseData = json_decode((string) file_get_contents($basePathFile), true);
            if (is_array($baseData)) {
                            foreach ([
                                'gamePhase', 'game_phase', 'selectedMissionId', 'selected_mission_id',
                                'characterSelections', 'character_selections', 'characterPortraitIds',
                                'character_portrait_ids', 'characterDisplayNames', 'character_display_names',
                                'characterSelectReadyPlayerIds', 'character_select_ready_player_ids',
                                'playerStoryChoices', 'playerEquippedItems', 'storyReadyPlayerIds',
                                'groupVoteVotes', 'groupVoteApplied',
                                'questDefId', 'questRunId', 'questSlotIndex', 'questRunSeed',
                                'questResolvedSlots', 'requiredPlayers', 'questPrepLoadoutsByPlayer',
                                'questAbilityLoadoutsByCharacterId', 'missionPrepLoadoutsByPlayer',
                                'nextLobbyId', 'battleSeed', 'battleRules', 'storyGrantedEquipment', 'storyGrantsApplied',
                                'battleRestartCount',
                            ] as $key) {
                    if (array_key_exists($key, $baseData) && $baseData[$key] !== null) {
                        $result[$key] = $baseData[$key];
                    }
                }
                // Also merge dotted keys like characterSelections.1
                foreach (array_keys($baseData) as $key) {
                    if (strpos($key, 'characterSelections.') === 0 || strpos($key, 'character_selections.') === 0
                        || strpos($key, 'characterPortraitIds.') === 0 || strpos($key, 'character_portrait_ids.') === 0) {
                        $result[$key] = $baseData[$key];
                    }
                }
            }
        }

        return $this->mergePlayerEquipmentIntoState($result);
    }

    /**
     * Load game state from storage (for inclusion in lobby state response when in game).
     * Returns the most recent usable checkpoint snapshot if any exist, otherwise falls back to game_<gameId>.json.
     */
    public function getGameStateData(string $lobbyId, string $gameId): ?array
    {
        $basePath = $this->getStoragePath() . '/' . $lobbyId;
        $storage = new BattleStorage();
        $snap = $storage->getSnapshotAtOrBefore($lobbyId, $gameId, null);
        if (is_array($snap)) {
            $tick = (int) ($snap['tick'] ?? 0);
            $state = $snap['state'] ?? null;
            if (is_array($state) && $this->checkpointEngineStateLooksUsable(['state' => $state])) {
                $checkpoint = [
                    'state' => $state,
                    'gameTick' => $tick,
                    'orders' => $state['pendingOrders'] ?? [],
                    'synchash' => $snap['synchash'] ?? ($state['synchash'] ?? null),
                ];
                return $this->mergeCheckpointPayloadWithLobbyMeta($lobbyId, $gameId, $checkpoint, $tick);
            }
        }

        // Fall back to mission payload file (no battle snapshots yet)
        $path = $basePath . '/game_' . $gameId . '.json';
        if (!is_file($path)) {
            return null;
        }
        $json = file_get_contents($path);
        $data = json_decode($json, true);
        if (!is_array($data)) {
            return null;
        }
        return $this->mergePlayerEquipmentIntoState($data);
    }

    /**
     * Merge each selected character's equipment into state as playerEquipmentByPlayer.
     *
     * Equipment comes from the character, or from the active quest snapshot
     * (activeQuestRuns[runId].questCharacter.equipment) when this lobby's questRunId matches the
     * character's active run (equipment is frozen for the whole quest). Research never
     * grants equipment, so no research-derived swaps are applied here.
     *
     * This also layers in any story-granted equipment from storyGrantedEquipment so that
     * mission/story effects that equip items are reflected in the derived map.
     */
    private function mergePlayerEquipmentIntoState(array $state): array
    {
        $selections = $state['characterSelections'] ?? $state['character_selections'] ?? null;
        if (!is_array($selections) || $selections === []) {
            return $state;
        }
        $characterManager = CharacterManager::getInstance();
        $byPlayer = [];
        $researchByPlayer = [];
        $researchLevelsByPlayer = [];
        $hungerDeltaByPlayer = [];
        $hungerStartFractionByPlayer = [];
        $knowledgeKeysByPlayer = [];
        $temporaryBuffsByPlayer = [];
        $accountService = null;
        foreach ($selections as $playerId => $characterId) {
            $playerId = is_int($playerId) ? (string) $playerId : $playerId;
            if (!is_string($playerId) || !is_string($characterId)) {
                continue;
            }
            $character = $characterManager->getCharacter($characterId);
            if ($character !== null) {
                $equipment = $character->getEquipment();

                // Equipment is frozen for a quest: while this lobby is on the character's active quest run,
                // use the quest snapshot rather than the (possibly since-edited) base character.
                $lobbyRunId = $state['questRunId'] ?? null;
                $run = is_string($lobbyRunId) && $lobbyRunId !== ''
                    ? $character->getActiveQuestRun($lobbyRunId)
                    : null;
                if (is_array($run)
                    && is_string($lobbyRunId) && $lobbyRunId !== ''
                    && isset($run['questCharacter']['equipment'])
                    && is_array($run['questCharacter']['equipment'])
                ) {
                    $equipment = array_values(array_filter(
                        $run['questCharacter']['equipment'],
                        static fn ($id): bool => is_string($id) && $id !== ''
                    ));
                }

                // Quest Rewards: stat buffs held by this lobby's quest run.
                $buffs = is_array($run) ? ($run['questCharacter']['temporaryBuffs'] ?? null) : null;
                if (is_array($buffs) && $buffs !== []) {
                    $temporaryBuffsByPlayer[$playerId] = array_values($buffs);
                }

                // Research never grants equipment (core swaps are applied client-side in the loadout resolver).
                $trees = $character->getResearchTrees();
                $researchByPlayer[$playerId] = is_array($trees) ? $trees : [];
                $levels = $character->getResearchNodeLevels();
                $researchLevelsByPlayer[$playerId] = is_array($levels) ? $levels : [];
                $hungerDeltaByPlayer[$playerId] = $character->getHungerDelta();
                $hungerStartFractionByPlayer[$playerId] = $character->getStartingHungerFraction();

                $byPlayer[$playerId] = $equipment;

                // Account knowledge the engine reads (e.g. Reactions), from the character's owner.
                $accountService ??= new AccountService(new \App\Storage\FlatFilePlayerAccountStorage());
                $owner = $accountService->getAccountById($character->getOwnerAccountId());
                if ($owner !== null) {
                    $engineKeys = BattleKnowledge::engineKeysFrom($owner->getKnowledge());
                    if ($engineKeys !== []) {
                        $knowledgeKeysByPlayer[$playerId] = $engineKeys;
                    }
                }
            }
        }

        // Apply story-granted equipment (e.g. deterministic pre-mission grants).
        $granted = $state['storyGrantedEquipment'] ?? [];
        if (is_array($granted) && $granted !== []) {
            foreach ($granted as $playerId => $items) {
                if (!is_array($items)) {
                    continue;
                }
                $playerKey = is_int($playerId) ? (string) $playerId : $playerId;
                if (!isset($byPlayer[$playerKey])) {
                    $byPlayer[$playerKey] = [];
                }
                foreach ($items as $itemId) {
                    if (!is_string($itemId) || $itemId === '') {
                        continue;
                    }
                    if (!in_array($itemId, $byPlayer[$playerKey], true)) {
                        $byPlayer[$playerKey][] = $itemId;
                    }
                }
            }
        }

        if ($byPlayer !== []) {
            $state['playerEquipmentByPlayer'] = $byPlayer;
        }
        if ($researchByPlayer !== []) {
            $state['playerResearchTreesByPlayer'] = $researchByPlayer;
        }
        if ($researchLevelsByPlayer !== []) {
            $state['playerResearchNodeLevelsByPlayer'] = $researchLevelsByPlayer;
        }
        if ($hungerDeltaByPlayer !== []) {
            $state['playerHungerDeltaByPlayer'] = $hungerDeltaByPlayer;
        }
        if ($hungerStartFractionByPlayer !== []) {
            $state['playerHungerStartFractionByPlayer'] = $hungerStartFractionByPlayer;
        }
        // Derived from the run on every read, so a finished quest's buffs never linger.
        unset($state['playerTemporaryBuffsByPlayer']);
        if ($temporaryBuffsByPlayer !== []) {
            $state['playerTemporaryBuffsByPlayer'] = $temporaryBuffsByPlayer;
        }
        if ($knowledgeKeysByPlayer !== []) {
            $state['playerKnowledgeKeysByPlayer'] = $knowledgeKeysByPlayer;
        }
        return $state;
    }

    /**
     * Update game state. The host may merge any fields. Any member may merge only
     * their own prep-loadout entry (marking ready and picking abilities is not a
     * host-only lobby edit).
     */
    public function updateGameState(string $lobbyId, string $gameId, string $playerId, array $updates): bool
    {
        $lobby = $this->getLobby($lobbyId);
        if ($lobby === null) {
            return false;
        }
        $player = $lobby->getPlayer($playerId);
        if ($player === null) {
            return false;
        }
        if ($lobby->getGameId() !== $gameId) {
            return false;
        }

        $currentState = $this->readMissionGamePayload($lobbyId, $gameId);
        if ($currentState === null) {
            return false;
        }

        if (!$player->isHost()) {
            $patched = $this->mergePlayerOwnedGameState($playerId, $currentState, $updates);
            if ($patched === null) {
                return false;
            }
            $this->persistGameState($lobbyId, $gameId, $patched);
            return true;
        }

        $newState = array_merge($currentState, $updates);
        $this->touchLastUsedWhenMissionStarts($currentState, $newState);

        // Seed deterministic battleSeed the first time the lobby leaves character_select
        // (entering pre_mission_story, battle, post_mission_story, etc.). Idempotent: re-entries
        // keep the same seed so all peers share it for deterministic init.
        $mergedPhase = $newState['gamePhase'] ?? $newState['game_phase'] ?? '';
        if ($mergedPhase !== '' && $mergedPhase !== 'character_select') {
            $this->ensureBattleSeed($newState);
            $this->ensureBattleRules($newState, $lobbyId);
        }

        $this->persistGameState($lobbyId, $gameId, $newState);
        return true;
    }

    /**
     * Merge a non-host patch that only touches that player's prep loadout.
     * Returns null when the patch includes anything else (host-only).
     *
     * @param array<string, mixed> $currentState
     * @param array<string, mixed> $updates
     * @return array<string, mixed>|null
     */
    private function mergePlayerOwnedGameState(string $playerId, array $currentState, array $updates): ?array
    {
        if ($updates === []) {
            return null;
        }
        foreach (array_keys($updates) as $key) {
            if (!in_array($key, self::PLAYER_OWNED_GAME_STATE_KEYS, true)) {
                return null;
            }
        }

        $merged = $currentState;
        $wrote = false;
        foreach (self::PLAYER_OWNED_GAME_STATE_KEYS as $key) {
            if (!array_key_exists($key, $updates) || !is_array($updates[$key])) {
                continue;
            }
            $existing = $merged[$key] ?? [];
            if (!is_array($existing)) {
                $existing = [];
            }
            if ($key === 'questAbilityLoadoutsByCharacterId') {
                $selections = $merged['characterSelections'] ?? $merged['character_selections'] ?? [];
                $characterId = is_array($selections) ? ($selections[$playerId] ?? null) : null;
                if (!is_string($characterId) || $characterId === '' || !array_key_exists($characterId, $updates[$key])) {
                    continue;
                }
                $existing[$characterId] = $this->sanitizeAbilityIdList($updates[$key][$characterId]);
            } else {
                if (!array_key_exists($playerId, $updates[$key])) {
                    continue;
                }
                $existing[$playerId] = $this->sanitizeAbilityIdList($updates[$key][$playerId]);
            }
            $merged[$key] = $existing;
            $wrote = true;
        }

        return $wrote ? $merged : null;
    }

    /**
     * @return list<string>
     */
    private function sanitizeAbilityIdList(mixed $value): array
    {
        if (!is_array($value)) {
            return [];
        }
        $out = [];
        foreach ($value as $id) {
            if (!is_string($id) || $id === '') {
                continue;
            }
            $out[] = $id;
            if (count($out) >= self::MAX_PREP_LOADOUT_IDS) {
                break;
            }
        }
        return $out;
    }

    /**
     * True when a character-selection value is not a real character id (spectator, NPC control, or empty).
     * Matches frontend {@see isControlEnemy} / SPECTATOR_ID encoding.
     */
    private function isNonCharacterSelection(?string $sel): bool
    {
        if ($sel === null || $sel === '') {
            return true;
        }
        if ($sel === 'spectator' || $sel === 'control_enemy_alpha_wolf') {
            return true;
        }
        return strpos($sel, 'control_enemy:') === 0;
    }

    /**
     * When leaving character select into an active mission phase, set each selected hero's persisted {@see Character::getLastUsed()} timestamp.
     */
    private function touchLastUsedWhenMissionStarts(array $previousState, array $mergedState): void
    {
        $prevPhase = $previousState['gamePhase'] ?? $previousState['game_phase'] ?? '';
        $newPhase = $mergedState['gamePhase'] ?? $mergedState['game_phase'] ?? '';
        if ($prevPhase !== 'character_select') {
            return;
        }
        /** @var list<string> $missionStartedPhases */
        $missionStartedPhases = ['pre_mission_story', 'battle', 'post_mission_story'];
        if (!in_array($newPhase, $missionStartedPhases, true)) {
            return;
        }

        $selections = $mergedState['characterSelections'] ?? $mergedState['character_selections'] ?? [];
        if (!is_array($selections) || $selections === []) {
            return;
        }

        $ts = time();
        $characterManager = CharacterManager::getInstance();
        foreach ($selections as $characterId) {
            if (!is_string($characterId) || $this->isNonCharacterSelection($characterId)) {
                continue;
            }
            if ($characterManager->getCharacter($characterId) !== null) {
                $characterManager->updateCharacter($characterId, ['lastUsed' => $ts]);
            }
        }
    }

    /**
     * Mark a player as ready during character select (any player). Adds playerId to characterSelectReadyPlayerIds.
     */
    public function addCharacterSelectReadyPlayer(string $lobbyId, string $gameId, string $playerId): bool
    {
        $lobby = $this->getLobby($lobbyId);
        if ($lobby === null || $lobby->getPlayer($playerId) === null) {
            return false;
        }
        if ($lobby->getGameId() !== $gameId) {
            return false;
        }
        $currentState = $this->readMissionGamePayload($lobbyId, $gameId);
        if ($currentState === null) {
            return false;
        }
        $ready = $currentState['characterSelectReadyPlayerIds'] ?? $currentState['character_select_ready_player_ids'] ?? [];
        if (!is_array($ready)) {
            $ready = [];
        }
        if (in_array($playerId, $ready, true)) {
            return true;
        }
        $ready[] = $playerId;
        $currentState['characterSelectReadyPlayerIds'] = array_values($ready);
        $this->persistGameState($lobbyId, $gameId, $currentState);
        return true;
    }

    /**
     * Apply a story choice (any player). Merges choice into game state.
     * If itemId is provided, also equips that item on the player's selected character (and removes replaceItemIds).
     * If actionType is grant_research_to_player and treeId/nodeId are provided, grants that research node on the selected character idempotently.
     * For backward compatibility, research is also granted when treeId/nodeId are provided and actionType is omitted.
     * If prepLoadoutPrimaryIds is provided, fills that player's frozen prep loadout (empty slots after a research grant).
     *
     * @param list<string> $replaceItemIds Item IDs to unequip when equipping itemId (e.g. same-slot items)
     * @param list<string> $prepLoadoutPrimaryIds Primary ability ids after filling empty slots
     */
    public function applyStoryChoice(
        string $lobbyId,
        string $gameId,
        string $playerId,
        string $choiceId,
        string $optionId,
        ?string $itemId = null,
        array $replaceItemIds = [],
        ?string $actionType = null,
        ?string $treeId = null,
        ?string $nodeId = null,
        array $prepLoadoutPrimaryIds = [],
        ?int $setTreeLevel = null
    ): bool {
        $lobby = $this->getLobby($lobbyId);
        if ($lobby === null) {
            return false;
        }
        if ($lobby->getPlayer($playerId) === null) {
            return false;
        }
        if ($lobby->getGameId() !== $gameId) {
            return false;
        }

        $currentState = $this->readMissionGamePayload($lobbyId, $gameId);
        if ($currentState === null) {
            return false;
        }

        $selections = $currentState['characterSelections'] ?? $currentState['character_selections'] ?? [];
        $characterId = is_array($selections) ? ($selections[$playerId] ?? null) : null;
        if (!is_string($characterId)) {
            $characterId = null;
        }
        $nonCharacter = $this->isNonCharacterSelection($characterId);

        // Non-character selections (spectator / NPC control): record the choice but never mutate a character.
        if ($actionType === 'grant_research_to_player' && !$nonCharacter) {
            if ($characterId === null || $characterId === '') {
                return false;
            }
            if (CharacterManager::getInstance()->getCharacter($characterId) === null) {
                return false;
            }
        }

        $choices = $currentState['playerStoryChoices'] ?? [];
        if (!isset($choices[$playerId]) || !is_array($choices[$playerId])) {
            $choices[$playerId] = [];
        }
        $choices[$playerId][$choiceId] = $optionId;
        $currentState['playerStoryChoices'] = $choices;

        if ($nonCharacter) {
            $this->persistGameState($lobbyId, $gameId, $currentState);
            return true;
        }

        if ($itemId !== null && $itemId !== '') {
            if ($characterId !== null && $characterId !== '') {
                $questRunId = $currentState['questRunId'] ?? null;
                $questRunId = is_string($questRunId) && $questRunId !== '' ? $questRunId : null;
                CharacterManager::getInstance()->equipItem($characterId, $itemId, $replaceItemIds, $questRunId);
                // Invariant: an equipped story item is always unlocked on the campaign.
                CampaignManager::getInstance()->unlockItemsForCharacter($characterId, [$itemId]);
            }
        }

        if ($actionType !== null && $actionType !== 'equip_item' && $actionType !== 'grant_research_to_player') {
            return false;
        }

        if ($treeId !== null && $nodeId !== null) {
            $treeId = trim($treeId);
            $nodeId = trim($nodeId);
        }

        $shouldGrantResearch = $treeId !== null
            && $nodeId !== null
            && $treeId !== ''
            && $nodeId !== ''
            && ($actionType === null || $actionType === 'grant_research_to_player');

        if ($actionType === 'grant_research_to_player' && !$shouldGrantResearch) {
            return false;
        }

        if ($shouldGrantResearch) {
            $selections = $currentState['characterSelections'] ?? $currentState['character_selections'] ?? [];
            $characterId = is_array($selections) ? ($selections[$playerId] ?? null) : null;
            if (is_string($characterId) && $characterId !== '') {
                $this->grantQuestResearchToCharacter($characterId, $treeId, $nodeId, $setTreeLevel);
            }
        }

        if (!is_string($characterId) || $characterId === '') {
            $characterId = null;
        }
        $this->applyPrepLoadoutPrimaryIdsToState($currentState, $playerId, $characterId, $prepLoadoutPrimaryIds);

        $this->persistGameState($lobbyId, $gameId, $currentState);
        return true;
    }

    /**
     * @param list<string> $prepLoadoutPrimaryIds
     * @return list<string>
     */
    private function normalizePrepLoadoutPrimaryIds(array $prepLoadoutPrimaryIds): array
    {
        $out = [];
        foreach ($prepLoadoutPrimaryIds as $id) {
            if (!is_string($id)) {
                continue;
            }
            $id = trim($id);
            if ($id === '' || in_array($id, $out, true)) {
                continue;
            }
            $out[] = $id;
            if (count($out) >= self::MAX_PREP_LOADOUT_IDS) {
                break;
            }
        }
        return $out;
    }

    /**
     * Persist a research-grant fill of empty prep slots onto lobby loadout maps and the character sheet.
     *
     * @param list<string> $prepLoadoutPrimaryIds
     */
    private function applyPrepLoadoutPrimaryIdsToState(
        array &$currentState,
        string $playerId,
        ?string $characterId,
        array $prepLoadoutPrimaryIds
    ): void {
        $ids = $this->normalizePrepLoadoutPrimaryIds($prepLoadoutPrimaryIds);
        if ($ids === []) {
            return;
        }

        $questByPlayer = $currentState['questPrepLoadoutsByPlayer'] ?? [];
        $questByCharacter = $currentState['questAbilityLoadoutsByCharacterId'] ?? [];
        $hasQuestLoadout = (is_array($questByPlayer) && isset($questByPlayer[$playerId]))
            || (
                $characterId !== null
                && $characterId !== ''
                && is_array($questByCharacter)
                && isset($questByCharacter[$characterId])
            );

        if ($hasQuestLoadout) {
            if (!is_array($questByPlayer)) {
                $questByPlayer = [];
            }
            $questByPlayer[$playerId] = $ids;
            $currentState['questPrepLoadoutsByPlayer'] = $questByPlayer;
            if ($characterId !== null && $characterId !== '') {
                if (!is_array($questByCharacter)) {
                    $questByCharacter = [];
                }
                $questByCharacter[$characterId] = $ids;
                $currentState['questAbilityLoadoutsByCharacterId'] = $questByCharacter;
            }
        } else {
            $missionByPlayer = $currentState['missionPrepLoadoutsByPlayer'] ?? [];
            if (!is_array($missionByPlayer)) {
                $missionByPlayer = [];
            }
            $missionByPlayer[$playerId] = $ids;
            $currentState['missionPrepLoadoutsByPlayer'] = $missionByPlayer;
        }

        if ($characterId === null || $characterId === '') {
            return;
        }
        $characterManager = CharacterManager::getInstance();
        $character = $characterManager->getCharacter($characterId);
        if ($character === null) {
            return;
        }
        if ($hasQuestLoadout) {
            $lobbyRunId = $currentState['questRunId'] ?? null;
            $run = is_string($lobbyRunId) && $lobbyRunId !== ''
                ? $character->getActiveQuestRun($lobbyRunId)
                : null;
            if (is_array($run) && isset($run['questCharacter']) && is_array($run['questCharacter'])) {
                $status = $run['status'] ?? '';
                if ($status === 'active' || $status === 'prep') {
                    $run['questCharacter']['selectedAbilityIds'] = $ids;
                    $characterManager->updateCharacter($characterId, ['upsertActiveQuestRun' => $run]);
                }
            }
            return;
        }
        $characterManager->updateCharacter($characterId, ['lastMissionAbilityIds' => $ids]);
    }

    /**
     * Apply a deterministic "grant equipment to one random player" story effect.
     *
     * The randomness is serialized by deriving a seed from lobbyId, gameId, missionId,
     * phraseIndex, and optional seedSuffix so that all servers/clients agree.
     */
    public function applyStoryGrantEquipmentRandom(
        string $lobbyId,
        string $gameId,
        string $missionId,
        int $phraseIndex,
        string $itemId,
        ?string $seedSuffix = null,
    ): bool {
        $lobby = $this->getLobby($lobbyId);
        if ($lobby === null) {
            return false;
        }
        if ($lobby->getGameId() !== $gameId) {
            return false;
        }

        $currentState = $this->readMissionGamePayload($lobbyId, $gameId);
        if ($currentState === null) {
            return false;
        }

        // Idempotency: only apply once per mission/phraseIndex.
        $applied = $currentState['storyGrantsApplied'] ?? [];
        if (!is_array($applied)) {
            $applied = [];
        }
        if (!isset($applied[$missionId]) || !is_array($applied[$missionId])) {
            $applied[$missionId] = [];
        }
        if (!empty($applied[$missionId][$phraseIndex])) {
            return true;
        }

        $selections = $currentState['characterSelections'] ?? $currentState['character_selections'] ?? [];
        if (!is_array($selections) || $selections === []) {
            return false;
        }

        // Build a stable, sorted list of player IDs.
        $playerIds = [];
        foreach ($selections as $pid => $_) {
            $playerIds[] = is_int($pid) ? (string) $pid : $pid;
        }
        $playerIds = array_values(array_filter($playerIds, static fn ($v): bool => is_string($v) && $v !== ''));
        if ($playerIds === []) {
            return false;
        }
        sort($playerIds, SORT_STRING);

        // Deterministic "random" index based on a hash.
        $seedParts = [$lobbyId, $gameId, $missionId, (string) $phraseIndex, $itemId];
        if ($seedSuffix !== null && $seedSuffix !== '') {
            $seedParts[] = $seedSuffix;
        }
        $hash = crc32(implode('|', $seedParts));
        $index = (int) ($hash % count($playerIds));
        $targetPlayerId = $playerIds[$index] ?? null;
        if (!is_string($targetPlayerId) || $targetPlayerId === '') {
            return false;
        }

        // Record the grant in storyGrantedEquipment so it can be merged into equipment.
        $granted = $currentState['storyGrantedEquipment'] ?? [];
        if (!is_array($granted)) {
            $granted = [];
        }
        if (!isset($granted[$targetPlayerId]) || !is_array($granted[$targetPlayerId])) {
            $granted[$targetPlayerId] = [];
        }
        if (!in_array($itemId, $granted[$targetPlayerId], true)) {
            $granted[$targetPlayerId][] = $itemId;
        }
        $currentState['storyGrantedEquipment'] = $granted;

        // Invariant: a granted story item is always unlocked on the campaign.
        $targetCharacterId = $selections[$targetPlayerId] ?? null;
        if (is_string($targetCharacterId) && $targetCharacterId !== '' && !$this->isNonCharacterSelection($targetCharacterId)) {
            CampaignManager::getInstance()->unlockItemsForCharacter($targetCharacterId, [$itemId]);
        }

        $applied[$missionId][$phraseIndex] = true;
        $currentState['storyGrantsApplied'] = $applied;

        $this->persistGameState($lobbyId, $gameId, $currentState);
        return true;
    }

    /**
     * Mark a player as ready at the end of pre-mission story (any player). Merges into game state.
     */
    public function applyStoryReady(string $lobbyId, string $gameId, string $playerId): bool
    {
        $lobby = $this->getLobby($lobbyId);
        if ($lobby === null) {
            return false;
        }
        if ($lobby->getPlayer($playerId) === null) {
            return false;
        }
        if ($lobby->getGameId() !== $gameId) {
            return false;
        }

        $currentState = $this->readMissionGamePayload($lobbyId, $gameId);
        if ($currentState === null) {
            return false;
        }

        $ready = $currentState['storyReadyPlayerIds'] ?? [];
        if (!is_array($ready)) {
            $ready = [];
        }
        if (!in_array($playerId, $ready, true)) {
            $ready[] = $playerId;
            $currentState['storyReadyPlayerIds'] = $ready;
            $this->persistGameState($lobbyId, $gameId, $currentState);
        }
        return true;
    }

    /**
     * Record a player's vote for a group vote (any player).
     */
    public function applyStoryGroupVote(
        string $lobbyId,
        string $gameId,
        string $playerId,
        string $voteId,
        int $phraseIndex,
        string $optionId
    ): bool {
        $lobby = $this->getLobby($lobbyId);
        if ($lobby === null || $lobby->getPlayer($playerId) === null || $lobby->getGameId() !== $gameId) {
            return false;
        }

        $currentState = $this->readMissionGamePayload($lobbyId, $gameId);
        if ($currentState === null) {
            return false;
        }

        $votes = $currentState['groupVoteVotes'] ?? [];
        if (!is_array($votes)) {
            $votes = [];
        }
        if (!isset($votes[$voteId]) || !is_array($votes[$voteId])) {
            $votes[$voteId] = [];
        }
        $votes[$voteId][$playerId] = $optionId;
        $currentState['groupVoteVotes'] = $votes;
        $this->persistGameState($lobbyId, $gameId, $currentState);
        return true;
    }

    /**
     * Resolve a group vote and apply the effect (host only). All players must have voted.
     * Winner = majority; on tie, deterministic (serialized) choice from tied options.
     *
     * @param array{type: string, itemId?: string} $effect e.g. ['type' => 'grant_item_to_player', 'itemId' => '005']
     */
    public function applyStoryGroupVoteApply(
        string $lobbyId,
        string $gameId,
        string $playerId,
        string $voteId,
        int $phraseIndex,
        array $effect
    ): bool {
        $lobby = $this->getLobby($lobbyId);
        if ($lobby === null || !$lobby->getPlayer($playerId)?->isHost() || $lobby->getGameId() !== $gameId) {
            return false;
        }

        $currentState = $this->readMissionGamePayload($lobbyId, $gameId);
        if ($currentState === null) {
            return false;
        }

        $applied = $currentState['groupVoteApplied'] ?? [];
        if (!is_array($applied)) {
            $applied = [];
        }
        if (!empty($applied[$voteId])) {
            return true;
        }

        $selections = $currentState['characterSelections'] ?? $currentState['character_selections'] ?? [];
        if (!is_array($selections) || $selections === []) {
            return false;
        }
        $allPlayerIds = [];
        foreach ($selections as $selectionPlayerId => $characterId) {
            $normalizedPlayerId = is_int($selectionPlayerId) ? (string) $selectionPlayerId : $selectionPlayerId;
            if (!is_string($normalizedPlayerId) || $normalizedPlayerId === '') {
                continue;
            }
            // Spectators do not vote in group votes; host/client UI only gates on active players.
            if ($characterId === 'spectator') {
                continue;
            }
            $allPlayerIds[] = $normalizedPlayerId;
        }
        if ($allPlayerIds === []) {
            return false;
        }

        $votes = $currentState['groupVoteVotes'][$voteId] ?? [];
        if (!is_array($votes)) {
            $votes = [];
        }
        foreach ($allPlayerIds as $pid) {
            if (!isset($votes[$pid]) || !is_string($votes[$pid]) || $votes[$pid] === '') {
                return false;
            }
        }

        $counts = [];
        foreach ($votes as $optionId) {
            $counts[$optionId] = ($counts[$optionId] ?? 0) + 1;
        }
        $maxCount = $counts !== [] ? max($counts) : 0;
        $tied = array_keys(array_filter($counts, static fn ($c) => $c === $maxCount));
        sort($tied, SORT_STRING);
        $winner = $tied[0] ?? null;
        if (count($tied) > 1) {
            $seed = crc32(implode('|', [$lobbyId, $gameId, $voteId]));
            $idx = (int) (abs($seed) % count($tied));
            $winner = $tied[$idx];
        }
        
        $effectType = $effect['type'] ?? '';
        if ($effectType === 'grant_item_to_player' && isset($effect['itemId']) && is_string($effect['itemId']) && $effect['itemId'] !== '') {
            $granted = $currentState['storyGrantedEquipment'] ?? [];
            if (!is_array($granted)) {
                $granted = [];
            }
            if (!isset($granted[$winner]) || !is_array($granted[$winner])) {
                $granted[$winner] = [];
            }
            if (!in_array($effect['itemId'], $granted[$winner], true)) {
                $granted[$winner][] = $effect['itemId'];
            }
            $currentState['storyGrantedEquipment'] = $granted;

            $characterId = $selections[$winner] ?? null;
            if (is_string($characterId) && $characterId !== '') {
                $questRunId = $currentState['questRunId'] ?? null;
                $questRunId = is_string($questRunId) && $questRunId !== '' ? $questRunId : null;
                CharacterManager::getInstance()->equipItem($characterId, $effect['itemId'], [], $questRunId);
                CampaignManager::getInstance()->unlockItemsForCharacter($characterId, [$effect['itemId']]);
            }
        }

        if ($effectType === 'grant_research_to_player'
            && isset($effect['treeId'], $effect['nodeId'])
            && is_string($effect['treeId']) && $effect['treeId'] !== ''
            && is_string($effect['nodeId']) && $effect['nodeId'] !== ''
        ) {
            $characterId = $selections[$winner] ?? null;
            if (is_string($characterId) && $characterId !== '') {
                $this->grantQuestResearchToCharacter($characterId, $effect['treeId'], $effect['nodeId']);
            }
        }

        $applied[$voteId] = true;
        $currentState['groupVoteApplied'] = $applied;
        $this->persistGameState($lobbyId, $gameId, $currentState);
        return true;
    }

    private function grantQuestResearchToCharacter(
        string $characterId,
        string $treeId,
        string $nodeId,
        ?int $setTreeLevel = null
    ): void {
        $characterManager = CharacterManager::getInstance();
        $character = $characterManager->getCharacter($characterId);
        if ($character === null) {
            return;
        }
        $added = $character->addResearchLevel($treeId, $nodeId, Character::RESEARCH_SOURCE_QUEST_REWARD, 1);
        if ($setTreeLevel !== null) {
            $character->raiseResearchTreeLevel($treeId, $setTreeLevel);
        }
        if (!$added && $setTreeLevel === null) {
            return;
        }
        $characterManager->updateCharacter($characterId, [
            'researchTrees' => $character->getResearchTrees(),
            'researchNodeLevels' => $character->getResearchNodeLevels(),
            'researchSources' => $character->getResearchSources(),
            'researchTreeLevels' => $character->getResearchTreeLevels(),
        ]);
    }

    /**
     * Get statistics
     */
    public function getStats(): array
    {
        $totalPlayers = 0;
        foreach ($this->lobbies as $lobby) {
            $totalPlayers += $lobby->getPlayerCount();
        }
        return [
            'totalLobbies' => count($this->lobbies),
            'totalPlayers' => $totalPlayers,
        ];
    }
}
