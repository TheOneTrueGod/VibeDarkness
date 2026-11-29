import { describe, expect, it } from 'vitest';
import type { AbilityStatic } from '../../abilities/Ability';
import type { ActiveAbility } from '../types';
import { BUFF_PARTICLE_AURA_PRESETS, type BuffParticleAuraDef } from './buffParticleAura';
import { resolveCastParticleAura } from './castParticleAura';

const SWIFT_WINDUP = 0.4;

const auraAbility = {
    id: 'aura_cast',
    prefireTime: 0,
    activeParticleAura: BUFF_PARTICLE_AURA_PRESETS.breeze(),
} as unknown as AbilityStatic;

const swiftAbility = {
    id: 'swift_cast',
    prefireTime: SWIFT_WINDUP,
    windupMovement: 'swift',
} as unknown as AbilityStatic;

const heavyAbility = {
    id: 'heavy_cast',
    prefireTime: SWIFT_WINDUP,
    windupMovement: 'heavy',
} as unknown as AbilityStatic;

const ABILITIES = new Map([auraAbility, swiftAbility, heavyAbility].map((a) => [a.id, a]));
const lookup = (id: string): AbilityStatic | undefined => ABILITIES.get(id);

function casterCasting(...abilityIds: string[]) {
    return {
        activeAbilities: abilityIds.map((abilityId) => ({ abilityId, startTime: 0, targets: [] }) as unknown as ActiveAbility),
        localClockActive: false,
        localTime: 0,
    };
}

function resolveAt(gameTime: number, ...abilityIds: string[]): BuffParticleAuraDef | undefined {
    return resolveCastParticleAura(casterCasting(...abilityIds), { gameTime }, lookup);
}

describe('resolveCastParticleAura', () => {
    it("resolves the active ability's activeParticleAura", () => {
        expect(resolveAt(0.1, 'aura_cast')).toBe(auraAbility.activeParticleAura);
    });

    it('resolves the Swift look during a Swift windup', () => {
        expect(resolveAt(SWIFT_WINDUP / 2, 'swift_cast')).toEqual(BUFF_PARTICLE_AURA_PRESETS.swiftBreeze());
    });

    it('resolves nothing after the windup window, for a non-Swift windup, or when idle', () => {
        expect(resolveAt(SWIFT_WINDUP + 0.05, 'swift_cast')).toBeUndefined();
        expect(resolveAt(SWIFT_WINDUP / 2, 'heavy_cast')).toBeUndefined();
        expect(resolveAt(0.1)).toBeUndefined();
    });

    it("prefers an ability's own aura over the Swift look", () => {
        expect(resolveAt(SWIFT_WINDUP / 2, 'swift_cast', 'aura_cast')).toBe(auraAbility.activeParticleAura);
    });
});
