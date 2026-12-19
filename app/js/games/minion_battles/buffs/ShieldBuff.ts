/**
 * ShieldBuff — absorbs incoming damage up to `remainingHp` before it reaches the unit's HP pool.
 * Drains passively at `drainPerSecond` (can be fractional) each tick and expires once
 * `remainingHp` reaches 0 — there is no separate fixed-duration expiry.
 * `drainDelaySeconds` holds the shield at its current pool for that long after it is applied
 * (hits still chip it); drain starts once the delay has passed. `shieldHoldThenDrain` builds
 * the pair for "full strength for part of a fixed life, then empty over the rest".
 * Optional `decayHealFraction` heals the unit for that fraction of whatever the passive drain removes
 * (damage absorbed by the shield never heals). Blood Mend grants this; see
 * `card_defs/03_blood_mage/AGENTS.md`.
 * Gravity Shield (0904) and Shield of Light (0805) reuse the same absorb/drain rules
 * with `theme: 'gravity'` and `theme: 'light'`.
 * Optional `source` names the unit and ability that granted the shield. When a sourced shield
 * absorbs part of an attack, `tryDamageOrBlock` fires that ability's ON_BLOCK_SUCCESS rules with
 * the source unit as caster; rule trigger counts (`maxTriggers`) live on the shield, not the cast.
 */

import { Buff, type BuffExpireContext, type BuffSerialized } from './Buff';
import type { BuffHudDef } from './buffHudDef';
import type { Unit } from '../game/units/Unit';
import type { EngineContext } from '../game/EngineContext';
import type { BuffParticleAuraDef } from '../game/effects/buffParticleAura';
import { applyHeal } from '../game/units/unitHeal';

export const SHIELD_BUFF_TYPE = 'shield';

/**
 * Drain schedule for a shield that stays put, then empties across the rest of a fixed life.
 * `holdFraction` 0 drains from the first tick. 0.5 holds for half of `durationSeconds` and
 * drains the pool to 0 over the other half. A hold of 1 never drains.
 */
export function shieldHoldThenDrain(
    hp: number,
    durationSeconds: number,
    holdFraction: number,
): { drainPerSecond: number; drainDelaySeconds: number } {
    const life = Math.max(0, durationSeconds);
    const hold = Math.min(1, Math.max(0, holdFraction));
    const drainSeconds = life * (1 - hold);
    return {
        drainDelaySeconds: life * hold,
        drainPerSecond: drainSeconds > 0 ? Math.max(0, hp) / drainSeconds : 0,
    };
}

/** Visual palette for the shield shell. Mechanics are identical across themes. */
export type ShieldBuffTheme = 'blood' | 'gravity' | 'light' | 'command';

/** One shield theme's HUD presentation, plus the optional hit counter shown beside it. */
export interface ShieldThemeHud extends Omit<BuffHudDef, 'key' | 'count'> {
    /**
     * A second indicator showing `hitsRemaining` as its count, for shields with a hit limit. Its icon and
     * polarity are the shield's; only the fill and copy differ.
     */
    hitsCounter?: Pick<BuffHudDef, 'backgroundColor' | 'label' | 'description'>;
}

/**
 * HUD presentation per shield theme (the battle-map buff badge and the HUD icon). A theme without an
 * entry stays off the HUD. The theme is serialized, so the presentation survives checkpoints.
 */
export const SHIELD_THEME_HUD: Partial<Record<ShieldBuffTheme, ShieldThemeHud>> = {
    gravity: {
        polarity: 'buff',
        icon: 'shield',
        backgroundColor: 0x7c3aed,
        label: 'Gravity Shield',
        description: 'Heavy air reduces each hit by the shield value, for a few hits or until it runs out.',
        hitsCounter: {
            backgroundColor: 0x5b21b6,
            label: 'Gravity Shield absorbs',
            description: 'Hits the Gravity Shield can still absorb before it breaks.',
        },
    },
    command: {
        polarity: 'buff',
        icon: 'shield',
        backgroundColor: 0x0f766e,
        label: 'Guard',
        description: 'Your spirit stands guard, reducing each hit by the shield value until the guard ends. It returns when time or hits run out.',
        hitsCounter: {
            backgroundColor: 0x115e59,
            label: 'Guard absorbs',
            description: 'Hits the Guard can still absorb before the spirit returns.',
        },
    },
};

