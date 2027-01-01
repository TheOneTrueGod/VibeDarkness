# crowdControl/

Hard CC application, duration resists, knockback keywords, and boss CC armour. Stun/launch/knockback entry points share the hard-CC armour gate so bosses absorb hits before a stun lands. Every stun that lands (or breaks armour) interrupts the target inside `tryApplyHardCcStun`, so callers pass the engine and never interrupt separately. Units tagged `UnitTag.Structure` (nests, Garden Heart nodes) fully resist knockback, pull, nudge, lift, and every armour-gated hard CC: stun, stagger and grab (`isImmuneToHardCc`, checked at the top of `applyCcThroughArmourGate`; no armour consumed, never Exposed). Plain CC interrupts still reach them. Units tagged `UnitTag.GridBound` (chess pieces) take every CC, but are only ever moved whole squares: see `game/units/gridBound.ts`.

## Folder map

| File | Owns |
|------|------|
| `tryApplyHardCcStun.ts` | Canonical hard-stun apply path (potency check → absorb vs land). |
| `hardCcGate.ts` | `applyCcThroughArmourGate`: shared juggernaut / iFrames / Exposed / resist / armour gate used by stun and Stagger. |
| `tryApplyStagger.ts` | Stagger (weak stun) apply path; same gate with a weak armour charge of 0. |
| `tryApplyLift.ts` | Lift/slam hard CC; same armour gate as stun. |
| `knockbackKeywords.ts` | Tiered knockback apply helpers (also armour-gated). |
| `ccArmourState.ts` | Runtime `unit.ccArmour` shape, JSON bridge, and armour helpers. |
| `resolveCcDuration.ts` | Duration resist percent/flat before armour gating. |
| `ccDefinitions.ts` / `ccTypes.ts` / `ccConstants.ts` | Shared CC typing and constants. |
| `grab/` | Grab CC (`'GRAB'`): `grabTypes.ts` (`GrabDef` registry via `defineGrab`, effect type ids), `tryApplyGrab.ts` (apply path), `grabRuntime.ts` (per-tick pin and validation, break / complete, draw order). |

## Nudge is not CC

A nudge (`applyNudgeToUnit`, `game/units/unitNudge.ts`; ability effect `nudgePrimaryTarget`) is a short gentle slide with no interrupt, no duration and no armour spent. Use it to reposition (Winddancer), and use knockback when the push should interrupt or break armour. Structures, grid-bound units and units immune to forced movement ignore it, and so do bosses while their CC armour is up or they are `CcImmune` (`resistsNudge` in `ccArmourState.ts`): a Displacer Spirit stands in a Gravity Locus field until it is Exposed, then gets pulled like anyone else.

## Grab

A grab holds one unit on another. `tryApplyGrab(victim, grabber, def, abilityId, engine)` goes through the hard-CC armour gate (armour charge 1, so armoured bosses absorb it), interrupts the victim (which also cancels a block), pins it on the grabber and schedules the def's hold visuals. Charges grab with `ChargeBehaviour.withGrab(def)` / `ChargeAttack` `grab` (first enemy touched; `tryDamageOrBlock` `beatsBlocks` so blocks don't stop it). First user: Husk Grasp (`card_defs/11_enemy_husk/1101_HuskGrasp`).

- State is a buff pair (`buffs/GrabBuffs.ts`): `GrabbedBuff` on the victim (blocks acting, `bodyHeld` so CrowdSpacing and occupancy shoves skip it) and `GrabbingBuff` on the grabber (blocks acting). World clock. The victim's buff decides the end; the grabber's outlasts it as a safety net.
- Each tick, from either side: the grab **breaks** (no payload, visuals cut) if either unit dies or leaves play, the grabber is hard-CC'd or displaced (stun, Exposed, lift, knockback, any other acting-blocking buff), or the victim is displaced (knockback, lift, carry). When the hold runs out it **completes**: release damage (grabber's modifiers) and the def's throw. The thrown unit has combat iFrames until it lands (`GrabThrowDef.iFramesUntilLanded`, default true; knockback `iFramesWhileAirborne`).
- Either way the victim gets `GrabImmuneBuff` for `GRAB_IMMUNITY_TICKS` (3) and `unit_grab_released` is emitted (`unit_grabbed` on landing). Held, holding and just-released units can't be grabbed (`isGrabImmune`).
- Rendering: the smaller unit of the pair draws on top (`isDrawnAboveGrabPartner`, read by `UnitRenderer`).

## Runtime vs wire naming

Gameplay code reads **`unit.ccArmour.*`** (`hardFloor`, `bonusHard`, `hardConsumed`, `breakStunDuration`, …). Unit defs and checkpoint JSON still use the older wire names (`hardCcArmourFloor`, `hardCcArmourConsumed`, …) via the bridge in `ccArmourState.ts`. Do not set flat fields on `Unit` for armour.

Boss baselines (e.g. alpha wolf) live on `combatCc` in `game/units/unit_defs/unitDef.ts`. Chain stacking: each landed break adds `chainStackNextIncrement` to `bonusHard`, then that increment grows by `chainStackGrowth` (def `chainCcStackGrowth`, default 1 = +1, +2, +3...; 0 = every break adds a flat +1, used by the Displacer Spirit). It is serialized as `chainCcStackGrowth` and defaults to 1 for older checkpoints. Ability-test coverage: `enemy_boss_stun_mechanics` in `testing/scenarios/general/enemies.ts` (see the **ability-tests** skill for the multi-order pre-queue pattern).

## Weak CC: Stagger

`StaggeredBuff` (`'staggered'`) is a brief stun that blocks acting and movement via the generic `Buff.blocksActing` flag (read by `Unit.canAct()` / `hasActingBlockingBuff()` and the `unitMovementTick` guard). New blocking buffs should set `blocksActing` rather than add type-string checks. Apply it with `tryApplyStagger(target, seconds, knockbackCtx)`; durations resolve under the `'STAGGER'` CC type.

Weak means armour charge **0** through `applyCcThroughArmourGate`:

- Armoured target (`getEffectiveHardCcThreshold > 0`): absorbed, `hardConsumed` untouched, no Exposed, no chain stacking.
- Exposed target: duration is added to Exposed via `extendDuration` and `boss_exposed_cc_suppressed` is emitted; no Staggered buff.
- iFrames / juggernaut window, already stunned or lifted, and `UnitTag.Structure`: no effect.
- An existing Stagger is replaced only by a longer one (refresh, never extend or stack).
- A landing interrupts active abilities through `engine.interruptUnitAndRefundAbilities`.
