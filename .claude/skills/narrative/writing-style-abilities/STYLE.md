# Abilities writing — style template

Use **`[Canon]` / `[Draft]` / `[Open]`** on section headings per `narrative-hub`.

## Names [Draft]

- **Pattern:** length, metaphor density, when to use proper nouns vs generic verbs.
- **Consistency:** how names relate to upgrade lines or element themes.

## Descriptions (cards / tooltips) [Canon]

Card text is **card-game text**, as in Slay the Spire or Hearthstone: rules printed on a card, not prose that explains them. Write the fewest words that let someone play the card. A pill, a number or a keyword alone is a complete description.

- **Length:** one clause for the action. Keywords sit in that clause. A second line only when there is a second action; set it apart with `TOOLTIP_BLANK_LINE` (`abilities/tooltipLineSegments.ts`). Longer than that, the extra belongs on a reminder card or in flavour text.
- Lead with the verb and the numbers: what it deals, to how many, how often.
- Say what the card does before its limits. Leave out caps and side rules a player does not need to use it (most targets per pulse, what happens to structures), unless research changes that number: then keep it, so the upgrade shows.
- Numbers are `{dynamic stat}` tokens; stats and resources are pills (`statPillToken`, resource pills), never spelled out beside the pill.
- No feelings, imagery or lore. That belongs in flavour text (below).

Good:

- `Deal {2} damage to {4} Enemies`
- `Create a turret that shoots {4} times dealing {3} damage`
- `{attack +2}` (Mighty: the whole description)

Avoid: `Hurl the conjured sword. It spins into the first enemy along its path...` (imagery, and longer than the mechanic needs).

### Keep it positive [Canon]

Keep a positive gaming experience. Focus on the good first, and frame things in terms of positives and bonuses. This applies to tutorials, tooltips and any text that teaches a mechanic.

- Lead with what the player gains or can do, then give the limit.
- Say what a mechanic rewards ("land 3 strong effects to expose it, taking double damage"), not only what it blocks.
- Frame a threat as a window of opportunity where it is true ("it is nearly beaten and has gone into a frenzy").

| Before | After |
|--------|-------|
| `This boss is resistant to stuns and knockbacks. It shrugs off the first 2 strong effects.` | `Stuns and knockbacks can crack this boss open. Land 3 strong ones and it takes double damage.` |

### Cut list [Canon]

Delete these on sight:

- **"per level" / "per rank"**: the level counter (`0/5`) already says it.
- **"Each X adds Y", "which means", "so that"**: that explains a rule, so it belongs on a reminder card (next section).
- **Restating a pill in words**: "+20 Max Health" next to a heart pill.
- **Saying what is already true**: "this ability", "when you use it", "during battle", "you gain the ability to".
- **Connective filler and full stops on a single clause.**

### Reminder card or card text? [Canon]

A **reminder card** is the small card beside a tooltip that explains a mechanic, like a keyword card beside an ability tooltip or the Attack card beside a research tooltip. Explain a rule on a reminder card when **any** of these is true:

- It appears, or could appear, on more than one card or node.
- It is a rule about how a stat, status or resource works, not about what this one card does.
- Explaining it would more than double the card's text.

Keep it on the card only when it is specific to this card and fits in a few words. When unsure, use a reminder card: turning a repeated sentence into a reminder later means editing every card that has it. A sentence that appears on two cards is a missing keyword; flag it.

**Build the engine, not the sentence.** Before writing an explaining sentence, check for a keyword, stat or resource whose reminder already covers it. If none does, create one rather than writing the sentence:

