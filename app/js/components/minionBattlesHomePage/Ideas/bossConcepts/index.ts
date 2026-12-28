/**
 * Boss ideas shown in the Storybook, one entry per concept. "Chapter 3 brainstorm" holds the ones being worked on;
 * "Upper left wing ideas" is the first round, kept for reference and marked deprecated in the left list.
 */
import type { StorybookEntry } from '../storybook/storybookTypes';
import type { BossConcept } from './conceptTypes';
import { bossConceptEntry } from './conceptEntry';
import { GAOL_CONCEPT } from './concepts/gaol';
import { JAILOR_CONCEPT } from './concepts/jailor';
import { KING_CONCEPT } from './concepts/king';
import { PRISON_WING_CONCEPT } from './concepts/prisonWing';
import { RAMPART_CONCEPT } from './concepts/rampart';
import { REST_CONCEPT } from './concepts/rest';
import { SHADOW_CONCEPT } from './concepts/shadow';

const CHAPTER_3: readonly BossConcept[] = [PRISON_WING_CONCEPT, JAILOR_CONCEPT, KING_CONCEPT];
const WING_IDEAS: readonly BossConcept[] = [GAOL_CONCEPT, RAMPART_CONCEPT, REST_CONCEPT, SHADOW_CONCEPT];

export const BOSS_CONCEPTS: readonly BossConcept[] = [...CHAPTER_3, ...WING_IDEAS];

export const CHAPTER_3_STORIES: readonly StorybookEntry[] = CHAPTER_3.map(bossConceptEntry);
export const WING_IDEA_STORIES: readonly StorybookEntry[] = WING_IDEAS.map((c) => ({ ...bossConceptEntry(c), deprecated: true }));
