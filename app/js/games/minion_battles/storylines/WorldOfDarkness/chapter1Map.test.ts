/**
 * Chapter 1 Mission Map: nodes on the camp, road, cliff path, cave and east-wall crystal,
 * over a 3×3 segment block whose empty northwest is left blank.
 */

import { describe, expect, it } from 'vitest';
import { TerrainType } from '../../terrain/TerrainType';
import { listSegments } from '../../terrain/segmentRegistry';
import { buildSegmentGridBackground } from '../../ui/components/CharacterEditor/MissionMap/segmentGridBackground';
import { WOD_CH3_MIN_NODE_GAP_PX } from './chapter3Map';
import { CRYSTAL_POINTS, MAP_SEGMENT_50_50_CRYSTAL_CAVE } from './MapSegments/50_50_crystal_cave';
import { registerWorldOfDarknessSegments } from './registerSegments';
import { WorldOfDarknessStoryline } from './WorldOfDarkness';
import {
    CHAPTER_1_COMPLETION_ATTUNEMENT,
    CHAPTER_1_COMPLETION_VIGOR,
    CHAPTER_1_COMPLETION_METAL,
    WOD_CH1_CAVE_COL,
    WOD_CH1_CAVE_RESPITE_POSITION,
    WOD_CH1_CLIFF_ROW,
    WOD_CH1_CORE_AWAKENING_POSITION,
    WOD_CH1_DARK_AWAKENING_POSITION,
    WOD_CH1_FIND_FOOD_POSITION,
    WOD_CH1_FIND_FOOD_WEST_OF_CENTER_PX,
    WOD_CH1_MAP_BACKGROUND,
    WOD_CH1_MAP_COLS,
    WOD_CH1_MAP_ROWS,
    WOD_CH1_MONSTER_POSITION,
    WOD_CH1_PATH_COL,
    WOD_CH1_RESPITE_NORTH_OF_CORE_PX,
    WOD_CH1_TOWARDS_THE_LIGHT_POSITION,
    WOD_CH1_TUNNEL_ROW,
    WOD_CH1_WAKEUP_COL,
    chapter1TileCenter,
} from './chapter1Map';
import {
    DARK_AWAKENING,
    DARK_AWAKENING_VIGOR_REWARD,
    DARK_AWAKENING_METAL_REWARD,
} from './missions/001_dark_awakening';
import {
    TOWARDS_THE_LIGHT,
    TOWARDS_THE_LIGHT_ATTUNEMENT_REWARD,
    TOWARDS_THE_LIGHT_METAL_REWARD,
} from './missions/002_towards_the_light';
import {
    LIGHT_EMPOWERED,
    LIGHT_EMPOWERED_VIGOR_REWARD,
} from './missions/003_light_empowered';
import {
    CAVE_RESPITE,
    CAVE_RESPITE_ATTUNEMENT_REWARD,
    CAVE_RESPITE_VIGOR_REWARD,
    CAVE_RESPITE_METAL_REWARD,
} from './missions/004_cave_respite';
import { MONSTER, MONSTER_ATTUNEMENT_REWARD, MONSTER_HUNGER_RECOVERY } from './missions/005_monster';
import {
    CORE_AWAKENING,
    CORE_AWAKENING_ATTUNEMENT_REWARD,
    CORE_AWAKENING_VIGOR_REWARD,
    CORE_AWAKENING_METAL_REWARD,
} from './missions/006_core_awakening';
import { mergeResourceDeltas } from '../../../../campaignResources';

const CHAPTER_1_POSITIONS = [
    DARK_AWAKENING.mapPosition,
    TOWARDS_THE_LIGHT.mapPosition,
    LIGHT_EMPOWERED.mapPosition,
    CAVE_RESPITE.mapPosition,
    MONSTER.mapPosition,
    CORE_AWAKENING.mapPosition,
] as const;

