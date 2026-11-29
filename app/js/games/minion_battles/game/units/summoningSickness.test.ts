/**
 * Summoning sickness (`summoningSickness.ts`): enemies spawned mid-battle cannot start casts for a second but
 * still move; initial-game spawns and exempt characters (displacer clones) are untouched; the buff round-trips.
 */
import { describe, expect, it } from 'vitest';
// AbilityRegistry first (avoids the CastBehaviours import cycle).
import '../../abilities/AbilityRegistry';
import { buffFromJSON } from '../../buffs/buffRegistry';
import { SummoningSicknessBuff, SUMMONING_SICKNESS_BUFF_TYPE } from '../../buffs/SummoningSicknessBuff';
import { buildTinyBattleEngine, TINY_BATTLE_PLAYER_ID } from '../../testing/harness/buildTinyBattleEngine';
import { FIXED_DT } from '../gameConstants';
import type { GameEngine } from '../GameEngine';
import { createUnitFromSpawnConfig } from './index';
import { Unit } from './Unit';
import type { SpawnSource } from '../types';
import { SUMMONING_SICKNESS_DURATION } from './summoningSickness';
import { isExemptFromSummoningSickness } from './unit_defs/unitDef';

function step(engine: GameEngine, seconds: number, onTick?: () => void): void {
    for (let i = 0; i < Math.ceil(seconds / FIXED_DT); i++) {
        engine.waitingForOrders = null;
        (engine as unknown as { fixedUpdate(dt: number): void }).fixedUpdate(FIXED_DT);
        onTick?.();
    }
}

function setup(playerX = 600): GameEngine {
    const engine = buildTinyBattleEngine({ gridW: 30, gridH: 30, localPlayerId: TINY_BATTLE_PLAYER_ID });
    engine.isPaused = false;
    const player = createUnitFromSpawnConfig(
        { characterId: 'player', name: 'P', x: playerX, y: 200, teamId: 'player', ownerId: TINY_BATTLE_PLAYER_ID, abilities: [] },
        engine.eventBus,
        engine,
    );
    engine.addUnit(player, 'initialGameSpawn');
    return engine;
}

function spawnWolf(engine: GameEngine, source: SpawnSource, characterId = 'dark_wolf'): Unit {
    const [unit] = engine.spawnUnit(
        {
            characterId,
            teamId: 'enemy',
            abilities: ['0003'],
            aiSettings: { minRange: 0, maxRange: 60 },
            unitAITreeId: 'hunt',
            placement: { kind: 'fixedWorld', x: 200, y: 200 },
        },
        source,
    );
    return unit!;
}

const hasSickness = (u: Unit) => u.hasBuff(SUMMONING_SICKNESS_BUFF_TYPE);

describe('summoning sickness', () => {
    it.each(['darknessSpawn', 'abilitySpawn', 'nestSpawn'] as const)('%s enemies get the buff', (source) => {
        const engine = setup();
        expect(hasSickness(spawnWolf(engine, source))).toBe(true);
    });

    it('initialGameSpawn enemies and player-team units do not', () => {
        const engine = setup();
        expect(hasSickness(spawnWolf(engine, 'initialGameSpawn'))).toBe(false);
        expect(hasSickness(engine.units.find((u) => u.teamId === 'player')!)).toBe(false);
    });

    it('displacer clones are exempt via the def property', () => {
        expect(isExemptFromSummoningSickness('displacer_clone')).toBe(true);
        expect(isExemptFromSummoningSickness('dark_wolf')).toBe(false);
        const engine = setup();
        expect(hasSickness(spawnWolf(engine, 'abilitySpawn', 'displacer_clone'))).toBe(false);
    });

    it('in range of a target: casts nothing for 1s, then casts (an initial spawn casts at once)', () => {
        const control = setup(240);
        const ready = spawnWolf(control, 'initialGameSpawn');
        step(control, 0.3);
        expect(ready.activeAbilities.length).toBeGreaterThan(0);

        const engine = setup(240);
        const wolf = spawnWolf(engine, 'abilitySpawn');
        let castDuringSickness = false;
        step(engine, SUMMONING_SICKNESS_DURATION - 3 * FIXED_DT, () => {
            if (wolf.activeAbilities.length > 0) castDuringSickness = true;
        });
        expect(hasSickness(wolf)).toBe(true);
        expect(castDuringSickness).toBe(false);

        let castedAfter = false;
        step(engine, 1, () => {
            if (wolf.activeAbilities.length > 0) castedAfter = true;
        });
        expect(hasSickness(wolf)).toBe(false);
        expect(castedAfter).toBe(true);
    });

    it('still moves toward a distant target while sick', () => {
        const engine = setup(600);
        const wolf = spawnWolf(engine, 'abilitySpawn');
        const startX = wolf.x;
        step(engine, SUMMONING_SICKNESS_DURATION - 3 * FIXED_DT);
        expect(hasSickness(wolf)).toBe(true);
        expect(wolf.activeAbilities).toHaveLength(0);
        expect(wolf.x).toBeGreaterThan(startX + 50);
    });

    it('an ability order is dropped while sick but its walk still applies', () => {
        const engine = setup(240);
        const wolf = spawnWolf(engine, 'abilitySpawn');
        wolf.aiSettings = null;
        const player = engine.units.find((u) => u.teamId === 'player')!;
        engine.state.orderMgr.applyOrderLogic({
            unitId: wolf.id,
            abilityId: '0003',
            targets: [{ type: 'unit', unitId: player.id }],
            movePath: [{ col: 8, row: 5 }],
        });
        expect(wolf.activeAbilities).toHaveLength(0);
        expect(wolf.movement?.path.length).toBe(1);
    });

    it('a darkness spawn counts the second from the end of its rise', () => {
        const engine = setup();
        const wolf = spawnWolf(engine, 'darknessSpawn');
        expect(wolf.spawnTimer).toBeGreaterThan(0);
        const riseEnd = engine.gameTime + wolf.spawnTimer;
        step(engine, wolf.spawnTimer + SUMMONING_SICKNESS_DURATION - 3 * FIXED_DT);
        expect(hasSickness(wolf)).toBe(true);
        step(engine, 6 * FIXED_DT);
        expect(hasSickness(wolf)).toBe(false);
        expect(engine.gameTime).toBeGreaterThan(riseEnd + SUMMONING_SICKNESS_DURATION);
    });

    it('round-trips through serialization without being re-applied', () => {
        const engine = setup();
        const wolf = spawnWolf(engine, 'abilitySpawn');
        step(engine, 0.3);
        const json = wolf.toJSON(engine.gameTick);
        const restored = Unit.fromJSON(json, engine.eventBus, engine.gameTick);
        const buffs = restored.buffs.filter((b) => b._type === SUMMONING_SICKNESS_BUFF_TYPE);
        expect(buffs).toHaveLength(1);
        expect(buffs[0]!.appliedAtTime).toBe(wolf.buffs.find(hasSicknessBuff)!.appliedAtTime);
        expect(buffs[0]!.blocksAbilities).toBe(true);
        expect(restored.canStartAbilities()).toBe(false);

        const direct = buffFromJSON(new SummoningSicknessBuff(1).toJSON());
        expect(direct).toBeInstanceOf(SummoningSicknessBuff);
        expect(direct.blocksActing).toBe(false);
    });
});

function hasSicknessBuff(b: { _type: string }): boolean {
    return b._type === SUMMONING_SICKNESS_BUFF_TYPE;
}
