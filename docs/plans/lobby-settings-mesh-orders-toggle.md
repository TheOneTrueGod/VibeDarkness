# Plan: Lobby settings, with a per-lobby switch for mesh orders

> **Status 2026-12-19: built; only the live two-account check is open.** The host can switch "Direct orders" (mesh orders) per lobby from Prepare and from the battle's Options card. The setting is saved in `lobby_settings.json`, then broadcast over the mesh and re-sent to each peer that connects; the highest revision wins. The host always speaks both order paths, so a late client is slower, never desynced. Resend marks now survive a deferral (Step 3 follow-up, done). Still open: the live check in Step 7 and the button's placement on the real Prepare page.

Source: a change to browser plan [0016 Multiplayer feel](../ideas/plans/0016_2026-12-18_multiplayer-feel.md), item **P0.2** (built in [mesh-orders-host-sequencer.md](mesh-orders-host-sequencer.md)).

## Context

Mesh orders (joiner → host over WebRTC) are always on today, behind the compile-time constant `BATTLE_MESH_ORDERS_ENABLED`. The host of a lobby should be able to turn them on or off for that lobby, from the Prepare screen and from the battle's Options card, at any time, with every client following.

This is built as a small **lobby settings** system with one setting in it, so the next per-lobby setting is one registry entry per side (TypeScript, PHP).

### Design

**1. A mixed lobby is already safe, so no barrier is needed.** Today a joiner whose host link is down uses HTTP while another joiner uses the mesh, in the same battle. The setting reuses that:

- **The host always speaks both.** It keeps accepting `battle-order` and broadcasting `battle-batch-closed` whatever the setting says.
- **The setting only tells a joiner which path to use.** Off = the joiner treats the host link as unusable for orders. Switching off runs the existing link-drop path (release holds, poll, POST unconfirmed rows); switching on runs the existing link-up path.
- So a client that hears about the change late is slower for a moment, never desynced.

**2. Server first, then broadcast.** The host POSTs the change; the server stores it and returns a snapshot `{ lobbyId, revision, values }`; the host then broadcasts that snapshot over the mesh. The server is never behind the mesh, and a failed POST changes nothing anywhere.

**3. Every client keeps the newest snapshot** (highest `revision` for its lobby), from any of:

| Source | Covers |
|--------|--------|
| `gameState.lobbySettings` in `GET …/state` | joining, reloading, every poll before the battle |
| `lobby_settings_changed` lobby message | clients with no mesh link (polled about every 2.5 s) |
| `lobby_settings` mesh event | everyone linked, at once |

The host sends the mesh event with `broadcastPeerState`, which the mesh already re-sends to every peer on connect. That is the "hello": a client that links after the broadcast still gets the current snapshot. The race "host clicks, client joins after the broadcast but before the save" cannot happen: the save comes first, and `GET …/state` returns the snapshot together with the message cursor, so a client that read the old value also gets the message.

**4. Its own file.** `lobby_state.json` is read, changed and rewritten without a lock by every message POST, which could drop a settings change. The snapshot is stored beside it in the lobby's save folder: `storage/lobbies/<id>/lobby_settings.json`, written under `flock`. Only the settings endpoint and lobby creation write it. No file = defaults at revision 0.

**5. Carry-over.** Continue to the next mission, quest continue and defeat Retry create a new lobby for the same party; it starts with the finished lobby's settings.

### Contract (names every step codes against)

`app/js/lobbySettings/lobbySettings.ts`:

```ts
export interface LobbySettingValues { meshOrders: boolean }
export type LobbySettingKey = keyof LobbySettingValues;
export interface LobbySettingsSnapshot { lobbyId: string; revision: number; values: LobbySettingValues }
export interface LobbySettingDef { key: LobbySettingKey; label: string; description: string; defaultValue: boolean }
export const LOBBY_SETTING_DEFS: readonly LobbySettingDef[];
export const DEFAULT_LOBBY_SETTING_VALUES: LobbySettingValues; // built from the defs
export function parseLobbySettingsSnapshot(raw: unknown): LobbySettingsSnapshot | null; // unknown keys dropped, missing/mistyped values -> default
export function newestLobbySettings(lobbyId: string, ...candidates: Array<LobbySettingsSnapshot | null | undefined>): LobbySettingsSnapshot | null; // ignores other lobbies; first wins a tie
```

