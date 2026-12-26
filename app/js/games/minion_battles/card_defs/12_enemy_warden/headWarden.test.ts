/**
 * The Head Warden on a real engine: his chain, what he does in which order, that he comes by himself, and that no
 * Warden throws a chain while the mission forbids it. Last, the Jailor on his round, whom nothing reaches.
 */
import { afterEach, describe, expect, it } from 'vitest';
// AbilityRegistry first (avoids the CastBehaviours import cycle).
import { getAbility } from '../../abilities/AbilityRegistry';
import type { Point } from '../../abilities/strikeShapes';
import { ENEMY_HEAD_WARDEN, ENEMY_IRON_WARDEN, ENEMY_JAILOR_ON_ROUNDS } from '../../constants/enemyConstants';
import { getBattleVariable, setBattleVariable } from '../../game/battleVariables';
import type { GameEngine } from '../../game/GameEngine';
import { chainOn } from '../../game/units/components/chainBind';
import type { Unit } from '../../game/units/Unit';
import { attackScriptAbilityIds } from '../../game/units/unitAI/scriptedBoss/attackScript';
import { findEnemies } from '../../game/units/unitAI/utils';
import { getBestiaryUnitIds, getUnitDefEntry } from '../../game/units/unit_defs/unitDef';
import { isAlwaysPerceived } from '../../game/visibility/teamPerception';
import { placeTargetDummy } from '../../testing/harness/buildTinyBattleEngine';
import { JAILOR_BIG_ATTACK_IDS, JAILOR_ON_ROUNDS_CHARACTER_ID } from '../19_enemy_jailor/jailorConstants';
import {
    HEAD_WARDEN_BIG_DAMAGE,
    HEAD_WARDEN_CHARACTER_ID,
    HEAD_WARDEN_PACE,
    HEAD_WARDEN_SHACKLE,
    HEAD_WARDEN_SHACKLE_ID,
    HEAD_WARDEN_SLAM,
    HEAD_WARDEN_SLAM_ID,
    HEAD_WARDEN_STRIP,
    HEAD_WARDEN_STRIP_ID,
    WARDEN_CALL,
    WARDEN_CALL_AT,
    WARDEN_CALL_VARIABLE,
    WARDEN_FLICK,
    WARDEN_FLICK_ID,
    WARDEN_NO_CHAINS_VARIABLE,
    WARDEN_SHACKLE_ID,
    WARDEN_STAKE_HITS,
} from './wardenConstants';
import { A_MOMENT, addEnemy, addHero, cast, chained, clearFields, field, recordCasts, ROW_Y, stakes, step, type Cast } from './wardenTestField';

afterEach(clearFields);

const WARDEN_AT = { x: 200, y: ROW_Y };
const IN_SIGHT = { x: 450, y: ROW_Y };

const addHeadWarden = (engine: GameEngine, at: Point = WARDEN_AT): Unit => addEnemy(engine, ENEMY_HEAD_WARDEN, at);
const idsOf = (casts: readonly Cast[]): string[] => casts.map((c) => c.abilityId);

describe('his attacks', () => {
    it('the shackle holds one hero for its whole time, on his own chain and a Warden’s stake', () => {
        const engine = field();
        const caster = placeTargetDummy(engine, WARDEN_AT, 'warden');
        const heroes = [addHero(engine, { x: 380, y: ROW_Y - 60 }, 'tiny_p1'), addHero(engine, { x: 420, y: ROW_Y + 60 }, 'tiny_p2')];
        cast(engine, caster, HEAD_WARDEN_SHACKLE_ID, heroes[0]!);
        step(engine, HEAD_WARDEN_SHACKLE.windupSec + A_MOMENT);

        expect(chained(heroes)).toEqual([heroes[0]]);
        expect(stakes(engine).map((stake) => stake.hp)).toEqual([WARDEN_STAKE_HITS]);
        expect(chainOn(heroes[0]!)!.lengthPx).toBe(HEAD_WARDEN_SHACKLE.lengthPx);

        step(engine, HEAD_WARDEN_SHACKLE.holdSec - 2 * A_MOMENT);
        expect(chained(heroes)).toEqual([heroes[0]]);
        step(engine, 2 * A_MOMENT);
        expect(chained(heroes)).toEqual([]);
        expect(stakes(engine)).toEqual([]);
    });

    it.each([
        ['slam', HEAD_WARDEN_SLAM_ID, HEAD_WARDEN_SLAM.windupSec],
        ['strip', HEAD_WARDEN_STRIP_ID, HEAD_WARDEN_STRIP.windupSec],
    ])('the %s does his own damage', (_name, abilityId, windupSec) => {
        const engine = field();
        const caster = placeTargetDummy(engine, WARDEN_AT, 'warden');
        const hero = addHero(engine, IN_SIGHT);
        cast(engine, caster, abilityId, hero);
        step(engine, windupSec + A_MOMENT);
        expect(hero.maxHp - hero.hp).toBe(HEAD_WARDEN_BIG_DAMAGE);
    });

    it('are the ones he is given, all of them registered, and none of the Jailor’s', () => {
        const scripted = attackScriptAbilityIds(getUnitDefEntry(HEAD_WARDEN_CHARACTER_ID)!.attackScript!);
        for (const id of scripted) expect(ENEMY_HEAD_WARDEN.abilities).toContain(id);
        for (const id of ENEMY_HEAD_WARDEN.abilities) {
            expect(getAbility(id), id).toBeDefined();
            expect(JAILOR_BIG_ATTACK_IDS).not.toContain(id);
        }
    });
});

