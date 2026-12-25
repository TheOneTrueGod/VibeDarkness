/** Idea 1: the royal rooms turned into a prison, and the Jailor who still runs it. */
import { TerrainType } from '../../../../../games/minion_battles/terrain/TerrainType';
import { fillEllipse, type TerrainArray } from '../../../../../games/minion_battles/terrain/mapTools';
import { UNIT_SPRITE_URLS } from '../../../../../games/minion_battles/game/units/unit_defs/unitSprites';
import type { BossConcept, MapProp } from '../conceptTypes';
import { CONCEPT_SPRITES } from '../conceptSprites';
import { castleBlock, overlay } from '../castleBase';
import { paint } from '../demo/rooms';
import { GAOL_DEMOS } from './gaolDemos';

const { Brick, Gravel, Dirt, Rock, ShallowWater, Water } = TerrainType;

/** First column (or row) of each four-wide cell along a side. */
const TOP_CELLS = [7, 12, 17, 22, 27, 32];
const WEST_CELLS = [13, 18, 23, 28];
/** Cells standing open, as `side-index`; the rest are barred. */
const OPEN = new Set(['top-1', 'top-4', 'east-0', 'east-3', 'bottom-2', 'bottom-5', 'west-1', 'west-3']);

function gaolTerrain(): TerrainArray {
    let t = paint(
        castleBlock(59, 44, 2, 2),
        [1, 1, 42, 42, Brick],
        [7, 7, 30, 30, Gravel],
        [8, 8, 28, 1, Dirt],
        [8, 35, 28, 1, Dirt],
        [8, 8, 1, 28, Dirt],
        [35, 8, 1, 28, Dirt],
        [10, 10, 24, 24, Brick],
    );
    t = fillEllipse(t, { col: 11, row: 11 }, { col: 32, row: 32 }, Gravel);
    t = paint(
        t,
        [9, 21, 26, 2, Dirt],
        [21, 9, 2, 26, Dirt],
        // Pillars the last phase needs.
        [15, 15, 2, 2, Rock],
        [27, 15, 2, 2, Rock],
        [15, 27, 2, 2, Rock],
        [27, 27, 2, 2, Rock],
        // The way in, from the guard room.
        [0, 10, 7, 2, Dirt],
        // Corner rooms, open to the corridor.
        [1, 1, 5, 5, Gravel],
        [38, 1, 5, 5, Gravel],
        [1, 38, 5, 5, ShallowWater],
        [2, 39, 3, 3, Water],
        [38, 38, 5, 5, Gravel],
        [5, 5, 3, 3, Gravel],
        [36, 5, 3, 3, Gravel],
        [5, 36, 3, 3, ShallowWater],
        [36, 36, 3, 3, Gravel],
        ...TOP_CELLS.flatMap((c) => [[c, 1, 4, 5, Gravel], [c + 1, 6, 2, 1, Dirt], [c, 38, 4, 5, Gravel], [c + 1, 37, 2, 1, Dirt]] as const),
        ...TOP_CELLS.flatMap((r) => [[38, r, 5, 4, Gravel], [37, r + 1, 1, 2, Dirt]] as const),
        ...WEST_CELLS.flatMap((r) => [[1, r, 5, 4, Gravel], [6, r + 1, 1, 2, Dirt]] as const),
    );
    return t;
}

