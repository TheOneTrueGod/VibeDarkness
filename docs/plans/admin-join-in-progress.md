# Admin join in progress + sync-safe admin commands — Implementation Plan

> **Completed 2026-12-16.** Steps 1–15 implemented by parallel workers and verified: tsc and lint clean, 394 unit tests, 215 sim tests and 4 PHP tests pass. The manual two-browser checklist (end of Step 15) is still to do, and should also cover the spectator mount (camera follow, ability bar, end turn with no own unit). Follow-ups: migrate God mode / Super speed to admin commands (D7); add admin defaults to `game/testNetAdapter.ts` and drop the optional `?.` calls (Step 7 note); the pre-existing import cycle spawning/adapters → AbilityRegistry → 0021_PhantomEcho (Step 3 note); the Admin panel's 300 ms full-state poll (Step 11 note).

Goal: an admin can join a battle that is already running and then (a) bring in one of their campaign characters, (b) summon a boss (or any enemy unit def), or (c) take over an existing unit. They pick the spawn point, or the unit to take over, by clicking the map. Every admin command must be sync-safe: it is decided by the host at a pause plane, recorded in the order stream, applied on the same tick by every client, and replayed the same way after a page refresh, in Lobby Archive replays and in "Replay from start". The existing admin debug commands (heal, kill, move, world-modifier toggle, add test world modifier) desync every client today. They move onto the same path, and the old resync plumbing (`pendingAdminReason` → `adminReason` → `hostFingerprintAdminReason`) is deleted.

Paths are under `app/js/games/minion_battles/` unless they start with `app/js/`, `backend/`, `docs/` or `.claude/`.

## Design (locked)

### Precedent: co-op Reaction claims

This feature copies the Reaction-claim architecture, which already does "a hint over the mesh, the host decides at a plane, the result is recorded as a row in the replayed order stream":

- `game/reactions/claimOrder.ts`: a non-unit order body (`reactionClaim`) carried in the normal order stream.
- `game/battlenet/ReactionClaimController.ts`: mesh request/result messages, host `decide()`, a hold set synchronously, `rewindIfPlayedAhead`.
- `BattleNet.recordReactionClaim` + `backend/Http/Handlers/Battle/AppendReactionClaimHandler.php`: a host-only endpoint that appends a finalized row to `pending_orders.jsonl`. The normal `merge-applied` moves the row to `applied_orders.jsonl`.
- `GameEngine.parallelResumeHold` (wired in `game/sessionEngineBinding.ts`): the host keeps a plane open while a decision is pending.
- `ui/pages/battlePhase/useReactionClaimMessages.ts`: a transient mesh event bridge.

Read these before working on Steps 2, 5, 7 or 8.

### D1. Wire format: admin commands are order rows

An admin command is a `BattleOrder` whose `adminCommand` field is set. It rides `pending_orders` → `applied_orders` like every other order. That gives history, refresh (snapshot + orders after it), late joiners, Lobby Archive replay, "Replay from start" and checkpoint `pendingOrders` serialization for free.

```ts
// game/admin/adminCommandTypes.ts (Step 1)
export interface WorldPoint { x: number; y: number }

/** Everything needed to build the admin's character on every client. Self-contained: peers cannot fetch it. */
export interface AdminCharacterSnapshot {
    characterId: string;
    name: string;
    portraitId: string;
    /** Campaign equipment item ids (not a quest-run snapshot). */
    equippedItemIds: string[];
    /** RAW research (`CampaignCharacterData.researchTrees`); the spawn filters it to active research. */
    researchTrees: Record<string, string[]>;
    researchNodeLevels?: Record<string, Record<string, number>>;
    /** Account knowledge keys the engine reads (e.g. Reactions). Optional. */
    knowledgeKeys?: string[];
}

export type AdminCommand =
    | { kind: 'joinCharacter'; character: AdminCharacterSnapshot; at: WorldPoint }
    | { kind: 'spawnUnitDef'; characterId: string; teamId: TeamId; at: WorldPoint; control: 'issuer' | 'ai' }
    | { kind: 'takeControl'; unitId: string }
    | { kind: 'releaseControl'; unitId: string }
    | { kind: 'healUnit'; unitId: string }
    | { kind: 'killUnit'; unitId: string }
    | { kind: 'moveUnit'; unitId: string; at: WorldPoint }
    | { kind: 'setWorldModifierDisabled'; modifierId: string; disabled: boolean }
    | { kind: 'addWorldModifier'; presetId: AdminWorldModifierPresetId };

export type AdminCommandKind = AdminCommand['kind'];
/** Stable small ints mixed into the fingerprint (never reorder; append only). */
export const ADMIN_COMMAND_KIND_CODES: Record<AdminCommandKind, number>;
/** Keys of `worldModifiers/presets` the admin may add: 'rainyStorm' | 'darkSwarm' | 'gentleDayLight'. */
export type AdminWorldModifierPresetId = 'rainyStorm' | 'darkSwarm' | 'gentleDayLight';

export interface AdminCommandPayload {
    commandId: string;        // /^[A-Za-z0-9_-]{1,80}$/, e.g. `adm_<playerId>_<base36 ms>_<seq>`
    issuerPlayerId: string;   // the admin; equals the wire row's playerId
    command: AdminCommand;
}

export const ADMIN_COMMAND_ABILITY_ID = 'admin_command';
export const ADMIN_ORDER_UNIT_PREFIX = 'admin:';

/** The order row: unitId is `admin:<commandId>`, unique per command, so the server overlay key never collides. */
export interface AdminCommandOrder extends BattleOrder {
    unitId: string; abilityId: typeof ADMIN_COMMAND_ABILITY_ID; targets: []; endTurn: false;
    adminCommand: AdminCommandPayload;
}
export function buildAdminCommandOrder(payload: AdminCommandPayload): AdminCommandOrder;
/** Normalized, validated copy of the payload (or null). See D1 normalization. */
export function adminCommandOf(order: BattleOrder | Record<string, unknown>): AdminCommandPayload | null;
export function isAdminCommandOrder(order: BattleOrder | Record<string, unknown>): boolean;
export function newAdminCommandId(issuerPlayerId: string, nowMs: number, seq: number): string;
```

`BattleOrder` (in `game/types.ts`) gets an optional `adminCommand?: AdminCommandPayload` (type-only import).

**Normalization (determinism):** PHP decodes JSON into associative arrays, so an empty object `{}` comes back as `[]`. `adminCommandOf` therefore returns a normalized deep copy: record fields that are arrays or missing become `{}`, arrays are copied, unknown kinds or malformed fields return `null`. Every consumer (engine, host, replay) reads the payload only through `adminCommandOf`. The host applies its own locally built row through the same function, so its effects match the PHP round-tripped row on peers. The fingerprint mixes only `ADMIN_COMMAND_KIND_CODES[kind]` and `hashString32(commandId)`, never payload JSON.

Server row body (built by PHP, must match `buildAdminCommandOrder`): `{ unitId: 'admin:'+commandId, abilityId: 'admin_command', targets: [], endTurn: false, adminCommand: { commandId, issuerPlayerId, command } }`, with `finalized: true`, `idHash = sha1('admin_command|' + commandId)` and `playerId = issuerPlayerId`.

### D2. Deterministic application in the engine

- **Queue:** `OrderManager.queueOrder` routes admin rows first. If `atTick < gameTick`, the row is **dropped**, never clamped (warn-log). Otherwise it is stored in `pendingOrders` at `atTick` (dedupe by `(tick, unitId)` makes a repeat delivery a no-op). If `atTick === gameTick` it is applied immediately, the same as an ordinary order. A paused plane sits at `gameTick = atTick - 1`, so in practice the row waits for the start of the plane's tick.
- **Apply:** in `GameEngine.tickApplyScheduledOrders`, the admin rows due this tick are taken out first, sorted by `commandId`, and applied **before** the unit orders (which keep their `unitId` sort). Each one calls `applyAdminCommand(engine, payload)` (`game/admin/applyAdminCommand.ts`). That function:
  - mixes `FingerprintEvent.ADMIN_STATE_CHANGE` with `(kindCode, hashString32(commandId))`, always, even when the command turns out to be a no-op;
  - re-checks `validateAdminCommand` and no-ops if invalid (state-only, so every client decides the same);
  - dispatches to one handler per kind;
  - records the id in `OrderManager`'s runtime `appliedAdminCommandIds` (bounded, like `appliedReactionClaimKeys`).
- `OrderManager.hasAdminCommand(commandId)` is true when the row is queued in `pendingOrders` or was applied on this engine.
- **Building blocks** (engine, reusable, not admin-specific):
  - `spawnPlayerCharacterUnit(engine, input, at, spawnSource)` (`storylines/playerCharacterSpawn.ts`): the per-player body of `BaseMissionDef.initializeGameState`, extracted as a pure move. Mission start and admin join both use it.
  - `SpawnPlacement` gets a new `{ kind: 'nearestOpenTo'; x; y; maxRadiusTiles? }` (ring search from the clicked cell, first valid cell in ring order, cell centre). `resolveSpawnPlacementPositions(ctx, placement, count)` is exported for non-`spawnUnit` callers (move, join).
  - `NpcControlRegistry.takeControl(unit, playerId)` and `restoreControl(unit)`, with a serialized `controlOverrides: Record<unitId, { previousOwnerId }>`.
  - Summons use `getBaseSpawnDefs()[characterId]` → `enemySpawnDefToSpawnDefinition` (falling back to a bare `{ characterId }` definition) with `placement: nearestOpenTo` and `spawnSource: 'adminSpawn'`. Abilities, AI tree, darkness scaling and so on all come through `spawnUnit`.
