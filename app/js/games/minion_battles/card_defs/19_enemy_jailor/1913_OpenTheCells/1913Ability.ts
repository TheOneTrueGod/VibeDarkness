/**
 * Open the Cells - the Jailor whistles and the grates in the yard's sides let the rats out. Never chosen by his AI:
 * the `hpStep` component casts it as his health drops, beside whatever else he is doing, so it is quick and slows
 * nothing. The rats come out on the side the heroes are farthest from, so they are seen coming.
 */

import type { AbilityStatic } from '../../../abilities/Ability';
import { AbilityPhase } from '../../../abilities/abilityTimings';
import { CastBehaviours } from '../../../abilities/CastBehaviours';
import type { CastBehaviourTickContext } from '../../../abilities/castBehaviourTypes';
import { defineAbility } from '../../../abilities/defineAbility';
import type { Point, WorldRect } from '../../../abilities/strikeShapes';
import { getClosingArea, openSpotInside } from '../../../game/arenas/closingAreaView';
import { enemySpawnDefToSpawnDefinition } from '../../../game/units/spawning/adapters';
import type { Unit } from '../../../game/units/Unit';
import { UNIT_SIZE_MAP } from '../../../game/units/unit_defs/unitConstants';
import { getUnitDefEntry, type UnitDefId } from '../../../game/units/unit_defs/unitDef';
import type { CardDef } from '../../types';
import { CELL_RAT_CHARACTER_ID, JAILOR_RAT_PACKS, JAILOR_RATS_ID } from '../jailorConstants';
import { livingHeroes } from '../jailorStrikes';

const WHISTLE_SEC = 0.4;
const OPEN_END = WHISTLE_SEC + 1 / 60;
const COOLDOWN_END = OPEN_END + 0.2;
/** More rats than this come out of two sides at once. */
export const RATS_PER_GRATE = 4;
/** Room between two rats side by side in a grate, and between them and the bars. */
const RAT_SPACING_PX = UNIT_SIZE_MAP.Tiny * 2 + 2;
const OFF_THE_BARS_PX = UNIT_SIZE_MAP.Tiny + 2;
/** Without a closing area (a test map) the rats come out of the sides of a square this far from him. */
const NO_YARD_REACH_PX = 200;

const IMAGE = `<svg width="64" height="64" xmlns="http://www.w3.org/2000/svg">
  <circle cx="32" cy="32" r="30" fill="#14171d"/>
  <path d="M16 44 L16 22 Q32 8 48 22 L48 44 Z" fill="#05060a" stroke="#6b7280" stroke-width="3"/>
  <path d="M24 16 L24 30 M32 13 L32 26 M40 16 L40 30" stroke="#9aa1ab" stroke-width="3" stroke-linecap="round"/>
  <circle cx="27" cy="37" r="1.8" fill="#ffb44d"/><circle cx="33" cy="37" r="1.8" fill="#ffb44d"/>
  <path d="M20 50 Q26 42 36 47 L44 50 Q36 54 22 53 Z" fill="#3a3f49"/>
  <path d="M21 51 Q14 52 11 46" stroke="#3a3f49" stroke-width="2" fill="none" stroke-linecap="round"/>
</svg>`;

/** How many rats a caster at this health lets out with this many heroes left. */
export function ratsToRelease(healthShare: number, heroesLeft: number): number {
    let pack = JAILOR_RAT_PACKS[0]?.count ?? 0;
    for (const step of JAILOR_RAT_PACKS) if (healthShare <= step.healthBelow) pack = step.count;
    return pack + heroesLeft;
}

/**
 * Where `count` rats come out: in a row along the middle of a side, just inside the bars. The side farthest from its
 * nearest hero first; more than `RATS_PER_GRATE` share the two farthest sides.
 */
