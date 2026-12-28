import React from 'react';
import ITSTimelineControls from '../../../../../games/minion_battles/ui/components/ITSTimelineControls';
import TurnIndicator, { type TurnIndicatorState } from '../../../../../games/minion_battles/ui/components/TurnIndicator';
import { ComboMeterBadge } from '../../../../../games/minion_battles/ui/components/ComboMeter';
import BattleNoticeSlot from '../../../../../games/minion_battles/ui/components/BattleNoticeSlot';
import {
    BATTLE_NOTICE_ACTION_LABELS,
    BATTLE_NOTICE_PRESETS,
    buildPresetNotice,
    type BattleNotice,
    type BattleNoticeActions,
    type BattleNoticePresetId,
} from '../../../../../games/minion_battles/ui/components/battleNotices';
import {
    teammateChipLabel,
    type TeammateChipKind,
    type TeammateStatusChip,
} from '../../../../../games/minion_battles/ui/pages/battlePhase/turnIndicatorState';
import { getAbility } from '../../../../../games/minion_battles/abilities/AbilityRegistry';
import { LobbySettingsStoryProvider, type StoryLobbyRole } from './lobbySettingsStory';
import { controlBoolean, controlNumber, controlString, type StorybookEntry } from '../storybookTypes';

const STATES: readonly { value: TurnIndicatorState; label: string }[] = [
    { value: 'your_turn', label: 'Your Turn' },
    { value: 'ally_turn', label: "Ally's Turn" },
    { value: 'playing', label: 'Playing' },
];

const TEAMMATE_CHIP_OPTIONS: readonly { value: 'none' | TeammateChipKind | 'mixed'; label: string }[] = [
    { value: 'none', label: 'None' },
    { value: 'planning', label: 'Planning' },
    { value: 'previewing', label: 'Previewing' },
    { value: 'locked_in', label: 'Locked in' },
    { value: 'thinking', label: 'Thinking' },
    { value: 'mixed', label: 'Three teammates, mixed' },
];

const NO_SESSION = { current: null };
const AUTO_COMMIT_REF = { current: false };
const sampleTicks = () => ({ savedLocalTick: 0, playaheadTick: 30 });

/** Sample ability for the planning / previewing chips (name from the real registry). */
const SAMPLE_ABILITY_ID = '0115';

/** Builds Storybook chip models the way `computeTeammateStatusChips` would. */
function sampleTeammateChips(choice: string, thinkingSeconds: number): TeammateStatusChip[] {
    const abilityName = getAbility(SAMPLE_ABILITY_ID)?.name ?? 'Swing Bat';
    const chip = (playerId: string, playerName: string, kind: TeammateChipKind): TeammateStatusChip => {
        const name = kind === 'planning' || kind === 'previewing' ? abilityName : null;
        const seconds = kind === 'thinking' ? thinkingSeconds : null;
        return { playerId, playerName, kind, abilityName: name, thinkingSeconds: seconds, label: teammateChipLabel(kind, name, seconds) };
    };
    if (choice === 'mixed') {
        return [chip('p2', 'Ally', 'previewing'), chip('p3', 'Bramble', 'locked_in'), chip('p4', 'Corvin', 'thinking')];
    }
    if (choice === 'planning' || choice === 'previewing' || choice === 'locked_in' || choice === 'thinking') {
        return [chip('p2', 'Ally', choice)];
    }
    return [];
}

/**
 * The battle turn plaque (`TurnIndicator`) with its round pill, Pass (or Move, at the ITS final-move
 * pause) and the Options gear, whose card flies up out of the plaque. The options in the card are the
 * real per-browser settings, so toggling them here changes them for your battles too. With a combo count, the
 * Combo meter sits above it with its End Combo button (enabled at a combo pause, disabled while playing).
 * A battle notice (e.g. Interrupted, with its Continue button) can be shown above the plaque too.
 * Teammate status chips (plan 0016 P1.2) sit on the left line against the plaque.
 * The strip variant is shown in a box the width of the battle panel's middle section.
 */
