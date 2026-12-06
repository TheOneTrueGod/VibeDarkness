/**
 * A windowed cast behaviour gets exactly one `isFirstTick`, whatever game time the cast started at.
 * Cast elapsed time is `gameTime - startTime` over a long `+= dt` sum, so a tick can land a hair past
 * the window start; the next tick's previous sample then sits within the boundary epsilon of the start
 * too, and must not count as a second first tick (Gather Stone harvested twice: rock -> gravel -> dirt).
 */
import { beforeAll, describe, expect, it } from 'vitest';
// AbilityRegistry first (avoids the CastBehaviours import cycle).
import { getAbility, registerAbilityForTest } from '../../abilities/AbilityRegistry';
import { AbilityPhase } from '../../abilities/abilityTimings';
import type { CastBehaviour } from '../../abilities/castBehaviourTypes';
import { defineAbility } from '../../abilities/defineAbility';
import { ensureAbilityRuntimeState } from '../../abilities/abilityUses';
import { FIXED_DT } from '../gameConstants';
import type { GameEngine } from '../GameEngine';
import { executeUnitAbility } from './unitAbilityLifecycle';
import { CORE_ITEM_IDS } from '../../character_defs/items';
import { buildTinyBattleEngine, placePlayerFromLoadout, TINY_BATTLE_PLAYER_ID } from '../../testing/harness/buildTinyBattleEngine';
import { TerrainType } from '../../terrain/TerrainType';
import { Rock } from '../../resources/Rock';

const FIRST_TICK_ID = '0597';
let firstTicks = 0;

const countFirstTicks: CastBehaviour = {
    onTick(ctx) {
        if (ctx.isFirstTick) firstTicks++;
    },
};

const FirstTickProbe = defineAbility({
    id: FIRST_TICK_ID,
    name: 'First Tick Probe',
    image: '',
    resourceCost: null,
    rechargeTurns: 0,
    prefireTime: 0.5,
    targets: [],
    abilityTimings: [
        { id: 'windup', start: 0, end: 0.5, abilityPhase: AbilityPhase.Windup },
        {
            id: 'fire',
            start: 0.5,
            end: 0.6,
            abilityPhase: AbilityPhase.Active,
            castBehaviours: [{ timingStart: 'start', timingEnd: 'end', behaviour: countFirstTicks }],
        },
        { id: 'cooldown', start: 0.6, end: 1.0, abilityPhase: AbilityPhase.Cooldown },
    ],
    getRange: () => ({ minRange: 0, maxRange: 0 }),
    getTooltipText: () => [],
});

function step(engine: GameEngine, ticks: number): void {
    for (let i = 0; i < ticks; i++) {
        engine.waitingForOrders = null;
        (engine as unknown as { fixedUpdate(dt: number): void }).fixedUpdate(FIXED_DT);
    }
}

function battle(abilityId: string) {
    const engine = buildTinyBattleEngine({ gridW: 20, gridH: 20, localPlayerId: TINY_BATTLE_PLAYER_ID, grass: true });
    const { player } = placePlayerFromLoadout(engine, {
        playerId: TINY_BATTLE_PLAYER_ID,
        world: { x: 5 * 40 + 20, y: 5 * 40 + 20 },
        equipment: [CORE_ITEM_IDS.BasicCore],
    });
    player.abilities.push(abilityId);
    ensureAbilityRuntimeState(player, abilityId);
    engine.waitingForOrders = null;
    engine.isPaused = false;
    return { engine, player };
}

/** Casts started after 0..119 idle ticks: covers the float drift of many different start times. */
const LEAD_IN_TICKS = Array.from({ length: 120 }, (_, i) => i);

describe('windowed cast behaviour first tick', () => {
    beforeAll(() => registerAbilityForTest(FirstTickProbe));

    it('fires isFirstTick exactly once, whatever the cast start time', () => {
        const counts: number[] = [];
        for (const lead of LEAD_IN_TICKS) {
            firstTicks = 0;
            const { engine, player } = battle(FIRST_TICK_ID);
            step(engine, lead);
            executeUnitAbility(player, FirstTickProbe, [], engine);
            step(engine, 70);
            counts.push(firstTicks);
        }
        expect(counts.filter((n) => n !== 1)).toEqual([]);
    });

    it('Gather Stone turns rock into gravel and gravel into dirt, never rock into dirt', () => {
        const gather = getAbility('0536')!;
        const rockCell = { col: 6, row: 4 };
        const gravelCell = { col: 6, row: 6 };
        const results: string[] = [];
        for (const lead of LEAD_IN_TICKS) {
            const { engine, player } = battle('0536');
            player.attachResource(new Rock(), engine.eventBus);
            const tm = engine.terrainManager!;
            tm.grid.set(rockCell.col, rockCell.row, TerrainType.Rock);
            tm.grid.set(gravelCell.col, gravelCell.row, TerrainType.Gravel);
            step(engine, lead);
            // Patch centred on (6,5): covers cols 5..7, rows 4..6.
            executeUnitAbility(player, gather, [{ type: 'pixel', position: { x: 6 * 40 + 20, y: 5 * 40 + 20 } }], engine);
            step(engine, 90);
            results.push(
                `${tm.getEffectiveTerrainType(rockCell.col, rockCell.row)},${tm.getEffectiveTerrainType(gravelCell.col, gravelCell.row)}`,
            );
        }
        const expected = `${TerrainType.Gravel},${TerrainType.Dirt}`;
        expect(results.filter((r) => r !== expected)).toEqual([]);
    });
});
