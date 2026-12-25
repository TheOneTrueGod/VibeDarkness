/** Idea 4: a king afraid of his own shadow, a wing full of lamps, and what happened when they went out. */
import React from 'react';
import { TerrainType } from '../../../../../games/minion_battles/terrain/TerrainType';
import { fillEllipse, type TerrainArray } from '../../../../../games/minion_battles/terrain/mapTools';
import { UNIT_SPRITE_URLS } from '../../../../../games/minion_battles/game/units/unit_defs/unitSprites';
import type { BossConcept, MapProp } from '../conceptTypes';
import { CONCEPT_SPRITES } from '../conceptSprites';
import { castleBlock, overlay } from '../castleBase';
import { paint, room } from '../demo/rooms';
import { SHADOW_DEMOS } from './shadowDemos';

const { Brick, Dirt, Gravel, Rock } = TerrainType;

/** The four royal rooms rebuilt as a pillared gallery and a round hall, with the same ways in. */
function lampTerrain(): TerrainArray {
    let t = room(44, 44, { floor: Brick });
    t = paint(
        t,
        [1, 1, 42, 11, Gravel],
        [0, 10, 1, 2, Dirt],
        [1, 6, 42, 2, Dirt],
        [1, 8, 2, 4, Dirt],
        [1, 15, 6, 11, Gravel],
        [37, 15, 6, 11, Gravel],
        [1, 30, 6, 13, Gravel],
        [37, 30, 6, 13, Gravel],
        [3, 12, 2, 3, Gravel],
        [39, 12, 2, 3, Gravel],
        [3, 26, 2, 4, Gravel],
        [39, 26, 2, 4, Gravel],
        [20, 12, 4, 5, Dirt],
    );
    t = fillEllipse(t, { col: 9, row: 16 }, { col: 34, row: 41 }, Gravel);
    t = paint(t, [7, 27, 3, 3, Gravel], [34, 27, 3, 3, Gravel], [20, 15, 4, 8, Dirt], [21, 8, 2, 6, Dirt]);
    t = fillEllipse(t, { col: 17, row: 24 }, { col: 26, row: 33 }, Dirt);
    // Pillars: two rows down the gallery, eight round the hall.
    for (let col = 5; col < 40; col += 5) {
        if (Math.abs(col - 21.5) < 2) continue;
        t = paint(t, [col, 3, 1, 1, Rock], [col, 9, 1, 1, Rock]);
    }
    for (let i = 0; i < 8; i++) {
        const a = Math.PI / 8 + (i * Math.PI) / 4;
        t = paint(t, [Math.round(21.5 + Math.cos(a) * 9), Math.round(28.5 + Math.sin(a) * 9), 1, 1, Rock]);
    }
    return t;
}

const GALLERY_LAMPS: readonly MapProp[] = [8, 18, 28, 38].map((col) => ({ kind: 'lamp', col, row: 1.6 }));
const HALL_LAMPS: readonly MapProp[] = [[21, 18], [11, 27.5], [31, 27.5], [21, 38]].map(([col, row]) => ({ kind: 'lamp', col, row }));

const SHADOW = CONCEPT_SPRITES.shadowKing;
const LAMP = CONCEPT_SPRITES.lamplighter;
const KING = UNIT_SPRITE_URLS.chess_king;

const RUNNERS_UP: readonly { name: string; text: string; why: string }[] = [
    { name: 'The Timekeeper', text: 'A clock room where the king had every clock stopped at the same minute. The boss winds and unwinds parts of the room, so some floors run fast and others slow.', why: 'Teaches time dilation most directly of all, but it sits far from anything a king’s bedroom would have.' },
    { name: 'The Royal Taster', text: 'A feast still being served. Every plate is poisoned, each poison changes one rule, and the antidote is another plate.', why: 'Fun choices, but it plays like status effects more than like a boss fight. Good for a normal mission.' },
    { name: 'The Masquerade', text: 'A ball where every guest wears a mask, and the boss is one of them. Dance steps are the movement patterns.', why: 'Great look. It overlaps with the chess wing, which is already about figures moving by set rules.' },
    { name: 'The King’s Double', text: 'The king hid behind a body double. You fight someone who has practised being him.', why: 'A strong lead-in to the Fallen King, but it risks spoiling him one fight early.' },
];

