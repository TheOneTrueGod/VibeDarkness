/**
 * Effect definitions own how effects are drawn.
 * GameRenderer calls renderEffect to create/update effect visuals; the appropriate EffectDef does the drawing.
 */

import { Container, Graphics } from 'pixi.js';
import type { Effect } from '../effects/Effect';

import { ARC_SEGMENT_EFFECT_TYPE, arcSegmentEffectDef } from './arcSegmentEffects';
import { POLYGON_FADE_EFFECT_TYPE, polygonFadeEffectDef } from './polygonFadeEffects';
import { GROUND_SLAM_EFFECT_TYPE, groundSlamEffectDef } from './groundSlamEffects';
import { CHAIN_SWING_EFFECT_TYPE, chainSwingEffectDef } from './chainEffects';
import { BEAM_SEGMENT_EFFECT_TYPE, beamSegmentEffectDef } from './beamEffects';
import {
    LIGHTNING_BOLT_EFFECT_TYPE,
    STORM_SPARK_EFFECT_TYPE,
    lightningBoltEffectDef,
    stormSparkEffectDef,
} from './stormEffects';
import {
    EARTH_SPELL_CIRCLE_EFFECT_TYPE,
    STORM_SPELL_CIRCLE_EFFECT_TYPE,
    earthSpellCircleEffectDef,
    stormSpellCircleEffectDef,
} from './spellCircleEffects';
import { LAYERED_SPELL_CIRCLE_EFFECT_TYPE, layeredSpellCircleEffectDef } from './layeredSpellCircle';
import { IRON_REACH_EFFECT_TYPE, ironReachEffectDef } from './ironReachEffects';
import { JAILOR_EFFECT_DEFS } from './jailorEffects';
import { KING_EFFECT_DEFS } from './kingEffects';
import { SPEECH_EFFECT_DEFS } from './speechEffects';
import { grabConvergePuffEffectDef, unitFlashEffectDef } from './grabEffects';
import { alertMarkEffectDef } from './alertMarkEffects';
import { GRAB_CONVERGE_PUFF_EFFECT_TYPE, UNIT_FLASH_EFFECT_TYPE } from '../../crowdControl/grab/grabTypes';
export type { IEffectDef, IEffectRenderContext } from './types';
import type { IEffectDef, IEffectRenderContext } from './types';

