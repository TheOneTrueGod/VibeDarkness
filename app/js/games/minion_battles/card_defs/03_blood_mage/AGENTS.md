# Blood Mage (Ability group 03)

Ranged/mid-range archetype that spends its own HP as a resource to hit and shield allies.

**Rules voice:** Imperative, verb first, numbers in the same clause. "You" is flavour only. The HP pip shows the cost, so the tooltip does not repeat it. Blood Mend is the exception that names `{Floor at 1}`.
Every ability costs HP to cast — see `abilities/Ability.ts`'s `hpCost`/`hpCostGate`; deduct it with
`abilities/hpCost.ts` (`payHpCost` / `payHpCostBehaviour`), never by hand.

**Visual identity:** black + red, always **blended/misty** — never a stark two-tone split. The
mist reads as life, blood, and death together, not "good half / bad half."

**Mechanical feel:** deliberately risky — longer windups than the typical ~0.2-0.4s norm, so
casting exposes the Blood Mage. Blood Shard is the deliberate exception: a cheap, quick poke
(`QUICK_THROW_PROFILE`) that fills the gaps between the slow, risky casts.

Blood Mend's `floorAtOne` HP gate exists specifically so a
dying Blood Mage can still land one last desperate save (it can never be blocked by the HP
cost, only clamped so it can't kill the caster).

**Water overlap:** three Blood Mage research nodes (`researchTrees/trees/blood_mage.ts`) **replace** their blood cards with the Water tree's ice cards (`card_defs/15_water/AGENTS.md`, `replaceCard`): Ice Claws (`1501`, requires Bloody Claws, replaces `0306`), Ice Shards (`1502`, requires the Core, replaces `0304`) and Frozen Field (`1503`, requires Blood Burst, replaces `0302`). Prep offers one card per pair. Each ice card's slot has an Ice / Blood mode strip (`fallbackMode`, `ownedCardModes`) and casts the blood card when Ice can't be paid for. The Blood Mage core grants Water (`resourceGrants`: max 10, starting 6), so every Blood Mage has the bar whether or not it owns an ice card. A standalone Water core comes later.

| Path | Purpose |
|---|---|
| `0301_BloodMend/` | Ally blood shield (30 HP, fades over 7s, heals half of what fades via `ShieldBuff.decayHealFraction`) costing HP (`hpCostGate: 'floorAtOne'`); `{Rend 4}` around the ally adds +4 shield per enemy hit (keyword use + `perRendHit`). Subdued VFX: circles stay within unit radius + 20 px (`subduedBurstRadius` / `subduedImpactRadius`). Replaced Protect (0303) |
| `0302_Burst/` | Cone damage costing HP, modeled on `card_defs/0121_ConeOfLight/`. Frozen Field (`1503`) takes its slot while castable and keeps Burst one click away on its mode strip (`modeAbilityIds`) |
| `0304_BloodShard/` | Quick-throw blood projectile costing a little HP; 3 uses (a full set recovers over a round); granted by the Blood Mage Core node. Base kit: on release the nearest bleeding enemy within range bursts a shard; research "Blood Splinters" (requires Core, `blood_mage_shard_splinters`, via `getAbilityTimings`) raises that to the nearest 3. Each burst (`ProjectileLaunch.withEmergeFrom`): 4 damage to it, `consumeBleedStacks` up to 4, then the shard flies at the cursor for 4. Hosts come from `findBloodSplinterHosts`. The launch (`bloodSplinterLaunch`), research check (`hasBloodSplinters`), preview (`drawBloodSplinterPreview`) and tooltip line are exported and reused by Ice Shards (`1502`), which bursts splinters on each of its two throws |
| `0305_BloodPact/` | Links an ally to the caster for 2 rounds (`buffs/DamageLinkBuff.ts`): half the ally's life loss moves to the caster. HP cost paid over time (`buffs/HpDrainBuff.ts`); tether drawn by `buffs/tetherVisual.ts` |
| `0306_BloodyClaws/` | Three-strike melee combo (left, right, X) built by `abilities/clawCombo.ts` (`buildClawCombo`, shared with Ice Claws `1501`) from `hitboxes/AimFrameSegmentHitbox.ts` claws; strikes 2-3 use `SelectTargetDef.turnLimit`; each strike steps toward its own target first (`SelectTargetDef.lunge`, `abilities/stepLunge.ts`); each claw hit adds bleed (`applyBleedToPrimaryTarget`) |
| `../../abilities/bloodMageAllySplash.ts` | Ally-target hover preview hitbox that draws Rend's area (keyword `rend`, `abilities/keywords/rendKeyword.ts`) for Blood Mend |
| `../../abilities/bloodMageVfx.ts` | Shared blood-mist VFX helpers (windup burst, travel, impact flash) — reused by every Blood Mage ability instead of bespoke one-offs |
| `../../game/effect_defs/bloodMageEffects.ts` | Effect visuals the helpers above spawn (`BloodMistBurst`, `BloodMistImpact`, `BloodConeFlash`) |
| `../../game/ShieldShimmerFilter.ts` | Shield shimmer visual filter (black/red/transparent) rendered on units carrying a `ShieldBuff` |
