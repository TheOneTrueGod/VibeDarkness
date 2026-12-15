/**
 * Chapter 2 ("The Surface") Mission Map grid.
 * The main questline snakes across rows 0–1 (four columns). Row 1's empty first column holds
 * a "Side Quest" box, left of Displacer, which stacks three optional quests down column 0 (rows 1-3).
 */

import type { CampaignMapRegionDef } from '../types';

export const WOD_CH2_MAP_X_ORIGIN = 100;
export const WOD_CH2_MAP_COL_SPACING = 220;
export const WOD_CH2_MAP_Y_ORIGIN = 150;
/** Questline rows. */
export const WOD_CH2_MAP_ROW_SPACING = 110;

export const WOD_CH2_MAP_X_COL0 = WOD_CH2_MAP_X_ORIGIN;
export const WOD_CH2_MAP_X_COL1 = WOD_CH2_MAP_X_ORIGIN + WOD_CH2_MAP_COL_SPACING;
export const WOD_CH2_MAP_X_COL2 = WOD_CH2_MAP_X_ORIGIN + WOD_CH2_MAP_COL_SPACING * 2;
export const WOD_CH2_MAP_X_COL3 = WOD_CH2_MAP_X_ORIGIN + WOD_CH2_MAP_COL_SPACING * 3;
export const WOD_CH2_MAP_X_COL4 = WOD_CH2_MAP_X_ORIGIN + WOD_CH2_MAP_COL_SPACING * 4;

export const WOD_CH2_MAP_Y_ROW0 = WOD_CH2_MAP_Y_ORIGIN;
export const WOD_CH2_MAP_Y_ROW1 = WOD_CH2_MAP_Y_ORIGIN + WOD_CH2_MAP_ROW_SPACING;
/** Side Quest box rows below the questline. */
export const WOD_CH2_MAP_Y_ROW2 = WOD_CH2_MAP_Y_ORIGIN + WOD_CH2_MAP_ROW_SPACING * 2;
export const WOD_CH2_MAP_Y_ROW3 = WOD_CH2_MAP_Y_ORIGIN + WOD_CH2_MAP_ROW_SPACING * 3;

/**
 * Side Quest box half-width: half the widest node title ("Investigate the Wildlife", about
 * 102px at the map's 10px font) plus about 20px of padding on each side.
 */
const SIDE_QUEST_BOX_HALF_WIDTH = 72;
/** Box top above the node centre: clears row 0's titles and leaves a line for the label. */
const SIDE_QUEST_BOX_ABOVE = 58;
/** Box bottom below the node centre: clears the node's title. */
const SIDE_QUEST_BOX_BELOW = 52;

/** "Side Quest" box around column 0, rows 1-3 (three nodes, left of Displacer). */
export const WOD_CH2_SIDE_QUEST_REGION: CampaignMapRegionDef = {
    x: WOD_CH2_MAP_X_COL0 - SIDE_QUEST_BOX_HALF_WIDTH,
    y: WOD_CH2_MAP_Y_ROW1 - SIDE_QUEST_BOX_ABOVE,
    width: SIDE_QUEST_BOX_HALF_WIDTH * 2,
    height: SIDE_QUEST_BOX_ABOVE + SIDE_QUEST_BOX_BELOW + (WOD_CH2_MAP_Y_ROW3 - WOD_CH2_MAP_Y_ROW1),
    label: 'Side Quest',
    // No nodeKind: the box draws in the default side-quest purple, not the red node theme.
};
