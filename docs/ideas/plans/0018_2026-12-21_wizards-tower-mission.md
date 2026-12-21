# The Wizard's Tower: two missions

The Wizard's Tower becomes two missions, one for each end of the tower. In each, the party solves a puzzle in two rooms, learns how the king tricked his court mage, and loosens the seal that holds him. Both lead into [the Court Magician](plan:0007). Nothing is built yet.

- **Low:** a few changes to a few files.
- **Medium:** overhauls a small subsystem.
- **Large:** touches many parts of the code and likely needs a data migration.

---

## Decided {section}

- **Two missions.** The east end first, because the tower's only door is there, then the west end. The sealed wizard is in view in both.
- **The story.** The king was slowly going insane and stopped trusting those around him. He tricked the court mage into sealing himself away.
- **One puzzle per room.** Ideas 1, 2, 3, 4, 5, 7 and 10 are in. Idea 6 is replaced by a rune puzzle that grew out of idea 8.
- **Crystal Laser stays a surprise.** It is not shown before the boss fight.
- **One new enemy.** The Mirror Adept becomes a creature: a twisted raven, once the wizard's familiar.

> [!DIAGRAM] wt-run
> The two rooms of a mission can be done in either order. The missions themselves are always east, then west.

---

## The two missions {section}

### 0. Split the mission and move the map nodes
**Complexity:** Medium (a new mission, new map positions, and a blocked line through the tower)

- **Part 1, the east end:** keeps the `wizards_tower` id. The party enters by the wall walk door, breaks the lab and binding circle seals, and the wizard opens his eyes.
- **Part 2, the west end:** a new mission, `wizards_tower_west`. It starts beside the circle and covers the library and the study. The last seal leads into the boss fight.
- **New order:** East Wall Walk, Part 1, Part 2, the Court Magician.

> [!DIAGRAM] wt-mission-nodes
> The boss node moves onto the great circle itself, in the middle of the four rooms. Today's spot is too close to the new node.

- **The circle sits on the dividing line.** Loading only two rooms would cut it, and the wizard, in half. Both missions should load all four rooms and block the line between the halves.
- **The block needs care.** Heroes must not blink or be knocked across it, and enemies must not spawn on the far side.
- **Map fog:** Part 2 reveals the west rooms instead of the boss mission, so the boss mission no longer reveals new ground.

> [!DETAILS] Files, checks and risks
> - Mission files: `missions/023_wizards_tower.ts` and a new one for the west end, both built with `defineCastleMission`. Copy goes in `chapter3.script.ts`.
> - Order: the victory edges and the chapter's `missionIds` in `WorldOfDarkness.ts`. Fog: `chapter3Fog.ts`.
> - Node positions: Part 1 stays at `63, 45`, Part 2 goes to `62, 45`, the boss to `62.5, 44.5`. Checked against every chapter 3 node and edge: the closest pair is 85 px apart (72 needed), and the boss is 50 px from the nearest passing edge (36 needed).
> - Blocking the line: `terrainOverrides`, as the Great Hall gate does.
> - `castlePath.test.ts` covers the unlock chain, node positions and today's three reach objectives, so it changes with this.
> - `wizards_tower` is switched off for players today (`MISSION_MAP_DISABLED`). Both parts should be switched on together, or the boss becomes unreachable.

### 1. Two seals in each half
**Complexity:** Medium (a seal tile, and objectives that count seals)

Each room holds a seal, and its channel feeds the circle that holds him. Break a seal and the channel goes dark, so the party can see its progress from anywhere in that half.

> [!DIAGRAM] wt-seals-map
> The real terrain of all four rooms. The channels are already painted there.

- **Part 2 opens with the two east channels already dark.** The missions always run in this order, so nothing extra has to be saved.

### 2. The figure in the circle
**Complexity:** Medium (a sealed form of the magician, and crystals grouped by room)

He stands in the middle of the tower in both missions: faint, chained and untouchable. Each broken seal gives him one attack back, and he uses it on the party from then on.

> [!DIAGRAM] wt-figure
> Within a mission the two seals can break in either order. Each room always gives back its own attack.

- **Part 1:** he starts with nothing. The lab gives him Crystal Ram and the binding circle gives him Shard Nova.
- **Part 2:** he starts with both of those. The library adds Rearrange, and the study adds Mirror Swap, which he uses at once for the finale.
- **His familiar comes from him.** He keeps sending it out in both missions (see the new enemy below).
- **Watch for:** Part 2 is played under two or three attacks at once, so each needs a gentler setting than in the boss fight.

---

## Part 1: the east end {section}

