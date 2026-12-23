/**
 * Word: Command (0807): the cast takes a Lanternite Nest or open ground. At a nest it tops the caster up to three bound
 * Lanternites, on the ground it adds one (pets of def `lanternite`), each in a 20 health Shield of Light, striking once each quarter round.
 */
import { describe, expect, it } from 'vitest';
import '../../../abilities/AbilityRegistry';
import { getAbility } from '../../../abilities/AbilityRegistry';
import { filterSelectTargetCandidates, getInteractiveTargetDefsFromTimings, resolveSelectPickForAim } from '../../../abilities/targeting';
import { isSelectTargetDef, type SelectTargetDef } from '../../../abilities/timingTargetDef';
import type { CastBehaviourTickContext } from '../../../abilities/castBehaviourTypes';
import type { AbilityTimingInterval } from '../../../abilities/abilityTimings';
import { SHIELD_BUFF_TYPE, type ShieldBuff } from '../../../buffs/ShieldBuff';
import { createUnitFromSpawnConfig } from '../../../game/units/index';
import { peekPetState } from '../../../game/units/components/petComponent';
import { isPetRevivable } from '../../../game/units/petHelpers';
import type { ResolvedTarget } from '../../../game/types';
import type { Unit } from '../../../game/units/Unit';
import { LANTERNITE_STRIKE_ID } from '../../0010_LanterniteStrike/0010Constants';
import { buildTinyBattleEngine, spawnTinyPlayerUnit, TINY_BATTLE_PLAYER_ID } from '../../../testing/harness/buildTinyBattleEngine';
import { createTargetDummyAtWorld } from '../../../testing/fixtures/targetDummies';
import { TerrainType } from '../../../terrain/TerrainType';
import { CELL_SIZE } from '../../../terrain/TerrainGrid';
import type { GameEngine } from '../../../game/GameEngine';
import { WordCommandAbility } from './0807Ability';
import {
    WORD_COMMAND_ABILITY_ID,
    WORD_COMMAND_GROUND_PET_COUNT,
    WORD_COMMAND_NEST_CHARACTER_ID,
    WORD_COMMAND_PET_COUNT,
    WORD_COMMAND_PET_DEF_ID,
    WORD_COMMAND_RANGE,
    WORD_COMMAND_SHIELD_HP,
} from './0807Constants';

function setup(): { engine: GameEngine; player: Unit; nest: Unit } {
    const engine = buildTinyBattleEngine({ gridW: 12, gridH: 10, localPlayerId: TINY_BATTLE_PLAYER_ID, grass: true });
    const player = spawnTinyPlayerUnit(engine, { playerId: TINY_BATTLE_PLAYER_ID, x: 100, y: 200, abilities: [WORD_COMMAND_ABILITY_ID] });
    const nest = createUnitFromSpawnConfig(
        {
            id: 'nest',
            characterId: WORD_COMMAND_NEST_CHARACTER_ID,
            name: 'Nest',
            x: 300,
            y: 200,
            teamId: 'nature',
            ownerId: 'ai',
            abilities: [],
            unitAITreeId: 'static_test_no_ai',
            aiSettings: { minRange: 0, maxRange: 0 },
        },
        engine.eventBus,
        engine,
    );
    engine.addUnit(nest, 'initialGameSpawn');
    return { engine, player, nest };
}

function selectDef(): SelectTargetDef {
    const def = getInteractiveTargetDefsFromTimings(getAbility(WORD_COMMAND_ABILITY_ID)!)[0]!;
    if (!isSelectTargetDef(def)) throw new Error('expected a select');
    return def;
}

/** Run the bind behaviour (the active window's instant) on `nest`. */
function bind(engine: GameEngine, player: Unit, nest: Unit): void {
    runBind(engine, player, { type: 'unit', unitId: nest.id });
}

function runBind(engine: GameEngine, player: Unit, target: ResolvedTarget): void {
    const active = WordCommandAbility.abilityTimings.find((t) => (t as AbilityTimingInterval).id === 'active') as AbilityTimingInterval;
    active.behaviour!.onTick?.({
        caster: player, abilityId: WORD_COMMAND_ABILITY_ID, target, allTargets: [target], castPayload: {},
        behaviourPayload: undefined, setBehaviourPayload: () => {}, engine,
        windowProgress: 0, prevWindowProgress: 0, isFirstTick: true, isLastTick: true,
    } as unknown as CastBehaviourTickContext);
}

function boundLanternites(engine: GameEngine, owner: Unit): Unit[] {
    return engine.units.filter((u) => {
        const s = peekPetState(u);
        return u.isAlive() && s?.ownerUnitId === owner.id && s.defId === WORD_COMMAND_PET_DEF_ID;
    });
}

