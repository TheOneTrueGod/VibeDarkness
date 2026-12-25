/** The Jailor's bell over a yard full of heroes who stand still: the marked floor hurts, the safe floor does not. */
import { buildYard, JAILOR_SCENARIO_SECTION, orderJailor, YARD_MIDDLE } from './jailor_yard';
import type { ScenarioDefinition } from '../../types';
import type { GameEngine } from '../../../game/GameEngine';
import type { Unit } from '../../../game/units/Unit';
import { bellSafeShapes, lastBellToll } from '../../../card_defs/19_enemy_jailor/bell';
import { isInStrikeShape, type Point } from '../../../abilities/strikeShapes';
import { JAILOR_BELL_ID } from '../../../card_defs/19_enemy_jailor/jailorConstants';
import { spawnTinyPlayerUnit, TINY_BATTLE_PLAYER_ID } from '../../harness/buildTinyBattleEngine';

/**
 * In the middle of the rings that can be safe, all round and clear of the lines between the thirds, so there is always
 * somebody with their whole body on safe floor.
 */
const DISTANCES_PX = [140, 230];
const HEROES_ROUND = 6;

interface BellRun {
    heroes: Unit[];
    /** Heroes on the safe floor of the toll, seen while it was marked. */
    safe: Set<string>;
    hits: Map<string, number>;
    landed: boolean;
}
const runs = new WeakMap<GameEngine, BellRun>();

function spots(): Point[] {
    return DISTANCES_PX.flatMap((r) =>
        Array.from({ length: HEROES_ROUND }, (_, i) => {
            const angle = (i / HEROES_ROUND) * Math.PI * 2;
            return { x: YARD_MIDDLE.x + Math.cos(angle) * r, y: YARD_MIDDLE.y + Math.sin(angle) * r };
        }),
    );
}

export const jailorBellScenario: ScenarioDefinition = {
    id: 'jailor_bell_spares_the_safe_spot',
    title: 'Jailor: the bell hurts everyone on the marked floor once and spares whoever stands on the safe floor',
    category: 'general',
    generalSection: JAILOR_SCENARIO_SECTION,
    maxDurationMs: 9000,
    buildEngine() {
        const { engine, jailor } = buildYard({ x: YARD_MIDDLE.x, y: YARD_MIDDLE.y - 60 });
        const heroes = spots().map((at, i) =>
            spawnTinyPlayerUnit(engine, { playerId: i === 0 ? TINY_BATTLE_PLAYER_ID : `ally_${i}`, ...at, abilities: [] }));
        const run: BellRun = { heroes, safe: new Set(), hits: new Map(), landed: false };
        engine.eventBus.on('damage_taken', ({ unitId, source }) => {
            if (source?.abilityId !== JAILOR_BELL_ID) return;
            run.hits.set(unitId, (run.hits.get(unitId) ?? 0) + 1);
            run.landed = true;
        });
        orderJailor(engine, jailor, 0.1, JAILOR_BELL_ID);
        runs.set(engine, run);
        return engine;
    },
    getInitialOrders: () => [],
    assertPass(engine) {
        const run = runs.get(engine)!;
        const toll = lastBellToll(engine);
        if (!run.landed) {
            run.safe = new Set(
                toll ? run.heroes.filter((h) => bellSafeShapes(YARD_MIDDLE, toll).some((s) => isInStrikeShape(s, h.x, h.y))).map((h) => h.id) : [],
            );
            return false;
        }
        return run.safe.size > 0 && run.heroes.every((h) => (run.hits.get(h.id) ?? 0) === (run.safe.has(h.id) ? 0 : 1));
    },
    failureMessage(engine) {
        const run = runs.get(engine)!;
        return `landed=${run.landed} safe=[${[...run.safe].join(', ')}] hits=${JSON.stringify([...run.hits])}`;
    },
};