- `killUnit` keeps today's semantics: hp 0, `active = false`, emit `unit_died { killerUnitId: null }`. `testing/scenarios/general/lanterniteDeath.ts` relies on its death behaviours. Use an existing engine kill helper only if that scenario still passes.
- Old `GameEngine.adminHealUnit / adminKillUnit / adminMoveUnit`, `pendingAdminReason` and the `adminReason` callback parameter stay until Step 12 deletes them, once no caller remains.

### D3. Sync protocol (admin → host → everyone)

Mesh event `admin_command` (transient), parsed by `useAdminCommandMessages`:

```ts
export type AdminCommandMessage =
    | { kind: 'admin-command-request'; commandId: string; command: AdminCommand }   // issuer -> all; issuer = mesh fromPlayerId
    | { kind: 'admin-command-result'; commandId: string; accepted: boolean; atTick: number | null; reason?: string }; // host -> all
```

`AdminCommandController` (`game/battlenet/AdminCommandController.ts`, owned by `BattleNet`) implements every role:

- **Issuer (the admin; any role):** `issueAdminCommand(command)` builds the payload, records an own entry with status `pending`, and broadcasts the request. When the issuer is the host, it also calls `decide` locally and still broadcasts the request so peers hold. While the entry is `pending`, the request is re-sent every `ADMIN_COMMAND_RESEND_MS` (1000 ms) so a host that missed it still gets it. After `ADMIN_COMMAND_ISSUER_TIMEOUT_MS` (15000 ms) with no result the status becomes `failed`. Issuing is refused (returns `null`) when not host and `isHostLinkUp()` is false, the same gate as the claim button.
- **Host:** on a request (mesh, or local):
  - A known result is re-broadcast. A command already deciding is ignored. Otherwise it is added to `awaitingPlane` **synchronously**, and from then on `isHoldFor(plane)` returns true for **any** plane.
  - When a canonical plane is open (`session.getCanonicalOpenPlane()`: the engine's open plane, or the ITS mark's plane while the host previews), the host runs `session.evaluateAdminCommand(payload)`. Rejected → result `accepted: false`.
  - Otherwise it calls `BattleNet.recordAdminCommand({ commandId, issuerPlayerId, atTick: plane.atTick, command })`, which POSTs the dedicated endpoint, holds `hostUnackedAppends['admin_command|<id>']` during the POST, applies the row locally through `session.applyRemoteOrders` (with the returned idHash and `atTick`), sends `sendSyncNudge('order-appended')`, broadcasts `accepted: true, atTick`, releases the hold and calls `session.retryParallelResume()`.
  - When no plane is open, scheduling waits for the next one: `sessionEngineBinding` forwards the engine's `onWaitingForOrders` to `netAdapter.handleParallelPlaneOpened(plane)`. A failed POST is a rejection (`reason: 'record_failed'`); the admin can re-issue. If the server answers `alreadyRecorded` with another `atTick` (the host refreshed mid-flow), the host uses that `atTick`.
- **Non-host (including a non-host issuer):** a heard request makes an entry `pending` (heard time recorded). `isHoldFor(plane)` is true when either:
  - a request has no result yet and was heard less than `ADMIN_COMMAND_NONHOST_HOLD_MS` (8000 ms) ago (a timer calls `session.retryParallelResume()` when that expires), or
  - a result `accepted` has `atTick === plane.atTick` and `!session.hasAdminCommand(commandId)`. The row arriving through the normal poll → `applyRemoteOrders` → `tryResumeParallel` releases this hold.

  A result `accepted` for an `atTick` this engine already passed without the row triggers `requestResync('admin-command-played-ahead')`, mirroring `rewindIfPlayedAhead`.
- **Fallback when a peer never heard anything:** the row reaches it later with `atTick < gameTick`. `applyRemoteOrdersFor` already skips past-tick rows on non-hosts; it now also reports them in `ApplyRemoteOrdersResult.skippedPastAdminCommandIds`, and `BattleNet` requests `resync('admin-command-played-ahead')` for any. Fingerprint mismatch would catch it too. Recovery loads snapshot + orders, which include the row.
- **Hold wiring:** `sessionEngineBinding` installs `parallelResumeHold` for **all roles**: `netAdapter.isReactionClaimUndecidedFor(plane.planeId)` (host only, unchanged) OR `netAdapter.isAdminCommandHoldFor(plane)`.
- **Admin-is-host:** the same controller code path runs with no mesh hop. A solo game works too.
- **Idempotency:** `commandId` → deterministic server `idHash` (one row) and `(tick, 'admin:<id>')` engine dedupe. Session `appliedRemoteOrderKeys` dedupes deliveries.
- **Constraint:** commands land only at pause planes. If no plane forms (all player units busy for a long time), the command waits. Documented limitation; the UI shows "Waiting for a pause plane".

### D4. Server

- `POST /api/lobbies/{id}/games/{gameId}/orders/admin-command` (`AppendAdminCommandHandler.php`). Host-only, body `{ hostPlayerId, issuerPlayerId, commandId, atTick, command }`. It checks:
  - the route is the active game;
  - host and issuer are both in the lobby, and `hostPlayerId` is the lobby host;
  - the **issuer's account role is `ROLE_ADMIN`** (`AccountService::getAccountById((int) issuerPlayerId)`);
  - `commandId` matches the regex and `command.kind` is a string.

  If a row with that idHash already exists in pending or applied, it returns `{ success: true, idHash, atTick: <existing>, alreadyRecorded: true }`. Otherwise it appends through `AppendOrderAccept::tryAppend(..., skipUnitOwnerCheck: true)` (same tick window as any order). Reply: `{ success, idHash, atTick, alreadyRecorded?, rejectedReason? }`.
- `POST …/orders` (`AppendOrderHandler`) and `PersistHostCyclesHandler` refuse admin rows (`BattleStorage::isAdminCommandOrder`), the same way they refuse claims.
- **Owner check after a take-over or spawn:** `AppendOrderAccept` resolves the owner from the latest snapshot, which can predate the admin row. That gives `unknown_unit` or `not_unit_owner`, and the client resyncs. When the snapshot check fails, `BattleStorage::adminCommandGrantsUnitControl($lobbyId, $gameId, $playerId, $unitId, $snapshotTick, $requestedAtTick)` accepts the order if an admin row with `snapshotTick < atTick <= requestedAtTick` and `issuerPlayerId === playerId` is one of:
  - `takeControl` of `unitId`;
  - `joinCharacter`;
  - `spawnUnitDef` with `control: 'issuer'` (the server cannot know engine-allocated unit ids).
- **Join in progress:** `POST /api/lobbies/{id}/join` accepts `adminJoinInProgress: true`. For `ROLE_ADMIN` accounts it bypasses the capacity check (`Lobby::addPlayer($player, ignoreCapacity: true)`) and the quest-party reservation. A lobby already in `battle` is joinable as before; the WebRTC mesh connects to the new player because `App.tsx` builds peers from `players` during battle.

### D5. Joining a battle and product defaults

- The admin joins the lobby as an ordinary player with **no character selection**. Their BattlePhase loads like a refresh or late joiner (deterministic tick-0 init + latest snapshot + orders) and they see the battle as a spectator until they issue a command. **Nothing in the lobby payload changes:** `characterSelections`, `playerEquipmentByPlayer` and research maps feed the tick-0 init and must stay frozen, or replays from tick 0 would break. Everything about the joined character lives in the command payload.
- `joinCharacter`:
  - The unit is on team `player`, owned by the issuer, and built by `spawnPlayerCharacterUnit` from the payload: full campaign loadout (no quest prep or mission prep picks), full Hunger, no temporary buffs.
  - It spawns at `nearestOpenTo(at)`. Character keywords are applied for that one owner.
  - The handler also stores the issuer's active research in `ResearchManager` (`setResearchForPlayer`) and, if given, `knowledgeKeys` in `playerKnowledgeKeysByPlayer[issuer]` (both are serialized).
  - It does not change `enemyScalingPlayerCount` and gets no mission rewards or Hunger results, because rewards follow `characterSelections`.
- `spawnUnitDef`: defaults in the UI are team `enemy`, control `issuer` (the admin plays the boss); `ai` is offered. The picker lists `getEnemyUnitDefIds()`, with Boss-tagged defs (`getUnitStaticTags(id)` includes `UnitTag.Boss`) first and a "Bosses only" filter on by default.
- `takeControl`:
  - Any living unit of any team, ignoring `controllable`.
  - Records the previous owner (the first take-over wins), sets `ownerId = issuer` via `assignControl`, and drops the unit's pending orders.
  - Lasts until the admin issues `releaseControl` (which restores the previous owner, `'ai'` → `releaseControl`) or the unit dies.
- Spawn points and move targets are picked by clicking the map. Take-over and release targets are picked by clicking a unit. Both use one generalized `AdminTargetPickTool`, which replaces `AdminMoveDebugTool`.

### D6. UI

- **Debug Console, new `Admin` tab** (admins, in battle): an `AdminJoinBattlePanel` with sections:
  - My characters (`lobbyClient.getMyCharacters()`);
  - Summon;
  - Take over;
  - My controlled units (Release);
  - the admin command status list (`pending` / `scheduled` / `applied` / `rejected` / `failed`).

  The panel is disabled with a reason when `canIssueAdminCommands()` is false.
