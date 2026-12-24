import { afterEach, describe, expect, it } from 'vitest';
import { parseBattleRules } from '../game/battleRules';
import { GameEngine } from '../game/GameEngine';
import { resetGameObjectIdCounter } from '../game/GameObject';
import { TerrainGrid, CELL_SIZE } from '../terrain/TerrainGrid';
import { TerrainManager } from '../terrain/TerrainManager';
import { TerrainType } from '../terrain/TerrainType';
import { PLAYER_CHARACTER_ID } from '../game/units/unit_defs/unitDef';
import { CORE_ITEM_IDS } from '../character_defs/items';
import { getAbilityTagsForId } from '../abilities/Ability';
import { buildAdminJoinSpawnInput, spawnPlayerCharacterUnit } from '../storylines/playerCharacterSpawn';
import {
    ACTIVE_FRAME_LOCK_TUNING,
    getActiveFrameLockModifiers,
    getActiveFrameLockOverride,
    setActiveFrameLockTuningForTest,
    type ActiveFrameLockTuningRow,
} from './activeFrameLockTuning';

const EQUIPMENT = [CORE_ITEM_IDS.CommandCore, '002'];

function spawnHero(lockOn: boolean) {
    resetGameObjectIdCounter(1);
    const engine = new GameEngine();
    engine.prepareForNewGame({
        localPlayerId: 'p1',
        randomSeed: 1,
        terrainManager: new TerrainManager(new TerrainGrid(12, 12, CELL_SIZE, TerrainType.Grass)),
    });
    if (lockOn) engine.battleRules = parseBattleRules({ activeFrameLock: true });
    const input = buildAdminJoinSpawnInput(
        { characterId: 'c1', name: 'P1', portraitId: 'warrior', equippedItemIds: EQUIPMENT, researchTrees: {} },
        'p1',
        engine,
    );
    const { unit } = spawnPlayerCharacterUnit(engine, input, { x: 100, y: 100 }, 'initialGameSpawn');
    expect(unit.characterId).toBe(PLAYER_CHARACTER_ID);
    return { engine, unit };
}

afterEach(() => setActiveFrameLockTuningForTest(null));

describe('activeFrameLockTuning table', () => {
    it('ships empty and answers with no override / no modifiers', () => {
        expect(ACTIVE_FRAME_LOCK_TUNING).toEqual([]);
        expect(getActiveFrameLockOverride('x', ['a'])).toBeUndefined();
        expect(getActiveFrameLockModifiers('x', ['a'])).toEqual([]);
    });

    it('injected rows match by id and tag, in table order', () => {
        setActiveFrameLockTuningForTest([
            { abilityId: 'a', modifier: { damageFlat: 1 }, note: 't' },
            { tag: 'melee', modifier: { damageFlat: 2 }, lock: false, note: 't' },
        ]);
        expect(getActiveFrameLockModifiers('a', ['melee']).map((m) => m.damageFlat)).toEqual([1, 2]);
        expect(getActiveFrameLockModifiers('b', [])).toEqual([]);
        expect(getActiveFrameLockOverride('b', ['melee'])).toBe(false);
        expect(getActiveFrameLockOverride('a', [])).toBeUndefined();
    });
});

describe('rule-scoped tuning at spawn', () => {
    it('applies a row by ability id only with the rule on', () => {
        const base = spawnHero(false);
        const abilityId = base.unit.abilities[0];
        const baseline = base.unit.abilityModifiers[abilityId]?.damageFlat ?? 0;
        base.engine.destroy();

        const rows: ActiveFrameLockTuningRow[] = [{ abilityId, modifier: { damageFlat: 7 }, note: 'test' }];
        setActiveFrameLockTuningForTest(rows);

        const off = spawnHero(false);
        expect(off.unit.abilityModifiers[abilityId]?.damageFlat ?? 0).toBe(baseline);
        off.engine.destroy();

        const on = spawnHero(true);
        expect(on.unit.abilityModifiers[abilityId]?.damageFlat).toBe(baseline + 7);
        on.engine.destroy();
        // The injected row object itself is never mutated by the merge.
        expect(rows[0].modifier).toEqual({ damageFlat: 7 });
    });

    it('applies a row by tag only with the rule on', () => {
        const base = spawnHero(false);
        const abilityId = base.unit.abilities.find((id) => getAbilityTagsForId(id).length > 0)!;
        expect(abilityId).toBeDefined();
        const tag = getAbilityTagsForId(abilityId)[0];
        const baseline = base.unit.abilityModifiers[abilityId]?.damageFlat ?? 0;
        base.engine.destroy();

        setActiveFrameLockTuningForTest([{ tag, modifier: { damageFlat: 3 }, note: 'test' }]);

        const off = spawnHero(false);
        expect(off.unit.abilityModifiers[abilityId]?.damageFlat ?? 0).toBe(baseline);
        off.engine.destroy();

        const on = spawnHero(true);
        expect(on.unit.abilityModifiers[abilityId]?.damageFlat).toBe(baseline + 3);
        on.engine.destroy();
    });

    it('no rows = no change, even with the rule on', () => {
        const off = spawnHero(false);
        const on = spawnHero(true);
        expect(on.unit.abilityModifiers).toEqual(off.unit.abilityModifiers);
        off.engine.destroy();
        on.engine.destroy();
    });
});
