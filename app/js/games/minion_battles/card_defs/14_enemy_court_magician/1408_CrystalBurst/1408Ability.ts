/**
 * Crystal Burst - one dark crystal's own Shard Nova (1402): the same crown of spokes over the same windup, then a
 * single ring of slow dark shards. Where Shard Nova commands every crystal on the map, this lets one act alone. Never
 * chosen by AI: whatever commands the crystal casts it (`grantAbilityUses`, then `executeUnitAbility` with no targets).
 */

import type {
    AbilityStatic,
    ActivePreviewEngineContext,
    AttackBlockedInfo,
    IAbilityPreviewGraphics,
} from '../../../abilities/Ability';
import { AbilityPhase } from '../../../abilities/abilityTimings';
import { defineAbility } from '../../../abilities/defineAbility';
import { CastBehaviours } from '../../../abilities/CastBehaviours';
import type { CastBehaviourTickContext } from '../../../abilities/castBehaviourTypes';
import type { TargetDef } from '../../../abilities/targeting';
import type { AbilityEngineContext } from '../../../abilities/AbilityEngineContext';
import type { ProjectileRingSpec } from '../../../abilities/projectileRing';
import { deactivateProjectileOnBlock } from '../../../abilities/effectHelpers';
import type { ActiveAbility, ResolvedTarget } from '../../../game/types';
import type { Unit } from '../../../game/units/Unit';
import { getBoundMaster } from '../../../game/units/boundUnits';
import { getCastElapsedAt } from '../../../game/time/actorClock';
import type { CardDef } from '../../types';
import {
    burstShardRing,
    drawShardSpokes,
    SHARD_NOVA_DAMAGE,
    SHARD_NOVA_RING_COUNT,
    SHARD_NOVA_ROCK_HITS_TO_BREAK,
    SHARD_NOVA_WINDUP_SEC,
    shardNovaRingCount,
} from '../1402_ShardNova/1402Ability';
import { CRYSTAL_BURST_ABILITY_ID } from '../courtMagicianConstants';
import IMAGE from './crystalBurst.svg?raw';

export const CRYSTAL_BURST_WINDUP_SEC = SHARD_NOVA_WINDUP_SEC;
const FIRE_END = CRYSTAL_BURST_WINDUP_SEC + 1 / 60;
const COOLDOWN_END = FIRE_END + 0.6;

export interface CrystalBurstPayload {
    /** Direction of the ring's first shard (radians), fixed at cast start so the spokes show where shards will fly. */
    rotation: number;
    /** Shards in the ring: more while the crystal's master is enraged. */
    count?: number;
}

function rotationOf(castPayload: unknown): number {
    const rotation = (castPayload as Partial<CrystalBurstPayload> | null | undefined)?.rotation;
    return typeof rotation === 'number' ? rotation : 0;
}

function ringOf(crystal: Unit, castPayload: unknown): ProjectileRingSpec {
    const count = (castPayload as Partial<CrystalBurstPayload> | null | undefined)?.count;
    return { count: count ?? shardNovaRingCount(crystal), rotation: rotationOf(castPayload) };
}

function burst(ctx: CastBehaviourTickContext): void {
    burstShardRing(
        ctx.engine,
        ctx.caster,
        ctx.caster,
        ringOf(ctx.caster, ctx.castPayload),
        CRYSTAL_BURST_ABILITY_ID,
    );
}

const _base: AbilityStatic = defineAbility({
    id: CRYSTAL_BURST_ABILITY_ID,
    name: 'Crystal Burst',
    image: IMAGE,
    resourceCost: null,
    rechargeTurns: 1,
    maxUses: 1,
    prefireTime: CRYSTAL_BURST_WINDUP_SEC,
    windupMovement: 'stopped',
    abilityTimings: [
        { id: 'gather', start: 0, end: CRYSTAL_BURST_WINDUP_SEC, abilityPhase: AbilityPhase.Windup },
        {
            id: 'burst',
            start: CRYSTAL_BURST_WINDUP_SEC,
            end: FIRE_END,
            abilityPhase: AbilityPhase.Active,
            doNotRefund: true,
            castBehaviours: [{ timingStart: 'start', behaviour: CastBehaviours.Instant(burst) }],
        },
        { id: 'cooldown', start: FIRE_END, end: COOLDOWN_END, abilityPhase: AbilityPhase.Cooldown },
    ],
    targets: [] as TargetDef[],
    // Cast only by whatever commands the crystal, never by ability picking.
    aiSettings: { minRange: 0, maxRange: 0, ninjutsu: { ignore: true }, canUse: () => false },
    getRange: () => ({ minRange: 0, maxRange: 0 }),
    getDamage: () => SHARD_NOVA_DAMAGE,
    getTooltipText(): string[] {
        return [
            `Burst into a ring of ${SHARD_NOVA_RING_COUNT} slow dark shards, {${SHARD_NOVA_DAMAGE}} damage each`,
            `Shards stop on rock and chip it (${SHARD_NOVA_ROCK_HITS_TO_BREAK} shards break a rock)`,
        ];
    },
});

export const CrystalBurstAbility_1408: AbilityStatic = {
    ..._base,

    beginActiveCast(engine: unknown, caster: Unit, _targets: ResolvedTarget[], active: ActiveAbility): void {
        // From the high bits of the draw: a crystal bursting on a steady beat would see the low bits repeat.
        const eng = engine as AbilityEngineContext;
        const draw = eng.generateRandomInteger(0, 0xffff);
        const payload: CrystalBurstPayload = {
            rotation: (draw / 0x10000) * Math.PI * 2,
            count: shardNovaRingCount(getBoundMaster(eng.units, caster) ?? caster),
        };
        active.castPayload = payload;
    },

    onAttackBlocked(_engine: unknown, _defender: Unit, attackInfo: AttackBlockedInfo): void {
        deactivateProjectileOnBlock(attackInfo);
    },

    renderActivePreview(
        gr: IAbilityPreviewGraphics,
        caster: Unit,
        active: ActiveAbility,
        gameTime: number,
        _engine?: ActivePreviewEngineContext,
    ): void {
        const elapsed = getCastElapsedAt(active, gameTime);
        if (elapsed < 0 || elapsed >= CRYSTAL_BURST_WINDUP_SEC) return;
        drawShardSpokes(gr, caster, ringOf(caster, active.castPayload), elapsed / CRYSTAL_BURST_WINDUP_SEC);
    },
};

export const CrystalBurstCard_1408: CardDef = { abilityId: CRYSTAL_BURST_ABILITY_ID };
