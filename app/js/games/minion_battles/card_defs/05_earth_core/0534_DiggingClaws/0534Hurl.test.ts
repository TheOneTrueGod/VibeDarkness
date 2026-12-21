import { describe, expect, it } from 'vitest';
import '../../../abilities/AbilityRegistry';
import { triggerAbilityEventFromRockBroken } from '../../../abilities/events/AbilityEventRuntime';
import { tileCentre } from '../../../abilities/tileAreaHelpers';
import { EventBus } from '../../../game/EventBus';
import type { Projectile } from '../../../game/projectiles/Projectile';
import { Unit } from '../../../game/units/Unit';
import { EARTH_NODE_CLAW_HURL, EARTH_TREE_ID } from '../../../../../researchTrees/trees/earth';
import { THROW_RANGE } from '../../throwNumbers';
import { THROW_ROCK_BASE_DAMAGE } from '../../0107_ThrowRock/0107Ability';
import { DiggingClawsAbility } from './0534Ability';

function unit(id: string, teamId: 'player' | 'enemy', x: number, y: number, ownerId = id): Unit {
    return new Unit({
        id, x, y, hp: 50, maxHp: 50, speed: 100, teamId, ownerId,
        characterId: 'player', name: id, abilities: [],
    });
}

function setup(researched: boolean, units: Unit[]) {
    const projectiles: Projectile[] = [];
    const engine = {
        gameTime: 0,
        roundNumber: 1,
        units,
        eventBus: new EventBus(),
        getUnit: (id: string) => units.find((u) => u.id === id),
        generateRandomInteger: (min: number) => min,
        getPlayerResearchNodes: (_owner: string, treeId: string) =>
            researched && treeId === EARTH_TREE_ID ? [EARTH_NODE_CLAW_HURL] : [],
        addEffect: () => {},
        addProjectile: (p: Projectile) => { projectiles.push(p); },
    };
    return { engine, projectiles };
}

const TILE = { col: 2, row: 2 };

describe('Hurling Claws (Digging Claws)', () => {
    it('throws an ordinary rock from the broken tile at the nearest enemy', () => {
        const centre = tileCentre(TILE);
        const caster = unit('hero', 'player', centre.x, centre.y, 'p1');
        const far = unit('far', 'enemy', centre.x + 150, centre.y);
        const near = unit('near', 'enemy', centre.x, centre.y + 60);
        const { engine, projectiles } = setup(true, [caster, far, near]);

        triggerAbilityEventFromRockBroken({ engine, caster, abilityId: DiggingClawsAbility.id, tiles: [TILE] });

        expect(projectiles).toHaveLength(1);
        const rock = projectiles[0]!;
        expect(rock.sourceAbilityId).toBe('throw_rock');
        expect(rock.sourceUnitId).toBe('hero');
        expect(rock.damage).toBe(THROW_ROCK_BASE_DAMAGE);
        expect(rock.x).toBeCloseTo(centre.x);
        expect(rock.y).toBeCloseTo(centre.y);
        // Aimed straight down at `near`.
        expect(rock.velocityX).toBeCloseTo(0);
        expect(rock.velocityY).toBeGreaterThan(0);
    });

    it('throws one rock per broken tile', () => {
        const centre = tileCentre(TILE);
        const caster = unit('hero', 'player', centre.x, centre.y, 'p1');
        const enemy = unit('e', 'enemy', centre.x + 80, centre.y);
        const { engine, projectiles } = setup(true, [caster, enemy]);

        triggerAbilityEventFromRockBroken({
            engine, caster, abilityId: DiggingClawsAbility.id, tiles: [TILE, { col: 3, row: 2 }],
        });

        expect(projectiles).toHaveLength(2);
    });

    it('throws nothing without the research, without an enemy in range, or at allies', () => {
        const centre = tileCentre(TILE);
        const caster = unit('hero', 'player', centre.x, centre.y, 'p1');
        const enemy = unit('e', 'enemy', centre.x + 80, centre.y);
        const unresearched = setup(false, [caster, enemy]);
        triggerAbilityEventFromRockBroken({
            engine: unresearched.engine, caster, abilityId: DiggingClawsAbility.id, tiles: [TILE],
        });
        expect(unresearched.projectiles).toHaveLength(0);

        const outOfRange = unit('far', 'enemy', centre.x + THROW_RANGE + 40, centre.y);
        const ally = unit('ally', 'player', centre.x + 20, centre.y, 'p2');
        const noTarget = setup(true, [caster, outOfRange, ally]);
        triggerAbilityEventFromRockBroken({
            engine: noTarget.engine, caster, abilityId: DiggingClawsAbility.id, tiles: [TILE],
        });
        expect(noTarget.projectiles).toHaveLength(0);
    });

    it('says so in the tooltip only when researched, with whole-number damage', () => {
        const base = DiggingClawsAbility.getTooltipText(undefined).join('\n');
        expect(base).not.toMatch(/nearest enemy/);
        const researched = DiggingClawsAbility.getTooltipText({
            researchTrees: { [EARTH_TREE_ID]: [EARTH_NODE_CLAW_HURL] },
        }).join('\n');
        expect(researched).toMatch(/nearest enemy/);
    });
});
