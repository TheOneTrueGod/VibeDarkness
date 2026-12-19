/**
 * Resurrect (0602): the corpse targeting tags end to end. Only a fallen player in reach can be picked, the preview
 * rings the same corpse the click picks, and the cast brings that player back.
 */
import { describe, expect, it } from 'vitest';
import '../../../abilities/AbilityRegistry';
import { getSelectTargetDefsFromTimings, resolveSelectPickForAim } from '../../../abilities/targeting';
import { selectTargetPool } from '../../../abilities/targetPool';
import { FIXED_DT } from '../../../game/gameConstants';
import type { GameEngine } from '../../../game/GameEngine';
import { renderSelectTargetDef } from '../../../game/GameRenderer/renderers/PreviewRenderer';
import { createUnitFromSpawnConfig } from '../../../game/units/index';
import type { Unit } from '../../../game/units/Unit';
import type { IAbilityPreviewGraphics } from '../../../abilities/Ability';
import { buildTinyBattleEngine, spawnTinyPlayerUnit, TINY_BATTLE_PLAYER_ID } from '../../../testing/harness/buildTinyBattleEngine';
import { ResurrectAbility } from './0602Ability';
import { RESURRECT_ABILITY_ID, RESURRECT_HP_FRACTION, RESURRECT_RANGE, RESURRECT_WINDUP } from './0602Constants';

function step(engine: GameEngine, seconds: number): void {
    for (let i = 0; i < Math.ceil(seconds / FIXED_DT); i++) {
        engine.waitingForOrders = null;
        engine.isPaused = false;
        (engine as unknown as { fixedUpdate(dt: number): void }).fixedUpdate(FIXED_DT);
    }
}

function setup() {
    const engine = buildTinyBattleEngine({ gridW: 20, gridH: 20, localPlayerId: TINY_BATTLE_PLAYER_ID });
    const caster = spawnTinyPlayerUnit(engine, { playerId: TINY_BATTLE_PLAYER_ID, x: 200, y: 200, abilities: [RESURRECT_ABILITY_ID] });
    const fallen = spawnTinyPlayerUnit(engine, { playerId: 'p2', x: 280, y: 200, abilities: [] });
    const standing = spawnTinyPlayerUnit(engine, { playerId: 'p3', x: 280, y: 240, abilities: [] });
    const boar = createUnitFromSpawnConfig(
        {
            id: 'boar', characterId: 'boar', name: 'Boar', x: 280, y: 210, teamId: 'player', ownerId: 'ai', abilities: [],
            unitAITreeId: 'static_test_no_ai', aiSettings: { minRange: 0, maxRange: 0 },
        },
        engine.eventBus,
        engine,
    );
    engine.addUnit(boar, 'initialGameSpawn');
    for (const u of [fallen, boar]) u.takeDamage(100000, null, engine.eventBus);
    step(engine, FIXED_DT);
    const def = getSelectTargetDefsFromTimings(ResurrectAbility, caster, engine)[0]!;
    const pickAt = (aim: { x: number; y: number }) =>
        resolveSelectPickForAim(ResurrectAbility, caster, def, aim, aim, {}, engine)?.resolved ?? null;
    return { engine, caster, fallen, standing, boar, def, pickAt };
}

/** Preview graphics that swallow every draw call. */
const NO_GRAPHICS = new Proxy({}, { get: () => () => undefined }) as unknown as IAbilityPreviewGraphics;

describe('Resurrect 0602', () => {
    it('picks a fallen player, never a standing one or another corpse', () => {
        const { fallen, standing, boar, pickAt } = setup();
        expect(pickAt(fallen)).toMatchObject({ type: 'unit', unitId: fallen.id });
        // The standing player and the boar's corpse are nearer these clicks, yet cannot take them.
        expect(pickAt(standing)).toMatchObject({ unitId: fallen.id });
        expect(pickAt(boar)).toMatchObject({ unitId: fallen.id });
        expect(pickAt({ x: 200, y: 400 })).toBeNull();
    });

    it('a corpse out of reach cannot be picked', () => {
        const { caster, fallen, pickAt } = setup();
        caster.x = fallen.x - RESURRECT_RANGE - 5;
        expect(pickAt(fallen)).toBeNull();
    });

    it('the targeting preview rings the corpse the click would pick', () => {
        const { engine, caster, fallen, def } = setup();
        const ringed = renderSelectTargetDef(NO_GRAPHICS, ResurrectAbility, caster, def, fallen, engine);
        expect(ringed.map((u: Unit) => u.id)).toEqual([fallen.id]);
    });

    it('without the corpse tag a select step never sees a corpse; "any" sees both', () => {
        const { engine, caster, fallen, standing, boar } = setup();
        const ids = (rules: Parameters<typeof selectTargetPool>[1]) => selectTargetPool(engine, rules).map((u) => u.id).sort();
        expect(ids({})).toEqual([caster.id, standing.id].sort());
        expect(ids({ targetLife: 'corpse' })).toEqual([fallen.id, boar.id].sort());
        expect(ids({ targetLife: 'any' })).toHaveLength(4);
        expect(ids({ targetLife: 'corpse', targetPlayers: 'nonPlayer' })).toEqual([boar.id]);
        expect(ids({ targetPlayers: 'nonPlayer' })).toEqual([]);
    });

    it('the cast brings the player back where they fell', () => {
        const { engine, caster, fallen, pickAt } = setup();
        const at = { x: fallen.x, y: fallen.y };
        engine.state.orderMgr.applyOrder({ unitId: caster.id, abilityId: RESURRECT_ABILITY_ID, targets: [pickAt(fallen)!] });
        step(engine, RESURRECT_WINDUP / 2);
        expect(engine.getUnit(fallen.id)).toBeUndefined();
        step(engine, RESURRECT_WINDUP);
        expect(engine.getUnit(fallen.id)).toBe(fallen);
        expect(fallen.hp).toBe(Math.round(fallen.getEffectiveMaxHp() * RESURRECT_HP_FRACTION));
        expect(Math.hypot(fallen.x - at.x, fallen.y - at.y)).toBeLessThan(fallen.radius);
        expect(engine.getCorpse(fallen.id)).toBeUndefined();
    });
});
