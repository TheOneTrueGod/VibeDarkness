/**
 * Real time mode: strict parsing of what arrives over the mesh, and which inputs replace each other. Pure functions,
 * shared by `RealtimeHostSequencer` and `RealtimeClientFollower`.
 *
 * A message is rebuilt field by field, so transport extras (`type`, `transient`) never leak into it. Anything
 * malformed makes the whole message null: a dropped `rt-ticks` shows up as a gap, which the follower heals.
 */
import { adminCommandOf } from '../admin/adminCommandTypes';
import type { RealtimeInput, StampedRealtimeInput, SteerAxis, SteerDirection } from '../realtime/realtimeTypes';
import type { ResolvedTarget } from '../types';
import type { RealtimeMessage, RealtimeRebaseReason, RealtimeStatus } from './realtimeNetTypes';

const REBASE_REASONS: readonly RealtimeRebaseReason[] = ['start', 'join', 'desync', 'gap', 'admin'];
const STATUS_PHASES: readonly RealtimeStatus['phase'][] = ['starting', 'briefing', 'running', 'paused', 'waiting', 'resyncing'];
const STEER_AXES: readonly SteerAxis[] = [-1, 0, 1];
const TARGET_TYPES: readonly ResolvedTarget['type'][] = ['player', 'unit', 'pixel'];
const TARGET_STRING_FIELDS = ['unitId', 'playerId', 'trackUnitId'] as const;
const TARGET_POINT_FIELDS = ['position', 'stepAim'] as const;
const TARGET_ID_LIST_FIELDS = ['stepLockOnUnitIds', 'stepCompanionLockOnUnitIds'] as const;

function isRecord(v: unknown): v is Record<string, unknown> {
    return typeof v === 'object' && v !== null && !Array.isArray(v);
}

function isNonEmptyString(v: unknown): v is string {
    return typeof v === 'string' && v.length > 0;
}

/** Epochs, ticks and sequence numbers. */
function isCount(v: unknown): v is number {
    return typeof v === 'number' && Number.isSafeInteger(v) && v >= 0;
}

function isStringArray(v: unknown): v is string[] {
    return Array.isArray(v) && v.every((s) => typeof s === 'string');
}

function oneOf<T>(options: readonly T[], v: unknown): T | null {
    return options.find((option) => option === v) ?? null;
}

function parsePoint(v: unknown): { x: number; y: number } | null {
    if (!isRecord(v)) return null;
    const { x, y } = v;
    if (typeof x !== 'number' || typeof y !== 'number' || !Number.isFinite(x) || !Number.isFinite(y)) return null;
    return { x, y };
}

/** Undefined when malformed, because null is a valid direction (keys released). */
function parseSteerDirection(v: unknown): SteerDirection | null | undefined {
    if (v === null) return null;
    if (!isRecord(v)) return undefined;
    const x = oneOf(STEER_AXES, v.x);
    const y = oneOf(STEER_AXES, v.y);
    return x === null || y === null ? undefined : { x, y };
}

/** Checks the known fields and keeps the object whole, so a field added to `ResolvedTarget` later still gets through. */
function parseTarget(v: unknown): ResolvedTarget | null {
    if (!isRecord(v) || oneOf(TARGET_TYPES, v.type) === null) return null;
    if (TARGET_STRING_FIELDS.some((key) => v[key] !== undefined && typeof v[key] !== 'string')) return null;
    if (TARGET_POINT_FIELDS.some((key) => v[key] !== undefined && parsePoint(v[key]) === null)) return null;
    if (TARGET_ID_LIST_FIELDS.some((key) => v[key] !== undefined && !isStringArray(v[key]))) return null;
    if (v.lockRole !== undefined && v.lockRole !== 'primary' && v.lockRole !== 'companion') return null;
    return v as unknown as ResolvedTarget;
}

function parseTargets(v: unknown): ResolvedTarget[] | null {
    if (!Array.isArray(v)) return null;
    const out: ResolvedTarget[] = [];
    for (const raw of v) {
        const target = parseTarget(raw);
        if (!target) return null;
        out.push(target);
    }
    return out;
}

function parseTargetsByLabel(v: unknown): Record<string, ResolvedTarget> | null {
    if (!isRecord(v)) return null;
    const out: Record<string, ResolvedTarget> = {};
    for (const [label, raw] of Object.entries(v)) {
        const target = parseTarget(raw);
        if (!target) return null;
        out[label] = target;
    }
    return out;
}

