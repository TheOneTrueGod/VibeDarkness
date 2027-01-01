import type { StorybookEntry, StorybookSection } from './storybookTypes';
import { RESOURCES_STORY } from './entries/resourcesStory';
import { RESEARCH_CARDS_STORY } from './entries/researchCardsStory';
import { GARDEN_HEART_STORY } from './entries/gardenHeartStory';
import { TERRAIN_STORY } from './entries/terrainStory';
import { EFFECTS_STORY } from './entries/effectsStory';
import { TURN_PLAQUE_STORY } from './entries/turnPlaqueStory';
import { TURN_PROMPTS_STORY } from './entries/turnPromptsStory';
import { BUFFS_STORY } from './entries/buffsStory';
import { OBJECTIVES_STORY } from './entries/objectivesStory';
import { GRAVITY_CIRCLES_STORY } from './entries/gravityCirclesStory';
import { LIGHT_CIRCLES_STORY } from './entries/lightCirclesStory';
import { WINDDANCER_STORY } from './entries/winddancerStory';
import { SINGULARITY_STORY } from './entries/singularityStory';
import { ABILITY_CARDS_STORY } from './entries/abilityCardsStory';
import { ABILITY_TIMELINE_STORY } from './entries/abilityTimelineStory';
import { STORY_BUTTONS_STORY } from './entries/storyButtonsStory';
import { PREP_ABILITIES_STORY } from './entries/prepAbilitiesStory';
import { CHARACTER_SELECT_STORY } from './entries/characterSelectStory';
import { STORY_CHOICES_STORY } from './entries/storyChoicesStory';
import { MISSION_MAP_STORY } from './entries/missionMapStory';
import { VICTORY_MAP_PICKER_STORY } from './entries/victoryMapPickerStory';
import { BATTLE_TIMELINE_STORY } from './entries/battleTimelineStory';
import { STORY_BACKDROPS_STORY } from './entries/storyBackdropsStory';
import { TERRAIN_DETAILS_STORY } from './entries/terrainDetailsStory';
import { BATTLE_DOCK_STORY } from './entries/battleDockStory';
import { BATTLE_LAYOUT_STORY } from './entries/battleLayoutStory';
import { BOTTOM_BAR_STORY } from './entries/bottomBarStory';
import { ISLAND_BAR_STORY } from './entries/islandBarStory';
import { COMBAT_LOG_STORY } from './entries/combatLogStory';
import { FISHING_MINIGAME_STORY } from './entries/fishingMinigameStory';
import { LOBBY_SETTINGS_STORY } from './entries/lobbySettingsStory';
import { PLAN_DIAGRAMS_STORY } from './entries/planDiagramsStory';
import { CORPSES_STORY } from './entries/corpsesStory';
import { ACTIVE_FRAME_LOCK_AUDIT_STORY } from './entries/activeFrameLockAuditStory';
import { WIZARDS_TOWER_STORY } from './entries/wizardsTowerStory';
import { MISSION_FURNISHINGS_STORY } from './entries/missionFurnishingsStory';
import { END_SCREENS_STORY } from './entries/endScreensStory';
import { REALTIME_HUD_STORY } from './entries/realtimeHudStory';
import { REALTIME_COOLDOWN_RING_STORY } from './entries/realtimeCooldownRingStory';
import { SCENE_CAMERA_STORY } from './entries/sceneCameraStory';
import { FALLEN_KING_STORY } from './entries/fallenKingStory';
import { JAILOR_EFFECTS_STORY } from './entries/jailorEffectsStory';
import { CASTLE_TRAPS_STORY } from './entries/castleTrapsStory';
import { SHELTER_STRIKE_STORY } from './entries/shelterStrikeStory';
import { CHAPTER_3_STORIES, WING_IDEA_STORIES } from '../bossConcepts';

/** A section's entries sorted by name, as the left list shows them. */
function byName(entries: readonly StorybookEntry[]): readonly StorybookEntry[] {
    return [...entries].sort((a, b) => a.name.localeCompare(b.name));
}

/**
 * Storybook sections, in left-list order; each section's entries are sorted by name. To add an entry, write an
 * `entries/<name>Story.tsx` exporting a {@link StorybookEntry} (render the real game components, never copies)
 * and list it in the section it belongs to.
 */
export const STORYBOOK_SECTIONS: readonly StorybookSection[] = ([
    {
        id: 'ability-effects',
        label: 'Ability effects',
        entries: [GRAVITY_CIRCLES_STORY, LIGHT_CIRCLES_STORY, WINDDANCER_STORY, SINGULARITY_STORY, EFFECTS_STORY, CORPSES_STORY, ACTIVE_FRAME_LOCK_AUDIT_STORY, WIZARDS_TOWER_STORY, FALLEN_KING_STORY, JAILOR_EFFECTS_STORY, CASTLE_TRAPS_STORY, SHELTER_STRIKE_STORY],
    },
    {
        id: 'battle-ui',
        label: 'Battle UI Components',
        entries: [TURN_PLAQUE_STORY, TURN_PROMPTS_STORY, ABILITY_CARDS_STORY, ABILITY_TIMELINE_STORY, RESOURCES_STORY, BUFFS_STORY, OBJECTIVES_STORY, BATTLE_TIMELINE_STORY, BATTLE_DOCK_STORY, BATTLE_LAYOUT_STORY, BOTTOM_BAR_STORY, ISLAND_BAR_STORY, COMBAT_LOG_STORY, TERRAIN_DETAILS_STORY, REALTIME_HUD_STORY, REALTIME_COOLDOWN_RING_STORY, SCENE_CAMERA_STORY],
    },
    {
        id: 'menu-ui',
        label: 'Menu UI Components',
        entries: [LOBBY_SETTINGS_STORY, RESEARCH_CARDS_STORY, MISSION_MAP_STORY, CHARACTER_SELECT_STORY, PREP_ABILITIES_STORY, STORY_BUTTONS_STORY, STORY_CHOICES_STORY, STORY_BACKDROPS_STORY, FISHING_MINIGAME_STORY, VICTORY_MAP_PICKER_STORY, END_SCREENS_STORY],
    },
    {
        id: 'other',
        label: 'Other',
        entries: [TERRAIN_STORY, MISSION_FURNISHINGS_STORY, GARDEN_HEART_STORY, PLAN_DIAGRAMS_STORY],
    },
    {
        id: 'chapter-3-brainstorm',
        label: 'Chapter 3 brainstorm',
        entries: CHAPTER_3_STORIES,
    },
    {
        id: 'upper-left-wing',
        label: 'Upper left wing ideas',
        entries: WING_IDEA_STORIES,
    },
] satisfies StorybookSection[]).map((section) => ({ ...section, entries: byName(section.entries) }));

/** Every entry, in left-list order (the sections flattened). The first one is the default page. */
export const STORYBOOK_ENTRIES: readonly StorybookEntry[] = STORYBOOK_SECTIONS.flatMap((s) => s.entries);
