import { describe, it, expect } from 'vitest';
import '../../../game/GameEngine';
import { AbilityPhase } from '../../../abilities/abilityTimings';
import { CHARGE_TRACKING_INTERVAL_ID } from '../../../abilities/templates/ChargeAttack';
import { SNAP_BITE_GAPE_SEC } from '../gardenHeartConstants';
import { SnapBiteAbility_1610 } from './1610Ability';

describe('Snap Bite', () => {
    it('tracks for the first half of its gape, then its aim locks on the ground for the rest', () => {
        const windup = SnapBiteAbility_1610.abilityTimings
            .filter((t) => t.abilityPhase === AbilityPhase.Windup)
            .map(({ id, start, end, tags }) => ({ id, start, end, tracking: tags?.includes('tracking') ?? false }));
        expect(windup).toEqual([
            { id: CHARGE_TRACKING_INTERVAL_ID, start: 0, end: SNAP_BITE_GAPE_SEC / 2, tracking: true },
            { id: 'windup', start: SNAP_BITE_GAPE_SEC / 2, end: SNAP_BITE_GAPE_SEC, tracking: false },
        ]);
    });
});