- Keywords and glossary terms: `abilities/keywords/keywordRegistry.ts` (reminders show beside ability tooltips).
- Character stats: `reminder` on the entry in `app/js/characterStats.ts` (shown beside research tooltips whenever the stat's pill is in the text).

### Reminder card body [Canon]

The reminder is one dry technical sentence. Name the rule, then what it does. No flavour, no second person, no encouragement, and no restating the card that pointed at it.

- `Knockback interrupts a target's actions and pushes them away`
- `Dim Light lasts for 1 round with a small radius`

Keep numbers and sizes concrete ("1 round", "a small radius"). If the sentence starts explaining why the rule exists, cut it back to the fact.

### Before / after [Canon]

Real trims. Add a pair here whenever a description gets cut down in review.

| Before | After |
|--------|-------|
| `{attack +2} per level. Each Attack adds {10%} damage.` | `{attack +2}`, with the Attack reminder card `{attack +1} = {+10%} damage` |
| `Command the nearest pet to slam a bramble patch, dealing damage and leaving lanternite-style thorns that slow movement and damage shadow creatures.` | `Your spirit deals {7} damage and leaves {Brambles}`, with the Brambles reminder card |
| `Deal {4} damage to the first {5} enemies, then {Knockback 3}` / `Nearby enemies are nudged toward it up to {4} times for {1} damage, up to {5} enemies` | `Fire a projectile that deals {4} damage` / blank line / `As it travels, it pulses dealing {1} damage and {pulling} enemies towards it` |
| Gravity Core node: `You learn to feel the pull between things, and to grip it. Danger passing close strengthens your grip, and you can wrap an ally in it to shield them. Start each mission with {4} Gravity.` | `Use the power of gravity to control your opponents' movement.` |

### Card flavour text [Canon]

Every card should also have flavour text. That is where the feel of using the card goes: what it is like to swing it, cast it, or watch it work. Keep it to one short line, and never put mechanics in it.

Set it as `flavorText` on the ability (`AbilityStatic.flavorText`; the `define*` archetypes pass it through). The hover tooltip shows it in italics under the card text. Research nodes use the same field name. Reference: the Armory cards in `card_defs/10_armory_core/`.

### Card / research `description` fields [Canon]

When a mechanic has a named keyword, prefer the keyword form (with keyword styling) over a prose paraphrase of the same rule.

- Prefer: grants `{Entombed}` / deals damage and `{Knockback 2}`.
- Avoid: long explanations of “throws still work while in walls” or “pushes units away” when the keyword already names that rule.

A keyword written inside that sentence is an inline token (see **Keyword lines**). A keyword that is its own fact stays on its own line.

### Size-system words (`DescriptiveValue`) [Canon]

`{${DescriptiveValue.Huge}}` and friends render as an adjective-like label (`<Huge>`), not a noun, so comparatives read badly when the label sits directly in front of them ("reaches <Huge> farther", "<Small> more damage").

- Write **"a {size} amount"** before the comparative: "reaches a `{Huge}` amount farther", "deal a `{Small}` amount more damage", "lasts a `{Huge}` amount less time".
- Applies to any size label used with `farther`, `more`, `less`, `larger`, `longer`, etc. Labels that already modify a noun ("a `{Large}` radius") need no change.

### Keyword lines [Canon]

A keyword is a highlighted `{token}` tied to one reminder card. It may sit inside the card's sentence when it is part of that action, or stand on its own line when it is a separate fact. Both use the same `{...}` token the tooltip highlights. Do not paraphrase a keyword in plain words ("pushes units away") when the keyword name, or a form of it, can take that place in the sentence.

**Inline.** Prefer this when the keyword belongs to the same action as the rest of the line. The token is the word the sentence needs, including another tense or form. `{Knockback}` and `{knocks back}` are the same keyword; both open the Knockback reminder. Do not invent a new keyword per tense, and do not explain the keyword in that same sentence.

- `Deal {3} damage and {Knockback} targets hit`
- `Creates a {Dim Light} at the target`
- `An explosion {knocks back} each target hit`

Keep a tier or count on the token when this card's rule depends on that number (`{Knockback 2}`, `{Bright 3}`). A verb form does not also spell the number out beside it.

**Own line.** Use this when the keyword is the whole description, or a fact that would clutter the sentence. One keyword per array entry. The entire line is `{KeywordName value}` only — e.g. `{Bright 3}`, `{Knockback 1}`. No trailing period, no conditional prefix (`On Block:`, `On hit:`), no explanatory prose on that line.

**Keyword with an effect.** When the keyword carries its own extra effect, lead with the token, then a colon and a short clause: `{Devour Light 1}: gain {1} additional light`. Still one keyword on that line, and no `On hit:`-style prefix. This can be its own array entry.

| Line type | Format | Example |
|-----------|--------|---------|
| Description with an inline keyword | The sentence, keyword in place | `` `Deal {3} damage and {Knockback} targets hit` `` |
| Description line | Prose + inline `{dynamic stats}` | `` `Deal {${DAMAGE}} damage` `` |
| Keyword line | Entire line is `{Keyword value}` only | `'{Bright 3}'`, `'{Knockback 1}'` |
| Keyword-with-effect line | `{Keyword value}: effect` | `` `{Devour Light 1}: gain {1} additional light` `` |

**Reference implementations:** see `getTooltipText` in `card_defs/08_light_core/0801_LightBlast/`, `card_defs/utility/0601_ThrowTorch/`, `card_defs/0108_ThrowChargedRock/`, and `card_defs/0110_ShiningBlock/`. For keyword mechanics, see `abilities/brightKeyword.ts` and `crowdControl/knockbackKeywords.ts` — do not paste tier enums here.

### Tree voice [Canon]

Rules lines are imperative and lead with the verb and the numbers. "You" belongs in flavour. Each tree's `AGENTS.md` states the flavour voice and the subject of the rules line (Command's rules name "Your spirit"). Read that section before writing a card in the tree.

