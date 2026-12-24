import React, { useState } from 'react';
import DefeatModal from '../../../../../games/minion_battles/ui/components/DefeatModal';
import VictoryPopover from '../../../../../games/minion_battles/ui/components/victoryPopover/VictoryPopover';
import type { ModalActionsContext } from '../../../../../games/minion_battles/phaseHandlers/modalActions';
import type { QuestLobbyFields } from '../../../../../games/minion_battles/storylines';
import { controlBoolean, controlString, type StorybookEntry } from '../storybookTypes';

const QUEST_FIELDS = { questDefId: 'storybook_quest' } as unknown as QuestLobbyFields;

function EndScreensPreview({
    outcome,
    replay,
    quest,
    host,
}: {
    outcome: string;
    replay: boolean;
    quest: boolean;
    host: boolean;
}) {
    const [pressed, setPressed] = useState<string | null>(null);
    const onWatchReplay = replay ? () => setPressed('Watch Replay') : undefined;
    // Only what the modal's handlers read; every button reports instead of leaving.
    const modalCtx = {
        playerId: 'p1',
        effectiveSelections: {},
        setDefeatModalOpen: () => {},
        onLeave: () => setPressed('Leave'),
        handleAbandonQuest: async () => setPressed('Abandon Quest'),
        onRetryMission: async () => {
            setPressed('Retry');
            return false;
        },
    } as unknown as ModalActionsContext;
    return (
        <>
            {/* Above the modal's backdrop. */}
            {pressed ? <p className="relative z-[60] text-sm text-primary">Pressed: {pressed}</p> : null}
            {outcome === 'defeat' ? (
                <DefeatModal questLobbyFields={quest ? QUEST_FIELDS : null} modalCtx={modalCtx} onWatchReplay={onWatchReplay} />
            ) : (
                <VictoryPopover
                    missionRewards={null}
                    objectives={[{ id: 'win', label: 'Defeat every wolf' }]}
                    isHost={host}
                    questContinuation={quest}
                    questBanner={quest ? 'Quest continues — mission 2/4' : null}
                    continueLabel={quest ? 'Continue Quest' : 'Continue'}
                    onClose={() => setPressed('Continue')}
                    onWatchReplay={onWatchReplay}
                />
            )}
        </>
    );
}

/** The victory and defeat screens as `Game` opens them over a finished battle. */
export const END_SCREENS_STORY: StorybookEntry = {
    id: 'end-screens',
    name: 'End Screens',
    description:
        'The screen over a finished battle. `outcome` picks victory or defeat, `replay=0` is a battle with no recording (no Watch Replay button), `quest=1` a quest lobby, and `host=0` a non-host.',
    controls: [
        {
            kind: 'select',
            id: 'outcome',
            label: 'Outcome',
            options: [
                { value: 'victory', label: 'Victory' },
                { value: 'defeat', label: 'Defeat' },
            ],
            defaultValue: 'victory',
        },
        { kind: 'toggle', id: 'replay', label: 'Has a recording', defaultValue: true },
        { kind: 'toggle', id: 'quest', label: 'Quest lobby', defaultValue: false },
        { kind: 'toggle', id: 'host', label: 'Host', defaultValue: true },
    ],
    render: (values) => {
        const outcome = controlString(values, 'outcome');
        return (
            <EndScreensPreview
                key={outcome}
                outcome={outcome}
                replay={controlBoolean(values, 'replay')}
                quest={controlBoolean(values, 'quest')}
                host={controlBoolean(values, 'host')}
            />
        );
    },
};
