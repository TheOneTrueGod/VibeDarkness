/** Homing icons: a dying boar sends food to the nearest player, with no pause and on through a pause plane. */
import { describe, expect, it } from 'vitest';
import '../../abilities/AbilityRegistry';
import { buildTinyBattleEngine, spawnTinyPlayerUnit } from '../../testing/harness/buildTinyBattleEngine';
import { createUnitFromSpawnConfig } from '../units/index';
import { createHomingIcons, HOMING_ICON_EFFECT_TYPE, HOMING_ICON_PRESETS, homingIconPose, type HomingIconData } from './homingIcons';

function boarFight() {
    const engine = buildTinyBattleEngine({ gridW: 20, gridH: 20, localPlayerId: 'p1' });
    const far = spawnTinyPlayerUnit(engine, { playerId: 'p1', x: 700, y: 200, abilities: [] });
    const near = spawnTinyPlayerUnit(engine, { playerId: 'p2', x: 300, y: 200, abilities: [] });
    const boar = createUnitFromSpawnConfig(
        { id: 'boar', characterId: 'boar', name: 'Boar', x: 200, y: 200, teamId: 'enemy', ownerId: 'ai', abilities: [] },
        engine.eventBus,
        engine,
    );
    engine.addUnit(boar, 'initialGameSpawn');
    const icons = () => engine.effects.filter((e) => e.effectType === HOMING_ICON_EFFECT_TYPE);
    return { engine, far, near, boar, icons };
}

describe('homing icons', () => {
    it('a dying boar sends them one after another to the nearest player, without pausing the game', () => {
        const { engine, near, boar, icons } = boarFight();
        engine.waitingForOrders = null;
        engine.isPaused = false;
        boar.takeDamage(100000, null, engine.eventBus);
        const style = HOMING_ICON_PRESETS.food();
        expect(icons()).toHaveLength(style.count);
        expect(icons().map((e) => e.delay)).toEqual([0, 1, 2, 3].map((i) => i * style.intervalSeconds));
        for (const icon of icons()) expect(icon.effectData).toMatchObject({ targetUnitId: near.id, imageKey: 'food' });
        expect(engine.isPaused).toBe(false);
    });

    it('play out while the simulation is halted', () => {
        const { engine, boar, icons } = boarFight();
        boar.takeDamage(100000, null, engine.eventBus);
        const style = HOMING_ICON_PRESETS.food();
        const seconds = (style.count - 1) * style.intervalSeconds + style.flightSeconds + style.arriveSeconds;
        for (let t = 0; t < seconds - 0.1; t += 0.05) engine.state.effectManager.renderUpdate(0.05, true);
        expect(icons().length).toBeGreaterThan(0);
        for (let t = 0; t < 0.3; t += 0.05) engine.state.effectManager.renderUpdate(0.05, true);
        expect(icons()).toHaveLength(0);
    });

    it('nobody alive to fly to: nothing', () => {
        const { engine, near, far, boar, icons } = boarFight();
        for (const u of [near, far, boar]) u.takeDamage(100000, null, engine.eventBus);
        expect(icons()).toHaveLength(0);
    });

    it('an icon bows above the straight line, lands on its target, then grows and fades out', () => {
        const style = HOMING_ICON_PRESETS.food();
        const target = { id: 't', x: 200, y: 0 };
        const data = createHomingIcons({ x: 0, y: 0, target, style, seed: 7 })[0]!.effectData as unknown as HomingIconData;
        expect(homingIconPose(data, style.flightSeconds / 2, target).y).toBeLessThan(-style.arcPx[0] / 4);
        expect(homingIconPose(data, style.flightSeconds, target)).toMatchObject({ x: 200, y: 0, scale: 1 });
        const half = homingIconPose(data, style.flightSeconds + style.arriveSeconds / 2, target);
        expect(half.scale).toBeCloseTo((1 + style.arriveScale) / 2);
        expect(half.alpha).toBeCloseTo(style.alpha / 2);
        expect(homingIconPose(data, style.flightSeconds + style.arriveSeconds, target)).toMatchObject({ alpha: 0, scale: style.arriveScale });
    });
});
