/**
 * Intangible (nothing touches it) and Invincible (hit, moved, picked last, never hurt) at the shared gates:
 * lock-on, area hits, single hits, projectiles, forced movement, lifts and deep water.
 */
import { describe, expect, it, vi } from 'vitest';
import { explodeAtPointWithPriorityFill, assignHitSlots } from '../../abilities/priorityFillHits';
import { tryDamageOrBlock } from '../../abilities/blockingHelpers';
import { filterCombatHitTargets } from '../../abilities/combatTargetFilter';
import { byDistanceToAim } from '../../abilities/targeting';
import { selectTargetPool } from '../../abilities/targetPool';
import { isForcePushTarget } from '../../card_defs/09_gravity_core/0902_ForcePush/0902Ability';
import { canCcInterrupt } from '../../crowdControl/ccInterrupt';
import { applyDirectionalKnockback } from '../../crowdControl/knockbackKeywords';
import { TruncatedConeHitboxSpec } from '../../hitboxes/TruncatedConeHitbox';
import { TerrainType } from '../../terrain/TerrainType';
import { buildTinyBattleEngine, spawnTinyPlayerUnit } from '../../testing/harness/buildTinyBattleEngine';
import { EventBus } from '../EventBus';
import { Projectile } from '../projectiles/Projectile';
import { TERRAIN_HAZARD_DEFS } from '../terrainHazards/terrainHazardDefs';
import { invincibleLast, isBetterHitPick } from './hitPriority';
import { beginHoverLift } from './hoverFlight';
import { Unit } from './Unit';
import { applyKnockbackToUnit, updateUnitKnockback } from './unitKnockback';
import { applyNudgeToUnit } from './unitNudge';
import { UnitTag } from './unitTag';

const SOURCE = { unitId: 'caster', abilityId: 'test' };

function makeUnit(id: string, x: number, tags: UnitTag[] = [], teamId: 'player' | 'enemy' = 'enemy', y = 100): Unit {
    const unit = new Unit({
        id, x, y, hp: 50, maxHp: 50, speed: 100, teamId, ownerId: 'ai', characterId: 'slime', name: id, radius: 10,
    });
    unit.tags = [...unit.tags, ...tags];
    return unit;
}

const ids = (units: readonly Unit[]) => units.map((u) => u.id);
const ghostAt = (x: number) => makeUnit('ghost', x, [UnitTag.Intangible]);
const crystalAt = (x: number) => makeUnit('crystal', x, [UnitTag.Invincible]);

describe('unit properties', () => {
    it('Intangible comes from the tag or the character def, and is untargetable; Invincible is not', () => {
        expect(ghostAt(0).isIntangible()).toBe(true);
        expect(ghostAt(0).isUntargetable()).toBe(true);
        const spirit = makeUnit('spirit', 0);
        spirit.characterId = 'dog';
        expect(spirit.isIntangible()).toBe(true);
        expect(crystalAt(0).isIntangible()).toBe(false);
        expect(crystalAt(0).isUntargetable()).toBe(false);
    });

    it('the Intangible tag survives serialization', () => {
        const restored = Unit.fromJSON(JSON.parse(JSON.stringify(ghostAt(0).toJSON())), new EventBus());
        expect(restored.isIntangible()).toBe(true);
    });
});

describe('priority', () => {
    it('puts Invincible units last and otherwise keeps the order', () => {
        expect(ids(invincibleLast([crystalAt(0), makeUnit('a', 1), makeUnit('b', 2)]))).toEqual(['a', 'b', 'crystal']);
    });

    it('a farther unit that can be hurt beats a nearer Invincible one, never the reverse', () => {
        const slime = makeUnit('slime', 0);
        expect(isBetterHitPick(slime, 90, crystalAt(0), 5)).toBe(true);
        expect(isBetterHitPick(crystalAt(0), 5, slime, 90)).toBe(false);
        expect(isBetterHitPick(crystalAt(0), 5, null, Infinity)).toBe(true);
    });

    it('hit slots go to units that can be hurt first, and to Invincible ones when slots are left', () => {
        const units = [crystalAt(0), makeUnit('a', 1), makeUnit('b', 2)];
        expect(ids(assignHitSlots(units, 2))).toEqual(['a', 'b']);
        expect(ids(assignHitSlots(units, 3))).toEqual(['a', 'b', 'crystal']);
    });
});