### Inflected keywords [Canon]

Another tense of a keyword opens its reminder only when that form is registered. Glossary terms list every form in `matches` in `abilities/keywords/keywordRegistry.ts` (Dodge/Dodging, Bleed/bleeding, Stun/stuns/stunned, Grab/grabs/grabbed). A keyword def matches its display name plus a number (`Knockback 2`). `{knocks back}` does not open the Knockback reminder until that form is listed there. Register the form beside the reminder. Do not invent a second keyword for a tense.

### Nudge, Stagger, and Gust [Canon]

A non-interrupting nudge is not `{Knockback}`. Swords and wind attacks nudge. Write "nudge". Singularity's steady tug is `{pulling}`: highlighted, with no reminder card, because the Pull card says it interrupts. `{Knockback}` interrupts and pushes. `{Pull}` is the same mechanic toward the source.

`{Stagger}` is the weak stun: the target cannot move or act, and armour absorbs it without spending a charge. Do not write "staggered" in plain words.

The same clear-effects rule on more than one card is `{Gust}`, not a copied sentence. Gust destroys harmful ground and air effects in the area.

### Mode strips [Canon]

The mode strip owns the fallback and the choice of mode. Do not write "When you can't pay, the slot casts X instead" on the card. Do not describe both modes in one rules line. The rules line is the action of the mode it is on. The strip's `modeDescriptions` stay one terse sentence.

### Distances [Canon]

Never write `px` in player-facing text. Give the distance in tiles.

### Hidden windups [Canon]

Slow movement during a windup is not shown. Only the `swift` preset adds `{Swift}`. Do not write that the caster can move slowly, or any other sentence about a hidden windup preset.

## Research nodes [Canon]

`description` is a high-level summary: one short, flavourful sentence that says what the node lets you do and fits the card's 3 lines. It does not list every part of the node or its numbers; the abilities and before / after numbers are on the node's hover tooltip. No "You learn to".

- A node that upgrades a card names the card (`Stretch Gravity Locus to catch more enemies in its grip.`).
- A node that changes a stat or resource is just the pill: `{health +20}`, `{attack +2}`.

`flavorText` leans into what the research tree is doing: the fantasy of that tree, told through this node.

Each tree's fantasy is written in its content folder's `AGENTS.md` (for example, `card_defs/10_armory_core/AGENTS.md`). Read it before writing a node's flavour, and keep every node in the tree telling the same story.

## Icons and VFX briefs [Open]

- If you brief art or VFX here: palette motifs, silhouette rules, forbidden clichés—**themes**, not a gallery of every icon.

## In-battle feedback (log, popups, hints) [Draft]

- **Tone:** terse vs flavorful; whether to personify the card or stay systemic.
- **Length:** hard caps if any.

## Reference implementations [Draft]

Point agents to representative folders under `app/js/games/minion_battles/card_defs/` (or similar) instead of pasting full strings.