export function grateSpots(rect: WorldRect, heroes: readonly Point[], count: number): Point[] {
    const { x, y, w, h } = rect;
    // Each side: the middle of its row of rats, and the way the row runs.
    const sides = [
        { x: x + w / 2, y: y + OFF_THE_BARS_PX, dx: 1, dy: 0 },
        { x: x + w - OFF_THE_BARS_PX, y: y + h / 2, dx: 0, dy: 1 },
        { x: x + w / 2, y: y + h - OFF_THE_BARS_PX, dx: 1, dy: 0 },
        { x: x + OFF_THE_BARS_PX, y: y + h / 2, dx: 0, dy: 1 },
    ];
    const room = (side: Point) => Math.min(...heroes.map((hero) => Math.hypot(hero.x - side.x, hero.y - side.y)));
    const farthestFirst = [...sides].sort((a, b) => (heroes.length > 0 ? room(b) - room(a) : 0));
    const first = count > RATS_PER_GRATE ? Math.ceil(count / 2) : count;
    return [first, count - first].flatMap((rats, i) => {
        const side = farthestFirst[i]!;
        return Array.from({ length: rats }, (_, n) => {
            const along = (n - (rats - 1) / 2) * RAT_SPACING_PX;
            return { x: side.x + side.dx * along, y: side.y + side.dy * along };
        });
    });
}

function ratSpots({ caster, engine }: CastBehaviourTickContext): Point[] {
    const heroes = livingHeroes(engine, caster);
    const yard = getClosingArea(engine);
    const rect = yard ? (yard.closingTo ?? yard.rect) : {
        x: caster.x - NO_YARD_REACH_PX,
        y: caster.y - NO_YARD_REACH_PX,
        w: NO_YARD_REACH_PX * 2,
        h: NO_YARD_REACH_PX * 2,
    };
    const terrain = engine.terrainManager;
    return grateSpots(rect, heroes, ratsToRelease(caster.hp / caster.maxHp, heroes.length))
        .map((at) => (terrain ? openSpotInside(terrain, rect, at.x, at.y) : null) ?? at);
}

/** One rat. It arrives like a creature entering the field, so it plays the rise of its unit def and waits it out. */
function releaseRat({ caster, engine }: CastBehaviourTickContext, at: Point): Unit | undefined {
    const base = getUnitDefEntry(CELL_RAT_CHARACTER_ID as UnitDefId)?.baseSpawn;
    if (!base) throw new Error(`Open the Cells: unit def "${CELL_RAT_CHARACTER_ID}" has no baseSpawn`);
    return engine.spawnUnit?.(
        {
            ...enemySpawnDefToSpawnDefinition(base, 'ai'),
            teamId: caster.teamId,
            placement: { kind: 'fixedWorld', x: at.x, y: at.y },
        },
        'darknessSpawn',
    )[0];
}

export const OpenTheCellsAbility_1913: AbilityStatic = defineAbility({
    id: JAILOR_RATS_ID,
    name: 'Open the Cells',
    image: IMAGE,
    resourceCost: null,
    rechargeTurns: 0,
    maxUses: 1,
    prefireTime: WHISTLE_SEC,
    windupMovement: 'swift',
    abilityTimings: [
        {
            id: 'whistle',
            start: 0,
            end: WHISTLE_SEC,
            abilityPhase: AbilityPhase.Windup,
            timelineLabel: 'Whistles',
        },
        {
            id: 'openCells',
            start: WHISTLE_SEC,
            end: OPEN_END,
            abilityPhase: AbilityPhase.Active,
            doNotRefund: true,
            castBehaviours: [
                {
                    timingStart: 'start',
                    behaviour: CastBehaviours.SpawnUnits({ positions: ratSpots, spawnOne: releaseRat }),
                },
            ],
        },
        { id: 'openCellsRest', start: OPEN_END, end: COOLDOWN_END, abilityPhase: AbilityPhase.Cooldown },
    ],
    targets: [],
    // Cast by the `hpStep` component, never by ability picking.
    aiSettings: { minRange: 0, maxRange: 0, ninjutsu: { ignore: true }, canUse: () => false },
    getRange: () => ({ minRange: 0, maxRange: 0 }),
    getTooltipText: () => [
        'He whistles and the grates open: a pack of cell rats, one more for every hero.',
        'They go for whoever is chained first.',
    ],
});

export const OpenTheCellsCard_1913: CardDef = { abilityId: JAILOR_RATS_ID };
