/**
 * Story background image URLs for pre-mission story segments.
 * Import in mission defs to reference assets.
 */
import campfireUrl from './campfire.png';
import gatherPartyUrl from './gather_party.png';
import surfaceMetalDepositUrl from './surface_metal_deposit.jpg';
import foundBerriesUrl from './found_berries.jpg';
import whiskyCaveUrl from './whisky_cave.webp';
import forestLightUrl from './forest_light.webp';
import restFireMetalUrl from './rest_FireMetal.jpg';
import restMountainLakeUrl from './rest_MountainLake.jpg';
import restRuinsUrl from './rest_Ruins.jpg';
import restRiverUrl from './rest_River.jpg';

export const STORY_BACKGROUNDS = {
    campfire: campfireUrl,
    /** Default backdrop for the post-story “gather your party” wait screen. */
    gatherParty: gatherPartyUrl,
    /** Surface metal deposit random-story mission. */
    surfaceMetalDeposit: surfaceMetalDepositUrl,
    /** Found Berries random-story mission. */
    foundBerries: foundBerriesUrl,
    /** Towards the Light: the respite choice inside the crystal cave. */
    whiskyCave: whiskyCaveUrl,
    /** Core Awakening: light through the trees, behind the story and the core choice. */
    forestLight: forestLightUrl,
    /** Go Fishing: a still lake under the mountains (also one of the rest spots). */
    mountainLake: restMountainLakeUrl,
} as const;

/** Sets of backdrops a story picks one of per lobby (`backgroundImageChoices`). */
export const STORY_BACKGROUND_SETS = {
    /** Rest spots (campsite missions). */
    restSpot: [restFireMetalUrl, restMountainLakeUrl, restRuinsUrl, restRiverUrl],
} as const satisfies Record<string, readonly string[]>;
