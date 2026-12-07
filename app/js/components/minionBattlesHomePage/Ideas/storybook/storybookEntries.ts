import type { StorybookEntry } from './storybookTypes';
import { RESOURCES_STORY } from './entries/resourcesStory';
import { RESEARCH_CARDS_STORY } from './entries/researchCardsStory';
import { GARDEN_HEART_STORY } from './entries/gardenHeartStory';
import { TERRAIN_STORY } from './entries/terrainStory';
import { EFFECTS_STORY } from './entries/effectsStory';
import { TURN_PLAQUE_STORY } from './entries/turnPlaqueStory';
import { BUFFS_STORY } from './entries/buffsStory';
import { OBJECTIVES_STORY } from './entries/objectivesStory';
import { GRAVITY_CIRCLES_STORY } from './entries/gravityCirclesStory';
import { LIGHT_CIRCLES_STORY } from './entries/lightCirclesStory';
import { WINDDANCER_STORY } from './entries/winddancerStory';
import { ABILITY_CARDS_STORY } from './entries/abilityCardsStory';
import { STORY_BUTTONS_STORY } from './entries/storyButtonsStory';
import { MISSION_MAP_STORY } from './entries/missionMapStory';
import { BATTLE_TIMELINE_STORY } from './entries/battleTimelineStory';
import { STORY_BACKDROPS_STORY } from './entries/storyBackdropsStory';

/**
 * Storybook entries, in left-list order. To add one, write an `entries/<name>Story.tsx` exporting a
 * {@link StorybookEntry} (render the real game components, never copies) and list it here.
 */
export const STORYBOOK_ENTRIES: readonly StorybookEntry[] = [RESOURCES_STORY, RESEARCH_CARDS_STORY, GARDEN_HEART_STORY, GRAVITY_CIRCLES_STORY, LIGHT_CIRCLES_STORY, WINDDANCER_STORY, TERRAIN_STORY, EFFECTS_STORY, TURN_PLAQUE_STORY, ABILITY_CARDS_STORY, BUFFS_STORY, OBJECTIVES_STORY, STORY_BUTTONS_STORY, STORY_BACKDROPS_STORY, MISSION_MAP_STORY, BATTLE_TIMELINE_STORY];
