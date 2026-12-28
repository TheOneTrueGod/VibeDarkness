import React from 'react';
import type { MinionBattlesApi } from '../../../../api/minionBattlesApi';
import { useUserData } from '../../../../../../user/UserDataProvider';
import ScreenTutorialOverlay from '../../../components/tutorial/ScreenTutorialOverlay';
import { useScreenTutorial } from '../../../components/tutorial/useScreenTutorial';
import { useKnownAbilitiesShown } from './PrepCenter';

/**
 * The Prepare screen's `prepKnownAbilities` tutorial (swap from Known Abilities, reorder the prepared bar),
 * shown once per account while the Known Abilities picker is up.
 */
export function PrepKnownAbilitiesTutorial({ api }: { api: MinionBattlesApi }) {
    const pickerShown = useKnownAbilitiesShown();
    const { user, refetch } = useUserData();
    const tutorial = useScreenTutorial({
        api,
        screen: 'prepKnownAbilities',
        knowledge: user?.knowledge,
        // Wait for the account, so an unloaded (empty) knowledge map never reads as "not seen yet".
        enabled: pickerShown && user != null,
        refetchUser: refetch,
    });
    if (!tutorial.active) return null;
    return <ScreenTutorialOverlay tutorial={tutorial.active} onNext={tutorial.next} onSkip={tutorial.skip} />;
}
