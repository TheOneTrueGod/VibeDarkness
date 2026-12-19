<?php

namespace App;

/**
 * Enum defining all valid message types in the system.
 * Strongly typed for validation and IDE support.
 */
enum MessageType: string
{
    // Chat messages
    case CHAT = 'chat';
    
    // Game interaction messages
    case CLICK = 'click';
    
    // State synchronization
    case STATE_REQUEST = 'state_request';
    case STATE_RESPONSE = 'state_response';
    
    // Player lifecycle events
    case PLAYER_JOIN = 'player_join';
    case PLAYER_LEAVE = 'player_leave';
    case PLAYER_REJOIN = 'player_rejoin';
    
    // System messages
    case ERROR = 'error';
    case PING = 'ping';
    case PONG = 'pong';
    
    // Lobby events
    case LOBBY_UPDATE = 'lobby_update';
    case HOST_CHANGED = 'host_changed';
    case LOBBY_SETTINGS_CHANGED = 'lobby_settings_changed';
    
    // Minion Battles game messages
    case CHARACTER_SELECT = 'character_select';
    case CHARACTER_SELECT_READY = 'character_select_ready';
    case GAME_PHASE_CHANGED = 'game_phase_changed';
    case BATTLE_ORDERS_READY = 'battle_orders_ready';
    case STORY_CHOICE = 'story_choice';
    case STORY_READY = 'story_ready';
    case STORY_GRANT_EQUIPMENT_RANDOM = 'story_grant_equipment_random';
    case STORY_GROUP_VOTE = 'story_group_vote';
    case STORY_GROUP_VOTE_APPLY = 'story_group_vote_apply';

    /**
     * Get the required fields for each message type
     */
    public function getRequiredFields(): array
    {
        return match($this) {
            self::CHAT => ['message'],
            self::CLICK => ['x', 'y'],
            self::STATE_REQUEST => [],
            self::STATE_RESPONSE => ['players', 'clicks', 'chatHistory'],
            self::PLAYER_JOIN => ['playerId', 'playerName', 'color'],
            self::PLAYER_LEAVE => ['playerId'],
            self::PLAYER_REJOIN => ['playerId', 'playerName'],
            self::ERROR => ['message'],
            self::PING => [],
            self::PONG => [],
            self::LOBBY_UPDATE => ['players'],
            self::HOST_CHANGED => ['newHostId'],
            self::LOBBY_SETTINGS_CHANGED => ['lobbyId', 'revision', 'values'],
            self::CHARACTER_SELECT => ['playerId', 'characterId'],
            self::CHARACTER_SELECT_READY => [],
            self::GAME_PHASE_CHANGED => ['gamePhase'],
            self::BATTLE_ORDERS_READY => ['snapshotIndex'],
            self::STORY_CHOICE => ['choiceId', 'optionId'],
            self::STORY_READY => [],
            self::STORY_GRANT_EQUIPMENT_RANDOM => ['missionId', 'phraseIndex', 'itemId'],
            self::STORY_GROUP_VOTE => ['voteId', 'phraseIndex', 'optionId'],
            self::STORY_GROUP_VOTE_APPLY => ['voteId', 'phraseIndex', 'effect'],
        };
    }

    /**
     * Get optional fields for each message type
     */
    public function getOptionalFields(): array
    {
        return match($this) {
            self::CHAT => ['timestamp'],
            self::CLICK => ['timestamp'],
            self::STATE_RESPONSE => ['lobbyName'],
            self::PLAYER_JOIN => ['isHost'],
            self::STORY_CHOICE => [
                'itemId',
                'replaceItemIds',
                'actionType',
                'treeId',
                'nodeId',
                'researchTreeId',
                'researchNodeId',
                'researchRewardId',
                'setTreeLevel',
                'prepLoadoutPrimaryIds',
            ],
            default => [],
        };
    }
    
    /**
     * Check if this message type should be broadcast to all players
     */
    public function shouldBroadcast(): bool
    {
        return match($this) {
            self::CHAT, self::CLICK, self::PLAYER_JOIN, 
            self::PLAYER_LEAVE, self::PLAYER_REJOIN,
            self::LOBBY_UPDATE, self::HOST_CHANGED, self::LOBBY_SETTINGS_CHANGED,
            self::CHARACTER_SELECT, self::CHARACTER_SELECT_READY,
            self::GAME_PHASE_CHANGED,
            self::BATTLE_ORDERS_READY => true,
            default => false,
        };
    }
    
    /**
     * Check if this message type should be sent only to the host
     */
    public function isHostOnly(): bool
    {
        return match($this) {
            self::STATE_REQUEST => true,
            default => false,
        };
    }
}
