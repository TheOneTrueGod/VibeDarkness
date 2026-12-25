/**
 * Chapter 3, the Jailor: the boss fight, worked out in full. Grew out of the first gaol idea (`gaol.tsx`, kept for
 * reference). The missions and story that lead up to him are carried over and wait for the fight.
 */
import { TerrainType } from '../../../../../games/minion_battles/terrain/TerrainType';
import type { TerrainArray } from '../../../../../games/minion_battles/terrain/mapTools';
import { UNIT_SPRITE_URLS } from '../../../../../games/minion_battles/game/units/unit_defs/unitSprites';
import type { BossConcept, MapProp, MapZone } from '../conceptTypes';
import { CONCEPT_SPRITES } from '../conceptSprites';
import { castleBlock, overlay } from '../castleBase';
import { paint, room } from '../demo/rooms';
import { JAILOR_DEMOS } from './jailorDemos';

const { Brick, Gravel, Dirt, ShallowWater, Water } = TerrainType;

/** Tiles across the yard, and his health when the walls take that step. */
const YARD: readonly { size: number; health: number; color: string }[] = [
    { size: 20, health: 100, color: '#86efac' },
    { size: 18, health: 85, color: '#bef264' },
    { size: 16, health: 65, color: '#fde047' },
    { size: 14, health: 45, color: '#fdba74' },
    { size: 12, health: 30, color: '#fb923c' },
    { size: 10, health: 15, color: '#f87171' },
];

const YARD_ZONES: readonly MapZone[] = YARD.map(({ size, health, color }) => ({
    label: `${size} across, from ${health}%`,
    color,
    fill: 0,
    shape: { kind: 'rect', col: 11 - size / 2, row: 11 - size / 2, w: size, h: size },
}));

/** First column (or row) of each four-wide cell along a side. */
const TOP_CELLS = [7, 12, 17, 22, 27, 32];
const WEST_CELLS = [13, 18, 23, 28];
/** Cells standing open, as `side-index`; the rest are barred. */
const OPEN = new Set(['top-1', 'top-4', 'east-0', 'east-3', 'bottom-2', 'bottom-5', 'west-1', 'west-3']);

function gaolTerrain(): TerrainArray {
    return paint(
        castleBlock(59, 44, 2, 2),
        [1, 1, 42, 42, Brick],
        [7, 7, 30, 30, Gravel],
        [8, 8, 28, 1, Dirt],
        [8, 35, 28, 1, Dirt],
        [8, 8, 1, 28, Dirt],
        [35, 8, 1, 28, Dirt],
        [10, 10, 24, 24, Brick],
        // The square yard, and a gate in the middle of each side.
        [12, 12, 20, 20, Dirt],
        [9, 21, 26, 2, Dirt],
        [21, 9, 2, 26, Dirt],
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
        ...[[8, 8], [35, 8], [8, 35], [35, 35], [21, 7], [21, 36]].map(([col, row]) => ({ kind: 'lamp' as const, col, row })),
    ];
}

const JAILOR = CONCEPT_SPRITES.jailor;
const WARDEN = UNIT_SPRITE_URLS.iron_warden;
const HUSK = UNIT_SPRITE_URLS.husk;
const KING = UNIT_SPRITE_URLS.chess_king;

