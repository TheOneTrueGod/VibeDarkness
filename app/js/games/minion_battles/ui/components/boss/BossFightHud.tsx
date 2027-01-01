import React, { useCallback, useEffect, useRef } from 'react';
import type { NightfallLightState } from '../../../game/arenas/nightfallView';
import { useHudAnchorRef } from '../hudAnchors';
import { BossArcadeHpBar, type BossArcadeHpBarProps } from './BossArcadeHpBar';
import { AlphaWolfHpBar } from './AlphaWolfHpBar';
import { BossCcArmourRow } from './BossCcArmourRow';
import { BossLightsBar } from './BossLightsBar';
import { BossExposedTimerBar } from './BossExposedTimerBar';
import { BossSpecialMoveChargesBar } from './BossSpecialMoveCharges';
import type { BossSpecialMoveCharges } from './bossSignatureHud';

const BOSS_HP_BAR_REGISTRY: Readonly<Record<string, React.ComponentType<BossArcadeHpBarProps>>> = {
    alpha_wolf: AlphaWolfHpBar,
};

function getBossHpBar(characterId: string): React.ComponentType<BossArcadeHpBarProps> {
    return BOSS_HP_BAR_REGISTRY[characterId] ?? BossArcadeHpBar;
}

export type BossHudSlice = {
    name: string;
    hp: number;
    maxHp: number;
    hpInjury: number;
    effectiveHardCcThreshold: number;
    hardCcArmourConsumed: number;
    hardCcArmourEventSerial: number;
    lastHardCcEventKind: 'absorbed' | 'landed' | null;
    specialMoveCharges: BossSpecialMoveCharges | null;
    exposedSecondsRemaining: number | null;
    exposedTotalDuration: number | null;
    isEnraged: boolean;
    characterId: string;
    /** Crystals shown in place of health and CC armour, for a boss nobody can hurt (`UnitDefEntry.bossProgress`). */
    progress: { lights: NightfallLightState[]; label: string } | null;
    /** On-demand banner text (`showUnitBanner`); a running phase-transition banner wins over it. */
    banner: string | null;
    /** Phase progress for a unit with `phases` (null otherwise). Thresholds are HP fractions for bar tick marks. */
    phase: {
        /** Label of the current (latest entered) phase; null before the first phase or when it has no label. */
        label: string | null;
        /** Phases entered so far. */
        index: number;
        total: number;
        hpThresholds: number[];
        /** Transition banner text while a phase transition is running. */
        banner: string | null;
    } | null;
} | null;

type BossFightHudProps = {
    boss: BossHudSlice;
    onRegisterCcStatusTarget?: (pageX: number, pageY: number) => void;
};

/**
 * Boss name inside HP bar, signature charges (when configured), CC pips; overlays the battle view.
 */
export default function BossFightHud({ boss, onRegisterCcStatusTarget }: BossFightHudProps) {
    const ccStatusRef = useRef<HTMLDivElement | null>(null);
    const ccAnchorRef = useHudAnchorRef('bossCcArmour');
    const setCcStatusEl = useCallback(
        (el: HTMLDivElement | null) => {
            ccStatusRef.current = el;
            ccAnchorRef(el);
        },
        [ccAnchorRef],
    );

    useEffect(() => {
        if (!onRegisterCcStatusTarget || !ccStatusRef.current) return;
        const rect = ccStatusRef.current.getBoundingClientRect();
        onRegisterCcStatusTarget(rect.left + rect.width / 2, rect.top + rect.height / 2);
    }, [boss, onRegisterCcStatusTarget]);

    if (!boss) return null;

    const HpBar = getBossHpBar(boss.characterId);

    return (
        <div
            className="pointer-events-none absolute left-1/2 top-2 z-30 w-[min(28rem,calc(100%-1rem))] -translate-x-1/2"
            role="region"
            aria-label="Boss fight"
        >
            {boss.phase?.banner ?? boss.banner ? (
                <div
                    className="absolute left-1/2 top-14 z-40 -translate-x-1/2 whitespace-nowrap rounded-sm border border-red-900 bg-black/80 px-4 py-1 text-sm font-bold uppercase tracking-[0.25em] text-red-200 shadow-lg"
                    role="status"
                >
                    {boss.phase?.banner ?? boss.banner}
                </div>
            ) : null}
            <div className="px-2 pt-1 pb-4">
                <div className="relative w-full">
                    {boss.progress ? (
                        <BossLightsBar name={boss.name} phaseLabel={boss.phase?.label ?? null} {...boss.progress} />
                    ) : (
                        <HpBar
                            name={boss.name}
                            hp={boss.hp}
                            maxHp={boss.maxHp}
                            hpInjury={boss.hpInjury}
                            isEnraged={boss.isEnraged}
                            phaseLabel={boss.phase?.label ?? null}
                            phaseThresholds={boss.phase?.hpThresholds}
                        />
                    )}

                    <div className="pointer-events-none absolute inset-x-0 bottom-0 flex translate-y-[55%] flex-row items-center justify-between gap-2">
                        <div className="flex min-w-0 flex-1 justify-start">
                            {boss.specialMoveCharges != null ? (
                                <BossSpecialMoveChargesBar
                                    filled={boss.specialMoveCharges.filled}
                                    total={boss.specialMoveCharges.total}
                                    abilityName={boss.specialMoveCharges.abilityName}
                                />
                            ) : null}
                        </div>
                        <div ref={setCcStatusEl} className="flex shrink-0 justify-end">
                            {boss.exposedSecondsRemaining != null && boss.exposedTotalDuration != null ? (
                                <BossExposedTimerBar
                                    secondsRemaining={boss.exposedSecondsRemaining}
                                    totalDuration={boss.exposedTotalDuration}
                                />
                            ) : boss.progress ? null : (
                                <BossCcArmourRow
                                    placement="overlay"
                                    effectiveHardCcThreshold={boss.effectiveHardCcThreshold}
                                    hardCcArmourConsumed={boss.hardCcArmourConsumed}
                                    hardCcArmourEventSerial={boss.hardCcArmourEventSerial}
                                    lastHardCcEventKind={boss.lastHardCcEventKind}
                                />
                            )}
                        </div>
                    </div>
                </div>
            </div>
        </div>
    );
}
