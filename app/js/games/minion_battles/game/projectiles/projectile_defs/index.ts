import type { IProjectileDef } from './types';
import { defaultProjectileDef } from './defaultProjectileDef';
import { chargedRockDef } from './chargedRockDef';
import { energyBlastDef, lightOrbDef, LIGHT_ORB_PROJECTILE_TYPE } from './glowOrbDef';
import { brambleSpikeDef, HUSK_GLOB_PROJECTILE_TYPE, huskGlobDef } from './brambleSpikeDef';
import { throwingKnifeDef } from './throwingKnifeDef';
import { torchDef } from './torchDef';
import { spriteProjectileDef } from './spriteProjectileDef';
import { bloodWaveDef } from './bloodWaveDef';
import { rockSpikeDef } from './rockSpikeDef';
import { foldedDeployableDef } from './foldedDeployableDef';
import { tetheredHookDef, TETHERED_HOOK_PROJECTILE_TYPE } from './tetheredHookDef';
import { arcBoltDef, ARC_BOLT_PROJECTILE_TYPE } from './arcBoltDef';
import { darkShardDef, DARK_SHARD_PROJECTILE_TYPE } from './darkShardDef';
import { burrowingDef, BURROWING_PROJECTILE_TYPE } from './burrowingDef';
import { singularityDef, SINGULARITY_PROJECTILE_TYPE } from './singularityDef';
import {
    windCrescentDef,
    windWhirlDef,
    WIND_CRESCENT_PROJECTILE_TYPE,
    WIND_WHIRL_PROJECTILE_TYPE,
} from './windBladeDef';
import { GREEN_THORN_PROJECTILE_TYPE, greenThornDef, thornDef, THORN_PROJECTILE_TYPE } from './thornDef';
import { ironBoltDef, IRON_BOLT_PROJECTILE_TYPE } from './ironBoltDef';
import {
    DEPLOYABLE_DELIVERY_PROJECTILE_TYPE,
    LEGACY_TURRET_DELIVERY_PROJECTILE_TYPE,
} from '../../fieldObjects/deployableDefs';

const registry: Record<string, IProjectileDef> = {
    default: defaultProjectileDef,
    charged_rock: chargedRockDef,
    energy_blast: energyBlastDef,
    [LIGHT_ORB_PROJECTILE_TYPE]: lightOrbDef,
    bramble_spike: brambleSpikeDef,
    [HUSK_GLOB_PROJECTILE_TYPE]: huskGlobDef,
    throwing_knife: throwingKnifeDef,
    torch: torchDef,
    sprite_projectile: spriteProjectileDef,
    blood_wave: bloodWaveDef,
    rock_spike: rockSpikeDef,
    [TETHERED_HOOK_PROJECTILE_TYPE]: tetheredHookDef,
    [ARC_BOLT_PROJECTILE_TYPE]: arcBoltDef,
    [DARK_SHARD_PROJECTILE_TYPE]: darkShardDef,
    [BURROWING_PROJECTILE_TYPE]: burrowingDef,
    [SINGULARITY_PROJECTILE_TYPE]: singularityDef,
    [WIND_CRESCENT_PROJECTILE_TYPE]: windCrescentDef,
    [WIND_WHIRL_PROJECTILE_TYPE]: windWhirlDef,
    [THORN_PROJECTILE_TYPE]: thornDef,
    [GREEN_THORN_PROJECTILE_TYPE]: greenThornDef,
    [IRON_BOLT_PROJECTILE_TYPE]: ironBoltDef,
    [DEPLOYABLE_DELIVERY_PROJECTILE_TYPE]: foldedDeployableDef,
    [LEGACY_TURRET_DELIVERY_PROJECTILE_TYPE]: foldedDeployableDef,
};

export function getProjectileDef(type: string): IProjectileDef {
    return registry[type] ?? defaultProjectileDef;
}

export type { IProjectileDef, SpriteProjectileConfig, DirectionBlobDef, SpriteFramesDef, TrailDef, AnimationDef } from './types';
