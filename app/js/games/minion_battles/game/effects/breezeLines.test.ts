import { describe, expect, it } from 'vitest';
import { BUFF_PARTICLE_AURA_PRESETS, BuffRenderEmitterSystem, type BuffParticleAuraDef } from './buffParticleAura';
import { BREEZE_LINE_EFFECT_TYPE, BREEZE_LINE_PRESETS, createBreezeLine } from './breezeLines';
import { MOTE_EFFECT_TYPE, MOTE_PRESETS, moteRng } from './motes';
import { PROJECTILE_PARTICLE_TRAIL_PRESETS, ProjectileParticleTrailSystem } from './projectileParticleTrails';
import { getThemeById } from '../../themes/abilityTheme';
import type { Effect } from './Effect';
import type { Unit } from '../units/Unit';

function fakeUnit(): Unit {
    return {
        id: 'u1',
        x: 100,
        y: 100,
        radius: 20,
        active: true,
        movement: null,
        buffs: [],
        isAlive: () => true,
    } as unknown as Unit;
}

/** Runs one unit with `aura` for `frames` frames, moving it 3 px per frame when `moving`. */
function runAura(aura: BuffParticleAuraDef, frames: number, moving: boolean): Effect[] {
    const system = new BuffRenderEmitterSystem();
    const unit = fakeUnit();
    const out: Effect[] = [];
    for (let i = 0; i < frames; i++) {
        if (moving) unit.x += 3;
        system.update([unit], 1 / 60, (fx) => out.push(fx), undefined, () => aura);
    }
    return out;
}

describe('breeze lines', () => {
    it('uses the Winddancer theme colours', () => {
        const style = BREEZE_LINE_PRESETS.winddancer();
        expect(style.colors).toContain(getThemeById('winddancer').primaryNum);
    });

    it('createBreezeLine builds a BreezeLine effect that slides back opposite the heading', () => {
        const fx = createBreezeLine(50, 50, 0, BREEZE_LINE_PRESETS.winddancer(), moteRng(1));
        expect(fx.effectType).toBe(BREEZE_LINE_EFFECT_TYPE);
        expect(fx.x).toBeCloseTo(50);
        fx.renderUpdate(fx.duration * 0.9);
        expect(fx.x).toBeLessThan(50);
    });

    it('a breeze aura emits nothing for a still unit and some lines for a moving one', () => {
        const aura = BUFF_PARTICLE_AURA_PRESETS.breeze();
        expect(runAura(aura, 60, false)).toHaveLength(0);
        const moving = runAura(aura, 60, true);
        expect(moving.length).toBeGreaterThan(0);
        expect(moving.every((fx) => fx.effectType === BREEZE_LINE_EFFECT_TYPE)).toBe(true);
    });

    it('swiftBreeze emits fewer lines than breeze over the same motion', () => {
        const full = runAura(BUFF_PARTICLE_AURA_PRESETS.breeze(), 120, true).length;
        const swift = runAura(BUFF_PARTICLE_AURA_PRESETS.swiftBreeze(), 120, true).length;
        expect(swift).toBeGreaterThan(0);
        expect(swift).toBeLessThan(full);
    });
});

describe('projectile particle trails', () => {
    function fly(particleTrail: unknown): Effect[] {
        const system = new ProjectileParticleTrailSystem();
        const proj = { id: 'p1', active: true, x: 0, y: 0, particleTrail } as Parameters<ProjectileParticleTrailSystem['update']>[0][number];
        const out: Effect[] = [];
        for (let i = 0; i < 30; i++) {
            proj.x += 6;
            system.update([proj], 1 / 60, (fx) => out.push(fx));
        }
        return out;
    }

    it('a breeze trail sheds breeze lines', () => {
        const out = fly(PROJECTILE_PARTICLE_TRAIL_PRESETS.breeze());
        expect(out.length).toBeGreaterThan(0);
        expect(out.every((fx) => fx.effectType === BREEZE_LINE_EFFECT_TYPE)).toBe(true);
    });

    it('a frozen projectile sheds the same breeze lines, behind it and along its velocity', () => {
        const system = new ProjectileParticleTrailSystem();
        // Frozen at a pause plane: the same position every frame, velocity still pointing south-east.
        const proj = {
            id: 'p1', active: true, x: 100, y: 100, velocityX: 300, velocityY: 300,
            particleTrail: PROJECTILE_PARTICLE_TRAIL_PRESETS.breeze(),
        } as Parameters<ProjectileParticleTrailSystem['update']>[0][number];
        const out: Effect[] = [];
        for (let i = 0; i < 30; i++) system.update([proj], 1 / 60, (fx) => out.push(fx));

        expect(out.length).toBeGreaterThan(0);
        expect(out.every((fx) => fx.effectType === BREEZE_LINE_EFFECT_TYPE)).toBe(true);
        for (const fx of out) {
            const data = fx.effectData as { dirX: number; dirY: number };
            // Heading is the velocity's (createBreezeLine slides each line back, opposite it)...
            expect(data.dirX).toBeCloseTo(Math.SQRT1_2, 5);
            expect(data.dirY).toBeCloseTo(Math.SQRT1_2, 5);
            // ...and each line starts behind the blade, on the stretch it would have flown.
            expect((fx.x - proj.x) * data.dirX + (fx.y - proj.y) * data.dirY).toBeLessThanOrEqual(0);
        }
    });

    it('an old mote trail def (no kind) still emits motes', () => {
        const out = fly({ ratePerSec: 70, spec: MOTE_PRESETS.spiritTrail() });
        expect(out.length).toBeGreaterThan(0);
        expect(out.every((fx) => fx.effectType === MOTE_EFFECT_TYPE)).toBe(true);
    });
});
