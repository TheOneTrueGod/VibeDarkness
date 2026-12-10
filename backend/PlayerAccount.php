<?php

namespace App;

use App\SaveData\ResourceRenames;

/**
 * Persistent player account with resources.
 * Keyed by auto-increment ID; name provided by user on first sign-in.
 */
class PlayerAccount
{
    public const ROLE_USER = 'user';
    public const ROLE_DM = 'dm';
    public const ROLE_ADMIN = 'admin';
    /** Sees some admin screens (Ability Test, Ideas, Bestiary, Lobby Archive). Granted by editing the account JSON. */
    public const ROLE_MANAGER = 'manager';

    /** @var list<string> */
    private const KNOWN_ROLES = [
        self::ROLE_USER,
        self::ROLE_DM,
        self::ROLE_MANAGER,
        self::ROLE_ADMIN,
    ];

    private int $id;
    private string $name;
    private string $passwordHash;
    private string $role;
    private int $fire;
    private int $water;
    private int $earth;
    private int $air;
    /** @var string[] Most recent lobby IDs (newest first), max 10 */
    private array $recentLobbies;
    /** @var string[] Campaign IDs this account belongs to */
    private array $campaignIds;
    /** @var string[] Character IDs (campaign characters) owned by this account */
    private array $characterIds;
    /** @var string[] Item IDs owned by this account. */
    private array $inventoryItemIds;
    /** @var array<string, array<string, mixed>> */
    private array $knowledge;
    /** Unix timestamp when emergency recovery expires, or null if not active */
    private ?int $emergencyRecoveryExpiresAt;

    /** Unix timestamp of the most recent sign-in or session resume, or null if never recorded */
    private ?int $lastLoginAt = null;
    /** Admin-only flag: this player is one the admins are tracking (Campaign Summary). */
    private bool $adminFavorite = false;
    /** Admin-only: the character admins track for this player (Campaign Summary). */
    private ?string $adminFavoriteCharacterId = null;
    /** @var array<string, string> Player preferences (see AccountPreferences). */
    private array $preferences = [];

    public const EMERGENCY_RECOVERY_DURATION = 600; // 10 minutes
    /** Session resumes only rewrite lastLoginAt when it is older than this, to avoid a save per page load. */
    public const LAST_LOGIN_RESUME_THROTTLE = 300;

    public function __construct(
        int $id,
        string $name,
        string $passwordHash,
        string $role,
        int $fire,
        int $water,
        int $earth,
        int $air,
        array $recentLobbies = [],
        array $campaignIds = [],
        array $characterIds = [],
        array $inventoryItemIds = [],
        array $knowledge = [],
        ?int $emergencyRecoveryExpiresAt = null
    ) {
        $this->id = $id;
        $this->name = $name;
        $this->passwordHash = $passwordHash;
        $this->role = in_array($role, self::KNOWN_ROLES, true) ? $role : self::ROLE_USER;
        $this->fire = $fire;
        $this->water = $water;
        $this->earth = $earth;
        $this->air = $air;
        $this->recentLobbies = $recentLobbies;
        $this->campaignIds = $campaignIds;
        $this->characterIds = $characterIds;
        $this->inventoryItemIds = array_values($inventoryItemIds);
        $this->knowledge = is_array($knowledge) ? $knowledge : [];
        $this->emergencyRecoveryExpiresAt = $emergencyRecoveryExpiresAt;
    }

    public function getRecentLobbies(): array
    {
        return $this->recentLobbies;
    }

    /** Add lobby ID to recent list (newest first), limit to 10 */
    public function addRecentLobby(string $lobbyId): void
    {
        $id = strtoupper(trim($lobbyId));
        if ($id === '') {
            return;
        }
        $list = array_values(array_filter($this->recentLobbies, fn ($x) => strtoupper((string) $x) !== $id));
        array_unshift($list, $id);
        $this->recentLobbies = array_slice($list, 0, 10);
    }

    /** @return string[] */
    public function getCampaignIds(): array
    {
        return $this->campaignIds;
    }

    public function addCampaignId(string $campaignId): void
    {
        $id = trim($campaignId);
        if ($id === '') {
            return;
        }
        if (!in_array($id, $this->campaignIds, true)) {
            $this->campaignIds[] = $id;
        }
    }

    /** @return string[] */
    public function getCharacterIds(): array
    {
        return $this->characterIds;
    }

    /** @return string[] */
    public function getInventoryItemIds(): array
    {
        return $this->inventoryItemIds;
    }

    /** @return array<string, array<string, mixed>> */
    public function getKnowledge(): array
    {
        return $this->knowledge;
    }

    /**
     * Grant a knowledge key to this account and persist via AccountService.
     *
     * @param array<string, mixed> $details
     */
    public function grantKnowledge(string $key, array $details = []): void
    {
        $k = trim($key);
        if ($k === '') {
            return;
        }
        $existing = $this->knowledge[$k] ?? [];
        $existing = is_array($existing) ? $existing : [];
        $this->knowledge[$k] = array_merge(
            $existing,
            $details,
            ['acquiredAt' => (int) (($existing['acquiredAt'] ?? 0) ?: time())]
        );
    }

