/**
 * Winddancer combo chains: combo classes (Combo A / Combos into B or C), per-ability Combo limits within a
 * chain, Momentum gain from chain depth, and Gale Spin as a Momentum-costing finisher.
 */
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { registerAbilityForTest } from '../../abilities/AbilityRegistry';
import { getDerivedAbilityTooltipLines } from '../../abilities/abilityTooltipLines';
import { normalizeAbilityTimingsToIntervals, resolveAbilityTimingEntries } from '../../abilities/abilityTimings';
import type { GameEngine } from '../../game/GameEngine';
import type { EngineContext } from '../../game/EngineContext';
import type { BattleOrder, ResolvedTarget } from '../../game/types';
import type { Unit } from '../../game/units/Unit';
import { executeUnitAbility } from '../../game/units/unitAbilityLifecycle';
import { buildTinyBattleEngine, spawnTinyPlayerUnit, TINY_BATTLE_PLAYER_ID } from '../../testing/harness/buildTinyBattleEngine';
import { momentumGainFor, MOMENTUM_MAX } from '../../resources/Momentum';
import { ResourceId } from '../../resources/resourceIds';
import { WindBladeAbility_1701 } from './1701_WindBlade/1701Ability';
import { WindSlashAbility_1703 } from './1703_WindSlash/1703Ability';
import { GaleSpinAbility_1704 } from './1704_GaleSpin/1704Ability';
import { WhirlingEdgeAbility_1705 } from './1705_WhirlingEdge/1705Ability';
import { GALE_SPIN_MOMENTUM_COST } from './winddancerConstants';
import { giveMomentum } from './winddancerTestHelpers';

const SLASH = WindSlashAbility_1703.id;
const BLADE = WindBladeAbility_1701.id;
const GALE = GaleSpinAbility_1704.id;
const EDGE = WhirlingEdgeAbility_1705.id;
const START = { x: 200, y: 240 };
const MAX_TICKS = 900;

const px = (x: number, y: number): ResolvedTarget => ({ type: 'pixel', position: { x, y } });

/** One order per card, aimed east (slide in place, then cut / throw / loop to the east). */
function orderFor(player: Unit, abilityId: string): BattleOrder {
    const here = px(player.x, player.y);
    const east = px(player.x + 120, player.y);
    const targets = abilityId === EDGE ? [east] : [here, east];
    return { unitId: player.id, abilityId, targets } as BattleOrder;
}

let engine: GameEngine | null = null;

function build(momentum = 0): { eng: GameEngine; player: Unit } {
    engine = buildTinyBattleEngine({ gridW: 16, gridH: 12, localPlayerId: TINY_BATTLE_PLAYER_ID, grass: true });
    const player = spawnTinyPlayerUnit(engine, {
        playerId: TINY_BATTLE_PLAYER_ID,
        x: START.x,
        y: START.y,
        abilities: [SLASH, BLADE, GALE, EDGE],
    });
    giveMomentum(engine, player, momentum);
    return { eng: engine, player };
}

/**
 * Casts `chain[0]`, then at each combo window follows up with the next card (or Waits when the chain is
 * done). Returns the ability ids whose casts paused at a combo window, in order.
 */
function runChain(eng: GameEngine, player: Unit, chain: readonly string[]): string[] {
    const pausedAfter: string[] = [];
    let next = 1;
    eng.state.orderMgr.applyOrder(orderFor(player, chain[0]!));
    for (let i = 0; i < MAX_TICKS; i++) {
        const paused = player.activeAbilities.find((a) => a.conditionalCancelPaused);
        if (paused) {
            pausedAfter.push(paused.abilityId);
            const follow = chain[next++];
            eng.state.orderMgr.applyOrder(
                follow
                    ? { ...orderFor(player, follow), endTurn: true }
                    : { unitId: player.id, abilityId: 'wait', targets: [], endTurn: true },
            );
        } else if (eng.waitingForOrders) {
            for (const w of eng.waitingForOrders.waiters) {
                eng.state.orderMgr.applyOrder({ unitId: w.unitId, abilityId: 'wait', targets: [], endTurn: true });
            }
        }
        eng.tryResumeParallel();
        eng.stepSimulationFixedTicks(1);
    }
    return pausedAfter;
}

function momentumOf(player: Unit): number {
    return player.getResource(ResourceId.Momentum)!.current;
}