describe('chapter 1 mission map', () => {
    it('places each mission on its ground', () => {
        expect(DARK_AWAKENING.mapPosition).toEqual(WOD_CH1_DARK_AWAKENING_POSITION);
        expect(TOWARDS_THE_LIGHT.mapPosition).toEqual(WOD_CH1_TOWARDS_THE_LIGHT_POSITION);
        expect(LIGHT_EMPOWERED.mapPosition).toEqual(WOD_CH1_FIND_FOOD_POSITION);
        expect(CAVE_RESPITE.mapPosition).toEqual(WOD_CH1_CAVE_RESPITE_POSITION);
        expect(MONSTER.mapPosition).toEqual(WOD_CH1_MONSTER_POSITION);
        expect(CORE_AWAKENING.mapPosition).toEqual(WOD_CH1_CORE_AWAKENING_POSITION);
    });

    it('centres the camp, road, cliff path and cave nodes on their tiles', () => {
        expect(WOD_CH1_DARK_AWAKENING_POSITION).toEqual(chapter1TileCenter(WOD_CH1_WAKEUP_COL, WOD_CH1_TUNNEL_ROW));
        expect(WOD_CH1_TOWARDS_THE_LIGHT_POSITION).toEqual(chapter1TileCenter(WOD_CH1_PATH_COL, WOD_CH1_TUNNEL_ROW));
        const cliffCenter = chapter1TileCenter(WOD_CH1_CAVE_COL, WOD_CH1_CLIFF_ROW);
        expect(WOD_CH1_FIND_FOOD_POSITION).toEqual({
            x: cliffCenter.x - WOD_CH1_FIND_FOOD_WEST_OF_CENTER_PX,
            y: cliffCenter.y,
        });
        expect(WOD_CH1_MONSTER_POSITION).toEqual({
            x: WOD_CH1_FIND_FOOD_POSITION.x,
            y: chapter1TileCenter(WOD_CH1_CAVE_COL, WOD_CH1_TUNNEL_ROW).y,
        });
    });

    it('puts cave respite just north of core awakening, on the east wall', () => {
        expect(WOD_CH1_CAVE_RESPITE_POSITION.x).toBe(WOD_CH1_CORE_AWAKENING_POSITION.x);
        expect(WOD_CH1_CORE_AWAKENING_POSITION.y - WOD_CH1_CAVE_RESPITE_POSITION.y).toBe(WOD_CH1_RESPITE_NORTH_OF_CORE_PX);
        expect(MAP_SEGMENT_50_50_CRYSTAL_CAVE[CRYSTAL_POINTS.crystal_5.row][CRYSTAL_POINTS.crystal_5.col]).not.toBe(TerrainType.Rock);
    });

    it('keeps node centres apart except monster and the crystal, which share the cave tile', () => {
        const close = new Set([WOD_CH1_MONSTER_POSITION, WOD_CH1_CORE_AWAKENING_POSITION]);
        for (let i = 0; i < CHAPTER_1_POSITIONS.length; i++) {
            for (let j = i + 1; j < CHAPTER_1_POSITIONS.length; j++) {
                const a = CHAPTER_1_POSITIONS[i];
                const b = CHAPTER_1_POSITIONS[j];
                expect(a).toBeDefined();
                expect(b).toBeDefined();
                if (!a || !b) continue;
                if (close.has(a) && close.has(b)) continue;
                expect(Math.hypot(a.x - b.x, a.y - b.y)).toBeGreaterThanOrEqual(WOD_CH3_MIN_NODE_GAP_PX);
            }
        }
    });

    it('draws the five real segments and leaves the empty northwest blank', () => {
        registerWorldOfDarknessSegments();
        const ch1 = WorldOfDarknessStoryline.chapters!.find((c) => c.id === 'wod_ch1');
        expect(ch1?.mapBackground).toEqual(WOD_CH1_MAP_BACKGROUND);

        const bg = buildSegmentGridBackground(WOD_CH1_MAP_BACKGROUND, listSegments());
        expect(bg.bounds).toEqual({
            x: 0,
            y: 0,
            width: WOD_CH1_MAP_COLS * WOD_CH1_MAP_BACKGROUND.tilePx,
            height: WOD_CH1_MAP_ROWS * WOD_CH1_MAP_BACKGROUND.tilePx,
        });

        const def = WOD_CH1_MAP_BACKGROUND;
        const drawn = new Set<string>();
        for (const r of bg.rects) {
            const row = def.row0 + Math.floor((r.y - def.originY) / def.tilePx);
            const first = Math.floor((r.x - def.originX) / def.tilePx);
            const last = Math.ceil((r.x + r.width - def.originX) / def.tilePx) - 1;
            for (let c = first; c <= last; c++) drawn.add(`${def.col0 + c}_${row}`);
        }
        expect([...drawn].sort()).toEqual(['48_50', '49_50', '50_48', '50_49', '50_50']);

        const northwest = bg.rects.find((r) => r.x <= 60 && 60 < r.x + r.width && r.y <= 60 && 60 < r.y + r.height);
        expect(northwest).toBeUndefined();
    });
});