### 4. Alchemy lab: break the crucible with his crystals
**Complexity:** Medium (objects that only break to a crystal's ram)

Three braces hold up the great crucible and the party's weapons barely mark them. A crystal ram cracks one. Stand in front of a brace, wait for the aim, step aside.

> [!DIAGRAM] wt-crucible
> Teaches **Crystal Ram**: 0.9 s of warning, a fixed lane, and the crystal stays where it stops.

- **Watch for:** waiting for a ram could feel slow. The crystal should aim at whoever is nearest a brace.

### 5. Binding circle: hold the gap
**Complexity:** Low (the existing purify timer, plus two crystals)

Breaking this seal takes one full round inside its ring, as with the corrupted crystal in the Chapel. Two crystals keep firing shard rings across it.

> [!DIAGRAM] wt-binding
> Teaches **Shard Nova**: read the spokes, stand in the gap, move about a tile for the next ring.

- **Watch for:** it is another "stand here" objective soon after the Chapel.

---

## Part 2: the west end {section}

### 3. Great library: the shifting stacks
**Complexity:** Medium (crystals gliding on a repeating pattern)

Crystals fill a gap between the shelves and swap squares on a steady beat. The party crosses by stepping into the squares they leave.

> [!DIAGRAM] wt-library
> Teaches **Rearrange**: the red circles show where crystals will land, and landing hurts.

- **Watch for:** a group crosses in single file, so four players may queue. A second gap would help.

### 6. Wizard's study: the eight runes
**Complexity:** Medium (rune tiles that can be reset, and an order check)

Eight runes are spread around the study. Four of them, woken in the right order, break the seal. The familiars know the order: each hit makes one shout the next rune.

> [!DIAGRAM] wt-runes
> Standing near a rune wakes it, exactly like lighting a wall crystal.

The answer is a loop, so it does not matter where the party starts.

> [!DIAGRAM] wt-rune-cycle
> The numbers are only for this plan. In the game the runes are symbols.

- **One familiar is enough.** It has 4 health and shouts one rune per hit, so killing one gives all four in order. Because the answer is a loop, each familiar can start from a different rune and still be right.
- **Dark helps, light hides.** This keeps the best part of idea 8: runes and wall crystals compete, so a lit corner is safe but its runes cannot be read.

Suggested rules, all easy to change:

- **The answer is rolled for each battle** from four different runes, so it cannot be looked up or remembered from last time.
- **It is checked after the fourth rune.** Checking after each one would let players find the answer by trial and error.
- **A wrong answer** puts all four runes out and brings the next familiar early.
- **Waking a rune** takes 2 s within one tile. Wall crystals use two tiles, which would catch people walking past.
- **Nothing on screen writes the shouts down.** Remembering them is the puzzle, and the next familiar repeats them.

> [!DETAILS] How it would work
> - Runes: a special tile with `proximityActivation`, listened to through `special_tile_activated`.
> - Resetting: `extinguishSpecialTiles` puts a whole tile type out today, which suits a wrong answer. Runes also need to carry which symbol they are.
> - The order check: a reusable "activate these in order" rule with a `cyclic` option, so later missions can use strict orders too.
> - Rolling the answer: the engine's own random numbers, saved with the battle, so every player gets the same one.
> - Hiding in light: the tile drawing reads the light level at its cell. No rule depends on it.
> - Room: the study is 22 tiles square, enough to keep eight runes at least four tiles apart.

---

## Story {section}

### 7. Echoes: how the king tricked his mage
**Complexity:** Medium (posed ghost figures played during a Time Stop)

When a seal breaks, time stops and pale figures replay one scene, with one line of text. Four seals give four scenes, two in each mission.

> [!DIAGRAM] wt-echo
> The lines are samples, not final text.

- **The scenes play in story order,** whichever seal breaks first. The trick should always land last.
- **Part 1** makes the king look careful and the prison look wise. **Part 2** shows who it was for.
- **It changes the boss fight.** He built the cage himself, for a traitor who did not exist, and has been alone in it since. It also points at the king as the real villain.

### 10. Swapped into the circle
**Complexity:** Medium (a scripted finale using the existing swap and Time Stop)

The last seal in Part 2 breaks and time stops. One by one, each hero trades places with a crystal in the great circle. The chains shatter, he looks up, and the screen goes black.

> [!DIAGRAM] wt-finale
> Teaches **Mirror Swap**, and starts the boss mission from where it ends.

- **The familiar has already taught it.** By now the party has watched a dozen swaps, so this one makes sense at once.
- **Watch for:** players lose control for a few seconds, so it has to be quick.

---

## New enemy: the mirror familiar {section}

### B. The mirror familiar
**Complexity:** Medium (a new unit; most of its rules already exist)

The wizard's raven familiar, twisted by its years at his side. It climbs out of the sealed circle with a glass reflection of itself, again and again, in both missions.

> [!DIAGRAM] wt-familiar
> The solid raven is the real one. The slightly transparent one is its reflection.

- **4 health, and every hit does exactly 1.** Big attacks are wasted on it. Quick, light ones are best.
- **Cannot be stunned or knocked back.**
- **Every hit makes it trade places with its reflection.** One hero chasing it keeps missing, so the party has to cover both spots.
- **Every hit makes it shout a rune,** which rises above it the way a chess piece's move does.

Suggested rules, all easy to change:

- **How often:** a new one about one round after the last one dies. One at a time, or two for three or more players.
- **In Part 1 it only screeches.** Shouting runes there, with no runes to use, would mislead people.
- **Its attack:** a light peck from both bodies at once. It is there to be a nuisance and a clue.

**Decided:** it is a raven. Ravens mimic speech, so shouting runes suits it.

**Decided:** it is a dark creature. Daylight and light waves burn it, and Shield of Light acts on it. Neither mission should use a light wave while the runes are unsolved, since that would destroy it before it shouts.

**Decided:** attacks pass through the reflection and do nothing. It is drawn slightly transparent, so players can tell which one is solid.

> [!DETAILS] What exists and what is missing
> - Damage of exactly 1: `flatDamageReductions` with a floor of 1 already does this. Attacks that ignore target modifiers (Severance) would skip it.
> - Immunity: `UnitTag.CcImmune` covers stuns, knockbacks and interrupts.
> - **Health grows with player count.** Two players would face 8 health, which breaks "four hits, four runes". Units need a way to opt out of that scaling.
> - **The fourth hit kills it,** and the existing health-step component does nothing on a dead unit. The shout should listen for damage and death instead.
> - **Fast attacks:** a flurry or a burn can land several hits in a moment. Shouts should queue so each one can be read.
> - Creature type: `creatureType: 'dark_creature'` on the unit's definition.
> - The reflection: it cannot be targeted or hit, and shots do not stop on it. It needs its own see-through drawing.
> - The swap: `swapUnitPositions`, as the boss uses.
> - The shout: `BoardNotation` draws plain text today. It should become a general "shout" effect that can also draw a symbol.
> - Repeated spawning: `cadenceCast` on the sealed wizard, casting an ability built on `SpawnUnitsBehaviour`.

---

## Engine work behind these {section}

Reusable pieces first, so each mission file stays a config.

- **Seals.** A special tile that breaks from a chosen cause: standing near it, a ram, or a solved puzzle.
- **Ordered activation.** Tiles woken in a set order, strict or looping. The study is its first user.
- **Shouts.** Any unit can call out text or a symbol. Chess pieces and the familiar share it.
- **Reflections.** A unit linked to a harmless copy it can trade places with.
- **Fixed health.** A unit whose health ignores the number of players.
- **Crystal groups.** Crystals assigned to a room and played on a pattern. Today every order goes to all of his crystals on the map.
- **A sealed boss form.** Untouchable, never moves, and only uses attacks that have been unlocked. `court_crystal` fades without a living magician, so this form has to count as one.
- **Staged echoes.** Posed figures and one line of text, played inside a Time Stop.

## Suggested order {section}

- **First:** the split and the map nodes (0), with seals and the sealed figure (1, 2).
- **Then:** the familiar, since both missions use it and the rune puzzle depends on it.
- **Then:** Part 1's rooms (5, then 4). That is a complete first mission.
- **Then:** Part 2's rooms (6, then 3).
- **Last:** the echoes and the finale (7, 10).

## Set aside {section}

Not part of these missions. Kept here in case one suits another mission.

> [!DETAILS] Lead the beam (the first idea 6)
> Dropped to keep Crystal Laser a surprise.
>
> > [!DIAGRAM] wt-study

> [!DETAILS] Writing in the dark (idea 8)
> Its light and dark idea lives on in the rune puzzle.
>
> > [!DIAGRAM] wt-writing

> [!DETAILS] Leave one seal standing (idea 9)
> The party could leave a seal unbroken for an easier boss.
>
> > [!DIAGRAM] wt-leave-one

> [!DETAILS] The Chained Tome (enemy A)
> A spellbook that must be interrupted before it shields everything nearby.
>
> > [!DIAGRAM] wt-enemy-tome

> [!DETAILS] The Snuffer (enemy C)
> Drinks wall crystals as it patrols. It would fit any castle mission.
>
> > [!DIAGRAM] wt-enemy-snuffer
