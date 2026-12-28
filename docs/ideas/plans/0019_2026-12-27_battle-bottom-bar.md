# The battle's bottom bar: floating islands

A bar that floats over the bottom of the battlefield: the hero and weapons on the left, powers in the middle, items on the right. **Picked: the One Dock layout, Lantern Light, Hex Rune, and the hero inside the narrower panel.** It has room for more weapons, a second utility item and four consumables, which are not built yet. **The picked bar is now in the game, in both turn based and real time battles.** See it in the [Battle Dock](storybook:battle-dock) Storybook entry. What is left: the second utility slot and consumables.

**Try it in the [Island Bar Mixer](storybook:island-bar), which starts on the picks.** Its controls change the core, the places of the resource bar and the hero, the layout, the frame, the ability card, and what you carry. It also shows [every core](storybook:island-bar?view=cores), [one, two and three resources](storybook:island-bar?view=bars), and all the [layouts](storybook:island-bar?view=layouts), [frames](storybook:island-bar?view=frames) and [cards](storybook:island-bar?view=cards) at once.

Every picture is drawn from the real abilities, item art, buffs and turn plaque, and you can hover and click them. The Lantern and the four consumables are made-up examples.

- **Low:** a few changes to a few files.
- **Medium:** overhauls a small subsystem.
- **Large:** touches many parts of the code and likely needs a data migration.

---

## The picked bar {section}

One Dock, in Lantern Light, with Hex Runes. The rest of this plan has the pieces, the build order, and the options that were not picked.

