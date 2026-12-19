import { createLobbedOrbDef } from './lobbedOrbDef';

export const brambleSpikeDef = createLobbedOrbDef({
    bodyColor: 0x22c55e,
    coreColor: 0x86efac,
    rimColor: 0x166534,
});

/** The Husk's Disease Cloud glob: a small, half see-through bead of miasma green, breathing on wall time. */
export const HUSK_GLOB_PROJECTILE_TYPE = 'husk_glob';
export const huskGlobDef = createLobbedOrbDef({
    bodyColor: 0x7a9a48,
    coreColor: 0xc8d6a0,
    rimColor: 0x4a5f2c,
    alpha: 0.5,
    sizeScale: 0.4,
    pulse: { periodSec: 0.8, radiusPx: 1 },
});
