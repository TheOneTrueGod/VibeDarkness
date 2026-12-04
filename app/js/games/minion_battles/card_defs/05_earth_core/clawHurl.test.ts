import { describe, expect, it } from 'vitest';
import '../../abilities/AbilityRegistry';
import { ClawAbility, CLAW_DURATION } from '../0111_Claw/0111Ability';
import { DiggingClawsAbility } from './0534_DiggingClaws/0534Ability';
import { isAbilityTimingInterval, type AbilityTimingEntry, type AbilityTimingInterval } from '../../abilities/abilityTimings';
import { CLAW_HURL_AT, CLAW_HURL_LABEL, clawHurlDashEnd } from './clawHurl';
import { FIXED_DT } from '../../game/gameConstants';
import { EARTH_NODE_CLAW_HURL, EARTH_TREE_ID } from '../../../../researchTrees/trees/earth';
import type { Projectile } from '../../game/projectiles/Projectile';
import type { Unit } from '../../game/units/Unit';
import type { CastBehaviourSetupContext } from '../../abilities/castBehaviourTypes';

const RESEARCHED = { researchTrees: { [EARTH_TREE_ID]: [EARTH_NODE_CLAW_HURL] } };

function intervals(entries: readonly AbilityTimingEntry[]): AbilityTimingInterval[] {
    return entries.filter(isAbilityTimingInterval);
}

describe('Hurling Claws', () => {
    it('leaves Bone Claws as one dash when the node is absent', () => {
        const timings = intervals(ClawAbility.getAbilityTimings!(undefined, undefined));
        expect(timings.map((entry) => entry.id)).toEqual(intervals(ClawAbility.abilityTimings).map((entry) => entry.id));
        expect(timings.some((entry) => entry.id === 'hurl')).toBe(false);
    });

    it('aims a charged rock halfway through Bone Claws, then finishes the dash and the cooldown', () => {
        const list = intervals(ClawAbility.getAbilityTimings!(undefined, RESEARCHED));
        const dash = list.find((entry) => entry.id === 'dash')!;
        const hurl = list.find((entry) => entry.id === 'hurl')!;
        const dashOn = list.find((entry) => entry.id === 'dashOn')!;
        const cooldown = list.find((entry) => entry.id === 'cooldown')!;
        const baseCooldown = intervals(ClawAbility.abilityTimings).find((entry) => entry.id === 'cooldown')!;
        const mid = CLAW_DURATION * CLAW_HURL_AT;

        expect(dash.start).toBe(0);
        expect(dash.end).toBe(mid);
        expect(dash.tags).toContain('iframe');
        expect(hurl.start).toBe(mid);
        expect(hurl.end).toBeCloseTo(mid + FIXED_DT);
        expect(hurl.targetDef).toMatchObject({ kind: 'select', label: CLAW_HURL_LABEL, allowMiss: true });
        expect(dashOn.start).toBeCloseTo(mid + FIXED_DT);
        expect(dashOn.end).toBeCloseTo(clawHurlDashEnd(CLAW_DURATION));
        expect(dashOn.castBehaviours?.[0]?.targetIndex).toBe(1);
        expect(cooldown.start).toBeCloseTo(dashOn.end);
        expect(cooldown.end - cooldown.start).toBeCloseTo(baseCooldown.end - baseCooldown.start);

        const added: Projectile[] = [];
        const aim = { type: 'pixel' as const, position: { x: 200, y: 80 } };
        const ctx: CastBehaviourSetupContext = {
            caster: { id: 'c', x: 40, y: 80, teamId: 'player' } as Unit,
            abilityId: '0111',
            target: aim,
            allTargets: [aim],
            castPayload: {},
            behaviourPayload: undefined,
            setBehaviourPayload: () => {},
            engine: {
                addProjectile: (projectile: Projectile) => { added.push(projectile); },
                generateRandomInteger: () => 0,
            } as never,
            windowSeconds: FIXED_DT,
        };
        dashOn.castBehaviours![0]!.behaviour.onSetup!(ctx);
        expect(added).toHaveLength(1);
        expect(added[0]!.sourceAbilityId).toBe('throw_charged_rock');
        expect(added[0]!.projectileType).toBe('charged_rock');
        expect(added[0]!.x).toBe(40);
        expect(added[0]!.y).toBe(80);
    });

    it('inserts the same throw into Digging Claws and keeps the wall-cancel on the second half', () => {
        const plain = intervals(DiggingClawsAbility.getAbilityTimings!(undefined, undefined));
        expect(plain.some((entry) => entry.id === 'hurl')).toBe(false);

        const list = intervals(DiggingClawsAbility.getAbilityTimings!(undefined, RESEARCHED));
        const dashOn = list.find((entry) => entry.id === 'dashOn')!;
        const linger = list.find((entry) => entry.id === 'dashEnd')!;
        expect(list.some((entry) => entry.id === 'hurl')).toBe(true);
        expect(dashOn.conditionalCancel).toBeDefined();
        expect(linger.start).toBeCloseTo(dashOn.end);
        expect(linger.end).toBeCloseTo(dashOn.end + FIXED_DT);
    });
});