    /**
     * Record progress through one tutorial on a knowledge entry: `knowledge[key].tutorials[tutorialId]`.
     * Grants the knowledge (with `acquiredAt`) when the account does not have it yet.
     */
    public function setTutorialProgress(string $key, string $tutorialId, int $step, bool $done): void
    {
        $k = trim($key);
        $t = trim($tutorialId);
        if ($k === '' || $t === '') {
            return;
        }
        $existing = $this->knowledge[$k] ?? [];
        $existing = is_array($existing) ? $existing : [];
        $tutorials = $existing['tutorials'] ?? [];
        $tutorials = is_array($tutorials) ? $tutorials : [];
        $tutorials[$t] = ['step' => max(0, $step), 'done' => $done, 'updatedAt' => time()];
        $existing['tutorials'] = $tutorials;
        $existing['acquiredAt'] = (int) (($existing['acquiredAt'] ?? 0) ?: time());
        $this->knowledge[$k] = $existing;
    }

    public function removeKnowledge(string $key): void
    {
        $k = trim($key);
        if ($k === '') {
            return;
        }
        unset($this->knowledge[$k]);
    }

    public function addCharacterId(string $characterId): void
    {
        $id = trim($characterId);
        if ($id === '') {
            return;
        }
        if (!in_array($id, $this->characterIds, true)) {
            $this->characterIds[] = $id;
        }
    }

    /** Remove a character ID from the account. */
    public function removeCharacterId(string $characterId): void
    {
        $id = trim($characterId);
        if ($id === '') {
            return;
        }
        $this->characterIds = array_values(array_filter(
            $this->characterIds,
            fn (string $cid) => $cid !== $id
        ));
    }

    public function addInventoryItemId(string $itemId): void
    {
        $id = trim($itemId);
        if ($id === '') {
            return;
        }
        $this->inventoryItemIds[] = $id;
    }

    /** Remove a single inventory item occurrence from the account. */
    public function removeInventoryItemId(string $itemId): void
    {
        $id = trim($itemId);
        if ($id === '') {
            return;
        }
        $index = array_search($id, $this->inventoryItemIds, true);
        if ($index === false) {
            return;
        }
        array_splice($this->inventoryItemIds, (int) $index, 1);
    }

    public function getId(): int
    {
        return $this->id;
    }

    public function getName(): string
    {
        return $this->name;
    }

    public function getRole(): string
    {
        return $this->role;
    }

    /** Managers and admins: may view the manager screens (Ability Test, Ideas, Bestiary, Lobby Archive). Mirrors `VIEW_MANAGER_SCREENS` in `app/js/user/permissions.ts`. */
    public function canViewManagerScreens(): bool
    {
        return $this->role === self::ROLE_MANAGER || $this->role === self::ROLE_ADMIN;
    }

    public function verifyPassword(string $password): bool
    {
        return password_verify($password, $this->passwordHash);
    }

    public function setPasswordHash(string $hash): void
    {
        $this->passwordHash = $hash;
    }

    public function getEmergencyRecoveryExpiresAt(): ?int
    {
        return $this->emergencyRecoveryExpiresAt;
    }

    public function isInEmergencyRecovery(): bool
    {
        return $this->emergencyRecoveryExpiresAt !== null && $this->emergencyRecoveryExpiresAt > time();
    }

    public function enableEmergencyRecovery(): void
    {
        $this->emergencyRecoveryExpiresAt = time() + self::EMERGENCY_RECOVERY_DURATION;
    }

    public function disableEmergencyRecovery(): void
    {
        $this->emergencyRecoveryExpiresAt = null;
    }

    public function getLastLoginAt(): ?int
    {
        return $this->lastLoginAt;
    }

    public function setLastLoginAt(?int $timestamp): void
    {
        $this->lastLoginAt = $timestamp;
    }

    public function isAdminFavorite(): bool
    {
        return $this->adminFavorite;
    }

    public function setAdminFavorite(bool $favorite): void
    {
        $this->adminFavorite = $favorite;
    }

    public function getAdminFavoriteCharacterId(): ?string
    {
        return $this->adminFavoriteCharacterId;
    }

    public function setAdminFavoriteCharacterId(?string $characterId): void
    {
        $id = $characterId !== null ? trim($characterId) : '';
        $this->adminFavoriteCharacterId = $id === '' ? null : $id;
    }

    /** @return array<string, string> */
    public function getPreferences(): array
    {
        return $this->preferences;
    }

    /** Sets one preference; ignored unless AccountPreferences allows the key and value. */
    public function setPreference(string $key, mixed $value): void
    {
        if (AccountPreferences::isValid($key, $value)) {
            $this->preferences[$key] = $value;
        }
    }

    public function getFire(): int
    {
        return $this->fire;
    }

    public function getWater(): int
    {
        return $this->water;
    }