`app/js/contexts/LobbySettingsContext.tsx`:

```ts
export interface LobbySettingsContextValue {
    values: LobbySettingValues;
    canEdit: boolean;          // local player is the host
    saving: boolean;
    update: (patch: Partial<LobbySettingValues>) => void;
}
export const LobbySettingsContext: React.Context<LobbySettingsContextValue | null>;
export function useLobbySettingsOptional(): LobbySettingsContextValue | null;
export function LobbySettingsProvider(props: { lobbyId; playerId; hostPlayerId: string | null; lobbyClient; children });
```

Wire: `POST /api/lobbies/{id}/settings` body `{ settings: Partial<values> }` → `{ success, lobbySettings: snapshot }`. Lobby message type `lobby_settings_changed`, `data` = the snapshot. Mesh event type `lobby_settings`, `payload` = the snapshot. `POST /api/lobbies` accepts optional `copySettingsFromLobbyId`.

`BattleNet`: `BattleNetArgs.meshOrdersEnabled?: boolean` (default true) and `setMeshOrdersEnabled(enabled: boolean): void`.

### Non-goals

- Changing how mesh orders themselves work.
- A per-account default for new lobbies.

## Agent Instructions

This plan is executed by `/jp-implement-plan` (see `.claude/skills/jp-implement-plan/SKILL.md`).

- The **invoking agent is the orchestrator only**: it runs ready steps in parallel workers (Sonnet 5.5 unless the step says `opus`; Opus 5.5 at medium effort), owns this plan file, checks each wave, and reports to the user.
- Each **worker** implements exactly one step, edits only its step's files, **does not edit this plan file**, reports a one-line summary per item, and **stops without spawning agents**.
- **Verification cadence:** workers write tests but **do not run Vitest**. They run `npx eslint <own files>`, and `npx tsc --noEmit` judging only their own files. Between waves the orchestrator runs `npm run lint:changed` and `npx tsc --noEmit`. Tests run once, in the final step. (PHP tests are standalone and fast: the worker that writes one runs it.)
- Vitest, never Jest. Do not commit.
- **Pitfall:** never put settings on the `currentLobby` state object. `WebRtcMeshProvider` rebuilds the whole mesh whenever that object changes.
- Skills: `game-sync-data-flow`, `webrtc-lobby-mesh`, `editing-and-creating-components`, `components-for-the-ui`, `scoped-testing`.

## Steps

### Step 1: TypeScript contracts and client calls
Depends on: none
Model: sonnet
Files: `app/js/lobbySettings/lobbySettings.ts` (new), `app/js/lobbySettings/lobbySettings.test.ts` (new), `app/js/types.ts`, `app/js/MessageTypes.ts`, `app/js/LobbyClient.ts`

- [x] `lobbySettings.ts` exactly as in the contract above. The one def: key `meshOrders`, label "Direct orders", description "Orders go straight between players instead of through the server, so turns resume faster. Turn off if co-op battles get stuck or out of sync.", default `true`. File comment: the PHP mirror is `backend/LobbySettings.php`; to add a setting, add it to both.
- [x] `types.ts`: `GameStatePayload.lobbySettings?: LobbySettingsSnapshot`. `MessageTypes.ts`: `LOBBY_SETTINGS_CHANGED: 'lobby_settings_changed'` plus its schema row (`lobbyId`, `revision`, `values` required).
- [x] `LobbyClient.updateLobbySettings(lobbyId, patch): Promise<LobbySettingsSnapshot>` (throws when the reply does not parse), and an optional trailing `options?: { copySettingsFromLobbyId?: string }` on `createLobby`.
- [x] Tests: parse (valid, missing value, mistyped value, unknown key, malformed snapshot → null) and newest (highest revision, other lobby ignored, nulls, tie).
- Verify: `app/js/lobbySettings/lobbySettings.test.ts`
- Done: as specified. Raw payloads must go through `parseLobbySettingsSnapshot`.

