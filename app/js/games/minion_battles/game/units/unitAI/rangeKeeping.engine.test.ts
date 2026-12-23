/**
 * Range keeping in a real engine: a hunting enemy keeps a standoff from its target instead of walking
 * into it when it has nothing to cast, and steps back out of a target it ends up touching.
 * Also checks that the AI never picks an ability it has no uses left for.
 */
import { afterEach, describe, expect, it } from 'vitest';
import { GameEngine } from '../../GameEngine';
import { resetGameObjectIdCounter } from '../../GameObject';
import { TerrainGrid, CELL_SIZE } from '../../../terrain/TerrainGrid';
import { TerrainManager } from '../../../terrain/TerrainManager';
import { TerrainType } from '../../../terrain/TerrainType';
import { MIN_FOLLOW_RADIUS } from '../../gameConstants';
import { createUnitFromSpawnConfig } from '../index';
import type { Unit } from '../Unit';
import { resolveParallelOrderPause } from '../../../testing/runner/SimulationRunner';
import { ENEMY_DARK_WOLF } from '../../../constants/enemyConstants';
import { ensureAbilityRuntimeState } from '../../../abilities/abilityUses';
import { createAINav } from './aiNav';
import { AI_EDGE_TOLERANCE_PX } from './aiRangeBand';
import { applyAIMovementToUnit, pickBestAbility } from './utils';
import { getAbility } from '../../../abilities/AbilityRegistry';
import type { AIContext } from './types';
import '../../../card_defs/index';

const TICKS_PER_SEC = 60;
const BITE_ID = ENEMY_DARK_WOLF.abilities![0]!;

let engine: GameEngine;
afterEach(() => engine?.destroy());

function setup(): { wolf: Unit; player: Unit } {
    resetGameObjectIdCounter(1);
    engine = new GameEngine();
    engine.prepareForNewGame({
        localPlayerId: 'p1',
        randomSeed: 1,
        terrainManager: new TerrainManager(new TerrainGrid(40, 40, CELL_SIZE, TerrainType.Grass)),
        aiControllerId: null,
    });
    engine.setMissionLightConfig(false, 0);
    engine.enemyScalingPlayerCount = 1;
    const player = createUnitFromSpawnConfig(
        { characterId: 'player', name: 'P', x: 20.5 * CELL_SIZE, y: 20.5 * CELL_SIZE, teamId: 'player', ownerId: 'p1', abilities: [] },
        engine.eventBus,
        engine,
    );
    engine.addUnit(player, 'initialGameSpawn');
    player.hp = player.maxHp = 9999;
    const wolf = createUnitFromSpawnConfig(
        { ...ENEMY_DARK_WOLF, x: 12.5 * CELL_SIZE, y: 20.5 * CELL_SIZE, ownerId: 'ai' },
        engine.eventBus,
        engine,
    );
    engine.addUnit(wolf, 'initialGameSpawn');
    return { wolf, player };
}

function setUses(unit: Unit, abilityId: string, uses: number): void {
    ensureAbilityRuntimeState(unit, abilityId);
    // Restart the recovery timer too, so a unit held at 0 uses does not get one back.
    Object.assign(unit.abilityRuntime[abilityId]!, { currentUses: uses, recoveryElapsed: 0 });
}

function stepSeconds(seconds: number, each: () => void): void {
    for (let i = 0; i < Math.round(seconds * TICKS_PER_SEC); i++) {
        resolveParallelOrderPause(engine);
        engine.stepSimulationFixedTicks(1);
        each();
    }
}

describe('AI range keeping (engine)', () => {
    it('a hunting wolf with no bite uses left stops short of its target instead of walking into it', () => {
        const { wolf, player } = setup();
        const contactStop = wolf.radius + player.radius + MIN_FOLLOW_RADIUS;
        let closest = Infinity;
        stepSeconds(8, () => {
            setUses(wolf, BITE_ID, 0);
            closest = Math.min(closest, Math.hypot(wolf.x - player.x, wolf.y - player.y));
        });
        expect(closest).toBeGreaterThan(contactStop);
        // It did close in: it is waiting within its range band, not wandering off.
        expect(Math.hypot(wolf.x - player.x, wolf.y - player.y)).toBeLessThanOrEqual(ENEMY_DARK_WOLF.aiSettings!.maxRange!);
    });

    it('a wolf pressed against its target with nothing to cast steps back out of contact', () => {
        const { wolf, player } = setup();
        const bodies = wolf.radius + player.radius;
        // As a lunge leaves it: touching the player.
        wolf.x = player.x - bodies;
        wolf.y = player.y;
        stepSeconds(3, () => setUses(wolf, BITE_ID, 0));
        expect(Math.hypot(wolf.x - player.x, wolf.y - player.y)).toBeGreaterThan(bodies + MIN_FOLLOW_RADIUS);
    });

    it('a wolf whose bite carries it into its target steps back during the bite recovery', () => {
        const { wolf, player } = setup();
        const bodies = wolf.radius + player.radius;
        let pressedTicks = 0;
        let longestPressedTicks = 0;
        stepSeconds(12, () => {
            const pressed = Math.hypot(wolf.x - player.x, wolf.y - player.y) <= bodies + 1;
            pressedTicks = pressed ? pressedTicks + 1 : 0;
            longestPressedTicks = Math.max(longestPressedTicks, pressedTicks);
        });
        // The recovery alone is 2s; stepping back must start well before it ends.
        expect(longestPressedTicks).toBeLessThan(TICKS_PER_SEC);
    });

    it.each([
        ['from afar', 300],
        ['from contact', 40],
    ])('with an edgeDistance, settles at that gap between the two edges (%s)', (_name, startDistance) => {
        const { wolf, player } = setup();
        wolf.aiSettings = { edgeDistance: 20 };
        wolf.x = player.x - startDistance;
        wolf.y = player.y;
        stepSeconds(6, () => setUses(wolf, BITE_ID, 0));
        const gap = Math.hypot(wolf.x - player.x, wolf.y - player.y) - wolf.radius - player.radius;
        expect(Math.abs(gap - 20)).toBeLessThanOrEqual(AI_EDGE_TOLERANCE_PX + 1);
    });

    it('stands within reach of its shortest-range ability when its maxRange is longer', () => {
        const { wolf, player } = setup();
        wolf.aiSettings = { maxRange: 300 };
        const context = { nav: createAINav(() => engine.terrainManager) } as unknown as AIContext;
        applyAIMovementToUnit(wolf, player, context);
        expect(wolf.walkIntent!.stopRange!).toBeLessThanOrEqual(getAbility(BITE_ID)!.aiSettings!.maxRange);
    });

    it('pickBestAbility skips an ability with no uses left', () => {
        const { wolf, player } = setup();
        player.x = wolf.x + 60;
        player.y = wolf.y;
        const context = {
            nav: createAINav(() => engine.terrainManager),
            getUnit: (id: string) => engine.getUnit(id),
            terrainManager: engine.terrainManager,
            generateRandomInteger: (min: number) => min,
            gameTime: 0,
            gameTick: 0,
            getAbilityUsesThisRound: () => 0,
        } as unknown as AIContext;

        expect(pickBestAbility(wolf, [player], context)?.ability.id).toBe(BITE_ID);
        setUses(wolf, BITE_ID, 0);
        expect(pickBestAbility(wolf, [player], context)).toBeNull();
    });
});
