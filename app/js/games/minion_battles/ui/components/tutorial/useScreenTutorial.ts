/**
 * Screen tutorials (`screen` trigger) for the local player outside battle: while `enabled`, shows the first
 * unfinished tutorial for `screen` from their account knowledge, and saves progress on Next / Skip.
 */
import { useEffect, useRef } from 'react';
import type { AccountKnowledgeMap } from '../../../../../accountKnowledge';
import type { MinionBattlesApi } from '../../../api/minionBattlesApi';
import { TUTORIALS } from '../../../storylines/tutorialRegistry';
import { findScreenTutorial, type ActiveTutorial } from '../../../tutorials/tutorialLogic';
import type { TutorialScreenId } from '../../../tutorials/tutorialTypes';
import { useTutorialRunner } from './useTutorialRunner';

interface UseScreenTutorialParams {
    api: Pick<MinionBattlesApi, 'recordTutorialProgress'>;
    screen: TutorialScreenId;
    knowledge: AccountKnowledgeMap;
    /** True while the screen is in the tutorial's situation; the tutorial hides (and stays unsaved) otherwise. */
    enabled: boolean;
    refetchUser?: () => Promise<void>;
}

export interface ScreenTutorialState {
    active: ActiveTutorial | null;
    next: () => void;
    skip: () => void;
}

export function useScreenTutorial({ api, screen, knowledge, enabled, refetchUser }: UseScreenTutorialParams): ScreenTutorialState {
    const runner = useTutorialRunner(api, refetchUser);
    const { activeRef, setCurrent } = runner;
    /** Tutorials already shown in this mount; never restarted before the account reload marks them done. */
    const shownRef = useRef<Set<string>>(new Set());

    useEffect(() => {
        if (!enabled || activeRef.current) return;
        const found = findScreenTutorial(TUTORIALS, knowledge, screen, shownRef.current);
        if (!found) return;
        shownRef.current.add(found.def.id);
        setCurrent(found);
    }, [enabled, knowledge, screen, activeRef, setCurrent]);

    return { active: enabled ? runner.active : null, next: runner.next, skip: runner.skip };
}