/**
 * Optional extras for a shield, all data (see `buffs/guardShield.ts` for the preset that uses them):
 * - `refillFloor`: after a hit takes from this shield, its HP is set back to at least this (a refilling shield
 *   reduces every hit by the floor and does not reach 0 from damage).
 * - `hitsRemaining`: hits this shield can still absorb. Null means no hit limit. At 0 the shield is spent
 *   (its HP is cleared, so it expires even if it would have refilled).
 * - `expiresAtGameTime`: the shield also expires at this world time (a refilling shield never hits 0 HP from damage).
 * - `linkedExiledUnitId`: an exiled unit returned at the holder's position when this shield expires.
 * - `particleAura`: render-only particles the holder emits while shielded.
 * - `resourceTrickle`: a unit (usually whoever granted the shield) gains `amount` of a resource spread evenly over
 *   the shield's timed duration, in whole points (needs `expiresAtGameTime`). Any remainder lands on expiry.
 */
export interface ShieldBuffOptions {
    refillFloor?: number;
    /** Hits still absorbable. Null or omitted = no hit limit. */
    hitsRemaining?: number | null;
    expiresAtGameTime?: number | null;
    /**
     * Seconds after apply before `drainPerSecond` starts. Hits still reduce the pool during the hold.
     * 0 (the default) drains from the first tick.
     */
    drainDelaySeconds?: number;
    linkedExiledUnitId?: string | null;
    particleAura?: BuffParticleAuraDef;
    resourceTrickle?: ShieldResourceTrickle | null;
}

/** Resource granted over a timed shield's duration (see `ShieldBuffOptions.resourceTrickle`). */
export interface ShieldResourceTrickle {
    unitId: string;
    resourceId: string;
    amount: number;
}

/** Who granted a shield, so its blocks can fire the granting ability's ON_BLOCK_SUCCESS rules. */
export interface ShieldBuffSource {
    unitId: string;
    abilityId: string;
}

export interface ShieldBuffSerialized extends BuffSerialized {
    remainingHp: number;
    drainPerSecond: number;
    theme?: ShieldBuffTheme;
    decayHealFraction?: number;
    source?: ShieldBuffSource;
    blockRuleTriggerCounts?: Record<string, number>;
    refillFloor?: number;
    hitsRemaining?: number;
    expiresAtGameTime?: number;
    drainDelaySeconds?: number;
    linkedExiledUnitId?: string;
    particleAura?: BuffParticleAuraDef;
    resourceTrickle?: ShieldResourceTrickle;
    resourceTrickleGranted?: number;
}

export class ShieldBuff extends Buff {
    readonly _type = SHIELD_BUFF_TYPE;

    remainingHp: number;
    readonly drainPerSecond: number;
    readonly theme: ShieldBuffTheme;
    /** Fraction of passively drained shield HP healed back to the unit (0 = none). */
    readonly decayHealFraction: number;
    /** Unit + ability that granted the shield; null for unsourced shields (no block rules fire). */
    readonly source: ShieldBuffSource | null;
    /** ON_BLOCK_SUCCESS rule trigger counts for this shield (the scope of `maxTriggers`). */
    blockRuleTriggerCounts: Record<string, number> = {};
    /** After a hit takes from this shield, `remainingHp` is raised back to at least this (0 = no refill). Per shield: floors of several shields add. */
    readonly refillFloor: number;
    /** Hits this shield can still absorb. Null = no limit. */
    hitsRemaining: number | null;
    /** World time at which the shield expires regardless of HP; null = HP-only expiry. */
    readonly expiresAtGameTime: number | null;
    /** Seconds after apply before passive drain starts. Hits still reduce the pool during this hold. */
    readonly drainDelaySeconds: number;
    /** Exiled unit returned at the holder's position when this shield expires; null = none. */
    readonly linkedExiledUnitId: string | null;
    override readonly particleAura: BuffParticleAuraDef | undefined;
    /** Resource granted over the timed duration; null = none. */
    readonly resourceTrickle: ShieldResourceTrickle | null;
    /** Whole points of `resourceTrickle` granted so far. */
    resourceTrickleGranted = 0;

