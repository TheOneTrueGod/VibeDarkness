/**
 * The shape of a boss wing concept: everything a wing needs to be judged before it is built. One concept is one
 * Storybook entry (`concepts/*.tsx`), drawn by `ConceptPage`. Concepts are proposals: nothing here is in the game,
 * except what is marked as built.
 */
import type { ReactNode } from 'react';
import type { TerrainArray } from '../../../../games/minion_battles/terrain/mapTools';
import type { DemoDef } from './demo/demoWorld';

/** How much work a mechanic is: few files, one overhauled subsystem, or many parts. */
export type ConceptSize = 'Low' | 'Medium' | 'Large';

/** How far a mission takes a mechanic: seen but harmless, met alone, mixed with others, or used by the boss. */
export type LadderStep = 'hint' | 'teach' | 'test' | 'boss';

export interface LadderRung {
    step: LadderStep;
    /** What the player meets there. */
    how: string;
}

export interface ConceptMechanic {
    id: string;
    name: string;
    /** What it does, plainly. */
    what: string;
    /** How players beat it. */
    answer: string;
    size: ConceptSize;
    /** One of my picks, and why (or, for the rest, what held it back). */
    pick: boolean;
    why: string;
    /** Mission id (or `boss`) to what it shows there. */
    ladder?: Record<string, LadderRung>;
    /** The demo that shows it. */
    demo?: string;
}

export type BeatKind = 'calm' | 'teach' | 'fight' | 'big';

export interface MissionBeat {
    kind: BeatKind;
    title: string;
    text: string;
}

export interface ConceptMission {
    id: string;
    name: string;
    /** `built`: in the game as described. `placeholder`: in the game with its map and a way out only. */
    status?: 'built' | 'placeholder';
    /** What stands there today. */
    replaces: string;
    objective: string;
    /** The one new thing this mission asks of players. */
    newThing: string;
    spawns: string;
    beats: readonly MissionBeat[];
    /** What the player leaves knowing about the boss. */
    leavesKnowing: string;
    /** Whether something here needs a tutorial, and what. */
    tutorial?: string;
    /** The mission's map (`ConceptMapView.id`) and the demos that show its parts. */
    map?: string;
    demos?: readonly string[];
}

export interface ConceptEnemy {
    name: string;
    sprite: string;
    status: 'in game' | 'new look' | 'new';
    stats: string;
    does: string;
    where: string;
    size: ConceptSize;
    /** The enemy side by side with others: today's version, the boss it takes after. */
    compare?: FightTimeline;
}

export interface BossPhase {
    name: string;
    /** Boss health at the start and end of the phase, 100 to 0. With `boss.clock`, how much of the fight is left. */
    from: number;
    to: number;
    /** What starts it, when that is not his health. */
    when?: string;
    text: string;
    uses: readonly string[];
    /** What players should be doing. */
    answer: string;
}

export interface StoryLine {
    text: string;
    speaker?: string;
    /** Sprites shown on the page, left to right. */
    cast?: readonly { sprite: string; size?: number; dim?: boolean }[];
    tint?: string;
}

export interface StoryScene {
    id: string;
    /** Where it plays, e.g. "Before Barracks Wing". */
    when: string;
    title: string;
    lines: readonly StoryLine[];
}

export interface OpenThread {
    question: string;
    options: readonly string[];
}

export type MapPropKind = 'bars' | 'lamp' | 'stake' | 'bed' | 'hearth' | 'bell' | 'table' | 'rug' | 'crack' | 'door' | 'water' | 'candle' | 'pillow';

export interface MapProp {
    kind: MapPropKind;
    col: number;
    row: number;
    w?: number;
    h?: number;
}

export interface MapMarker {
    n: number;
    col: number;
    row: number;
    title: string;
    text: string;
    kind?: 'place' | 'big' | 'enemy' | 'start';
}

export interface MapZone {
    label: string;
    color: string;
    /** 0..1, how solid the tint is. Default 0.16. */
    fill?: number;
    shape: { kind: 'ellipse'; col: number; row: number; rx: number; ry: number } | { kind: 'rect'; col: number; row: number; w: number; h: number };
}

export interface MapRoute {
    label: string;
    color: string;
    points: readonly (readonly [col: number, row: number])[];
    dashed?: boolean;
    /** A line, not a way to walk: thin, with no arrow head. */
    plain?: boolean;
}

export interface ConceptMapView {
    id: string;
    label: string;
    caption: string;
    terrain: () => TerrainArray;
    props?: readonly MapProp[];
    markers: readonly MapMarker[];
    zones?: readonly MapZone[];
    routes?: readonly MapRoute[];
    /** Tint over the whole map (night, a dream). */
    wash?: string;
}

export interface ConceptTheme {
    title: string;
    text: string;
    /** Where players see it. */
    seen: string;
}

/** The tabs of a concept's page. */
export type ConceptSectionId = 'overview' | 'demos' | 'story' | 'missions' | 'map' | 'mechanics' | 'boss' | 'enemies' | 'build';

/** What changes as the boss loses health: a column for each step, a row for each part of the fight. Blank is "not yet". */
export interface FightTimeline {
    /** What the columns are. His health when left out. */
    corner?: string;
    columns: readonly string[];
    rows: readonly { label: string; cells: readonly string[] }[];
}

/** How one part of the fight plays alone, with a friend, and with more. */
export interface PartyRow {
    what: string;
    solo: string;
    duo: string;
    more: string;
}

export interface BuildPiece {
    what: string;
    size: ConceptSize;
    note: string;
}

export interface BossConcept {
    id: string;
    name: string;
    wing: string;
    tagline: string;
    accent: string;
    pitch: readonly string[];
    boss: {
        name: string;
        sprite: string;
        size: string;
        health: string;
        speed: string;
        arena: string;
        /** The fight in one sentence. */
        line: string;
        phases: readonly BossPhase[];
        /** Set when phases follow something other than his health: what the two ends of the phase bar say. */
        clock?: { start: string; end: string };
        /** What every part of the fight has to respect. */
        rules?: readonly { title: string; text: string }[];
        timeline?: FightTimeline;
        party?: readonly PartyRow[];
        /** Extra notes under the phases. */
        notes?: readonly string[];
    };
    /** The demo shown on the overview. */
    heroDemo: string;
    themes: readonly ConceptTheme[];
    /** Short facts that place the concept: what it teaches for the Fallen King, what it risks. */
    verdict: readonly { label: string; text: string }[];
    story: { scenes: readonly StoryScene[]; threads: readonly OpenThread[] };
    missions: readonly ConceptMission[];
    maps: readonly ConceptMapView[];
    mechanics: readonly ConceptMechanic[];
    enemies: readonly ConceptEnemy[];
    demos: readonly DemoDef[];
    build: {
        reuse: readonly { what: string; where: string }[];
        fresh: readonly BuildPiece[];
        /** What is still open. */
        questions: readonly string[];
        /** What has been answered. */
        decisions?: readonly string[];
        /** The order to build it in, or it was built in. */
        steps?: readonly { what: string; text: string }[];
    };
    /** Anything extra on the overview, under the pitch. */
    aside?: ReactNode;
    /** The page's tabs in order, when not all of them in the usual order. */
    sections?: readonly ConceptSectionId[];
    /** Built since: the page is kept as the design behind it. */
    built?: boolean;
    /** Party sizes the demos can be watched with, the usual one first. */
    parties?: readonly number[];
}