### Step 2: Server storage and endpoint
Depends on: none
Model: sonnet
Files: `backend/LobbySettings.php` (new), `backend/LobbyManager.php`, `backend/Http/Handlers/UpdateLobbySettingsHandler.php` (new), `backend/Http/Handlers/GetLobbyStateHandler.php`, `backend/Http/Handlers/CreateLobbyHandler.php`, `backend/Router.php`, `backend/MessageTypes.php`, `backend/tests/LobbySettingsTest.php` (new)

- [x] `App\LobbySettings`: `DEFAULTS = ['meshOrders' => true]`; pure static `normalize(array $raw): array` (every known key, value kept only when its type matches the default's) and `applyPatch(array $values, array $patch): ?array` (null when the patch has no known key or a mistyped value). File comment points at the TypeScript mirror.
- [x] `LobbyManager`: `getLobbySettings(string $lobbyId): array` (`{lobbyId, revision, values}`; no or broken file → defaults, revision 0); `updateLobbySettings(string $lobbyId, string $playerId, array $patch): array` (snapshot, or `['error' => …, 'status' => 403|400|404]`): only the player equal to `Lobby::getHostId()`; read, patch and write `lobby_settings.json` under `flock(LOCK_EX)`; bump `revision` only when a value changed; on a change `addMessage('lobby_settings_changed', snapshot)` and `persistLobby`. Reads must not see a half-written file (shared lock, or write in place under the lock and read with `LOCK_SH`). `copyLobbySettings(string $from, string $to): void` copies values that differ from the defaults, at revision 1. Validate lobby ids used to build paths (existing lobby only).
- [x] Call `copyLobbySettings` after `createLobby` in `claimQuestContinuationLobby` and `claimMissionRetryLobby`.
- [x] `UpdateLobbySettingsHandler` for `POST /api/lobbies/{id}/settings`: the player is the **session account** (as in `ClaimMissionRetryHandler`), never a body field. Returns `{success, lobbySettings}`. Route it. `GetLobbyStateHandler` adds `gameState.lobbySettings`. `CreateLobbyHandler` copies from `copySettingsFromLobbyId` when the creator is a player of that lobby (ignore otherwise). Add `LOBBY_SETTINGS_CHANGED` to `MessageTypes.php` (required fields, `shouldBroadcast`). Check that `PostMessageHandler` does not let a client post a forged `lobby_settings_changed`; report if it does.
- [x] `backend/tests/LobbySettingsTest.php` in the style of `MissionRetryClaimTest.php` (cleans up its lobbies): defaults at revision 0; host change bumps the revision, persists and adds one message; same value again changes nothing; guest → 403; unknown key and mistyped value → 400 with nothing written; a message added afterwards does not affect the settings; retry and copy carry values over.
- Verify: `php backend/tests/LobbySettingsTest.php`, `php backend/tests/MissionRetryClaimTest.php`, `php backend/tests/QuestContinuationClaimTest.php`
- Done: all items; `lobby_settings.json` read under `LOCK_SH`, written under `LOCK_EX`; ids validated; `PostMessageHandler` refuses unknown types so the message cannot be forged; PSR-4 autoload needs no dump. The three PHP tests pass. Quest-continue carry-over has no assertion of its own.
- **Orchestrator fix:** the worker had put `gameState.lobbySettings` in the "Lobby not found" branch, so `GET …/state` never returned it. Moved, and `LobbySettingsTest.php` now calls the handler.

### Step 3: BattleNet follows the setting
Depends on: none
Model: opus (sync-sensitive: switching order paths mid-pause, mid-preview and with rows in flight)
Files: `app/js/games/minion_battles/game/battlenet/BattleNet.ts`, `app/js/games/minion_battles/game/battlenet/MeshOrderFollower.ts`, `app/js/games/minion_battles/game/battlenet/constants.ts`, `app/js/games/minion_battles/game/battlenet/types.ts`, `app/js/games/minion_battles/game/battlenet/BattleNet.meshOrders.test.ts`, `app/js/games/minion_battles/game/battlenet/MeshOrderFollower.test.ts`, `app/js/games/minion_battles/game/battlenet/meshOrders.toggle.test.ts` (new)

- [x] Remove `BATTLE_MESH_ORDERS_ENABLED`; the sequencer (host) and follower (joiner) are always built. Add `BattleNetArgs.meshOrdersEnabled?: boolean` (default `true`) and `BattleNet.setMeshOrdersEnabled(enabled)`.
- [x] Joiner: one private "host link usable for orders" predicate = `isHostLinkUp() && meshOrdersEnabled`. `isMeshSequenced()` and `noteHostLinkMaybeChanged()` (and its `lastHostLinkUp` memory) use it; `setMeshOrdersEnabled` stores the value, logs one line when it changes and calls `noteHostLinkMaybeChanged()`. `isHostLinkUp()` itself stays as is: reaction claims and admin commands do not depend on this setting. On switching on, also force one poll.
- [x] Joiner, while off: a `battle-batch-closed` applies no rows, checks no fingerprint and requests no resync. The follower only remembers the tick as closed (so turning the setting on never holds a pause the host already closed). Results for rows still in flight are handled as today. Check the queued-during-preview batch-closed messages, pending fingerprint checks and `unconfirmed` rows for a switch in either direction; nothing sent may be lost and nothing may be applied twice.
- [x] Host: behaviour does not depend on the setting (it always accepts orders and broadcasts closes); it stores the value for the debug bridge. Say why in the doc comment (design point 1). Add `meshOrdersEnabled` to the sync debug bridge.
- [x] Tests: replace the "kill switch off" case with `meshOrdersEnabled: false` (POSTs, no hold, not sequenced). `meshOrders.toggle.test.ts`: off while a pause is held releases it and POSTs the unconfirmed row once; off ignores a batch-closed without a resync; on again sequences the next submit and holds the next pause but not one closed while off; toggling twice or to the same value does nothing extra; off during an ITS preview; link down + off + on stays on HTTP until the link returns; host with the setting off still accepts an order and broadcasts the close.
- Verify: `BattleNet.meshOrders.test.ts`, `MeshOrderFollower.test.ts`, `meshOrders.toggle.test.ts`, `meshOrders.twoClient.test.ts`, `BattleNet.test.ts`, `PollLoop.meshCadence.test.ts` (all in `game/battlenet/`)
- Done: `isHostLinkUsableForOrders()` (setting and link) drives `isMeshSequenced` and the link-change path; `MeshOrderFollower.setOrdersEnabled`; `meshOrders.toggle.test.ts`. The six Verify files pass.
- **Also changed:** falling back to HTTP clears the cached `expectingFromPlayerIds` (it can be one slow poll old, and the HTTP submit gate would drop an order). Applies to real link drops too.
- **Known limits:** a switch-on just after the host closed a batch may wait up to one sequenced poll (~3 s) for its rows; a switch-on during recovery takes its link-up mark before the reload, so one pause may wait for a heartbeat.
- **Orchestrator follow-up (fixed, `unsettledMeshResends`, with a test):** a re-sent row deferred on `tick_ahead_of_host` lost its `meshResend` mark, so a later `tick_in_past` would resync. Toggling makes this more common.

### Step 4: Settings context and distribution
Depends on: Step 1
Model: sonnet
Files: `app/js/contexts/LobbySettingsContext.tsx` (new), `app/js/contexts/LobbySettingsContext.test.tsx` (new), `app/js/contexts/GameSyncContext.tsx`, `app/js/App.tsx`, `app/js/app/useNextMissionHandoff.ts`

- [x] `GameSyncContext`: on a `LOBBY_SETTINGS_CHANGED` message, patch `gameState.lobbySettings` with the newest of the current and parsed snapshots, without a full fetch (it must work during battle, where full fetches are off). A full fetch that started earlier must not bring an older snapshot back.
- [x] `LobbySettingsProvider` (inside `GameSyncProvider`, so it can use `useGameSync` and `useWebRtcMesh`): current snapshot = `newestLobbySettings(lobbyId, from game state, from mesh, from own save)`; `values` fall back to the defaults. Subscribe to the `lobby_settings` mesh event and accept it only from `hostPlayerId`. `update(patch)`: host only, ignored while saving; `lobbyClient.updateLobbySettings`, keep the returned snapshot; on failure show an error toast and change nothing.
- [x] Host: in an effect, `broadcastPeerState('lobby_settings', snapshot, null)` whenever the known snapshot changes (including the first one loaded, and on becoming host), so the mesh re-sends it to each peer that connects. Non-hosts never send. Memoize the context value.
- [x] `App.tsx`: mount the provider around `GameScreen` / `DebugConsoleInGame`, with `hostPlayerId` from `players` (the `isHost` one). `useNextMissionHandoff`: the non-quest continue passes `copySettingsFromLobbyId: oldLobbyId`.
- [x] Tests (mock the mesh and game-sync hooks): newest wins across sources; a mesh snapshot from a non-host or another lobby is ignored; `update` saves, then broadcasts the server's snapshot; a failed save keeps the old value; a non-host cannot update or broadcast.
- Verify: `app/js/contexts/LobbySettingsContext.test.tsx`
- Done: as specified. The repo has no DOM test environment (no jsdom / testing-library), so the mesh-accept and save logic are exported helpers (`acceptHostSnapshot`, `saveLobbySettingsPatch`) with direct tests, plus `renderToStaticMarkup` tests. The broadcast effect itself is only covered by the live check.
- **Note for Step 5:** tests must use `renderToStaticMarkup` or pure helpers; events such as Escape and clicks cannot be tested in Vitest here, so check them in the Storybook.

### Step 5: Settings UI
Depends on: Step 1, Step 4
Model: sonnet
Files: `app/js/games/minion_battles/ui/components/OptionRow.tsx` (new), `app/js/games/minion_battles/ui/components/BattleOptionsCard.tsx`, `app/js/games/minion_battles/ui/components/lobbySettings/LobbySettingsList.tsx` (new), `app/js/games/minion_battles/ui/components/lobbySettings/LobbySettingsButton.tsx` (new), `app/js/games/minion_battles/ui/components/lobbySettings/LobbySettings.test.tsx` (new), `app/js/games/minion_battles/ui/pages/CharacterSelectPhase.tsx`, `app/js/testing/testIds.ts`, `app/js/components/minionBattlesHomePage/Ideas/storybook/entries/lobbySettingsStory.tsx` (new), `app/js/components/minionBattlesHomePage/Ideas/storybook/entries/turnPlaqueStory.tsx`, `app/js/components/minionBattlesHomePage/Ideas/storybook/storybookEntries.ts`, `.claude/skills/components-for-the-ui/SKILL.md`

- [x] Move `OptionRow` out of `BattleOptionsCard.tsx` into its own file, unchanged. `LobbySettingsList` reads `useLobbySettingsOptional()`, renders one `OptionRow` per `LOBBY_SETTING_DEFS` entry, disabled when `!canEdit` or `saving`, with the line "Only the host can change these." for non-hosts. With no provider it renders nothing.
- [x] `BattleOptionsCard`: under the player's own options, a divider, a "Lobby Settings" heading and `LobbySettingsList`; nothing at all without a provider.
- [x] `LobbySettingsButton`: a small "Settings" button (gear icon + label) that opens a popover titled **Lobby Settings** holding `LobbySettingsList`. Closes on outside click and Escape, like `SettingsMenu`. It opens upward and must not be clipped by the bottom band's overflow (use a portal if the band clips). Shown to everyone; read-only for non-hosts. Without a provider it renders nothing.
- [x] `CharacterSelectPhase`: put the button in the **top right of the bottom container** (the bottom band with Edit Character / Ready; on the character-pick view, which has no band, the top right of the footer area), without moving the existing buttons or changing the band's height, and not covering the equipment drawer.
- [x] Test ids for the button, popover and rows. Storybook: new "Lobby Settings" entry (Menu UI) with toggles for host / not host, saving, popover open, and the setting's value; a `lobby` control (none / host / guest) on the Turn Plaque entry. Wrap with `LobbySettingsContext.Provider`; no network. Add the components to the `components-for-the-ui` skill table.
- [x] Tests: host toggle calls `update`; guest rows are disabled with the hint; nothing renders without a provider; the popover opens and closes on Escape.
- Verify: `app/js/games/minion_battles/ui/components/lobbySettings/LobbySettings.test.tsx`
- Done: the popover is portalled (fixed, opens upward), so the bottom band cannot clip it. Checked in the Storybook: opens, toggles, closes on Escape and outside click, guest view is read-only, section shows in the battle Options card. Its placement on the real Prepare page still needs a look in a lobby.

### Step 6: Wire the battle and update the docs
Depends on: Step 3, Step 4
Model: sonnet
Files: `app/js/games/minion_battles/ui/pages/BattlePhase.tsx`, `app/js/games/minion_battles/ui/pages/battlePhase/useBattleSessionLifecycle.ts`, `docs/game-sync-plan.md`, `.claude/skills/game-sync-data-flow/SKILL.md`, `.cursor/skills/game-sync-data-flow/SKILL.md`, `.claude/skills/webrtc-lobby-mesh/SKILL.md`

- [x] `BattlePhase` reads `useLobbySettingsOptional()?.values.meshOrders ?? DEFAULT_LOBBY_SETTING_VALUES.meshOrders`, passes it to `useBattleSessionLifecycle` as `meshOrdersEnabled`, which passes the mount-time value to `createBattleNet` and calls `netRef.current?.setMeshOrdersEnabled(...)` in an effect when it changes. A change between mount and net creation must not be lost.
- [x] Docs: replace every mention of the removed kill switch with the lobby setting. `game-sync-data-flow` (both copies identical) gets a short "Lobby settings" section: storage file, endpoint, the three sources, newest revision wins, the mesh re-send on connect, why a mixed lobby is safe, how to add a setting. `webrtc-lobby-mesh`: add `lobby_settings` to the event list. `docs/game-sync-plan.md`: the sequenced-mode condition includes the setting, and the host always speaks both.
- Verify: covered by tsc and the final step.
- Done: latest value kept in a ref for net creation; `liveNetRef` is cleared on cleanup so a stopped net is never toggled. Both skill copies identical.

### Step 7: Final verification
Depends on: Step 1, Step 2, Step 3, Step 4, Step 5, Step 6
Model: sonnet
Files: none planned (fixes go in the files of the step that owns the failure)

- [x] `npm run lint:changed`, `npx tsc --noEmit`, then every test file on the `Verify:` lines once, plus `BattleSession.applyRemoteOrders.test.ts` and the Storybook tests.
  - Lint and tsc clean; 11 Vitest files / 231 tests pass; PHP 26 + 17 + 4 checks pass.
- [x] Storybook: `/campaign/ideas/storybook/lobby-settings` and `/campaign/ideas/storybook/turn-plaque?options=1&lobby=host`.
- [ ] Live check with two accounts: toggle at Prepare and mid-battle; the joiner's `__minionBattlesSyncDebug.meshSequenced` follows, and no resync happens.

## Parallel layout

| Wave | Steps | Notes |
|------|-------|-------|
| 1 | Steps 1, 2, 3 | TS contracts, PHP, BattleNet; disjoint files |
| 2 | Step 4 | Context; needs 1 |
| 3 | Steps 5, 6 | UI and battle wiring; disjoint files |
| 4 | Step 7 | Final verification |

## AbilityTest coverage

None. The engine does not change. `meshOrders.toggle.test.ts` covers switching at the BattleNet level and the live check covers two real clients.
