import { describe, expect, it } from 'vitest';
// AbilityRegistry first (avoids the CastBehaviours import cycle).
import '../../abilities/AbilityRegistry';
import { CORE_ITEM_IDS } from '../../character_defs/items';
import {
    LIGHT_CORE_CARRIED_LIGHT_AMOUNT,
    LIGHT_CORE_CARRIED_LIGHT_RADIUS,
} from '../../character_defs/items/core/017_core_light';
import { buildTinyBattleEngine, placePlayerFromLoadout, TINY_BATTLE_PLAYER_ID } from '../../testing/harness/buildTinyBattleEngine';
import { FIXED_DT } from '../gameConstants';
import { GameEngine } from '../GameEngine';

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

const followLights = (engine: GameEngine) =>
    engine.state.lightSourceManager.lightSources.filter((ls) => ls.followUnitId !== undefined);

describe('item carried light', () => {
    it('Light Core gives the player an active, ownerless brightness-2 follow-light on their tile', () => {
        const { engine, player } = battle([CORE_ITEM_IDS.LightCore]);
        const lights = followLights(engine);
        expect(lights).toHaveLength(1);
        const [ls] = lights;
        expect(ls.active).toBe(true);
        expect(ls.lightAmount).toBe(LIGHT_CORE_CARRIED_LIGHT_AMOUNT);
        expect(ls.radius).toBe(LIGHT_CORE_CARRIED_LIGHT_RADIUS);
        expect(ls.followUnitId).toBe(player.id);
        expect(ls.ownerUnitId).toBeUndefined();
        expect(ls.teamId).toBeUndefined();
        expect(ls.x).toBe(player.x);
        expect(ls.y).toBe(player.y);
    });

    it('follows the player after they move', () => {
        const { engine, player } = battle([CORE_ITEM_IDS.LightCore]);
        player.x = 300;
        player.y = 260;
        step(engine, 2);
        const [ls] = followLights(engine);
        expect(ls.x).toBe(300);
        expect(ls.y).toBe(260);
    });

    it('goes out when the player dies', () => {
        const { engine, player } = battle([CORE_ITEM_IDS.LightCore]);
        const [ls] = followLights(engine);
        player.takeDamage(player.maxHp * 10, null, engine.eventBus);
        expect(player.isAlive()).toBe(false);
        step(engine, 2);
        expect(ls.active).toBe(false);
    });

    it('a loadout without a carried-light item creates none', () => {
        const { engine } = battle([CORE_ITEM_IDS.BasicCore]);
        expect(followLights(engine)).toHaveLength(0);
    });

    it('survives a checkpoint round trip without doubling', () => {
        const { engine } = battle([CORE_ITEM_IDS.LightCore]);
        const restored = GameEngine.fromJSON(engine.toJSON(), TINY_BATTLE_PLAYER_ID, null);
        const lights = followLights(restored);
        expect(lights).toHaveLength(1);
        expect(lights[0].extinguishWithFollowedUnit).toBe(true);
        expect(lights[0].lightAmount).toBe(LIGHT_CORE_CARRIED_LIGHT_AMOUNT);
    });
});