describe('the order of his attacks', () => {
    const ROUND = [
        HEAD_WARDEN_SHACKLE_ID,
        HEAD_WARDEN_STRIP_ID,
        HEAD_WARDEN_SLAM_ID,
        HEAD_WARDEN_STRIP_ID,
        HEAD_WARDEN_SLAM_ID,
    ];
    const TWO_ROUNDS_SEC = 30;

    /** Two rounds with nobody moving, and the most heroes on chains at any moment. */
    function watch(spots: readonly Point[]): { rounds: Cast[][]; heroes: Unit[]; mostChained: number } {
        const engine = field();
        const heroes = spots.map((at, i) => addHero(engine, at, `tiny_p${i + 1}`));
        const casts = recordCasts(engine, addHeadWarden(engine).id);
        let mostChained = 0;
        step(engine, TWO_ROUNDS_SEC, () => {
            mostChained = Math.max(mostChained, chained(heroes).length);
        });
        const scripted = casts.filter((c) => c.abilityId !== WARDEN_FLICK_ID);
        return { rounds: [scripted.slice(0, ROUND.length), scripted.slice(ROUND.length, 2 * ROUND.length)], heroes, mostChained };
    }

    function expectBothStripsLandOnTheChain([shackle, first, , second]: readonly Cast[]): void {
        const chainEnds = shackle!.time + HEAD_WARDEN_SHACKLE.windupSec + HEAD_WARDEN_SHACKLE.holdSec;
        for (const strip of [first!, second!]) {
            expect(strip.targetId).toBe(shackle!.targetId);
            expect(strip.time + HEAD_WARDEN_STRIP.windupSec).toBeLessThan(chainEnds);
        }
    }

    it('alone with one hero: shackle, strip, slam, strip, slam, and again', () => {
        const { rounds, mostChained } = watch([IN_SIGHT]);
        for (const round of rounds) {
            expect(idsOf(round)).toEqual(ROUND);
            expectBothStripsLandOnTheChain(round);
        }
        expect(mostChained).toBe(1);
    });

    it('with two heroes: chains the farther one, strips that one twice, and slams them in turn', () => {
        const { rounds, heroes, mostChained } = watch([{ x: 460, y: ROW_Y }, { x: 200, y: ROW_Y + 170 }]);
        for (const round of rounds) {
            expect(idsOf(round)).toEqual(ROUND);
            expectBothStripsLandOnTheChain(round);
            expect(new Set([round[2]!.targetId, round[4]!.targetId])).toEqual(new Set(heroes.map((h) => h.id)));
        }
        expect(rounds[0]![0]!.targetId).toBe(heroes[0]!.id);
        expect(mostChained).toBe(1);
    });

    it('beside it he flicks his chain like any Warden, and calls once at half health', () => {
        const engine = field();
        const hero = addHero(engine, { x: WARDEN_AT.x + 60, y: ROW_Y });
        const warden = addHeadWarden(engine);
        const casts = recordCasts(engine, warden.id);
        step(engine, WARDEN_FLICK.lingerSec + WARDEN_FLICK.windupSec + A_MOMENT);
        expect(idsOf(casts)).toContain(WARDEN_FLICK_ID);
        expect(hero.maxHp - hero.hp).toBe(WARDEN_FLICK.damage);

        expect(getBattleVariable(engine, WARDEN_CALL_VARIABLE)).toBe(0);
        for (const share of [WARDEN_CALL_AT, WARDEN_CALL_AT / 2]) {
            warden.hp = warden.maxHp * share;
            step(engine, WARDEN_CALL.windupSec + A_MOMENT);
            expect(getBattleVariable(engine, WARDEN_CALL_VARIABLE)).toBe(1);
        }
    });
});

