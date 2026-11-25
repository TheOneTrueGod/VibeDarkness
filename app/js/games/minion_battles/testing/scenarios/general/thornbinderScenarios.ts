/**
 * Thornbinder AI rotation: Bramble (0008) first, then Thorn Burst (0022) while Bramble is spent.
 * Behaviour only: a 0022 cast happened, it damaged the player, and it pushed nobody.
 */
import type { ScenarioDefinition } from '../../types';
import type { GameEngine } from '../../../game/GameEngine';
import { createUnitFromSpawnConfig } from '../../../game/units';
import { initializeAbilityRuntimeForUnit } from '../../../abilities/abilityUses';
import { buildTinyBattleEngine, spawnTinyPlayerUnit, TINY_BATTLE_PLAYER_ID } from '../../harness/buildTinyBattleEngine';
import { THORNBINDER_ABILITY_ID } from '../../../card_defs/0008_ThornbinderBramble/0008Ability';
import { THORN_BURST_ABILITY_ID } from '../../../card_defs/0022_ThornbinderThornBurst/0022Ability';
import '../../../abilities/AbilityRegistry';

const CELL = 40;
const TPS = 60;
const BINDER_ID = 'thornbinder_fallback_binder';
/** Well inside Thorn Burst range (260) and outside melee, so the AI picks the lobbed attacks. */
const BINDER_POS = { x: 2 * CELL + CELL / 2, y: 4 * CELL + CELL / 2 };
const PLAYER_POS = { x: BINDER_POS.x + 160, y: BINDER_POS.y };
/** The Thorn Burst knockback check waits this long after the hit so a push would have started. */
const KNOCKBACK_SETTLE_TICKS = 3;

interface FallbackRun {
    /** Abilities the Thornbinder cast, in order. */
    casts: string[];
    /** Thornbinder's most recent cast; the blast that lands next belongs to it. */
    lastCast: string | null;
    burstDamageTaken: number;
    burstHitTick: number | null;
    burstHitPos: { x: number; y: number } | null;
    pushedByBurst: boolean;
}

const runs = new WeakMap<GameEngine, FallbackRun>();

function checkBurstKnockback(engine: GameEngine, run: FallbackRun): void {
    const player = engine.getLocalPlayerUnit();
    if (!player || run.burstHitTick === null || run.burstHitPos === null) return;
    if (engine.gameTick < run.burstHitTick + KNOCKBACK_SETTLE_TICKS) return;
    // Only the first settle window is judged: the scenario passes right after it, before a later Bramble could push.
    if (run.pushedByBurst || engine.gameTick > run.burstHitTick + KNOCKBACK_SETTLE_TICKS) return;
    const moved = Math.hypot(player.x - run.burstHitPos.x, player.y - run.burstHitPos.y);
    if (player.knockback !== null || moved > 1) run.pushedByBurst = true;
}

function describeRun(engine: GameEngine): string {
    const run = runs.get(engine);
    if (!run) return 'no run';
    const player = engine.getLocalPlayerUnit();
    return (
        `casts=[${run.casts.join(',')}] burstDamage=${run.burstDamageTaken} pushedByBurst=${run.pushedByBurst} ` +
        `player hp=${player?.hp}/${player?.maxHp} t=${engine.gameTime.toFixed(2)}`
    );
}

export const thornbinderThornBurstFallbackScenario: ScenarioDefinition = {
    id: 'thornbinder_thorn_burst_fallback',
    title: 'Thornbinder: casts Bramble, then falls back to Thorn Burst (damage, no knockback)',
    category: 'general',
    generalSection: 'Enemies',
    maxDurationMs: 26000,

    buildEngine() {
        const engine = buildTinyBattleEngine({ gridW: 14, gridH: 8, localPlayerId: TINY_BATTLE_PLAYER_ID, grass: true });
        const player = spawnTinyPlayerUnit(engine, {
            playerId: TINY_BATTLE_PLAYER_ID,
            x: PLAYER_POS.x,
            y: PLAYER_POS.y,
            abilities: [],
        });
        // Stands still and survives both rounds, so damage is the only thing asserted.
        player.unitAITreeId = 'static_test_no_ai';
        player.maxHp = 999;
        player.hp = 999;

        const binder = createUnitFromSpawnConfig(
            {
                id: BINDER_ID,
                characterId: 'thornbinder',
                name: 'Thornbinder',
                x: BINDER_POS.x,
                y: BINDER_POS.y,
                teamId: 'enemy',
                ownerId: 'ai',
                abilities: [THORNBINDER_ABILITY_ID, THORN_BURST_ABILITY_ID],
            },
            engine.eventBus,
            engine,
        );
        initializeAbilityRuntimeForUnit(binder);
        engine.addUnit(binder, 'initialGameSpawn');

        const run: FallbackRun = {
            casts: [],
            lastCast: null,
            burstDamageTaken: 0,
            burstHitTick: null,
            burstHitPos: null,
            pushedByBurst: false,
        };
        engine.eventBus.on('ability_used', (e) => {
            if (e.unitId !== BINDER_ID) return;
            run.casts.push(e.abilityId);
            run.lastCast = e.abilityId;
        });
        engine.eventBus.on('damage_taken', (e) => {
            if (e.unitId !== player.id || e.sourceUnitId !== BINDER_ID) return;
            if (run.lastCast !== THORN_BURST_ABILITY_ID) return;
            run.burstDamageTaken += e.amount;
            if (run.burstHitTick === null) {
                run.burstHitTick = engine.gameTick;
                run.burstHitPos = { x: player.x, y: player.y };
            }
        });
        runs.set(engine, run);

        // Keep the quiet player "busy" so the runner keeps simulating for the whole scenario.
        for (let tick = 90; tick <= 25 * TPS; tick += 90) {
            engine.state.orderMgr.queueOrder(tick, { unitId: player.id, abilityId: 'wait', targets: [] });
        }
        return engine;
    },

    getInitialOrders(engine) {
        return [{ unitId: engine.getLocalPlayerUnit()!.id, abilityId: 'wait', targets: [] }];
    },

    assertPass(engine) {
        const run = runs.get(engine);
        if (!run) return false;
        checkBurstKnockback(engine, run);
        const firstBramble = run.casts.indexOf(THORNBINDER_ABILITY_ID);
        const firstBurst = run.casts.indexOf(THORN_BURST_ABILITY_ID);
        if (firstBramble < 0 || firstBurst < 0 || firstBurst < firstBramble) return false;
        if (run.burstDamageTaken <= 0 || run.burstHitTick === null) return false;
        // Wait until the knockback settle window has passed before judging "no push".
        if (engine.gameTick < run.burstHitTick + KNOCKBACK_SETTLE_TICKS + 1) return false;
        return !run.pushedByBurst;
    },

    failureMessage: describeRun,
    describeState: describeRun,
};
