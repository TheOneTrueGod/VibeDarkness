/**
 * TimeStopWindow: stop time for the length of the behaviour's window (`engine.startTimeStop`, see
 * `game/time/AGENTS.md`), by default with the caster exempt so it keeps casting while everything else freezes.
 * The stop starts when the window opens and ends on the window's last tick, or when the cast is interrupted.
 *
 * The stop's own duration is the window plus a small margin: it is only the safety net for a cast that vanishes
 * without an interrupt (the caster died). The window normally ends it. Its id is kept in the behaviour payload
 * (plain JSON), so a snapshot restored mid-window still ends the right stop.
 *
 * A window can only cover one timing interval; to stop time across several, put it on an overlay interval that
 * spans them (listed last, so the phases shown are the others').
 */

import type { ActionTitleEvent } from '../../game/EventBus';
import type { StartTimeStopSpec, TimeStop } from '../../game/time/TimeManager';
import type { FrozenHitPolicy } from '../../game/time/timeConstants';
import type { AbilityEngineContext } from '../AbilityEngineContext';
import type {
    CastBehaviour,
    CastBehaviourBaseContext,
    CastBehaviourInterruptContext,
    CastBehaviourSetupContext,
    CastBehaviourTickContext,
} from '../castBehaviourTypes';

/** Default tick-seconds added to a stop's own duration past the window (a safety net; the window ends it). */
export const TIME_STOP_WINDOW_MARGIN_SEC = 0.25;

export interface TimeStopWindowConfig {
    /** The caster keeps acting through its own stop. Default true. */
    exemptCaster?: boolean;
    /** More units that keep acting (e.g. the caster's summons), read when the window opens. */
    exemptUnitIds?: (ctx: CastBehaviourBaseContext) => readonly string[];
    /** Tick-seconds past the window the stop lasts if nothing ends it. Default {@link TIME_STOP_WINDOW_MARGIN_SEC}. */
    marginSec?: number;
    /** The stop's frozen-hit policy (see `game/time/AGENTS.md`). Default: the engine's. */
    frozenHitPolicy?: FrozenHitPolicy;
    /** Action-scene title shown for the window (`action_title`). */
    title?: Omit<ActionTitleEvent, 'durationSec'>;
    /** Fires once, right after the stop starts. */
    onStart?: (ctx: CastBehaviourSetupContext, stop: TimeStop) => void;
}

/** Serialized with the cast. */
export interface TimeStopWindowPayload {
    stopId: string | null;
    ended: boolean;
}

type TimeStopEngine = AbilityEngineContext & {
    startTimeStop?(spec: StartTimeStopSpec): TimeStop;
    endTimeStop?(id: string): boolean;
};

export function readTimeStopWindowPayload(payload: unknown): TimeStopWindowPayload | null {
    const p = payload as Partial<TimeStopWindowPayload> | null | undefined;
    return p && 'stopId' in p ? (p as TimeStopWindowPayload) : null;
}

export class TimeStopWindowBehaviour implements CastBehaviour {
    constructor(private readonly config: TimeStopWindowConfig = {}) {}

    onSetup(ctx: CastBehaviourSetupContext): void {
        const eng = ctx.engine as TimeStopEngine;
        const windowSec = ctx.windowSeconds ?? 0;
        const exempt = new Set<string>(this.config.exemptUnitIds?.(ctx) ?? []);
        if (this.config.exemptCaster !== false) exempt.add(ctx.caster.id);
        const stop = eng.startTimeStop?.({
            sourceActorId: ctx.caster.id,
            durationTickSeconds: windowSec + (this.config.marginSec ?? TIME_STOP_WINDOW_MARGIN_SEC),
            exemptActorIds: [...exempt],
            ...(this.config.frozenHitPolicy !== undefined ? { frozenHitPolicy: this.config.frozenHitPolicy } : {}),
        });
        const payload: TimeStopWindowPayload = { stopId: stop?.id ?? null, ended: false };
        ctx.setBehaviourPayload(payload);
        if (!stop) return;
        if (this.config.title) {
            ctx.engine.eventBus.emit('action_title', { ...this.config.title, durationSec: windowSec });
        }
        this.config.onStart?.(ctx, stop);
    }

    onTick(ctx: CastBehaviourTickContext): void {
        if (ctx.isLastTick) this.end(ctx);
    }

    onInterrupt(ctx: CastBehaviourInterruptContext): void {
        this.end(ctx);
    }

    private end(ctx: CastBehaviourBaseContext): void {
        const payload = readTimeStopWindowPayload(ctx.behaviourPayload);
        if (!payload || payload.ended) return;
        if (payload.stopId) (ctx.engine as TimeStopEngine).endTimeStop?.(payload.stopId);
        ctx.setBehaviourPayload({ ...payload, ended: true });
    }
}

export function TimeStopWindow(config?: TimeStopWindowConfig): TimeStopWindowBehaviour {
    return new TimeStopWindowBehaviour(config);
}
