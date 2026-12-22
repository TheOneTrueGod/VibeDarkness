import { describe, expect, it } from 'vitest';
// Registry first: it owns the module-load order for the ability <-> CastBehaviours import cycle.
import { getAbility } from '../../../abilities/AbilityRegistry';
import { LayHandsAbility } from './0806Ability';
import {
    LAY_HANDS_ABILITY_ID,
    LAY_HANDS_LIGHT_DAMAGE,
    LAY_HANDS_LUNGE_DISTANCE,
    LAY_HANDS_PUNCH_DAMAGE,
} from './0806Constants';
import { PunchNEWAbility } from '../../0120_PunchNEW/0120Ability';
import { LightSource } from '../../../game/lightSources/LightSource';
import { LightSourceManager } from '../../../game/lightSources/LightSourceManager';
import { DeployableRegistry } from '../../../game/deployables/DeployableRegistry';
import type { Deployable } from '../../../game/deployables/Deployable';
import type { Projectile } from '../../../game/projectiles/Projectile';
import type { Unit } from '../../../game/units/Unit';
import type { TeamId } from '../../../game/teams';
import { CELL_SIZE } from '../../../terrain/TerrainGrid';
import {
    LIGHT_LAY_HANDS_TIER,
    LIGHT_NODE_CORE,
    LIGHT_NODE_LAY_HANDS,
    LIGHT_TREE_ID,
    lightTree,
} from '../../../../../researchTrees/trees/light';

describe('Lay Hands ability', () => {
    it('is registered under its id, and the typed note id matches', () => {
        expect(LAY_HANDS_ABILITY_ID).toBe('0806');
        expect(getAbility(LAY_HANDS_ABILITY_ID)).toBe(LayHandsAbility);
    });

    it('triples the Punch lunge and keeps Punch damage and reach', () => {
        expect(LayHandsAbility.lunge?.distance).toBe(LAY_HANDS_LUNGE_DISTANCE);
        expect(LayHandsAbility.lunge?.distance).toBe(3 * (PunchNEWAbility.lunge?.distance ?? 0));
        expect(LAY_HANDS_PUNCH_DAMAGE).toBe(8);
    });

    it('adds the emitter lock (and the Light spell circle) at windup start and the light launch inside the strike window', () => {
        const timings = LayHandsAbility.abilityTimings as Array<{ id: string; castBehaviours?: unknown[] }>;
        expect(timings.find((t) => t.id === 'windup')?.castBehaviours).toHaveLength(2);
        expect(timings.find((t) => t.id === 'strike')?.castBehaviours).toHaveLength(3);
    });

    it('draws extra select-target preview for the locked emitter', () => {
        const timings = LayHandsAbility.abilityTimings as Array<{ id: string; targetDef?: { renderPreviewExtras?: unknown } }>;
        expect(typeof timings.find((t) => t.id === 'strike')?.targetDef?.renderPreviewExtras).toBe('function');
    });
});

describe('Lay Hands research node', () => {
    it('is a tier-12 Light Core follow-up that grants the Lay Hands card', () => {
        const node = lightTree.nodes.find((n) => n.id === LIGHT_NODE_LAY_HANDS);
        expect(node?.title).toBe('Lay Hands');
        expect(node?.tier).toBe(12);
        expect(LIGHT_LAY_HANDS_TIER).toBe(12);
        expect(node?.prereqNodeIds).toEqual([LIGHT_NODE_CORE]);
        expect(node?.effects).toEqual([{ type: 'addCard', cardId: LAY_HANDS_ABILITY_ID }]);
        expect(LIGHT_TREE_ID).toBe('light_core');
    });
});

