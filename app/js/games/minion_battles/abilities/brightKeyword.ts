import { LightSource } from '../game/lightSources/LightSource';
import type { AbilityEngineContext } from './AbilityEngineContext';
import type { LightType } from '../game/lighting/lightTypes';
import { DEFAULT_LIGHT_TYPE } from '../game/lighting/lightTypes';
import type { TeamId } from '../game/teams';
import { ROUND_DURATION } from '../game/gameConstants';

export type EngineWithLight = AbilityEngineContext & { addLightSource(ls: LightSource): void };

export interface BrightDef {
    lightAmount: number;
    radius: number;
}

/** Radius of every Bright light, in tiles. */
export const BRIGHT_RADIUS = 2;
/** How long a Bright light lasts in total, in rounds. */
export const BRIGHT_DURATION_ROUNDS = 2;
/** Share of the duration a Bright light holds full brightness before it fades out (the rest). */
export const BRIGHT_HOLD_FRACTION = 0.5;

/**
 * Bright N: a light of brightness N at radius {@link BRIGHT_RADIUS}. It holds full brightness for the
 * first half of {@link BRIGHT_DURATION_ROUNDS}, then fades smoothly to 0 over the second half and is
 * removed (`holdThenFade` decay, world time). Null for N below 1.
 */
export function getBrightDef(magnitude: number): BrightDef | null {
    if (!(magnitude >= 1)) return null;
    return { lightAmount: magnitude, radius: BRIGHT_RADIUS };
}

/** Seconds a Bright light holds full brightness, then seconds it takes to fade out. */
export function getBrightTiming(): { holdSeconds: number; fadeSeconds: number } {
    const total = BRIGHT_DURATION_ROUNDS * ROUND_DURATION;
    const holdSeconds = total * BRIGHT_HOLD_FRACTION;
    return { holdSeconds, fadeSeconds: total - holdSeconds };
}

/** Deployable ownership for a bright light. Omit for ownerless (story/environment) lights. */
export interface BrightLightOwner {
    unitId: string;
    abilityId?: string;
    teamId: TeamId;
}

export function spawnBrightLight(
    eng: EngineWithLight,
    x: number,
    y: number,
    magnitude: number,
    colorOrOpts?: number | { color?: number; lightType?: LightType; visualAlphaScale?: number },
    owner?: BrightLightOwner,
): void {
    const def = getBrightDef(magnitude);
    if (!def) return;
    const timing = getBrightTiming();
    const opts =
        typeof colorOrOpts === 'number'
            ? { color: colorOrOpts, lightType: DEFAULT_LIGHT_TYPE }
            : {
                  visualAlphaScale: colorOrOpts?.visualAlphaScale,
                  color: colorOrOpts?.color,
                  lightType: colorOrOpts?.lightType ?? DEFAULT_LIGHT_TYPE,
              };
    eng.addLightSource(new LightSource({
        x,
        y,
        lightAmount: def.lightAmount,
        radius: def.radius,
        visualAlphaScale: opts.visualAlphaScale,
        color: opts.color,
        lightType: opts.lightType,
        ownerUnitId: owner?.unitId,
        ownerAbilityId: owner?.abilityId,
        teamId: owner?.teamId,
        decay: {
            roundCreated: eng.roundNumber ?? 1,
            initialLightAmount: def.lightAmount,
            initialRadius: def.radius,
            // Informational; holdThenFade drives the fade and removal.
            roundsTotal: BRIGHT_DURATION_ROUNDS,
            holdThenFade: { startTime: eng.gameTime, ...timing },
        },
    }));
}