export const TURN_PLAQUE_STORY: StorybookEntry = {
    id: 'turn-plaque',
    name: 'Turn Plaque',
    description:
        'TurnIndicator: round pill, Pass / Move, and the Options gear (its card flies up out of the plaque; the options are your real settings). E.g. ?options=1 opens the card, ?lobby=host (or guest) adds the Lobby Settings section to it, ?pass=move shows the final-move label, ?combo=3&comboPause=1 shows the Combo meter at a combo pause, ?notice=cast_interrupted shows Interrupted with Continue, ?notice=battle_defeated shows Defeated with Accept your fate, ?chips=previewing shows a teammate chip (planning, previewing, locked_in, thinking, mixed). ?variant=strip is the panel header row; ?slot=preview shows the preview (Undo / steps / Done) controls, ?slot=waiting the spinner.',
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
            id: 'slot',
            label: 'Centre',
            options: [
                { value: 'text', label: 'Turn text' },
                { value: 'preview', label: 'Preview controls' },
                { value: 'waiting', label: 'Waiting for server' },
            ],
            defaultValue: 'text',
        },
        {
            kind: 'select',
            id: 'state',
            label: 'State',
            options: STATES.map((s) => ({ value: s.value, label: s.label })),
            defaultValue: 'your_turn',
        },
        {
            kind: 'select',
            id: 'pass',
            label: 'Pass button',
            options: [
                { value: 'pass', label: 'Pass' },
                { value: 'move', label: 'Move (final-move pause)' },
                { value: 'disabled', label: 'Disabled' },
            ],
            defaultValue: 'pass',
        },
        { kind: 'toggle', id: 'options', label: 'Options card open', defaultValue: false },
        {
            kind: 'select',
            id: 'lobby',
            label: 'Lobby settings (in the Options card)',
            options: [
                { value: 'none', label: 'None (no lobby)' },
                { value: 'host', label: 'Host' },
                { value: 'guest', label: 'Not host' },
            ],
            defaultValue: 'none',
        },
        { kind: 'range', id: 'round', label: 'Round progress', min: 0, max: 100, defaultValue: 40, unit: '%' },
        { kind: 'range', id: 'combo', label: 'Combo count (0 = hidden)', min: 0, max: 12, defaultValue: 0 },
        { kind: 'toggle', id: 'comboPause', label: 'At a combo pause (End Combo enabled)', defaultValue: true },
        {
            kind: 'select',
            id: 'notice',
            label: 'Battle notice',
            options: [
                { value: 'none', label: 'None' },
                ...Object.values(BATTLE_NOTICE_PRESETS).map((n: BattleNotice) => ({
                    value: n.id,
                    label: n.action ? `${n.title} (${BATTLE_NOTICE_ACTION_LABELS[n.action]})` : n.title,
                })),
            ],
            defaultValue: 'none',
        },
        { kind: 'toggle', id: 'noticeActionEnabled', label: 'Notice button enabled', defaultValue: true },
        {
            kind: 'select',
            id: 'chips',
            label: 'Teammate chips',
            options: TEAMMATE_CHIP_OPTIONS.map((o) => ({ value: o.value, label: o.label })),
            defaultValue: 'none',
        },
        { kind: 'range', id: 'thinking', label: 'Thinking seconds', min: 0, max: 90, defaultValue: 12, unit: 's' },
    ],
    render: (values) => {
        const state = controlString(values, 'state') as TurnIndicatorState;
        const pass = controlString(values, 'pass');
        const optionsOpen = controlBoolean(values, 'options');
        const combo = controlNumber(values, 'combo');
        const noticeId = controlString(values, 'notice');
        const strip = controlString(values, 'variant') === 'strip';
        const slot = controlString(values, 'slot');
        const atComboPause = combo > 0 && controlBoolean(values, 'comboPause');
        // At a combo pause the plaque reads Combo instead of Your Turn.
        const pauseLabel = atComboPause
            ? { text: 'Combo', title: 'Combo: pick a Combo ability to chain, or End Combo to finish (Space)' }
            : null;
        const notices = noticeId in BATTLE_NOTICE_PRESETS
            ? [buildPresetNotice(noticeId as BattleNoticePresetId, { abilityName: 'Fireball' })]
            : [];
        const noticeActions: BattleNoticeActions = {
            continue: {
                onClick: () => {},
                disabled: !controlBoolean(values, 'noticeActionEnabled'),
                title: 'Continue: commit this timeline (Space)',
            },
            accept_fate: {
                onClick: () => {},
                disabled: !controlBoolean(values, 'noticeActionEnabled'),
                title: 'Accept your fate: go on to the defeat screen (Undo to rewind instead)',
            },
        };
        const endCombo = {
            onEndCombo: () => {},
            disabled: !controlBoolean(values, 'comboPause'),
            title: 'End Combo: finish the current ability and stop chaining (Space)',
        };
        return (
            <LobbySettingsStoryProvider role={controlString(values, 'lobby') as StoryLobbyRole}>
            {/* Room above for the options card, which sits over the plaque. */}
            <div className="flex min-h-[340px] w-full max-w-4xl items-end justify-center rounded-lg border border-border-custom bg-dark-900/60 px-2 pb-6">
                <div className={strip ? 'w-[388px] rounded-lg border border-border-custom bg-dark-800 p-3' : 'w-full'}>
                <TurnIndicator
                    key={optionsOpen ? 'open' : 'closed'}
                    variant={strip ? 'strip' : 'plaque'}
                    state={state}
                    awaitingServerAfterSubmit={slot === 'waiting'}
                    itsControls={
                        slot === 'preview' ? (
                            <ITSTimelineControls
                                state="done"
                                sessionRef={NO_SESSION}
                                getItsPlayaheadTicks={sampleTicks}
                                setOrderSubmitFailed={() => {}}
                                autoCommitItsAttemptedRef={AUTO_COMMIT_REF}
                                pauseLabel={pauseLabel}
                            />
                        ) : null
                    }
                    allyName="Ally"
                    defaultOptionsOpen={optionsOpen}
                    teammateChips={sampleTeammateChips(controlString(values, 'chips'), controlNumber(values, 'thinking'))}
                    noticeSlot={
                        notices.length > 0 || combo > 0 ? (
                            <>
                                <BattleNoticeSlot notices={notices} actions={noticeActions} />
                                {combo > 0 && <ComboMeterBadge count={combo} endCombo={endCombo} />}
                            </>
                        ) : undefined
                    }
                    sideControls={{
                        passAction: {
                            onPass: () => {},
                            disabled: pass === 'disabled',
                            title: pass === 'move' ? 'Move: right-click to queue a move, then continue (Space)' : 'Pass: wait (Space)',
                            ...(pass === 'move' ? { label: 'Move' } : {}),
                        },
                        roundInfo: { roundNumber: 3, progress: controlNumber(values, 'round') / 100, isPaused: true },
                        endComboAction: endCombo,
                        noticeActions,
                        pauseLabel,
                    }}
                />
                </div>
            </div>
            </LobbySettingsStoryProvider>
        );
    },
};
