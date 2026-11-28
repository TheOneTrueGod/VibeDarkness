import { describe, expect, it, vi } from 'vitest';
// AbilityRegistry first (avoids the CastBehaviours import cycle).
import '../../abilities/AbilityRegistry';
import { CORE_ITEM_IDS } from '../../character_defs/items';
import type { ItemDef } from '../../character_defs/items/types';
import { buildTinyBattleEngine, placePlayerFromLoadout, TINY_BATTLE_PLAYER_ID } from '../../testing/harness/buildTinyBattleEngine';
import { FIXED_DT } from '../gameConstants';
import { GameEngine } from '../GameEngine';
import { spawnCarriedLightsFromEquipment } from './carriedLight';

// No real item carries a light today, so the system is tested with a test-only lantern.
const LANTERN = vi.hoisted(() => ({ id: 'test_lantern', lightAmount: 2, radius: 1 }));

vi.mock('../../character_defs/items', async (importOriginal) => {
    const actual = await importOriginal<typeof import('../../character_defs/items')>();
    const lantern: ItemDef = {
        id: LANTERN.id,
        name: 'Test Lantern',
        description: '',
        slots: ['utility'],
        carriedLight: { lightAmount: LANTERN.lightAmount, radius: LANTERN.radius },
    } as ItemDef;
    return { ...actual, getItemDef: (id: string) => (id === LANTERN.id ? lantern : actual.getItemDef(id)) };
});

function step(engine: GameEngine, ticks: number): void {
    for (let i = 0; i < ticks; i++) {
        engine.waitingForOrders = null;
        (engine as unknown as { fixedUpdate(dt: number): void }).fixedUpdate(FIXED_DT);
    }
}

function battle(equipment: string[]) {
    const engine = buildTinyBattleEngine({ gridW: 20, gridH: 20, localPlayerId: TINY_BATTLE_PLAYER_ID });
    const { player } = placePlayerFromLoadout(engine, {
        playerId: TINY_BATTLE_PLAYER_ID,
        world: { x: 200, y: 200 },
        equipment,
    });
    engine.waitingForOrders = null;
    engine.isPaused = false;
    return { engine, player };
}

/** A Basic Core player who also carries the test lantern. */
function lanternBattle() {
    const b = battle([CORE_ITEM_IDS.BasicCore]);
    spawnCarriedLightsFromEquipment(b.engine, b.player, [LANTERN.id]);
    return b;
}

const followLights = (engine: GameEngine) =>
    engine.state.lightSourceManager.lightSources.filter((ls) => ls.followUnitId !== undefined);

describe('item carried light', () => {
    it('a carried-light item gives the wearer an active, ownerless follow-light on their tile', () => {
        const { engine, player } = lanternBattle();
        const lights = followLights(engine);
        expect(lights).toHaveLength(1);
        const [ls] = lights;
        expect(ls.active).toBe(true);
        expect(ls.lightAmount).toBe(LANTERN.lightAmount);
        expect(ls.radius).toBe(LANTERN.radius);
        expect(ls.followUnitId).toBe(player.id);
        expect(ls.ownerUnitId).toBeUndefined();
        expect(ls.teamId).toBeUndefined();
        expect(ls.x).toBe(player.x);
        expect(ls.y).toBe(player.y);
    });

    it('follows the wearer after they move', () => {
        const { engine, player } = lanternBattle();
        player.x = 300;
        player.y = 260;
        step(engine, 2);
        const [ls] = followLights(engine);
        expect(ls.x).toBe(300);
        expect(ls.y).toBe(260);
    });

    it('goes out when the wearer dies', () => {
        const { engine, player } = lanternBattle();
        const [ls] = followLights(engine);
        player.takeDamage(player.maxHp * 10, null, engine.eventBus);
        expect(player.isAlive()).toBe(false);
        step(engine, 2);
        expect(ls.active).toBe(false);
    });

    it('the Light Core and the Basic Core give off no light', () => {
        expect(followLights(battle([CORE_ITEM_IDS.LightCore]).engine)).toHaveLength(0);
        expect(followLights(battle([CORE_ITEM_IDS.BasicCore]).engine)).toHaveLength(0);
    });

    it('survives a checkpoint round trip without doubling', () => {
        const { engine } = lanternBattle();
        const restored = GameEngine.fromJSON(engine.toJSON(), TINY_BATTLE_PLAYER_ID, null);
        const lights = followLights(restored);
        expect(lights).toHaveLength(1);
        expect(lights[0].extinguishWithFollowedUnit).toBe(true);
        expect(lights[0].lightAmount).toBe(LANTERN.lightAmount);
    });
});