- The Units tab heal/kill/move and the World Modifiers tab toggle/add issue admin commands through the debug bridge. The bridge no longer mutates the engine or calls `debugLogLocalStateAndSubmitSnapshot`.
- BattlePhase shows a small "Admin: join battle" button for an admin with no living units. It opens the Debug Console on the Admin tab.
- **Lobby entry:**
  - `joinLobbyAllowingAdminBypass`: for admins, on "Lobby is full" or the quest-party error, it asks "Join the battle in progress as an admin?" and retries with `{ adminJoinInProgress: true }`.
  - Lobby Archive `LobbyDetail` gets an admin-only "Join Battle" button that calls the app's `onJoinLobby`.

### D7. Out of scope / follow-ups

- **God mode / Super speed** (Battle Actions tab) are local `debugSettingsSnapshot` toggles that change damage and movement, so they also desync multiplayer. They are not commands and need engine plumbing (damage has no engine context). Follow-up: express them as admin commands that add a buff (invincible / speed multiplier) per unit. Left unchanged here; see Open questions.
- Forcing a pause plane when none forms.
- Host migration.

### Open questions

1. Should god mode / super speed be migrated in this plan (D7), or only blocked outside solo battles for now?
2. Should take-over also allow handing a unit to a player other than the issuer (`toPlayerId`)? The type is easy to extend; v1 always gives it to the issuer.

## Key existing code index

| Concern | Location |
|---|---|
| Broken admin commands | `game/GameEngine.ts` (`adminHealUnit/KillUnit/MoveUnit`, `pendingAdminReason`, `tickFinish` → `onTickComplete(..., adminReason)`) |
| adminReason → resync plumbing | `game/sessionEngineBinding.ts`, `game/sessionOrders.ts` (preview fingerprint replay), `game/interaction/PreviewEmissionBuffer.ts`, `game/battlenet/{FingerprintBatcher,HeartbeatTerminalReconciler,BattleNet,types}.ts`, `app/js/LobbyClient.ts` (`appendFingerprints`), `backend/BattleStorage.php` (fingerprint `adminReason`), `backend/Http/Handlers/Battle/GetHeartbeatHandler.php` (`hostFingerprintAdminReason`) |
| Debug callers | `ui/pages/battlePhase/useBattleDebugBridge.ts`, `app/js/contexts/DebugConsoleContext.tsx`, `app/js/components/DebugConsole/tabs/{DebugUnitsTab,DebugWorldModifiersTab}.tsx`, `game/interaction/tools/AdminMoveDebugTool.ts`, `game/interaction/PlayerInteractionManager.ts` (`adminMovePendingUnitId`), `game/interaction/InteractionTool.ts`, `testing/scenarios/general/lanterniteDeath.ts` |
| Claim precedent | `game/reactions/claimOrder.ts`, `game/battlenet/ReactionClaimController.ts`, `BattleNet.recordReactionClaim`, `backend/Http/Handlers/Battle/AppendReactionClaimHandler.php`, `backend/tests/ReactionClaimRecordTest.php`, `game/reactions/claimStream.test.ts` |
| Order queue / tick apply | `game/managers/OrderManager.ts` (`queueOrder`, `queueReactionClaim`), `GameEngine.tickApplyScheduledOrders`, `game/orderPause/OrderPauseController.ts` (`tryResumeParallel`, `parallelResumeHold`) |
| Remote apply / replay | `game/sessionOrders.ts` (`applyRemoteOrdersFor`, `applyHeldRemoteOrdersFor`), `replay/Replay.ts` (`queueDueOrders`), `replay/archivedLobbyReplay.ts` |
| Mission player spawn | `storylines/BaseMissionDef.ts` (`initializeGameState`, per-player loop ~L459–600), `game/units/index.ts` (`createPlayerUnit`), `game/sessionLoad.ts` |
| Spawning | `game/units/spawning/{spawnDefinition,spawnUnit,adapters}.ts`, `game/units/unit_defs/unitDef.ts` (`getEnemyUnitDefIds`, `getBaseSpawnDefs`, `getUnitStaticTags`) |
| NPC control | `game/npcControl/NpcControlRegistry.ts`, `game/engineSerialization.ts` (`npcControlAssignments`) |
| Mesh bridges | `ui/pages/battlePhase/{useReactionClaimMessages,useBattleSyncNudges,useBattleSessionLifecycle}.ts`, `ui/pages/BattlePhase.tsx` |
| Server order accept | `backend/Http/Handlers/Battle/{AppendOrderAccept,AppendOrderHandler,PersistHostCyclesHandler}.php`, `backend/BattleStorage.php` (`orderOverlayKey`, `isReactionClaimOrder`, `resolveUnitOwnerIdFromState`), `backend/Router.php` |
| Lobby join | `backend/Http/Handlers/JoinLobbyHandler.php`, `backend/LobbyManager.php::joinLobby`, `backend/Lobby.php::addPlayer`, `app/js/app/joinLobbyWithAdminBypass.ts`, `app/js/components/minionBattlesHomePage/LobbyArchive/*` |
| Tests to imitate | `game/reactions/claimStream.test.ts`, `game/lockstepDeterminism.test.ts`, `game/replayRoundTrip.test.ts`, `game/battlenet/reactionClaimController.test.ts`, `testing/harness/buildTinyBattleEngine.ts` |

## Agent Instructions

This plan is executed by `/jp-implement-plan` (see `.claude/skills/jp-implement-plan/SKILL.md`; do not restate its workflow). The **invoking agent is the orchestrator only**:
- It runs each ready step in its own parallel worker: Sonnet 5.5 unless the step says `opus`, at most 4 at a time.
- It owns this plan file: it checks items off from the workers' reports and writes their notes in.
- It runs `npm run lint:changed` and `npx tsc --noEmit` between waves and reports completion to the user.

Each worker implements **exactly one step**, edits only that step's `Files`, **does not edit this plan file**, reports one line per checklist item, and **stops without spawning agents**.

Every worker first reads "Build the engine, not the feature" in `app/js/games/minion_battles/AGENTS.md`, the **Design** section above, and the code of the steps it depends on.

**Verification cadence (tests run once, at the end):**
- Per step: write the step's test files but **do not run Vitest**. Run `npx eslint <your files>` and, when the step crosses an interface boundary, `npx tsc --noEmit`. Only errors in your own files count, because other workers may be mid-edit.
- PHP steps check syntax with `php -l <file>` only.
- Step 15 runs every listed test file once, the PHP tests, then `npm run test:sim`. Never `npm run test:all`.

**Committing:** none per step (no `commitPerStep`). If the user asks for commits, commit by path only (CLAUDE.md).

Relevant project skills:
- `working-on-minion-battles`: always.
- `game-sync-data-flow`, `webrtc-lobby-mesh`: Steps 5, 7, 8, 12.
- `game-engine`, `game-object-def-pattern`: Steps 2, 3, 4.
- `missions`, `campaign-characters`, `research-trees`: Step 3.
- `modifying-spawn-definitions`: Steps 2, 3.
- `debug-console` (`app/js/components/DebugConsole/SKILL.md`), `editing-and-creating-components`, `components-for-the-ui`: Steps 6, 10, 11.
- `ability-tests`: Step 13.
- `scoped-testing`: Step 15.
- `debugging-lobbies`: Step 15, if a manual check fails.

---

### Step 1: Contracts (types, order shape, wire messages)
Depends on: none
Model: sonnet
Files: `game/admin/adminCommandTypes.ts` (new), `game/admin/adminCommandTypes.test.ts` (new), `game/types.ts`, `game/battlenet/types.ts`

- [x] Create `game/admin/adminCommandTypes.ts` exactly as in Design D1: types, `ADMIN_COMMAND_KIND_CODES` (joinCharacter 1, spawnUnitDef 2, takeControl 3, releaseControl 4, healUnit 5, killUnit 6, moveUnit 7, setWorldModifierDisabled 8, addWorldModifier 9), `ADMIN_COMMAND_ABILITY_ID`, `ADMIN_ORDER_UNIT_PREFIX`, `buildAdminCommandOrder`, `adminCommandOf` (normalizing deep copy, `null` on malformed), `isAdminCommandOrder`, `newAdminCommandId`, `ADMIN_COMMAND_ID_PATTERN = /^[A-Za-z0-9_-]{1,80}$/`.
  - Also add `AdminCommandVerdict = { ok: true } | { ok: false; reason: string }`.
  - Engine-side code must not import UI or network code from this file; it is a leaf module (type-only imports of `TeamId` and `BattleOrder`).
- [x] `game/types.ts`: add `adminCommand?: AdminCommandPayload` to `BattleOrder` (type-only import, doc comment pointing at D1), add `'adminSpawn'` to `SpawnSource`, and add `controlOverrides?: Record<string, { previousOwnerId: string }>` to `SerializedGameState` (doc: written by `NpcControlRegistry`, omitted when empty).
- [x] `game/battlenet/types.ts`: add the following, mirroring the Reaction-claim declarations next to them:
  - `AdminCommandMessage` (D3);
  - `AdminCommandStatus = 'pending' | 'scheduled' | 'applied' | 'rejected' | 'failed'`;
  - `AdminCommandEntry { commandId; issuerPlayerId; command: AdminCommand | null; status; atTick: number | null; reason?: string; own: boolean; updatedAtMs: number }`;
  - optional `BattleApi.appendAdminCommand?(lobbyId, gameId, body: { hostPlayerId; issuerPlayerId; commandId; atTick; command }): Promise<{ success: boolean; idHash: string | null; atTick: number | null; alreadyRecorded?: boolean; rejectedReason?: string }>`;
  - optional `BattleSessionHandle` methods `evaluateAdminCommand?(payload): AdminCommandVerdict`, `hasAdminCommand?(commandId): boolean`, `getCanonicalOpenPlane?(): WaitingForOrders | null`;
  - `ApplyRemoteOrdersResult.skippedPastAdminCommandIds?: string[]`;
  - `BattleNetEventMap['admin-commands-changed']: { commandId: string | null }`;
  - `sendAdminCommandMessage?: (message: AdminCommandMessage) => void` on the args type that declares `sendReactionClaimMessage`.
