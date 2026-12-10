---
name: playwright-e2e
description: Sandboxed Playwright for VibeDarkness — lobby debugging, UI smoke, and expandable agent browser tools. Use when driving the live app headlessly, reproducing lobby/battle issues, or proposing new Playwright helpers.
---

# Playwright (sandboxed browser tooling)

Not part of **`npm run ci`** or Vitest.

**Primary use for agents: debugging lobbies** in a real browser (host/join, phases, battle ticks, Wait, leave) with the same sandboxed Chromium setup as e2e smoke. Also used for UI verification after frontend work.

We can **set up a dedicated testing mission** for Playwright runs when that would help (ask the user / pair on a mission id rather than always using storyline first missions). Expand this toolkit **as needed** — when a lobby-debug or play workflow is awkward, **propose a new script, testid, or helper** (do not wait for the user to invent every tool).

Companion for storage/`lobby_debug` investigation: **debugging-lobbies**.

## Commands

```bash
npm run test:e2e:smoke   # starter sandbox smoke
npm run test:e2e         # all specs under e2e/
npm run account:create   # create/login helper account
npm run play:smoke       # login → host first mission → play to tick 100
npm run playtest         # two-player mission playtest (see jp-playtest skill)
```

Requires Chromium once: `npx playwright install chromium`. Stack: `npm run php` + `npm run dev` (or reuse running servers).

## Local login

The debugging account is `.env.playwright.local` (`PLAYWRIGHT_USERNAME` / `PLAYWRIGHT_PASSWORD`). Use it to log in while debugging the local app, in the browser or in Playwright. The only other account is the second **jp-playtest** player (`PLAYWRIGHT_USERNAME_2` / `PLAYWRIGHT_PASSWORD_2`, `LomithTwo`). For multi-session browser testing, use the **session-testing** accounts (`testuser_a` / `testuser_b`). Use no other account. Create or promote an account only when the user asks. Leave the password in that file. Root `AGENTS.md` ("Live app debugging") points here.

**Manager tabs.** The debugging account (Lomith) and the second jp-playtest player (LomithTwo) have the **Manager** role, so once logged in you can open these Campaign Home tabs and use them for testing (details: **campaign-home-tabs**, "Testing with the staff tabs"):
- **Ideas → Storybook** (`/campaign/ideas/storybook`): real UI components side by side with live controls. Use it to eyeball visual changes. It needs no login, and every control is a URL parameter (`research-cards?node=mighty&pin=1`).
- **Bestiary** (`/campaign/bestiary`): every enemy and its abilities.
- **Ability Test** (`/campaign/ability-test`): runs ability scenarios live with terrain previews.
- **Lobby Archive** (`/campaign/lobby-archive`): read-only past lobbies, logs, user states and performance (clearing a log stays admin-only).

The other staff tabs (Campaign Summary, Players, Terrain Editor) stay admin-only.

## Sandbox

Chromium OS sandbox on; artifacts under `tmp/playwright/`; only localhost Vite/PHP origins; `file://` blocked. Specs must `import { test, expect } from './fixtures/sandboxed'`.

## Selectors: prefer `data-testid`

Canonical ids: **`app/js/testing/testIds.ts`** (mirror for Node scripts: `scripts/testIds.mjs`).

| Test id | Purpose |
|---------|---------|
| `login-username` / `login-password` / `login-submit` / `login-mode-toggle` | Auth form |
| `campaign-tab-{tabId}` | Campaign home tabs (`characters`, `join_mission`, …) |
| `characters-create` / `character-card-{id}` | Characters panel |
| `character-editor-tab-mission-map` / `mission-map-node-{missionId}` / `mission-host` | Host mission |
| `character-select-ready` | Lobby Ready |
| `story-next` / `story-choice-{optionId}` | Story (a post-mission choice selects on click; `story-next` confirms it) |
| `battle-wait` / `lobby-leave` | Battle Wait + Leave |
| `battle-pass` / `battle-ability-card-{abilityId}` | Turn toolbar Pass + hand card (`data-disabled-reason`) |
| `victory-popover` / `victory-popover-continue` | Mission victory |
| `app-logout` | Campaign chrome Log out |
| `music-player` / `music-player-play-pause` / `music-player-skip` / `music-player-readout` / `music-player-volume` / `music-player-mute` | Title-bar music transport |
| `game-session` | Root with `data-game-phase` + `data-game-tick` |

Use `page.getByTestId(...)`. Wait accessible name is **`Wait`** (kbd is `aria-hidden`); `title` still has “Wait (Space)”.

## Agent workflow

1. Prefer testids over copy/CSS.
2. Do not use Playwright instead of Vitest for engine logic.
3. After changes: `npm run lint:changed`, then the relevant Playwright command.
4. Notes from exploratory runs: `tmp/playwright/mission-play-notes.md`, `account-creation-notes.md`.
5. When stuck diagnosing a lobby in-browser, propose the next Playwright capability (e.g. join-as-second-client, pause-at-tick, dump sync bridge, testing-mission host) instead of only manual clicks.