describe('Lay Hands emitter selection (team-gated deployables)', () => {
    type Timing = { id: string; castBehaviours?: Array<{ behaviour: { onSetup?: (c: unknown) => void; onTick: (c: unknown) => void } }> };
    const timings = LayHandsAbility.abilityTimings as unknown as Timing[];
    const lockBehaviour = timings.find((t) => t.id === 'windup')!.castBehaviours![0].behaviour;
    const [, launch, consume] = timings.find((t) => t.id === 'strike')!.castBehaviours!;
    const throwLight = (ctx: unknown) => {
        launch.behaviour.onSetup!(ctx);
        consume.behaviour.onTick(ctx);
    };
    /** The clicked point: straight below the caster. */
    const AIM = { x: 0, y: 100 };

    function setup(sources: Array<[string, number, TeamId | undefined]>) {
        const mgr = new LightSourceManager({ getUnit: () => undefined } as never);
        for (const [id, x, teamId] of sources) {
            mgr.addLightSource(new LightSource({
                id,
                x,
                y: 0,
                lightAmount: 4,
                radius: 2,
                teamId,
                decay: { roundCreated: 0, initialLightAmount: 4, initialRadius: 2, roundsTotal: 1000 },
            }));
        }
        const registry = new DeployableRegistry();
        registry.registerProvider(mgr);
        let note: unknown;
        const caster = {
            x: 0,
            y: 0,
            teamId: 'player',
            get abilityNote() {
                return note;
            },
            setAbilityNote: (n: unknown) => {
                note = n;
            },
        } as unknown as Unit;
        const projectiles: Projectile[] = [];
        const engine = {
            addEffect: () => {},
            getUnit: () => undefined,
            addProjectile: (p: Projectile) => projectiles.push(p),
            findDeployables: (q: Parameters<DeployableRegistry['findDeployables']>[0]) => registry.findDeployables(q),
            consumeDeployable: (d: Pick<Deployable, 'id' | 'kind'>) => registry.consumeDeployable(d),
        };
        const target = { type: 'pixel', position: AIM };
        const ctx = { engine, caster, abilityId: LAY_HANDS_ABILITY_ID, target, allTargets: [target], isFirstTick: true };
        const active = (id: string) => mgr.lightSources.find((l) => l.id === id)!.active;
        return { ctx, active, projectiles, mgr, note: () => note as { abilityNote: { emitterId: string | null } } };
    }

    it('turns an own-team emitter inside the 5x5 into a projectile that flies from it at the clicked point', () => {
        const { ctx, active, note, projectiles } = setup([['mine', 2 * CELL_SIZE, 'player']]);
        lockBehaviour.onTick(ctx);
        expect(note().abilityNote.emitterId).toBe('mine');
        throwLight(ctx);
        expect(active('mine')).toBe(false);
        expect(projectiles).toHaveLength(1);
        const [light] = projectiles;
        expect(light).toMatchObject({ x: 2 * CELL_SIZE, y: 0, damage: LAY_HANDS_LIGHT_DAMAGE, sourceTeamId: 'player' });
        // Heading: from the light to the clicked point.
        const heading = Math.atan2(light.velocityY, light.velocityX);
        expect(heading).toBeCloseTo(Math.atan2(AIM.y, AIM.x - 2 * CELL_SIZE));
    });

    it('still throws from the frozen position when the locked light is gone by the impact', () => {
        const { ctx, projectiles, mgr } = setup([['mine', CELL_SIZE, 'player']]);
        lockBehaviour.onTick(ctx);
        mgr.lightSources[0].active = false;
        throwLight(ctx);
        expect(projectiles).toHaveLength(1);
        expect(projectiles[0]).toMatchObject({ x: CELL_SIZE, y: 0 });
    });

    it('ignores enemy-team and ownerless lights (even nearer ones) and does not throw them', () => {
        const { ctx, active, note, projectiles } = setup([
            ['enemy', 10, 'enemy'],
            ['ownerless', 20, undefined],
        ]);
        lockBehaviour.onTick(ctx);
        expect(note().abilityNote.emitterId).toBeNull();
        throwLight(ctx);
        expect(active('enemy')).toBe(true);
        expect(active('ownerless')).toBe(true);
        expect(projectiles).toHaveLength(0);
    });

    it('prefers a farther own-team emitter over a nearer enemy one; respects the 5x5 edge', () => {
        const { ctx, note } = setup([
            ['enemyNear', 10, 'enemy'],
            ['outside', 2 * CELL_SIZE + 1, 'player'],
            ['mineFar', 2 * CELL_SIZE, 'player'],
        ]);
        lockBehaviour.onTick(ctx);
        expect(note().abilityNote.emitterId).toBe('mineFar');
    });
});