- [x] Write `game/admin/adminCommandTypes.test.ts`: build → `adminCommandOf` round trip for every kind; a PHP-style payload (`researchTrees: []`, `researchNodeLevels: []`) normalizes to `{}`; malformed (unknown kind, missing unitId, bad commandId) returns `null`; `isAdminCommandOrder` false for an ordinary order and for a reaction claim.
- Verify: `game/admin/adminCommandTypes.test.ts`
- Step 1 notes (worker): done; eslint + tsc clean. Extra export `ADMIN_WORLD_MODIFIER_PRESET_IDS`. `newAdminCommandId` sanitizes/caps playerId to 40 chars. `adminCommandOf` also rejects non-finite points, unknown team, unknown preset. `BattleOrder.adminCommand` is typed raw: consumers must still read via `adminCommandOf`.
- Orchestrator fix after Step 1: added `'admin-commands-changed'` to the listener map in `game/battlenet/BattleEventBus.ts` (tsc was red).

### Step 2: Engine: admin rows in the order queue and `applyAdminCommand`
Depends on: Step 1, Step 3, Step 4
Model: opus (determinism-sensitive tick ordering, queue semantics and fingerprinting)
Files: `game/admin/applyAdminCommand.ts` (new), `game/admin/adminCommandHandlers.ts` (new), `game/admin/applyAdminCommand.test.ts` (new), `game/managers/OrderManager.ts`, `game/GameEngine.ts`, `testing/scenarios/general/lanterniteDeath.ts`

- [x] `OrderManager`:
  - `queueOrder` routes rows where `adminCommandOf(order)` is non-null (D2: drop if `atTick < gameTick`, never clamp; dedupe; apply immediately only when `atTick === gameTick`, via a constructor-injected `applyAdmin: (payload) => void` wired by `GameEngine`);
  - add `hasAdminCommand(commandId)` (pending or applied) and a bounded runtime `appliedAdminCommandIds`;
  - make sure `hasAnyPendingOrderForUnit`, `collectParallelWaiters` and confirm logic never treat an `admin:` row as a unit's order (they key on real unit ids, so verify rather than change).
- [x] `GameEngine.tickApplyScheduledOrders`: partition the admin rows due this tick, sort them by `commandId`, and apply them via `applyAdminCommand(this, payload)` **before** the unit orders. Add public `applyAdminCommandPayload(payload)` delegating to it, for the OrderManager hook. Mark `adminHealUnit / adminKillUnit / adminMoveUnit` `@deprecated` (Step 12 deletes them); do not change the `onTickComplete` signature here.
- [x] `game/admin/applyAdminCommand.ts`:
  - `validateAdminCommand(engine, payload): AdminCommandVerdict` (pure, state only): unit exists and is alive where needed; `releaseControl` only with a control override; summon `characterId` is a known unit def; `at` is in world bounds; the modifier id exists; the preset id is known; the join snapshot has non-empty name and portrait.
  - `applyAdminCommand(engine, payload): boolean`: always mixes `FingerprintEvent.ADMIN_STATE_CHANGE` with `(ADMIN_COMMAND_KIND_CODES[kind], engine.hashString32(commandId))`, re-validates, dispatches, and records the applied id.
  - Both read the payload only through `adminCommandOf`.
- [x] `game/admin/adminCommandHandlers.ts`: one handler per kind, using the building blocks from Steps 3 and 4:
  - heal to `maxHp` (or effective max);
  - kill as in D2;
  - move to `resolveSpawnPlacementPositions(engine, { kind: 'nearestOpenTo', ... }, 1)` + `clearMovement`;
  - `takeControl` / `releaseControl` → `engine.npcControl.takeControl` / `restoreControl` + `orderMgr.dropPendingOrdersForUnit(unit.id, 0)` on take;
  - `spawnUnitDef` → base spawn def or bare definition, `placement: nearestOpenTo`, `ownerId = control === 'issuer' ? issuer : 'ai'`, `spawnUnit(engine, def, 'adminSpawn')`;
  - `joinCharacter` → `spawnPlayerCharacterUnit` + research/knowledge registration (D5);
  - world modifiers → `worldModifierManager.setDisabled` / `addModifier(presetFn())` via a `ADMIN_WORLD_MODIFIER_PRESETS` map of the three presets in `worldModifiers/presets/index.ts`.
- [x] `testing/scenarios/general/lanterniteDeath.ts`: replace both `engine.adminKillUnit(id)` calls with `applyAdminCommand(engine, { commandId: 'test_kill_<n>', issuerPlayerId: 'admin', command: { kind: 'killUnit', unitId } })`.
- [x] Write `game/admin/applyAdminCommand.test.ts` (tiny battle harness):
  - each kind's effect;
  - an invalid command still mixes the fingerprint and changes nothing else;
  - an admin row and a unit order at the same plane tick: the admin row applies first (e.g. kill a unit whose order is also due → the order no-ops);
  - a past-tick admin row is dropped, not clamped;
  - a duplicate queue is applied once;
  - a pending admin row survives `toJSON` → `fromJSON` and still applies;
  - `hasAdminCommand` is true while queued and after apply.
- Verify: `game/admin/applyAdminCommand.test.ts`, `game/admin/adminCommandTypes.test.ts`
- Step 2 notes (worker): done; eslint + full tsc clean. OrderManager gets optional applyAdmin ctor param + setAdminCommandApplier (GameEngine installs it, since GameState.ts builds OrderManager); hasAdminCommand is true as soon as a row is QUEUED (Step 7 relies on this to release non-host holds). Admin rows apply via GameEngine.tickApplyDueAdminCommands before unit orders. Heal uses getEffectiveMaxHp. Summon with control 'issuer' = spawn under AI then takeControl, so it has an override with previousOwnerId 'ai' (Step 11 can list/release summoned bosses). applyAdminCommand returns false for rejected commands but still records them as applied. 'alpha_wolf' is a summonable Boss with a base template (Step 13). Moving onto the unit's own tile goes to the nearest neighbouring open tile.

### Step 3: Building blocks: `spawnPlayerCharacterUnit` and `nearestOpenTo` placement
Depends on: Step 1
Model: opus (pure-move refactor of mission initialization; must not change any initial-state byte or object-id sequence)
Files: `storylines/playerCharacterSpawn.ts` (new), `storylines/playerCharacterSpawn.test.ts` (new), `storylines/BaseMissionDef.ts`, `game/units/spawning/spawnDefinition.ts`, `game/units/spawning/spawnUnit.ts`, `game/managers/ResearchManager.ts`

- [x] Extract the per-player body of `BaseMissionDef.initializeGameState` (loadout, prep primaries, passives, `createPlayerUnit`, hunger, ability runtime, resources, Reflex, senses, `addUnit`, carried lights, pets) into `spawnPlayerCharacterUnit(engine: GameEngine, input: PlayerCharacterSpawnInput, at: WorldPoint, spawnSource: SpawnSource): { unit: Unit; keywords: CharacterKeywordId[] }`. The input is:
  ```ts
  interface PlayerCharacterSpawnInput {
      playerId: string; name: string; portraitId?: string;
      equippedItemIds: string[];
      activeResearchTrees?: Record<string, string[]>;
      activeResearchNodeLevels?: Record<string, Record<string, number>>;
      prepPrimaries?: string[];             // already mapped through replacements
      hungerDelta?: number; hungerStartFraction?: number;
      temporaryBuffs?: TemporaryBuff[];
      knowsReactions: boolean;
  }
  ```
  - `initializeGameState` keeps computing spawn positions, prep resolution and keyword application, and calls it per player.
  - **Pure move:** same statement order, same `allocateObjectId` sequence, same RNG use.
- [x] Add `buildAdminJoinSpawnInput(snapshot: AdminCharacterSnapshot, issuerPlayerId, engine): PlayerCharacterSpawnInput` in the same file. It filters research with `activeResearchByPlayer` / `activeResearchNodeLevelsByPlayer` for that one player, takes `knowsReactions` from `snapshot.knowledgeKeys` (same rule as `playerKnowsReactions`), and leaves out prep, buffs and hunger delta. Step 2's `joinCharacter` handler calls it, then `applyCharacterKeywordsAtMissionStart(engine, [{ unit, keywords }])`.
- [x] `ResearchManager.setResearchForPlayer(playerId, trees)`: replaces one player's entry with the same normalization as `setPlayerResearchTreesByPlayer`.
- [x] `SpawnPlacement` gets `{ kind: 'nearestOpenTo'; x: number; y: number; maxRadiusTiles?: number }` (default radius 6). It is resolved in `spawnUnit.ts` with the existing `getRingCells` + `isValidSpawnCell` (ring order, then cell centre, each unit of a stack on its own tile, empty if none). Export `resolveSpawnPlacementPositions(ctx, placement, count)` (thin wrapper over `resolvePlacements`).
- [x] Write `storylines/playerCharacterSpawn.test.ts`:
  - `spawnPlayerCharacterUnit` with a two-item equipment set and some research produces the same unit JSON (minus id and position) as a mission `initializeGameState` for the same player;
  - `buildAdminJoinSpawnInput` drops inactive research trees;
  - `nearestOpenTo` on a wall cell returns the nearest passable free cell centre and is deterministic across two engines.