    constructor(
        remainingHp: number,
        drainPerSecond: number,
        theme: ShieldBuffTheme = 'blood',
        decayHealFraction = 0,
        source: ShieldBuffSource | null = null,
        options: ShieldBuffOptions = {},
    ) {
        // `duration` is unused — expiry is HP, hit limit, or `expiresAtGameTime` — but the
        // base class constructor requires some BuffDuration, so pass a harmless placeholder.
        super({ value: 0, unit: 'seconds' });
        this.remainingHp = Math.max(0, remainingHp);
        this.drainPerSecond = Math.max(0, drainPerSecond);
        this.theme = theme;
        this.decayHealFraction = Math.max(0, decayHealFraction);
        this.source = source;
        this.refillFloor = Math.max(0, options.refillFloor ?? 0);
        this.hitsRemaining = options.hitsRemaining == null ? null : Math.max(0, options.hitsRemaining);
        this.expiresAtGameTime = options.expiresAtGameTime ?? null;
        this.drainDelaySeconds = Math.max(0, options.drainDelaySeconds ?? 0);
        this.linkedExiledUnitId = options.linkedExiledUnitId ?? null;
        this.particleAura = options.particleAura;
        this.resourceTrickle = options.resourceTrickle ? { ...options.resourceTrickle } : null;
    }

    override onGameTick(unit: Unit, engine: EngineContext, dt: number): void {
        this.tickResourceTrickle(engine);
        if (this.drainPerSecond <= 0 || this.remainingHp <= 0) return;
        if (this.drainDelaySeconds > 0 && engine.gameTime - this.appliedAtTime < this.drainDelaySeconds) return;
        const drained = Math.min(this.remainingHp, this.drainPerSecond * dt);
        this.remainingHp = Math.max(0, this.remainingHp - drained);
        // A per-tick drip: no feedback, or every tick would spawn a heal number.
        if (this.decayHealFraction > 0) applyHeal(unit, drained * this.decayHealFraction);
    }

    /** From {@link SHIELD_THEME_HUD}; keyed by theme and source so two casters' shields show apart. */
    override get hudDef(): BuffHudDef | undefined {
        const hud = SHIELD_THEME_HUD[this.theme];
        if (!hud) return undefined;
        const { hitsCounter: _hitsCounter, ...shown } = hud;
        return { ...shown, key: this.hudKey };
    }

    /** The shield indicator, then a hit counter when the theme has one and the shield has a hit limit. */
    override get hudDefs(): BuffHudDef[] {
        const main = this.hudDef;
        if (!main) return [];
        const counter = SHIELD_THEME_HUD[this.theme]?.hitsCounter;
        if (!counter || this.hitsRemaining === null) return [main];
        return [main, { ...main, ...counter, key: `${this.hudKey}:hits`, count: this.hitsRemaining }];
    }

    private get hudKey(): string {
        return `shield:${this.theme}:${this.source?.unitId ?? ''}:${this.appliedAtTime}`;
    }

    /** A timed shield's clock is `expiresAtGameTime` (its `duration` is a placeholder). */
    override hudTimer(gameTime: number): { remaining: number; total: number } | null {
        if (this.expiresAtGameTime === null) return null;
        return { remaining: this.expiresAtGameTime - gameTime, total: this.expiresAtGameTime - this.appliedAtTime };
    }

    /** Expired at 0 HP, once its hit limit is spent, or once past `expiresAtGameTime` when one is set. */
    override isExpired(gameTime: number, _roundNumber: number): boolean {
        if (this.hitsRemaining === 0) return true;
        if (this.remainingHp <= 0) return true;
        return this.expiresAtGameTime !== null && gameTime >= this.expiresAtGameTime;
    }

    /** Returns the linked exiled unit (if any) at the holder's position; a unit already back in play is left alone. */
    override onBeforeExpire(unit: Unit, ctx: BuffExpireContext): void {
        // Whatever the trickle has not paid out yet lands now, so the full amount is always granted.
        if (ctx.engine && this.resourceTrickle) this.grantTrickle(ctx.engine, this.resourceTrickle.amount);
        if (this.linkedExiledUnitId === null) return;
        ctx.engine?.returnExiledUnit(this.linkedExiledUnitId, { x: unit.x, y: unit.y });
    }

    /** Pays out `resourceTrickle` in whole points as the timed duration passes. */
    private tickResourceTrickle(engine: EngineContext): void {
        const trickle = this.resourceTrickle;
        if (!trickle || this.expiresAtGameTime === null) return;
        const span = this.expiresAtGameTime - this.appliedAtTime;
        const progress = span > 0 ? Math.min(1, Math.max(0, (engine.gameTime - this.appliedAtTime) / span)) : 1;
        this.grantTrickle(engine, Math.floor(progress * trickle.amount));
    }