describe('chapter 1 completion resource rewards', () => {
    it('grants attunement and metal on Towards the Light', () => {
        expect(TOWARDS_THE_LIGHT.completionRewards?.resourceDelta).toEqual({
            attunement: TOWARDS_THE_LIGHT_ATTUNEMENT_REWARD,
            metal: TOWARDS_THE_LIGHT_METAL_REWARD,
        });
    });

    it('grants vigor on Find some food', () => {
        expect(LIGHT_EMPOWERED.completionRewards?.resourceDelta).toEqual({
            vigor: LIGHT_EMPOWERED_VIGOR_REWARD,
        });
    });

    it('grants attunement on The Beast', () => {
        expect(MONSTER.completionRewards?.resourceDelta).toEqual({
            attunement: MONSTER_ATTUNEMENT_REWARD,
        });
    });

    it('recovers 100 Hunger for each player at the end of The Beast post-mission story', () => {
        expect(MONSTER_HUNGER_RECOVERY).toBe(100);
        const phrases = MONSTER.postMissionStory!.phrases;
        expect(phrases[phrases.length - 1]).toEqual({
            type: 'recover_hunger_auto',
            amount: MONSTER_HUNGER_RECOVERY,
        });
    });

    it('totals fifteen vigor, metal, and attunement across chapter 1', () => {
        const totals = mergeResourceDeltas(
            DARK_AWAKENING.completionRewards?.resourceDelta,
            TOWARDS_THE_LIGHT.completionRewards?.resourceDelta,
            LIGHT_EMPOWERED.completionRewards?.resourceDelta,
            CAVE_RESPITE.completionRewards?.resourceDelta,
            MONSTER.completionRewards?.resourceDelta,
            CORE_AWAKENING.completionRewards?.resourceDelta,
        );
        expect(totals).toEqual({
            vigor: CHAPTER_1_COMPLETION_VIGOR,
            metal: CHAPTER_1_COMPLETION_METAL,
            attunement: CHAPTER_1_COMPLETION_ATTUNEMENT,
        });
        expect(DARK_AWAKENING.completionRewards?.resourceDelta).toEqual({
            vigor: DARK_AWAKENING_VIGOR_REWARD,
            metal: DARK_AWAKENING_METAL_REWARD,
        });
        expect(CAVE_RESPITE.completionRewards?.resourceDelta).toEqual({
            vigor: CAVE_RESPITE_VIGOR_REWARD,
            metal: CAVE_RESPITE_METAL_REWARD,
            attunement: CAVE_RESPITE_ATTUNEMENT_REWARD,
        });
        expect(CORE_AWAKENING.completionRewards?.resourceDelta).toEqual({
            vigor: CORE_AWAKENING_VIGOR_REWARD,
            metal: CORE_AWAKENING_METAL_REWARD,
            attunement: CORE_AWAKENING_ATTUNEMENT_REWARD,
        });
    });
});