describe('Word: Command 0807', () => {
    it('a Lanternite Nest in reach is the only unit it can target', () => {
        const { engine, player, nest } = setup();
        const dummy = createTargetDummyAtWorld(engine, 200, 200);
        engine.addUnit(dummy, 'initialGameSpawn');
        const def = selectDef();
        expect(def.requireCharacterIds).toEqual([WORD_COMMAND_NEST_CHARACTER_ID]);
        expect(filterSelectTargetCandidates(engine.units, player, def.filter, def.includeSelf, def).map((u) => u.id)).toEqual([nest.id]);
        expect(WordCommandAbility.getRange!(player)).toEqual({ minRange: 0, maxRange: WORD_COMMAND_RANGE });
    });

    it('picks the nest near the cursor, and otherwise the ground, pulled into range', () => {
        const { engine, player } = setup();
        player.x = 200;
        const pickAt = (x: number, y: number) =>
            resolveSelectPickForAim(WordCommandAbility, player, selectDef(), { x, y }, { x, y }, {}, engine)!.resolved;
        expect(pickAt(300, 200)).toEqual({ type: 'unit', unitId: 'nest' });
        expect(pickAt(100, 220)).toEqual({ type: 'pixel', position: { x: 100, y: 220 } });
        const far = pickAt(200, 390).position!;
        expect(Math.hypot(far.x - player.x, far.y - player.y)).toBeCloseTo(WORD_COMMAND_RANGE);
    });

    it('rejects ground that is a wall or has a unit on it', () => {
        const { engine, player, nest } = setup();
        const valid = (pick: ResolvedTarget) => selectDef().validatePick!({ caster: player, engine, pick, collectedTargets: {} });
        const at = { x: 4.5 * CELL_SIZE, y: 2.5 * CELL_SIZE };
        expect(valid({ type: 'unit', unitId: nest.id })).toBe(true);
        expect(valid({ type: 'pixel', position: at })).toBe(true);
        expect(valid({ type: 'pixel', position: { x: player.x, y: player.y } })).toBe(false);
        engine.terrainManager!.grid.set(4, 2, TerrainType.Rock);
        expect(valid({ type: 'pixel', position: at })).toBe(false);
    });

    it('a ground cast summons one shielded Lanternite there, never past the cap', () => {
        const { engine, player } = setup();
        const position = { x: 180, y: 120 };
        for (let cast = 1; cast <= WORD_COMMAND_PET_COUNT + 1; cast++) {
            runBind(engine, player, { type: 'pixel', position });
            const pets = boundLanternites(engine, player);
            expect(pets).toHaveLength(Math.min(cast * WORD_COMMAND_GROUND_PET_COUNT, WORD_COMMAND_PET_COUNT));
            if (cast === 1) {
                expect({ x: pets[0]!.x, y: pets[0]!.y }).toEqual(position);
                expect(pets[0]!.buffs.some((b) => b._type === SHIELD_BUFF_TYPE)).toBe(true);
            }
        }
    });

    it('binds three shielded Lanternites, and a recast only replaces the fallen', () => {
        const { engine, player, nest } = setup();
        bind(engine, player, nest);
        const first = boundLanternites(engine, player);
        expect(first).toHaveLength(WORD_COMMAND_PET_COUNT);
        for (const pet of first) {
            expect(pet.teamId).toBe(player.teamId);
            expect(pet.isUntargetable()).toBe(false);
            const shield = pet.buffs.find((b) => b._type === SHIELD_BUFF_TYPE) as ShieldBuff | undefined;
            expect(shield?.theme).toBe('light');
            expect(shield?.remainingHp).toBe(WORD_COMMAND_SHIELD_HP);
            // Same pacing as a wild Lanternite: one strike held, back each quarter round.
            expect(pet.abilityRuntime[LANTERNITE_STRIKE_ID]?.maxUses).toBe(1);
            expect(isPetRevivable(pet)).toBe(false);
        }

        // Full: nothing new.
        bind(engine, player, nest);
        expect(boundLanternites(engine, player)).toHaveLength(WORD_COMMAND_PET_COUNT);

        // One falls: the recast brings exactly one back.
        const fallen = first[1]!;
        fallen.takeDamage(10_000, null, engine.eventBus);
        expect(boundLanternites(engine, player)).toHaveLength(WORD_COMMAND_PET_COUNT - 1);
        const before = new Set(engine.units.map((u) => u.id));
        bind(engine, player, nest);
        const after = boundLanternites(engine, player);
        expect(after).toHaveLength(WORD_COMMAND_PET_COUNT);
        expect(after.filter((u) => !before.has(u.id))).toHaveLength(1);
    });
});
