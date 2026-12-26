/**
 * Lights Out as the live game sets it up, without a fight: a hero is put where something should happen (the first bell,
 * the Listening Room, the ending). Bots play the whole mission in `lightsOutMission.playthrough.test.ts`.
 */

import { afterEach, describe, expect, it } from 'vitest';
import { HEAD_WARDEN_CHARACTER_ID } from '../../../../card_defs/12_enemy_warden/wardenConstants';
import { JAILOR_ON_ROUNDS_CHARACTER_ID } from '../../../../card_defs/19_enemy_jailor/jailorConstants';
import { ROCKS_KIT } from '../../../../card_defs/19_enemy_jailor/jailorFightHarness';
import { SHELTER_STRIKE_DIRECTOR } from '../../../../game/directors/shelterStrike/shelterStrikeDirector';
import type { GameEngine } from '../../../../game/GameEngine';
import type { Unit } from '../../../../game/units/Unit';
import { hasUnitTag, UnitTag } from '../../../../game/units/unitTag';
import { CELL_SIZE } from '../../../../terrain/TerrainGrid';
import { ROYAL_CHAMBERS } from '../027_royal_chambers';
import { CASTLE_EXIT_OBJECTIVE_ID } from './castleMission';
import { cellCentre } from './castleSpawnPresets';
import {
    LIGHTS_OUT_BELL_RUNG,
    LIGHTS_OUT_BELL_STARTED,
    LIGHTS_OUT_FIRST_WINDOW_AREA,
    LIGHTS_OUT_LANDED,
    LIGHTS_OUT_WINCH_CELL,
    LIGHTS_OUT_WINCH_TURNED,
    LISTENING_CHAIR_CELL,
    YARD_GATE,
} from './lightsOutLayout';
import { gateOpenness, huntersOf, livingOf, startMission, variableIs } from './prisonMissionHarness';

const SOLO = [ROCKS_KIT];

const YARD_GATE_ID = 'lights_out_yard_gate';
const BELL_ID = 'lights_out_bell';
const EXIT_CELL = ROYAL_CHAMBERS.exitCell!;

describe('Lights Out without a fight', () => {
    const engines: GameEngine[] = [];
    afterEach(() => {
        for (const engine of engines.splice(0)) engine.destroy();
    });

    // In real time the battle runs on without orders.
    function start() {
        const engine = startMission(ROYAL_CHAMBERS, SOLO, 1, true);
        engines.push(engine);
        const hero = engine.units.find((u) => u.isPlayerControlled())!;
        return {
            engine,
            hero,
            run: (seconds: number): void => engine.stepSimulationFixedTicks(Math.round(seconds * 60)),
            runUntil: (holds: () => boolean, atMostSeconds: number): void => {
                for (let i = 0; i < atMostSeconds * 60 && !holds(); i++) engine.stepSimulationFixedTicks(1);
                expect(holds()).toBe(true);
            },
            standOn: (cell: { col: number; row: number }): void => {
                hero.clearMovement();
                Object.assign(hero, cellCentre(cell));
            },
        };
    }

    it('rings for the first time when they are at the first window, with nobody awake to fight', () => {
        const { engine, run, runUntil, standOn } = start();
        run(5);
        expect(variableIs(LIGHTS_OUT_BELL_STARTED)(engine)).toBe(false);
        standOn(LIGHTS_OUT_FIRST_WINDOW_AREA);
        const awake = new Set<string>();
        runUntil(() => {
            for (const unit of huntersOf(engine)) awake.add(unit.characterId);
            return variableIs(LIGHTS_OUT_LANDED)(engine);
        }, 30);
        expect([...awake]).toEqual([]);
    });

    it('does not ring while all of them are in the Listening Room, only when they have left it', () => {
        const { engine, run, runUntil, standOn } = start();
        const bell = (): string => engine.directorManager.getState(BELL_ID, SHELTER_STRIKE_DIRECTOR)!.phase;
        standOn(LIGHTS_OUT_FIRST_WINDOW_AREA);
        runUntil(() => variableIs(LIGHTS_OUT_BELL_STARTED)(engine), 1);
        standOn(LISTENING_CHAIR_CELL);
        const phases = new Set<string>();
        for (let i = 0; i < 60; i++) {
            run(0.5);
            phases.add(bell());
        }
        expect(phases).not.toContain('warning');
        // He has his hand on the rope.
        expect(variableIs(LIGHTS_OUT_BELL_RUNG)(engine)).toBe(true);
        standOn(LIGHTS_OUT_FIRST_WINDOW_AREA);
        runUntil(() => bell() === 'warning', 1);
    });

    it('is over when the Jailor has opened the yard gate for them', () => {
        const { engine, hero, run, runUntil, standOn } = start();
        const outcome = (): string | undefined => engine.state.levelEventManager.getTerminalOutcome()?.kind;
        const headWarden = (): Unit | undefined => livingOf(engine, HEAD_WARDEN_CHARACTER_ID)[0];

        standOn(LIGHTS_OUT_WINCH_CELL);
        run(0.5);
        expect(headWarden()).toBeUndefined();
        runUntil(() => variableIs(LIGHTS_OUT_WINCH_TURNED)(engine) && headWarden() !== undefined, 10);

        // Not while he lives.
        standOn(EXIT_CELL);
        run(1);
        expect(engine.isObjectiveCompleted(CASTLE_EXIT_OBJECTIVE_ID)).toBe(false);

        const warden = headWarden()!;
        warden.takeDamage(warden.hp, null, engine.eventBus, { source: { kind: 'hazard' } });
        runUntil(() => engine.isObjectiveCompleted(CASTLE_EXIT_OBJECTIVE_ID), 5);
        runUntil(() => gateOpenness(engine, YARD_GATE_ID) > 0, 20);
        // Nobody can be hurt or owes an order while it opens, and he is the one who opens it.
        expect(hasUnitTag(hero, UnitTag.Cutscene)).toBe(true);
        const gate = cellCentre(YARD_GATE);
        const jailor = livingOf(engine, JAILOR_ON_ROUNDS_CHARACTER_ID)[0]!;
        expect(Math.hypot(jailor.x - gate.x, jailor.y - gate.y)).toBeLessThan(4 * CELL_SIZE);
        expect(outcome()).toBeUndefined();
        runUntil(() => outcome() !== undefined, 5);
        expect(outcome()).toBe('victory');
        expect(gateOpenness(engine, YARD_GATE_ID)).toBe(1);
    });
});