it('comes for a hero far away at once, and only strikes when he has them in sight', () => {
    const engine = field();
    const hero = addHero(engine, { x: 1000, y: ROW_Y });
    const warden = addHeadWarden(engine);
    const casts = recordCasts(engine, warden.id);
    step(engine, 1);
    expect(warden.x).toBeGreaterThan(WARDEN_AT.x);

    let gapAtFirstCast: number | undefined;
    step(engine, HEAD_WARDEN_PACE.comeSec / 2, () => {
        if (casts.length > 0) gapAtFirstCast ??= hero.x - warden.x;
    });
    expect(idsOf(casts)[0]).toBe(HEAD_WARDEN_SHACKLE_ID);
    expect(gapAtFirstCast).toBeLessThanOrEqual(HEAD_WARDEN_PACE.seenPx + 1);
    expect(gapAtFirstCast).toBeGreaterThan(HEAD_WARDEN_PACE.seenPx - 20);
});

describe.each([
    ['the Iron Warden', ENEMY_IRON_WARDEN, WARDEN_SHACKLE_ID],
    ['the Head Warden', ENEMY_HEAD_WARDEN, HEAD_WARDEN_SHACKLE_ID],
])('while no Warden may throw a chain, %s', (_name, def, shackleId) => {
    it('goes on with everything else, and throws one again afterwards', () => {
        const engine = field();
        const hero = addHero(engine, IN_SIGHT);
        const casts = recordCasts(engine, addEnemy(engine, def, WARDEN_AT).id);
        setBattleVariable(engine, WARDEN_NO_CHAINS_VARIABLE, 1);
        step(engine, 15, () => expect(chainOn(hero)).toBeNull());
        expect(casts.length).toBeGreaterThan(3);
        expect(idsOf(casts)).not.toContain(shackleId);

        setBattleVariable(engine, WARDEN_NO_CHAINS_VARIABLE, 0);
        step(engine, 15);
        expect(idsOf(casts)).toContain(shackleId);
    });
});

describe('the Jailor on his round', () => {
    function meet() {
        const engine = field();
        const jailor = addEnemy(engine, ENEMY_JAILOR_ON_ROUNDS, WARDEN_AT);
        return { engine, jailor, hero: addHero(engine, WARDEN_AT) };
    }

    it('is never aimed at, and nothing hurts him', () => {
        const { engine, jailor, hero } = meet();
        const warden = addHeadWarden(engine, IN_SIGHT);
        expect(jailor.isUntargetable()).toBe(true);
        expect(findEnemies(hero, engine.units)).toEqual([warden]);
        jailor.takeDamage(50, hero.id, engine.eventBus);
        expect(jailor.hp).toBe(jailor.maxHp);
    });

    it('bumps nobody and does nothing by himself, and no turn waits for him', () => {
        const { engine, jailor, hero } = meet();
        const casts = recordCasts(engine, jailor.id);
        const from = engine.gameTime;
        for (let i = 0; i < 120; i++) {
            expect(engine.waitingForOrders?.waiters.map((w) => w.unitId) ?? []).not.toContain(jailor.id);
            step(engine, 1 / 60);
        }
        expect(engine.gameTime).toBeGreaterThan(from + 1);
        for (const unit of [jailor, hero]) expect({ x: unit.x, y: unit.y }).toEqual(WARDEN_AT);
        expect(casts).toEqual([]);
        expect(hero.hp).toBe(hero.maxHp);
    });

    it('is seen from wherever they are, so that they know when he goes to his bell', () => {
        const { jailor } = meet();
        expect(isAlwaysPerceived(jailor)).toBe(true);
    });

    it('is not listed as another enemy', () => {
        expect(getBestiaryUnitIds()).not.toContain(JAILOR_ON_ROUNDS_CHARACTER_ID);
        expect(getBestiaryUnitIds()).toContain(HEAD_WARDEN_CHARACTER_ID);
    });
});
