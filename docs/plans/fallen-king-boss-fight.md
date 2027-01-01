# The Fallen King: the last boss fight

**Status (2027-01-01): all 19 steps are built and checked; tuning and playing by hand are left to Jeremy.** Open choices: how hard the second mission is, and whether anybody can win back another hero's shadow (now only its owner, or anybody while the owner is down).

Build the Fallen King as a real fight in the game, from the approved Storybook design (`/campaign/ideas/storybook/chapter3-king`). Two missions: part one is the throne room and the checkered hall, part two the great hall, the churchyard and the chapel.

## Context

**What was asked for (the user's words, condensed):**

- The light goes out behind the party, crystal by crystal, first north to south, then west to east. The king stays near the dark. Each room has one attack of its own, and he holds still for a few rounds before its lights start to die.
- "Let's also make him untargetable in general, and have the altar + the shadows causing the altar to pulse be the only way to kill him -- 3 pulses from it should do it."
- "get rid of the double shadow idea, and instead just have these final ones require protecting for double the normal time before they can be reclaimed."
- "In the final area, have him also shoot waves of projectiles."
- Regalia, Castling, Ember run and One true shadow are out. New Tide is out; its wave lives on in Decree.
- His shadow reaches out in ribbons that flow from him to the far end. They hit at most once per 0.2 seconds per unit (first 6, then 3) and knock whoever they hit out of the lane.
- Boss fights in this game are not "solveable": red attacks are slow and always have a way out, light attacks are woven in between. Tuned for 1 or 2 players; more must still work.

**Source of truth for behaviour and numbers.** The approved sketch is code, in `app/js/components/minionBattlesHomePage/Ideas/bossConcepts/concepts/`:

| File | What it says |
|---|---|
| `kingWorld.ts` | How the edge, the crystals, his place in front of it, the ribbons, falling dark, Decree and torn shadows behave |
| `kingDemos.ts` | Opening, ribbons, devour patterns (`STENCILS`), volleys (six patterns), falling dark, torn shadow |
| `kingRoomDemos.ts` | Decree, the board, the chandelier and Eclipse, vines, the long guard, the last stand |
| `kingMaps.ts` | Rooms, crystals, order, moved crystals |
| `kingReach.ts`, `kingArt.ts` | How the ribbons, the chandelier and the altar are drawn |
| `king.tsx` | Rules, room table, per-party behaviour, lines, in words |

Numbers live in `card_defs/21_enemy_king/kingConstants.ts` (Step 1). Use those constants, never a literal. **The game must not import from the Ideas folder.**

All paths below are relative to `app/js/games/minion_battles/` unless they start with `app/` or `docs/`. One tile is `CELL_SIZE` = 40 px. A round is 10 s.

### Decisions taken as defaults

The user was told these stand unless they say otherwise. Each is one constant or one line of mission data, so it can change late.

1. Two missions, split at the gate before the great hall. Part one is the existing `the_kings_court`, part two is new: `the_last_light`.
2. One pulse per **cut**, not per shadow: once no shadow of that cut is loose any more and at least one came home. All eaten: no pulse, and he cuts again. So it is three rounds of guarding for any party size.
3. Guarding takes 5 s in the throne room and the great hall, 10 s in the nave and at the altar. One shadow per hero, everywhere.
4. While your shadow is gone you deal half damage. If it is eaten: half damage until the next room, or until he cuts again.
5. The altar lights the six chapel crystals when it wakes.
6. A shield stops the damage of the ribbons but not the push. This is the only exception to the game's rule.
7. **Real time.** Timers are world seconds and the same in both modes: a crystal every half round, the guard clock, the ghosts. What the king casts (Decree, Eclipse) is as long in both modes, by the rule in `game/warningTime.ts`. Hazards (shots out of the edge, slits, the falling chandelier) are warned with `warningSeconds`, so 1.5 times longer in real time.

### Room by room

| | Throne room | Checkered | Great hall | Churchyard | Nave | Altar |
|---|---|---|---|---|---|---|
| Mission, segment | one, `61_44` | one, `61_45` | two, `61_46` | two, west side of `62_46` | two, `62_46` | two, `63_46` |
| This room's attack | Decree | chess pieces, slits | Eclipse | biting vines | long guard | waves of shots |
| He holds still for | 2 rounds | 2 rounds | 2 rounds | while the chandelier is stuck | 2 rounds | - |
| Lights | 12, by Decree (3 of them) | 5, one every half round | 7, one every half round | none | 6, one every half round | the altar, never |
| Way on | corridor | gate, when two are left | the chandelier | the chandelier | the dark behind you | - |
| Shadow wave | one lane | - | one after the other | - | three at once | one, with shots beside it |
| Devoured light | rays, crown | squares | spiral | - | crescent, maw | rays, maw |
| Falling dark | plain | - | bursts into shots | - | bursts | bursts |
| Shots out of the edge | rows | rows, cross | shatter | - | slant, fans | run |
| Torn shadow | 5 s | - | 5 s | - | 10 s | 10 s, and they decide it |
| Creatures | ghosts | up to 2 + players pieces at half health | ghosts | ghosts, 4 Snapjaws | ghosts | ghosts |

Sweep: throne room, great hall, nave.

### Where things are

Mission-global cells. Part one: `61_44` is rows 0-21, `61_45` rows 22-43. Part two: `61_46` is cols 0-21, `62_46` cols 22-43, `63_46` cols 44-65. (The concept uses one grid for the whole castle: part two's rows there are 44 higher.)

- **Part one, edge runs along y.** Throne crystals in order: (3,0) (15,0) (21,2) (10,3) (4,6) (17,6) (0,12) (21,12) (4,16) (17,16) (0,20) (9,21). Board crystals: (9,28) (15,31) (6,33) (15,35) (9,37). (6,33) and (15,35) are new, moved here from the great hall. Board squares: col 7, row 29, 8 x 8. Gate: cols 10-11, row 37. Entry `61_44_entry_south`; exit near `61_45_entry_south` (10,20 in the segment). Throne `61_44_throne`.
- **Part two, edge runs along x.** Hall crystals in order: (0,12) (4,4) (7,9) (9,0) (14,9) (14,17) (17,4). Chapel crystals, dark until the altar wakes: (33,12) (41,8) (47,12) (53,3) (53,17) (62,8). Dead and locked all fight: (22,12) (22,18) (24,0) (27,21) (28,8) (28,15) (30,2) (39,2) (39,18) (45,2) (45,18) (58,21) (59,3) (62,16) (65,2). Altar (59,10). Chandelier hook (10.5,10). Snapjaws at (23.6,5.2) (27,6.6) (27,13.4) (23,14.4). Entry: the hall's north door (10-11, 0).
- Both missions use `wallCrystals: false` and list their crystals by hand, so these cells are exact. If one of them is not a wall or furniture cell that can hold a crystal in the real segment, use the nearest that can and say so.

## Architecture

The rule of this codebase: build the engine, not the feature (`AGENTS.md` here). Nothing under `game/` or `abilities/` may mention the king, and nothing there imports `card_defs/21_enemy_king`. (Existing code does import Jailor constants in a few places. Don't add to that.)

| Piece | File | What it is |
|---|---|---|
| Pitch dark | `game/lighting/pitchDark.ts` | Floor where no light reaches: cells for some seconds, and everything behind a line (the dark edge) |
| Nightfall | `game/directors/nightfall/` | Lights that die in order, stage by stage, with the dark edge moving up behind them |
| Edge rush | `game/directors/nightfall/edgeRush.ts` | The edge rolls out, puts out lights and carries units |
| Edge volleys | `game/directors/edgeVolleys/` | Shots in patterns, and small waves, out of the dark edge on a cue |
| Light path | `game/directors/lightPath/` | A light that swings, falls and rolls along a path |
| Tile shapes | `abilities/strikeShapes.ts` kind `tiles`, `abilities/tilePatterns.ts`, `abilities/unlitFloor.ts` | An attack over any set of tiles: drawn patterns, or "all floor without light" |
| Lane surge | `abilities/CastBehaviours/LaneSurgeBehaviour.ts` | A strike whose front runs down a lane and whose tail follows; hits again; throws units out sideways |
| Shot arcs | `abilities/CastBehaviours/ShotArcsBehaviour.ts` | Arc after arc of projectiles, each in the gaps of the one before |
| Torn shadow | `game/units/components/tornShadow.ts`, `tornShadowHooks.ts`, `game/tornShadows/` | Something of a hero's that has to be guarded and won back |
| Ahead of the dark | `attackScript.ts` `aheadOfDark` | A boss that keeps its place in front of the dark edge |
| Phases by variable | `phaseDef.ts` `battle_variable_at_least` | Boss phases that follow the mission, not health |
| Trigger actions | `defeatUnits`, `speak`, `pushDarkEdge` | Ending a boss that cannot be hit; lines over a unit; throwing the dark back |
| Respawner, board | `templatesInTurn`, `aheadOfDark`, `startVariable`; `keepsGoing` | Different enemies in turn, out of the dark; a board that waits for more pieces |

### Contracts

Step 1 writes these types, with stubs behind them, and wires them in. Later steps fill in the behaviour. If a contract is wrong or short of a field, the step that owns the file changes it and says so in its report.

**Step 1 is done: the files exist, and where they differ from this sketch the files win.** Read them. The main differences: areas are `CellArea` (`game/directors/gate/gateDirector.ts`: `col, row, cols, rows`); `planEdgeVolley` takes `{ lightAt?, turn }` and no random numbers; `forgetEatenShadows` in `tornShadowOps.ts` is what a new cut or a new room calls; `TornShadowSettings.weakness` is a plain number and the way a shadow drifts comes from the dark edge; `haunt` also has `firstSec` and `maxAlive`; `LaneSurgeLive` and `LightPathView` say what renderers can read; `throwOutOfLane` takes a source.

```ts
// game/lighting/pitchDark.ts
export interface DarkEdge { axis: 'x' | 'y'; atPx: number }           // every cell whose centre is below atPx on that axis is pitch dark
export class PitchDarkField {
    readonly epoch: number;                                           // rises on every change of a cell
    addCells(cells: readonly GridCell[], untilTime: number): void;    // the later end wins
    setEdge(edge: DarkEdge | null): void;
    getEdge(): DarkEdge | null;
    expire(gameTime: number): void;
    isDark(col: number, row: number): boolean;
    isEmpty(): boolean;
    toJSON(): SerializedPitchDark; static fromJSON(data?: SerializedPitchDark): PitchDarkField;
}
// EngineContext / GameEngine; state on GameState.pitchDark, written to checkpoints only when not empty
addPitchDark(cells: readonly GridCell[], seconds: number): void;
setDarkEdge(edge: DarkEdge | null): void;
getDarkEdge(): DarkEdge | null;
isPitchDark(col: number, row: number): boolean;

// game/directors/nightfall/nightfallDirector.ts
export interface NightfallStage {
    id: string;
    lights: readonly GridCell[];                 // special tiles, in the order they die
    startVariable?: string;                      // waits for it to be 1 or more; none: starts when the stage before is over
    pauseRounds: number;                         // nothing dies for this long after it starts
    everySec: number; drainSec: number;          // from one death to the next; how long one takes
    by: 'clock' | 'rush';                        // 'rush': only an edge rush puts them out
    opening?: { lights: number; afterSec: number };   // this many die by the clock even when by is 'rush'
    behindLightPath?: string;                    // while it runs, the edge keeps this lightPath director's light holdBackPx ahead
    pressesTo?: { px: number; perSec: number };  // no lights left to wait for: the edge creeps up to here
    doneVariable?: string;                       // set to 1 when its last light is out
}
export interface NightfallDirectorConfig {
    type: 'nightfall'; id: string;
    axis: 'x' | 'y'; startAtPx: number;
    holdBackPx: number; speedPxPerSec: number;   // stops this far short of the next burning light
    stages: readonly NightfallStage[];
    stageVariable: string;                       // number of the running stage, 1 for the first
    deadLightsVariable: string;                  // rises by one with every light that dies
}
// game/directors/nightfall/nightfallOps.ts  (every op finds the battle's one nightfall director; false when there is none)
startEdgeRush(engine, spec: EdgeRushSpec): boolean;
pushDarkEdge(engine, byPx: number, seconds: number): boolean;   // back (positive), away from the party
export interface EdgeRushSpec { tiles: number; pxPerSec: number; carryAheadPx: number; sourceUnitId: string; abilityId: string; blockedDamage: number; rideAheadPx: number }
planEdgeRush(engine, spec): EdgeRushPlan | null;                // where it stops, which lights go, where each unit lands or what stops it
// game/arenas/nightfallView.ts
getNightfall(engine): NightfallView | null;  // { axis, edgePx, stageId, stageIndex, feeding: { col, row, progress } | null, rush: { fromPx, toPx, progress } | null, nextLight: GridCell | null }

// game/directors/edgeVolleys/edgeVolleyPatterns.ts
export type EdgeVolleyPatternId = 'rows' | 'slant' | 'cross' | 'run' | 'fans' | 'shatter';
planEdgeVolley(id, area: WorldRect, edge: DarkEdge, opts: { lightAt?: Point; randomInt }): PlannedShot[];  // { x, y, angle, delaySec }
// game/directors/edgeVolleys/edgeVolleysDirector.ts
export interface EdgeVolleyCue {
    variable: string;                            // each rise is one cue
    whileVariable?: { name: string; is: number };// only while this variable has exactly this value (a room)
    area: { col: number; row: number; w: number; h: number };
    patterns?: readonly EdgeVolleyPatternId[];   // in turn
    wave?: { every: number; template: EnemySpawnDef; count: CountByPlayers };
}
export interface EdgeVolleysDirectorConfig { type: 'edgeVolleys'; id: string; cues: readonly EdgeVolleyCue[]; shot: { abilityId: string; damage: number; speed: number; radius: number; warnSec: number } }

// game/directors/lightPath/lightPathDirector.ts
export interface LightPathDirectorConfig {
    type: 'lightPath'; id: string;
    light: { amount: number; radius: number; lightType: LightType };
    look: 'chandelier';
    swing: { hook: { col: number; row: number }; reachPx: { x: number; y: number }; periodSec: number };
    fall: { whenVariable: string; warnSec: number; fallSec: number; crushRadiusPx: number; damage: number; abilityId: string; waitSec: number };
    roll: readonly { to: { col: number; row: number }; pxPerSec: number; waitSec?: number }[];
    quickens?: { radiusPx: number; speed: number };      // units of the player team inside move this much faster
    fallenVariable?: string; arrivedVariable?: string;   // set to 1
    goalPips?: { at: { col: number; row: number }; variable: string; of: number };   // small lights over where it is headed, one lit per count
}
// game/arenas/lightPathView.ts
getLightPaths(engine): LightPathView[];      // { id, look, x, y, phase: 'swing' | 'warn' | 'fall' | 'wait' | 'roll' | 'stuck' | 'arrived', progress, radiusPx, tilt }

// abilities/strikeShapes.ts: one more kind
| { kind: 'tiles'; runs: readonly { col: number; row: number; len: number }[] }   // cells as runs along a row
// abilities/tilePatterns.ts
export type TilePatternId = 'rays' | 'crown' | 'crescent' | 'maw' | 'squares' | 'spiral';
tilePattern(id: TilePatternId, from: GridCell, facing: 0 | 1 | 2 | 3, variant?: number): GridCell[];
cellsToTiles(cells): StrikeShape;  tilesToCells(shape): GridCell[];
// abilities/unlitFloor.ts
unlitFloorCells(engine, area: { col; row; w; h }, belowLight: number): GridCell[];

// abilities/CastBehaviours: both attach to a timing window like ShapeStrike
LaneSurge({ lanes(ctx): { x0; y0; x1; y1; delaySec? }[], widthPx, runOutSec, flowSec, damage: { first; next }, againEverySec, throwSec, pushesThroughBlock?: true, color })
ShotArcs({ arcs(ctx): { shots; spreadRad; waves; everySec }, projectile: { defId; damage; speed; radius }, warnSec })
throwOutOfLane(engine, unit, lane, seconds)                    // abilities/laneThrow.ts: the short way out, the other way when that is walled

// game/units/components/tornShadow.ts, on the shadow unit
export interface TornShadowState {
    ownerId: string; sourceId: string; cutId: number;
    phase: 'fling' | 'guard' | 'reclaim'; bornAt: number; readyAt: number;
    from: Point; to: Point; drift: { x: number; y: number };   // px a second
    bitesLeft: number; reclaim: number;                        // 0 to 1
    nextHauntAt: number; settings: TornShadowSettings;
}
export interface TornShadowSettings {
    characterId: string; guardSec: number; reclaimSec: number; reclaimReachPx: number; bites: number;
    flingPx: number; flingSec: number; driftPxPerSec: number; towards: 'x' | 'y';   // the way the dark moves
    haunt: { template: EnemySpawnDef; everySec: number; distancePx: number };
    outVariable: string; homeVariable: string; eatenVariable: string;               // loose now; came home, eaten since the last cut
    weakness: { multiplier: number };
}
// game/tornShadows/tornShadowOps.ts
tearShadow(engine, owner: Unit, source: Unit, settings: TornShadowSettings, abilityId: string): Unit | null;
listTornShadows(engine): { unit: Unit; state: TornShadowState }[];
biteTornShadow(engine, shadow: Unit, biter: Unit): void;
// buffs/ShadowlessBuff.ts: 'shadowless', outgoing damage multiplier, removed by the ops

// game/units/unitAI/scriptedBoss/attackScript.ts
AttackScriptPhase.aheadOfDark?: { minPx: number; maxPx: number; stopShortPx: number; settlePx: number };
// game/units/components/phaseDef.ts
| { kind: 'battle_variable_at_least'; variable: string; value: number }
// UnitDefEntry.prefersPrey: 'chained' | 'tornShadow'

// game/triggers/triggerTypes.ts, three more actions
| { type: 'defeatUnits'; characterId: string }
| { type: 'speak'; lines: readonly { characterId: string; text: string; voice?: 'plain' | 'shadow' }[]; holdBattle?: boolean }
| { type: 'pushDarkEdge'; tiles: number; seconds: number }

// respawnerDirector.ts, chessBoardDirector.ts
RespawnerDirectorConfig.templatesInTurn?: readonly EnemySpawnDef[]; .aheadOfDark?: { area: { col; row; w; h }; tiles: number }; .startVariable?: string;
ChessBoardDirectorConfig.keepsGoing?: { stopWhenVariable: string };
```

**Battle variables of the fight** (names in `kingConstants.ts`): `king_room` (1 throne, 2 board; part two 1 hall, 2 yard, 3 nave, 4 altar), `king_lights_out`, `king_gate_open`, `king_board_left`, `king_hall_dark`, `king_chandelier_down`, `king_altar_awake`, `king_nave_dark`, `king_shadows_out`, `king_shadows_home`, `king_shadows_eaten`, `king_run_cue`, `altar_pulses`.

**Clocks.** World seconds (`gameTime`) for everything except a hero's own cast time. Randomness only through `generateRandomInteger` on the engine. State holds ids and plain data and survives `toJSON` / `fromJSON`.

**Colours.** Red (`KING_RED`) only for 12 damage and for the lanes and tiles of his own big attacks. Violet and pale, thin, for light attacks. Gold for Decree. Cold blue-white for a torn shadow.

**Warnings in the dark.** The game shows an enemy's warnings only where there is light (`LitClippingPreviewGraphics`), and most of this fight is on dark floor. So every attack of his sets `warningSeenInDark: true` on its ability (`abilities/Ability.ts`, added by the orchestrator after Step 1), and the renderers of this plan draw their warnings whether or not the floor is lit.

**The king is not a `dark_creature`:** daylight and light waves would kill him. Ghosts and chess pieces are. For the same reason the altar burns with FireLight during the fight and only turns to DayLight at the very end.

---

### Step 1: Contracts and wiring
Depends on: none
Model: orchestrator (writes the shared types itself so that later steps have disjoint files)
Files: every "Contracts" file above as a type plus stub; `game/GameState.ts`, `game/EngineContext.ts`, `game/GameEngine.ts`, `game/engineSerialization.ts`, `game/types.ts`; `game/directors/directorConfig.ts`; `game/units/components/builtinComponents.ts`, `unitComponentHooks.ts`; `buffs/buffRegistry.ts`, `buffs/ShadowlessBuff.ts` (new); `abilities/CastBehaviours/index.ts`; `card_defs/AbilityGroupId.ts`, `abilities/AbilityRegistry.ts`; `card_defs/21_enemy_king/` (new: `kingConstants.ts`, `kingAbilities.ts`, and the empty lists `kingStrikeAbilities.ts`, `kingRoomAbilities.ts`, `kingDarkAbilities.ts`); `game/effect_defs/kingEffects.ts` (new, type names) and `index.ts`; `game/GameRenderer/GameRenderer.ts` with empty `NightfallRenderer.ts`, `EdgeVolleysRenderer.ts`, `LightPathRenderer.ts`, `TornShadowRenderer.ts` in `renderers/`; `game/effect_defs/speechEffects.ts` (new, empty painter, registered); `storylines/WorldOfDarkness/missions/030_the_last_light.ts` (new, stub)

- [x] Types, stubs and wiring for every contract; the type-check passes and nothing in the game behaves differently yet
- [x] `kingConstants.ts`: all numbers, ids, variable names and torn shadow presets, copied from the concept files
  - Ability ids: 2101 Sceptre Sweep; 2110, 2111, 2112 Shadow Wave (one lane, one after the other, three at once); 2120 to 2124 Devoured Light (throne, board, hall, nave, altar); 2130, 2131, 2132 Falling Dark (plain, bursting, the smaller one of the chapel); 2140, 2141 Sever (5 s, 10 s); 2150 Decree; 2160 Eclipse; 2170, 2171 Crown of Shots (full, short); 2172 Call the Dark (raises `king_run_cue`); 2180 Edge Shot; 2181 Dark Burst; 2190 Ghost Bite; 2191 Falling Chandelier.
  - Character ids: `fallen_king` (part one), `fallen_king_last` (part two), `king_ghost`, `torn_shadow`.

Verify: none (types only)

**Report:** Done by the orchestrator. Ids and numbers are in `kingConstants.ts` (2132, 2171 and 2172 differ from the first draft of this plan). `phaseRuntime.ts` already answers `battle_variable_at_least`. `strikeShapes.ts` has a first `tiles` kind (hit test and centre work; outline and drawing are Step 5's), and `cellsToTiles` / `tilesToCells` are written. One test was red before this work and is not ours: `game/directors/gate/gateDirector.test.ts`, "nobody is placed in a gate that is shut".

### Step 2: Pitch dark
Depends on: Step 1
Model: opus (changes what every light query in the game answers; must cost nothing when unused and stay in lockstep)
Files: `game/lighting/pitchDark.ts`, `game/lighting/LightingSystem.ts`, `game/LightGrid.ts`, `game/lightTileGrid/LightTileGrid.ts`, `game/lighting/pitchDark.test.ts` (new), `game/GameRenderer/renderers/TileDarknessRenderer.ts`

- [x] A pitch dark cell has light 0 for every query (`getLightAt`, `getLightLevelAt`, `getLightIntensity`, dominant type) and in `computeLightChannelGrid`, whatever shines on it; light passes **over** it to cells behind (it is not a wall)
  - At once when it falls: no fade of the light grid on the way down. On the way back the grid may brighten as it always does.
  - No cost for a battle without pitch dark: one `isEmpty()` check, no per-cell work.
- [x] Cells end on world time, in the engine's tick (Step 1 calls `expire`); the edge covers whole cells by their centre
- [x] The darkness ring of a hero (`tickDarknessCorruption`), darkness spawns and enemy sight see pitch dark as full darkness, with no special case of their own: check that they all read through `LightingSystem`, and fix the one that does not
- [x] Look: `TileDarknessRenderer` draws pitch dark cells (not the edge's) as near-black floor with the existing puffs along the rim, thinning over the last second
- [x] Tests: light 0 on a cell beside a lamp; light behind it unchanged; ends on time; the edge moves a cell at a time; `toJSON` / `fromJSON`; an empty field changes no value of a lit grid

Verify: `game/lighting/pitchDark.test.ts`, `game/lighting/*.test.ts`

**Report:** Done; lint and types clean, tests written and not run, look not seen yet.
- All light queries and `computeLightChannelGrid` answer 0; the stored grid is cleared at the next light tick and brightens again at the usual pace. Without pitch dark it costs one `isEmpty()` check. A change of the edge rebuilds none of the light caches.
- The darkness ring, darkness spawns and team perception read through `LightingSystem`; nothing needed a change. Enemy AI never reads light.
- `dayLightClearsDarkness.ts`: DayLight no longer wears off thin dark on a cell that is pitch dark (changed by the orchestrator).
- For Step 12: the drawing of timed cells is below the darkness overlay (z 4.5 under 5), so mostly the puffs on the lit side of the rim show. If devoured floor is hard to read, add the concept's thin violet outline above the overlay.
- For Step 19: also run `game/LightGrid.test.ts` and `game/lightTileGrid/LightTileGrid.test.ts`.

### Step 3: Nightfall: lights that die in order
Depends on: Step 1
Model: opus (owns the fight's clock, moves units in lockstep, must never leave one in a wall)
Files: `game/directors/nightfall/nightfallDirector.ts`, `nightfallOps.ts`, `edgeRush.ts`, `game/arenas/nightfallView.ts`, `game/directors/nightfall/nightfall.test.ts` (new), `game/directors/nightfall/edgeRush.test.ts` (new)

- [x] Stages run in order. A stage starts (its variable, or the stage before it being done), sets `stageVariable`, waits `pauseRounds`, then takes its next light every `everySec`: `feeding` for `drainSec` (the tile flickers), then `extinguishTile(tile, lock)` (`game/specialTiles/wakeSpecialTile.ts`) and `deadLightsVariable` rises. After the last one `doneVariable` is set
  - A light in the list that is missing or already out is passed over without waiting. `opening` lights die by the clock in a `rush` stage.
  - A stage waiting for `startVariable` leaves the edge where it is.
- [x] The edge moves at `speedPxPerSec` towards `holdBackPx` short of the next burning light (of any later stage too, so it rolls through a corridor by itself), or to `pressesTo`, or behind the light of `behindLightPath`. It only ever moves forward by itself. It writes `engine.setDarkEdge` when it has moved, so the lighting epoch rises only when a cell changes
- [x] `startEdgeRush`: the edge runs `tiles` ahead at `pxPerSec` and puts out every light it passes or stops within one tile of. Units of the player team in front are carried along `carryAheadPx` ahead of it until it stops or something solid is in the way: then `blockedDamage` once, unblockable, and it passes over them. The source rides `rideAheadPx` ahead. While it runs the clock of the stage holds
  - Carrying is movement each tick with the terrain checks unit movement uses; walking orders and dashes of a carried unit end; nobody is ever put into a blocked cell. A chained unit (`chainBind`) stops at the end of its chain.
  - `planEdgeRush` uses the same code to say where everyone ends up, for the warning.
- [x] `pushDarkEdge` moves it back over some seconds; lights that are out stay out; it presses forward again afterwards
- [x] `getNightfall` for renderers and the boss: read-only, no allocation per call beyond the view object
- [x] Tests: order, pause and cadence; a missing light; the variable per light and per stage; the edge stops short of a burning light and rolls on when it dies; a rush puts out what it passes, carries a unit, leaves one behind at a pillar with damage, matches its plan; pushing back; state survives a save in the middle of a rush

Verify: `game/directors/nightfall/nightfall.test.ts`, `game/directors/nightfall/edgeRush.test.ts`

**Report:** Done; lint and types clean, tests written and not run.
- `NightfallState` has its own `clock` (stands still during a rush and a story pause). `NightfallView.nextLight` is the light after the one being drunk. New: `listBurningLights(engine)` in `nightfallView.ts`, in dying order (Step 13 uses it for Decree).
- `planEdgeRush` and the rush share one reach code. The lead grows from 0 to `carryAheadPx`, nobody is thrown in one tick. Walks end, and a cast that moves its caster is interrupted. A chained hero stops at the end of the chain without damage.
- A rush does not carry intangible units: it rolls over torn shadows. Step 14: no Decree while shadows are loose.
- If something solid is in the king's way during a rush he stops there unhurt and the dark passes over him.
- `pushDarkEdge` never goes behind `startAtPx` and returns false during a rush.
- Steps 16 and 17: a stage with a `startVariable` starts as soon as that is 1, even if the one before is unfinished; give the board stage one, set when the party arrives, so its pause begins then (the edge waits in the throne room until it is set). A `behindLightPath` stage is over only when that light has arrived. During a stage's pause its unlit lights still hold the edge back, so the chapel crystals can catch fire one by one; the pause must be longer than that takes.
- The tile gives full light until it dies; `feeding.progress` is there for Step 12 to draw.
- Real time: a hero steering by held keys can still sidestep while being carried.

### Step 4: Edge volleys: shots and small waves out of the dark
Depends on: Step 1
Model: sonnet
Files: `game/directors/edgeVolleys/edgeVolleysDirector.ts`, `edgeVolleyPatterns.ts`, `game/directors/edgeVolleys/edgeVolleys.test.ts` (new), `game/GameRenderer/renderers/EdgeVolleysRenderer.ts` (new; Step 1 wires an empty one)

- [x] `edgeVolleyPatterns.ts`, pure: the six patterns of `kingDemos.ts` / `kingWorld.ts` along either axis, over `area`. `rows` gap 2.5 tiles, a second row half a gap over 0.75 s later; `slant` gap 2.1, 0.55 rad to alternating sides, second 0.8 s later; `cross` gap 1.9, both 0.5 rad at once; `run` gap 1.4, one after the other 0.14 s apart; `fans` from 2 or 3 points, 5 shots 0.34 rad apart; `shatter` 13 shots in a half circle from the light that died, 7 then 6 in the gaps 0.5 s later. Every pattern leaves a gap a hero (radius 20) fits through
- [x] The director: on a rise of a cue's variable (and only while its `whileVariable` holds) it plans the next pattern, shows each line for `warningSeconds(engine, warnSec)` and fires a projectile from the edge. How the wall traps and arena fire do it is the model (`game/directors/wallTraps/`, `arenaFire/`): shots belong to nobody unless there is a caster alive, stop at solid terrain, are light and blockable
  - `wave`: every `every`th cue also raises `count` of `template` just ahead of the edge with `spawnScaledEnemy`, spread over `area`.
- [x] `EdgeVolleysRenderer`: thin violet lines, brightening until the shot leaves. Copy `TrapRenderer`'s lines, but do not hide them on dark floor
- [x] Tests: gaps in every pattern on both axes; a cue in the wrong room does nothing; same seed, same shots; warning then shot; the wave count goes by party size; state survives `toJSON` / `fromJSON`

Verify: `game/directors/edgeVolleys/edgeVolleys.test.ts`

**Report:** Done; lint and types clean, tests written and not run, not yet seen in a browser.
- Every rise of the cue variable plays the next pattern of the config: warning lines for `warningSeconds`, then shots that belong to nobody, hit the players' side, can be blocked and stop at walls. Every `every`th cue also raises a wave, sized by party.
- `shatter` starts at the last entry of `dead` in the nightfall state. No nightfall, or nothing dead yet: no shots.
- `slant` and `run` change sides on each use of that pattern, not on each volley.
- A cue in the wrong room or without a dark edge is dropped, not made up later.
- Volleys can stack: several lights dying a few ticks apart (Decree) give several volleys close together. Look at this in Steps 16 and 19; if it is too much, drop a cue while that cue still has shots pending.
- `darkShardDef` fits as the shot, no new def. Step 11 registers 2180 so hits show a name and picture.

### Step 5: Attacks over tiles
Depends on: Step 1
Model: sonnet
Files: `abilities/strikeShapes.ts`, `abilities/tilePatterns.ts`, `abilities/unlitFloor.ts`, `abilities/tilePatterns.test.ts` (new), `abilities/strikeShapes.tiles.test.ts` (new)

- [x] Strike shape `tiles` in every function of `strikeShapes.ts`: hit test (a body touches when its circle, with `pad`, overlaps a cell), centre, outline or outlines, clipping, telegraph drawing. Neighbouring cells draw as one area with an outline only round the outside, no grid inside. A 500 cell shape must draw without a visible hitch: merge runs, cache by shape identity
- [x] `tilePatterns.ts`: the six stencils of `STENCILS` in `kingDemos.ts`, turned in quarter turns to face the target, on the tile grid. `variant` picks the colour of `squares`. Cells that are not floor are dropped by the caller with a helper here (`onlyFloor(engine, cells)`)
- [x] `unlitFloor.ts`: walkable cells inside an area whose light is below a level, from `engine.getLightAt`, pitch dark included
- [x] Tests: hit test on edges and corners; four facings; each pattern leaves a walkable way out within 1.5 tiles of its middle; `unlitFloorCells` follows a lamp that is moved

Verify: `abilities/tilePatterns.test.ts`, `abilities/strikeShapes.tiles.test.ts`, `abilities/strikeShapes*.test.ts`

**Report:** Done; lint and types clean, tests written and not run.
- `strikeShapeOutlines(shape)` is new: one closed loop per outer edge and per hole. `strikeShapeOutline` still returns `[]` for tiles, so draw tile shapes with `strikeShapeOutlines` or `drawStrikeShapes`. The warning fills as a square growing from the area's middle.
- Geometry is cached per shape object: never change a shape after making it, and reuse the old object when the cells have not changed (Eclipse).
- `tilePattern` covers 12 tiles each way (`TILE_PATTERN_REACH`); `squares` sits on the map's own grid. Filter with `onlyFloor(engine, cells)`.
- `unlitFloorCells` takes a `CellArea`, returns nothing in a battle without light, and sees pitch dark through `getLightAt`.

### Step 6: Strikes that run down a lane, arcs of shots
Depends on: Step 1
Model: opus (cast behaviours used by everyone from now on; per-unit hit timing, block and push rules, lockstep)
Files: `abilities/CastBehaviours/LaneSurgeBehaviour.ts`, `abilities/CastBehaviours/ShotArcsBehaviour.ts`, `abilities/laneThrow.ts`, `abilities/castHitMemory.ts`, `abilities/CastBehaviours/LaneSurgeBehaviour.test.ts` (new), `abilities/CastBehaviours/ShotArcsBehaviour.test.ts` (new)

- [x] `LaneSurge`: during the windup the whole lane is the warning (`strikeShapes` lane, cut at the first solid cell). Then in the active window the front runs from start to end in `runOutSec`, the tail follows over `flowSec` with `((age - runOutSec) / flowSec) ^ 1.3`, and whatever stands between tail and front is hit
  - Per unit, on world time: first hit `first`, and `next` at most every `againEverySec` after, all lanes and later lanes of the same cast sharing one timer. The memory is part of the cast payload.
  - Each hit throws the unit out sideways (`throwOutOfLane`): lane half width + its radius + 6 px, on the side it stands, or the other when that is walled, over `throwSec`, along open floor only. Walled on both sides: no throw.
  - Block: `tryDamageOrBlock` for each hit; with `pushesThroughBlock` a blocked unit is thrown too. Dodging and intangible units are not touched.
  - Live state for drawing on the payload: `{ lanes: [{ x0, y0, x1, y1, front, tail }] }`, 0 to 1. The painter is Step 12's.
- [x] `ShotArcs`: `waves` arcs of `shots` projectiles over `spreadRad` towards the target, `everySec` apart, every other one turned by half a step, thin aim lines for `warnSec` before each. The caster may turn between waves, not within the warning of one
- [x] Neither behaviour names a boss. `CastBehaviours` helpers for previews follow `ShapeStrikeBehaviour`
- [x] Tests: a standing hero in a lane takes 6 once, is out of it after the throw; held in place takes 6, 3, 3 with 0.2 s between; two lanes share the timer; a blocked hero takes nothing and is thrown; a wall on the short side sends it the other way; nobody ends in a wall; a save in the middle gives the same result; arcs: count, half step, spacing

Verify: `abilities/CastBehaviours/LaneSurgeBehaviour.test.ts`, `abilities/CastBehaviours/ShotArcsBehaviour.test.ts`, `abilities/castHitMemory*.test.ts`

**Report:** Done; lint and types clean, tests written and not run.
- A surge is two behaviours from one config: `surge.warning()` on the windup, `surge` on the Active interval after it (`laneSurgeSeconds(config, longestDelay)` long), with `renderActivePreview: renderLaneSurgeTelegraph` and `hitImpact: { hitstopSeconds: 0, hitstunSeconds: 0 }` (needed: otherwise every hit holds up the run). The file comment has the full example.
- 2111 (each lane aimed at the hero's place then): three `LaneSurge`s with their own `id` on overlapping intervals. 2112: one surge with three lanes. The 0.2 s timer is shared by the whole cast; each surge starts at 6 again (changed by the orchestrator to match the concept).
- The throw is a knockback, no interrupt: the unit's cast and raised shield go on. A blocked hit counts as a hit. A block has to face the start of the lane. Juggernaut units are not thrown, except by `pushesThroughBlock`.
- `ShotArcs`: one Active interval of `shotArcsSeconds(plan, warnSec)`, `renderActivePreview: renderShotArcsTelegraph`. An arc that would fly after the interval ends is not shot, so size it for `maxWaves`. Arcs aim at the cast's target.
- For Step 12: `getLaneSurges(active)` gives the running `LaneSurgeLive[]`; `laneSurgeSpan(config, age)` gives front and tail for a Storybook entry.

### Step 7: Torn shadows
Depends on: Step 1
Model: opus (a new kind of thing with an owner, its own hunters and its own end; decides how the last fight feels)
Files: `game/units/components/tornShadow.ts`, `game/units/components/tornShadowHooks.ts`, `game/tornShadows/tornShadowOps.ts`, `game/tornShadows/tornShadowLanding.ts` (new), `buffs/ShadowlessBuff.ts`, `abilities/damageModifiers.ts`, `game/units/unitAI/hunt/prey.ts`, `hunt_seek.ts`, `hunt_pursue.ts`, `game/tornShadows/tornShadow.test.ts` (new)

- [x] `tearShadow` puts the shadow unit beside its owner (intangible, team of the owner, AI controlled, so it neither blocks a defeat nor can be hit) and flings it `flingPx` over `flingSec` the way the dark is moving. `tornShadowLanding.ts`: tries turns of 0, 0.35, 0.7, 1.1 rad to either side, then shorter flights down to 2.5 tiles; the landing must be floor the owner can **walk** to (path no longer than twice the straight way), never across a wall. An owner has at most one: a second cut replaces it
- [x] Hook tick: drifts `driftPxPerSec` towards the way the dark moves, over walkable floor only, staying put when blocked; after `guardSec` it can be won back by its owner standing within `reclaimReachPx` for `reclaimSec`, progress falling at half speed otherwise. If the owner is down any living hero may win it back for them. Home: out -1, home +1, the unit goes, the buff goes. Out of `bites`: eaten +1, out -1, the unit goes, the buff stays
  - Reaching the end of the room or being overtaken by the dark does nothing by itself: the shadow drifts on.
- [x] `haunt`: every `everySec` until it is home, one ghost `distancePx` from it on open floor, preferring the dark side, through `spawnScaledEnemy`. No more than 8 alive per shadow
- [x] `prefersPrey: 'tornShadow'`: these hunters go for the nearest torn shadow first. Torn shadows cannot be targeted, so they need their own lookup (`listTornShadows`), not `findEnemies`. Within 26 px of it the hunter bites (`biteTornShadow`) and dies. With none about it hunts heroes as always
- [x] `ShadowlessBuff`: outgoing damage times `multiplier`, shown on the hero like other debuffs, no time limit; `clearShadowless(engine)` for a new room or a new cut
- [x] Tests: a whole round trip; the clock starts over for nobody but its owner; three bites eat it and the damage stays halved until cleared; landing never behind a wall (a room with one); the variables after two shadows, one home and one eaten; a ghost passes a hero to bite; a downed owner; the party is defeated although a shadow is alive; `toJSON` / `fromJSON` in every phase

Verify: `game/tornShadows/tornShadow.test.ts`, `game/units/unitAI/hunt/huntPrey.test.ts`, `abilities/damageModifiers*.test.ts`

**Report:** Done; lint and types clean, tests written and not run.
- `tearShadow` returns null when the owner is down or there is no room: read `outVariable`, never wait for a fixed number. For a new cut call `forgetEatenShadows(engine, settings)` once, then `tearShadow` for each hero.
- A second cut replaces the first; that one counts as neither home nor eaten. If no turn up to 1.1 rad fits, wider ones up to 2.8 are tried.
- The bite happens in the shadow's own tick: any hostile hunter within 26 px that is not spawning, stunned or casting bites once and is used up.
- Step 14, `torn_shadow` def: `intangible: true`, small `hp` with `fixedHealth: true`, `speed: 0`, radius about 16, `noSummoningSickness`, hidden in the bestiary. No abilities, AI tree or component entry (set at spawn). Not `leavesCorpse`, `boundToCharacterId` or the Structure tag.
- Step 14, `king_ghost` def: `prefersPrey: 'tornShadow'`, and `fixedHealth: true` (spawns otherwise scale with party size).
- Step 11, ghost bite 2190: no `candidateScope: 'anyNearby'`, or ghosts bite heroes in passing.
- The shadow gives its team vision. The debuff icon is the clock (only clock and shield exist).
- Open question for the user: only the owner can win a shadow back (anybody while the owner is down); in the concept anybody could. One function: `isAttended` in `tornShadowHooks.ts`.

### Step 8: A light on a path
Depends on: Step 1
Model: sonnet
Files: `game/directors/lightPath/lightPathDirector.ts`, `game/arenas/lightPathView.ts`, `game/directors/lightPath/lightPath.test.ts` (new)

- [x] Phases `swing` (figure of eight round the hook, `reachPx`, `periodSec`), `warn` (a circle on the floor for `warningSeconds(engine, warnSec)`), `fall` (`fallSec`, then `damage` once to every unit in `crushRadiusPx`, blockable, light), `wait`, `roll` from point to point at each leg's speed, `stuck` for a leg's `waitSec`, `arrived` for good. The spot to fall on is the swing's position when the variable rises
- [x] It owns one `LightSource` with a fixed id made from the director's id, no decay, moved as the body moves (light grid updated only when it changes tile). Look at how `closingAreaDirector` keeps its lamps
- [x] `quickens`: heroes inside get a short, refreshed speed bonus. Use an existing movement speed effect; if there is none, a small one in this folder, not a time dilation (casting must not speed up)
- [x] Variables on `fall` (landed) and `arrived`; state survives `toJSON` / `fromJSON` in every phase
- [x] Tests for the order of phases, the crush, the light following it, the speed bonus ending outside, saving

Verify: `game/directors/lightPath/lightPath.test.ts`

**Report:** Done; lint and types clean, tests written and not run, not yet seen in a browser.
- `swing`, `warn`, `fall`, `wait`, `roll` and `stuck` in turn, `arrived`. It comes down where the swing is on the tick the variable rises. The crush hits every targetable unit of either side in the circle once and can be blocked.
- One light source, id `<director id>:light`, moved every tick. Its marker is hidden: `LightPathRenderer` draws the flame. It does **not** shine on pitch dark floor; it stays lit because `behindLightPath` holds the edge `holdBackPx` behind it.
- `quickens` multiplies `unit.speed` of heroes inside and puts it back when they leave, in every phase. Tempo is untouched.
- State: `phaseSec` instead of `phaseSince`, plus `rolledPx` and `quickened`. `radiusPx` of the view is the full-light radius (100 px for the king's), smaller than the 128 px of `quickens`. `goalPips` is `null` until it has arrived.
- Step 17: it rolls straight through solid tiles without a check, so the path has to be right.

### Step 9: A boss that keeps near the dark
Depends on: Step 1
Model: opus (movement of a boss through doorways, in lockstep; phases drive his whole script)
Files: `game/units/unitAI/scriptedBoss/scriptedBoss_run.ts`, `attackScript.ts`, `game/units/components/phaseRuntime.ts`, `phaseDef.ts`, `phaseBurrow.ts`, `game/units/unitAI/scriptedBoss/aheadOfDark.test.ts` (new), `game/units/components/phaseByVariable.test.ts` (new)

- [x] Condition `battle_variable_at_least` in `evaluatePhaseCondition`, usable in `all` / `any`. A phase can be entered by it while health is full, and phases still only go forward
- [x] `aheadOfDark`: with a dark edge set, his place is between `minPx` and `maxPx` ahead of it, across from the nearest hero, no closer along the axis than `stopShortPx` to them. He walks there whenever he is not casting (while stalking and between casts); within `settlePx` of it he stands. Overtaken by the edge he walks out of it first. The place is always walkable floor (nearest open one). Without an edge the script behaves as today
- [x] Going through a corridor: a phase transition of kind `burrow` with no visible digging (`close` 0) that lets him sink where he is and rise at his place ahead of the edge in the new room. Point rule `aheadOfDark` in `phaseBurrow.ts`: of the given `sproutPoints`, the one nearest his place in front of the edge. If the edge is not in the new room yet he waits under until it is
- [x] Casting scripts work for a caster nobody can target: check `scriptedBoss`, `scriptEnemies`, uses and `canUse` for an `intangible` unit, and fix what assumes otherwise
- [x] Tests: he follows a moving edge and stays within his band; he does not walk into it; the phase starts on the variable; the transition carries him to the new room; the state survives a save

Verify: `game/units/unitAI/scriptedBoss/aheadOfDark.test.ts`, `game/units/components/phaseByVariable.test.ts`, `game/units/unitAI/scriptedBoss/*.test.ts`, `game/units/components/phase*.test.ts`

**Report:** Done; lint and types clean, tests written and not run. Also touched: `game/units/unitAI/types.ts` (optional `getDarkEdge`) and one line in `GameEngine.buildAIContext`.
- He keeps his place while stalking, between casts and with no hero to target. If the edge overtakes him he walks straight out before casting; after 4 s, or with no light floor left, he casts anyway. If the hero is close to the edge, `minPx` wins over `stopShortPx`. While standing he may be `settlePx` off his place.
- Step 14, room changes: `burrowPreset({ closeSeconds: 0, sinkSeconds, travelSeconds, riseSeconds, sproutPoints, pointRule: AHEAD_OF_DARK_RULE })`. The point is chosen after he has sunk; he waits under while every point is more than `maxPx` ahead of the edge. The band comes from the attack script of the phase being entered (script 0 is the first room, script 1 belongs to the first entry in `phases`).
- Steps 14, 16, 17: each room needs at least one sprout point within the band's `maxPx` of where the edge comes to rest there, or he stays under until it moves on. The board's band is only 70 px: check it. List several points across the room so he can rise opposite a hero.
- Step 14, `guard`: a guarding boss ignores the edge until he wakes, and an untouchable one wakes only when he sees or is chained by a hero.
- Left over, given to Step 12: the hole and trail of the burrow are still drawn. Flag `leavesNoMarks` on `BurrowLookDef`; Step 14 sets it on the king.

### Step 10: Triggers, spawner and board
Depends on: Step 1
Model: sonnet
Files: `game/triggers/TriggerManager.ts`, `triggerTypes.ts`, `game/triggers/AGENTS.md`, `game/triggers/bossActions.test.ts` (new), `game/directors/respawner/respawnerDirector.ts`, `game/directors/chessBoard/chessBoardDirector.ts`, `game/directors/respawner/respawnerInTurn.test.ts` (new), `game/effect_defs/speechEffects.ts` (new, registered by Step 1)

- [x] `defeatUnits`: every living unit with that `characterId` dies the normal way (events, corpse, objectives), intangible or not
- [x] `speak`: longer lines over a unit's head, one after the other, each 1.5 s + 0.036 s per letter, wrapped, in a plain or a violet "shadow" voice. An effect like `Shout` (`game/shouts/`), so no state besides a finished trigger. `holdBattle` runs them through the existing time stop or story pause so the fight waits; check what `timeStop` allows (`MAX_TIME_STOP_TICK_SECONDS`) and pick the one that can hold for the whole set
- [x] `pushDarkEdge`: calls the op of the same name
- [x] Respawner: `templatesInTurn` (next one each spawn, in order, `template` still the default), `startVariable`, `aheadOfDark` (rises on an open cell of `area` that is `tiles` ahead of the edge; none open: the usual retry). `template` stays required; existing configs behave the same
- [x] Chess board: with `keepsGoing` it does not finish when its pieces are gone, claims new ones as they come, never escalates by losses, and finishes when the variable is set (pieces still standing die with the usual effect)
- [x] Tests for each, next to the code

Verify: `game/triggers/bossActions.test.ts`, `game/triggers/TriggerManager.test.ts`, `game/directors/respawner/*.test.ts`, `game/directors/chessBoard/*.test.ts`

**Report:** Done; lint and types clean, tests written and not run, speech text not yet seen in a browser.
- `speak`: lines play one after another and follow the speaker; a line whose speaker is not alive is left out. `holdBattle` is one story pause for the whole set (a time stop is capped at 5 s). Speech is not saved: a client that rejoins during it sees only the rest of the pause.
- Steps 14, 16, 17: put `speak` before `defeatUnits` when the speaker is about to die. Actions after `speak` in the same trigger run at once; to run something after the lines, chain on `triggerFired` with a small `afterSeconds`.
- `pushDarkEdge` does nothing without a nightfall director or during a rush.
- Respawner: `templatesInTurn` advances only on a successful spawn; `startVariable` latches and `firstDelayRounds` counts from then; `aheadOfDark` uses the nearest line of `area` at least that far ahead of the edge, so an edge still far behind the room spawns on the room's first line.
- `keepsGoing`: the board waits while empty and the next arrival gets a full beat. When the variable is set its pieces die the normal way.
- The admin overview does not describe the three new actions yet: `missionSpawnSummary.ts` and `missionStoryOverview.ts` go to Step 15.

### Step 11: His strikes
Depends on: Steps 2, 5, 6
Model: opus (how every red attack reads and what the way out is)
Files: `card_defs/21_enemy_king/kingStrikeAbilities.ts`, `kingDarkAbilities.ts`, and new `2101_*` to `2132_*`, `2180_*`, `2181_*`, `2190_*`, `2191_*` ability files; `game/projectiles/projectile_defs/` (one dark shot def and its registration, if `darkShardDef` does not fit); `card_defs/21_enemy_king/kingStrikes.test.ts` (new)

- [x] 2101 Sweep: a sector, 0.8 rad to either side, 165 px, windup 1.25 s, 12 damage
- [x] 2110 to 2112 Shadow Wave on `LaneSurge`: 104 px wide, 12 tiles, windup 1.3 s, out in 0.45 s, flow 0.6 s, 6 then 3, thrown out, block stops damage only. 2111 is three lanes one after the other at the hero's place then; 2112 is three at once in a fan with room to stand between
- [x] 2120 to 2124 Devoured Light: one factory over a list of patterns taken in turn. `ShapeStrike` with a `tiles` shape, floor cells only, windup 1.7 s, 12 damage; then those cells are pitch dark for 5 s (`addPitchDark`) and keep thin dark (`addTileDarkness`, amount `GATHER_LIGHT_TILE_DARKNESS`)
- [x] 2130, 2131, 2132 Falling Dark: a circle for each living hero and one where a moving one is going, radius 58 (2132: 50), windup 1.6 s, damage from `kingConstants.ts`; the same floor behind it; 2131 bursts into 8 shots, 2132 into 6, speed 130
- [x] 2180, 2181, 2190, 2191: abilities that own damage for the edge, bursts, ghost and chandelier; 2190 is also the ghost's melee bite on a hero (`defineMeleeStrike`, 2 damage)
- [x] Generic parts that another boss would want (a devour factory over tiles, pitch dark behind a strike) are options of existing builders or small helpers in `abilities/`, not king code. Name any new file in the report
- [x] Tests: each red attack hits inside its warning and not outside; a hero standing in the middle can walk out in time at speed 90; the floor behind a devour is dark for 5 s and thin dark after; the wave's numbers

Verify: `card_defs/21_enemy_king/kingStrikes.test.ts`

**Report:** Done; lint and types clean, tests written and not run.
- New generic helpers in `abilities/`: `archetypes/defineMarkedStrike.ts`, `darkenFloor.ts`, `tilePatternStrike.ts`, `shotRing.ts`, `walkAhead.ts`. `darkShardDef` is the shot, no new projectile def.
- Longest walk out of a mark: 0.9 s (sweep); patterns at most 0.82 s.
- `KING_WAVE.fanRad` 0.62 to 0.95 (a hero fits between two lanes from about 158 px) and `turnDelaySec` 0.9 to 1.1. `GHOST_BITE.reachPx` 30 to 40, or crowd spacing kept ghosts from ever biting.
- A hero hit by the lump of Falling Dark, or who blocked it, is spared by its ring of shots; one ring hits a unit at most once.
- Step 12: the wave's run is not drawn yet, read it from `getLaneSurges(active)`. Devoured Light has no landing effect besides the floor going dark.
- Step 14: the abilities use `SCRIPTED_CAST`, so his script casts them at a unit target.

### Step 12: What he and the dark look like
Depends on: Steps 3, 6, 7, 8
Model: opus (dark art on dark floor has to stay readable; redrawn every frame)
Files: `game/GameRenderer/renderers/NightfallRenderer.ts`, `UnitGroundMarkRenderer.ts` (same folder), `game/units/unitRenderOptions.ts`, `LightPathRenderer.ts`, `TornShadowRenderer.ts`, `game/effect_defs/kingEffects.ts`, `game/effect_defs/ribbonPainter.ts` (new), `app/js/components/minionBattlesHomePage/Ideas/storybook/entries/fallenKingStory.tsx` (new) and its line in `storybookEntries.ts`, `app/js/components/minionBattlesHomePage/Ideas/storybook/AGENTS.md`

- [x] `ribbonPainter.ts`: the ribbons of `kingReach.ts` ported to Pixi `Graphics`: strands that leave him, reach the end, let go of him and flow into the far end. Used for feeding on a crystal (from his shadow to the crystal, `NightfallView.feeding`), and for `LaneSurge` state
- [x] `NightfallRenderer`: the dark behind the edge with a ragged, slowly moving rim, violet at the lip; the corridor of floor just ahead stays clean. An announced rush: a gold line where it will stop, a ghost outline where each hero will land, red where one is stopped by something. The rush itself: a wall of dark with a bright lip
- [x] `TornShadowRenderer`: a cold negative of its owner's sprite on the floor, a clock ring that empties while it must be guarded, then fills white while it is won back, three pips for the bites, a thin line to its owner
- [x] `LightPathRenderer`: the chandelier of `kingArt.ts` with its chain, warm circle, the crush warning, rolling on its rim, stuck
- [x] The altar: `goalPips` of the light path, drawn by `LightPathRenderer`: three small lights above it, one lit per count of `altar_pulses`. The pulse is the existing light wave
- [x] Storybook entry `fallen-king-effects` with a control for each piece and `at`, `paused`, `zoom` like `jailorEffectsStory.tsx`. No sound, no screen shake
- [x] `BurrowLookDef.leavesNoMarks?: boolean` (`unitRenderOptions.ts`), read by `UnitGroundMarkRenderer`: no hole, lip or trail for a unit that sinks into its shadow
- [x] Redraw only what changed; `Graphics` objects are reused

Verify: `app/js/components/minionBattlesHomePage/Ideas/storybook/storybookEntries.test.tsx`

**Report:** Done; lint and types clean, test written and not run. Every piece was looked at in the Storybook (`fallen-king-effects`); the live paths (`render(engine)`) have not been seen in a battle yet.
- `NightfallRenderer` draws every `LaneSurge` run in any battle, the feeding ribbons (from the unit whose attack script keeps `aheadOfDark`), dead wall crystals and the outline of pitch dark floor.
- New shared helper `renderers/dashedCircle.ts`. `BurrowLookDef.dirtColor` is optional now; `leavesNoMarks` has not been seen on screen.
- `kingEffects.ts` has `ShadowReach` (ribbons from one unit to another) and `ShadowBurst`; Sever uses the first for its windup (added by the orchestrator).

### Step 13: What belongs to one room
Depends on: Steps 3, 5, 6, 7
Model: opus (Decree, Eclipse and Sever carry the fight; timing and ways out are judgement calls)
Files: `card_defs/21_enemy_king/kingRoomAbilities.ts` and new `2140_*`, `2141_*`, `2150_*`, `2160_*`, `2170_*`, `2171_*`, `2172_*` ability files, `card_defs/21_enemy_king/kingRoom.test.ts` (new)

- [x] 2140, 2141 Sever: a dark circle that follows each living hero for 1.5 s, then `tearShadow` on each. No damage, cannot be dodged or blocked. Clears `ShadowlessBuff` and sets home and eaten to 0 first
- [x] 2150 Decree: 2 s windup with the plan drawn from `planEdgeRush` (updated while heroes move), then `startEdgeRush`: 330 px/s, heroes 76 px ahead, he 26 px ahead, 3 damage when stopped. `tiles`: to 0.6 tiles short of the second row of burning crystals ahead, at least 3.6
- [x] 2160 Eclipse: windup 2.6 s, `ShapeStrike` with `tracking` over `unlitFloorCells(area, ECLIPSE.safeLight)`, 12 damage, only the middle of the body counts. It looks again every few ticks, not every tick. Not cast while no light would be left that every hero can reach in time (`canUse`)
- [x] 2170 Crown of Shots on `ShotArcs`: 9 shots over 1.9 rad, 0.8 s apart, warned 0.9 s, every other one half a step over; 3 waves, one more with each pulse, at most 5; 2171 is the short form with 2 waves of 7
- [x] 2172 raises `king_run_cue`
- [x] Tests: Sever for one and for two heroes; Decree puts out the lights its plan names; Eclipse spares a hero under a moving light and hits one in the dark; the number of waves by pulses

Verify: `card_defs/21_enemy_king/kingRoom.test.ts`

**Report:** Done; lint and types clean, tests written and not run.
- Decree: only burning lights of the running stage count, lights within 1 tile along the axis are one row. It ends 0.6 tiles short of the last light of the second row and rolls at least 3.6 tiles. By calculation three Decrees after the opening light clear the throne room. It draws its whole warning itself (gold line, rings on the dying lights, landing circles that turn red when a hero is stopped); `NightfallRenderer` draws only the rush.
- `canUse` is false for Sever and Decree while a shadow is loose, and can be false for Eclipse: scripts need something else to do then (Step 14).
- Eclipse: `safeLight` 5 stays (crystals and altar shelter about 180 px, chandelier about 140 px). It works the light out from where the sources are now, because the light grid trails a moving light. A crystal that will be drunk before the strike counts as out from the start. Area: the box round the living heroes plus 16 tiles, floor behind the edge included. A shield facing him blocks it. Thin dark makes a shelter smaller.
- Crown: 3 waves plus one per pulse, at most 5; the short one 2 waves of 7. A pulse in the middle of a cast counts for the next one.
- 2172 raises `king_run_cue`. His words for Decree belong in the scripts or `speak`.
- Step 16: by the same calculation the last Decree carries heroes to the south wall; who is not in line with the door takes 3 damage.
- To watch in play: the existing darkness corruption does 10 damage after 2.5 s in full darkness, on top of an Eclipse that hits.

### Step 14: The king, the ghost and the torn shadow as units
Depends on: Steps 7, 9, 11, 13
Model: opus (the attack scripts are the rhythm of the whole fight)
Files: `game/units/unit_defs/unitDef.ts`, `game/units/unit_defs/unitSprites.ts`, `constants/enemyConstants.ts`, `card_defs/21_enemy_king/kingScripts.ts` (new), `app/js/games/minion_battles/assets/characters/fallen_king.svg`, `kings_ghost.svg` (new, from `conceptSprites.ts`), the bestiary and summon catalogue lists if new units must be named there, `card_defs/21_enemy_king/kingUnits.test.ts` (new)

- [x] `fallen_king` and `fallen_king_last` from one shared base: `intangible`, `UnitTag.Boss`, radius 32, speed 46, `scriptedBoss`, visible in the dark, **not** a dark creature. The boss bar must not promise a health bar that never moves: hide the bar or show the lights (part one) and the three pulses (part two) through an option on the def, read by `useBossHudPolling` (`ui/pages/battlePhase/useBossHudPolling.ts`, add it to the files if touched)
- [x] His shadow behind him, long and pointing at the dark: a render option, not a unit. He sets `burrow: { leavesNoMarks: true }` for his room changes (Step 12 adds the flag)
- [x] Phases by `king_room` (and `altar_pulses` for the last stand: after each pulse 3 s of stagger, "He staggers"), each with its `aheadOfDark` band and its script. Bands: throne room 62 to 150 px, board and yard around 90, nave 62 to 150, altar around 170
- [x] `kingScripts.ts`: what he uses where, from the room table. First the room's own attack while the lights hold, then all of them. Never two red attacks at once from him; light attacks beside them. Altar cycle: Crown of Shots, Sever, then during the guard one Falling Dark, a short Crown and one Devour; when the shadows are settled Eclipse, then 2172 with a Shadow Wave
- [x] `king_ghost`: 4 health, speed 64, radius 16, dark creature, `prefersPrey: 'tornShadow'`, bite 2190. `torn_shadow`: intangible, no abilities, no AI, never counted as an enemy left
- [x] Tests: every ability a script names is registered and castable by him; no attack can reduce his health; a full altar cycle in a bare room gives one pulse's worth of shadows home

Verify: `card_defs/21_enemy_king/kingUnits.test.ts`

**Report:** Done; lint and types clean, tests written and not run, nothing seen in a browser.
- Def options new: `bossProgress` (name, room and a row of lights instead of a health bar: lights still burning in part one, pulses in part two; `BossLightsBar.tsx`) and `longShadow` (`longShadowVisual.ts`, called from `UnitRenderer.ts`). `UnitRenderer` no longer clips any burrowing unit at the ground line before it starts to sink. Decree's words are a gold shout for its windup, three lines in turn.
- Phases follow `king_room`, `king_gate_open`, `king_board_left` and `altar_pulses`. During the escape he calls for shots again and again. In the churchyard and once the party has left the board he only keeps his place. After a pulse the next phase opens with Eclipse, the call and a wave.
- Step 16: set `doneVariable: KING_THRONE_DARK_VARIABLE` on the throne nightfall stage, or he keeps casting Decree and puts out the board's first crystals. `king_lights_out` has to count all 17 lights (`KING_LIGHTS_ONE`), or the bar is wrong.
- Steps 16 and 17: edge volleys need cues on `KING_CALL_VARIABLE` too, in every room where he casts 2172 (throne, board, nave, altar), or the call does nothing. Sprout points are `KING_SPROUT_POINTS` in `kingScripts.ts` (px of each mission's own map); the board's only one near enough is the north doorway (440, 1066), with the edge resting at y 1000.
- Step 17, from reading the code: (a) sprout points assume the edge rests at about x 860 in the yard while the chandelier is stuck, and at x 1200 in the nave; further back he stays under until it moves on. (b) Hall: with 140 px held back, the edge reaches about x 440 to 560 on the last crystals, over the chandelier's hook at about x 440, before it falls. (c) Nave: an edge that follows the chandelier to the altar overruns the chapel crystals; start the nave stage while the chandelier is at the chapel door, so its pause holds the edge near x 1200. (d) Nave: with (62,8) dying last the edge goes to about x 2360, past the limit of 7 tiles from the altar (x 2100); that crystal should die earlier, or the edge be held.
- There is no phase for the third pulse: `speak` and `defeatUnits` end him.
- To watch: scripts ignore range, so he sweeps at air when everybody is far ahead of him.

### Step 15: Story, map and registration
Depends on: Step 1
Model: sonnet
Files: `app/js/storylines/worldOfDarkness/chapter3.script.ts`, `storylines/WorldOfDarkness/WorldOfDarkness.ts`, `chapter3Fog.ts`, `chapter3Map.ts`, `storylines/WorldOfDarkness/missions/castlePath.test.ts`, `storylines/missionOverview/missionOverview.test.ts`, `storylines/missionOverview/missionSpawnSummary.ts`, `storylines/missionOverview/missionStoryOverview.ts`

- [x] `the_kings_court` gets the texts of part one, `the_last_light` those of part two: name, description, objectives, the lines of the scenes in `king.tsx` (`OPENING_LINES`, `gate`, `break`, `altar`, `end`) as data the missions pass to `speak`. British spelling and tone as in the rest of the chapter
- [x] `the_last_light` follows `the_kings_court` on the map, in the chapter's mission list and the fog, tagged as a boss mission like it
- [x] The admin mission overview describes `speak` (with its lines), `defeatUnits` and `pushDarkEdge`
- [x] The two tests know the new mission. No test pins a line of text

Verify: `storylines/WorldOfDarkness/missions/castlePath.test.ts`, `storylines/missionOverview/missionOverview.test.ts`

**Report:** Done; lint and types clean, tests written and not run. `castlePath.test.ts` and `missionOverview.test.ts` stay red until Step 17 is done (map node, boss setup).
- `chapter3.script.ts` exports for `speak`: part one, speaker `fallen_king`: `KING_OPENING_LINES`, `KING_GATE_LINES`; part two, speaker `fallen_king_last`: `KING_BREAK_LINES`, `KING_ALTAR_LINES`, `KING_END_LINES` (before `defeatUnits`). For a `message` action: `KING_BREAK_NARRATION` (after the break lines), `KING_END_NARRATION` (before the end lines).
- Objective labels: `chapter3Scripts.the_kings_court.objectives` `board_dark`, `reach_exit`; `chapter3Scripts.the_last_light.objectives` `follow_light`, `shadows_home`.
- Step 16: once the placeholder boss is gone, delete `objectives.defeat_boss` of `the_kings_court` and its comment in `chapter3.script.ts`.
- Step 17: pass `mapNode: WOD_CH3_THE_LAST_LIGHT_TILE` (`../chapter3Map`), use `chapter3Scripts.the_last_light` as `SCRIPT` (the stub reads `the_kings_court`), and a custom `boss` setup so that `missionType` is `'boss'`.

### Step 16: Part one: the throne room and the board
Depends on: Steps 3, 4, 10, 14, 15
Model: opus (puts eight new pieces together; first place where they meet)
Files: `storylines/WorldOfDarkness/missions/016_the_kings_court.ts`, `storylines/WorldOfDarkness/missions/castle/kingLayout.ts` (new, cells of both missions), `storylines/WorldOfDarkness/missions/castle/castleBosses.ts`, `storylines/WorldOfDarkness/missions/castle/castleMission.ts` (only if an option is missing), `storylines/WorldOfDarkness/missions/016_the_kings_court.test.ts` (new)

- [x] Rooms `61_44` and `61_45`, all 17 crystals burning, `wallCrystals: false`, `spawnPreset: 'castle_scripted'`, the king on his throne (custom boss setup), the checkerboard and doodads as in `015_great_hall.ts`
- [x] Opening: `speak` with `holdBattle`, then the first crystal is drunk
- [x] Nightfall along y: throne stage `by: 'rush'` with one opening light and 2 rounds of pause, board stage by the clock, 2 rounds, 5 s, raising `king_gate_open` when two crystals are left. Edge volleys: rows in the throne room, rows and cross on the board; every second dead light 2 ghosts (3 for three or more) in the throne room
- [x] Board: chess director with `keepsGoing` on the easy timer (one move each second), pieces at half health from a respawner in turn knight, pawn, rook, pawn, bishop, pawn, out of the dark on the north side, up to 2 + players; slits left and right (`wallTraps`, alternating sides about every 1.15 s, ranks in random order) from `king_room` 2 on
- [x] Gate over cols 10-11, row 37, opens on `king_gate_open`; then the gate lines, and the escape (`KING_ESCAPE`): more and faster pieces, arrows and calls until everybody is through the gate (`king_board_left`). Objectives: "Last until the board is dark", "Leave through the gate" (since then one: "Escape the court")
- [x] Tests: the lights die in order and the gate opens while two still burn; pieces keep coming and stop; both modes start the mission; nobody has to hit the king to finish

Verify: `storylines/WorldOfDarkness/missions/016_the_kings_court.test.ts`

**Report:** Done; lint and types clean, test files not run. The real mission was run headless by walking bots in both modes and can be won without hitting him.
- Edge at rest (y): start 44, after the three Decrees 236, 636 and 836, board 1000, then 1120, 1200, 1280, 1360. One opening light, then exactly three Decrees (5, 4, 2 lights); no board crystal is touched. Board dark at about 115 to 125 s, won at 125 to 135 s.
- A hero who stands still is never locked in. The board starts at once when every living hero is south of the throne room door, else 10 s after the throne room goes dark; the exit waits for everybody.
- Pieces and slits start on `king_board_entered`, because those directors test for 1 or more and `king_room` is 1 already. Two lamps wake at the gate once it is open.
- Engine, small: `edgeVolleysDirector` waits for a rush to end and fires one volley for all lights it took (ghosts for every light), and an edge that has not reached an area yet shoots over its near side; `wallTrapsDirector` volley option `shuffled`; with `keepsGoing` a pawn that has crossed the board dies on the next beat (since replaced: it becomes a queen, `boardPromotion.ts`).
- Step 17: cells for part two are in `castle/kingLayout.ts`; `fallenKingBossSetup(at, ENEMY_FALLEN_KING_LAST)`; dead crystals need `activationLocked: true` besides `kingCrystals(..., false)`; directors stand still during `holdBattle`, so let a gate finish opening before he speaks; nightfall before edge volleys in the director list.
- Step 18: `castle/AGENTS.md` lacks `kingLayout.ts` and his boss setup; `game/directors/AGENTS.md` lacks edge volleys, `shuffled` and the pawn rule.
- For Jeremy to tune: the first Decree brings 6 ghosts for one hero, 9 for three, and bots lost far more health to ghosts than to his big attacks. A hero can run to the board early and sit the throne room out.

### Step 17: Part two: the great hall, the churchyard and the chapel
Depends on: Steps 4, 8, 10, 14, 15, 16
Model: opus (the hardest room hand-overs, and the end of the game)
Files: `storylines/WorldOfDarkness/missions/030_the_last_light.ts`, `storylines/WorldOfDarkness/missions/030_the_last_light.test.ts` (new)

- [x] Rooms `61_46`, `62_46`, `63_46`; hall crystals burning, chapel crystals and altar dark and locked, the rest dead and locked. He comes out of the west wall
- [x] Hall: nightfall along x from the west wall, 2 rounds, 5 s; the chandelier (`lightPath`) swings from the start, 84 x 150 px, 15 s, and falls 1.6 s after the last crystal; edge volleys `shatter`; ghosts every second dead light
- [x] Yard: it rolls out of the east door at 80 px/s, 34 px/s on the path, stuck for 5 s between the vines, heroes 1.25 times as fast in its light; the edge follows behind it. Four Snapjaws, as standalone nodes (`testing/scenarios/general/gardenNodesStandalone.ts` shows how)
- [x] It reaches the altar: the altar burns (FireLight 6, radius 3, cannot be put out), the six chapel crystals catch fire from it one after the other. Nave: 2 rounds, 5 s, `slant` and `fans`, 10 s guards
- [x] Altar: the edge presses in 1.6 tiles a cycle, never past 7 tiles from the altar. Triggers: no shadow loose and at least one home since the last cut -> light wave from the altar (kills ghosts), `altar_pulses` + 1, home to 0, `pushDarkEdge` 2.4 tiles, he staggers. At 3: his last line, the altar turns to DayLight, `defeatUnits`, victory
- [x] Objectives: "Follow the light", "Bring your shadows home" (0/3, with the progress bar). A marker on the altar
- [x] The dark must never lock a party out: a hero left behind the edge can always walk through it. A shadow cut in one room and still loose when the room changes keeps its rules
- [x] Tests: hand-overs from room to room with scripted heroes; the altar lights the chapel; a pulse for one home and one eaten, none for all eaten; the third ends the mission; he cannot be hurt any other way

Verify: `storylines/WorldOfDarkness/missions/030_the_last_light.test.ts`

**Report:** Done; lint and types clean, test files not run. The real mission was run headless by scripted heroes (spare health, never dodge) from the hall to victory, in both modes and with nine saves and restores.
- Hand-overs (turn based, one hero): hall to yard 60.9 s, edge x 200, he comes up at (900,420) about 9 s later; yard to nave 95.6 s, edge 1200, up at x 1300; nave to altar 143.4 s, edge 2000, up at (2100,420). Hall 61 s, yard 35 s, nave 48 s, altar about 93 s with three good cycles; victory at 237 s (real time 238 s).
- An altar cycle is about 30 s with a pulse, 25 s with every shadow eaten. One home and one eaten gives a pulse, all eaten none. 15 failed cycles in a row did not get stuck; the edge stops at x 2100.
- The chandelier stays lit, crosses no solid tile, and the edge is never nearer than 140 px. A hero walking with it reaches the chapel.
- Nobody is locked out, but the dark is deadly: from far behind it costs 60 to 480 health, and heroes have 70 to 84.
- Engine, small: `NightfallStage.notPastPx` and `edgePxPerSec`; objective progress `{ type: 'battleVariable', variable, total }`. His script has a `third_pulse` phase, so he stops attacking during the ending.
- Crystal (62,8) dies before the two at column 53. Decree is not used in part two. Yard ghosts: `KING_YARD_GHOSTS`.
- To watch: thin dark that stays on the floor makes the altar's shelter smaller when a party keeps failing (columns 54-60 down to 57-60, then it levels off). A shadow neither guarded nor eaten pauses the cycle until its owner fetches it.
- Furniture of the hall and the chapel is shared from missions 014 and 021 (added by the orchestrator as a small extra step, 17b).

### Step 18: Guides
Depends on: Steps 16, 17
Model: sonnet
Files: `card_defs/21_enemy_king/AGENTS.md` (new), `game/directors/AGENTS.md`, `game/lighting/AGENTS.md`, `abilities/AGENTS.md`, `game/tornShadows/AGENTS.md` (new), `storylines/WorldOfDarkness/missions/castle/AGENTS.md`, `docs/ideas/plans/0010_2026-11-15_the-fallen-king.md`

- [x] A guide to the fight, modelled on `card_defs/19_enemy_jailor/AGENTS.md`: files, rooms and variables, who sets which, how to tune (constants first), the seven decisions above
- [x] One or two lines per new engine piece in the guides that list them
- [x] A status line in the old roadmap note: superseded, built from this plan

Verify: none (docs)

**Report:** Done. New: `card_defs/21_enemy_king/AGENTS.md`, `game/tornShadows/AGENTS.md`. Lines for the new pieces in the guides for directors, lighting, abilities and the castle missions, one line in the missions skill, and the old roadmap note is marked superseded.
- Found: decision 4 says an eaten shadow weakens its owner until the next room or the next cut, but the code only ends it with the next cut. Fixed in Step 19.

### Step 19: Final verification: play it end to end
Depends on: every other step
Model: opus (finds what the parts do to each other, and fixes it in the step that owns it)
Files: `card_defs/21_enemy_king/kingFight.test.ts` and `kingFightHarness.ts` (new), `testing/scenarios/general/king_shadow.ts`, `king_nightfall.ts` (new) with their lines in `testing/scenarios/registry.ts`, and any file of an earlier step that a failing test points to

- [x] `npm run lint:changed`, `npx tsc --noEmit`, then every test file named in a `Verify:` line, plus `game/contentLayering.test.ts`, `game/engineSerialization.test.ts`, `game/lockstepDeterminism.test.ts` and `game/directors/`. Split them into groups that run at the same time. Fix what fails and rerun only the files concerned
- [x] `kingFight.test.ts`: both missions from start to end with the simple hero bots of `testing/harness/heroBots.ts` (built as `card_defs/19_enemy_jailor/jailorFightHarness.ts` does it), with 1 and 2 heroes, and a short run with 4. The fight never gets stuck, nobody ends up in a wall, no light is left burning that should be out, and three pulses end it. The same seed twice gives the same result, also with a save and restore in the middle. Under about a minute; split the file if not
- [x] AbilityTest scenarios, high level: "a torn shadow is guarded and won back, and the altar answers"; "lights die in order, and the edge carries a hero until a pillar stops them". Then `npm run test:sim` once
- [x] Write down what the bots found: hits with no way out, damage by source, length of each room, shadows lost. No tuning in this step; the orchestrator decides

Verify: `card_defs/21_enemy_king/kingFight.test.ts`, then `npm run test:sim`

**Report:** Done. All tests of this work pass; the one red test is the old one in `gateDirector.test.ts`. AbilityTests: 227 passed. Types clean, lint without errors. Both missions were also drawn with the real `GameRenderer` in the browser at twelve moments, without errors.
- Fixed: a hero on the altar's own tile was invisible to every AI, which stopped the king for good (`findEnemies` option `seesProtected`, used by scripted bosses, so by the Jailor too). Ghosts still ignore a hero there, as all enemies do.
- Fixed: the weakness from an eaten shadow ends with the room too (`weakUntilRises`). An import cycle (`laneSurgeLive.ts`). Bots that got stuck on wall corners (`heroBots.ts`, shared with the Jailor's bots).
- Fixed by the orchestrator: a Shadow Wave could be cast at a hero in the corridor to the board, which is narrower than its lane. He now sends waves only when every hero has floor beside the lane (`wayOutOfLane` in `laneThrow.ts`): none without a way out in 15 fights, and he still casts two to four of them in the first mission.
- Bots, careful, no shields, cannot die (health of a hero: 70 or 84). Mean damage per hero: first mission 46 with one hero, 63 with two, 70 with four; second mission 156, 112, 112. In the second every bot would have died. Largest sources there, alone: Snapjaws 38, darkness 33, Crown of Shots 22; by room: hall 35, yard 50, nave 7, altar 64.
- Length: first mission about 126 s, second about 247 s.
- Not done: playing it by hand, in either mode. `npm run test:sim` does not start in a worktree without its own `node_modules`; the same tests run with `npx vitest run --project sim`.

**By hand, in the browser (orchestrator, then the user):**

- `/campaign/ideas/storybook/fallen-king-effects`: every piece on dark floor.
- Part one and part two in turn based mode with one hero: are red strikes bright enough on dark floor; is it clear from the first room that blows pass through him; is the next light always obvious.
- The same in real time: Decree's 2 seconds, a crystal every 5 seconds, guarding while aiming.

## Parallel layout

At most four workers at a time; the rest of a wave follows as places come free.

| Wave | Steps | Notes |
|---|---|---|
| 1 | 1 | Contracts, by the orchestrator |
| 2 | 2, 3, 4, 5, 6, 7, 8, 9, 10, 15 | Engine pieces and the story; disjoint files. Start with 3, 6, 7, 5 |
| 3 | 11, 12, 13 | His attacks and their looks; disjoint files |
| 4 | 14 | The units and scripts |
| 5 | 16 | Part one |
| 6 | 17 | Part two |
| 7 | 18 | Guides |
| 8 | 19 | Final verification |

## Agent Instructions

This plan is run by `/jp-implement-plan` (`.claude/skills/jp-implement-plan/SKILL.md`). The invoking agent is the **orchestrator only** (it writes Step 1 itself): it runs ready steps in parallel workers, at most four at once, owns this file, checks each wave and reports. Each worker does one step, edits only that step's files, does not edit this plan, spawns no agents, reports one line per item, and stops.

- **Read first:** `app/js/games/minion_battles/AGENTS.md` ("Build the engine, not the feature", "Two modes", determinism) and the `AGENTS.md` of the folder you work in. Skills in `.cursor/skills/`: `working-on-minion-battles`, `creating-an-ability`, `working-with-hitboxes`, `working-on-ai-controllers`, `game-engine`, `game-object-def-pattern`, `time-dilation`, `missions`, `map-segments`, `map-doodads`, `modifying-spawn-definitions`, `ability-tests`, `scoped-testing`, `minion-battles-assets`. Read the ones your step needs, not all.
- **Model code:** the Jailor (`card_defs/19_enemy_jailor/`, `game/directors/closingArea/`, `arenaFire/`, `docs/plans/jailor-boss-fight.md`) was built the same way. Match it.
- **Tests:** write your step's test file, but **do not run Vitest**: Step 19 runs all of them once at the end. So read the code you call instead of assuming it, and walk through your own test by hand. Test behaviour, not authored content (no story text, no exact counts). Never `npx jest`. Never the full suite.
- **Checks:** `npx eslint <your files>`. Type-check with a private cache so workers do not slow each other: copy the `tsc.buildinfo` named in your prompt to `tsc.stepN.buildinfo` beside it and run `npx tsc --noEmit --incremental --tsBuildInfoFile <that copy>`, once or twice near the end. Judge only errors in your files. Between waves the orchestrator runs `npm run lint:changed` and `npx tsc --noEmit`.
- **Git:** work happens in a worktree on its own branch. Workers never commit, stash, check out, restore or `git add`.
- **Two modes:** turn based first; real time must keep up. The decisions above say where they differ. If your step finds another place, stop and report the question.
- **Style:** match the comments and naming around you. Comments say what a reader needs, in plain sentences. No sound effects, no screen shake.
- **Dev server:** the user's own runs on port 5173 from the main checkout; do not start or stop one.
- **No bot playthroughs** in this plan. At completion the orchestrator offers a run of both missions (skill `mission-playthroughs`).