describe('lock-on', () => {
    it('leaves Intangible units out of the pool and sorts Invincible ones below farther enemies', () => {
        const pool = selectTargetPool({ units: [ghostAt(100), crystalAt(101), makeUnit('slime', 140)] }, {});
        expect(ids(pool.sort(byDistanceToAim({ x: 100, y: 100 })))).toEqual(['slime', 'crystal']);
    });

    it('a capped cone hits the unit that can be hurt over the nearer Invincible one', () => {
        const caster = makeUnit('caster', 0, [], 'player');
        const units = [caster, ghostAt(30), crystalAt(40), makeUnit('slime', 60)];
        const resolve = (maxTargets: number) =>
            ids(new TruncatedConeHitboxSpec(100, 0.5, () => 0, maxTargets)
                .resolveHits({ units, gameTime: 0, getUnit: () => undefined }, caster, 100, 100));
        expect(resolve(1)).toEqual(['slime']);
        expect(resolve(3)).toEqual(['slime', 'crystal']);
    });
});

describe('hits', () => {
    it('an area hit skips Intangible units and fills its slots with Invincible ones last', () => {
        const caster = makeUnit('caster', 0, [], 'player');
        const units = [caster, ghostAt(100), crystalAt(101), makeUnit('slime', 115)];
        const hit = (numTargets: number) =>
            ids(explodeAtPointWithPriorityFill({
                engine: { units, gameTime: 0, getUnit: (id) => units.find((u) => u.id === id) }, caster, center: { x: 100, y: 100 }, radius: 40, committedIds: [], numTargets,
            }));
        expect(hit(1)).toEqual(['slime']);
        expect(hit(5)).toEqual(['slime', 'crystal']);
        expect(ids(filterCombatHitTargets(units.slice(1), 0))).toEqual(['slime', 'crystal']);
    });

    it('a blow is no hit on an Intangible unit, and a hit for no damage on an Invincible one', () => {
        const strike = (unit: Unit) =>
            tryDamageOrBlock(unit, {
                engine: { units: [unit], gameTime: 0, getUnit: () => undefined },
                gameTime: 0,
                eventBus: new EventBus(),
                attackerX: 0,
                attackerY: 100,
                attackerId: 'caster',
                abilityId: 'test',
                damage: 10,
                attackType: 'melee',
            });
        const ghost = ghostAt(20);
        const crystal = crystalAt(20);
        expect(strike(ghost)).toMatchObject({ hit: false, amountDealt: 0 });
        expect(strike(crystal).hit).toBe(true);
        expect([ghost.hp, crystal.hp]).toEqual([50, 50]);
    });

    it('a projectile flies through an Intangible unit and stops on an Invincible one', () => {
        const crystal = crystalAt(200);
        const units = [ghostAt(150), crystal];
        const projectile = new Projectile({
            x: 100, y: 100, velocityX: 300, velocityY: 0, damage: 10,
            sourceTeamId: 'player', sourceUnitId: 'caster', sourceAbilityId: 'test', maxDistance: 500,
        });
        const eventBus = new EventBus();
        for (let i = 0; i < 60 && projectile.active; i++) {
            projectile.update(1 / 60, {});
            projectile.checkCollision(units, eventBus, 0);
        }
        expect(projectile.active).toBe(false);
        expect(projectile.x).toBeGreaterThan(170);
        expect(projectile.x).toBeLessThan(230);
        expect(crystal.hp).toBe(50);
    });
});