function RunnersUp() {
    return (
        <section>
            <h3 className="mb-2 text-base font-semibold text-white">Other ideas I thought about</h3>
            <p className="mb-3 text-sm text-muted">Any of these could replace this one, or lend it a mission.</p>
            <div className="grid gap-3 md:grid-cols-2">
                {RUNNERS_UP.map((r) => (
                    <div key={r.name} className="rounded-lg border border-border-custom bg-surface-light/40 p-3 text-sm">
                        <p className="mb-1 font-semibold text-white">{r.name}</p>
                        <p className="text-gray-300">{r.text}</p>
                        <p className="mt-2 text-muted">{r.why}</p>
                    </div>
                ))}
            </div>
        </section>
    );
}

export const SHADOW_CONCEPT: BossConcept = {
    id: 'wing-idea-shadow',
    name: '4. The King’s Shadow (hall of lamps)',
    wing: 'Upper left wing as the king’s private rooms, with a lamp every few steps.',
    tagline: 'The king grew afraid of his own shadow. So he lit lamps until he did not have one.',
    accent: '#c9b3ff',
    pitch: [
        'There are four hundred lamps in this wing. The king had them lit day and night, on every side, so that nothing in it could cast a shadow. Then the lamplighters stopped, and the lamps began to go out.',
        'The boss is what was waiting. It can reach you only along the shadows your lamps throw, so each light you turn on shows you more and lets it reach further.',
        'Since the first mission of the game, light has been the good thing. Here it becomes a choice you make every round.',
    ],
    heroDemo: 'reach',
    aside: <RunnersUp />,
    boss: {
        name: 'The King’s Shadow',
        sprite: SHADOW,
        size: 'Extra large (32 px)',
        health: '180 per player, but it can only be hurt while solid',
        speed: '55 in light, 110 in the dark',
        arena: 'The Hall of Lamps: round, eight pillars, four lamps you can light and put out',
        line: 'Its arms are the shadows your lamps make.',
        phases: [
            {
                name: 'Long arms',
                from: 100,
                to: 70,
                text: 'Two lamps are lit. It strikes along its shadow, away from each lamp. It walks slowly round the hall, and so do its shadows.',
                uses: ['One claw for every lit lamp', 'Solid only while lit from two sides', 'One Snuffer at a time'],
                answer: 'Stay on the lamp side. Light it from both sides, then hit it.',
            },
            {
                name: 'Yours too',
                from: 70,
                to: 30,
                text: 'It notices that you have shadows as well.',
                uses: ['Steps on your shadow to pin you', 'Goes into a pillar’s shadow and comes out of another', 'Shades go for whoever holds the lantern'],
                answer: 'Fight close to the lamps, where your shadow is short. Watch which pillar shadow moves.',
            },
            {
                name: 'Eclipse',
                from: 30,
                to: 0,
                text: 'It puts out everything but the chandelier, sets it swinging, and pulls your shadows up off the floor.',
                uses: ['The dark is hit all at once, every third round', 'Your shadow repeats your last round', 'Quick in the light, slow in the dark'],
                answer: 'Walk with the light, and never back the way you came.',
            },
        ],
        notes: [
            'With every lamp out it is not beaten. It reaches everywhere. The hall always needs one light, and you choose which.',
            'It wears the king’s outline: crown, cloak, one hand on a sword. Players will know the shape when they meet the Fallen King.',
            'It never speaks. It moves its mouth, and the king’s words appear as writing on the wall, a moment late.',
        ],
    },
    themes: [
        { title: 'Light is not simply good', text: 'Lamps show you danger and make it. You decide how much you want to see.', seen: 'Every fight from mission 2 on. The boss is the full version.' },
        { title: 'Afraid of himself', text: 'The king did not fear an enemy. He feared something with his own outline.', seen: 'Mirrors turned to the wall, his portraits cut out of their frames, the lamplighters’ orders.' },
        { title: 'A man without a shadow', text: 'You beat it here. Later, in the throne room, the Fallen King stands in front of the fire and casts no shadow.', seen: 'The last line of this wing, then the first moment of the last boss.' },
    ],
    verdict: [
        { label: 'What it does best', text: 'It is built on what makes this game different from others: light. You turn it against players who trust it.' },
        { label: 'For the Fallen King', text: 'Teaches quick and slow ground, reading a very large attack, and the king’s own outline. Makes the last boss’s entrance better for free.' },
        { label: 'Fits the story', text: 'Tells you the king saw it coming and was afraid, but not what it was or where it came from.' },
        { label: 'The risk', text: 'Angles of light must be very easy to read. Four fixed lamps and one lantern is the most I would allow.' },
        { label: 'Tone', text: 'The scariest of the four. Long quiet corridors, and shapes on the wall.' },
    ],
    story: {
        scenes: [
            {
                id: 'round',
                when: 'Before mission 1',
                title: 'Standing orders',
                lines: [
                    { text: 'A sheet of orders is nailed inside the barracks door.', tint: '#3a2c16' },
                    { text: 'Four hundred lamps. Every lamp to be lit, on every side. No man to stand between a lamp and the King.', tint: '#3a2c16' },
                    { text: 'Below that, in another hand: we are short of oil again.', tint: '#2a2013' },
                    { text: 'Below that: he has asked us to burn the furniture.', tint: '#17120c' },
                ],
            },
            {
                id: 'long',
                when: 'Before mission 2',
                title: 'Counting',
                lines: [
                    { text: 'One lamp is still burning at the far end of the walk. It throws your shadows a long way down the wall.', tint: '#33280f' },
                    { text: 'You count them, out of habit.', tint: '#241d10' },
                    { text: 'You count them again.', cast: [{ sprite: CONCEPT_SPRITES.shade, dim: true, size: 120 }], tint: '#0f0c14' },
                ],
            },
            {
                id: 'echo',
                when: 'Echo in mission 3, in the lamp store',
                title: 'Leave them lit',
                lines: [
                    { text: 'The flames stand still. An old lamplighter is reaching up with a long pole. A man in a crown catches his sleeve.', cast: [{ sprite: LAMP }, { sprite: KING }], tint: '#3a2f52' },
                    { speaker: 'The King', text: 'Leave them lit.', cast: [{ sprite: LAMP, dim: true }, { sprite: KING, size: 124 }], tint: '#3a2f52' },
                    { speaker: 'The lamplighter', text: 'Sire, it’s past midnight. You can’t sleep in this.', cast: [{ sprite: LAMP, size: 124 }, { sprite: KING, dim: true }], tint: '#3a2f52' },
                    { speaker: 'The King', text: 'I don’t mind if I don’t sleep. I mind if it wakes.', cast: [{ sprite: LAMP, dim: true }, { sprite: KING, size: 124 }], tint: '#2b2340' },
                    { text: 'He is looking at the floor behind him.', tint: '#1c1730' },
                ],
            },
            {
                id: 'before',
                when: 'Before the boss',
                title: 'On the wall',
                lines: [
                    { text: 'Two lamps are lit in the round hall. Between them, on the floor, lies the shadow of a man in a crown.', tint: '#30264a' },
                    { text: 'There is nobody standing there.', cast: [{ sprite: SHADOW, dim: true, size: 140 }], tint: '#1f1834' },
                    { text: 'It turns its head.', cast: [{ sprite: SHADOW, size: 170 }], tint: '#120d20' },
                ],
            },
            {
                id: 'after',
                when: 'After the boss',
                title: 'Lights out',
                lines: [
                    { text: 'The chandelier slows, and stops. For the first time in this wing you can see every corner.', tint: '#3a2c16' },
                    { text: 'You leave one lamp lit, and shut the door.', tint: '#2a2013' },
                    { text: 'Far off, in the throne room, a man lifts his hand in front of the fire and turns it over.', cast: [{ sprite: KING, size: 130 }], tint: '#4a2414' },
                    { text: 'Nothing moves on the wall behind him.', cast: [{ sprite: KING, size: 130 }], tint: '#1a0d0a' },
                ],
            },
        ],
        threads: [
            { question: 'What was the shadow?', options: ['The darkness, wearing the shape of the man it wanted.', 'The good part of him. It tried to get away, and he locked it up here.', 'Only a shadow. His fear did the rest.'] },
            { question: 'Who put out the lamps?', options: ['The oil ran out. Nothing more than that.', 'The king himself, one night, on purpose.', 'The last lamplighter, out of pity, so that he could sleep.'] },
            { question: 'What does beating it do to the king?', options: ['Frees him of it, too late.', 'Takes the last of him away.', 'Nothing, and that is the frightening answer.'] },
        ],
    },
    missions: [
        {
            id: 'round',
            name: 'The Lamp Round',
            replaces: 'Takes the place of Barracks Wing.',
            objective: 'Light the five lamps between the yard and the portcullis hall.',
            newThing: 'Lamps you can light, and enemies that put them out.',
            spawns: 'Husks, Moths that gather at any lit lamp, one Snuffer and one Lamplighter.',
            beats: [
                { kind: 'teach', title: 'First lamp', text: 'Stand by it for a moment and it lights. The room fills with colour, and with moths.' },
                { kind: 'fight', title: 'The Snuffer', text: 'It ignores you and goes for the lamps. Chase it, or hold the light you have.' },
                { kind: 'calm', title: 'Still at work', text: 'A Lamplighter walks its round in the dark, lighting nothing, because its pole has no flame. Its lantern does.' },
                { kind: 'big', title: 'All five', text: 'With every lamp lit the hall is bright on all sides. For a moment nobody has a shadow, and everything goes very quiet.' },
            ],
            leavesKnowing: 'Lamps are yours to light. Someone wanted no shadows here.',
        },
        {
            id: 'long',
            name: 'Long Shadows',
            replaces: 'Takes the place of West Wall Walk.',
            objective: 'Reach the top of the walk with the lantern still lit.',
            newThing: 'Your own shadow, and the Shades that step on it.',
            spawns: 'Shades, one at a time and then in pairs. Moths. Ravens that knock lamps over.',
            beats: [
                { kind: 'calm', title: 'One too many', text: 'Along the gallery wall your shadows walk beside you. There is one more than there should be. It does nothing at all.' },
                { kind: 'teach', title: 'Stepped on', text: 'The first Shade crosses your shadow and you cannot move for a moment. Closer to a lamp, it cannot reach.' },
                { kind: 'teach', title: 'Quick and slow', text: 'Lamplight makes you quick. The dark between two lamps is slow. Plan the crossing.' },
                { kind: 'fight', title: 'Three galleries', text: 'The narrow lanes, lit from one end. Your shadow fills the whole lane behind you.' },
                { kind: 'big', title: 'The arm', text: 'At the top, a hand the size of a door comes down the wall, puts out the last lamp, and goes back the way it came.' },
            ],
            leavesKnowing: 'Stay close to lamps. Something here is much bigger than a Shade.',
        },
        {
            id: 'store',
            name: 'Four Hundred Lamps',
            replaces: 'Takes the place of Royal Chambers.',
            objective: 'Carry oil from the store to the Hall of Lamps, three times.',
            newThing: 'Light from two sides makes a shadow solid.',
            spawns: 'Shades, two Snuffers, a Lamplighter, and the shadow of a knight.',
            beats: [
                { kind: 'calm', title: 'Faces to the wall', text: 'The gallery is hung with portraits. The king has been cut out of every one.' },
                { kind: 'teach', title: 'A shadow with a sword', text: 'A knight’s shadow, with no knight. Your attacks pass through until a second lamp is lit behind it.' },
                { kind: 'big', title: 'Leave them lit', text: 'The echo in the lamp store. The king would rather never sleep than let one lamp go out.' },
                { kind: 'fight', title: 'Third jar', text: 'Snuffers and Shades together, with the lamps you filled going out behind you.' },
                { kind: 'big', title: 'It has seen you', text: 'Pour the last jar and the hall lights up. On the far wall the shadow of a crown turns round.' },
            ],
            leavesKnowing: 'Two lights and it is real. One light and it is only longer.',
        },
        {
            id: 'hall',
            name: 'The Hall of Lamps',
            replaces: 'Takes the place of Royal Bedchamber (the Alpha Wolf stand-in).',
            objective: 'Leave one lamp burning.',
            newThing: 'One arm for each lamp, right at the start and slowly.',
            spawns: 'The King’s Shadow, one Snuffer at a time, Shades in phase 2.',
            beats: [
                { kind: 'calm', title: 'Nobody standing there', text: 'The shadow lies still until you light, or put out, any lamp.' },
                { kind: 'fight', title: 'Long arms', text: 'The first time you light a third lamp to see better, and learn what that costs.' },
                { kind: 'big', title: 'Yours too', text: 'It reaches past you, and picks up your shadow by the neck.' },
                { kind: 'big', title: 'Eclipse', text: 'Four lamps die one after another. The chandelier starts to swing.' },
                { kind: 'calm', title: 'Nothing on the wall', text: 'The throne room, for two lines. Then the map opens.' },
            ],
            leavesKnowing: 'The king has no shadow any more.',
        },
    ],
    maps: [
        {
            id: 'hall',
            label: 'Missions 3 and 4',
            caption: 'The four royal rooms rebuilt: a long gallery across the top, a round hall below it, and four small rooms at the corners. The ways in stay where they are now.',
            terrain: lampTerrain,
            props: [...GALLERY_LAMPS, ...HALL_LAMPS, { kind: 'table', col: 2, row: 17, w: 1, h: 6 }, { kind: 'table', col: 5, row: 17, w: 1, h: 6 }, { kind: 'bed', col: 39, row: 32, w: 3, h: 3 }, { kind: 'hearth', col: 41.6, row: 19, w: 1, h: 3 }],
            routes: [{ label: 'Carrying oil in mission 3', color: '#ffd36b', points: [[4, 19], [4, 28.5], [10, 28.5], [18, 28.5]] }],
            markers: [
                { n: 1, col: 1.6, row: 11, kind: 'start', title: 'The way in', text: 'From the guard room, as now.' },
                { n: 2, col: 13, row: 6.8, title: 'Gallery of empty frames', text: 'Twelve pillars. Every one throws a shadow you can hide in, or be grabbed from.' },
                { n: 3, col: 4, row: 23.8, title: 'Lamp store', text: 'Oil jars, and the echo.' },
                { n: 4, col: 21.5, row: 24, kind: 'big', title: 'Hall of Lamps', text: 'Twenty-six tiles across. The chandelier hangs in the middle.' },
                { n: 5, col: 40, row: 17, title: 'Study', text: 'All the mirrors face the wall. One can be turned round to give a second light.' },
                { n: 6, col: 38.6, row: 40, title: 'Where he slept', text: 'A small bed with lamps on all four sides. No enemies.' },
            ],
        },
        {
            id: 'reach',
            label: 'What two lamps do',
            caption: 'The boss fight with the west and north lamps lit. It is standing at 1. Everything in purple is where it can strike this round.',
            terrain: lampTerrain,
            props: [HALL_LAMPS[0], HALL_LAMPS[1]],
            wash: 'rgba(10,6,24,0.45)',
            zones: [
                { label: 'North lamp’s arm', color: '#c9b3ff', shape: { kind: 'rect', col: 20, row: 30, w: 4, h: 9 } },
                { label: 'West lamp’s arm', color: '#c9b3ff', shape: { kind: 'rect', col: 23.4, row: 26, w: 9, h: 4 } },
            ],
            routes: [
                { label: 'North lamp', color: '#ffd36b', dashed: true, points: [[21.5, 18.8], [21.5, 25.4]] },
                { label: 'West lamp', color: '#ffd36b', dashed: true, points: [[11.8, 28], [18.8, 28]] },
            ],
            markers: [
                { n: 1, col: 21.5, row: 28, kind: 'enemy', title: 'The King’s Shadow', text: 'One arm points away from each lit lamp.' },
                { n: 2, col: 17, row: 23.6, kind: 'start', title: 'The safest place', text: 'Between the two lamps. No arm can point here.' },
                { n: 3, col: 31.6, row: 24, title: 'East lamp, out', text: 'Light it and the boss is lit from both sides, so it turns solid. It also gets an arm pointing west.' },
                { n: 4, col: 21.5, row: 41, title: 'South lamp, out', text: 'The same, but that arm points north.' },
            ],
        },
        {
            id: 'wing',
            label: 'The whole wing',
            caption: 'All four missions on today’s map. The barracks, portcullis hall and wall walk keep their layout and gain lamps.',
            terrain: () => overlay(castleBlock(58, 44, 3, 3), lampTerrain(), 22, 0),
            props: [[54, 58], [48, 53], [33, 52], [26, 56], [20, 53], [20, 42], [20, 28], [14, 40], [14, 26]].map(([col, row]) => ({ kind: 'lamp' as const, col, row })),
            routes: [
                { label: '1. The Lamp Round', color: '#4ade80', points: [[54, 64], [54, 54], [44, 54], [24, 54]] },
                { label: '2. Long Shadows', color: '#60a5fa', points: [[20, 54], [20, 24], [17, 24], [17, 41.5], [14, 41.5], [14, 11], [20, 11]] },
                { label: '3 and 4. Gallery and hall', color: '#ffb44d', points: [[22, 11], [24, 7], [43.5, 7], [43.5, 24]] },
            ],
            markers: [
                { n: 1, col: 54, row: 62, kind: 'start', title: 'Barracks yard', text: 'The sheet of orders, and the first lamp.' },
                { n: 2, col: 36, row: 54, kind: 'big', title: 'Portcullis hall', text: 'The fifth lamp. Nobody has a shadow.' },
                { n: 3, col: 17, row: 33, title: 'Galleries', text: 'Three narrow lanes, each lit from one end.' },
                { n: 4, col: 14, row: 16, kind: 'big', title: 'Top of the walk', text: 'The arm comes down the wall.' },
                { n: 5, col: 43.5, row: 28, kind: 'big', title: 'Hall of Lamps', text: 'The King’s Shadow.' },
            ],
        },
    ],
    mechanics: [
        {
            id: 'reach', name: 'One arm for each lamp', pick: true, size: 'Large', demo: 'reach',
            what: 'It can only strike along its own shadow, and it has one for every lit lamp.',
            answer: 'Stand on the lamp side. Choose which lamps are lit.',
            why: 'Players shape the boss’s attacks themselves.',
            ladder: {
                long: { step: 'hint', how: 'One huge arm, once, that hurts nobody.' },
                store: { step: 'teach', how: 'The knight’s shadow has a sword, and the same rule.' },
                hall: { step: 'test', how: 'Two lamps lit, and a slow first strike.' },
                boss: { step: 'boss', how: 'All of phases 1 and 2.' },
            },
        },
        {
            id: 'cross', name: 'Lit from both sides', pick: true, size: 'Medium', demo: 'crosslight',
            what: 'Shadow enemies take no damage until two lights reach them from opposite sides.',
            answer: 'Send somebody round with the lantern.',
            why: 'Makes you want the very lamps that give it more arms.',
            ladder: {
                round: { step: 'hint', how: 'Five lamps, no shadows at all.' },
                store: { step: 'teach', how: 'The knight.' },
                boss: { step: 'boss', how: 'How you hurt it, from start to finish.' },
            },
        },
        {
            id: 'own', name: 'Your own shadow', pick: true, size: 'Medium', demo: 'ownshadow',
            what: 'Your shadow is a place enemies can step on. If they do, you cannot move for a moment.',
            answer: 'Stay close to lamps, where it is short.',
            why: 'You start to look at your own character in a new way, and it costs one rule.',
            ladder: {
                round: { step: 'hint', how: 'You see that you have one.' },
                long: { step: 'teach', how: 'One Shade, then two.' },
                store: { step: 'test', how: 'While carrying oil.' },
                boss: { step: 'boss', how: 'Phase 2.' },
            },
        },
        {
            id: 'quick', name: 'Quick in light, slow in dark', pick: true, size: 'Low', demo: 'eclipse',
            what: 'Your clock runs faster in lamplight and slower in the dark. The boss is the other way round.',
            answer: 'Do your big casts in the light.',
            why: 'Teaches time dilation as a place on the floor, which is the easiest way to read it.',
            ladder: {
                long: { step: 'teach', how: 'Dark stretches between lamps.' },
                store: { step: 'test', how: 'Oil jars are slow already.' },
                boss: { step: 'boss', how: 'Matters most in the eclipse.' },
            },
        },
        {
            id: 'snuff', name: 'Lamps go out', pick: true, size: 'Low', demo: 'snuff',
            what: 'Lamps can be lit by standing near them, and put out by enemies.',
            answer: 'Decide which lamp is worth defending.',
            why: 'Gives you something to do with your feet in every mission.',
            ladder: {
                round: { step: 'teach', how: 'The whole mission.' },
                long: { step: 'test', how: 'One lantern, carried.' },
                store: { step: 'test', how: 'Two Snuffers.' },
                boss: { step: 'boss', how: 'One Snuffer at a time.' },
            },
        },
        {
            id: 'double', name: 'Your shadow gets up', pick: true, size: 'Medium', demo: 'double',
            what: 'In the last phase your shadow walks the path you walked a few seconds ago, and hurts anyone it touches.',
            answer: 'Do not go back the way you came.',
            why: 'Pays off "your own shadow", and suits turn based play: it is your last round again.',
            ladder: {
                long: { step: 'hint', how: 'One shadow too many on the wall.' },
                boss: { step: 'boss', how: 'Phase 3 only.' },
            },
        },
        {
            id: 'eclipse', name: 'Eclipse', pick: true, size: 'Medium', demo: 'eclipse',
            what: 'All lamps out except a swinging chandelier. Everything outside its light is hit at once.',
            answer: 'Walk with the light.',
            why: 'The big attack of the wing, and practice for the Fallen King’s.',
            ladder: {
                store: { step: 'hint', how: 'The chandelier sways when you pour the oil.' },
                boss: { step: 'boss', how: 'Phase 3, every third round.' },
            },
        },
        { id: 'doors', name: 'Doors made of shadow', pick: false, size: 'Medium', what: 'It sinks into one pillar’s shadow and steps out of another.', answer: 'Watch for the shadow that moves.', why: 'I use it lightly in phase 2. It could be a bigger part if you want a faster fight.' },
        { id: 'wall', name: 'Watch the wall', pick: false, size: 'Low', what: 'Attacks show on the wall as moving shapes one round before they happen.', answer: 'Read the wall, not the boss.', why: 'Beautiful, but the camera looks straight down, so walls are thin strips.' },
        { id: 'moths', name: 'Moths', pick: false, size: 'Low', what: 'Small swarms fly to the brightest light, and to whoever holds it.', answer: 'Put the lantern down.', why: 'In as an enemy. As a boss mechanic it is only noise.' },
        { id: 'mirror', name: 'Mirrors', pick: false, size: 'Medium', what: 'Turn a mirror to send light down a corridor or behind the boss.', answer: 'Set them up before the fight.', why: 'A good puzzle for one room. In a fight there are enough angles already.' },
        { id: 'glass', name: 'Coloured lamps', pick: false, size: 'Medium', what: 'Red lamps burn, blue ones slow, green ones heal, and so do the shadows they cast.', answer: 'Pick your colours.', why: 'Worth keeping for a hard version of the fight.' },
        { id: 'steal', name: 'Stolen shadow', pick: false, size: 'Medium', what: 'It takes your shadow and with it one of your cards. It uses the card until you win it back.', answer: 'Chase your shadow.', why: 'Strong idea, but every card would need a version for enemies.' },
        { id: 'oil', name: 'Oil on the floor', pick: false, size: 'Low', what: 'Broken lamps leave oil that burns for a round when lit. It makes light, and shadows.', answer: 'Use it as a third lamp.', why: 'Easy to add later. The mage would love it.' },
        { id: 'dark', name: 'Hide in the dark', pick: false, size: 'Medium', what: 'It cannot see you while you stand in the dark. You are slow, but safe.', answer: 'Take turns being the bait.', why: 'Pulls against the eclipse. One or the other.' },
        { id: 'sun', name: 'The hall as a sundial', pick: false, size: 'Medium', what: 'One light circles the hall, and every pillar’s shadow sweeps round like a clock hand.', answer: 'Walk round with the gaps.', why: 'My favourite of those I left out. Could replace the swinging chandelier.' },
        { id: 'puppet', name: 'Hand shadows', pick: false, size: 'Medium', what: 'Two hands on the wall make a wolf, then a bird. The animal comes out and attacks.', answer: 'Know the shapes, get ready.', why: 'Charming, and perhaps too funny for this wing.' },
        { id: 'lantern', name: 'The lantern bearer', pick: false, size: 'Low', what: 'One player carries the light. They move slowly, cannot attack, and everyone needs them.', answer: 'Guard them, and swap often.', why: 'Not being able to attack is no fun. The lantern should cost less than that.' },
        { id: 'bait', name: 'False treasure', pick: false, size: 'Low', what: 'A lit chest at the end of a dark hall. The light is the trap.', answer: 'Look at where its shadow falls.', why: 'A nice surprise for one mission, once.' },
    ],
    enemies: [
        { name: 'Shade', sprite: CONCEPT_SPRITES.shade, status: 'new', size: 'Medium', stats: '30 health, speed 75, slower in light', does: 'Goes for your shadow, not for you. If it steps on it you cannot move for a moment.', where: 'Missions 2 and 3, phase 2 of the boss.' },
        { name: 'Snuffer', sprite: CONCEPT_SPRITES.snuffer, status: 'new', size: 'Low', stats: '40 health, speed 65', does: 'Walks from lamp to lamp and puts them out. Fights back only if cornered.', where: 'Missions 1 and 3, one at a time with the boss.' },
        { name: 'Lamplighter', sprite: LAMP, status: 'new look', size: 'Low', stats: '42 health, speed 40', does: 'A husk on its round, with a lantern. Its light works for you, so you may not want to kill it yet.', where: 'Missions 1 and 3.' },
        { name: 'Moths', sprite: CONCEPT_SPRITES.moth, status: 'new look', size: 'Low', stats: '6 health each, in swarms', does: 'Swarmlings that fly to the brightest light nearby.', where: 'Missions 1 and 2.' },
        { name: 'Shadow of a Knight', sprite: UNIT_SPRITE_URLS.iron_warden, status: 'new look', size: 'Medium', stats: '90 health per player', does: 'The Iron Warden as a dark outline. Passes through everything unless lit from both sides.', where: 'Mission 3, as the lesson before the boss.' },
        { name: 'Husk, Raven', sprite: UNIT_SPRITE_URLS.husk, status: 'in game', size: 'Low', stats: 'As they are now', does: 'The last of the guard, and birds that knock over lamps.', where: 'Missions 1 and 2.' },
        { name: 'The King’s Shadow', sprite: SHADOW, status: 'new', size: 'Large', stats: '180 health per player', does: 'Strikes along shadows. Pins you by yours. Puts out the lights.', where: 'One arm in mission 2, one turn of the head in mission 3, boss of mission 4.' },
    ],
    demos: SHADOW_DEMOS,
    build: {
        questions: [
            'Turn based: should shadows be drawn for where units are now, or for where they will be when the strike lands? I suggest both, the second one faint.',
            'Real time: a pin of a full round is too long. Would two seconds feel right?',
            'Should lamps take a card, or only standing next to them? I suggest standing, so every class can do it.',
            'May player abilities that make light (torches, fire) give it an arm as well? It would be a wonderful surprise, and hard to balance.',
            'Do you want the Fallen King to have no shadow? It is one line of story and a small change to how he is drawn.',
        ],
        fresh: [
            { what: 'Cast shadows', size: 'Large', note: 'Work out where a unit’s shadow falls from each lamp, as a shape that attacks and players can both use. Everything here stands on this.' },
            { what: 'Lit from both sides', size: 'Low', note: 'A check on the angles between lights that reach a unit. Easy once shadows exist.' },
            { what: 'Lamps you can light', size: 'Low', note: 'A light with an on and off state, changed by standing near it or by an enemy action.' },
            { what: 'Clock speed from light', size: 'Low', note: 'Tie the time dilation that exists to the light level under a unit.' },
            { what: 'Replay of a path', size: 'Medium', note: 'Record where a unit walked and walk it again. Useful later for echoes and time magic.' },
            { what: 'Swinging light', size: 'Low', note: 'A light that follows a path. Nice for ships, carts and lanterns too.' },
        ],
        reuse: [
            { what: 'Light and darkness', where: 'Lights, darkness and walls that block light are all in the game.' },
            { what: 'Light Hate', where: 'Enemies that weaken in bright light already exist. Shades use the same rule.' },
            { what: 'Time dilation', where: 'Quick and slow already work for units, in both modes.' },
            { what: 'Iron Warden', where: 'Built, but not in any mission yet. The knight’s shadow can be it.' },
            { what: 'Courtyard patrols', where: 'For Lamplighters on their round.' },
            { what: 'Echo scenes', where: 'For the lamp store memory.' },
        ],
    },
};