/** One player input, or null when malformed. */
export function parseRealtimeInput(v: unknown): RealtimeInput | null {
    if (!isRecord(v)) return null;
    if (v.kind === 'admin') {
        const payload = adminCommandOf({ adminCommand: v.payload });
        return payload ? { kind: 'admin', payload } : null;
    }
    const { kind, unitId } = v;
    if (!isNonEmptyString(unitId)) return null;
    switch (kind) {
        case 'steer': {
            const dir = parseSteerDirection(v.dir);
            return dir === undefined ? null : { kind, unitId, dir };
        }
        case 'moveTo': {
            const at = parsePoint(v.at);
            const { targetUnitId } = v;
            if (!at || (targetUnitId !== undefined && !isNonEmptyString(targetUnitId))) return null;
            return targetUnitId === undefined ? { kind, unitId, at } : { kind, unitId, at, targetUnitId };
        }
        case 'cast': {
            const { abilityId, abilityMode } = v;
            const targets = parseTargets(v.targets);
            if (!isNonEmptyString(abilityId) || !targets) return null;
            if (abilityMode !== undefined && typeof abilityMode !== 'string') return null;
            const cast: Extract<RealtimeInput, { kind: 'cast' }> = { kind, unitId, abilityId, targets };
            if (abilityMode !== undefined) cast.abilityMode = abilityMode;
            if (v.targetsByLabel !== undefined) {
                const targetsByLabel = parseTargetsByLabel(v.targetsByLabel);
                if (!targetsByLabel) return null;
                cast.targetsByLabel = targetsByLabel;
            }
            return cast;
        }
        case 'cancelCast':
            return { kind, unitId };
        default:
            return null;
    }
}

/**
 * The input exactly as it looks after a trip over the mesh (no `undefined` fields, no `-0`), or null when malformed.
 * The host puts its own inputs through this, so it never simulates a value its joiners did not get.
 */
export function toWireInput(input: RealtimeInput): RealtimeInput | null {
    return parseRealtimeInput(JSON.parse(JSON.stringify(input)));
}

function parseStampedInput(v: unknown, from: number, through: number): StampedRealtimeInput | null {
    if (!isRecord(v)) return null;
    const { tick, playerId, seq } = v;
    if (!isCount(tick) || tick < from || tick > through || !isNonEmptyString(playerId) || !isCount(seq)) return null;
    const input = parseRealtimeInput(v.input);
    return input ? { tick, playerId, seq, input } : null;
}

function parseTicks(event: Record<string, unknown>): RealtimeMessage | null {
    const { epoch, from, through, inputs: rawInputs, fingerprint } = event;
    if (!isCount(epoch) || !isCount(from) || !isCount(through) || from > through || !Array.isArray(rawInputs)) return null;
    const inputs: StampedRealtimeInput[] = [];
    for (const raw of rawInputs) {
        const stamped = parseStampedInput(raw, from, through);
        if (!stamped) return null;
        inputs.push(stamped);
    }
    if (fingerprint === undefined) return { kind: 'rt-ticks', epoch, from, through, inputs };
    if (!isRecord(fingerprint)) return null;
    const { tick, fp } = fingerprint;
    if (!isCount(tick) || !isNonEmptyString(fp)) return null;
    return { kind: 'rt-ticks', epoch, from, through, inputs, fingerprint: { tick, fp } };
}

function parseStatus(v: unknown): RealtimeStatus | null {
    if (!isRecord(v)) return null;
    const phase = oneOf(STATUS_PHASES, v.phase);
    const { pausedBy, waitingFor, absent } = v;
    if (!phase || (pausedBy !== null && !isNonEmptyString(pausedBy))) return null;
    if (!isStringArray(waitingFor) || !isStringArray(absent)) return null;
    return { phase, pausedBy, waitingFor, absent };
}

/** Parses a peer event of type `REALTIME_EVENT`, or null when malformed. */
export function parseRealtimeMessage(event: Record<string, unknown>): RealtimeMessage | null {
    const { kind, epoch } = event;
    switch (kind) {
        case 'rt-hello':
            return { kind };
        case 'rt-input': {
            const input = parseRealtimeInput(event.input);
            return isCount(event.seq) && input ? { kind, seq: event.seq, input } : null;
        }
        case 'rt-ticks':
            return parseTicks(event);
        case 'rt-set-paused':
            return typeof event.paused === 'boolean' ? { kind, paused: event.paused } : null;
        case 'rt-continue-without':
            return isNonEmptyString(event.playerId) ? { kind, playerId: event.playerId } : null;
        case 'rt-status':
            return isCount(epoch) && isCount(event.simulatedTick) && typeof event.briefed === 'boolean'
                ? { kind, epoch, simulatedTick: event.simulatedTick, briefed: event.briefed }
                : null;
        case 'rt-rebase-request': {
            const reason = oneOf(REBASE_REASONS, event.reason);
            return isCount(epoch) && reason ? { kind, epoch, reason } : null;
        }
        case 'rt-rebase':
            return isCount(epoch) && isCount(event.tick) ? { kind, epoch, tick: event.tick } : null;
        case 'rt-ready':
            return isCount(epoch) ? { kind, epoch } : null;
        case 'rt-state': {
            const status = parseStatus(event.status);
            return isCount(epoch) && status ? { kind, epoch, status } : null;
        }
        default:
            return null;
    }
}

/**
 * Inputs with the same slot replace each other while they wait for a tick (the latest wins). Null: every one counts.
 * `cancelCast` shares the slot of `cast`, because it takes back a cast that was not stamped yet.
 */
export function realtimeInputSlot(input: RealtimeInput): string | null {
    switch (input.kind) {
        case 'admin':
            return null;
        case 'cast':
        case 'cancelCast':
            return `cast:${input.unitId}`;
        default:
            return `${input.kind}:${input.unitId}`;
    }
}