// --- Sub-module imports ---
import { punchEffectDef, biteEffectDef, slashingSwordEffectDef, coneFlashEffectDef, collisionClashEffectDef, terrainImpactEffectDef } from './impactEffects';
import { bulletTrailEffectDef, slashTrailEffectDef } from './trailEffects';
import { afterimageEffectDef, stackGhostEffectDef, nudgeArrowEffectDef } from './movementEffects';
import { stemWitherEffectDef } from './stemEffects';
import { lightStreamEffectDef } from './lightStreamEffects';
import { sparkFlightEffectDef } from './sparkFlightEffects';
import { SPARK_FLIGHT_EFFECT_TYPE } from '../effects/sparkFlight';
import { LIGHT_STREAM_EFFECT_TYPE } from '../effects/lightStream';
import { STEM_WITHER_EFFECT_TYPE } from '../tethers/tether';
import { explosionEffectDef } from './explosionEffects';
import { spriteAfterimageEffectDef } from './projectileAfterimageEffects';
import { SPRITE_AFTERIMAGE_EFFECT_TYPE } from '../projectiles/projectile_defs/spriteAfterimage';
import { lightConeBurstEffectDef, LIGHT_CONE_BURST_EFFECT_TYPE } from './lightConeEffects';
import { chargeUpEffectDef } from './chargeEffects';
import { casterChargeUpEffectDef, CASTER_CHARGE_UP_EFFECT_TYPE } from './casterChargeUpEffect';
import { pulseEffectDef, howlShockwaveEffectDef, critShockwaveEffectDef, enrageBurstEffectDef, liftColumnEffectDef } from './aoeEffects';
import { GRAVITY_LOCUS_FIELD_EFFECT_TYPE, gravityLocusFieldEffectDef } from './gravityLocusField';
import {
    darkCreatureIconDeathEffectDef,
    deathRemnantEffectDef,
    storyHomingParticleEffectDef,
    particleImageEffectDef,
} from './deathEffects';
import { damageNumberEffectDef, floatingTextEffectDef, resistedDamageNumberEffectDef } from './textEffects';
import { corruptionOrbEffectDef, torchProjectileEffectDef } from './corruptionEffects';
import { lanterniteConstParticleEffectDef, auraPulseEffectDef } from './lanterniteEffects';
import {
    daylightSearEffectDef,
    DAYLIGHT_SEAR_EFFECT_TYPE,
    lightWaveEffectDef,
    LIGHT_WAVE_EFFECT_TYPE,
} from './dayLightEffects';
import { darknessRuptureEffectDef, DARKNESS_RUPTURE_EFFECT_TYPE } from './darknessRuptureEffects';
import { brambleExplosionEffectDef } from './brambleEffects';
import { spriteEffectDef } from './spriteEffectDefs';
import {
    coneCollapseEffectDef,
    tetherRibbonEffectDef,
    flingTrailEffectDef,
    CONE_COLLAPSE_EFFECT_TYPE,
    TETHER_RIBBON_EFFECT_TYPE,
    FLING_TRAIL_EFFECT_TYPE,
} from './collapseEffects';
import {
    bloodMistBurstEffectDef,
    bloodMistImpactEffectDef,
    bloodConeFlashEffectDef,
    BLOOD_MIST_BURST_EFFECT_TYPE,
    BLOOD_MIST_IMPACT_EFFECT_TYPE,
    BLOOD_CONE_FLASH_EFFECT_TYPE,
} from './bloodMageEffects';
import { CLAW_SLASH_EFFECT_TYPE, clawSlashEffectDef } from './clawSlashEffects';
import { tempoOrbEffectDef, tempoSpeedLineEffectDef } from './tempoAuraEffects';
import { moteEffectDef } from './moteEffects';
import { spiritSlashEffectDef } from './spiritSlashEffects';
import { linkedAreaFieldEffectDef } from './linkedAreaEffects';
import { LINKED_AREA_FIELD_EFFECT_TYPE } from '../effects/linkedAreaField';
import { SPIRIT_SLASH_EFFECT_TYPE } from '../effects/slashTrail';
import { MOTE_EFFECT_TYPE } from '../effects/motes';
import { commandCueEffectDef, commandSpellCircleEffectDef, COMMAND_SPELL_CIRCLE_EFFECT_TYPE } from './commandEffects';
import { moteRingSpellCircleEffectDef, MOTE_RING_SPELL_CIRCLE_EFFECT_TYPE } from './moteRingSpellCircle';
import { gravitySpellCircleEffectDef, GRAVITY_SPELL_CIRCLE_EFFECT_TYPE } from './gravitySpellCircle';
import { lensedOrbSpecksEffectDef, LENSED_ORB_SPECKS_EFFECT_TYPE } from './lensedOrbSpecks';
import { spikesRiseEffectDef } from './spikesRiseEffects';
import { SPIKES_RISE_EFFECT_TYPE } from '../effects/spikesRise';
import { particleWaveEffectDef } from './particleWaveEffects';
import { PARTICLE_WAVE_EFFECT_TYPE } from '../effects/particleWave';
import { speckEffectDef } from './speckEffects';
import { SPECK_EFFECT_TYPE } from '../effects/specks';
import { breezeLineEffectDef } from './breezeLineEffects';
import { BREEZE_LINE_EFFECT_TYPE } from '../effects/breezeLines';
import { windCutEffectDef, windScatterEffectDef } from './windCutEffects';
import { WIND_CUT_EFFECT_TYPE, WIND_SCATTER_EFFECT_TYPE } from '../effects/windCut';
import { absorbParticleEffectDef } from './absorbBurstEffects';
import { ABSORB_PARTICLE_EFFECT_TYPE } from '../effects/absorbBurst';
import { homingIconEffectDef } from './homingIconEffects';
import { HOMING_ICON_EFFECT_TYPE } from '../effects/homingIcons';
import { COMMAND_CUE_EFFECT_TYPE } from '../effects/commandCue';
import { TEMPO_ORB_EFFECT_TYPE, TEMPO_SPEED_LINE_EFFECT_TYPE } from '../effects/buffParticleAura';
import {
    weaponDiscardArcEffectDef,
    weaponOrbitEffectDef,
    weaponWhirlEffectDef,
    WEAPON_DISCARD_ARC_EFFECT_TYPE,
    WEAPON_ORBIT_EFFECT_TYPE,
    WEAPON_WHIRL_EFFECT_TYPE,
} from './weaponEffects';
import {
    BOARD_DUST_EFFECT_TYPE,
    BOARD_IMPACT_EFFECT_TYPE,
    BOARD_LEAP_ARC_EFFECT_TYPE,
    BOARD_MOVE_LINE_EFFECT_TYPE,
    BOARD_SPARK_EFFECT_TYPE,
    BOARD_SQUARE_GLOW_EFFECT_TYPE,
    boardDustEffectDef,
    boardImpactEffectDef,
    boardLeapArcEffectDef,
    boardMoveLineEffectDef,
    boardSparkEffectDef,
    boardSquareGlowEffectDef,
} from './boardPieceEffects';
import { SHOUT_EFFECT_TYPE, shoutEffectDef } from './shoutEffects';
import { CONVERGING_COPIES_EFFECT_TYPE } from '../effects/convergingCopies';
import { convergingCopiesEffectDef } from './convergingCopiesEffects';
import { ECHO_FIGURE_EFFECT_TYPE, ECHO_LINE_EFFECT_TYPE, echoFigureEffectDef, echoLineEffectDef } from './echoEffects';

