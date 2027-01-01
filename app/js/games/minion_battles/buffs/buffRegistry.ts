/**
 * Buff registry - maps buff type strings to deserializers.
 * Add new buff types here when creating them.
 */

import type { Buff } from './Buff';
import type { BuffSerialized } from './Buff';
import { StunnedBuff, STUNNED_BUFF_TYPE } from './StunnedBuff';
import { BleedBuff, BLEED_BUFF_TYPE } from './BleedBuff';
import { CantDieBuff, CANT_DIE_BUFF_TYPE } from './CantDieBuff';
import { ExposedBuff, EXPOSED_BUFF_TYPE } from './ExposedBuff';
import { DoubleDamageBuff, DOUBLE_DAMAGE_BUFF_TYPE } from './DoubleDamageBuff';
import { LightImbueBuff, LIGHT_IMBUE_BUFF_TYPE } from './LightImbueBuff';
import { StaggeredBuff, STAGGERED_BUFF_TYPE } from './StaggeredBuff';
import { LiftedBuff, LIFTED_BUFF_TYPE } from './LiftedBuff';
import { GravityLocusFieldBuff, GRAVITY_LOCUS_FIELD_BUFF_TYPE } from './GravityLocusFieldBuff';
import { ShieldBuff, SHIELD_BUFF_TYPE } from './ShieldBuff';
import { TimeDilationBuff, TIME_DILATION_BUFF_TYPE } from './TimeDilationBuff';
import { DamageLinkBuff, DAMAGE_LINK_BUFF_TYPE } from './DamageLinkBuff';
import { HpDrainBuff, HP_DRAIN_BUFF_TYPE } from './HpDrainBuff';
import { HIT_STOP_BUFF_TYPE } from './HitStopBuff';
import { HitPauseBuff, HIT_STUN_BUFF_TYPE, hitStopBuffFromJSON } from './hitPause';
import { MarkBuff, MARK_BUFF_TYPE } from './MarkBuff';
import { GrabbedBuff, GrabbingBuff } from './GrabBuffs';
import { GrabImmuneBuff } from './GrabImmuneBuff';
import { SummoningSicknessBuff, SUMMONING_SICKNESS_BUFF_TYPE } from './SummoningSicknessBuff';
import { ShadowlessBuff, SHADOWLESS_BUFF_TYPE } from './ShadowlessBuff';
import { GRABBED_BUFF_TYPE, GRABBING_BUFF_TYPE, GRAB_IMMUNE_BUFF_TYPE } from './grabBuffTypes';

type BuffDeserializer = (data: BuffSerialized) => Buff;

const registry: Record<string, BuffDeserializer> = {
    [STUNNED_BUFF_TYPE]: StunnedBuff.fromJSON as BuffDeserializer,
    [STAGGERED_BUFF_TYPE]: StaggeredBuff.fromJSON as BuffDeserializer,
    [BLEED_BUFF_TYPE]: BleedBuff.fromJSON as BuffDeserializer,
    [CANT_DIE_BUFF_TYPE]: CantDieBuff.fromJSON as BuffDeserializer,
    [EXPOSED_BUFF_TYPE]: ExposedBuff.fromSerialized as BuffDeserializer,
    [DOUBLE_DAMAGE_BUFF_TYPE]: DoubleDamageBuff.fromJSON as BuffDeserializer,
    [LIGHT_IMBUE_BUFF_TYPE]: LightImbueBuff.fromJSON as BuffDeserializer,
    [LIFTED_BUFF_TYPE]: LiftedBuff.fromSerialized as BuffDeserializer,
    [GRAVITY_LOCUS_FIELD_BUFF_TYPE]: GravityLocusFieldBuff.fromSerialized as BuffDeserializer,
    [SHIELD_BUFF_TYPE]: ShieldBuff.fromJSON as BuffDeserializer,
    [TIME_DILATION_BUFF_TYPE]: TimeDilationBuff.fromJSON as BuffDeserializer,
    [DAMAGE_LINK_BUFF_TYPE]: DamageLinkBuff.fromJSON as BuffDeserializer,
    [HP_DRAIN_BUFF_TYPE]: HpDrainBuff.fromJSON as BuffDeserializer,
    [HIT_STOP_BUFF_TYPE]: hitStopBuffFromJSON as BuffDeserializer,
    [HIT_STUN_BUFF_TYPE]: HitPauseBuff.fromJSON as BuffDeserializer,
    [MARK_BUFF_TYPE]: MarkBuff.fromSerialized as BuffDeserializer,
    [GRABBED_BUFF_TYPE]: GrabbedBuff.fromSerialized as BuffDeserializer,
    [GRABBING_BUFF_TYPE]: GrabbingBuff.fromSerialized as BuffDeserializer,
    [GRAB_IMMUNE_BUFF_TYPE]: GrabImmuneBuff.fromJSON as BuffDeserializer,
    [SUMMONING_SICKNESS_BUFF_TYPE]: SummoningSicknessBuff.fromJSON as BuffDeserializer,
    [SHADOWLESS_BUFF_TYPE]: ShadowlessBuff.fromJSON as BuffDeserializer,
};

/** Deserialize a buff from JSON. Returns the buff instance or throws if type unknown. */
export function buffFromJSON(data: BuffSerialized): Buff {
    const deserializer = registry[data._type];
    if (!deserializer) {
        throw new Error(`Unknown buff type: ${data._type}`);
    }
    return deserializer(data);
}
