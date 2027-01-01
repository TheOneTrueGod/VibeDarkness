import { useEffect, useState } from 'react';
import type { RefObject } from 'react';
import type { BattleSession } from '../../../game/BattleSession';
import type { GameEngine } from '../../../game/GameEngine';
import type { BossHudSlice } from '../../components/boss/BossFightHud';
import { getBossSpecialMoveCharges } from '../../components/boss/bossSignatureHud';
import { getEffectiveHardCcThreshold } from '../../../crowdControl/ccArmourState';
import { UnitTag } from '../../../game/units/unitTag';
import { peekPhaseState, phasesOf } from '../../../game/units/components/phaseComponent';
import { getPhaseHpThresholds } from '../../../game/units/components/phaseDef';
import { hpStepBarMarks, hpStepTriggersOf } from '../../../game/units/components/hpStepComponent';
import type { Unit } from '../../../game/units/Unit';
import { getBattleVariable } from '../../../game/battleVariables';
import { getBossProgressDef } from '../../../game/units/unit_defs/unitDef';
import { getActiveUnitBanner } from '../../../game/unitBanner';

/** Phase HUD data for a phased unit (null when the unit has no phases). */
function buildPhaseHud(b: Unit): NonNullable<BossHudSlice>['phase'] {
    const phases = phasesOf(b);
    if (phases.length === 0) return null;
    const state = peekPhaseState(b);
    const index = state?.index ?? 0;
    return {
        label: index > 0 ? (phases[index - 1]?.label ?? null) : null,
        index,
        total: phases.length,
        hpThresholds: [
            ...new Set([...getPhaseHpThresholds(phases), ...hpStepBarMarks(hpStepTriggersOf(b))]),
        ].sort((a, b2) => b2 - a),
        banner: state?.transition?.banner ?? null,
    };
}

/** Lights on the boss bar for a boss whose health says nothing about the fight (`UnitDefEntry.bossProgress`). */
export function buildBossProgress(characterId: string, battle: unknown): NonNullable<BossHudSlice>['progress'] {
    const def = getBossProgressDef(characterId);
    if (!def) return null;
    const done = Math.min(def.of, Math.max(0, getBattleVariable(battle, def.variable)));
    return { lit: def.lit === 'done' ? done : def.of - done, of: def.of, label: def.label };
}

function buildBossHudSlice(engine: GameEngine): BossHudSlice {
    const bosses = engine.units.filter((u) => u.isAlive() && u.tags.includes(UnitTag.Boss));
    const b = bosses[0];
    if (!b) {
        return null;
    }
    const exposedBuff = b.buffs.find((buf) => buf._type === 'exposed');
    const exposedSecondsRemaining =
        exposedBuff && exposedBuff.duration.unit === 'seconds'
            ? Math.max(0, exposedBuff.appliedAtTime + exposedBuff.duration.value - engine.gameTime)
            : null;
    const exposedTotalDuration =
        exposedBuff?.duration.unit === 'seconds' ? exposedBuff.duration.value : null;
    return {
        name: b.name,
        hp: b.hp,
        maxHp: b.maxHp,
        hpInjury: b.hpInjury,
        effectiveHardCcThreshold: getEffectiveHardCcThreshold(b),
        hardCcArmourConsumed: b.ccArmour.hardConsumed,
        hardCcArmourEventSerial: b.ccArmour.eventSerial,
        lastHardCcEventKind: b.ccArmour.lastEventKind,
        specialMoveCharges: getBossSpecialMoveCharges(b),
        exposedSecondsRemaining,
        exposedTotalDuration,
        isEnraged: b.tags.includes(UnitTag.Enraged),
        characterId: b.characterId,
        progress: buildBossProgress(b.characterId, engine),
        phase: buildPhaseHud(b),
        banner: getActiveUnitBanner(engine, b.id),
    };
}

function phaseHudEqual(prev: NonNullable<BossHudSlice>['phase'], next: NonNullable<BossHudSlice>['phase']): boolean {
    if (prev == null || next == null) return prev === next;
    return (
        prev.label === next.label &&
        prev.index === next.index &&
        prev.total === next.total &&
        prev.banner === next.banner &&
        prev.hpThresholds.length === next.hpThresholds.length &&
        prev.hpThresholds.every((t, i) => t === next.hpThresholds[i])
    );
}

function bossHudSlicesEqual(prev: BossHudSlice, next: BossHudSlice): boolean {
    if (prev == null || next == null) {
        return prev === next;
    }
    const smPrev = prev.specialMoveCharges;
    const smNext = next.specialMoveCharges;
    const smEqual =
        (smPrev == null && smNext == null) ||
        (smPrev != null &&
            smNext != null &&
            smPrev.filled === smNext.filled &&
            smPrev.total === smNext.total &&
            smPrev.abilityName === smNext.abilityName);

    return (
        prev.name === next.name &&
        prev.hp === next.hp &&
        prev.maxHp === next.maxHp &&
        prev.hpInjury === next.hpInjury &&
        prev.effectiveHardCcThreshold === next.effectiveHardCcThreshold &&
        prev.hardCcArmourConsumed === next.hardCcArmourConsumed &&
        prev.hardCcArmourEventSerial === next.hardCcArmourEventSerial &&
        prev.lastHardCcEventKind === next.lastHardCcEventKind &&
        Math.round((prev.exposedSecondsRemaining ?? -1) * 10) ===
            Math.round((next.exposedSecondsRemaining ?? -1) * 10) &&
        prev.exposedTotalDuration === next.exposedTotalDuration &&
        prev.isEnraged === next.isEnraged &&
        prev.characterId === next.characterId &&
        prev.banner === next.banner &&
        prev.progress?.lit === next.progress?.lit &&
        prev.progress?.of === next.progress?.of &&
        phaseHudEqual(prev.phase, next.phase) &&
        smEqual
    );
}

/** 100 ms poll of boss HUD slice from the live engine. */
export function useBossHudPolling(sessionRef: RefObject<BattleSession | null>) {
    const [bossHud, setBossHud] = useState<BossHudSlice>(null);

    useEffect(() => {
        const tick = () => {
            const eng = sessionRef.current?.getEngine();
            if (!eng) {
                setBossHud(null);
                return;
            }
            const next = buildBossHudSlice(eng);
            setBossHud((prev) => (bossHudSlicesEqual(prev, next) ? prev : next));
        };
        tick();
        const id = window.setInterval(tick, 100);
        return () => window.clearInterval(id);
    }, [sessionRef]);

    return { bossHud };
}
