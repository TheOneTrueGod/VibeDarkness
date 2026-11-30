/**
 * Wind Slash (1703): the slide, the picked-direction arc, the nudge, the built-in Combo and the use count.
 */
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { registerAbilityForTest } from '../../../abilities/AbilityRegistry';
import { getDerivedAbilityTooltipLines } from '../../../abilities/abilityTooltipLines';
import { getSelectTargetDefsFromTimings } from '../../../abilities/targeting';
import type { GameEngine } from '../../../game/GameEngine';
import type { Unit } from '../../../game/units/Unit';
import type { ResolvedTarget } from '../../../game/types';
import {
    buildTinyBattleEngine,
    placePlayerAndDummy,
    placeTargetDummy,
    TINY_BATTLE_PLAYER_ID,
} from '../../../testing/harness/buildTinyBattleEngine';
import { WIND_SLASH_MAX_TARGETS, WIND_SLASH_MAX_USES, WIND_SLASH_REACH_PX, WIND_SLIDE_BODY_LENGTHS } from '../winddancerConstants';
import { windSlidePx } from '../windSlide';
import { WIND_SLASH_SLASH_LABEL, WIND_SLASH_SLIDE_LABEL, WindSlashAbility_1703 } from './1703Ability';

const ID = WindSlashAbility_1703.id;
const START = { x: 120, y: 200 };
const MAX_TICKS = 600;

const px = (x: number, y: number): ResolvedTarget => ({ type: 'pixel', position: { x, y } });

let engine: GameEngine | null = null;

function setup(): { engine: GameEngine; player: Unit; front: Unit; behind: Unit } {
    engine = buildTinyBattleEngine({ gridW: 16, gridH: 10, localPlayerId: TINY_BATTLE_PLAYER_ID, grass: true });
    const { player, dummy } = placePlayerAndDummy(engine, {
        playerId: TINY_BATTLE_PLAYER_ID,
        playerWorld: START,
        // The slide ends at x = 184 (1.6 body lengths of a 20 px radius body); this one is 66 px ahead of that.
        dummyWorld: { x: 250, y: 200 },
        abilities: [ID],
        dummyId: 'front',
    });
    // Behind the slide end, off the dash line so the slide does not pass through it.
    const behind = placeTargetDummy(engine, { x: 150, y: 225 }, 'behind');
    return { engine, player, front: dummy, behind };
}

function castOrder(player: Unit, slideTo: { x: number; y: number }, slashAt: { x: number; y: number }) {
    return {
        unitId: player.id,
        abilityId: ID,
        targets: [px(slideTo.x, slideTo.y), px(slashAt.x, slashAt.y)],
    };
}

function run(eng: GameEngine, ticks: number): void {
    eng.stepSimulationFixedTicks(ticks);
}

describe('Wind Slash (1703)', () => {
    beforeEach(() => {
        registerAbilityForTest(WindSlashAbility_1703);
    });

    afterEach(() => {
        engine?.destroy();
        engine = null;
    });

    it('asks for two picks in order: where to slide, then which way to slash', () => {
        const labels = getSelectTargetDefsFromTimings(WindSlashAbility_1703).map((d) => d.label);
        expect(labels).toEqual([WIND_SLASH_SLIDE_LABEL, WIND_SLASH_SLASH_LABEL]);
    });

    it('slides its distance, then hits an enemy in the slash direction but not one behind', () => {
        const { engine: eng, player, front, behind } = setup();
        const frontHp = front.hp;
        const behindHp = behind.hp;

        eng.state.orderMgr.applyOrder(castOrder(player, { x: 400, y: 200 }, { x: 500, y: 200 }));
        run(eng, 40);

        const slid = player.x - START.x;
        expect(slid).toBeCloseTo(WIND_SLIDE_BODY_LENGTHS * 2 * player.radius, 0);
        expect(slid).toBeCloseTo(windSlidePx(player), 0);
        expect(front.hp).toBeLessThan(frontHp);
        expect(behind.hp).toBe(behindHp);
    });

    it('strikes at most its target cap when more enemies stand in the arc', () => {
        const { engine: eng, player, front } = setup();
        // Two more enemies inside the arc beside the front one, all within reach of the slide's end.
        const crowd = [front, placeTargetDummy(eng, { x: 225, y: 180 }, 'left'), placeTargetDummy(eng, { x: 225, y: 220 }, 'right')];
        const before = crowd.map((u) => u.hp);

        eng.state.orderMgr.applyOrder(castOrder(player, { x: 400, y: 200 }, { x: 500, y: 200 }));
        run(eng, 40);

        const struck = crowd.filter((u, i) => u.hp < before[i]!).length;
        expect(struck).toBe(WIND_SLASH_MAX_TARGETS);
    });

    it('hits an enemy whose centre is past the arc reach but whose body overlaps it', () => {
        const { engine: eng, player, front } = setup();
        // Slide end x = START.x + slide; the arc reaches WIND_SLASH_CONE's reach from the caster's centre.
        const slideEndX = START.x + windSlidePx(player);
        const reach = player.radius + WIND_SLASH_REACH_PX;
        front.x = slideEndX + reach + front.radius - 4;
        const hp = front.hp;
        eng.state.orderMgr.applyOrder(castOrder(player, { x: 400, y: 200 }, { x: 500, y: 200 }));
        run(eng, 40);
        expect(front.hp).toBeLessThan(hp);
    });

    it('nudges the hit enemy away from the caster', () => {
        const { engine: eng, player, front } = setup();
        const startX = front.x;

        eng.state.orderMgr.applyOrder(castOrder(player, { x: 400, y: 200 }, { x: 500, y: 200 }));
        run(eng, 60);

        expect(front.x).toBeGreaterThan(startX + 3);
    });

    it('chains exactly one follow-up cast with its built-in Combo', () => {
        const { engine: eng, player } = setup();
        const pausedAt: number[] = [];
        const order = castOrder(player, { x: 400, y: 200 }, { x: 500, y: 200 });
        eng.state.orderMgr.applyOrder(order);
        for (let i = 0; i < MAX_TICKS; i++) {
            const paused = player.activeAbilities.find((a) => a.conditionalCancelPaused && a.abilityId === ID);
            if (paused) {
                pausedAt.push(paused.comboCount ?? 1);
                eng.state.orderMgr.applyOrder({ ...castOrder(player, { x: 400, y: 200 }, { x: 500, y: 200 }), endTurn: true });
            }
            eng.stepSimulationFixedTicks(1);
        }
        // The first cast pauses once for the follow-up; the follow-up does not open another window.
        expect(pausedAt).toEqual([1]);
    });

    it('shows {Combo 1} in its tooltip', () => {
        const lines = getDerivedAbilityTooltipLines(WindSlashAbility_1703);
        expect(lines.some((l) => /^\{Combo:[^}]+\} \{1\}$/.test(l))).toBe(true);
    });

    it('starts the round with all 4 uses', () => {
        const { player } = setup();
        expect(WIND_SLASH_MAX_USES).toBe(4);
        expect(player.abilityRuntime[ID]?.currentUses).toBe(4);
        expect(player.abilityRuntime[ID]?.maxUses).toBe(4);
    });
});
