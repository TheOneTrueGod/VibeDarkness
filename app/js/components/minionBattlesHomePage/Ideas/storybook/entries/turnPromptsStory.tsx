import React, { useEffect, useState } from 'react';
import AbilitySlot from '../../../../../games/minion_battles/ui/components/AbilitySlot';
import TurnIndicator from '../../../../../games/minion_battles/ui/components/TurnIndicator';
import MovePauseCardsOverlay from '../../../../../games/minion_battles/ui/components/battleUiSlots/MovePauseCardsOverlay';
import { getAbility } from '../../../../../games/minion_battles/abilities/AbilityRegistry';
import type { AbilityStatic } from '../../../../../games/minion_battles/abilities/Ability';
import type { UnitAbilityRuntimeState } from '../../../../../games/minion_battles/game/units/Unit';
import {
    GALE_SPIN_ABILITY_ID,
    SWIFT_DASH_ABILITY_ID,
    WHIRLING_EDGE_ABILITY_ID,
    WIND_BLADE_ABILITY_ID,
    WIND_SLASH_ABILITY_ID,
} from '../../../../../games/minion_battles/card_defs/17_winddancer_core/winddancerConstants';
import {
    BATTLE_TURN_PROMPT_LADDER,
    TURN_PROMPT_STYLES,
    TurnPromptPlaqueFrame,
    TurnPromptScreenLayer,
    turnPromptLayersAt,
    turnPromptThresholds,
    type TurnPromptLayers,
    type TurnPromptStyle,
} from '../../../../../games/minion_battles/ui/components/turnPrompt/turnPromptStyles';
import { useAttentionStage, usePlayerAttention, useTabTitleNudge } from '../../../../../games/minion_battles/ui/attention/usePlayerAttention';
import type { AttentionLevel } from '../../../../../games/minion_battles/ui/attention/playerAttention';
import {
    controlBoolean,
    controlNumber,
    controlString,
    type StorybookControlValues,
    type StorybookEntry,
} from '../storybookTypes';

const HAND = [WHIRLING_EDGE_ABILITY_ID, SWIFT_DASH_ABILITY_ID, WIND_BLADE_ABILITY_ID, WIND_SLASH_ABILITY_ID, GALE_SPIN_ABILITY_ID];

const TAB_NUDGE_TEXT = '▶ Your turn!';

function fullUses(ability: AbilityStatic): UnitAbilityRuntimeState {
    const maxUses = Math.max(1, ability.maxUses ?? 1);
    return { currentUses: maxUses, maxUses, recoveryChargesByType: {}, active: true, replacedAbilityId: null };
}

const noop = () => {};

/** A small battle screen: map with the hero, the real turn plaque, and the real hand cards. */
function MockBattle({
    layers,
    movePause,
    title,
    subtitle,
    strip,
}: {
    strip: boolean;
    layers: TurnPromptLayers | null;
    movePause: boolean;
    title?: string;
    subtitle?: string;
}) {
    return (
        <div className="flex w-full max-w-4xl flex-col gap-1">
            {title && (
                <div className="flex items-baseline gap-2 px-1">
                    <span className="text-sm font-semibold text-gray-100">{title}</span>
                    {subtitle && <span className="text-xs text-gray-400">{subtitle}</span>}
                </div>
            )}
            <div className="relative overflow-hidden rounded-lg border border-border-custom bg-dark-900">
                {/* Map */}
                <div
                    className="relative h-56"
                    style={{
                        backgroundColor: '#1d2433',
                        backgroundImage:
                            'linear-gradient(rgba(255,255,255,0.04) 1px, transparent 1px), linear-gradient(90deg, rgba(255,255,255,0.04) 1px, transparent 1px)',
                        backgroundSize: '32px 32px',
                    }}
                >
                    <div className="absolute left-[30%] top-[60%] h-0 w-0">
                        <div className="absolute left-1/2 top-1/2 h-8 w-8 -translate-x-1/2 -translate-y-1/2 rounded-full border-2 border-sky-200 bg-sky-500" />
                        {layers?.overUnit}
                    </div>
                    <div className="absolute left-[68%] top-[35%] h-7 w-7 rounded-full border-2 border-red-200 bg-red-700" />
                    <div className="absolute left-[76%] top-[55%] h-7 w-7 rounded-full border-2 border-red-200 bg-red-700" />
                </div>
                {/* Bottom bar: plaque + hand */}
                <div className="relative flex flex-col gap-1 border-t border-border-custom bg-dark-800/90 pb-3 pt-2">
                    <div className={strip ? 'w-[388px] self-center rounded-lg border border-border-custom bg-dark-800 p-3' : ''}>
                    <TurnPromptPlaqueFrame layers={layers ?? {}}>
                            <TurnIndicator
                                variant={strip ? 'strip' : 'plaque'}
                                state="your_turn"
                                allyName="Ally"
                                sideControls={{
                                    passAction: {
                                        onPass: noop,
                                        disabled: false,
                                        title: movePause ? 'Move: right-click to queue a move, then continue (Space)' : 'Pass: wait (Space)',
                                        ...(movePause ? { label: 'Move' } : {}),
                                    },
                                    roundInfo: { roundNumber: 3, progress: 0.4, isPaused: true },
                                    endComboAction: { onEndCombo: noop, disabled: true, title: '' },
                                }}
                            />
                    </TurnPromptPlaqueFrame>
                    </div>
                    <div className="relative mx-3 flex flex-wrap justify-center gap-2 pt-3">
                        {HAND.map((id, i) => {
                            const ability = getAbility(id);
                            if (!ability) return null;
                            return (
                                <div key={id} className={layers?.cardClassName} style={layers?.cardStyle?.(i)}>
                                    <AbilitySlot
                                        ability={ability}
                                        runtime={fullUses(ability)}
                                        isSelected={false}
                                        disabledReason={movePause ? { reason_id: 'not_my_turn' } : null}
                                        onSelect={noop}
                                        isHovered={false}
                                        onHoverChange={noop}
                                        isMobile={false}
                                        showMobileDescription={false}
                                        onMobileDescriptionToggle={noop}
                                        onMobileDescriptionDismiss={noop}
                                        liftOnHover={false}
                                    />
                                </div>
                            );
                        })}
                        <MovePauseCardsOverlay visible={movePause} />
                    </div>
                </div>
                <TurnPromptScreenLayer layers={layers ?? {}} className="z-30" />
            </div>
        </div>
    );
}