- Verify: `storylines/playerCharacterSpawn.test.ts`, plus at the end `game/replayRoundTrip.test.ts`, `game/lockstepDeterminism.test.ts`, `game/battleBootstrap.test.ts` (existing; prove the refactor did not move bytes)
- Step 3 notes (worker): done; eslint + full tsc clean. Pure move; helpers attachResourcesFromEquipment, collectRoundStartRecoveryCharges, applyLockedAbilityModes, applyResearchResourceEffects, attachAmmoIfNeeded moved into playerCharacterSpawn.ts (BaseMissionDef re-exports the public ones). Pets now get the passed spawnSource. Step 2 joinCharacter: buildAdminJoinSpawnInput -> resolveSpawnPlacementPositions(engine,{kind:'nearestOpenTo',...at},1) ([] = no-op) -> spawnPlayerCharacterUnit(engine,input,at,'adminSpawn') -> applyCharacterKeywordsAtMissionStart(engine,[result]); store research via engine.state.researchManager.setResearchForPlayer(issuer, input.activeResearchTrees ?? {}); write knowledge keys into engine.playerKnowledgeKeysByPlayer. Exported NEAREST_OPEN_TO_DEFAULT_RADIUS_TILES = 6.
- Orchestrator note after Step 3: the refactor changed module evaluation order and broke `game/battleBootstrap.test.ts` at load (`enemySpawnDefToSpawnDefinition is not a function`, cycle spawning/adapters -> lanternite -> AbilityRegistry -> 0021_PhantomEcho -> adapters). Fixed by making `./playerCharacterSpawn` the FIRST import of BaseMissionDef.ts (commented). The cycle itself pre-exists and is fragile; follow-up candidate. battleBootstrap, playerCharacterSpawn, replayRoundTrip, lockstepDeterminism pass.

### Step 4: Building block: control overrides (take over / restore)
Depends on: Step 1
Model: sonnet
Files: `game/npcControl/NpcControlRegistry.ts`, `game/engineSerialization.ts`, `game/npcControl/controlOverrides.test.ts` (new)

- [x] `NpcControlRegistry`:
  - `controlOverrides: Record<string, { previousOwnerId: string }>`;
  - `takeControl(unit, playerId)`: records `previousOwnerId` only if no entry exists, then `assignControl(unit, playerId)` (keeps `controlGroupId`), ignoring `controllable`;
  - `restoreControl(unit): boolean`: no entry → false; previous `'ai'` → `releaseControl`; else `assignControl(unit, previous)`; deletes the entry;
  - `getControlOverride(unitId)`.

  Events stay `control_assigned` / `control_released`.
- [x] `engineSerialization.ts`: write `controlOverrides` only when non-empty (keeps existing fingerprints and snapshots byte-identical) and restore it (default `{}`).
- [x] Write `game/npcControl/controlOverrides.test.ts`:
  - take an AI enemy → owner is the player, the unit becomes a parallel waiter when it can act, restore → `'ai'`;
  - take another player's hero → restore returns it to that player;
  - a second take keeps the first previous owner;
  - round trip through `toJSON`/`fromJSON`.
- Verify: `game/npcControl/controlOverrides.test.ts`, `game/npcControl.test.ts` (existing)
- Step 4 notes (worker): done; eslint clean. Takes record the first previous owner; restore to 'ai' uses releaseControl; controlOverrides serialized only when non-empty (existing snapshots unchanged).

### Step 5: Backend admin-command endpoint + LobbyClient API
Depends on: Step 1
Model: sonnet
Files: `backend/Http/Handlers/Battle/AppendAdminCommandHandler.php` (new), `backend/Http/Handlers/Battle/AppendOrderAccept.php`, `backend/Http/Handlers/Battle/AppendOrderHandler.php`, `backend/Http/Handlers/Battle/PersistHostCyclesHandler.php`, `backend/BattleStorage.php`, `backend/Router.php`, `backend/tests/AdminCommandRecordTest.php` (new), `app/js/LobbyClient.ts`

- [x] `BattleStorage`:
  - `isAdminCommandOrder($order)`: mirrors `isAdminCommandOrder` in TS;
  - `adminCommandIdHash($commandId)` = `sha1('admin_command|' . $commandId)`;
  - `findOrderRowByIdHash($lobbyId, $gameId, $idHash)`: pending or applied, returns `atTick`;
  - `adminCommandGrantsUnitControl(...)` (D4).
- [x] `AppendOrderAccept::tryAppend` gets an optional `bool $skipUnitOwnerCheck = false`. When the snapshot owner check fails, it consults `adminCommandGrantsUnitControl` before rejecting (D4).
- [x] `AppendAdminCommandHandler`: route `POST …/orders/admin-command` in `Router.php` next to the reaction-claim route. Implement the checks, idempotency and reply of D4; split out a static `record(...)` the PHP test drives without HTTP (as `AppendReactionClaimHandler::record`).
- [x] `AppendOrderHandler` and `PersistHostCyclesHandler` refuse admin rows (`'admin commands are recorded via /orders/admin-command'`).
- [x] `LobbyClient`:
  - `appendAdminCommand(lobbyId, gameId, body)`, matching `BattleApi.appendAdminCommand`; never throws, `request_failed` on error, same shape as `appendReactionClaim`;
  - `joinLobby` option `adminJoinInProgress?: boolean`, sent as `{ adminJoinInProgress: true }`, combinable with `adminBypassQuestParty`. Step 9 implements the server side.
- [x] Write `backend/tests/AdminCommandRecordTest.php` (style of `ReactionClaimRecordTest.php`):
  - record → row in pending with the expected body / idHash / `finalized`;
  - a repeat with another `atTick` returns `alreadyRecorded` and the original `atTick`;
  - a non-admin issuer is rejected;
  - `tick_in_past` is rejected;
  - merge-applied moves the row;
  - after a recorded `takeControl`, an ordinary order for that unit from the issuer passes the owner check even though the snapshot says otherwise;
  - `POST /orders` with an admin body is refused.
- Verify: `php backend/tests/AdminCommandRecordTest.php`, `php backend/tests/ReactionClaimRecordTest.php`, `php backend/tests/BattleStorageOrderOverlayTest.php`
- Step 5 notes (worker): done; PHP tests pass (AdminCommandRecordTest, ReactionClaimRecordTest, BattleStorageOrderOverlayTest); LobbyClient eslint/tsc clean. AppendAdminCommandHandler::record($storage,$lobbyId,$gameId,$issuerPlayerId,bool $issuerIsAdmin,$commandId,$atTick,array $command). rejectedReason values: not_admin, bad_command_id, bad_command, tick_in_past, tick_ahead_of_host. Non-numeric issuer = non-admin. Step 7: use the reply's atTick when alreadyRecorded. joinLobby sends adminJoinInProgress only when true; Step 9 does the server side.

### Step 6: Admin target-pick tool (generalizes AdminMoveDebugTool)
Depends on: none
Model: sonnet
Files: `game/interaction/tools/AdminTargetPickTool.ts` (new), `game/interaction/tools/AdminTargetPickTool.test.ts` (new), `game/interaction/tools/AdminMoveDebugTool.ts` (delete), `game/interaction/PlayerInteractionManager.ts`, `game/interaction/InteractionTool.ts`

- [x] `AdminTargetPickTool` takes this request:
  ```ts
  export type AdminTargetPickRequest =
      | { mode: 'point'; label: string; onPicked: (pick: { x: number; y: number }) => void; onCancel?: () => void }
      | { mode: 'unit'; label: string; filter?: (unit: Unit) => boolean; onPicked: (pick: { unitId: string }) => void; onCancel?: () => void };
  ```
  - A canvas click resolves the world point (`camera.screenToWorld`) or the topmost living unit under the cursor passing `filter`. Reuse the existing unit hit test used by the debug unit selector or targeting; extract it to a shared helper only if none is exported.
  - It calls `onPicked`, then clears the pick. Escape or right-click cancels (`onCancel`).
  - In unit mode, hovering outlines the candidate via `renderer.setDebugUnitOutline`.
  - The tool never touches the engine.
- [x] `PlayerInteractionManager` + `IPlayerInteractionManager`: add `adminTargetPick` (getter), `setAdminTargetPick(req | null)`, `clearAdminTargetPick()`. Keep `adminMovePendingUnitId` / `setAdminMovePendingUnitId` / `clearAdminMovePending` as **temporary shims** (the old debug bridge still calls them; Step 10 deletes them): the shim sets a point pick whose `onPicked` calls `engine.adminMoveUnit` (still present until Step 12). Delete `AdminMoveDebugTool.ts`.
- [x] Write `AdminTargetPickTool.test.ts`:
  - point mode returns the world point;
  - unit mode returns the unit under the cursor and ignores filtered or dead units;
  - cancel calls `onCancel` and clears;
  - a click with no unit in unit mode keeps the pick active.
- Verify: `game/interaction/tools/AdminTargetPickTool.test.ts`
- Step 6 notes (worker): done; eslint/tsc clean in its files. Reuses getUnitAtPosition from abilities/targeting. The tool clears the pick BEFORE calling onPicked/onCancel (so onPicked may chain a new pick); setAdminTargetPick replaces without calling the old onCancel. Step 10: when deleting the shims also delete the _adminMovePendingUnitId field, its getter and the reset line in clearAdminTargetPick.

