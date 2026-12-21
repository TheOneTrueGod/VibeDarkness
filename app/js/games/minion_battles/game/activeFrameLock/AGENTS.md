# Active Frame Time Lock (`game/activeFrameLock/`)

The Active Frame Time Lock battle rule (browser plan 0017, `docs/plans/active-frame-time-lock.md`): when a player unit's cast reaches its active frames, the world stops except for that caster, what its cast fires and the units it strikes; when that settles, the caster gets one decision pause (Combo follow-up, or a move / Wait).

## Files

| File | Owns |
|---|---|
| `ActiveFrameLockController.ts` | The only code that knows the mode: opens, grows, shrinks and closes the lock, records struck units from hit events, installs `engine.activeFrameLockHooks`, and saves its state. |
| `lockRelease.ts` | The release: turns each caster's cast into a decision (`conditionalCancelPaused` + `decisionPointConsumed`) and requests one order pause for all casters. |
| `*.test.ts` | Engine tests (Rock Spike, shared lock, cap, caster death, rule off) and checkpoint determinism. |

Related: `abilities/activeFrameLock.ts` (window resolver: `openAt` / `casterUntil` / `waitForChildren` per cast), `abilities/activeFrameLockTypes.ts` (presets, constants, hooks and JSON types), `balance/activeFrameLockTuning.ts` (rule-scoped balance rows), `game/battleRules.ts` (the latched rule).

## Isolation rules

- The rule is read from `engine.battleRules` (latched at battle start), never from the lobby setting.
- `GameEngine` creates the controller only while the rule is on (lazily on the first tick, or on `fromJSON`) and drops it on `prepareForNewGame`. With the rule off there is no controller, no `activeFrameLock` JSON key and no new event.
- Everything else sees generic pieces only: Time Stop exempt membership (`engine.addTimeStopExempt` / `removeTimeStopExempt`), projectile `sourceCastId`, the order-pause hold (`engine.isUnitOrderPauseHeld`), `ActiveAbility.decisionPointConsumed`, and the conditional-cancel pause. Do not add mode checks elsewhere; extend a generic piece instead.

## Tick position

`controller.update()` runs in `GameEngine.tickLevelEventsAndUnits` right after `unitManager.gameTick` and before `isITSPreviewComplete` / `scheduleParallelPauseAfterUnitTick`, under the `activeFrameLock` performance segment. A close therefore requests its release pause before the parallel pause is scheduled, and the pause forms on the closing tick.

## Lifecycle

- **Open** (no lock open): eligible casts are those of alive, player-owned, non-pet, not-frozen units whose cast key is not yet locked and whose window is non-null. Casts with `openAt <= elapsed < casterUntil` open a Time Stop (cap `ACTIVE_FRAME_LOCK_MAX_TICK_SECONDS`, `frozenHitPolicy: 'immediate'`) exempting the casters; casts whose window opens within `ACTIVE_FRAME_LOCK_SHARE_WINDOW_SECONDS` join and keep winding up. Every caster's cast key is locked. Casts that never lock, or that ran past their window, are locked too, so they are not resolved again.
- **Grow / shrink** (each tick): a caster is done when dead, its cast is gone, or `elapsed >= casterUntil`. The stop's exempt set is synced to: casters not done, active projectiles whose `sourceCastId` is a caster's cast key (children), and struck units still settling (knockback, hover flight, lifted, hitstun). Struck = hit during the lock by a caster (`damage_taken` / `attack_hit` source) or by a child (`projectile_hit`).
- **Close**: the stop is gone (cap) or every caster is done and nothing waited for still moves (children of `waitForChildren: false` casts are not waited for). The open state is cleared first (so the hold lifts), then `endTimeStop`, `active_frame_lock_ended`, then the release.
- **Release**: each living caster's running cast gets the `conditionalCancel` of the first interval ending after `openAt` (resolved like the ability tick), or a move-only decision (`ACTIVE_FRAME_LOCK_NO_FOLLOW_UP_TAG`). `decisionPointConsumed` is always set, so the cast offers no later decision. Every living caster is a waiter at one pause; idle struck player units join it.

## Pitfalls

- Clear the hold before requesting the release pause: a held unit's pause request is dropped (`OrderPauseController.requestMidCastOrderPause`).
- Membership changes reach units at the next tick's clock advance and projectiles in the same tick's projectile phase. A unit struck in the projectile phase is added at the next update, so it moves one tick later than it was hit.
- `engine.addProjectile` replaces the projectile id; the controller re-reads children from `engine.projectiles` every tick and never caches projectile ids.
- The event bus is cleared by `registerCoreEventListeners` (prepare / fromJSON); the engine re-subscribes the controller there. Subscriptions are by stable handler references, so repeats never duplicate listeners.
- `fromJSON` restores the controller before the waiter merge / inference, which skip held units. A checkpoint mid-lock must not infer an order pause for a caster.
- Locked cast keys are pruned each tick once their cast has ended; the saved state is omitted when no lock is open and no key is locked.
- Not covered yet: units a caster summons during the lock are not members, and a lock can overlap another Time Stop (a member of either moves; see `game/time/AGENTS.md`).
