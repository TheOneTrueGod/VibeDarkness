/**
 * The `anyone` hit rule (the others are in `wildHits.test.ts`), and what goes with things nobody aimed: a projectile with
 * its own damage for creatures (`creatureDamage`) and one that nobody shot (`NOBODY_UNIT_ID`).
 */
import { afterEach, describe, expect, it } from 'vitest';
// AbilityRegistry first (avoids the CastBehaviours import cycle).
import '../abilities/AbilityRegistry';
import { WALL_ARROW_ID } from '../card_defs/20_castle_traps/trapConstants';
import {
    buildTinyBattleEngine,
    placeTargetDummy,
    spawnTinyPlayerUnit,
    TINY_BATTLE_PLAYER_ID,
} from '../testing/harness/buildTinyBattleEngine';
import type { DamageTakenEvent, UnitDiedEvent } from './EventBus';
import type { GameEngine } from './GameEngine';
import { ANYONE_HIT_RULE, canHit, cloneHitRule, parseHitRuleFromJSON } from './hitRule';
import { NOBODY_UNIT_ID, Projectile } from './projectiles/Projectile';
import type { TeamId } from './teams';
import type { Unit } from './units/Unit';
import { UnitTag } from './units/unitTag';

const AT = { x: 200, y: 200 };
const DAMAGE = 3;
const CREATURE_DAMAGE = 7;

const engines: GameEngine[] = [];
afterEach(() => {
    for (const engine of engines.splice(0)) engine.destroy();
});

/** A hero and a creature of the enemies' on the same spot. */
function battle(): { engine: GameEngine; hero: Unit; creature: Unit } {
    const engine = buildTinyBattleEngine({ gridW: 12, gridH: 12, localPlayerId: TINY_BATTLE_PLAYER_ID });
    engines.push(engine);
    const hero = spawnTinyPlayerUnit(engine, { playerId: TINY_BATTLE_PLAYER_ID, ...AT, abilities: [] });
    return { engine, hero, creature: placeTargetDummy(engine, AT) };
}

type ProjectileConfig = ConstructorParameters<typeof Projectile>[0];

/** A projectile standing where both of them are, that hits as many as it can. */
function trap(config: Partial<ProjectileConfig> = {}): Projectile {
    return new Projectile({
        ...AT,
        velocityX: 0,
        velocityY: 0,
        damage: DAMAGE,
        sourceTeamId: 'enemy',
        sourceUnitId: NOBODY_UNIT_ID,
        sourceAbilityId: WALL_ARROW_ID,
        maxDistance: 100,
        hitPolicy: { damagingHits: 99, overflow: 'stop' },
        hitRule: ANYONE_HIT_RULE,
        ...config,
    });
}

const hit = (engine: GameEngine, projectile: Projectile): Unit | null =>
    projectile.checkCollision(engine.units, engine.eventBus, engine.gameTime, engine);
const lost = (unit: Unit): number => unit.maxHp - unit.hp;
const overTheWire = (value: object): Record<string, unknown> => JSON.parse(JSON.stringify(value)) as Record<string, unknown>;

describe('the anyone rule', () => {
    it('lets a source of any team hit a target of any team, whatever its tags', () => {
        const teams: TeamId[] = ['player', 'allied', 'enemy', 'nature'];
        for (const from of teams) {
            for (const teamId of teams) {
                expect(canHit(ANYONE_HIT_RULE, from, { teamId, tags: [UnitTag.GardenKin] })).toBe(true);
            }
        }
    });

    it('survives being copied and being saved', () => {
        expect(cloneHitRule(ANYONE_HIT_RULE)).toEqual(ANYONE_HIT_RULE);
        expect(parseHitRuleFromJSON(overTheWire(ANYONE_HIT_RULE))).toEqual(ANYONE_HIT_RULE);
        expect(Projectile.fromJSON(overTheWire(trap().toJSON())).hitRule).toEqual(ANYONE_HIT_RULE);
    });

    it('still leaves alone what nothing can touch', () => {
        const { engine, hero, creature } = battle();
        creature.tags = [...creature.tags, UnitTag.Intangible];
        hit(engine, trap());
        expect(lost(creature)).toBe(0);
        expect(lost(hero)).toBe(DAMAGE);
    });
});

describe('damage for creatures', () => {
    it('is what everybody takes whom no player controls', () => {
        const { engine, hero, creature } = battle();
        hit(engine, trap({ creatureDamage: CREATURE_DAMAGE }));
        expect(lost(hero)).toBe(DAMAGE);
        expect(lost(creature)).toBe(CREATURE_DAMAGE);
    });

    it('may be none at all', () => {
        const { engine, hero, creature } = battle();
        hit(engine, trap({ creatureDamage: 0 }));
        expect(lost(hero)).toBe(DAMAGE);
        expect(lost(creature)).toBe(0);
    });

    it('is the same as for heroes when it is not set, and then not saved', () => {
        const { engine, hero, creature } = battle();
        const plain = trap();
        expect('creatureDamage' in overTheWire(plain.toJSON())).toBe(false);
        hit(engine, plain);
        expect(lost(hero)).toBe(DAMAGE);
        expect(lost(creature)).toBe(DAMAGE);
    });

    it('is still in force after a checkpoint', () => {
        const { engine, creature } = battle();
        hit(engine, Projectile.fromJSON(overTheWire(trap({ creatureDamage: CREATURE_DAMAGE }).toJSON())));
        expect(lost(creature)).toBe(CREATURE_DAMAGE);
    });

    it('goes for the pulses of a projectile that stays where it lands, too', () => {
        const { engine, hero, creature } = battle();
        const station = { durationSec: 1, pulseIntervalSec: 1, damageFraction: 1, radiusScale: 1 };
        const landing = trap({ creatureDamage: CREATURE_DAMAGE, velocityX: 1, maxDistance: 0.001, passThroughEnemies: true, station });
        landing.update(1 / 60, engine);
        expect(lost(hero)).toBe(DAMAGE);
        expect(lost(creature)).toBe(CREATURE_DAMAGE);
    });
});

describe('a projectile nobody shot', () => {
    it('is named by its ability alone, and nobody gets the kill', () => {
        const { engine, hero, creature } = battle();
        const hurt: DamageTakenEvent[] = [];
        const died: UnitDiedEvent[] = [];
        const hits: string[] = [];
        engine.eventBus.on('damage_taken', (event) => hurt.push(event));
        engine.eventBus.on('unit_died', (event) => died.push(event));
        engine.eventBus.on('attack_hit', ({ targetUnitId }) => hits.push(targetUnitId));
        creature.hp = 1;
        hit(engine, trap());

        expect(hurt.map((e) => e.unitId).sort()).toEqual([hero.id, creature.id].sort());
        for (const event of hurt) {
            expect(event.sourceUnitId).toBeNull();
            expect(event.source).toEqual({ kind: 'ability', abilityId: WALL_ARROW_ID });
        }
        expect(died).toEqual([{ unitId: creature.id, killerUnitId: null }]);
        // The event that feeds on-hit effects, pets and resources of an attacker: there is none.
        expect(hits).toEqual([]);
    });

    it('keeps no body waiting: neither the hero nor the arrow is held for a beat', () => {
        const { engine, hero } = battle();
        const buffs = hero.buffs.length;
        const arrow = trap();
        hit(engine, arrow);
        expect(hero.buffs).toHaveLength(buffs);
        expect(arrow.buffs).toHaveLength(0);
    });
});