/** Default effect: expanding ring that fades out. */
const defaultEffectDef: IEffectDef = {
    createVisual(_effect: Effect, _context: IEffectRenderContext): Graphics {
        return new Graphics();
    },
    updateVisual(visual: Container, effect: Effect, _context: IEffectRenderContext): void {
        const g = visual as Graphics;
        g.clear();
        const alpha = 1 - effect.progress;
        const radius = 10 + effect.progress * 30;
        g.circle(0, 0, radius);
        g.stroke({ color: 0xffd700, width: 2, alpha });
    },
};

export const effectDefRegistry: Record<string, IEffectDef> = {
    default: defaultEffectDef,
    Afterimage: afterimageEffectDef,
    StackGhost: stackGhostEffectDef,
    [STEM_WITHER_EFFECT_TYPE]: stemWitherEffectDef,
    [LIGHT_STREAM_EFFECT_TYPE]: lightStreamEffectDef,
    [SPARK_FLIGHT_EFFECT_TYPE]: sparkFlightEffectDef,
    [SPRITE_AFTERIMAGE_EFFECT_TYPE]: spriteAfterimageEffectDef,
    punch: punchEffectDef,
    ConeFlash: coneFlashEffectDef,
    Pulse: pulseEffectDef,
    HowlShockwave: howlShockwaveEffectDef,
    AlertMark: alertMarkEffectDef,
    CritShockwave: critShockwaveEffectDef,
    EnrageBurst: enrageBurstEffectDef,
    ChargeUpEffect: chargeUpEffectDef,
    [CASTER_CHARGE_UP_EFFECT_TYPE]: casterChargeUpEffectDef,
    DeathRemnant: deathRemnantEffectDef,
    DarkCreatureIconDeath: darkCreatureIconDeathEffectDef,
    StoryHomingParticle: storyHomingParticleEffectDef,
    bite: biteEffectDef,
    CorruptionOrb: corruptionOrbEffectDef,
    TorchProjectile: torchProjectileEffectDef,
    ParticleImage: particleImageEffectDef,
    RockChipParticle: particleImageEffectDef,
    BulletTrail: bulletTrailEffectDef,
    SlashingSword: slashingSwordEffectDef,
    SlashTrail: slashTrailEffectDef,
    Explosion: explosionEffectDef,
    [LIGHT_CONE_BURST_EFFECT_TYPE]: lightConeBurstEffectDef,
    DamageNumber: damageNumberEffectDef,
    ResistedDamageNumber: resistedDamageNumberEffectDef,
    FloatingText: floatingTextEffectDef,
    LanterniteConstParticle: lanterniteConstParticleEffectDef,
    AuraPulse: auraPulseEffectDef,
    [DAYLIGHT_SEAR_EFFECT_TYPE]: daylightSearEffectDef,
    [LIGHT_WAVE_EFFECT_TYPE]: lightWaveEffectDef,
    [DARKNESS_RUPTURE_EFFECT_TYPE]: darknessRuptureEffectDef,
    BrambleExplosion: brambleExplosionEffectDef,
    SpriteEffect: spriteEffectDef,
    [GRAVITY_LOCUS_FIELD_EFFECT_TYPE]: gravityLocusFieldEffectDef,
    NudgeArrow: nudgeArrowEffectDef,
    CollisionClash: collisionClashEffectDef,
    TerrainImpact: terrainImpactEffectDef,
    LiftColumn: liftColumnEffectDef,
    [CONE_COLLAPSE_EFFECT_TYPE]: coneCollapseEffectDef,
    [TETHER_RIBBON_EFFECT_TYPE]: tetherRibbonEffectDef,
    [FLING_TRAIL_EFFECT_TYPE]: flingTrailEffectDef,
    [BLOOD_MIST_BURST_EFFECT_TYPE]: bloodMistBurstEffectDef,
    [BLOOD_MIST_IMPACT_EFFECT_TYPE]: bloodMistImpactEffectDef,
    [BLOOD_CONE_FLASH_EFFECT_TYPE]: bloodConeFlashEffectDef,
    [CLAW_SLASH_EFFECT_TYPE]: clawSlashEffectDef,
    [TEMPO_ORB_EFFECT_TYPE]: tempoOrbEffectDef,
    [TEMPO_SPEED_LINE_EFFECT_TYPE]: tempoSpeedLineEffectDef,
    [MOTE_EFFECT_TYPE]: moteEffectDef,
    [SPIRIT_SLASH_EFFECT_TYPE]: spiritSlashEffectDef,
    [LINKED_AREA_FIELD_EFFECT_TYPE]: linkedAreaFieldEffectDef,
    [COMMAND_SPELL_CIRCLE_EFFECT_TYPE]: commandSpellCircleEffectDef,
    [MOTE_RING_SPELL_CIRCLE_EFFECT_TYPE]: moteRingSpellCircleEffectDef,
    [GRAVITY_SPELL_CIRCLE_EFFECT_TYPE]: gravitySpellCircleEffectDef,
    [LENSED_ORB_SPECKS_EFFECT_TYPE]: lensedOrbSpecksEffectDef,
    [SPIKES_RISE_EFFECT_TYPE]: spikesRiseEffectDef,
    [PARTICLE_WAVE_EFFECT_TYPE]: particleWaveEffectDef,
    [SPECK_EFFECT_TYPE]: speckEffectDef,
    [COMMAND_CUE_EFFECT_TYPE]: commandCueEffectDef,
    [WEAPON_ORBIT_EFFECT_TYPE]: weaponOrbitEffectDef,
    [STORM_SPELL_CIRCLE_EFFECT_TYPE]: stormSpellCircleEffectDef,
    [EARTH_SPELL_CIRCLE_EFFECT_TYPE]: earthSpellCircleEffectDef,
    [LAYERED_SPELL_CIRCLE_EFFECT_TYPE]: layeredSpellCircleEffectDef,
    [WEAPON_DISCARD_ARC_EFFECT_TYPE]: weaponDiscardArcEffectDef,
    [WEAPON_WHIRL_EFFECT_TYPE]: weaponWhirlEffectDef,
    [ARC_SEGMENT_EFFECT_TYPE]: arcSegmentEffectDef,
    [POLYGON_FADE_EFFECT_TYPE]: polygonFadeEffectDef,
    [GROUND_SLAM_EFFECT_TYPE]: groundSlamEffectDef,
    [CHAIN_SWING_EFFECT_TYPE]: chainSwingEffectDef,
    [IRON_REACH_EFFECT_TYPE]: ironReachEffectDef,
    [BEAM_SEGMENT_EFFECT_TYPE]: beamSegmentEffectDef,
    [LIGHTNING_BOLT_EFFECT_TYPE]: lightningBoltEffectDef,
    [STORM_SPARK_EFFECT_TYPE]: stormSparkEffectDef,
    [GRAB_CONVERGE_PUFF_EFFECT_TYPE]: grabConvergePuffEffectDef,
    [UNIT_FLASH_EFFECT_TYPE]: unitFlashEffectDef,
    [BREEZE_LINE_EFFECT_TYPE]: breezeLineEffectDef,
    [WIND_CUT_EFFECT_TYPE]: windCutEffectDef,
    [WIND_SCATTER_EFFECT_TYPE]: windScatterEffectDef,
    [ABSORB_PARTICLE_EFFECT_TYPE]: absorbParticleEffectDef,
    [HOMING_ICON_EFFECT_TYPE]: homingIconEffectDef,
    [BOARD_SQUARE_GLOW_EFFECT_TYPE]: boardSquareGlowEffectDef,
    [BOARD_MOVE_LINE_EFFECT_TYPE]: boardMoveLineEffectDef,
    [BOARD_LEAP_ARC_EFFECT_TYPE]: boardLeapArcEffectDef,
    [BOARD_IMPACT_EFFECT_TYPE]: boardImpactEffectDef,
    [BOARD_SPARK_EFFECT_TYPE]: boardSparkEffectDef,
    [BOARD_DUST_EFFECT_TYPE]: boardDustEffectDef,
    [SHOUT_EFFECT_TYPE]: shoutEffectDef,
    [ECHO_FIGURE_EFFECT_TYPE]: echoFigureEffectDef,
    [ECHO_LINE_EFFECT_TYPE]: echoLineEffectDef,
    [CONVERGING_COPIES_EFFECT_TYPE]: convergingCopiesEffectDef,
    ...JAILOR_EFFECT_DEFS,
    ...KING_EFFECT_DEFS,
    ...SPEECH_EFFECT_DEFS,
};

/** Get the effect def for an effect type. Falls back to default. */
export function getEffectDef(effectType: string): IEffectDef {
    return effectDefRegistry[effectType] ?? defaultEffectDef;
}

/** Whether an effect type draws under units (see `IEffectDef.drawUnderUnits`). */
export function effectDrawsUnderUnits(effectType: string): boolean {
    return getEffectDef(effectType).drawUnderUnits === true;
}

/**
 * Create an effect visual. Uses the effect's effectType to look up the EffectDef and delegates drawing.
 */
export function createEffectVisual(effect: Effect, context: IEffectRenderContext): Container {
    const def = getEffectDef(effect.effectType);
    return def.createVisual(effect, context);
}

/**
 * Update an effect visual for the current frame. Call each frame from GameRenderer.
 */
export function updateEffectVisual(visual: Container, effect: Effect, context: IEffectRenderContext): void {
    const def = getEffectDef(effect.effectType);
    def.updateVisual(visual, effect, context);
}
