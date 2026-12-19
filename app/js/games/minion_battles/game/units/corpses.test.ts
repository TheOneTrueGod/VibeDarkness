/**
 * Corpses (`corpses.ts`): which units leave one, that nothing in play can touch one, the limit on non-player
 * corpses, reviving, the snapshot round trip, and players reviving a fallen friend by standing near.
 */
import { describe, expect, it } from 'vitest';
// AbilityRegistry first (avoids the CastBehaviours import cycle).
import '../../abilities/AbilityRegistry';
import { ShieldBuff } from '../../buffs/ShieldBuff';
import { buildTinyBattleEngine, spawnTinyPlayerUnit, TINY_BATTLE_PLAYER_ID } from '../../testing/harness/buildTinyBattleEngine';
import { FIXED_DT } from '../gameConstants';
import { GameEngine } from '../GameEngine';
import { LightSource } from '../lightSources/LightSource';
import { MAX_NON_PLAYER_CORPSES } from './corpses';
import { createUnitFromSpawnConfig } from './index';
import { PROXIMITY_REVIVE_PRESETS } from './proximityReviveDef';
import type { Unit } from './Unit';
import { addUnitTag, UnitTag } from './unitTag';

function step(engine: GameEngine, ticks = 1): void {
    for (let i = 0; i < ticks; i++) {
        engine.waitingForOrders = null;
        engine.isPaused = false;
        (engine as unknown as { fixedUpdate(dt: number): void }).fixedUpdate(FIXED_DT);
    }
}

/** Two players, so one can die without ending the battle. */
function battle() {
    const engine = buildTinyBattleEngine({ gridW: 20, gridH: 20, localPlayerId: TINY_BATTLE_PLAYER_ID });
    const caster = spawnTinyPlayerUnit(engine, { playerId: TINY_BATTLE_PLAYER_ID, x: 200, y: 200, abilities: [] });
    const ally = spawnTinyPlayerUnit(engine, { playerId: 'p2', name: 'Ally', x: 260, y: 200, abilities: [] });
    return { engine, caster, ally };
}

const REVIVE = PROXIMITY_REVIVE_PRESETS.player();
const ticks = (seconds: number) => Math.round(seconds / FIXED_DT);
const progress = (engine: GameEngine) => engine.getCorpses()[0]?.reviveProgress;

function spawn(engine: GameEngine, id: string, characterId: string, x = 400, y = 400): Unit {
    const unit = createUnitFromSpawnConfig(
        {
            id, characterId, name: id, x, y, teamId: 'enemy', ownerId: 'ai', abilities: [],
            unitAITreeId: 'static_test_no_ai', aiSettings: { minRange: 0, maxRange: 0 },
        },
        engine.eventBus,
        engine,
    );
    engine.addUnit(unit, 'initialGameSpawn');
    return unit;
}

function kill(engine: GameEngine, unit: Unit): void {
    unit.takeDamage(100000, null, engine.eventBus);
}

const corpseIds = (engine: GameEngine) => engine.getCorpses().map((r) => r.unit.id);

describe('corpses', () => {
    it('a dead player leaves play but their corpse stays where they fell', () => {
        const { engine, ally } = battle();
        kill(engine, ally);
        step(engine);
        expect(engine.units).not.toContain(ally);
        expect(engine.getUnit(ally.id)).toBeUndefined();
        expect(engine.getCorpse(ally.id)).toBe(ally);
    });

    it('boars and lanternites leave one; darkness creatures, nests and used-up units do not', () => {
        const { engine } = battle();
        for (const characterId of ['boar', 'lanternite', 'lanternite_bound', 'dark_wolf', 'slime', 'lanternite_nest']) {
            spawn(engine, characterId, characterId);
        }
        addUnitTag(spawn(engine, 'scout', 'lanternite'), UnitTag.NoCorpse);
        spawn(engine, 'timed', 'boar').ephemeralDespawnAtGameTime = engine.gameTime;
        for (const u of engine.units.filter((x) => x.teamId === 'enemy')) kill(engine, u);
        step(engine);
        expect(corpseIds(engine).sort()).toEqual(['boar', 'lanternite', 'lanternite_bound']);
    });

    it('keeps only the newest non-player corpses; player corpses neither count nor go', () => {
        const { engine, ally } = battle();
        kill(engine, ally);
        step(engine);
        for (let i = 0; i < MAX_NON_PLAYER_CORPSES + 2; i++) {
            kill(engine, spawn(engine, `boar_${i}`, 'boar'));
            step(engine);
        }
        const ids = corpseIds(engine);
        expect(ids).toContain(ally.id);
        expect(ids).toHaveLength(MAX_NON_PLAYER_CORPSES + 1);
        expect(ids).not.toContain('boar_0');
        expect(ids).not.toContain('boar_1');
        expect(ids).toContain('boar_2');
    });

    it('reviveCorpse brings the same unit back, free of what it was doing when it died', () => {
        const { engine, ally } = battle();
        ally.addBuff(new ShieldBuff(5, 100, 'light'), engine.gameTime, engine.roundNumber, engine.eventBus);
        ally.setMovement([{ col: 1, row: 1 }], undefined, engine.gameTick);
        kill(engine, ally);
        kill(engine, ally);
        step(engine);
        expect(engine.reviveCorpse(ally.id, { hpFraction: 0.5 })).toBe(ally);
        expect(engine.getUnit(ally.id)).toBe(ally);
        expect(engine.getCorpses()).toHaveLength(0);
        expect(ally.hp).toBe(Math.round(ally.getEffectiveMaxHp() / 2));
        expect(ally.buffs).toHaveLength(0);
        expect(ally.movement).toBeNull();
        step(engine, 3);
        expect(ally.isAlive()).toBe(true);
        expect(ally.localTime).toBeCloseTo(engine.gameTime);
        expect(engine.reviveCorpse(ally.id)).toBeUndefined();
    });

    it('a light the unit carried goes out with it and comes back with it', () => {
        const { engine, ally } = battle();
        engine.addLightSource(new LightSource({
            x: ally.x, y: ally.y, lightAmount: 5, radius: 3, followUnitId: ally.id, extinguishWithFollowedUnit: true,
        } as ConstructorParameters<typeof LightSource>[0]));
        const lit = () => engine.lightSources.filter((ls) => ls.active && ls.followUnitId === ally.id).length;
        kill(engine, ally);
        step(engine, 2);
        expect(lit()).toBe(0);
        engine.reviveCorpse(ally.id);
        step(engine);
        expect(lit()).toBe(1);
    });

    it('a snapshot keeps corpses, and a restored one can still be revived', () => {
        const { engine, ally } = battle();
        expect(engine.toJSON().corpses).toBeUndefined();
        kill(engine, ally);
        step(engine);
        const restored = GameEngine.fromJSON(JSON.parse(JSON.stringify(engine.toJSON())), TINY_BATTLE_PLAYER_ID, engine.terrainManager);
        expect(corpseIds(restored)).toEqual([ally.id]);
        expect(restored.getUnit(ally.id)).toBeUndefined();
        expect(restored.reviveCorpse(ally.id)?.isAlive()).toBe(true);
    });
});

