/**
 * Two casts running at once on one unit, whose windows share an id: each keeps its own behaviour record, so neither
 * loses its strike when the other one starts or ends.
 */
import { afterEach, describe, expect, it } from 'vitest';
import { registerAbilityForTest } from '../../abilities/AbilityRegistry';
import { AbilityPhase } from '../../abilities/abilityTimings';
import { initializeAbilityRuntimeForUnit } from '../../abilities/abilityUses';
import { CastBehaviours } from '../../abilities/CastBehaviours';
import { defineAbility } from '../../abilities/defineAbility';
import { createTargetDummyAtWorld } from '../../testing/fixtures/targetDummies';
import { buildTinyBattleEngine, spawnTinyPlayerUnit, TINY_BATTLE_PLAYER_ID } from '../../testing/harness/buildTinyBattleEngine';
import { resolveParallelOrderPause } from '../../testing/runner/SimulationRunner';
import type { GameEngine } from '../GameEngine';
import { executeUnitAbility } from './unitAbilityLifecycle';

let engine: GameEngine | null = null;

afterEach(() => {
    engine?.destroy();
    engine = null;
});

function strike(id: string, windowSec: number, landed: string[]) {
    const ability = defineAbility({
        id,
        name: id,
        image: '',
        resourceCost: null,
        rechargeTurns: 0,
        prefireTime: windowSec,
        targets: [],
        abilityTimings: [
            {
                id: 'windup',
                start: 0,
                end: windowSec,
                abilityPhase: AbilityPhase.Windup,
                behaviour: CastBehaviours.ShapeStrike({ damage: 1, shapes: () => [{ kind: 'circle', x: 300, y: 240, r: 60 }] })
                    .withOnLand((ctx) => { landed.push(ctx.abilityId); }),
            },
            { id: 'cooldown', start: windowSec, end: windowSec + 0.3, abilityPhase: AbilityPhase.Cooldown },
        ],
        getTooltipText: () => [id],
        getRange: () => ({ minRange: 0, maxRange: 1000 }),
    });
    registerAbilityForTest(ability);
    return ability;
}

function seconds(eng: GameEngine, sec: number): void {
    for (let i = 0; i < Math.round(sec * 60); i++) {
        resolveParallelOrderPause(eng);
        eng.stepSimulationFixedTicks(1);
    }
}

describe('overlapping casts', () => {
    it('both land, the short one started in the middle of the long one', () => {
        const eng = buildTinyBattleEngine({ gridW: 20, gridH: 12, localPlayerId: TINY_BATTLE_PLAYER_ID });
        engine = eng;
        const landed: string[] = [];
        const long = strike('test_overlap_long', 1, landed);
        const short = strike('test_overlap_short', 0.3, landed);
        const caster = createTargetDummyAtWorld(eng, 200, 240, { id: 'caster' });
        initializeAbilityRuntimeForUnit(caster);
        eng.addUnit(caster, 'initialGameSpawn');
        spawnTinyPlayerUnit(eng, { playerId: TINY_BATTLE_PLAYER_ID, x: 300, y: 240, abilities: [] });

        executeUnitAbility(caster, long, [], eng);
        seconds(eng, 0.4);
        executeUnitAbility(caster, short, [], eng);
        seconds(eng, 1.2);

        expect(landed).toEqual(['test_overlap_short', 'test_overlap_long']);
        expect(caster.activeCastBehaviours.size).toBe(0);
    });
});