describe('Winddancer combo chains', () => {
    beforeEach(() => {
        for (const ability of [WindSlashAbility_1703, WindBladeAbility_1701, GaleSpinAbility_1704, WhirlingEdgeAbility_1705]) {
            registerAbilityForTest(ability);
        }
    });

    afterEach(() => {
        engine?.destroy();
        engine = null;
    });

    it('declares the combo classes: Slash A -> B/C, Blade B -> A/C, Edge C -> A, Gale Spin C -> nothing', () => {
        expect([WindSlashAbility_1703.comboClass, WindSlashAbility_1703.combosInto]).toEqual(['A', ['B', 'C']]);
        expect([WindBladeAbility_1701.comboClass, WindBladeAbility_1701.combosInto]).toEqual(['B', ['A', 'C']]);
        expect([WhirlingEdgeAbility_1705.comboClass, WhirlingEdgeAbility_1705.combosInto]).toEqual(['C', ['A']]);
        expect([GaleSpinAbility_1704.comboClass, GaleSpinAbility_1704.combosInto]).toEqual(['C', []]);
        for (const ability of [WindSlashAbility_1703, WindBladeAbility_1701, WhirlingEdgeAbility_1705]) {
            expect(ability.innateCombo).toBe(1);
        }
    });

    it('shows one combo line per card: class, follow-up classes and limit', () => {
        const comboLines = (ability: Parameters<typeof getDerivedAbilityTooltipLines>[0]) =>
            getDerivedAbilityTooltipLines(ability)
                .filter((l) => l.startsWith('{Combo:'))
                .map((l) => l.replace(/:#[0-9a-fA-F]+\}/g, '}').replace(/[{}]/g, ''));
        expect(comboLines(WindSlashAbility_1703)).toEqual(['Combo A into B or C. Limit 1']);
        expect(comboLines(WindBladeAbility_1701)).toEqual(['Combo B into A or C. Limit 1']);
        expect(comboLines(WhirlingEdgeAbility_1705)).toEqual(['Combo C into A. Limit 1']);
        expect(comboLines(GaleSpinAbility_1704)).toEqual(['Combo C']);
    });

    it('rejects a follow-up outside the combos-into classes and accepts one inside them', () => {
        const { eng, player } = build();
        eng.state.orderMgr.applyOrder(orderFor(player, SLASH));
        let paused = undefined as Unit['activeAbilities'][number] | undefined;
        for (let i = 0; i < MAX_TICKS && !paused; i++) {
            eng.stepSimulationFixedTicks(1);
            paused = player.activeAbilities.find((a) => a.conditionalCancelPaused);
        }
        expect(paused?.abilityId).toBe(SLASH);

        // Slash is class A and Slash combos into B or C: a second Slash is turned away.
        eng.state.orderMgr.applyOrder({ ...orderFor(player, SLASH), endTurn: true });
        expect(paused!.conditionalCancelPaused).toBe(true);

        // Wind Blade is class B: accepted, and it starts as the chain's second cast.
        eng.state.orderMgr.applyOrder({ ...orderFor(player, BLADE), endTurn: true });
        eng.tryResumeParallel();
        eng.stepSimulationFixedTicks(1);
        const blade = player.activeAbilities.find((a) => a.abilityId === BLADE);
        expect(blade?.comboCount).toBe(2);
        expect(blade?.comboChainIds).toEqual([SLASH]);
    });

    it('lets each Combo 1 card appear once: Blade -> Slash -> Blade ends on the second Blade', () => {
        const { eng, player } = build();
        expect(runChain(eng, player, [BLADE, SLASH, BLADE])).toEqual([BLADE, SLASH]);
    });

    it('weaving cards keeps a chain going until a card repeats: Slash -> Edge -> Slash', () => {
        const { eng, player } = build(MOMENTUM_MAX);
        expect(runChain(eng, player, [SLASH, EDGE, SLASH])).toEqual([SLASH, EDGE]);
    });

    it('builds Momentum from chain depth: a three-cast chain from 0 ends at 3', () => {
        const { eng, player } = build(0);
        runChain(eng, player, [SLASH, BLADE, SLASH]);
        expect(momentumOf(player)).toBe(3);
    });

    it('gains Momentum only when the combo count is above it', () => {
        expect(momentumGainFor(0, 1)).toBe(1);
        expect(momentumGainFor(1, 1)).toBe(0);
        expect(momentumGainFor(2, 3)).toBe(1);
        expect(momentumGainFor(3, 3)).toBe(0);
    });

    it('Gale Spin costs 3 Momentum and opens no combo window', () => {
        const { eng, player } = build(GALE_SPIN_MOMENTUM_COST - 1);
        executeUnitAbility(player, GaleSpinAbility_1704, [], eng as unknown as EngineContext);
        expect(player.activeAbilities.some((a) => a.abilityId === GALE)).toBe(false);

        giveMomentum(eng, player, GALE_SPIN_MOMENTUM_COST);
        executeUnitAbility(player, GaleSpinAbility_1704, [], eng as unknown as EngineContext);
        expect(player.activeAbilities.some((a) => a.abilityId === GALE)).toBe(true);
        // Paid 3 (down to 0), then the cast's combo count 1 is above 0: +1.
        expect(momentumOf(player)).toBe(1);

        const intervals = normalizeAbilityTimingsToIntervals(resolveAbilityTimingEntries(GaleSpinAbility_1704, player, eng));
        expect(intervals.some((t) => t.conditionalCancel)).toBe(false);
    });
});
