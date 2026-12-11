import { describe, expect, it } from 'vitest';
import '../../../abilities/AbilityRegistry';
import { CAMPSITE, CAMPSITE_CH3_TRAINING } from './campsite';
import { CORE_UPGRADE_CH3 } from './coreUpgrade';
import { TRAINING_GROUNDS } from '../missions/017_training_grounds';
import { CORE_AWAKENING } from '../missions/006_core_awakening';

describe('replacesResearchRewardOnReplay opt-in', () => {
    it.each([
        ['CAMPSITE', CAMPSITE],
        ['CAMPSITE_CH3_TRAINING', CAMPSITE_CH3_TRAINING],
        ['CORE_UPGRADE_CH3', CORE_UPGRADE_CH3],
    ])('%s replaces its research reward on replay', (_label, mission) => {
        expect(mission.replacesResearchRewardOnReplay).toBe(true);
    });

    it.each([
        ['TRAINING_GROUNDS', TRAINING_GROUNDS],
        ['CORE_AWAKENING', CORE_AWAKENING],
    ])('%s keeps the add-only research grant', (_label, mission) => {
        expect(mission.replacesResearchRewardOnReplay).toBeFalsy();
    });
});