    /** Raises the trickle's granted total to `target` points, adding the difference to the unit's resource. */
    private grantTrickle(engine: Pick<EngineContext, 'getUnit'>, target: number): void {
        const trickle = this.resourceTrickle;
        if (!trickle) return;
        const owed = Math.min(trickle.amount, target) - this.resourceTrickleGranted;
        if (owed <= 0) return;
        this.resourceTrickleGranted += owed;
        engine.getUnit(trickle.unitId)?.getResource(trickle.resourceId)?.add(owed);
    }

    override toJSON(): ShieldBuffSerialized {
        return {
            ...super.toJSON(),
            remainingHp: this.remainingHp,
            drainPerSecond: this.drainPerSecond,
            theme: this.theme,
            decayHealFraction: this.decayHealFraction,
            ...(this.source ? { source: { ...this.source } } : {}),
            ...(Object.keys(this.blockRuleTriggerCounts).length > 0
                ? { blockRuleTriggerCounts: { ...this.blockRuleTriggerCounts } }
                : {}),
            ...(this.refillFloor > 0 ? { refillFloor: this.refillFloor } : {}),
            ...(this.hitsRemaining !== null ? { hitsRemaining: this.hitsRemaining } : {}),
            ...(this.expiresAtGameTime !== null ? { expiresAtGameTime: this.expiresAtGameTime } : {}),
            ...(this.drainDelaySeconds > 0 ? { drainDelaySeconds: this.drainDelaySeconds } : {}),
            ...(this.linkedExiledUnitId !== null ? { linkedExiledUnitId: this.linkedExiledUnitId } : {}),
            ...(this.particleAura ? { particleAura: structuredClone(this.particleAura) } : {}),
            ...(this.resourceTrickle
                ? { resourceTrickle: { ...this.resourceTrickle }, resourceTrickleGranted: this.resourceTrickleGranted }
                : {}),
        };
    }

    static fromJSON(data: BuffSerialized): ShieldBuff {
        const d = data as ShieldBuffSerialized;
        const remainingHp = typeof d.remainingHp === 'number' ? d.remainingHp : 0;
        const drainPerSecond = typeof d.drainPerSecond === 'number' ? d.drainPerSecond : 0;
        const theme: ShieldBuffTheme =
            d.theme === 'gravity' || d.theme === 'light' || d.theme === 'command' ? d.theme : 'blood';
        const decayHealFraction = typeof d.decayHealFraction === 'number' ? d.decayHealFraction : 0;
        const source = d.source && typeof d.source.unitId === 'string' && typeof d.source.abilityId === 'string'
            ? { unitId: d.source.unitId, abilityId: d.source.abilityId }
            : null;
        const buff = new ShieldBuff(remainingHp, drainPerSecond, theme, decayHealFraction, source, {
            refillFloor: typeof d.refillFloor === 'number' ? d.refillFloor : 0,
            hitsRemaining: typeof d.hitsRemaining === 'number' ? d.hitsRemaining : null,
            expiresAtGameTime: typeof d.expiresAtGameTime === 'number' ? d.expiresAtGameTime : null,
            drainDelaySeconds: typeof d.drainDelaySeconds === 'number' ? d.drainDelaySeconds : 0,
            linkedExiledUnitId: typeof d.linkedExiledUnitId === 'string' ? d.linkedExiledUnitId : null,
            particleAura: d.particleAura ? structuredClone(d.particleAura) : undefined,
            resourceTrickle: d.resourceTrickle
                && typeof d.resourceTrickle.unitId === 'string'
                && typeof d.resourceTrickle.resourceId === 'string'
                && typeof d.resourceTrickle.amount === 'number'
                ? d.resourceTrickle
                : null,
        });
        buff.resourceTrickleGranted = typeof d.resourceTrickleGranted === 'number' ? d.resourceTrickleGranted : 0;
        buff.blockRuleTriggerCounts = { ...(d.blockRuleTriggerCounts ?? {}) };
        buff.appliedAtTime = data.appliedAtTime ?? 0;
        buff.appliedAtRound = data.appliedAtRound ?? 1;
        return buff;
    }
}
