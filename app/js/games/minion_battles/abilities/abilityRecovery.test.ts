import { describe, expect, it } from 'vitest';
import { getAbility } from './AbilityRegistry';
import {
    consumeAbilityUse,
    getRecoveryProgress,
    getUnitRecoverySeconds,
    initializeAbilityRuntimeForUnit,
    resolveRecoverySeconds,
    tickAbilityRecovery,
} from './abilityUses';
import { Buff } from '../buffs/Buff';
import type { TimeModifier } from '../game/time/TimeModifier';
import { FIXED_DT, ROUND_DURATION } from '../game/gameConstants';
import type { GameEngine } from '../game/GameEngine';
import { Unit } from '../game/units/Unit';
import { EventBus } from '../game/EventBus';
import { buildTinyBattleEngine, spawnTinyPlayerUnit, TINY_BATTLE_PLAYER_ID } from '../testing/harness/buildTinyBattleEngine';

/** Dodge: default recovery. */
const TIMED_ID = '0101';
/** Energy Blast: recovers from Energy charges only. */
const CHARGE_ID = '0114';
const MAX_USES = 4;
const STEP = ROUND_DURATION / MAX_USES;

class TempoBuff extends Buff {
    readonly _type = 'test_tempo';
    override readonly timeModifier: TimeModifier;
    constructor(tempo: number, freeze = false) {
        super({ value: 100, unit: 'seconds' });
        this.timeModifier = { sourceId: 'test', tempo, ...(freeze ? { freeze } : {}) };
    }
}

function setUses(unit: Unit, id: string, currentUses: number, maxUses = MAX_USES): void {
    initializeAbilityRuntimeForUnit(unit);
    Object.assign(unit.abilityRuntime[id]!, { currentUses, maxUses });
}

function makeUnit(): Unit {
    return new Unit({
        id: 'u', x: 0, y: 0, hp: 50, maxHp: 50, speed: 100, teamId: 'player', ownerId: 'p1',
        characterId: 'player', name: 'U', abilities: [TIMED_ID, CHARGE_ID],
    });
}

describe('resolveRecoverySeconds', () => {
    it('spreads a full set of uses over one round by default', () => {
        expect(resolveRecoverySeconds({}, MAX_USES)).toBe(STEP);
    });

    it('prefers the authored time, and null never recovers', () => {
        expect(resolveRecoverySeconds({ recoverySeconds: 7 }, MAX_USES)).toBe(7);
        expect(resolveRecoverySeconds({ recoverySeconds: null }, MAX_USES)).toBeNull();
    });

    it('leaves charge-based abilities to their charges', () => {
        expect(resolveRecoverySeconds(getAbility(CHARGE_ID), 1)).toBeNull();
    });
});

describe('tickAbilityRecovery', () => {
    it('restores one use per interval and stops at max uses', () => {
        const unit = makeUnit();
        setUses(unit, TIMED_ID, 0);
        const runtime = unit.abilityRuntime[TIMED_ID]!;
        expect(getUnitRecoverySeconds(unit, TIMED_ID)).toBe(STEP);

        tickAbilityRecovery(unit, STEP * 0.5);
        expect(runtime.currentUses).toBe(0);
        expect(getRecoveryProgress(TIMED_ID, runtime)).toEqual({ fraction: 0.5, secondsLeft: STEP * 0.5 });
        tickAbilityRecovery(unit, STEP * 0.5);
        expect(runtime.currentUses).toBe(1);

        tickAbilityRecovery(unit, ROUND_DURATION * 3);
        expect(runtime.currentUses).toBe(MAX_USES);
        expect(getRecoveryProgress(TIMED_ID, runtime)).toBeNull();
    });

    it('keeps the running timer when another use is spent, and starts fresh from full', () => {
        const unit = makeUnit();
        setUses(unit, TIMED_ID, MAX_USES);
        const runtime = unit.abilityRuntime[TIMED_ID]!;
        tickAbilityRecovery(unit, STEP * 0.9);
        consumeAbilityUse(unit, TIMED_ID);
        expect(getRecoveryProgress(TIMED_ID, runtime)?.fraction).toBe(0);
        tickAbilityRecovery(unit, STEP * 0.5);
        consumeAbilityUse(unit, TIMED_ID);
        expect(getRecoveryProgress(TIMED_ID, runtime)?.fraction).toBeCloseTo(0.5);
    });

    it('does not restore charge-based uses', () => {
        const unit = makeUnit();
        setUses(unit, CHARGE_ID, 0, 1);
        tickAbilityRecovery(unit, ROUND_DURATION * 2);
        expect(unit.abilityRuntime[CHARGE_ID]!.currentUses).toBe(0);
    });

    it('survives a save and load mid-recovery', () => {
        const unit = makeUnit();
        setUses(unit, TIMED_ID, 1);
        tickAbilityRecovery(unit, STEP * 0.25);
        const loaded = Unit.fromJSON(JSON.parse(JSON.stringify(unit.toJSON())), new EventBus());
        expect(getRecoveryProgress(TIMED_ID, loaded.abilityRuntime[TIMED_ID]!)?.fraction).toBeCloseTo(0.25);
    });
});

describe('recovery under time dilation', () => {
    /** World seconds until the player's next use comes back, with `buff` on them. */
    function secondsToRecover(buff: TempoBuff | null): number {
        const engine: GameEngine = buildTinyBattleEngine({ gridW: 6, gridH: 6, localPlayerId: TINY_BATTLE_PLAYER_ID });
        const unit = spawnTinyPlayerUnit(engine, { playerId: TINY_BATTLE_PLAYER_ID, x: 100, y: 100, abilities: [TIMED_ID] });
        setUses(unit, TIMED_ID, 0);
        if (buff) unit.addBuff(buff, engine.gameTime, 1);
        const start = engine.gameTime;
        while (unit.abilityRuntime[TIMED_ID]!.currentUses === 0) {
            if (engine.gameTime - start > ROUND_DURATION) throw new Error('no use came back');
            engine.waitingForOrders = null;
            engine.isPaused = false;
            (engine as unknown as { fixedUpdate(dt: number): void }).fixedUpdate(FIXED_DT);
        }
        return engine.gameTime - start;
    }

    it.each([
        ['no buff', (): TempoBuff | null => null],
        ['haste', (): TempoBuff | null => new TempoBuff(2)],
        ['slow', (): TempoBuff | null => new TempoBuff(0.5)],
        ['freeze', (): TempoBuff | null => new TempoBuff(1, true)],
    ] as const)('takes the same world time with %s', (_name, makeBuff) => {
        expect(Math.abs(secondsToRecover(makeBuff()) - STEP)).toBeLessThanOrEqual(FIXED_DT + 1e-6);
    });
});
