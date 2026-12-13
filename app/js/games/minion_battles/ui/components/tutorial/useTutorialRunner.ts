/**
 * The tutorial on screen and its Next / Skip buttons, saving progress on the player's account. Shared by
 * battle tutorials (`useBattleTutorial`) and screen tutorials (`useScreenTutorial`); they decide what starts.
 */
import { useCallback, useRef, useState } from 'react';
import type { TutorialProgress } from '../../../../../accountKnowledge';
import type { MinionBattlesApi } from '../../../api/minionBattlesApi';
import { progressAfterStep, type ActiveTutorial } from '../../../tutorials/tutorialLogic';
import type { TutorialDef } from '../../../tutorials/tutorialTypes';

export interface TutorialRunner {
    active: ActiveTutorial | null;
    /** Current tutorial, readable from callbacks without re-rendering. */
    activeRef: React.MutableRefObject<ActiveTutorial | null>;
    /** Show a tutorial (or none). Does not save anything. */
    setCurrent: (value: ActiveTutorial | null) => void;
    /** Finish the current step: save and move on, closing after the last one. */
    next: () => void;
    /** Save the tutorial as done and close it. */
    skip: () => void;
}

export function useTutorialRunner(
    api: Pick<MinionBattlesApi, 'recordTutorialProgress'>,
    /** Reload the account after progress is saved, so knowledge stays current. */
    refetchUser?: () => Promise<void>,
): TutorialRunner {
    const [active, setActive] = useState<ActiveTutorial | null>(null);
    const activeRef = useRef<ActiveTutorial | null>(null);

    const save = useCallback(
        (def: TutorialDef, progress: TutorialProgress) => {
            api.recordTutorialProgress({ key: def.knowledgeKey, tutorialId: def.id, ...progress })
                .then(() => refetchUser?.())
                .catch((err: unknown) => console.warn('[tutorial] failed to save progress', err));
        },
        [api, refetchUser],
    );

    const setCurrent = useCallback((value: ActiveTutorial | null) => {
        activeRef.current = value;
        setActive(value);
    }, []);

    const next = useCallback(() => {
        const current = activeRef.current;
        if (!current) return;
        const progress = progressAfterStep(current.def, current.step);
        save(current.def, progress);
        setCurrent(progress.done ? null : { def: current.def, step: progress.step });
    }, [save, setCurrent]);

    const skip = useCallback(() => {
        const current = activeRef.current;
        if (!current) return;
        save(current.def, { step: current.step, done: true });
        setCurrent(null);
    }, [save, setCurrent]);

    return { active, activeRef, setCurrent, next, skip };
}