describe('forced movement', () => {
    const lift = (unit: Unit) =>
        beginHoverLift(unit, {
            hoverHeight: 20, liftDuration: 0.2, fallDuration: 0.2, collisionRadius: 10, collisionGrace: 0,
            source: SOURCE, casterTeamId: 'player',
        });
    const shove = (unit: Unit) =>
        applyDirectionalKnockback(unit, 2, { x: 1, y: 0 }, SOURCE, {
            gameTime: 0, roundNumber: 1, eventBus: new EventBus(), interruptUnitAndRefundAbilities: vi.fn(),
        }).outcome;

    it('nothing lifts, knocks back, nudges or interrupts an Intangible unit', () => {
        const ghost = ghostAt(100);
        expect(isForcePushTarget(ghost, 0)).toBe(false);
        expect(lift(ghost)).toBe(false);
        expect(shove(ghost)).toBe('fully_resisted');
        expect(applyNudgeToUnit(ghost, { x: 10, y: 0 }, 0.1, 0)).toBe(false);
        expect(canCcInterrupt(ghost, 0)).toBe(false);
    });

    it('an Invincible unit is lifted, knocked back and nudged like any other', () => {
        const crystal = crystalAt(100);
        crystal.ccArmour.hardFloor = 0;
        crystal.ccArmour.bonusHard = 0;
        expect(isForcePushTarget(crystal, 0)).toBe(true);
        expect(shove(crystal)).toBe('applied');
        expect(lift(crystalAt(100))).toBe(true);
        expect(applyNudgeToUnit(crystalAt(100), { x: 10, y: 0 }, 0.1, 0)).toBe(true);
    });

    it('a knocked-back unit passes through an Intangible one and collides with an Invincible one', () => {
        const struck = (other: Unit): string[] => {
            const mover = makeUnit('mover', 100);
            const eventBus = new EventBus();
            const seen: string[] = [];
            eventBus.on('forced_movement_unit_collision', (e) => seen.push(e.struckUnitId));
            applyKnockbackToUnit(mover, {
                knockbackVector: { x: 200, y: 0 }, knockbackAirTime: 0.3, knockbackSlideTime: 0.1,
                knockbackSource: SOURCE, collideWithUnits: true,
            }, eventBus);
            while (mover.knockback) {
                updateUnitKnockback(mover, 0.02, null, null, { eventBus, units: [mover, other], gameTime: 0 });
            }
            return seen;
        };
        expect(struck(ghostAt(200))).toEqual([]);
        expect(struck(crystalAt(200))).toEqual(['crystal']);
    });
});

describe('deep water', () => {
    const CELL = 40;
    const centre = (cell: number) => cell * CELL + CELL / 2;

    function inPond(tags: UnitTag[], place: (unit: Unit, eventBus: EventBus) => void) {
        const engine = buildTinyBattleEngine({ gridW: 12, gridH: 5, localPlayerId: 'p1' });
        for (const col of [5, 6, 7]) engine.terrainManager!.grid.set(col, 2, TerrainType.Water);
        engine.terrainManager!.clearPathCache();
        // Without a player unit the battle is over and stops ticking.
        spawnTinyPlayerUnit(engine, { playerId: 'p1', x: centre(0), y: centre(0), abilities: [] });
        const unit = makeUnit('swimmer', centre(4), tags, 'enemy', centre(2));
        engine.addUnit(unit, 'initialGameSpawn');
        place(unit, engine.eventBus);
        let drowned = false;
        const ticks = Math.ceil(TERRAIN_HAZARD_DEFS.drown.durationSeconds * 60) + 60;
        for (let i = 0; i < ticks; i++) {
            for (const w of engine.waitingForOrders?.waiters ?? []) {
                engine.state.orderMgr.applyOrder({ unitId: w.unitId, abilityId: 'wait', targets: [], endTurn: true });
            }
            engine.tryResumeParallel();
            engine.stepSimulationFixedTicks(1);
            drowned ||= unit.terrainHazard !== null;
        }
        const result = { hp: unit.hp, drowned, x: unit.x };
        engine.destroy();
        return result;
    }

    const knockEast = (unit: Unit, eventBus: EventBus) => {
        applyKnockbackToUnit(unit, {
            knockbackVector: { x: 40, y: 0 }, knockbackAirTime: 0.1, knockbackSlideTime: 0.1, knockbackSource: SOURCE,
        }, eventBus);
    };

    it('an Invincible unit is knocked in and sinks, but is not hurt', () => {
        expect(inPond([UnitTag.Invincible], knockEast)).toMatchObject({ drowned: true, hp: 50 });
    });

    it('an Intangible unit cannot be knocked in, and is not hurt if it ends up there anyway', () => {
        expect(inPond([UnitTag.Intangible], knockEast)).toMatchObject({ drowned: false, hp: 50 });
        expect(inPond([UnitTag.Intangible], (unit) => { unit.x = centre(6); }).hp).toBe(50);
    });
});