function gaolProps(): MapProp[] {
    const bars: MapProp[] = [];
    TOP_CELLS.forEach((c, i) => {
        if (!OPEN.has(`top-${i}`)) bars.push({ kind: 'bars', col: c + 1, row: 6, w: 2, h: 1 });
        if (!OPEN.has(`bottom-${i}`)) bars.push({ kind: 'bars', col: c + 1, row: 37, w: 2, h: 1 });
        if (!OPEN.has(`east-${i}`)) bars.push({ kind: 'bars', col: 37, row: c + 1, w: 1, h: 2 });
    });
    WEST_CELLS.forEach((r, i) => {
        if (!OPEN.has(`west-${i}`)) bars.push({ kind: 'bars', col: 6, row: r + 1, w: 1, h: 2 });
    });
    return [
        ...bars,
        { kind: 'bars', col: 10, row: 21, w: 1, h: 2 },
        { kind: 'bars', col: 33, row: 21, w: 1, h: 2 },
        { kind: 'bars', col: 21, row: 10, w: 2, h: 1 },
        { kind: 'bars', col: 21, row: 33, w: 2, h: 1 },
        { kind: 'bed', col: 1.3, row: 1.3, w: 3, h: 3.6 },
        { kind: 'table', col: 39, row: 39.5, w: 3, h: 1.4 },
        { kind: 'rug', col: 39, row: 1.6, w: 3, h: 3 },
        ...[[21.5, 14], [29, 21.5], [21.5, 29], [14, 21.5]].map(([col, row]) => ({ kind: 'stake' as const, col, row })),
        ...[[8, 8], [35, 8], [8, 35], [35, 35], [21, 7], [21, 36]].map(([col, row]) => ({ kind: 'lamp' as const, col, row })),
    ];
}

const JAILOR = CONCEPT_SPRITES.jailor;
const WARDEN = UNIT_SPRITE_URLS.iron_warden;
const HUSK = UNIT_SPRITE_URLS.husk;
const KING = UNIT_SPRITE_URLS.chess_king;