### [x] The core sets the colours
**Complexity:** Low (the frame reads the core's theme)

The frame glows in the colours of your core's research tree, so it follows any change to a tree's theme. The abilities in each picture belong to that core, because they sit on the glow and share its colour.

> [!DIAGRAM] bb-dock-cores
> Every core with its own resource and sample abilities. You can [open this view in the mixer](storybook:island-bar?view=cores).

- **Which colour goes where:** the darker theme colour is the light pooled at the bottom, and the lighter one is the edge. For Command that puts the secondary (pine) at the bottom and the primary (lime) on the edge, as its other glow effects do. Cores with only a primary get a paler tint of it for the edge.
- **Light** keeps the amber you liked, exactly.
- **Storm, Gravity and Winddancer** come out strongest.
- **Armory** is the faintest. Its steel blue is close to the panel's own navy.
- **Winddancer** is green, like the turn controls and the health ring, so "your turn" stands out less.
- **Blood Mage** has two colours on purpose: the frame is Blood Mage red, but the core's resource is Water, which is seafoam.
- **Basic** is kept plain on purpose: a faint tint and a thin line, at a fifth of the other cores' light. The first real core then feels like a step up.
- **Weapons** has no theme of its own, so it uses the game's plain grey. Like Basic, it has no resource.

### [x] Where the resource goes
**Complexity:** Low (the battle's own resource bars, in a new place)

**Decided:** the resource bar gets a row of its own, below the turn indicator and above the runes. One resource takes the left half. A second fills the right half, and with three they take a third each.

> [!DIAGRAM] bb-dock-bars
> The panel is 168 px tall, up from 146 px without the row. No hero has three resources yet, so the third is a stand-in.

- **Halves** are 178 px each. Armory and Winddancer have only four pips, so half of their bar is empty.
- **Thirds** are 116 px each. Long rows of pips shrink: Command's ten paw prints go from 12 px to 7 px wide.
- **The second resource** can only be Reflex today, which comes with Reactions.
- **Without a resource** the row stays, but empty, so the bar never changes size. New players start on the Basic core, so they see that gap first.

> [!DETAILS] What the build needs
> - `LiquidResourceBar` (Water) is always drawn 160 px wide. It needs a width.
> - `PipResourceBar` and `LightBar` need a pip size. The mock-up scales the whole row in `ResourceStrip.tsx`.
> - Tutorials point at the resource row (`resourceBarHudAnchorId`, `reflexDisplay`), so the anchors move with it.

### [x] Where the hero goes
**Complexity:** Low (the same hero tile, in another section)

The hero can float beside the panel, or sit in its left section with the weapons. Inside comes in two widths.

> [!DIAGRAM] bb-dock-hero
> Each place with what a hero carries today, and with every slot filled. You can try [inside](storybook:island-bar?hero=inside) and [inside, narrower](storybook:island-bar?hero=narrow) in the mixer.

- **Beside:** the panel is 652 px wide and needs a 1438 px window. The largest hero (118 px), and weapons have a section to themselves.
- **Inside:** the panel is 836 px wide and needs a 1492 px window, so it does not fit a 1440 px laptop screen. A lone Torch sits in a very wide section.
- **Inside, narrower:** the panel is 660 px wide and needs a 1316 px window, the smallest of the three. The hero is 96 px, and a single weapon is 54 px instead of 64 px. The items section is only as wide as one utility item (64 px). It grows to 96 px once consumables are revealed, which makes the panel 692 px wide. It never changes with what you carry.
- **Three weapons** are 44 px each in a column when the hero is inside, and 51 px each when it is beside.

**Decided:** inside, narrower. Every section keeps the same 12 px of clear space on its left and right.

> [!DETAILS] What the build needs
> - In the narrower panel a weapon's name has 54 px. Laser Sword (60 px), Charged Rocks (74 px) and Throwing Knives (82 px) need two lines.

---

## What you liked {section}

> [!LIKED] Floating Islands, for the overall look and organization
> No bar across the screen. The map runs to the bottom edge.

> [!LIKED] Weapons on the left, powers in the middle, items on the right
> - The left panel is kept compact, so it has room for more weapon abilities.
> - The right panel has room for more utilities or items later.

> [!LIKED] The hero tile from Hero Center, made more compact
> - Health is the bottom half of the ring, with the number and heart at the foot. The separate health bar and its number go away.
> - Buffs sit in a half circle along the top, with movement points at the top center.
> - Resources go below the hero or to the right, and still leave room for weapons.

> [!LIKED] Terrain and the combat log share the right column
> - Clicking a tile opens the Terrain tab.
> - When a line is added to the log, its tab gets a number.

> [!LIKED] The turn indicator in the same box as the abilities
> The full-width stripes on each side of it go away.

---

## The pieces {section}

### [x] A. The hero tile
**Complexity:** Medium (a new component over data the bar already has)

> [!DIAGRAM] bb-hero-tile
> Everything the left corner shows today, in a 106 px circle.

- **Health** fills from the left and changes colour at the same points as today's bar. A shield is a blue line over it, and an injury blacks out the right end.
- **Buffs** fill the seats nearest the top first. The ring around each one is its time left, and the seconds are in the tooltip. When the seats run out, the last one counts the rest.
- **Resources** are drawn as pips or as a count, depending on the layout. A resource with more than eight points becomes a small bar.

> [!DETAILS] How to build it
> - It replaces `UnitResourcePanel` in battles. That panel also shows the Combo count on the portrait and hunger in the health tooltip, and both need a place here.
> - `HealthSegmentBar` owns the health colours and injury rules. Share them, so the two cannot drift apart.
> - Buffs come from the same `BuffHudIconModel` list the `BuffIcon` row uses.
> - The timeline column still shows the portrait, health and buffs of every hero. It is how you see your teammates, so it stays as it is.

### [x] B. The turn indicator in the box
**Complexity:** Low (the plaque without its side lines)

The plaque is 416 px wide, almost the same as five 76 px cards (412 px), so it sits right on top of the hand. With narrower ability cards the plaque sets the width of the section.

> [!DETAILS] What to watch for
> - Teammate status chips sit on the left stripe today. Without it they need a new place, such as above the box.
> - While you preview an ability the plaque's middle grows to 640 px, wider than the box. Its controls have to wrap or shorten.
> - Real time shows a different plaque there (`RealtimeStatusPlaque`), which moves into the box the same way.

### [x] C. Terrain and the combat log
**Complexity:** Low (two tabs in the right column)

**Decided:** clicking a tile opens the Terrain tab, and it stays open until you go back to the log. The log's tab counts the lines added while it is hidden, and opening the log clears the number.

You can try both in the [mixer](storybook:island-bar): click the ground, then use a few cards.

### [x] D. The compact card
**Complexity:** Medium (a second size of the real card, with every state it has today)

**Decided:** the card to build is Hex Rune, one of the [eight ability cards](storybook:island-bar?view=cards) further down. The pictures here are the first compact card, which it grew from. It keeps everything today's card shows except the name.

> [!DIAGRAM] bb-card-sizes
> The same ability in today's card, the compact card, and the two cards that show their rules without a hover.

> [!DIAGRAM] bb-compact-states
> The art has a faint glow in its research tree's colour, so a small card is still easy to tell apart.

> [!DETAILS] How to build it
> - Make it a size of `AbilitySlot`, not a second component, so the Prepare screen and previews keep the large one and both sizes share their states.
> - It has to carry over: the mode strip, Combo and Finisher badges, the Reflex cost, the real time key badge, recovery, and the on-screen anchors that tutorials and particle effects aim at (`onRegisterCardTarget`, `abilityCardHudAnchorId`).
> - Hex Rune has no name, so the tooltip has to carry it. Mode strips have no place on it yet and need their own check.
> - Phones use a separate card layout (`getUsesMobileCardLayout`), which none of these pictures cover.

### [x] E. Item slots with their own look
**Complexity:** Medium (new slots, and the hero has to know which item gave which ability)

Round slots for the weapon and utility items, matching the Prepare screen. The ring is split into one arc per use, and a recovering use fills in blue. Consumables are square with a count, because they run out instead of coming back.

> [!DIAGRAM] bb-gear-states
> Shape tells you the rule: round comes back, square runs out.

- **Everything a weapon grants is on the left,** always brought, and takes none of the five picks. Every weapon grants its own abilities and Punch.
- **Swing Mace and Laser Sword are weapon skills,** so they follow the same rule when a core grants them and no item does. An ability gets this with the `weaponSkill` tag.
- **Three weapons have to fit.** The Weapons core gives three weapon slots and no utility slot. Every other core gives one of each today.
- **One item can grant several abilities.** Each ability would get its own round slot.

> [!DETAILS] How to build it
> - `characterLoadout.ts` works out `equipmentAbilityIds`, but `playerCharacterSpawn.ts` passes only `weaponAbilityIds` on to the `Unit`. The unit needs a list of item, slot and ability, saved in `unitToJSON` and `unitFromJSON`.
> - Older battle saves have no such list. Their items can fall back to ordinary cards, so no migration is needed.

### F. Hidden slots, revealed later
**Complexity:** Low for the second utility slot. Consumables are Large, see step 7

A slot the player does not have yet is not drawn at all: no lock, no empty outline. The first utility slot already works this way.

> [!DETAILS] How it works today
> - `SLOT_KNOWLEDGE_REQUIREMENTS` in `equipmentSlots.ts` hides a slot until the player has a piece of account knowledge. A second utility slot is one more entry with `whenMissing: 'hidden'`, plus a slot on the cores (`CoreSlotLayout.utilitySlots`).
> - The gate only affects menus. An item left in a hidden slot still works in battle, so the bar should use the same check.
> - There is no consumable slot type yet: `EquipmentSlotType` is `core`, `weapon` or `utility`.

---

## Six island layouts {section}

All six have everything in "What you liked". They differ in how weapons and items are drawn and where the turn controls sit. The first picture of each shows what a hero carries today. The second shows the most this plan makes room for: three weapons, two utility items, four consumables and two resources.

**Decided:** the left and right sections are always the same size as each other, whatever they hold, and all three sections are the same height. What is inside shrinks to fit. Only the kind of ability card changes the height.

- **What that costs:** the sides are always sized for the fullest hero, so a layout needs the same window with one weapon as with three. That is 50 to 160 px wider than the first drafts needed with today's items.
- **Small laptops:** the window widths below are the narrowest that fits with both side columns open. **No layout fits a 1366 px laptop that way**, and today's bar already cuts cards off below 1468 px. Closing one side column gives the map 320 px more, and then all six fit.

### 4A. Side by Side
**Complexity:** Large (the islands themselves, see the build order)

Weapons in a column beside the hero, with light under the hero.

> [!DIAGRAM] bb-island-side
> 162 px tall. Fits a 1536 px window.

> [!DIAGRAM] bb-island-side-all
> Three weapons shrink to 42 px each. The section stays as it was.

- **For:** the closest to what you described, with the widest hand and the most even look.
- **Against:** three weapons make small targets, and a lone Torch leaves the right section looking bare.

### 4B. Matching Cards
**Complexity:** Large (the islands themselves)

Weapons and utility items are drawn with the same kind of card as your powers, whichever of the eight that is.

> [!DIAGRAM] bb-island-cards
> 162 px tall. Fits a 1528 px window.

> [!DIAGRAM] bb-island-cards-all
> Small cards drop their names, because they would be too small to read.

- **For:** one kind of card to learn, and a single weapon shows its name.
- **Against:** items look like powers again, and the hand's cards are narrower (68 px) to pay for wider sides.

### 4C. Named Rows
**Complexity:** Large (the islands themselves)

Weapons and utility items are short rows with their names and uses.

> [!DIAGRAM] bb-island-rows
> 162 px tall. Fits a 1528 px window.

> [!DIAGRAM] bb-island-rows-all
> A new weapon is one more row, and nothing has to shrink.

- **For:** the easiest items to read, and they look nothing like powers. It copes best with three weapons.
- **Against:** long names are cut ("Crystal S..."), and the hand's cards are narrower (68 px).

### 4D. Low Line
**Complexity:** Large (the islands themselves)

The turn controls move to the end of the hand, so there is no header row.

> [!DIAGRAM] bb-island-low
> 124 px tall, the shortest of the six. Fits a 1588 px window, the widest.

> [!DIAGRAM] bb-island-low-all
> The resource counts take the corner that three weapons leave free.

- **For:** covers the least of the battlefield.
- **Against:** it needs the widest window. "Your turn" is small and off to the side, where it is easier to miss. The hero tile is the smallest (86 px), so it has fewer buff seats.

### 4E. Crest
**Complexity:** Large (the islands themselves, and slots placed on a curve)

The hero stands out of the panel, with light climbing one side and weapons round the other.

> [!DIAGRAM] bb-island-crest
> The panels are 134 px tall, and the hero and turn plaque stand 16 px out of them. Fits a 1568 px window.

> [!DIAGRAM] bb-island-crest-all
> Each resource is one more arc, and the weapons spread round the hero.

- **For:** the most character, and the panels cover less because the round pieces stand above them.
- **Against:** the pips and the top weapon sit right on the map, so they are harder to see over a busy fight. A fourth weapon would not fit the curve.

### 4F. One Dock
**Complexity:** Large (the islands themselves)

The hero floats free with no panel. Weapons, powers and items share one, split by thin lines.

> [!DIAGRAM] bb-island-dock
> 162 px tall. Fits a 1488 px window, the narrowest of the six.

> [!DIAGRAM] bb-island-dock-all
> The weapon and item sections are narrower than in the other layouts, so items shrink more here.

- **For:** everything you can press is together, and it fits the most windows.
- **Against:** two islands, not three, so the left, middle and right split is weaker. The hero has no matching piece on the right, so the bar is not symmetrical.

**Decided:** One Dock is the layout to build. With Hex Runes, the resource row and the hero inside, it is 168 px tall and fits a 1316 px window. Its left and right sections are not the same size as each other: each is only as wide as it needs.

---

## Eight ability cards {section}

Every kind shows the same things: art, cost, uses, the use that is coming back, whether you can afford it, and the real time key. All keep the full tooltip.

> [!DIAGRAM] bb-ability-cards
> The hand is Punch, Light Blast (selected), Gather Light (one use coming back), Shield of Light, and Rock Spike (cannot afford). The last card in each row has a key and a Combo badge.

- **1. Named Card:** the compact card so far. The names are small and often wrap.
- **2. No Name:** the same card without its name, and a quarter of today's area. New players have to hover to learn a name.
- **3. Round Token:** a small circle in the tree's colour, with the uses below it and the cost at the upper right. Weapons and items are round too, so the two are easier to mix up.
- **4. Hex Rune:** its edge is its uses, one stretch each, so nothing hangs off it. Four or more stretches take a moment longer to count.
- **5. Full Art:** the art fills the card, the name lies over its foot, and a bar shows the uses. The name covers a little of the art.
- **6. Side Rail:** cost and uses stack down the right side. It is the shortest, and the rail gets crowded with a cost of two and four uses.
- **7. Fill Gauge:** the card fills with the tree's colour, one level per use. You can read it without counting, but art is harder to see over a bright fill.
- **8. Name Rows:** art and name side by side, with the hand in two rows. The names are the easiest to read, and the bar is 12 px taller.

Cards 2, 3, 4, 6 and 7 have no name, so the bar is 146 px tall in place of 162 (116 in Low Line). They would fit even lower, but the hero tile needs that height for its buffs. On these the Combo badge is cut to its count ("1/2").

**Decided:** Hex Rune.

---

## Eight frames {section}

A frame only paints behind a panel and never changes its size, so any frame works with any layout. Here it goes on every panel, so the three look like a set.

> [!DIAGRAM] bb-frames
> The same panel in each frame, with a selected card and one you cannot afford. 1 is the frame from the first mock-ups.

- **1. Plain Panel:** safe and quiet, but it says nothing about the world.
- **2. Forged Iron:** steel with riveted corners. The heaviest border, and a little close to the grey of a card you cannot afford.
- **3. Gilded:** a double gold line with jewelled corners. Its gold is near the yellow of a selected card.
- **4. Castle Stone:** castle blocks with a little moss. Fits the castle chapters best, and the blocks are busy on a small panel.
- **5. Stitched Leather:** the warmest. Brown fights the navy of the side columns.
- **6. Lantern Light:** lit from below in the core's colours, fading out toward the top. A core's own cards share its colour, so they stand out less.
- **7. Turn Plate:** the turn plaque's cut corners, green on your turn and grey when it is not. In real time it would follow the status plaque: green while running, amber while paused.
- **8. Living Dark:** no edge, just drifting darkness. It can vanish on dark maps.

**Decided:** Lantern Light, in the colours of the hero's core.

---

## Build order {section}

Written for the picked bar.

### [x] Step 1. The chosen ability card and the Terrain tab
**Complexity:** Medium (pieces C and D)

The bar stays a bar for now, but shorter. With Hex Runes no card is cut off at 1174 px or wider, and items are still cards in the hand. Turn based and real time share the hand, so both get it.

> [!DETAILS] Files and risks
> - `BOTTOM_BAND_HEIGHT_PX` in `BattleUISlotLayout.tsx` is one number shared by battles, real time battles, the story, character select and the minigames. Make it a prop that defaults to 238, so the other screens do not change.
> - `TerrainDetailsView.tsx` is laid out for the old height, so the bar cannot get shorter until the Terrain tab is in.

### [x] Step 2. Heroes know which item gave which ability
**Complexity:** Medium (piece E)

Without this the bar cannot tell a weapon ability from a power.

### [x] Step 3. The map runs under the bar
**Complexity:** Large (camera, clicks and a layout used only in battles)

> [!DETAILS] What has to change
> - Battles stop using the bottom band of `BattleUISlotLayout`. The other screens keep it, apart from the Prepare screen (step 9).
> - The camera needs a clear area above the islands, so your hero and what you aim at are never behind them.
> - Only the panels take clicks. The ground between them still works, as it does in the mock-ups.
> - Tutorials and particle effects aim at the cards' on-screen anchors, so those have to follow the cards.
> - Give the three sections fixed sizes, and fit what is inside to them. The mock-ups do this in `fitBoxes.tsx`.
> - Below the width a layout needs, let a side column close. The sections keep their size.
> - Phones use a separate card layout, which this plan does not cover.

### [x] Step 4. The islands
**Complexity:** Medium (pieces A, B and E, in the chosen layout)

One panel: the hero tile and weapons, then powers, then items. The turn indicator goes over the powers, with the resource row between it and the runes. Real time has a set of keys for each section (step 8).

### [x] Step 5. The frame
**Complexity:** Low (one painted layer behind the panel)

Lantern Light is drawn in CSS, in `islandChrome.tsx`, with no image files, so it can move over nearly as it is. Its colours come from `glowOf` in `coreSkins.ts`, which works for any theme and belongs in `themes/`.

### Step 6. The second utility slot
**Complexity:** Low (one more slot, hidden by account knowledge)

### Step 7. Consumables
**Complexity:** Large (a new slot type, items with counts, and saving what is left after a battle)

> [!DETAILS] What has to be designed first
> - Do they refill each mission, or are they bought or found and used up for good?
> - Does using one cost your action?
> - The bar only needs an item, an icon and a count, so its room can be planned now without answering these.

### [x] Step 8. Real time: the keys and the Terrain tab
**Complexity:** Low (one key list, by section)

**Decided:** each section of the bar has its own keys, in order from left to right. A key always means the same place, whatever you carry in the other sections.

- **Weapons:** Q, then Z, X and C for more.
- **Powers:** 1 to 5. The number row carries on to 9 for powers a core adds on top of your five picks.
- **Utility items:** E and R.
- **Consumables** still need keys, which step 7 has to pick.

**Decided:** no Terrain tab in real time. The right column keeps only the combat log.

### [x] Step 9. The Prepare screen
**Complexity:** Medium (the same panel, with the loadout in it)

The bar you build is the bar you fight with. The Prepare screen has the same panel in the same place, with your hero, weapons, powers and items where they will be in battle. Hunger and the core are on the hero, and Edit, Equipment and Ready take the place of the turn row. Known Abilities and the equipment list open over it, in the same frame.

---

## Where it stood before {section}

The bar that this plan replaced.

> [!DIAGRAM] bb-today
> The bar takes 238 px. The left corner is mostly empty, the Terrain panel is empty until you click a tile, and seven cards fill the middle.

- **Cards are already being cut off.** Equipment abilities now sit on top of your five picks, so seven cards is the normal hand. Below a window width of 1468 px the last ones wrap into a second row that the bar hides, and it cannot scroll. At 1440 px, 15 px of the seventh card shows.
- **A second utility item makes it worse.** Eight cards need 1584 px, so one would be cut off at 1536 px too. Four consumables as cards would need 2048 px, more than the bar's own 1600 px limit, so they would never fit in one row.
- **The left corner repeats the timeline.** The column above it already shows your portrait, health, buffs and light. Only the movement icons are unique to the corner.
- **A card shows only art, a name, a cost and its uses.** What it does, how long it takes and how far it reaches are all in the tooltip.

---

## Round one: the first eight layouts {section}

Kept for reference. Floating Islands (4) was picked, with the hero from Hero Center (3).

> [!DIAGRAM] bb-compare
> The last three columns are the narrowest window that shows every slot in one row. Red means it does not fit a 1440 px window.

### 1. Compact Cards
**Complexity:** Medium (the compact card, a shorter bar and a shorter Terrain panel)

Today's layout, just smaller. Items stay in the hand, and consumables stack two high at the end of it.

> [!DIAGRAM] bb-compact
> 152 px tall, which gives 86 px back to the battlefield.

> [!DIAGRAM] bb-compact-all
> Four consumables take the room of two cards.

- **For:** the safest step, and nothing moves. It needs no change to how items are stored.
- **Against:** items still look like abilities, and the row gets long. With every slot out it needs 1496 px.

### 2. Gear Rack
**Complexity:** Medium (the compact card, item slots and the Terrain tab)

Three zones: who you are, what you can cast, what you carry. Terrain moves up beside the log, and items get the right corner.

> [!DIAGRAM] bb-rack
> The hero on the left and the gear on the right balance each other.

> [!DIAGRAM] bb-rack-all
> New slots fill the corner. The hand never moves or shrinks.

- **For:** symmetrical now and later, and it fits the narrowest window of all eight (1076 px) however many slots are out.
- **Against:** the gear is a long way from the hand on a wide screen. With only two items the corner looks a little bare.

### 3. Hero Center
**Complexity:** Medium (a new center piece and item slots)

Your portrait sits in the middle with health as a ring round it. Abilities go on one side and gear on the other, and both side columns run to the floor.

> [!DIAGRAM] bb-hero
> Health is the largest thing in the bar.

> [!DIAGRAM] bb-hero-all
> The right wing fills up as slots are revealed.

- **For:** the most character, and the log and timeline both get taller.
- **Against:** the hand has to share the width, so its cards are narrower (68 px) and it still needs the full 1536 px. A sixth ability would not fit. The right side is light until consumables arrive.

### 4. Floating Islands
**Complexity:** Large (the map runs under the bar, so the camera and clicks have to know about it)

No bar at all. Three small panels float over the map.

> [!DIAGRAM] bb-islands
> The map runs to the bottom of the screen.

> [!DIAGRAM] bb-islands-all
> Every panel keeps its size. Only the gear panel fills up.

- **For:** the largest battlefield, and it looks the most modern.
- **Against:** the panels cover enemies and hide clicks along the bottom edge, so the camera has to keep your hero above them. It needs 1532 px.

### 5. Vitals Strip
**Complexity:** Medium (the compact card, item slots and a one-line health strip)

The timeline already shows your portrait, so this one drops it. Health, buffs and light share one line right above the hand.

> [!DIAGRAM] bb-vitals
> Everything about you is in one place, near where you are already looking.

> [!DIAGRAM] bb-vitals-all
> Gear on the left of the hand, consumables on the right.

- **For:** removes the repeated portrait, puts health next to the cards, and both side columns run to the floor.
- **Against:** the busiest middle. The hand shifts sideways when slots are revealed. Characters with two resources need a second line or shorter bars.

### 6. Info Tiles
**Complexity:** Medium (a wide tile that shows its rules)

Wide tiles that say what the ability does, with its timing, and no hover needed.

> [!DIAGRAM] bb-tiles
> Name, rules, timing, cost and uses all at once. The weapon is the sixth tile.

> [!DIAGRAM] bb-tiles-all
> Utility items and consumables go in the right corner.

- **For:** the best answer to cards that say too little. New players can read their whole hand.
- **Against:** the smallest height saving (204 px), and a lot of text once you know your abilities. Rules longer than two lines are cut and still need the tooltip. It needs 1535 px, and three weapons would overflow the six tiles.

### 7. Inspector
**Complexity:** Medium (the compact card, item slots and one shared details panel)

One panel in the lower right explains whatever you point at, an ability or a tile. No tooltips cover the map.

> [!DIAGRAM] bb-inspector
> Hover the cards: the panel follows the pointer.

> [!DIAGRAM] bb-inspector-all
> Move onto the battlefield and it goes back to terrain.

- **For:** small cards can stay small because the details are always in the same spot. No tab to switch.
- **Against:** you look away from the card to read about it. The log loses height. Real time has no Terrain panel today, so it would gain one.

### 8. Card Tray
**Complexity:** Medium (cards that rise, with the turn plaque under them)

Full cards stand behind the turn plaque with only the art and name showing. Point at one and it rises to show everything.

> [!DIAGRAM] bb-tray
> 124 px tall, the shortest bar of the eight apart from the floating panels.

> [!DIAGRAM] bb-tray-all
> Gear and consumables share the right corner.

- **For:** feels like holding a hand of cards, shows the full rules, and gives 114 px back to the battlefield.
- **Against:** a raised card covers the map just above the bar, so it has to drop once you start aiming. The turn plaque moves to the bottom edge, where it is easier to miss.
