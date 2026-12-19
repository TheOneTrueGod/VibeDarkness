import { describe, expect, it, vi } from 'vitest';
import { getAbility } from '../../../abilities/AbilityRegistry';
import { getInteractiveTargetDefsFromTimings } from '../../../abilities/targeting';
import { isConfirmRadiusTargetDef, isSelectTargetDef } from '../../../abilities/timingTargetDef';
import { normalizeAbilityTimingsToIntervals, resolveAbilityTimingEntries } from '../../../abilities/abilityTimings';
import { findFinalMovePauseElapsed } from '../../../game/interaction/finalMovePause';
import {
    BRAMBLE_PATCH_DASH_DISTANCE,
    BRAMBLE_PATCH_DASH_SECONDS,
    BRAMBLE_PATCH_RADIUS,
    BRAMBLE_PATCH_SHAPE,
    BRAMBLE_PATCH_STRIKE_AT,
    BRAMBLE_PATCH_STRIKE_ID,
    bramblePatchShape,
} from '../0706_BramblePatch/0706Ability';
import { Unit } from '../../../game/units/Unit';
import { petStateOf } from '../../../game/units/components/petComponent';
import type { ActiveAbility, BattleOrder, ResolvedTarget } from '../../../game/types';
import { BRAMBLE_PATCH_CONFIRM_AT, BramblePatchCommandAbility_0707 } from './0707Ability';

function makeUnit(id: string, x: number, y: number, characterId: string): Unit {
    return new Unit({ id, x, y, hp: 100, maxHp: 100, speed: 100, teamId: 'player', ownerId: 'p1', characterId, name: id });
}

/** Owner + spirit on a stub engine; `cast(targets)` runs the card's cast start and returns the orders it queued. */
function spiritScene() {
    const owner = makeUnit('owner', 0, 0, 'hero');
    const spirit = makeUnit('spirit', 60, 0, 'dog');
    spirit.abilities.push(BRAMBLE_PATCH_STRIKE_ID);
    petStateOf(spirit).ownerUnitId = owner.id;
    petStateOf(spirit).defId = 'dog';
    const units = [owner, spirit];
    const queued: BattleOrder[] = [];
    const engine = {
        units,
        gameTick: 10,
        gameTime: 0,
        terrainManager: null,
        eventBus: { emit: vi.fn(), on: vi.fn(), off: vi.fn() },
        getUnit: (id: string) => units.find((u) => u.id === id),
        state: { orderMgr: { queueOrder: (_tick: number, order: BattleOrder) => { queued.push(order); } } },
    };
    const cast = (targets: ResolvedTarget[]) => {
        const active = { abilityId: BramblePatchCommandAbility_0707.id, startTime: 0, targets } as ActiveAbility;
        BramblePatchCommandAbility_0707.beginActiveCast!(engine, owner, targets, active);
        return { active, queued };
    };
    return { owner, spirit, cast };
}

describe('Bramble Patch command 0707', () => {
    it('picks the dash point round the spirit first, then pauses ITS with a tile confirm before the slam', () => {
        const ability = getAbility('0707');
        expect(ability).toBeDefined();
        const defs = getInteractiveTargetDefsFromTimings(ability!);
        expect(defs).toHaveLength(2);
        const dash = defs[0]!;
        expect(isSelectTargetDef(dash)).toBe(true);
        if (isSelectTargetDef(dash)) {
            expect(dash.anchorUnit).toBe('casterPet');
            expect(dash.maxRangeFromAnchor).toBe(BRAMBLE_PATCH_DASH_DISTANCE);
        }
        expect(isConfirmRadiusTargetDef(defs[1]!)).toBe(true);
        if (isConfirmRadiusTargetDef(defs[1]!)) {
            expect(defs[1].radius).toBe(BRAMBLE_PATCH_RADIUS);
            expect(defs[1].tileShape).toBe(BRAMBLE_PATCH_SHAPE);
            expect(defs[1].label).toBe('Confirm radius');
        }
        const confirmInterval = ability!.abilityTimings.find(
            (t) => 'id' in t && t.id === 'confirm',
        );
        expect(confirmInterval && 'start' in confirmInterval && confirmInterval.start).toBe(
            BRAMBLE_PATCH_CONFIRM_AT,
        );
        // The confirm opens after the dash, shortly before the slam.
        expect(BRAMBLE_PATCH_CONFIRM_AT).toBeGreaterThan(BRAMBLE_PATCH_DASH_SECONDS);
        expect(BRAMBLE_PATCH_CONFIRM_AT).toBeLessThan(BRAMBLE_PATCH_STRIKE_AT);
    });

    it('pauses for the final move after the slam lands', () => {
        const intervals = normalizeAbilityTimingsToIntervals(resolveAbilityTimingEntries(BramblePatchCommandAbility_0707));
        const p = findFinalMovePauseElapsed(intervals)!;
        expect(p).toBeGreaterThan(BRAMBLE_PATCH_STRIKE_AT);
    });

    it('sends the spirit the dash pick and previews the slam where the dash lands', () => {
        const s = spiritScene();
        const { active, queued } = s.cast([{ type: 'pixel', position: { x: 100, y: 30 } }]);
        expect(queued).toHaveLength(1);
        expect(queued[0]!.unitId).toBe('spirit');
        expect(queued[0]!.abilityId).toBe(BRAMBLE_PATCH_STRIKE_ID);
        expect(queued[0]!.targets).toEqual([{ type: 'pixel', position: { x: 100, y: 30 } }]);
        expect(active.castPayload).toMatchObject({ previewX: 100, previewY: 30, petUnitId: 'spirit' });
    });

    it('previews the slam at most a dash away from the spirit for a far pick', () => {
        const s = spiritScene();
        const { active } = s.cast([{ type: 'pixel', position: { x: 600, y: 0 } }]);
        expect(active.castPayload).toMatchObject({ previewX: 60 + BRAMBLE_PATCH_DASH_DISTANCE, previewY: 0 });
    });

    it('slams where the spirit stands without a pick', () => {
        const s = spiritScene();
        const { active, queued } = s.cast([]);
        expect(queued[0]!.targets).toEqual([]);
        expect(active.castPayload).toMatchObject({ previewX: 60, previewY: 0 });
    });

    it('uses pet abilitySource', () => {
        const ability = getAbility('0707');
        expect(ability?.abilitySource).toEqual({ type: 'pet', selector: 'nearest', requireFree: true });
    });

    it('recovers one use per roundCharge (not stamina)', () => {
        const ability = getAbility('0707');
        expect(ability?.recoveries).toEqual([
            { chargeType: 'roundCharge', chargesPerRecovery: 1, usesRecovered: 1 },
        ]);
    });

    it('confirms a 5x5 square when the owner has Overgrowth', () => {
        const ability = getAbility('0707')!;
        const owner = { abilityModifiers: { '0706': { tileAreaRadiusFlat: 1 } } } as unknown as Unit;
        const defs = getInteractiveTargetDefsFromTimings(ability, owner);
        expect(isConfirmRadiusTargetDef(defs[1]!) && defs[1].tileShape).toBe(bramblePatchShape(2));
        expect(bramblePatchShape(2)).toHaveLength(25);
        expect(BRAMBLE_PATCH_SHAPE).toHaveLength(9);
    });
});