export const GAOL_CONCEPT: BossConcept = {
    id: 'wing-idea-gaol',
    name: '1. The Gaol (Jailor)',
    wing: 'Upper left wing as a prison the king built inside his own rooms.',
    tagline: 'The king moved his prisoners into his own rooms, because he wanted them where he could hear them.',
    accent: '#ffb44d',
    pitch: [
        'He stopped trusting people one at a time. The dungeon was too far away to listen to, so he had cells built round his own bedchamber, and gave one man a list and a ring of keys.',
        'The wing is a ring of cells round a yard. You see the Jailor through the bars long before you fight him, walking his rounds and counting.',
        'Everything here is about how much room you have. First corridors, then short chains with easy attacks, then the yard, where he takes your room away while the attacks get harder.',
    ],
    heroDemo: 'leash',
    boss: {
        name: 'The Jailor',
        sprite: JAILOR,
        size: 'Giant (30 px)',
        health: '200 per player',
        speed: '42, slow and steady',
        arena: 'Round yard, 22 tiles across, 4 pillars',
        line: 'He takes your space away, and every attack still leaves you one safe spot in what remains.',
        phases: [
            {
                name: 'Intake',
                from: 100,
                to: 65,
                text: 'One player at a time is shackled for a round, and he attacks their circle.',
                uses: ['Shackle, on the player furthest from him', 'Execution Slam and the hook, both met on the Iron Warden', 'Charge at whoever is free'],
                answer: 'Read where the gap is. Break the stake for a friend, or stretch your chain across his charge.',
            },
            {
                name: 'Lockdown',
                from: 65,
                to: 30,
                text: 'The bell tolls and bars split the yard in three. Turnkeys come out of the cells to chain whoever is on their own.',
                uses: ['Lockdown bars with red and green lamps', 'Two shackles at once', 'Two Turnkeys, once'],
                answer: 'Choose your part together before the bars rise, then clear the Turnkey in your part first.',
            },
            {
                name: 'The Last Name',
                from: 30,
                to: 0,
                text: 'He drops the list. Every chain is now in his own hands, and he pulls.',
                uses: ['Reel in, everyone at once', 'Big slam at his feet', 'If you freed prisoners earlier, they grab the chains and hold him for 4 seconds, once'],
                answer: 'Put a pillar between you and him so the chain catches. Trip him whenever he charges.',
            },
        ],
        notes: [
            'The fairness rule: any pattern used on a chained player must have a safe spot inside a three-tile circle, wherever the stake is. A test can check this for every attack he has.',
            'Solo, the stake cannot be broken by a friend, so it breaks to about three hits of your own. Tripping him works alone because Turnkeys can be the bait for his charge.',
        ],
    },
    themes: [
        { title: 'He wanted to hear them', text: 'Listening tubes run from each cell to one chair. The rooms are still a palace: rugs under the bars, a chandelier over the yard.', seen: 'The Listening Room, the pipes along the corridor, the cell with his bed in it.' },
        { title: 'A list of names', text: 'The crimes start as crimes and end as "looked at me". The names get closer to him. The last line is blank.', seen: 'The ledger in the barracks, tally marks on the walls, the Jailor counting out loud.' },
        { title: 'Who is locked in?', text: 'The last cell is lined with velvet and locks from both sides. It is the king’s own.', seen: 'The bed in the north-west cell, and what opens after the fight.' },
    ],
    verdict: [
        { label: 'What it does best', text: 'It is the clearest fit for steady teaching: shackle traps, then a small enemy with the shackle, then the boss with it. Each step uses the same rule.' },
        { label: 'For the Fallen King', text: 'Teaches time dilation in one marked cell, and teaches players to look for the safe spot in a small space, which any super attack will need.' },
        { label: 'Fits the story', text: 'The tower already has the king asking for a cage and striking out names. This is where those people went.' },
        { label: 'The risk', text: 'Losing movement feels bad if it happens too often. So one round at most, never twice in a row on the same player, and always something useful to do while chained.' },
        { label: 'Uses what you have', text: 'The Iron Warden is already built and called a "gaoler", but no mission uses him.' },
    ],
    story: {
        scenes: [
            {
                id: 'intake',
                when: 'Before mission 1',
                title: 'The ledger',
                lines: [
                    { text: 'The barracks door is barred. The bar is on the outside.', tint: '#3b2a14' },
                    { text: 'Inside, the bunks are made. On each pillow lies a belt, folded, with the buckle cut off.', tint: '#3b2a14' },
                    { text: 'A ledger lies open on the table. Name. Crime. Door.', tint: '#4a3416' },
                    { text: 'The first page is thieves. The second page is cooks, and a stable boy. Under crime, someone has written: looked at me.', tint: '#4a3416' },
                    { text: 'Above you, something heavy drags across the floor. It stops. It starts to count.', cast: [{ sprite: JAILOR, dim: true, size: 130 }], tint: '#2a1c10' },
                ],
            },
            {
                id: 'echo',
                when: 'Echo in mission 2, on the wall walk',
                title: 'Bring them up',
                lines: [
                    { text: 'The torches go still. Two figures stand at the gallery rail, made of light.', cast: [{ sprite: KING }, { sprite: WARDEN }], tint: '#1d3350' },
                    { speaker: 'The King', text: 'I cannot hear them from down there.', cast: [{ sprite: KING, size: 124 }, { sprite: WARDEN, dim: true }], tint: '#1d3350' },
                    { speaker: 'A man with keys', text: 'They are not saying anything, sire. They are asleep.', cast: [{ sprite: KING, dim: true }, { sprite: WARDEN, size: 124 }], tint: '#1d3350' },
                    { speaker: 'The King', text: 'That is what they want you to think. Bring them up. Put them round my bed.', cast: [{ sprite: KING, size: 124 }, { sprite: WARDEN, dim: true }], tint: '#1d3350' },
                ],
            },
            {
                id: 'cells',
                when: 'Before mission 3',
                title: 'Round his bed',
                lines: [
                    { text: 'These were the king’s rooms. There is still a carpet. The bars go straight through it.', tint: '#3a2320' },
                    { text: 'Brass pipes run along the wall, one from every cell. They all lead to the same chair.', tint: '#3a2320' },
                    { text: 'You put your ear to one. Someone is breathing. Then, very quietly: "Is he gone?"', cast: [{ sprite: HUSK, dim: true }], tint: '#241a24' },
                    { text: 'Through the bars, in the round yard, a figure in plate walks its circle. It does not look up. It has not finished counting.', cast: [{ sprite: JAILOR, size: 150 }], tint: '#4a2f12' },
                ],
            },
            {
                id: 'last',
                when: 'Before the boss',
                title: 'One line left',
                lines: [
                    { text: 'The yard gate is open. It was not open a moment ago.', tint: '#3a2320' },
                    { text: 'He stands in the middle with the list in his hand. Every name is crossed out but the last. The last line is blank.', cast: [{ sprite: JAILOR, size: 150 }], tint: '#4a2f12' },
                    { text: 'He looks at you for a long time. Then he takes out his pen.', cast: [{ sprite: JAILOR, size: 170 }], tint: '#5a3510' },
                ],
            },
            {
                id: 'after',
                when: 'After the boss',
                title: 'The velvet cell',
                lines: [
                    { text: 'The keys fall. All over the wing, doors swing open. Nobody comes out.', tint: '#2a2434' },
                    { text: 'One cell is not like the others. It is lined with velvet. There is a bed in it, and a crown-shaped dent in the pillow.', tint: '#3a1d2c' },
                    { text: 'The lock is on both sides of the door.', tint: '#3a1d2c' },
                    { text: 'On the inside, at the height of a man kneeling, are scratches.', tint: '#1c1220' },
                ],
            },
        ],
        threads: [
            { question: 'Why did the king lock himself in at night?', options: ['He was afraid of someone in the castle.', 'He was afraid of what he did when he slept.', 'Something asked him to, and he obeyed.'] },
            { question: 'What was he listening for?', options: ['A traitor. There never was one.', 'A voice he heard at night, to find which cell it came from.', 'Proof that he was not the only one hearing it.'] },
            { question: 'Is there anyone left alive in the cells?', options: ['No. The breathing is the darkness.', 'One person, who could become a camp character.', 'The one person he was right about.'] },
        ],
    },
    missions: [
        {
            id: 'intake',
            name: 'The Intake',
            replaces: 'Takes the place of Barracks Wing (barracks yard to portcullis hall).',
            objective: 'Fight through the barracks and the portcullis hall. Defeat the Iron Warden at the winch.',
            newThing: 'The hook: a chain in a straight line. Step aside or stand behind stone.',
            spawns: 'Husks asleep in the bunks, Dark Wolves in the drill square, one Iron Warden.',
            beats: [
                { kind: 'calm', title: 'Made beds', text: 'The south bunkhouse is quiet. Husks stand by their beds and wake only if bumped or hurt.' },
                { kind: 'fight', title: 'Drill square', text: 'Wolves come in from the yard. Nothing new: this is the warm-up.' },
                { kind: 'teach', title: 'The hook', text: 'The Warden waits at the far end of the portcullis hall and throws his hook down its length. The pillars are there to hide behind.' },
                { kind: 'big', title: 'The portcullis falls', text: 'It drops between the party and the way out. The Warden walks to the winch and hangs up his keys. You have been taken in.' },
            ],
            leavesKnowing: 'Chains fly straight. Stone stops them. Someone upstairs is counting.',
        },
        {
            id: 'walk',
            name: 'The Long Walk',
            replaces: 'Takes the place of West Wall Walk (sally port, murder-hole galleries, guard room).',
            objective: 'Climb the galleries to the guard room.',
            newThing: 'Shackle traps: iron rings in the floor that chain whoever steps on them for half a round.',
            spawns: 'Husks in the galleries, Swarmlings through the murder holes, one Iron Warden at the top.',
            beats: [
                { kind: 'calm', title: 'A ring in the floor', text: 'The first trap has already caught a husk. It walks in its little circle. The circle is drawn on the floor for you.' },
                { kind: 'teach', title: 'Your turn', text: 'Traps lie across a 2-wide gallery. One slow slam comes from above on a fixed beat, and there is always room in the circle to miss it.' },
                { kind: 'fight', title: 'Chained and busy', text: 'The middle gallery has traps and Swarmlings together. Chained players hold the line while the others move.' },
                { kind: 'big', title: 'Bring them up', text: 'Time stops, and the echo of the king gives the order that filled this wing.' },
            ],
            leavesKnowing: 'A chain is three tiles long, it wears off, and there is always a safe spot in the circle.',
        },
        {
            id: 'cells',
            name: 'The Cell Block',
            replaces: 'Takes the place of Royal Chambers, on the redrawn map.',
            objective: 'Take three keys from the Turnkeys. Open the yard.',
            newThing: 'The Turnkey: a small enemy with the shackle, and a stake that friends can break.',
            spawns: 'Three Turnkeys, husks behind the bars, two Iron Wardens on patrol, Cell Rats in the drowned corner.',
            beats: [
                { kind: 'teach', title: 'The first Turnkey', text: 'Alone in an open cell. It chains one player and runs. The stake has a health bar.' },
                { kind: 'calm', title: 'The Listening Room', text: 'The chair where all the pipes meet. Interact to hear three cells, one line each. One of them is not a person.' },
                { kind: 'fight', title: 'Slow time', text: 'The second key hangs in the cell where time crawls. Bolts come through the bars at a third of their speed.' },
                { kind: 'big', title: 'Lockdown', text: 'Taking the third key rings the bell. Bars drop all through the block, and the party is cut in two until each side finds a lever.' },
                { kind: 'big', title: 'He looks up', text: 'All mission he has walked his circle in the yard, on the other side of the bars. When the last key turns, he stops, and looks at you.' },
            ],
            leavesKnowing: 'Break the stake, pick your side before the bars drop, and he has seen you.',
        },
        {
            id: 'yard',
            name: 'The Last Name',
            replaces: 'Takes the place of Royal Bedchamber (the Alpha Wolf stand-in).',
            objective: 'Defeat the Jailor.',
            newThing: 'Nothing until the last phase, when the leash you know is in his hand.',
            spawns: 'The Jailor, two Turnkeys at 65%.',
            beats: [
                { kind: 'calm', title: 'The blank line', text: 'He writes your name. The gate shuts behind you.' },
                { kind: 'fight', title: 'Intake and Lockdown', text: 'Shackles, charge, bars: everything from the way here, now from one enemy.' },
                { kind: 'big', title: 'The prisoners’ answer', text: 'If you opened cells in the last mission, hands come through the bars in phase 3 and hold his chains for 4 seconds.' },
                { kind: 'big', title: 'The velvet cell', text: 'The last door opens. It is the king’s own cell.' },
            ],
            leavesKnowing: 'The king was a prisoner here too. Whose is up to you.',
        },
    ],
    maps: [
        {
            id: 'block',
            label: 'The Cell Block',
            caption: 'The four royal rooms redrawn as a ring of cells round one yard, 44 by 44 tiles. The way in from the guard room stays where it is. Missions 3 and 4 both use this map: first the ring, then the yard.',
            terrain: gaolTerrain,
            props: gaolProps(),
            zones: [
                { label: 'The yard (boss)', color: '#ffb44d', shape: { kind: 'ellipse', col: 22, row: 22, rx: 11, ry: 11 } },
                { label: 'Slow cell', color: '#7aa8ff', shape: { kind: 'rect', col: 38, row: 17, w: 5, h: 4 } },
            ],
            routes: [{ label: 'Mission 3', color: '#4ECDC4', points: [[1, 11], [8.5, 11], [8.5, 8.5], [35.5, 8.5], [35.5, 35.5], [8.5, 35.5], [8.5, 22], [13, 22]] }],
            markers: [
                { n: 1, col: 3, row: 11, kind: 'start', title: 'The way in', text: 'From the guard room, as today. A gate shuts behind you.' },
                { n: 2, col: 3.4, row: 4.6, title: 'The velvet cell', text: 'The king’s own bed. Shut until the Jailor falls.' },
                { n: 3, col: 13.5, row: 3, kind: 'enemy', title: 'First Turnkey', text: 'One small fight in one open cell, to learn the stake.' },
                { n: 4, col: 40.5, row: 5, title: 'The Listening Room', text: 'All the pipes lead to a chair on a rug.' },
                { n: 5, col: 40.5, row: 19.9, title: 'The slow cell', text: 'Second key. Time runs at a third of its speed in here.' },
                { n: 6, col: 40.5, row: 41.5, kind: 'big', title: 'His desk', text: 'Third key. Taking it rings the bell and starts the lockdown.' },
                { n: 7, col: 3.5, row: 40.5, kind: 'enemy', title: 'The drowned corner', text: 'The old baths. Cell Rats, and a lever.' },
                { n: 8, col: 22, row: 22, kind: 'big', title: 'The round yard', text: 'Four stakes, four pillars, three bar lines. You see it through the bars from every side of the ring.' },
            ],
        },
        {
            id: 'approach',
            label: 'The whole wing',
            caption: 'All four missions on today’s map, with the four royal rooms redrawn. The barracks, portcullis hall and wall walk keep their layout.',
            terrain: () => overlay(castleBlock(58, 44, 3, 3), gaolTerrain(), 22, 0),
            routes: [
                { label: '1. The Intake', color: '#4ade80', points: [[54, 64], [54, 54], [44, 54], [24, 54]] },
                { label: '2. The Long Walk', color: '#60a5fa', points: [[20, 54], [20, 24], [17, 24], [17, 41.5], [14, 41.5], [14, 11], [20, 11]] },
                { label: '3 and 4. The cells and the yard', color: '#ffb44d', points: [[22, 11], [30.5, 11], [30.5, 22], [40, 22]] },
            ],
            markers: [
                { n: 1, col: 54, row: 56, kind: 'start', title: 'Barracks yard', text: 'Bunkhouses on both sides, drill square in the south.' },
                { n: 2, col: 33, row: 54, kind: 'big', title: 'Portcullis hall', text: 'The Iron Warden, and the gate that drops behind you.' },
                { n: 3, col: 20, row: 36, title: 'Murder-hole galleries', text: 'Three narrow lanes: where shackle traps matter most.' },
                { n: 4, col: 15, row: 14, title: 'Guard room', text: 'Top of the walk, then the walls campsite.' },
                { n: 5, col: 44, row: 22, kind: 'big', title: 'The yard', text: 'The Jailor.' },
            ],
        },
    ],
    mechanics: [
        {
            id: 'leash', name: 'Shackle', pick: true, size: 'Medium', demo: 'leash',
            what: 'Your idea. A chain holds a hero within 3 tiles of a stake for 1 round. They can still move, attack and use cards inside it.',
            answer: 'Find the gap each attack leaves in the circle.',
            why: 'It is the heart of the wing, and it works as a trap, a small enemy and a boss attack.',
            ladder: {
                walk: { step: 'teach', how: 'Floor traps, half a round, one slow slam.' },
                cells: { step: 'test', how: 'Turnkeys do it while husks close in.' },
                yard: { step: 'test', how: 'Real attacks aimed at the circle.' },
                boss: { step: 'boss', how: 'One player, then two.' },
            },
        },
        {
            id: 'stake', name: 'Breakable stake', pick: true, size: 'Low', demo: 'leash',
            what: 'The stake has health. Friends can break it to free you early.',
            answer: 'Decide: hit the boss, or free your friend.',
            why: 'Gives the players who are not chained a real choice every time.',
            ladder: {
                cells: { step: 'teach', how: 'First Turnkey, alone, with a health bar on the stake.' },
                yard: { step: 'test', how: 'He guards the stake with his sweep.' },
                boss: { step: 'boss', how: 'Two stakes at once: pick one.' },
            },
        },
        {
            id: 'clothesline', name: 'Trip him with your chain', pick: true, size: 'Medium', demo: 'clothesline',
            what: 'A tight chain trips whoever charges across it: 4 seconds down, double damage taken.',
            answer: 'Run to the end of the chain so it crosses his path.',
            why: 'My favourite. Being chained becomes something you want when he is about to charge.',
            ladder: {
                walk: { step: 'hint', how: 'A wolf runs into the chained husk’s chain and falls.' },
                cells: { step: 'teach', how: 'An Iron Warden charges past a Turnkey’s chain.' },
                boss: { step: 'boss', how: 'The main way to open him up.' },
            },
        },
        {
            id: 'lockdown', name: 'Lockdown bars', pick: true, size: 'Medium', demo: 'lockdown',
            what: 'A bell tolls, lines light up, and bars rise along them for a few seconds.',
            answer: 'Pick your side while the bell rings.',
            why: 'Asks for a decision before the danger, not a quick dodge. Good for turn based play.',
            ladder: {
                intake: { step: 'hint', how: 'The portcullis drops behind you.' },
                cells: { step: 'teach', how: 'The bell splits the party in two.' },
                boss: { step: 'boss', how: 'Phase 2: the yard in three parts.' },
            },
        },
        {
            id: 'reel', name: 'Reel in', pick: true, size: 'Medium', demo: 'reel',
            what: 'The chains are fixed to him instead of the floor, and get shorter. A big slam waits at his feet.',
            answer: 'Put a pillar in the way so the chain catches.',
            why: 'The last phase changes one rule players already know, so it is new without needing teaching.',
            ladder: {
                intake: { step: 'hint', how: 'The Warden’s hook pulls you, and pillars stop it.' },
                boss: { step: 'boss', how: 'Phase 3, everyone at once.' },
            },
        },
        {
            id: 'sentence', name: 'Serving time', pick: true, size: 'Medium', demo: 'sentence',
            what: 'A cell where time runs at a third of its speed for everything inside.',
            answer: 'Walk round slow shots. Leave before the fast ones outside catch up with you.',
            why: 'This wing is where time dilation has to be introduced, and a marked room is the gentlest way.',
            ladder: {
                cells: { step: 'teach', how: 'The second key hangs in it.' },
                boss: { step: 'boss', how: 'Phase 2: one of the three parts is slow.' },
            },
        },
        {
            id: 'riot', name: 'Prison riot', pick: true, size: 'Medium',
            what: 'Cells you open in mission 3 pay you back in the boss fight: prisoners hold his chains once.',
            answer: 'Spend time opening cells, or do not.',
            why: 'Gives one mission a reason to matter in the next.',
            ladder: {
                cells: { step: 'hint', how: 'Three side cells can be opened. Nobody says why yet.' },
                boss: { step: 'boss', how: 'Phase 3: they hold him for 4 seconds.' },
            },
        },
        { id: 'gang', name: 'Chained together', pick: false, size: 'Medium', what: 'Two heroes are chained to each other, 4 tiles apart at most, for a round.', answer: 'Move as a pair. Wrap the chain round enemies to hold them.', why: 'Very good with friends, but it does nothing alone. A strong extra for groups of 2 or more.' },
        { id: 'lantern', name: 'Lantern rounds', pick: false, size: 'Medium', what: 'The Jailor’s light sweeps the corridor on a fixed path. If it finds you, a Turnkey comes.', answer: 'Wait in open cells until it passes.', why: 'Good tension, but it slows mission 3 down, and dodging a light is a different game from the boss.' },
        { id: 'ball', name: 'Ball and chain', pick: false, size: 'Low', what: 'The iron ball on your chain can be thrown for heavy damage, once.', answer: 'Aim it. You are free afterwards.', why: 'Fun, but it competes with tripping him as the reward for being chained.' },
        { id: 'keys', name: 'Key ring', pick: false, size: 'Low', what: 'A dropped key opens one lock: a friend’s shackle or a side cell.', answer: 'Choose who gets it.', why: 'Works as an objective already. As a combat item it is one more thing to carry.' },
        { id: 'rollcall', name: 'Roll call', pick: false, size: 'Low', what: 'He calls a name. That hero must be standing on their marked tile within a round, or be shackled.', answer: 'Get to your mark.', why: 'Very much in character. Could replace the plain shackle opening if you want more ceremony.' },
        { id: 'shared', name: 'Chain gang', pick: false, size: 'Low', what: 'While linked, damage to one hero is shared with the other.', answer: 'Keep the weaker one safe.', why: 'The engine can do it, but it is invisible: players see health drop and do not know why.' },
        { id: 'solitary', name: 'Solitary', pick: false, size: 'Medium', what: 'One hero is locked alone in a dark cell with one enemy.', answer: 'Win your duel. The others open the door.', why: 'Strong picture, but it is hard to balance across very different characters.' },
        { id: 'tally', name: 'Tally marks', pick: false, size: 'Low', what: 'Each hit he lands scratches a mark on the wall. At five, he uses his worst attack.', answer: 'Get hit less. Break the wall to wipe the marks.', why: 'Punishes the players who are already struggling.' },
        { id: 'informant', name: 'The informant', pick: false, size: 'Medium', what: 'One caged spirit shouts where you are, so enemies target that player.', answer: 'Silence it first, or use it to pull enemies away.', why: 'Better as a single encounter than as a mechanic.' },
        { id: 'contraband', name: 'Contraband', pick: false, size: 'Low', what: 'Hidden items in cells, taken away if a Warden sees you with them.', answer: 'Plan your route.', why: 'Needs an item system this mission does not otherwise use.' },
        { id: 'weights', name: 'Weighted door', pick: false, size: 'Low', what: 'A gate stays open only while someone stands at the end of their chain on a plate.', answer: 'Get chained on purpose.', why: 'A neat puzzle room if mission 3 needs one more beat.' },
    ],
    enemies: [
        { name: 'Iron Warden', sprite: WARDEN, status: 'in game', size: 'Low', stats: '160 health, speed 48, hook reaches 6.5 tiles', does: 'Hook, Execution Slam, and a shield wall. Built, tested and never used in a mission.', where: 'One in each of missions 1 and 2, two on patrol in mission 3.' },
        { name: 'Turnkey', sprite: CONCEPT_SPRITES.turnkey, status: 'new', size: 'Medium', stats: '45 health, speed 70, runs away', does: 'Throws one shackle, then keeps its distance. Breaking the stake stuns it. Carries a key.', where: 'Three in mission 3, two in the boss fight.' },
        { name: 'Husk, in irons', sprite: HUSK, status: 'new look', size: 'Low', stats: '42 health, speed 40', does: 'A husk on its own chain. Dangerous only inside its circle, so it teaches the circle before you are in one.', where: 'Missions 2 and 3.' },
        { name: 'Cell Rats', sprite: CONCEPT_SPRITES.rat, status: 'new look', size: 'Low', stats: '8 health each, packs of six', does: 'Swarmlings with new art. They go for chained heroes first.', where: 'The drowned corner of mission 3.' },
        { name: 'The Jailor', sprite: JAILOR, status: 'new', size: 'Large', stats: '200 health per player, speed 42', does: 'Shackle, slam, charge, lockdown, reel in.', where: 'Walks the yard behind bars in mission 3. Boss of mission 4.' },
    ],
    demos: GAOL_DEMOS,
    build: {
        questions: [
            'Real time: a 10 second chain is one round in turn based play. In real time, should it stay 10 seconds or be shorter?',
            'Should a dash or teleport card break the chain, stop at its end, or not be usable?',
            'Can a chained player be knocked past their limit, or does the chain hold them?',
            'Does the wing keep the names Barracks Wing, West Wall Walk and so on, or take the new ones?',
        ],
        fresh: [
            { what: 'Leash buff', size: 'Medium', note: 'Keeps a unit within a distance of a point or another unit. Used by traps, Turnkeys, the Jailor and his last phase. Movement previews must respect it.' },
            { what: 'Chain crossing check', size: 'Low', note: 'Asks whether a moving unit crosses a tight chain. Any charging enemy can then be tripped.' },
            { what: 'Raised bars', size: 'Medium', note: 'Terrain that opens and closes on a cue and blocks walking but not sight.' },
            { what: 'Time zone', size: 'Medium', note: 'An area with its own speed, on top of the time dilation that exists. Needs care with shots that cross its edge.' },
            { what: 'Mission memory', size: 'Low', note: 'Remembers which cells were opened, for the boss fight.' },
        ],
        reuse: [
            { what: 'Iron Warden', where: 'Hook, slam, shield and its broken-shield phase.' },
            { what: 'Chain drawing', where: 'Links, slack and fading, already used by the hook.' },
            { what: 'Leashes for plants', where: 'The Overgrown Garden keeps enemies near a node. The shackle is the same idea for heroes.' },
            { what: 'Iron bars and kennel cage', where: 'Map furniture from the training ring.' },
            { what: 'Echo scenes', where: 'The wizard’s tower plays one-line memories in stopped time.' },
            { what: 'Boss phases and timed spawns', where: 'Shared by the Court Magician and the Garden Heart.' },
        ],
    },
};