    public function getEarth(): int
    {
        return $this->earth;
    }

    public function getAir(): int
    {
        return $this->air;
    }

    /**
     * Resource values as array for API responses
     */
    public function getResources(): array
    {
        return [
            'fire' => $this->fire,
            'water' => $this->water,
            'earth' => $this->earth,
            'air' => $this->air,
        ];
    }

    /**
     * Adjust a resource by delta (can be negative). Floors at 0.
     */
    public function adjustResource(string $key, int $delta): void
    {
        $k = strtolower(trim($key));
        if ($k === '') {
            return;
        }
        match ($k) {
            'fire' => $this->fire = max(0, $this->fire + $delta),
            'water' => $this->water = max(0, $this->water + $delta),
            'earth' => $this->earth = max(0, $this->earth + $delta),
            'air' => $this->air = max(0, $this->air + $delta),
            default => null,
        };
    }

    /** API-safe array (no password) */
    public function toArray(): array
    {
        return [
            'id' => $this->id,
            'name' => $this->name,
            'role' => $this->role,
            'fire' => $this->fire,
            'water' => $this->water,
            'earth' => $this->earth,
            'air' => $this->air,
            'recentLobbies' => array_values($this->recentLobbies),
            'campaignIds' => array_values($this->campaignIds),
            'characterIds' => array_values($this->characterIds),
            'inventoryItemIds' => array_values($this->inventoryItemIds),
            'knowledge' => $this->knowledge,
            'emergencyRecoveryExpiresAt' => $this->emergencyRecoveryExpiresAt,
            'lastLoginAt' => $this->lastLoginAt,
            'adminFavorite' => $this->adminFavorite,
            'adminFavoriteCharacterId' => $this->adminFavoriteCharacterId,
            // An object in JSON even when empty.
            'preferences' => (object) $this->preferences,
        ];
    }

    /** Full array for storage (includes password hash, recentLobbies, campaignIds, characterIds) */
    public function toStorageArray(): array
    {
        return array_merge($this->toArray(), [
            'passwordHash' => $this->passwordHash,
            'recentLobbies' => array_values($this->recentLobbies),
            'campaignIds' => array_values($this->campaignIds),
            'characterIds' => array_values($this->characterIds),
        ]);
    }

    public static function fromArray(array $data): self
    {
        $passwordHash = $data['passwordHash'] ?? $data['password_hash'] ?? '';
        $role = $data['role'] ?? self::ROLE_USER;
        $recent = $data['recentLobbies'] ?? [];
        $recent = is_array($recent) ? array_values(array_map('strval', $recent)) : [];
        $campaignIds = $data['campaignIds'] ?? [];
        $campaignIds = is_array($campaignIds) ? array_values(array_map('strval', $campaignIds)) : [];
        $characterIds = $data['characterIds'] ?? [];
        $characterIds = is_array($characterIds) ? array_values(array_map('strval', $characterIds)) : [];
        $inventoryItemIds = $data['inventoryItemIds'] ?? $data['inventoryItems'] ?? [];
        $inventoryItemIds = is_array($inventoryItemIds) ? array_values(array_map('strval', $inventoryItemIds)) : [];
        $knowledge = $data['knowledge'] ?? [];
        $knowledge = is_array($knowledge) ? $knowledge : [];
        // Lazy rename (M0005): an account missed by the deploy sweep still works.
        $knowledge = ResourceRenames::renameKnowledgeMap($knowledge);
        $emergencyRecoveryExpiresAt = isset($data['emergencyRecoveryExpiresAt']) ? (int) $data['emergencyRecoveryExpiresAt'] : null;
        $account = new self(
            (int) $data['id'],
            $data['name'],
            $passwordHash,
            $role,
            (int) ($data['fire'] ?? 0),
            (int) ($data['water'] ?? 0),
            (int) ($data['earth'] ?? 0),
            (int) ($data['air'] ?? 0),
            $recent,
            $campaignIds,
            $characterIds,
            $inventoryItemIds,
            $knowledge,
            $emergencyRecoveryExpiresAt
        );
        $account->lastLoginAt = isset($data['lastLoginAt']) ? (int) $data['lastLoginAt'] : null;
        $account->adminFavorite = (bool) ($data['adminFavorite'] ?? false);
        $favCharacterId = $data['adminFavoriteCharacterId'] ?? null;
        $account->setAdminFavoriteCharacterId(is_string($favCharacterId) ? $favCharacterId : null);
        $account->preferences = AccountPreferences::sanitize($data['preferences'] ?? []);
        return $account;
    }

    public static function hashPassword(string $password): string
    {
        return password_hash($password, PASSWORD_DEFAULT);
    }

    /**
     * Generate random resource values between 1 and 10
     */
    public static function randomResources(): array
    {
        return [
            'fire' => random_int(1, 10),
            'water' => random_int(1, 10),
            'earth' => random_int(1, 10),
            'air' => random_int(1, 10),
        ];
    }
}
