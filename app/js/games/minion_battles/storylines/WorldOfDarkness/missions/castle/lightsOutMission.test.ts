/**
 * The ending of Lights Out as the live game sets it up. Bots play the whole mission in
 * `lightsOutMission.playthrough.test.ts`.
 */

import { afterEach, describe, expect, it } from 'vitest';
import { HEAD_WARDEN_CHARACTER_ID } from '../../../../card_defs/12_enemy_warden/wardenConstants';
import { JAILOR_ON_ROUNDS_CHARACTER_ID } from '../../../../card_defs/19_enemy_jailor/jailorConstants';
import { ROCKS_KIT } from '../../../../card_defs/19_enemy_jailor/jailorFightHarness';
import type { GameEngine } from '../../../../game/GameEngine';
import type { Unit } from '../../../../game/units/Unit';
import { hasUnitTag, UnitTag } from '../../../../game/units/unitTag';
import { CELL_SIZE } from '../../../../terrain/TerrainGrid';
import { ROYAL_CHAMBERS } from '../027_royal_chambers';
import { CASTLE_EXIT_OBJECTIVE_ID } from './castleMission';
import { cellCentre } from './castleSpawnPresets';
import { LIGHTS_OUT_WINCH_CELL, LIGHTS_OUT_WINCH_TURNED, YARD_GATE } from './lightsOutLayout';
import { gateOpenness, livingOf, startMission, variableIs } from './prisonMissionHarness';

const SOLO = [ROCKS_KIT];

const YARD_GATE_ID = 'lights_out_yard_gate';
const EXIT_CELL = ROYAL_CHAMBERS.exitCell!;

describe('Lights Out: the ending', () => {
    const engines: GameEngine[] = [];
    afterEach(() => {
        for (const engine of engines.splice(0)) engine.destroy();
    });

    it('is over when the Jailor has opened the yard gate for them', () => {
        // In real time the battle runs on without orders.
        const engine = startMission(ROYAL_CHAMBERS, SOLO, 1, true);
        engines.push(engine);
        const hero = engine.units.find((u) => u.isPlayerControlled())!;
        const run = (seconds: number): void => engine.stepSimulationFixedTicks(Math.round(seconds * 60));
        const runUntil = (holds: () => boolean, atMostSeconds: number): void => {
            for (let i = 0; i < atMostSeconds * 60 && !holds(); i++) engine.stepSimulationFixedTicks(1);
            expect(holds()).toBe(true);
        };
        const standOn = (cell: { col: number; row: number }): void => {
            hero.clearMovement();
            Object.assign(hero, cellCentre(cell));
        };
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