const LADDER_THRESHOLDS = turnPromptThresholds(BATTLE_TURN_PROMPT_LADDER);
/** Forced attention values pick a ladder step: attentive = first, idle = second, away = last. */
const FORCED_LADDER_STAGE: Record<string, number> = { attentive: 0, idle: 1, away: BATTLE_TURN_PROMPT_LADDER.length - 1 };

/** The battle's turn prompt ladder, live (the real `useAttentionStage`) or at a forced step. */
function LadderPreview({ attention, tab, strip }: { attention: string; tab: boolean; strip: boolean }) {
    const [turnKey, setTurnKey] = useState(0);
    const live = attention === 'live';
    const tracked = useAttentionStage(live, LADDER_THRESHOLDS, { armKey: turnKey });
    const stage = live ? tracked.stage : (FORCED_LADDER_STAGE[attention] ?? 0);
    useTabTitleNudge(tab && (live ? tracked.away : attention === 'away'), TAB_NUDGE_TEXT);
    return (
        <div className="flex w-full flex-col items-center gap-4">
            <div className="flex flex-wrap items-center justify-center gap-2 text-sm">
                {BATTLE_TURN_PROMPT_LADDER.map((step, i) => (
                    <span
                        key={step.id}
                        className={`rounded-full border px-3 py-1 ${i <= stage ? 'border-green-400/70 bg-green-950 text-green-100' : 'border-border-custom bg-dark-800 text-gray-400'}`}
                    >
                        {step.name} <span className="text-xs opacity-70">{step.afterIdleMs === 0 ? 'on your turn' : `after ${step.afterIdleMs / 1000}s idle`}</span>
                    </span>
                ))}
                {live && tracked.away && <span className="text-xs text-amber-300">Away: every step shows</span>}
                {live && (
                    <button
                        type="button"
                        className="rounded border border-border-custom bg-dark-800 px-3 py-1 text-gray-100 hover:bg-dark-700"
                        onClick={() => setTurnKey((k) => k + 1)}
                    >
                        Start a new turn
                    </button>
                )}
            </div>
            <MockBattle
                key={`ladder-${turnKey}`}
                strip={strip}
                layers={turnPromptLayersAt(BATTLE_TURN_PROMPT_LADDER, stage)}
                movePause={false}
                title="Battle turn prompt"
                subtitle="Plaque glow all turn; cards ripple after 4s idle; edges glow and a chip rises after two ripples. Any input drops back to the glow."
            />
        </div>
    );
}

const ATTENTION_LABEL: Record<AttentionLevel, string> = {
    attentive: 'Attentive: no prompt',
    idle: 'Idle: prompt showing',
    away: 'Away (tab hidden / unfocused): prompt + tab title',
};

