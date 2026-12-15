/**
 * Quest definition registry (QUEST_MAP) and lookup helpers.
 */

import type { QuestDef } from './questTypes';
import { SWARMLING_SOURCE } from './WorldOfDarkness/quests/swarmling_source';
import { SCAVENGE_THE_PLAINS } from './WorldOfDarkness/quests/scavenge_the_plains';
import { INVESTIGATE_THE_WILDLIFE } from './WorldOfDarkness/quests/investigate_the_wildlife';
import { SOUTH_GATE_SWARM_QUEST } from './WorldOfDarkness/quests/south_gate_swarm';
import { CRYSTAL_CORRUPTION_QUEST } from './WorldOfDarkness/quests/crystal_corruption';
import { FORAGE_THE_GARDEN } from './WorldOfDarkness/quests/forage_the_garden';
import { PICK_THE_ORCHARD } from './WorldOfDarkness/quests/pick_the_orchard';
import { RAID_THE_ICE_HOUSE } from './WorldOfDarkness/quests/raid_the_ice_house';

export const QUEST_MAP: Record<string, QuestDef> = {
    /** Plumbing / fixed-slot fixture; also a dedicated chapter 2 map node. */
    [SWARMLING_SOURCE.id]: SWARMLING_SOURCE,
    [SCAVENGE_THE_PLAINS.id]: SCAVENGE_THE_PLAINS,
    // Chapter 2 dedicated nodes: Crystal Corruption, South Gate Swarm, Investigate the Wildlife.
    [CRYSTAL_CORRUPTION_QUEST.id]: CRYSTAL_CORRUPTION_QUEST,
    [SOUTH_GATE_SWARM_QUEST.id]: SOUTH_GATE_SWARM_QUEST,
    [INVESTIGATE_THE_WILDLIFE.id]: INVESTIGATE_THE_WILDLIFE,
    /** Chapter 3 castle scavenging quests (dedicated map nodes). */
    [FORAGE_THE_GARDEN.id]: FORAGE_THE_GARDEN,
    /** Optional chapter 3 castle side quests that restore food (Side Quest box on the castle map). */
    [PICK_THE_ORCHARD.id]: PICK_THE_ORCHARD,
    [RAID_THE_ICE_HOUSE.id]: RAID_THE_ICE_HOUSE,
};

export function getQuestDef(questDefId: string): QuestDef | undefined {
    return QUEST_MAP[questDefId];
}

/** All registered quests for a campaign / storyline id. */
export function listQuestsForCampaign(campaignId: string): QuestDef[] {
    return Object.values(QUEST_MAP).filter((q) => q.campaignId === campaignId);
}
