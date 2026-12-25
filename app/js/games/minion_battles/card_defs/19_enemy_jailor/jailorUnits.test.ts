/**
 * The Jailor, his stake and his rats as units: health by party size, that every ability their data names exists,
 * and that a stake only stands there.
 */
import { afterEach, describe, expect, it } from 'vitest';
// AbilityRegistry first (avoids the CastBehaviours import cycle).
import { getAbility } from '../../abilities/AbilityRegistry';
import { ENEMY_CELL_RAT, ENEMY_GAOL_STAKE, ENEMY_JAILOR } from '../../constants/enemyConstants';
import type { GameEngine } from '../../game/GameEngine';
import { enemyHealthMultiplierFor } from '../../game/units/enemyHealthScaling';
import { createUnitFromSpawnConfig } from '../../game/units';
import { HP_STEP_COMPONENT } from '../../game/units/components/hpStepComponent';
import { PROXIMITY_CAST_COMPONENT } from '../../game/units/components/proximityCast';
import { attackScriptAbilityIds } from '../../game/units/unitAI/scriptedBoss/attackScript';
import { getDefaultHp, getUnitComponentSpecs, getUnitDefEntry } from '../../game/units/unit_defs/unitDef';
import { buildTinyBattleEngine, spawnTinyPlayerUnit, TINY_BATTLE_PLAYER_ID } from '../../testing/harness/buildTinyBattleEngine';
import { resolveParallelOrderPause } from '../../testing/runner/SimulationRunner';
import * as constants from './jailorConstants';

const { JAILOR_CHARACTER_ID, GAOL_STAKE_CHARACTER_ID } = constants;

/** Every ability id named in the fight's constants. */
const ABILITY_ID_CONSTANTS = new Set(
    Object.entries(constants)
        .filter(([name, value]) => name.endsWith('_ID') && typeof value === 'string' && /^\d{4}$/.test(value))
        .map(([, value]) => value as string),
);

/** The ability ids the Jailor's script and components cast. */
function castIds(): string[] {
    const script = getUnitDefEntry(JAILOR_CHARACTER_ID)!.attackScript!;
    const triggers = (getUnitComponentSpecs(JAILOR_CHARACTER_ID) ?? [])
        .filter((spec) => [HP_STEP_COMPONENT.id, PROXIMITY_CAST_COMPONENT.id].includes(spec.type.id))
        .flatMap((spec) => (spec.options as { triggers: { abilityId: string }[] }).triggers);
    return [...attackScriptAbilityIds(script), ...triggers.map((t) => t.abilityId)];
}

let engine: GameEngine | null = null;
afterEach(() => {
    engine?.destroy();
    engine = null;
});

describe('the Jailor', () => {
    it('has 600 health alone and 800 with two', () => {
        const hpWith = (players: number) =>
            Math.round(getDefaultHp(JAILOR_CHARACTER_ID) * enemyHealthMultiplierFor(JAILOR_CHARACTER_ID, players));
        expect(hpWith(1)).toBe(600);
        expect(hpWith(2)).toBe(800);
    });

    it('names only registered abilities', () => {
        const spawned = [ENEMY_JAILOR, ENEMY_GAOL_STAKE, ENEMY_CELL_RAT].flatMap((spawn) => spawn.abilities);
        const ids = [...castIds(), ...spawned];
        expect(castIds().length).toBeGreaterThan(0);
        for (const id of ids) {
            expect(ABILITY_ID_CONSTANTS, id).toContain(id);
            expect(getAbility(id), id).toBeDefined();
        }
    });

    it('lists what his script and components cast among his abilities', () => {
        for (const id of castIds()) expect(ENEMY_JAILOR.abilities, id).toContain(id);
    });
});

describe('a gaol stake', () => {
    it('never moves or acts', () => {
        const eng = buildTinyBattleEngine({ gridW: 20, gridH: 12, localPlayerId: TINY_BATTLE_PLAYER_ID });
        engine = eng;
        spawnTinyPlayerUnit(eng, { playerId: TINY_BATTLE_PLAYER_ID, x: 220, y: 240, abilities: [] });
        const stake = createUnitFromSpawnConfig(
            {
                ...ENEMY_GAOL_STAKE,
                x: 240,
                y: 240,
                ownerId: 'ai',
                characterId: GAOL_STAKE_CHARACTER_ID,
            },
            eng.eventBus,
            eng,
        );
        eng.addUnit(stake, 'initialGameSpawn');
        const casts: string[] = [];
        eng.eventBus.on('ability_used', ({ unitId }) => {
            if (unitId === stake.id) casts.push(unitId);
        });

        for (let i = 0; i < 180; i++) {
            resolveParallelOrderPause(eng);
            eng.stepSimulationFixedTicks(1);
        }

        expect(stake.isAlive()).toBe(true);
        expect({ x: stake.x, y: stake.y }).toEqual({ x: 240, y: 240 });
        expect(casts).toEqual([]);
    });
});