describe('proximity revive', () => {
    /** The ally lies dead; the caster stands `dist` px away from the body. */
    function fallen(dist: number) {
        const b = battle();
        kill(b.engine, b.ally);
        step(b.engine);
        b.caster.x = b.ally.x - dist;
        b.caster.y = b.ally.y;
        return b;
    }

    it('a player standing near fills the bar, and a full one revives with a fixed health, not a heal', () => {
        const { engine, caster, ally } = fallen(REVIVE.radiusPx - 10);
        const heals: unknown[] = [];
        engine.eventBus.on('unit_healed', (e) => heals.push(e));
        step(engine, ticks(REVIVE.fillSeconds / 2));
        expect(progress(engine)).toBeCloseTo(0.5, 1);
        expect(ally.isAlive()).toBe(false);
        step(engine, ticks(REVIVE.fillSeconds / 2) + 1);
        expect(engine.getUnit(ally.id)).toBe(ally);
        expect(ally.hp).toBe(REVIVE.hp);
        expect(heals).toHaveLength(0);
        expect(caster.statistics).toEqual({ playersRevived: 1 });
        expect(ally.statistics).toEqual({ timesRevived: 1 });
    });

    it('the bar empties at its own slower rate once nobody is near, and stops at empty', () => {
        const { engine, caster, ally } = fallen(REVIVE.radiusPx - 10);
        step(engine, ticks(REVIVE.fillSeconds / 2));
        const full = progress(engine)!;
        caster.x = ally.x - REVIVE.radiusPx - 100;
        step(engine, ticks(REVIVE.drainSeconds / 4));
        expect(full - progress(engine)!).toBeCloseTo(0.25, 2);
        step(engine, ticks(REVIVE.drainSeconds));
        expect(progress(engine)).toBe(0);
    });

    it('out of reach, or a corpse that is not a player: nothing happens', () => {
        const { engine, caster } = fallen(REVIVE.radiusPx + 10);
        kill(engine, spawn(engine, 'boar', 'boar', caster.x, caster.y));
        step(engine, 60);
        expect(engine.getCorpses().map((r) => r.reviveProgress)).toEqual([0, 0]);
    });

    it('injury gives way when it would leave less room than the revive promises', () => {
        const { engine, ally } = fallen(0);
        ally.maxHp = 16;
        ally.hpInjury = 8;
        engine.reviveCorpse(ally.id, { hp: 10 });
        expect(ally.hp).toBe(10);
        expect(ally.getEffectiveMaxHp()).toBe(10);
        expect(ally.maxHp).toBe(16);
    });

    it('a snapshot keeps the bar and the counts', () => {
        const { engine, ally } = fallen(0);
        step(engine, 60);
        ally.statistics = { timesRevived: 2 };
        const restored = GameEngine.fromJSON(JSON.parse(JSON.stringify(engine.toJSON())), TINY_BATTLE_PLAYER_ID, engine.terrainManager);
        expect(progress(restored)).toBe(progress(engine));
        expect(restored.getCorpse(ally.id)!.statistics).toEqual({ timesRevived: 2 });
    });
});