function TurnPromptsPreview({ values }: { values: StorybookControlValues }) {
    const option = controlString(values, 'option');
    const attention = controlString(values, 'attention');
    const idleMs = controlNumber(values, 'idle') * 1000;
    const tab = controlBoolean(values, 'tab');
    const scene = controlString(values, 'scene');
    const strip = controlString(values, 'variant') === 'strip';
    const [turnKey, setTurnKey] = useState(0);
    const live = usePlayerAttention(attention === 'live' && scene === 'turn' && option !== 'ladder', { idleMs, armKey: turnKey });
    const level: AttentionLevel = attention === 'live' ? live : (attention as AttentionLevel);
    useTabTitleNudge(tab && scene === 'turn' && option !== 'ladder' && level === 'away', TAB_NUDGE_TEXT);

    // Move scene: "Move" answers the pause (fast fade out), and the next pause comes back a moment later.
    const [movePause, setMovePause] = useState(true);
    useEffect(() => {
        if (movePause) return;
        const id = setTimeout(() => setMovePause(true), 1500);
        return () => clearTimeout(id);
    }, [movePause]);

    if (scene === 'move') {
        return (
            <div className="flex w-full flex-col items-center gap-3">
                <button
                    type="button"
                    className="rounded border border-sky-300/60 bg-sky-900 px-3 py-1 text-sm text-sky-50 hover:bg-sky-800 disabled:opacity-50"
                    disabled={!movePause}
                    onClick={() => setMovePause(false)}
                >
                    Press Move (the next pause returns after 1.5s)
                </button>
                <MockBattle strip={strip} layers={null} movePause={movePause} title="Final-move pause" subtitle="Cards locked; overlay fades in, drops out fast on Move" />
            </div>
        );
    }

    if (option === 'ladder') return <LadderPreview attention={attention} tab={tab} strip={strip} />;

    const active = level !== 'attentive';
    const shown: readonly TurnPromptStyle[] = option === 'all' ? TURN_PROMPT_STYLES : TURN_PROMPT_STYLES.filter((s) => s.id === option);
    return (
        <div className="flex w-full flex-col items-center gap-6">
            <div className="flex flex-wrap items-center justify-center gap-3 text-sm">
                <span
                    className={`rounded-full border px-3 py-1 ${active ? 'border-green-400/70 bg-green-950 text-green-100' : 'border-border-custom bg-dark-800 text-gray-300'}`}
                >
                    {ATTENTION_LABEL[level]}
                </span>
                {attention === 'live' && (
                    <button
                        type="button"
                        className="rounded border border-border-custom bg-dark-800 px-3 py-1 text-gray-100 hover:bg-dark-700"
                        onClick={() => setTurnKey((k) => k + 1)}
                    >
                        Start a new turn
                    </button>
                )}
                {attention === 'live' && (
                    <span className="text-xs text-gray-400">
                        Live: keep the mouse and keys still for {idleMs / 1000}s, or switch tabs.
                    </span>
                )}
            </div>
            {shown.map((style, i) => (
                <MockBattle
                    key={`${style.id}-${turnKey}-${active ? 'on' : 'off'}`}
                    strip={strip}
                    layers={active ? style.layers() : null}
                    movePause={false}
                    title={`${i + 1}. ${style.name}  ${'●'.repeat(style.loudness)}${'○'.repeat(5 - style.loudness)}`}
                    subtitle={style.summary}
                />
            ))}
        </div>
    );
}

/**
 * Turn prompts: samples of how to tell an idle player it is their turn (`ui/components/turnPrompt/`), shown
 * only once `usePlayerAttention` says the player is idle or away; plus the final-move pause overlay on the hand.
 */
export const TURN_PROMPTS_STORY: StorybookEntry = {
    id: 'turn-prompts',
    name: 'Turn Prompts',
    description:
        'The battle turn prompt ladder (option=ladder: plaque glow, then Card Ripple after 4s idle, then Edge Glow after two ripples), and the samples it was picked from. Ways to tell an idle player it is their turn, on a mock battle with the real plaque and cards; each only shows once the player is idle or away. attention=live uses the real idle tracker (idle seconds), or force idle / away. scene=move shows the final-move pause overlay on the hand. E.g. ?option=cards&attention=idle, ?scene=move. variant=strip puts the panel header row in place of the plaque.',
    controls: [
        {
            kind: 'select',
            id: 'variant',
            label: 'Variant',
            options: [
                { value: 'plaque', label: 'Plaque' },
                { value: 'strip', label: 'Strip (panel header)' },
            ],
            defaultValue: 'plaque',
        },
        {
            kind: 'select',
            id: 'scene',
            label: 'Scene',
            options: [
                { value: 'turn', label: 'Your turn (prompt samples)' },
                { value: 'move', label: 'Final-move pause overlay' },
            ],
            defaultValue: 'turn',
        },
        {
            kind: 'select',
            id: 'option',
            label: 'Prompt style',
            options: [
                { value: 'ladder', label: 'Battle ladder (in game)' },
                { value: 'all', label: 'All six samples' },
                ...TURN_PROMPT_STYLES.map((s) => ({ value: s.id, label: s.name })),
            ],
            defaultValue: 'ladder',
        },
        {
            kind: 'select',
            id: 'attention',
            label: 'Attention',
            options: [
                { value: 'live', label: 'Live (real idle tracker)' },
                { value: 'attentive', label: 'Attentive' },
                { value: 'idle', label: 'Idle' },
                { value: 'away', label: 'Away' },
            ],
            defaultValue: 'live',
        },
        { kind: 'range', id: 'idle', label: 'Idle after', min: 1, max: 10, defaultValue: 4, unit: 's' },
        { kind: 'toggle', id: 'tab', label: 'Flash tab title when away', defaultValue: true },
    ],
    render: (values) => <TurnPromptsPreview values={values} />,
};
