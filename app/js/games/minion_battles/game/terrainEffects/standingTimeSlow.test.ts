import { describe, expect, it } from 'vitest';
import { EventBus } from '../EventBus';
import { TerrainLayerManager } from '../TerrainLayerManager';
import { Unit } from '../units/Unit';
import type { TeamId } from '../teams';
import { CELL_SIZE } from '../../terrain/TerrainGrid';
import { applyTimeSlow, TIME_DILATION_BUFF_TYPE, type TimeDilationBuff } from '../../buffs/TimeDilationBuff';
import {
    MIASMA_CLOUD_SLOW_SEC,
    MIASMA_EFFECT_TYPE,
    MIASMA_GRAB_SLOW_SEC,
    MIASMA_SLOW_AURA_COLOR,
    MIASMA_SLOW_SOURCE_ID,
    MIASMA_SLOW_TEMPO,
} from './terrainEffectDefs';
import { tickStandingTerrainDamage } from './standingDamage';
import { tickStandingTimeSlow } from './standingTimeSlow';

function unitAt(id: string, teamId: TeamId): Unit {
    return new Unit({
        id,
        x: CELL_SIZE * 2.5,
        y: CELL_SIZE * 2.5,
        hp: 50,
        maxHp: 50,
        speed: 100,
        teamId,
        ownerId: teamId === 'player' ? 'p1' : 'ai',
        characterId: id,
        name: id,
        radius: 16,
    });
}

function cloud(teamId?: TeamId): TerrainLayerManager {
    const layers = new TerrainLayerManager();
    layers.add({
        id: 'm',
        layer: 'air',
        effectType: MIASMA_EFFECT_TYPE,
        placedAtGameTime: 0,
        expiresAtGameTime: 100,
        ownerUnitId: 'husk1',
        ...(teamId !== undefined ? { teamId } : {}),
        area: { type: 'cell', col: 2, row: 2 },
        params: {},
    });
    return layers;
}

function engine(layers: TerrainLayerManager, gameTime = 1) {
    return { terrainLayers: layers, eventBus: new EventBus(), gameTime, roundNumber: 1 };
}

function slowOf(unit: Unit): TimeDilationBuff | undefined {
    return unit.buffs.find((b) => b._type === TIME_DILATION_BUFF_TYPE) as TimeDilationBuff | undefined;
}

describe('miasma time slow', () => {
    it('slows hostile units by 20% for one world second, and leaves the husk\'s side alone', () => {
        const eng = engine(cloud('enemy'));
        const hero = unitAt('hero', 'player');
        const wolf = unitAt('wolf', 'enemy');
        tickStandingTimeSlow(hero, eng);
        tickStandingTimeSlow(wolf, eng);

        const heroSlow = slowOf(hero);
        expect(heroSlow?.sourceId).toBe(MIASMA_SLOW_SOURCE_ID);
        expect(heroSlow?.timeModifier.tempo).toBe(MIASMA_SLOW_TEMPO);
        expect(heroSlow?.timeModifier.focal).toBeUndefined();
        expect(heroSlow?.duration).toEqual({ value: MIASMA_CLOUD_SLOW_SEC, unit: 'seconds' });
        expect(heroSlow?.clock).toBe('world');
        expect(heroSlow?.appliedAtTime).toBe(eng.gameTime);
        expect(heroSlow?.isExpired(eng.gameTime + MIASMA_CLOUD_SLOW_SEC, eng.roundNumber)).toBe(true);
        expect(slowOf(wolf)).toBeUndefined();
    });

    it('slows nobody without a team on the cloud, and nobody standing outside it', () => {
        const hero = unitAt('hero', 'player');
        tickStandingTimeSlow(hero, engine(cloud()));
        expect(slowOf(hero)).toBeUndefined();
        hero.x += CELL_SIZE;
        tickStandingTimeSlow(hero, engine(cloud('enemy')));
        expect(slowOf(hero)).toBeUndefined();
    });

    it('does not deal damage', () => {
        const eng = engine(cloud('enemy'));
        const hero = unitAt('hero', 'player');
        tickStandingTerrainDamage(hero, 0.05, eng);
        expect(hero.hp).toBe(hero.maxHp);
    });

    it('keeps one debuff, and a longer duration wins over a shorter one', () => {
        const hero = unitAt('hero', 'player');
        const spec = {
            sourceId: MIASMA_SLOW_SOURCE_ID,
            tempo: MIASMA_SLOW_TEMPO,
            auraColor: MIASMA_SLOW_AURA_COLOR,
        };
        applyTimeSlow(hero, { ...spec, durationSec: MIASMA_CLOUD_SLOW_SEC }, 2, 1);
        applyTimeSlow(hero, { ...spec, durationSec: MIASMA_CLOUD_SLOW_SEC }, 2.2, 1);
        expect(slowOf(hero)?.duration.value).toBe(MIASMA_CLOUD_SLOW_SEC);
        expect(slowOf(hero)?.appliedAtTime).toBe(2.2);

        applyTimeSlow(hero, { ...spec, durationSec: MIASMA_GRAB_SLOW_SEC }, 2.4, 1);
        expect(hero.buffs.filter((b) => b._type === TIME_DILATION_BUFF_TYPE)).toHaveLength(1);
        expect(slowOf(hero)?.duration.value).toBe(MIASMA_GRAB_SLOW_SEC);
        expect(slowOf(hero)?.appliedAtTime).toBe(2.4);

        applyTimeSlow(hero, { ...spec, durationSec: MIASMA_CLOUD_SLOW_SEC }, 3, 1);
        expect(hero.buffs.filter((b) => b._type === TIME_DILATION_BUFF_TYPE)).toHaveLength(1);
        expect(slowOf(hero)?.duration.value).toBe(MIASMA_GRAB_SLOW_SEC);
        expect(slowOf(hero)?.appliedAtTime).toBe(2.4);
    });
});