export const JAILOR_CONCEPT: BossConcept = {
    id: 'chapter3-jailor',
    name: 'The Jailor (boss fight)',
    wing: 'The Jailor’s fight for the upper left wing, designed first so the missions can be built towards it.',
    tagline: 'A square yard with bars for walls. It gets smaller, it shoots at you, and he has a chain with your name on it.',
    accent: '#ffb44d',
    sections: ['overview', 'boss', 'demos', 'mechanics', 'enemies', 'map', 'build', 'missions', 'story'],
    later: {
        sections: ['missions', 'story'],
        note: 'Waiting for the boss fight. Carried over from the first version, without anything that remembered choices between missions, and lined up with the new fight.',
    },
    pitch: [
        'His big attacks stay fair: red, slow, and always with a way out. But they no longer come alone. The walls shoot the whole time, rats run in, and one light shot comes down with every big attack, right where the way out is.',
        'So there is no perfect dance to learn. You choose: the arrow or the slam, the shield now or in five seconds, break the chain or hold on for the chance to trip him.',
        'The yard starts at 20 tiles across and ends at 10. The attacks hardly change size. The room to dodge them does.',
    ],
    heroDemo: 'fight',
    parties: [1, 2, 4],
    boss: {
        name: 'The Jailor',
        sprite: JAILOR,
        size: 'Giant (30 px)',
        health: '200 per player',
        speed: '42, slow and steady',
        arena: 'Square yard, 20 tiles across, closing to 10',
        line: 'Big attacks you can always escape. Light ones you have to choose between.',
        rules: [
            { title: 'Big attacks are fair', text: 'Red, 12 damage, at least 1.2 seconds of warning. There is always a way out on foot, also at the end of a chain.' },
            { title: 'Light attacks are not', text: 'Pale or violet, 1 to 3 damage. They come from the walls, from rats and from his keys, and they never wait for a big attack to finish.' },
            { title: 'One light shot in every gap', text: 'From 85% health, each big attack brings one light shot aimed at the way out of it. Block it, take it, or find a longer way round.' },
            { title: 'Light hits only hurt', text: 'They never chain, stun or slow anyone. If they did, the big attack behind them would stop being fair.' },
            { title: 'No quiet corner', text: 'The middle belongs to his keys, the edge to the walls, and the slow third moves. Every good spot is good for a few seconds.' },
        ],
        phases: [
            {
                name: 'Intake',
                from: 100,
                to: 65,
                text: 'One thing at a time, with a few arrows to set the tone. He chains one hero to the floor and works on their circle. If they last, he charges.',
                uses: ['Slam, and the Shackle with its four big shapes', 'A charge, but only after three big attacks on the chain', 'Single arrows. The first violet circles at 85%'],
                answer: 'Learn what red and pale mean. Break the stake, or hold on and trip him.',
            },
            {
                name: 'Lockdown',
                from: 65,
                to: 30,
                text: 'The floor is split in three. One part is slow. The bell marks two parts and every other ring at once. Rats come in between.',
                uses: ['The bell tolls: one hit, the safe ring changes each time', 'Serving time: the slow third moves after each bell', 'A pack of cell rats, twice', 'Two shackles at once when there are two heroes'],
                answer: 'Leave the blue part early, keep near the line between two parts, and clear rats before the next bell.',
            },
            {
                name: 'The Last Name',
                from: 30,
                to: 0,
                text: 'He drops the list and takes every chain in his own hands. Four posts come up out of the floor. The yard is now 12 tiles across, then 10.',
                uses: ['Reel in, everyone at once, then a slam at his feet', 'The bell tolls twice: another part and the other ring straight after', 'A last pack of rats, and the walls at full fire'],
                answer: 'Keep a post between you and him when he pulls. It stops arrows from that side too.',
            },
        ],
        timeline: {
            columns: YARD.map(({ health }) => `${health}%`),
            rows: [
                { label: 'Yard, tiles across', cells: YARD.map(({ size }) => `${size}`) },
                { label: 'Arrows (one hero)', cells: ['every 2.2 s', 'every 2 s', 'every 1.8 s', 'every 1.6 s, some rows of four', 'every 1.3 s', 'every 1.1 s'] },
                { label: 'Darkness circles', cells: ['', 'every 2.8 s', 'every 2.4 s', 'every 2.2 s', 'every 1.8 s', 'every 1.4 s'] },
                { label: 'Shackle', cells: ['one hero', 'one hero', 'one hero', 'two at once', 'all, in his hands', 'all, in his hands'] },
                { label: 'Charge', cells: ['after 3 attacks', 'after 3 attacks', '', '', '', ''] },
                { label: 'Bell', cells: ['', '', 'one toll', 'one toll', 'two tolls', 'two tolls'] },
                { label: 'Slow third', cells: ['', '', 'starts', 'moves', 'moves', 'moves'] },
                { label: 'Cell rats', cells: ['', '', 'a pack', 'a pack', '', 'a small pack'] },
            ],
        },
        party: [
            { what: 'Shackle', solo: 'It is you. His big shapes always leave part of your circle.', duo: 'The hero furthest from him. Both of you in Lockdown.', more: 'Up to half the group at once.' },
            { what: 'Breakable stake', solo: '9 health: three of your own hits, not spent on him.', duo: '16 health, for the free hero to break.', more: 'The same 16. More hands, less time.' },
            { what: 'Trip', solo: 'He aims at you. Step across his line and pull the chain tight.', duo: 'The same, or the free hero draws his charge across the chain.', more: 'The same.' },
            { what: 'The bell', solo: 'One part and one ring are safe.', duo: 'The same. Even at 10 tiles there is room for two.', more: 'The same. With four it is crowded, which I think is right.' },
            { what: 'Reel in', solo: 'Four posts to choose from.', duo: 'One each, on different sides of him.', more: 'Posts can be shared.' },
            { what: 'Arena fire', solo: 'All of it is for you.', duo: 'Half again as much, split over two.', more: 'Half again for each more hero.' },
            { what: 'Cell rats', solo: '5 in a pack.', duo: '6 in a pack.', more: 'One more for each hero.' },
            { what: 'Tally marks', solo: 'One mark for each attack that touches nobody.', duo: 'A block by either of you keeps the wall clean.', more: 'The same.' },
        ],
        notes: [
            'Damage and timing are first guesses, set so that a careful lone hero ends the sketch with a little under half their health.',
            'In the sketch, heroes play by themselves and avoid every big attack with one or two players. That is checked by a test, so a pattern with no way out shows up at once.',
        ],
    },
    themes: [
        { title: 'He wanted to hear them', text: 'Listening tubes run from each cell to one chair. The rooms are still a palace: rugs under the bars, a chandelier over the yard.', seen: 'The Listening Room, the pipes along the corridor, the cell with his bed in it.' },
        { title: 'He counts everything', text: 'Names, crimes, rounds. In the fight he counts his own misses, on the wall, where you can see it.', seen: 'The ledger in the barracks, tally marks on the walls, the marks that fill up during the fight.' },
        { title: 'Who is locked in?', text: 'The yard gets smaller for him too. By the end he is standing in a cell of his own size.', seen: 'The bars grinding in, the velvet cell with a lock on both sides.' },
    ],
    verdict: [
        { label: 'What makes it hard', text: 'Not one attack. It is having to spend a limited shield and dodge on the right one while the floor shrinks.' },
        { label: 'What rewards good play', text: 'Lasting on the chain earns the trip: 4 seconds down, double damage. It is the best damage in the fight.' },
        { label: 'What answers good play', text: 'His misses fill the tally, and the tally feeds the walls. The better you dodge, the louder it gets.' },
        { label: 'For the Fallen King', text: 'Slow ground, attacks that need both an angle and a distance, and reading two attacks at once.' },
        { label: 'The risk', text: 'Too much on screen. So big is always red and filled, light is always pale and thin, and the bell never shares the stage with rats.' },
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
            newThing: 'Walls that shoot: arrows from slits, darkness through the murder holes.',
            spawns: 'Husks in the galleries, Swarmlings through the murder holes, one Iron Warden at the top.',
            beats: [
                { kind: 'teach', title: 'The first slit', text: 'One arrow slit, one lane, a slow beat. The line on the floor shows where the arrow goes.' },
                { kind: 'calm', title: 'A ring in the floor', text: 'A trap has already caught a husk. It walks in its little circle, and the circle is drawn on the floor for you.' },
                { kind: 'fight', title: 'Something big, something small', text: 'The Warden slams while the slits keep shooting. For the first time, the way out of the slam has an arrow in it.' },
                { kind: 'big', title: 'Bring them up', text: 'Time stops, and the echo of the king gives the order that filled this wing.' },
            ],
            leavesKnowing: 'Pale is light and red is big. Sometimes you take the arrow.',
        },
        {
            id: 'cells',
            name: 'The Cell Block',
            replaces: 'Takes the place of Royal Chambers, on the redrawn map.',
            objective: 'Take three keys from the Turnkeys. Open the yard.',
            newThing: 'The shackle, carried by a small enemy, with a stake that can be broken.',
            spawns: 'Three Turnkeys, husks behind the bars, two Iron Wardens on patrol, Cell Rats in the drowned corner.',
            beats: [
                { kind: 'teach', title: 'The first Turnkey', text: 'Alone in an open cell. It chains one player and runs. The stake has a health bar.' },
                { kind: 'calm', title: 'The Listening Room', text: 'The chair where all the pipes meet. Interact to hear three cells, one line each. One of them is not a person.' },
                { kind: 'fight', title: 'Slow time', text: 'The second key hangs in a cell where you move at half speed and the arrows do not. In and out, quickly.' },
                { kind: 'fight', title: 'The drowned corner', text: 'A grate opens, and the first pack of rats runs out.' },
                { kind: 'big', title: 'Lockdown', text: 'Taking the third key rings the bell. The cell you stand in starts to get smaller, one step at a time, until the lever is pulled.' },
                { kind: 'big', title: 'He looks up', text: 'All mission he has walked his circle in the yard, on the other side of the bars. When the last key turns, he stops, and looks at you.' },
            ],
            leavesKnowing: 'A chain is three tiles long, blue ground is slow, bars can move, and he has seen you.',
        },
        {
            id: 'yard',
            name: 'The Last Name',
            replaces: 'Takes the place of Royal Bedchamber (the Alpha Wolf stand-in).',
            objective: 'Defeat the Jailor.',
            newThing: 'The bell, and in the last phase the chain in his own hands.',
            spawns: 'The Jailor. Cell Rats through the grates.',
            beats: [
                { kind: 'calm', title: 'The blank line', text: 'He writes your name. The gate shuts behind you.' },
                { kind: 'fight', title: 'Intake and Lockdown', text: 'Shackles, arrows, rats, slow ground: everything from the way here, now from one enemy.' },
                { kind: 'big', title: 'Every chain in his hands', text: 'Four posts rise, the walls close to 12 tiles, and he pulls.' },
                { kind: 'big', title: 'The velvet cell', text: 'The last door opens. It is the king’s own cell.' },
            ],
            leavesKnowing: 'The king was a prisoner here too. Whose is up to you.',
        },
    ],
    maps: [
        {
            id: 'yard',
            label: 'The yard',
            caption: 'One map segment, 22 by 22 tiles with its walls. Each square is where the bars stand from that much of his health on. The middle is the same all fight: everything he does is measured from it.',
            terrain: () => paint(room(22, 22, { floor: Dirt }), [10, 21, 2, 1, Dirt]),
            props: [
                { kind: 'bars', col: 10, row: 21, w: 2, h: 1 },
                { kind: 'bell', col: 10.5, row: 0 },
                ...[[7, 7], [12, 7], [7, 12], [12, 12]].map(([col, row]) => ({ kind: 'stake' as const, col, row })),
                ...[[4, 0], [16, 0], [4, 21], [16, 21], [0, 4], [0, 16], [21, 4], [21, 16]].map(([col, row]) => ({ kind: 'lamp' as const, col, row })),
            ],
            zones: YARD_ZONES,
            routes: [0, 1, 2].map((i) => {
                const a = Math.PI / 2 + (i * Math.PI * 2) / 3;
                return { label: i === 0 ? 'The three parts' : '', color: '#e5e7eb', dashed: true, plain: true, points: [[11, 11], [11 + Math.cos(a) * 9.6, 11 + Math.sin(a) * 9.6]] as const };
            }),
            markers: [
                { n: 1, col: 13.2, row: 20.6, kind: 'start', title: 'The gate', text: 'You come in here, and it shuts behind you. The first step of the walls seals it.' },
                { n: 2, col: 11, row: 11, kind: 'big', title: 'The middle', text: 'Where the three parts meet. He walks here for the bell, and stands here all through the last phase.' },
                { n: 3, col: 7.5, row: 6.1, title: 'Four posts', text: 'Flat iron rings in the floor until the last phase, then posts. You can see from the start that something will come up there.' },
                { n: 4, col: 1.2, row: 6.5, title: 'Slits and lamps', text: 'Arrows come from any point along the bars. The slit lights up first.' },
                { n: 5, col: 20.8, row: 11, kind: 'enemy', title: 'Grates', text: 'One low gate in each wall, for the rats. They move in with the bars.' },
            ],
        },
        {
            id: 'block',
            label: 'The Cell Block',
            caption: 'The four royal rooms redrawn as a ring of cells round one square yard, 44 by 44 tiles. Missions 3 and 4 both use this map: first the ring, then the yard.',
            terrain: gaolTerrain,
            props: gaolProps(),
            zones: [
                { label: 'The yard (boss)', color: '#ffb44d', shape: { kind: 'rect', col: 12, row: 12, w: 20, h: 20 } },
                { label: 'Slow cell', color: '#7aa8ff', shape: { kind: 'rect', col: 38, row: 17, w: 5, h: 4 } },
            ],
            routes: [{ label: 'Mission 3', color: '#4ECDC4', points: [[1, 11], [8.5, 11], [8.5, 8.5], [35.5, 8.5], [35.5, 35.5], [8.5, 35.5], [8.5, 22], [13, 22]] }],
            markers: [
                { n: 1, col: 3, row: 11, kind: 'start', title: 'The way in', text: 'From the guard room, as today. A gate shuts behind you.' },
                { n: 2, col: 3.4, row: 4.6, title: 'The velvet cell', text: 'The king’s own bed. Shut until the Jailor falls.' },
                { n: 3, col: 13.5, row: 3, kind: 'enemy', title: 'First Turnkey', text: 'One small fight in one open cell, to learn the stake.' },
                { n: 4, col: 40.5, row: 5, title: 'The Listening Room', text: 'All the pipes lead to a chair on a rug.' },
                { n: 5, col: 40.5, row: 19.9, title: 'The slow cell', text: 'Second key. You are slow in here. The arrows are not.' },
                { n: 6, col: 40.5, row: 41.5, kind: 'big', title: 'His desk', text: 'Third key. Taking it rings the bell, and this cell starts to close in.' },
                { n: 7, col: 3.5, row: 40.5, kind: 'enemy', title: 'The drowned corner', text: 'The old baths. The first Cell Rats, and a lever.' },
                { n: 8, col: 22, row: 22, kind: 'big', title: 'The yard', text: 'You see it through the bars from every side of the ring, with him in it.' },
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
                { n: 3, col: 20, row: 36, title: 'Murder-hole galleries', text: 'Three narrow lanes: where walls first shoot at you.' },
                { n: 4, col: 15, row: 14, title: 'Guard room', text: 'Top of the walk, then the walls campsite.' },
                { n: 5, col: 44, row: 22, kind: 'big', title: 'The yard', text: 'The Jailor.' },
            ],
        },
    ],
    mechanics: [
        {
            id: 'fire', name: 'Arena fire', pick: true, size: 'Medium', demo: 'walls',
            what: 'Arrows fly straight across from slits in the walls. Darkness comes down over them into circles marked on the floor. Both are light, and both get more frequent as he loses health.',
            answer: 'Keep moving. Shield what you cannot step round, and take one when the other choice is worse.',
            why: 'It is what stops the fight from being a pattern you can learn by heart.',
            ladder: {
                walk: { step: 'teach', how: 'One slit in one lane, then two, then murder holes.' },
                cells: { step: 'test', how: 'Slits in the slow cell.' },
                boss: { step: 'boss', how: 'All fight, rising.' },
            },
        },
        {
            id: 'walls', name: 'The yard closes in', pick: true, size: 'Medium', demo: 'walls',
            what: 'The square of bars takes five steps inwards, one tile on each side, at 85, 65, 45, 30 and 15% health. Anyone in the way is pushed, not hurt.',
            answer: 'Do not get caught between the bars and a slam.',
            why: 'Everything he already does gets harder without a single new rule.',
            ladder: {
                intake: { step: 'hint', how: 'The portcullis drops behind you.' },
                cells: { step: 'teach', how: 'One cell closes in until the lever is pulled.' },
                boss: { step: 'boss', how: '20 tiles to 10.' },
            },
        },
        {
            id: 'leash', name: 'Shackle', pick: true, size: 'Medium', demo: 'leash',
            what: 'A chain holds a hero within 3 tiles of a stake for 1 round. They can still move, attack and use cards. The hanging chain shows how much is left.',
            answer: 'Find the gap each big attack leaves, and mind what else is flying into it.',
            why: 'Big shapes in a small circle force movement, and the chain itself is the best picture in the fight.',
            ladder: {
                walk: { step: 'hint', how: 'A husk on its own chain.' },
                cells: { step: 'teach', how: 'Turnkeys do it while husks close in.' },
                boss: { step: 'boss', how: 'One hero, then two, then all.' },
            },
        },
        {
            id: 'stake', name: 'Breakable stake', pick: true, size: 'Low', demo: 'leash',
            what: 'The stake has health: 9 when you are alone, 16 with friends. Break it and the chain is gone.',
            answer: 'Decide: hit him, break the stake, or keep the chain for the trip.',
            why: 'A real choice for both players every time, and it still works alone.',
            ladder: {
                cells: { step: 'teach', how: 'First Turnkey, with a health bar on the stake.' },
                boss: { step: 'boss', how: 'Two stakes at once: pick one.' },
            },
        },
        {
            id: 'clothesline', name: 'Trip him with your chain', pick: true, size: 'Medium', demo: 'trip',
            what: 'A tight chain trips him when he charges across it: 4 seconds down, double damage. He only charges after three big attacks on the chained hero, about 7 seconds in.',
            answer: 'Survive, let him aim, then step across his line to the end of the chain.',
            why: 'Now it is a reward you earn, and the stake is the safe way to give it up.',
            ladder: {
                cells: { step: 'hint', how: 'An Iron Warden runs into a husk’s chain and falls.' },
                boss: { step: 'boss', how: 'Phase 1: the main way to open him up.' },
            },
        },
        {
            id: 'lockdown', name: 'The bell tolls', pick: true, size: 'Medium', demo: 'bell',
            what: 'He walks to the middle. Three lines and the rings round him light up. Two parts, and every other ring of the third, are marked together and hit together.',
            answer: 'Right part, right distance. The ring at his feet is never safe.',
            why: 'Four clear steps, and it asks for an angle and a distance at the same time.',
            ladder: {
                cells: { step: 'hint', how: 'The bell rings, and the cell closes in.' },
                boss: { step: 'boss', how: 'Phase 2 once, phase 3 twice in a row.' },
            },
        },
        {
            id: 'sentence', name: 'Serving time', pick: true, size: 'Medium', demo: 'time',
            what: 'One of the three parts runs at half speed for heroes. Shots, rats and the Jailor keep their speed. It moves after each bell, with a 2 second warning.',
            answer: 'Stay out, and leave early when it is coming your way.',
            why: 'It takes away a third of the floor without a wall, and it introduces slow time for the Fallen King.',
            ladder: {
                cells: { step: 'teach', how: 'The second key hangs in it.' },
                boss: { step: 'boss', how: 'From phase 2 on.' },
            },
        },
        {
            id: 'keys', name: 'Key ring', pick: true, size: 'Low', demo: 'time',
            what: 'Stay within two and a half tiles of him for a moment and he swings his keys all the way round: 3 damage and a shove of one tile. Then he needs 3 seconds.',
            answer: 'Melee: get your hits in, then block or step out. Everyone else: keep away.',
            why: 'Makes standing close cost something, but a shield or good timing still lets melee heroes do their job.',
            ladder: { boss: { step: 'boss', how: 'His basic attack, all fight.' } },
        },
        {
            id: 'rats', name: 'Cell rats', pick: true, size: 'Low', demo: 'rats',
            what: 'The grates open and a pack runs in, straight for a chained hero if there is one. 4 health and 1 damage each, with a new bite: rat teeth snapping shut.',
            answer: 'Clear them quickly, with anything that hits more than one.',
            why: 'Gives area attacks a moment to shine, and makes holding the shield up in one spot a bad plan.',
            ladder: {
                cells: { step: 'teach', how: 'The drowned corner.' },
                boss: { step: 'boss', how: 'Three packs, never during a bell.' },
            },
        },
        {
            id: 'tally', name: 'Tally marks', pick: true, size: 'Low', demo: 'tally',
            what: 'A big attack that touches nobody is a mark on the wall. Each mark raises the arena fire a notch. The fifth makes every slit fire, and wipes the wall.',
            answer: 'Block a big one now and then. A block counts as a hit.',
            why: 'The fight answers good play by getting louder, and gives the shield a second job.',
            ladder: { boss: { step: 'boss', how: 'All fight.' } },
        },
        {
            id: 'reel', name: 'Reel in', pick: true, size: 'Medium', demo: 'reel',
            what: 'The chains are fixed to him instead of the floor, and get shorter. A big slam waits at his feet.',
            answer: 'Put a post in the way so the chain catches.',
            why: 'The last phase changes one rule players already know, so it is new without needing teaching.',
            ladder: {
                intake: { step: 'hint', how: 'The Warden’s hook pulls you, and pillars stop it.' },
                boss: { step: 'boss', how: 'Phase 3, everyone at once.' },
            },
        },
        { id: 'wildfire', name: 'Darkness hits him too', pick: false, size: 'Low', what: 'The violet circles hurt anyone under them, so you can lead rats or the Jailor into one.', answer: 'Stand where you want it to land, then leave.', why: 'I like it a lot. But light attacks are meant to be pressure, and this turns them into a tool. Easy to add once the rest works.' },
        { id: 'scratch', name: 'Scratch it out', pick: false, size: 'Low', what: 'Stand by the wall for a second to scratch away one tally mark.', answer: 'Trade your time for a quieter yard.', why: 'Blocking already does this job. Two answers to the tally would make neither matter.' },
        { id: 'staybars', name: 'Bars that stay up', pick: false, size: 'Medium', what: 'The bell also raises bars along the three lines, so you are locked in the part you chose.', answer: 'Choose before the bars rise.', why: 'This was the old bell. One step too many, and it splits two players up for no reason.' },
        { id: 'gang', name: 'Chained together', pick: false, size: 'Medium', what: 'Two heroes are chained to each other, 4 tiles apart at most, for a round.', answer: 'Move as a pair. Wrap the chain round enemies to hold them.', why: 'Very good with friends, but it does nothing alone.' },
        { id: 'ball', name: 'Ball and chain', pick: false, size: 'Low', what: 'The iron ball on your chain can be thrown for heavy damage, once.', answer: 'Aim it. You are free afterwards.', why: 'Fun, but it competes with tripping him as the reward for being chained.' },
        { id: 'rollcall', name: 'Roll call', pick: false, size: 'Low', what: 'He calls a name. That hero must be standing on their marked tile within a round, or be shackled.', answer: 'Get to your mark.', why: 'Very much in character. Could replace the plain shackle opening if you want more ceremony.' },
        { id: 'shared', name: 'Chain gang', pick: false, size: 'Low', what: 'While linked, damage to one hero is shared with the other.', answer: 'Keep the weaker one safe.', why: 'The engine can do it, but it is invisible: players see health drop and do not know why.' },
        { id: 'lantern', name: 'Lantern rounds', pick: false, size: 'Medium', what: 'The Jailor’s light sweeps the corridor on a fixed path. If it finds you, a Turnkey comes.', answer: 'Wait in open cells until it passes.', why: 'For the missions, not the fight. Good tension, but it slows mission 3 down.' },
        { id: 'solitary', name: 'Solitary', pick: false, size: 'Medium', what: 'One hero is locked alone in a dark cell with one enemy.', answer: 'Win your duel. The others open the door.', why: 'Strong picture, but it is hard to balance across very different characters.' },
        { id: 'weights', name: 'Weighted door', pick: false, size: 'Low', what: 'A gate stays open only while someone stands at the end of their chain on a plate.', answer: 'Get chained on purpose.', why: 'A neat puzzle room if mission 3 needs one more beat.' },
    ],
    enemies: [
        { name: 'The Jailor', sprite: JAILOR, status: 'new', size: 'Large', stats: '200 health per player, speed 42', does: 'Slam, shackle and its four shapes, charge, the bell, serving time, reel in, and the key ring as his basic attack.', where: 'The boss fight. Walks the yard behind bars in mission 3.' },
        { name: 'Cell Rats', sprite: CONCEPT_SPRITES.rat, status: 'new look', size: 'Low', stats: '4 health, 1 damage, speed 72', does: 'A faster swarmling with new art and its own bite. Goes for chained heroes first.', where: 'Three packs in the boss fight. The drowned corner of mission 3.' },
        { name: 'Turnkey', sprite: CONCEPT_SPRITES.turnkey, status: 'new', size: 'Medium', stats: '45 health, speed 70, runs away', does: 'Throws one shackle, then keeps its distance. Breaking the stake stuns it. Carries a key.', where: 'Three in mission 3. No longer in the boss fight: the rats took their place.' },
        { name: 'Iron Warden', sprite: WARDEN, status: 'in game', size: 'Low', stats: '160 health, speed 48, hook reaches 6.5 tiles', does: 'Hook, Execution Slam, and a shield wall. Built, tested and never used in a mission.', where: 'One in each of missions 1 and 2, two on patrol in mission 3.' },
        { name: 'Husk, in irons', sprite: HUSK, status: 'new look', size: 'Low', stats: '42 health, speed 40', does: 'A husk on its own chain. Dangerous only inside its circle, so it teaches the circle before you are in one.', where: 'Missions 2 and 3.' },
    ],
    demos: JAILOR_DEMOS,
    build: {
        questions: [
            'Real time: the chain lasts one round, 10 seconds. In real time, should it stay 10 seconds or be shorter?',
            'Real time: arena fire comes on a clock. Turn based play can pause and look at the lines first. Should real time get the same rate, or fewer arrows with a longer warning?',
            'Should a dash or teleport card break the chain, stop at its end, or not be usable?',
            'Is the bell fully safe in one part, as in the demo, or should all three parts be hit so that only the rings matter?',
            'Do dodged attacks count as misses for the tally? In the demo they do: only a hit or a block keeps the wall clean.',
        ],
        fresh: [
            { what: 'Arena fire', size: 'Medium', note: 'A battle director that fires patterns (single, row, thrown circle) from the edge of an area, at a rate read from a battle variable. Any arena or corridor can use it.' },
            { what: 'Closing area', size: 'Medium', note: 'A rectangle of floor that seals itself a ring at a time on a cue, and pushes units inwards. The bars are only its look.' },
            { what: 'Leash for heroes', size: 'Medium', note: 'Keeps a unit within reach of a point or another unit, with a length that can change. Move and dash previews must stop at it. Used by the shackle, Turnkeys and reel in.' },
            { what: 'Floor sections', size: 'Medium', note: 'An area cut into slices and rings round a point, with a chosen set marked and hit as one attack. The bell and the slow third both read the same slices.' },
            { what: 'Attack outcome', size: 'Low', note: 'One event when an attack is over: hit, blocked or missed. The tally listens to it. So could any “if you miss” or “if all were blocked” effect.' },
            { what: 'Chain crossing check', size: 'Low', note: 'Asks whether a charging unit crosses a tight chain. Any charging enemy can then be tripped.' },
            { what: 'Rising posts', size: 'Low', note: 'Terrain that appears on a cue. Stone walls from Earth Core already do most of it.' },
            { what: 'Rat bite', size: 'Low', note: 'Basic enemy attacks always use the white star today. This makes the look of the hit a setting, with the teeth as its first new value.' },
        ],
        reuse: [
            { what: 'Boss phases', where: 'Health thresholds that hold until the change is done, from the Garden Heart and the Iron Warden.' },
            { what: 'Slow ground', where: 'Ground that slows whoever stands on it exists. It already leaves shots alone.' },
            { what: 'Directors', where: 'The chessboard and the crystal attacks run on them. Their guide even names “a boss arena rotating its hazards”.' },
            { what: 'Charge that stops at a wall', where: 'Charges already know when something cuts them short.' },
            { what: 'Leashes for plants', where: 'The Overgrown Garden keeps enemies near a node, with a stem of a set length.' },
            { what: 'Chain drawing', where: 'Links, slack and fading, already used by the Warden’s hook.' },
            { what: 'Bite effect', where: 'A simple fang effect exists for the Snapjaw. The rat teeth are a second, bigger one.' },
            { what: 'Swarmlings', where: 'Pack movement and stats for the rats.' },
        ],
    },
};