### Step 7: Sync protocol: AdminCommandController + BattleNet/BattleSession wiring
Depends on: Step 1, Step 2, Step 5
Model: opus (admin → host → peers ordering, plane holds on every role, played-ahead recovery)
Files: `game/battlenet/AdminCommandController.ts` (new), `game/battlenet/AdminCommandController.test.ts` (new), `game/battlenet/BattleNet.ts`, `game/battlenet/types.ts`, `game/battlenet/index.ts`, `game/battlenet/constants.ts`, `game/BattleSession.ts`, `game/sessionEngineBinding.ts`, `game/sessionOrders.ts`

- [x] `constants.ts`: `ADMIN_COMMAND_RESEND_MS = 1000`, `ADMIN_COMMAND_ISSUER_TIMEOUT_MS = 15000`, `ADMIN_COMMAND_NONHOST_HOLD_MS = 8000`.
- [x] `AdminCommandController`: implement every role exactly as in Design D3, structured like `ReactionClaimController`:
  - deps: `isHost`, `playerId`, `hostPlayerId`, `session`, `send`, `isHostLinkUp`, `recordCommand`, `requestResync`, `onChanged`, injectable clock and timers for tests;
  - methods: `issue(command)`, `handleMessage(from, msg)`, `isHoldFor(plane)`, `handlePlaneOpened(plane)`, `handlePlaneClosed(planeId)` (an issuer entry becomes `applied` once `session.hasAdminCommand`), `handleSkippedPastAdminCommands(ids)`, `getEntries()`, `dispose()` (timers).

  The host's hold is set **synchronously** before any await. Results count only from `hostPlayerId`.
- [x] `BattleNet`:
  - construct the controller (`send: args.sendAdminCommandMessage`);
  - `recordAdminCommand(...)`: host only, `api.appendAdminCommand`, `hostUnackedAppends` key `admin_command|<id>`, local apply through `session.applyRemoteOrders` with the server's idHash and `atTick`, `appliedOrderIdHashes`, `sendSyncNudge('order-appended')`, `flushPendingHostMerges` in `finally`;
  - public `issueAdminCommand`, `getAdminCommands`, `canIssueAdminCommands` (= `isHost || isHostLinkUp()`), `handleAdminCommandMessage`, `isAdminCommandHoldFor(plane)`, `handleParallelPlaneOpened(plane)`;
  - forward `handleParallelPlaneClosed` to the controller too;
  - emit `'admin-commands-changed'`;
  - after each `session.applyRemoteOrders`, pass `skippedPastAdminCommandIds` to the controller (resync).

  Export the new names from `battlenet/index.ts`.
- [x] `BattleSession`: `evaluateAdminCommand(payload)` (→ `validateAdminCommand` on the canonical engine), `hasAdminCommand(commandId)` (→ `orderMgr.hasAdminCommand`), `getCanonicalOpenPlane()` (engine's `waitingForOrders` when not previewing; while an ITS preview runs, the mark's plane). Check whether an existing helper already gives the canonical plane before adding one.
- [x] `sessionEngineBinding.ts`:
  - `parallelResumeHold` for **all roles** = host claim hold OR `netAdapter.isAdminCommandHoldFor(plane)`;
  - in `finalizeEngine`'s `setOnWaitingForOrders` (skipped while previewing), also call `session.netAdapter?.handleParallelPlaneOpened(info)`.

  Confirm that ITS previews stop at a held plane rather than spinning; document what you find in the controller header.
- [x] `sessionOrders.ts` `applyRemoteOrdersFor`: when a non-host skips a past-tick row that `isAdminCommandOrder`, add its commandId to `skippedPastAdminCommandIds`. The held-order path (`applyHeldRemoteOrdersFor`) needs no change: it goes through `queueOrder`, which routes admin rows.
- [x] Write `AdminCommandController.test.ts` (fake session, fake clock, as `reactionClaimController.test.ts`):
  - **host on an open plane:** request → hold → record → row applied → result broadcast → hold released → `retryParallelResume`;
  - **host with no plane:** waits, holds the next plane on `handlePlaneOpened`;
  - **admin-is-host:** local issue broadcasts the request and records with no mesh hop;
  - **host rejects:** invalid command → rejected result, no record;
  - **record failure** → rejected;
  - **duplicate request** after the result → result re-broadcast, no second record;
  - **non-host holds:** holds while a request is unanswered, releases at the 8 s timeout; holds the accepted plane until `hasAdminCommand`;
  - **non-host played ahead** → `requestResync('admin-command-played-ahead')`; skipped past rows → resync;
  - **issuer:** resend every 1 s, `failed` after 15 s, `applied` once the row lands;
  - **no link:** `issue` returns `null` when the host link is down.
- Verify: `game/battlenet/AdminCommandController.test.ts`, `game/battlenet/reactionClaimController.test.ts`, `game/BattleSession.applyRemoteOrders.test.ts` (existing)
- Step 7 notes (worker): done; eslint + full tsc clean; battlenet/types.ts needed no change. Host decides on a microtask (never re-enters tryResumeParallel). Non-host 8 s hold window is refreshed by each resend. Host issuer never times out; non-host issuer fails after 15 s. Skipped past-tick admin rows are routed to the controller inside BattleSession.applyRemoteOrders (and the held-row path), not in BattleNet, because the poll path calls it from OrderQueueController. New BattleNet calls are optional (?.()) because test stub adapters are partial; follow-up: add defaults to game/testNetAdapter.ts and drop the ?. . canIssueAdminCommands = host, or (mesh wired + host link up). The host's verdict is advisory (judged against the preview engine during host ITS preview); every client re-validates at apply. Entry status becomes 'applied' when the plane closes with the row queued. Step 15: also run ITS/BattleSession suites that use stubNetAdapter (non-hosts now always have a hold callback).

### Step 8: Mesh bridge + BattlePhase wiring; spectator mount for a late-joining admin
Depends on: Step 7
Model: sonnet
Files: `ui/pages/battlePhase/useAdminCommandMessages.ts` (new), `ui/pages/battlePhase/useAdminCommandMessages.test.ts` (new), `ui/pages/battlePhase/useBattleSessionLifecycle.ts`, `ui/pages/BattlePhase.tsx`

- [x] `useAdminCommandMessages(netRef)`: a copy of `useReactionClaimMessages` with event type `ADMIN_COMMAND_EVENT = 'admin_command'`, and an exported `parseAdminCommandMessage(event)` that validates `kind`, `commandId` (pattern) and, for requests, `adminCommandOf(buildAdminCommandOrder({ commandId, issuerPlayerId: from, command }))`. Inbound messages go to `netRef.current.handleAdminCommandMessage(from, msg)`.
- [x] Thread `sendAdminCommandMessage` through `useBattleSessionLifecycle` into `createBattleNet` (beside `sendReactionClaimMessage`) and call the hook in `BattlePhase.tsx`.
- [x] Check that a lobby player with **no character selection and no units** (the joined admin) mounts BattlePhase without errors: no ability bar or turn prompt for them, free camera, sync status works. Fix any crash in `BattlePhase.tsx`. Report any needed change outside these files as a note rather than making it.
- [x] Write `useAdminCommandMessages.test.ts` for the parser: valid request/result, bad commandId, unknown kind, malformed command → `null`.
- Verify: `ui/pages/battlePhase/useAdminCommandMessages.test.ts`
- Step 8 notes (worker): done; eslint/tsc clean. Parser validates requests with a placeholder issuer 'mesh' (the event carries no issuer); the real issuer is the mesh sender. Spectator mount checked by reading code only: characterSelections reads in battleBootstrap.ts:142 and useBattleSessionLifecycle.ts:133 are guarded; turnIndicatorState handles no local waiter. Camera follow, ability bar and end-turn components NOT traced: cover in the Step 15 browser checklist.

### Step 9: Admin "join battle in progress" lobby flow
Depends on: Step 5
Model: sonnet
Files: `backend/Http/Handlers/JoinLobbyHandler.php`, `backend/LobbyManager.php`, `backend/Lobby.php`, `backend/tests/AdminJoinInProgressTest.php` (new), `app/js/app/joinLobbyWithAdminBypass.ts`, `app/js/app/joinLobbyWithAdminBypass.test.ts` (new), `app/js/components/minionBattlesHomePage/LobbyArchive/LobbyDetail.tsx`, `app/js/components/minionBattlesHomePage/LobbyArchive/LobbyArchiveTab.tsx`, `app/js/components/CampaignHomeScreen/CampaignHomeLobbyArchiveTab.tsx`

