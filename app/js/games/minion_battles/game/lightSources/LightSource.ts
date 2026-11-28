/**
 * LightSource — A persistent in-game light emitter (e.g. a thrown torch on the ground).
 *
 * Distinct from the LightGrid computation input {@link GridLightInput}.
 * LightSources are serialized as part of game state and drive the LightGrid.
 */

import type { OverlapMethod } from '../LightGrid';
import type { TeamId } from '../teams';
import { DEFAULT_LIGHT_TYPE, resolveLightType, type LightType } from '../lighting/lightTypes';

export interface LightSourceDecay {
    roundCreated: number;
    initialLightAmount: number;
    initialRadius: number;
    roundsTotal: number;
    decayRate?: number;
    decayInterval?: number;
    lightDecayNextAtRound?: number;
    /** If true, skip linear fade — source holds full emission/radius until roundsTotal, then vanishes. */
    noDecay?: boolean;
    /**
     * Bright lights: emission lost at every round end, including the round the source was
     * created in. Radius holds; the source is removed when emission reaches 0.
     * Takes precedence over the roundsTotal fade.
     */
    roundStepDecay?: number;
    /**
     * Hold full emission for `holdSeconds` of world time from `startTime`, then fade it linearly to 0
     * over `fadeSeconds`, then remove the source. Radius holds. Driven by `processDecays` each tick;
     * takes precedence over every round-end decay.
     */
    holdThenFade?: LightHoldThenFade;
}

/** See {@link LightSourceDecay.holdThenFade}. Times are world (`gameTime`) seconds. */
export interface LightHoldThenFade {
    startTime: number;
    holdSeconds: number;
    fadeSeconds: number;
}

/**
 * Emission scale (0..1) of a hold-then-fade light `elapsed` world seconds after it started:
 * 1 through the hold, then linear down to 0 at the end of the fade.
 */
export function holdThenFadeScale(fade: LightHoldThenFade, gameTime: number): number {
    const intoFade = gameTime - fade.startTime - fade.holdSeconds;
    if (intoFade <= 0) return 1;
    if (fade.fadeSeconds <= 0) return 0;
    return Math.max(0, 1 - intoFade / fade.fadeSeconds);
}

export class LightSource {
    id: string;
    x: number;
    y: number;
    active: boolean = true;
    lightAmount: number;
    radius: number;
    color?: number;
    followUnitId?: string;
    /** Follow-lights only: goes out (inactive) when the followed unit is missing or dead. */
    extinguishWithFollowedUnit?: boolean;
    decay: LightSourceDecay;
    overlapMethod?: OverlapMethod;
    /** Typed light channel for positive emission. Defaults to FireLight. */
    lightType: LightType;
    /** Render-only multiplier on the marker's alpha (does not affect emitted light). Default 1. */
    visualAlphaScale?: number;
    /** Deployable ownership. Undefined = ownerless (story/environment light). */
    ownerUnitId?: string;
    ownerAbilityId?: string;
    teamId?: TeamId;

    constructor(config: {
        /**
         * Stable id. Omit for auto-allocation in {@link GameEngine.addLightSource}
         * via `allocateObjectId` (serialized `nextObjectId`) — never a module counter,
         * so ITS rollback / snapshot restore cannot leak ids into fingerprints.
         */
        id?: string;
        x: number;
        y: number;
        lightAmount: number;
        radius: number;
        color?: number;
        followUnitId?: string;
        extinguishWithFollowedUnit?: boolean;
        decay: LightSourceDecay;
        overlapMethod?: OverlapMethod;
        lightType?: LightType;
        visualAlphaScale?: number;
        ownerUnitId?: string;
        ownerAbilityId?: string;
        teamId?: TeamId;
    }) {
        this.id = config.id ?? '';
        this.x = config.x;
        this.y = config.y;
        this.lightAmount = config.lightAmount;
        this.radius = config.radius;
        this.color = config.color;
        this.followUnitId = config.followUnitId;
        this.extinguishWithFollowedUnit = config.extinguishWithFollowedUnit;
        this.decay = { ...config.decay };
        this.overlapMethod = config.overlapMethod;
        this.lightType = config.lightType ?? DEFAULT_LIGHT_TYPE;
        this.visualAlphaScale = config.visualAlphaScale;
        this.ownerUnitId = config.ownerUnitId;
        this.ownerAbilityId = config.ownerAbilityId;
        this.teamId = config.teamId;
    }

    toJSON(): Record<string, unknown> {
        return {
            id: this.id,
            x: this.x,
            y: this.y,
            active: this.active,
            lightAmount: this.lightAmount,
            radius: this.radius,
            lightType: this.lightType,
            ...(this.visualAlphaScale !== undefined ? { visualAlphaScale: this.visualAlphaScale } : {}),
            ...(this.color !== undefined ? { color: this.color } : {}),
            ...(this.followUnitId !== undefined ? { followUnitId: this.followUnitId } : {}),
            ...(this.extinguishWithFollowedUnit ? { extinguishWithFollowedUnit: true } : {}),
            ...(this.overlapMethod !== undefined ? { overlapMethod: this.overlapMethod } : {}),
            ...(this.ownerUnitId !== undefined ? { ownerUnitId: this.ownerUnitId } : {}),
            ...(this.ownerAbilityId !== undefined ? { ownerAbilityId: this.ownerAbilityId } : {}),
            ...(this.teamId !== undefined ? { teamId: this.teamId } : {}),
            decay: { ...this.decay },
        };
    }

    static fromJSON(data: Record<string, unknown>): LightSource {
        const ls = new LightSource({
            id: data.id as string,
            x: data.x as number,
            y: data.y as number,
            lightAmount: data.lightAmount as number,
            radius: data.radius as number,
            color: data.color as number | undefined,
            followUnitId: data.followUnitId as string | undefined,
            extinguishWithFollowedUnit: data.extinguishWithFollowedUnit as boolean | undefined,
            decay: data.decay as LightSourceDecay,
            overlapMethod: data.overlapMethod as OverlapMethod | undefined,
            lightType: resolveLightType(data.lightType),
            visualAlphaScale: data.visualAlphaScale as number | undefined,
            ownerUnitId: data.ownerUnitId as string | undefined,
            ownerAbilityId: data.ownerAbilityId as string | undefined,
            teamId: data.teamId as TeamId | undefined,
        });
        ls.active = data.active as boolean;
        return ls;
    }
}
