import React from 'react';
import TurnIndicator, { type TurnIndicatorState } from '../../../../../games/minion_battles/ui/components/TurnIndicator';
import { ComboMeterBadge } from '../../../../../games/minion_battles/ui/components/ComboMeter';
import BattleNoticeSlot from '../../../../../games/minion_battles/ui/components/BattleNoticeSlot';
import {
    BATTLE_NOTICE_PRESETS,
    buildPresetNotice,
    type BattleNoticeActions,
    type BattleNoticePresetId,
} from '../../../../../games/minion_battles/ui/components/battleNotices';
import { controlBoolean, controlNumber, controlString, type StorybookEntry } from '../storybookTypes';

const STATES: readonly { value: TurnIndicatorState; label: string }[] = [
    { value: 'your_turn', label: 'Your Turn' },
    { value: 'ally_turn', label: "Ally's Turn" },
    { value: 'playing', label: 'Playing' },
];

/**
 * The battle turn plaque (`TurnIndicator`) with its round pill, Pass (or Move, at the ITS final-move
 * pause) and the Options gear, whose card flies up out of the plaque. The options in the card are the
 * real per-browser settings, so toggling them here changes them for your battles too. With a combo count, the
 * Combo meter sits above it with its End Combo button (enabled at a combo pause, disabled while playing).
 * A battle notice (e.g. Interrupted, with its Continue button) can be shown above the plaque too.
 */
export const TURN_PLAQUE_STORY: StorybookEntry = {
    id: 'turn-plaque',
    name: 'Turn Plaque',
    description:
        'TurnIndicator: round pill, Pass / Move, and the Options gear (its card flies up out of the plaque; the options are your real settings). E.g. ?options=1 opens the card, ?pass=move shows the final-move label, ?combo=3&comboPause=1 shows the Combo meter at a combo pause, ?notice=cast_interrupted shows Interrupted with Continue.',
    controls: [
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
        { kind: 'range', id: 'round', label: 'Round progress', min: 0, max: 100, defaultValue: 40, unit: '%' },
        { kind: 'range', id: 'combo', label: 'Combo count (0 = hidden)', min: 0, max: 12, defaultValue: 0 },
        { kind: 'toggle', id: 'comboPause', label: 'At a combo pause (End Combo enabled)', defaultValue: true },
        {
            kind: 'select',
            id: 'notice',
            label: 'Battle notice',
            options: [
                { value: 'none', label: 'None' },
                ...Object.values(BATTLE_NOTICE_PRESETS).map((n) => ({ value: n.id, label: n.title })),
            ],
            defaultValue: 'none',
        },
        { kind: 'toggle', id: 'noticeActionEnabled', label: 'Notice button enabled (Continue)', defaultValue: true },
    ],
    render: (values) => {
        const state = controlString(values, 'state') as TurnIndicatorState;
        const pass = controlString(values, 'pass');
        const optionsOpen = controlBoolean(values, 'options');
        const combo = controlNumber(values, 'combo');
        const noticeId = controlString(values, 'notice');
        const notices = noticeId in BATTLE_NOTICE_PRESETS
            ? [buildPresetNotice(noticeId as BattleNoticePresetId, { abilityName: 'Fireball' })]
            : [];
        const noticeActions: BattleNoticeActions = {
            continue: {
                onClick: () => {},
                disabled: !controlBoolean(values, 'noticeActionEnabled'),
                title: 'Continue: commit this timeline (Space)',
            },
        };
        const endCombo = {
            onEndCombo: () => {},
            disabled: !controlBoolean(values, 'comboPause'),
            title: 'End Combo: finish the current ability and stop chaining (Space)',
        };
        return (
            // Room above for the options card, which sits over the plaque.
            <div className="flex min-h-[340px] w-full max-w-4xl items-end rounded-lg border border-border-custom bg-dark-900/60 px-2 pb-6">
                <TurnIndicator
                    key={optionsOpen ? 'open' : 'closed'}
                    state={state}
                    allyName="Ally"
                    defaultOptionsOpen={optionsOpen}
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
                        // At a combo pause the plaque reads Combo instead of Your Turn.
                        pauseLabel: combo > 0 && !endCombo.disabled
                            ? { text: 'Combo', title: 'Combo: pick a Combo ability to chain, or End Combo to finish (Space)' }
                            : null,
                    }}
                />
            </div>
        );
    },
};