- [x] Backend:
  - `Lobby::addPlayer(Player $player, bool $ignoreCapacity = false)`;
  - `LobbyManager::joinLobby(..., bool $adminJoinInProgress = false)`, which skips `isFull` and the quest-party block when set;
  - `JoinLobbyHandler` honours `adminJoinInProgress: true` only for `ROLE_ADMIN` (non-admins get today's errors);
  - a rejoin stays a rejoin.
- [x] Client:
  - `joinLobbyAllowingAdminBypass`: for admins, on "Lobby is full" or the quest-party error, confirm "Join the battle in progress as an admin?" and retry with `{ adminJoinInProgress: true }`. Keep the existing quest-party confirm wording working.
  - `LobbyDetail`: an admin-only "Join Battle" button (`isAdmin` from `useCurrentUser`) calling a new optional `onJoinBattle(lobbyId)` prop, threaded from the campaign home `onJoinLobby` through `LobbyArchiveTab` and `CampaignHomeLobbyArchiveTab`. If `onJoinLobby` does not reach that tab, report the missing prop path as a note.
- [x] Write `backend/tests/AdminJoinInProgressTest.php` (an admin joins a full lobby with the flag; a non-admin with the flag is still refused; a rejoin is unaffected) and `joinLobbyWithAdminBypass.test.ts` (mock client and `window.confirm`).
- Verify: `php backend/tests/AdminJoinInProgressTest.php`, `app/js/app/joinLobbyWithAdminBypass.test.ts`
- Step 9 notes (worker): done; AdminJoinInProgressTest.php passes 9 checks; eslint/tsc clean. New exported LOBBY_FULL_ERROR. 'Join Battle' shows only when onJoinBattle is passed (threaded from CampaignHomeLobbyArchiveTab via LobbyArchiveTab). JoinLobbyHandler's ROLE_ADMIN gate is not covered by a test (needs a session); manager-level refusal is covered.

### Step 10: Migrate debug admin actions onto admin commands
Depends on: Step 6, Step 8
Model: sonnet
Files: `ui/pages/battlePhase/useBattleDebugBridge.ts`, `ui/pages/battlePhase/adminDebugActions.ts` (new), `ui/pages/battlePhase/adminDebugActions.test.ts` (new), `app/js/contexts/DebugConsoleContext.tsx`, `app/js/components/DebugConsole/tabs/DebugUnitsTab.tsx`, `app/js/components/DebugConsole/tabs/DebugWorldModifiersTab.tsx`, `ui/pages/BattlePhase.tsx`, `game/interaction/PlayerInteractionManager.ts`, `game/interaction/InteractionTool.ts`

- [x] `BattleDebugBridge` (in `DebugConsoleContext.tsx`):
  - **remove** `adminHealUnit`, `adminKillUnit`, `adminMoveUnit`, `setWorldModifierDisabled`, `addTestWorldModifier`;
  - **add** `issueAdminCommand(command): string | null`, `getAdminCommands(): readonly AdminCommandEntry[]`, `subscribeAdminCommands(cb): () => void`, `canIssueAdminCommands(): boolean`, `beginAdminTargetPick(req: AdminTargetPickRequest): void`, `cancelAdminTargetPick(): void`, `getAdminTargetPickLabel(): string | null`;
  - remove `adminMovePendingUnitId` state from the context.
- [x] `adminDebugActions.ts`: pure `buildAdminDebugActions({ getNet, getSession })` returning those bridge members. It uses `net.issueAdminCommand`, `net.on('admin-commands-changed')` and the interaction manager's `setAdminTargetPick`, and never touches the engine or `debugLogLocalStateAndSubmitSnapshot`. `useBattleDebugBridge` spreads it in and drops the admin-move polling effect and its params.
- [x] UI:
  - `DebugUnitsTab`: Heal and Kill issue `healUnit` / `killUnit`; Move starts a point pick that issues `moveUnit`; add "Take over" and "Release" for the selected unit; show "Click the map: <label>" while a pick is active.
  - `DebugWorldModifiersTab`: the toggle and "add test modifier" issue `setWorldModifierDisabled` / `addWorldModifier { presetId: 'rainyStorm' }`.
  - Buttons are disabled when `!canIssueAdminCommands()`.
- [x] `BattlePhase.tsx`: stop passing `adminMovePendingUnitId` / `setAdminMovePendingUnitId`. `PlayerInteractionManager` / `InteractionTool`: delete the admin-move shims from Step 6.
- [x] Write `adminDebugActions.test.ts` (fake net and session): heal, kill and move produce the right `AdminCommand`; move goes through a point pick; `canIssueAdminCommands` is mirrored; the engine is never mutated.
- Verify: `ui/pages/battlePhase/adminDebugActions.test.ts`, `game/interaction/tools/AdminTargetPickTool.test.ts`
- Step 10 notes (worker): done; eslint + full tsc clean. buildAdminDebugActions({ getNet, getInteraction }) uses narrow AdminDebugNet / AdminDebugInteraction interfaces. Bridge cleanup also calls clearAdminTargetPick (extra). Units tab re-reads canIssue + pick label on admin-commands-changed and every 200 ms; a selection change cancels a pending pick; one eslint-disable for exhaustive-deps on that effect. All Step 6 shims deleted.

### Step 11: Admin join panel (character / summon / take over / release)
Depends on: Step 10
Model: sonnet
Files: `game/admin/adminCharacterSnapshot.ts` (new), `game/admin/adminSummonCatalog.ts` (new), `game/admin/adminJoinCatalogs.test.ts` (new), `app/js/components/DebugConsole/tabs/DebugAdminTab.tsx` (new), `app/js/components/DebugConsole/AdminJoinBattlePanel.tsx` (new), `app/js/components/DebugConsole/DebugConsole.tsx`, `app/js/contexts/DebugConsoleContext.tsx`, `ui/pages/BattlePhase.tsx`

- [x] `buildAdminCharacterSnapshot(data: CampaignCharacterData, knowledgeKeys?: string[]): AdminCharacterSnapshot`: id, name (fallback "Admin"), `portraitId`, `equipment`, raw `researchTrees`, `researchNodeLevels`; copies, no shared references. `getAdminSummonCatalog(): { characterId; name; isBoss }[]` from `getEnemyUnitDefIds()`, bosses first, then by name.
- [x] `AdminJoinBattlePanel` (props: bridge, lobbyClient, engine accessor, local playerId) with the sections from D6:
  - **Character:** pick → point pick → `joinCharacter`.
  - **Summon:** list + "Bosses only" (default on) + control Me/AI (default Me) + team (default enemy) → point pick → `spawnUnitDef`.
  - **Take over:** unit pick (alive, not owned by me) → `takeControl`.
  - **My controlled units:** units with a control override owned by me → `releaseControl`.
  - **Status:** the command status list.

  Follow `editing-and-creating-components` styling. Include account knowledge keys if `useCurrentUser` exposes them; otherwise omit.
- [x] `DebugAdminTab` registered in `DebugConsole.tsx` (admins in battle only, same gating as Battle Actions, and fall back to Game State when leaving battle). `DebugConsoleContext` gets `requestDebugTab(tabId)` / pending-tab state so other UI can open a tab. `BattlePhase.tsx` shows an "Admin: join battle" button for an admin with no living units; it enables the console and requests the `admin` tab.
- [x] Write `game/admin/adminJoinCatalogs.test.ts`: snapshot builder copies and fills defaults; the catalog lists at least one boss first and only known enemy unit defs.
- Verify: `game/admin/adminJoinCatalogs.test.ts`
- Step 11 notes (worker): done; eslint clean. The panel reads units/controlOverrides via bridge.getSnapshot({ includeGameState: true }) polled every 300 ms (a full engine toJSON per new tick while the Admin tab is open; fine for an admin tool, possible perf follow-up). Summon names are derived from def ids (no display names). lobbyClient/localPlayerId come via DebugConsole's battleOrdersDebug prop. DebugConsoleContext gains requestedDebugTab / requestDebugTab / clearRequestedDebugTab. Join button: admin with no living own unit, polled 1/s.

### Step 12: Delete the old admin engine methods and the adminReason → resync plumbing
Depends on: Step 2, Step 5, Step 7, Step 10
Model: sonnet
Files: `game/GameEngine.ts`, `game/sessionEngineBinding.ts`, `game/sessionOrders.ts`, `game/interaction/PreviewEmissionBuffer.ts`, `game/interaction/PreviewEmissionBuffer.test.ts`, `game/battlenet/BattleNet.ts`, `game/battlenet/FingerprintBatcher.ts`, `game/battlenet/FingerprintBatcher.test.ts`, `game/battlenet/HeartbeatTerminalReconciler.ts`, `game/battlenet/HeartbeatTerminalReconciler.test.ts`, `game/battlenet/types.ts`, `app/js/LobbyClient.ts`, `backend/BattleStorage.php`, `backend/Http/Handlers/Battle/GetHeartbeatHandler.php`

- [x] `GameEngine`: delete `adminHealUnit`, `adminKillUnit`, `adminMoveUnit`, `pendingAdminReason`, and the `adminReason` parameter of `onTickComplete` / `setOnTickComplete`. Keep `FingerprintEvent.ADMIN_STATE_CHANGE` (now used by `applyAdminCommand`). First grep the repo (excluding `.claude/worktrees/`) to confirm there are no callers.
- [x] Remove `adminReason` from `sessionEngineBinding` (both timelines), `PreviewEmissionBuffer` (record and type) and its test, `sessionOrders` (preview fingerprint flush), `BattleNet.queueFingerprint`, `FingerprintBatcher` and its test, and the `LobbyClient` fingerprint body type.
- [x] Remove `hostFingerprintAdminReason` from `battlenet/types.ts`, the `BattleNet` heartbeat parse and `HeartbeatTerminalReconciler` (resync reason becomes `'hash-mismatch'`), plus its test.
- [x] Backend: `BattleStorage` stops storing and returning `adminReason` on fingerprints (legacy rows that carry it are ignored); `GetHeartbeatHandler` drops `hostFingerprintAdminReason`.
- [x] Grep `app/js` and `backend` for `adminReason|AdminReason|adminHealUnit|adminKillUnit|adminMoveUnit|adminMovePending`; there must be no hits outside docs. No new test file: this is a deletion step, and its coverage is the updated existing tests.
- Verify: `game/interaction/PreviewEmissionBuffer.test.ts`, `game/battlenet/FingerprintBatcher.test.ts`, `game/battlenet/HeartbeatTerminalReconciler.test.ts`, `game/battlenet/BattleNet.test.ts`
- Step 12 notes (worker): done; eslint clean, php -l ok, final grep clean in app/js and backend. New signature queueFingerprint(tick, fp, paused, token); resyncs now pass 'hash-mismatch'. BattleStorage ignores legacy adminReason rows. Orchestrator fixed stale 5-arg calls outside Step 12's files: BattleNet.test.ts lines 2941, 4449 and itsTimeline.test.ts lines 134-135.

### Step 13: High-level coverage: AbilityTest scenarios, lockstep and replay round trip
Depends on: Step 2, Step 3, Step 4, Step 7
Model: sonnet
Files: `testing/scenarios/general/adminCommands.ts` (new), `testing/scenarios/registry.ts`, `game/adminCommandLockstep.test.ts` (new), `replay/adminCommandReplay.test.ts` (new)

- [x] Write `testing/scenarios/general/adminCommands.ts` (`category: 'general'`, `generalSection: 'Admin Commands'`, slug added to `GENERAL_GROUP_ORDER`), registered in `ALL_ABILITY_TEST_SCENARIOS`:
  - **`admin_join_take_kill`:** a tiny battle with player P1 and two AI dummies. `buildEngine` pre-queues admin rows with `engine.queueOrder(1, buildAdminCommandOrder(...))`: `joinCharacter` for `'admin_p'` at a wall-adjacent click (snaps to an open tile), `takeControl` of dummy A, `killUnit` of dummy B. It asserts: the admin unit exists on team player, owned by `admin_p`, on a passable cell; A is owned by `admin_p` and becomes a waiter; B is inactive.
  - **`admin_summon_boss_ai`:** `spawnUnitDef` of a Boss-tagged def with `control: 'ai'` near P1 (who walks a zigzag). It asserts that the boss exists with `UnitTag.Boss` and the AI acts (it moves or starts a cast within the duration).
- [x] Write `game/adminCommandLockstep.test.ts`:
  - **two engines:** both from the same tiny-battle seed reach the same plane; the same admin row (joinCharacter + spawnUnitDef) reaches each through `applyRemoteOrdersFor` with fake sessions (as `claimStream.test.ts`); after resolving the plane they step 300 ticks with equal fingerprints on every tick;
  - **refresh path:** a third engine built from `toJSON()` at the plane plus the same row matches too;
  - **played-ahead peer:** a non-host engine already past the plane skips the row (reported in `skippedPastAdminCommandIds`).
- [x] Write `replay/adminCommandReplay.test.ts` (pattern of `game/replayRoundTrip.test.ts`): record a live run with an admin row in the order log; `Replay` from the tick-0 state + log reproduces the live fingerprint at the end tick, and so does a seek that starts from a checkpoint before the admin tick.
- Verify: `game/adminCommandLockstep.test.ts`, `replay/adminCommandReplay.test.ts`, and the two scenarios via `npm run test:sim` in Step 15
- Step 13 notes (worker): done; its two new test files pass (8/8, run once by the worker), eslint clean. 'Becomes a waiter' not asserted in the scenario (runner auto-resolves pauses; covered by controlOverrides.test.ts). Lockstep test also runs both scenarios via runScenarioHeadless. NOTE: in the tiny-battle harness, GameEngine.fromJSON(toJSON()) does not reproduce the live getRuntimeFingerprintHex() even without admin rows, so the refresh test compares two refreshed peers and the checkpoint-seek test compares toJSON end state instead of fingerprints. Likely the running hash lives outside toJSON (checkpoint envelope synchash); Step 15 should confirm it is pre-existing, not a regression.

### Step 14: Docs
Depends on: Step 7, Step 10, Step 11, Step 12
Model: sonnet
Files: `game/admin/AGENTS.md` (new), `.claude/skills/game-sync-data-flow/SKILL.md`, `.cursor/skills/game-sync-data-flow/SKILL.md`, `app/js/components/DebugConsole/SKILL.md`, `docs/game-sync-plan.md`

- [x] `game/admin/AGENTS.md` (follow `writing-nested-agents-files`). Content:
  - an admin command is an order row;
  - how to add a new command kind: type, kind code, validation, handler, UI;
  - the determinism rules: payload read only via `adminCommandOf`, fingerprint on kind + id, applied before unit orders, never clamped;
  - the building blocks it uses.
- [x] `game-sync-data-flow` skill (both copies): an "Admin commands" subsection beside the Reaction-claim notes (endpoint, mesh messages, holds, played-ahead resync, owner-check fallback); remove any `hostFingerprintAdminReason` mention. `docs/game-sync-plan.md`: the same removal plus a short pointer. Debug Console `SKILL.md`: the Admin tab and the bridge API change.
- Verify: none (docs only)
- Step 14 notes (worker): done (docs only). No adminReason mentions existed in the sync docs. The .cursor game-sync-data-flow copy has pre-existing stale links to game/BattleNet.ts (left alone). Orchestrator added the game/admin/ row to app/js/games/minion_battles/AGENTS.md.

## AbilityTest coverage

Two high-level scenarios (Step 13) cover the engine side end to end, cheaply and deterministically:
- `admin_join_take_kill`: a joined character spawns from a self-contained payload at a snapped click point, take-over makes an enemy a player waiter, and kill fires death behaviour.
- `admin_summon_boss_ai`: a summoned boss under AI control behaves like a spawned enemy.

The sync properties (same tick on every client, refresh, replay, played-ahead recovery) are not scenario-shaped. They are covered by `game/adminCommandLockstep.test.ts`, `replay/adminCommandReplay.test.ts` and `game/battlenet/AdminCommandController.test.ts`. The existing `lanterniteDeath` scenarios cover the migrated kill path.

## Parallel layout

| Wave | Steps | Notes |
|------|-------|-------|
| 1 | Step 1 | Contracts: types, order shape, wire messages |
| 2 | Steps 3, 4, 5, 6 | Character spawn + placement (opus), control overrides, backend + LobbyClient, pick tool; disjoint files |
| 3 | Steps 2, 9 | Engine apply (opus, needs 3 and 4); lobby join flow (needs 5) |
| 4 | Step 7 | Sync protocol (opus, needs 2 and 5) |
| 5 | Steps 8, 13 | Mesh bridge + BattlePhase spectator mount; scenarios and lockstep/replay tests (need 2, 3, 4, 7) |
| 6 | Step 10 | Debug actions migrated (needs 6 and 8; touches BattlePhase after 8) |
| 7 | Steps 11, 12 | Admin join panel; old plumbing deleted (disjoint files) |
| 8 | Step 14 | Docs |
| 9 | Step 15 | Final verification |

Shared-file chains, which the dependencies enforce:
- `game/battlenet/types.ts`: Steps 1 → 7 → 12.
- `game/GameEngine.ts`: Steps 2 → 12.
- `game/sessionOrders.ts`, `game/sessionEngineBinding.ts`, `game/battlenet/BattleNet.ts`: Steps 7 → 12.
- `app/js/LobbyClient.ts`, `backend/BattleStorage.php`: Steps 5 → 12.
- `PlayerInteractionManager.ts`, `InteractionTool.ts`: Steps 6 → 10.
- `ui/pages/BattlePhase.tsx`: Steps 8 → 10 → 11.
- `DebugConsoleContext.tsx`: Steps 10 → 11.

## Verification

### Step 15: Final verification
Depends on: Step 1, Step 2, Step 3, Step 4, Step 5, Step 6, Step 7, Step 8, Step 9, Step 10, Step 11, Step 12, Step 13, Step 14
Model: sonnet
Files: any file owned by an earlier step, only to fix failures in it (note which step owned it)

- [x] Run `npm run lint:changed` and `npx tsc --noEmit`; fix anything red.
- [x] Run once: `npx vitest run --project unit` with every `Verify:` test file above (Steps 1–4, 6–13, including the existing `replayRoundTrip`, `lockstepDeterminism`, `battleBootstrap`, `npcControl`, `reactionClaimController`, `BattleSession.applyRemoteOrders` and `BattleNet` tests). Capture the summary once (`grep -E "Tests|Test Files|×"`).
- [x] Run the PHP tests: `AdminCommandRecordTest.php`, `AdminJoinInProgressTest.php`, `ReactionClaimRecordTest.php`, `BattleStorageOrderOverlayTest.php`.
- [x] Run `npm run test:sim` once (the new Admin Commands scenarios, `lanterniteDeath`, and every scenario that would show a moved initial-state byte from Step 3). Fix failures in the owning step's files.
- Step 15 results: lint:changed (65 files) and tsc clean; one unit run of 28 files, 394/394 tests passed; 4 PHP tests pass; test:sim 215/215 pass (includes the Admin Commands scenarios and lanterniteDeath). No fixes needed, no pre-existing failures. Fingerprint question: pre-existing/by design (fromJSON restores the running hash only from checkpointRuntimeFingerprintHex, which a plain toJSON omits).
- [ ] Manual browser checklist for the user (two sessions, `session-testing` skill):
  - [ ] Join and spawn: a host plays; an admin account joins the lobby mid-battle (full lobby → admin confirm), opens Debug Console → Admin, spawns a character by clicking the map, and both clients stay synced through the next few planes.
  - [ ] Summon and take over: summon a boss under the admin's control and act with it; take over an enemy, act, release it; heal / kill / move a unit from the Units tab; toggle and add a world modifier. No resync banner on either client.
  - [ ] Admin is the host: repeat one command, with no desync.
  - [ ] Refresh: refresh the admin page and then the host page mid-battle. The joined unit is still there and controllable, and no desync appears.
  - [ ] Replay: Lobby Archive → Watch Replay of that lobby shows the admin's unit appearing on the right tick.
