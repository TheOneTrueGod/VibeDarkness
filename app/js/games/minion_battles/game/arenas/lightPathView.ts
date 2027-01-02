/** The moving lights of a battle (`directors/lightPath`): where they are and what they are doing. Read-only. */

import { CELL_SIZE } from '../../terrain/TerrainGrid';
import { getBattleVariable } from '../battleVariables';
import type { BattleRules } from '../battleRules';
import type { DirectorManager } from '../directors/DirectorManager';
import type { LightPathDirectorConfig, LightPathPhase, LightPathState } from '../directors/lightPath/lightPathDirector';
import { warningSeconds } from '../warningTime';

export interface LightPathView {
    id: string;
    look: LightPathDirectorConfig['look'];
    x: number;
    y: number;
    phase: LightPathPhase;
    /** 0 to 1 through the phase; 0 while it swings and once it has arrived. Once it is broken: how far its pieces have flown. */
    progress: number;
    /** How far its full light reaches. */
    radiusPx: number;
    /** Radians it has rolled, or hangs askew. */
    tilt: number;
    /** While it swings: where its chain hangs from. */
    hook: { x: number; y: number };
    /** The floor it is about to land on, during `warn` and `fall`. */
    crush: { x: number; y: number; radiusPx: number } | null;
    goalPips: { x: number; y: number; lit: number; of: number } | null;
}

const LIGHT_PATH_TYPE: LightPathDirectorConfig['type'] = 'lightPath';
/** Rolling on its rim: how far it goes for one radian of turn. */
const ROLL_PX_PER_RADIAN = 34;
/** So long its pieces fly. */
export const LIGHT_SHATTER_SEC = 0.9;
/** Hanging, it rocks this far to either side (radians), this fast. */
const ROCK = { angle: 0.12, speed: 9 };

function pointPx(point: { col: number; row: number }): { x: number; y: number } {
    return { x: point.col * CELL_SIZE, y: point.row * CELL_SIZE };
}

function progressOf(state: LightPathState, host: { battleRules?: BattleRules }): number {
    const { fall, roll } = state.config;
    const leg = roll[state.leg];
    const share = (seconds: number): number => (seconds > 0 ? Math.min(1, state.phaseSec / seconds) : 1);
    switch (state.phase) {
        case 'warn':
            return share(warningSeconds(host, fall.warnSec));
        case 'fall':
            return share(fall.fallSec);
        case 'wait':
            return share(fall.waitSec);
        case 'stuck':
            return share(leg?.waitSec ?? 0);
        case 'roll': {
            if (!leg) return 0;
            const to = pointPx(leg.to);
            const whole = Math.hypot(to.x - state.from.x, to.y - state.from.y);
            return whole > 0 ? Math.min(1, 1 - Math.hypot(to.x - state.x, to.y - state.y) / whole) : 1;
        }
        case 'shattered':
            return share(LIGHT_SHATTER_SEC);
        case 'swing':
        case 'arrived':
            return 0;
    }
}

function tiltOf(state: LightPathState): number {
    if (state.phase === 'swing' || state.phase === 'warn') return Math.sin(state.phaseSec * ROCK.speed) * ROCK.angle;
    return state.rolledPx / ROLL_PX_PER_RADIAN;
}

function viewOf(id: string, state: LightPathState, host: { battleRules?: BattleRules }): LightPathView {
    const { config, phase, x, y } = state;
    const { goalPips } = config;
    return {
        id,
        look: config.look,
        x,
        y,
        phase,
        progress: progressOf(state, host),
        radiusPx: config.light.radius * CELL_SIZE,
        tilt: tiltOf(state),
        hook: pointPx(config.swing.hook),
        crush: phase === 'warn' || phase === 'fall' ? { x, y, radiusPx: config.fall.crushRadiusPx } : null,
        goalPips:
            goalPips && (phase === 'shattered' || (phase === 'arrived' && !config.shatters))
                ? {
                      ...pointPx(goalPips.at),
                      lit: Math.max(0, Math.min(goalPips.of, Math.floor(getBattleVariable(host, goalPips.variable)))),
                      of: goalPips.of,
                  }
                : null,
    };
}

/** Every light path of the battle, in the order the mission lists them. `host` is the engine or any engine context. */
export function getLightPaths(host: unknown): LightPathView[] {
    const engine = host as { directorManager?: DirectorManager; battleRules?: BattleRules } | null | undefined;
    const instances = engine?.directorManager?.list() ?? [];
    return instances
        .filter((inst) => inst.type === LIGHT_PATH_TYPE && inst.def)
        .map((inst) => viewOf(inst.id, inst.state as LightPathState, engine!));
}
