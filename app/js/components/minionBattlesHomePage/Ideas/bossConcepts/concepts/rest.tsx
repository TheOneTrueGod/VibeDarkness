/** Idea 3: the royal rooms as they are, asleep, with the woman who sang them to sleep. */
import { TerrainType } from '../../../../../games/minion_battles/terrain/TerrainType';
import { fillEllipse, type TerrainArray } from '../../../../../games/minion_battles/terrain/mapTools';
import { UNIT_SPRITE_URLS } from '../../../../../games/minion_battles/game/units/unit_defs/unitSprites';
import type { BossConcept, MapProp } from '../conceptTypes';
import { CONCEPT_SPRITES } from '../conceptSprites';
import { castleBlock } from '../castleBase';
import { paint } from '../demo/rooms';
import { REST_DEMOS } from './restDemos';

const { DeepWater, Dirt, Flowers, Gravel, ShallowWater, Water } = TerrainType;

const FURNITURE: readonly MapProp[] = [
    { kind: 'bed', col: 13, row: 3, w: 4, h: 4 },
    { kind: 'hearth', col: 25, row: 0.6, w: 4, h: 1.2 },
    { kind: 'hearth', col: 39, row: 42, w: 3, h: 1.2 },
    { kind: 'bell', col: 25.5, row: 24, w: 1, h: 1 },
    { kind: 'table', col: 36, row: 13, w: 2, h: 2 },
    { kind: 'table', col: 36, row: 28, w: 2, h: 8 },
    { kind: 'pillow', col: 9, row: 15, w: 1.4, h: 1 },
    { kind: 'pillow', col: 31, row: 17, w: 1.4, h: 1 },
    { kind: 'pillow', col: 30, row: 34, w: 1.4, h: 1 },
    ...[[3, 9], [19, 2], [23, 19], [41, 2], [41, 24], [23, 41]].map(([col, row]) => ({ kind: 'candle' as const, col, row })),
];

/** The same rooms, seen asleep: walls thin out, flowers grow through the carpet, and there is one more door. */
function dreamTerrain(): TerrainArray {
    let t = paint(
        castleBlock(59, 44, 2, 2),
        [20, 2, 4, 7, Gravel],
        [20, 13, 4, 6, Gravel],
        [2, 19, 7, 5, Gravel],
        [30, 19, 10, 5, Gravel],
        [11, 1, 8, 1, Dirt],
        [14, 0, 2, 1, Dirt],
    );
    t = fillEllipse(t, { col: 3, row: 11 }, { col: 9, row: 18 }, Flowers);
    t = fillEllipse(t, { col: 25, row: 9 }, { col: 32, row: 16 }, Flowers);
    t = fillEllipse(t, { col: 24, row: 29 }, { col: 32, row: 36 }, Flowers);
    t = fillEllipse(t, { col: 3, row: 27 }, { col: 18, row: 40 }, ShallowWater);
    t = fillEllipse(t, { col: 4, row: 28 }, { col: 17, row: 39 }, Water);
    t = fillEllipse(t, { col: 6, row: 30 }, { col: 15, row: 37 }, DeepWater);
    // A way across the pool that is not there when you are awake.
    return paint(t, [10, 26, 2, 15, ShallowWater], [3, 33, 16, 2, ShallowWater]);
}

const LADY = CONCEPT_SPRITES.lady;
const MAID = CONCEPT_SPRITES.maid;
const KING = UNIT_SPRITE_URLS.chess_king;
const HUSK = UNIT_SPRITE_URLS.husk;

export const REST_CONCEPT: BossConcept = {
    id: 'wing-idea-rest',
    name: '3. The King’s Rest (royal rooms)',
    wing: 'Upper left wing as it is painted today: bedroom, baths, solar and privy chamber, all asleep.',
    tagline: 'The king stopped sleeping. His old nurse sang to him until the whole wing slept, and he still did not.',
    accent: '#8fb8ff',
    pitch: [
        'Nothing in these rooms wants to hurt you. The fire is warm, the bed is made, and someone is singing. That is the danger.',
        'Every room you have already built gets a job. The fire makes you drowsy. The baths wake you. The bell in the oratory wakes everyone. The bed is where you must never lie down.',
        'And when you do fall asleep, you do not stop playing. You carry on inside the dream, where the wing has one more door.',
    ],
    heroDemo: 'drowsy',
    boss: {
        name: 'The Lady of the Bedchamber',
        sprite: LADY,
        size: 'Extra large (28 px)',
        health: '170 per player',
        speed: '36 while singing, 80 when she stops',
        arena: 'All four royal rooms, joined in a loop',
        line: 'She slows your clock with every verse, and tucks you in when it stops.',
        phases: [
            {
                name: 'Lullaby',
                from: 100,
                to: 65,
                text: 'She walks from room to room, singing. Maids follow her and tidy up anyone who is not moving.',
                uses: ['Song rings with a gap', 'Counting sheep', 'Two Hollow Maids'],
                answer: 'Stand in the gaps. Wash in the baths before the fifth moon.',
            },
            {
                name: 'Turn down the bed',
                from: 65,
                to: 25,
                text: 'She goes to the bed. Threads that only sleepers can see protect her.',
                uses: ['Sheets that pull you to the bed', 'Three threads, in three different rooms of the dream', 'Maids go for sleeping bodies'],
                answer: 'Choose who sleeps and who stands guard. Ring the bell to call everyone back.',
            },
            {
                name: 'Hush',
                from: 25,
                to: 0,
                text: 'She stops singing. It is the first quiet this wing has had in years, and she wakes up. She is fast, and you are still slow.',
                uses: ['She moves at double speed', 'Waking and dreaming flicker: each room is in one or the other', 'She tries to carry one player to the bed'],
                answer: 'Fight her in the cold water, where you are quick too.',
            },
        ],
        notes: [
            'Being asleep must never mean waiting. The dream self has its own work, and always a way back.',
            'If everyone sleeps at once, the dream shifts for a round and wakes the player with most health, so it cannot end the fight by accident.',
            'She never raises her voice, and never says anything unkind.',
        ],
    },
    themes: [
        { title: 'Every comfort is a trap', text: 'Warmth, song, pillows and blankets all slow you down. Cold water, bells and draughts save you.', seen: 'Each of the four rooms has one comfort and one discomfort.' },
        { title: 'She loved him', text: 'She sang to the king when he was a boy. She is not under anyone’s orders. She thinks she is helping you.', seen: 'A child’s bed behind a screen, her voice in the galleries, the way she fights.' },
        { title: 'The door in the dream', text: 'The king said that if he slept, it would come through the door. There is no door. Then you fall asleep, and there is.', seen: 'Mission 3 shows it. The end of the boss fight lets you stand in front of it.' },
    ],
    verdict: [
        { label: 'What it does best', text: 'It uses the rooms you have already painted, almost unchanged, and gives each of them a reason to be there.' },
        { label: 'For the Fallen King', text: 'The most direct lesson in time dilation of the four. You feel your clock slow down, and you know what speeds it up.' },
        { label: 'Fits the story', text: 'Gives you a door for the darkness to have come through, without saying what was behind it.' },
        { label: 'The risk', text: 'Slowing players down can feel like lag, above all in real time. It must be loud and clear: moons, blue light, a slower sound.' },
        { label: 'Tone', text: 'Quiet and sad where the other wings are loud. A good change of pace before the last boss.' },
    ],
    story: {
        scenes: [
            {
                id: 'watch',
                when: 'Before mission 1',
                title: 'The night watch',
                lines: [
                    { text: 'The barracks is full. Every bunk has someone in it.', tint: '#1c2742' },
                    { text: 'They are breathing. All of them, together, in and out.', cast: [{ sprite: HUSK, dim: true }, { sprite: HUSK, dim: true }, { sprite: HUSK, dim: true }], tint: '#1c2742' },
                    { text: 'One has his boots on. He got up for his watch, and got as far as the door.', cast: [{ sprite: HUSK }], tint: '#1c2742' },
                    { text: 'Walk softly.', tint: '#141c33' },
                ],
            },
            {
                id: 'song',
                when: 'Before mission 2',
                title: 'Third verse',
                lines: [
                    { text: 'You can hear it from the bottom of the stairs. A woman, singing. It is the kind of song you already know.', tint: '#22315a' },
                    { text: 'You catch yourself on the third verse. You do not remember the first two.', tint: '#22315a' },
                    { text: 'Your hand is on the rail. You do not know how long you have been standing here.', tint: '#1a2446' },
                ],
            },
            {
                id: 'echo',
                when: 'Echo in mission 3, at the bedside',
                title: 'Nine nights',
                lines: [
                    { text: 'The candle flames stop. A man sits on the edge of the bed. A woman holds his hands.', cast: [{ sprite: KING }, { sprite: LADY }], tint: '#1d3350' },
                    { speaker: 'The woman', text: 'Nine nights, my love. Even kings sleep.', cast: [{ sprite: KING, dim: true }, { sprite: LADY, size: 124 }], tint: '#1d3350' },
                    { speaker: 'The King', text: 'If I sleep, it comes through the door.', cast: [{ sprite: KING, size: 124 }, { sprite: LADY, dim: true }], tint: '#1d3350' },
                    { speaker: 'The woman', text: 'There is no door there.', cast: [{ sprite: KING, dim: true }, { sprite: LADY, size: 124 }], tint: '#1d3350' },
                    { speaker: 'The King', text: 'Sing it again.', cast: [{ sprite: KING, size: 124 }, { sprite: LADY, dim: true }], tint: '#16263c' },
                ],
            },
            {
                id: 'before',
                when: 'Before the boss',
                title: 'You look tired',
                lines: [
                    { text: 'The bed has been turned down. There is one pillow for each of you.', tint: '#2a2344' },
                    { speaker: 'The woman', text: 'There you are. You look so tired.', cast: [{ sprite: LADY, size: 150 }], tint: '#2c3a6e' },
                    { speaker: 'The woman', text: 'He would not lie down for me. You will, won’t you?', cast: [{ sprite: LADY, size: 160 }], tint: '#2c3a6e' },
                ],
            },
            {
                id: 'after',
                when: 'After the boss',
                title: 'The door',
                lines: [
                    { text: 'The song ends in the middle of a line. All over the castle, people breathe out.', tint: '#22315a' },
                    { text: 'She has lain down at last. She looks very old, and quite happy.', cast: [{ sprite: LADY, dim: true, size: 130 }], tint: '#22315a' },
                    { text: 'You sit on the bed, only for a moment, and close your eyes. When you open them there is a door in the north wall.', tint: '#1a1838' },
                    { text: 'It is open. It opens from this side.', tint: '#0d0b20' },
                ],
            },
        ],
        threads: [
            { question: 'What is behind the door?', options: ['Whatever the darkness is.', 'Another version of the castle, where he said no.', 'Nothing. He opened it to look, and that was enough.'] },
            { question: 'Who opened it?', options: ['The king, in his sleep, without knowing.', 'The king, on purpose, because he was offered something.', 'It was opened from the other side, and he was only too tired to shut it.'] },
            { question: 'Did her song help or harm?', options: ['It held the door shut for years.', 'It is what made him sleep, once, and once was enough.', 'It did nothing. She never knew.'] },
        ],
    },
    missions: [
        {
            id: 'watch',
            name: 'The Night Watch',
            replaces: 'Takes the place of Barracks Wing.',
            objective: 'Cross the barracks. Wake as few sleepers as you can.',
            newThing: 'Sleepers. They wake if bumped or hurt.',
            spawns: 'Sleeping husks in every bunk and some on their feet, Dark Wolves that do not care who they wake.',
            beats: [
                { kind: 'calm', title: 'All together', text: 'Everyone in the room breathes in time. The floor plan is a path between them.' },
                { kind: 'teach', title: 'Sleepwalkers', text: 'Some walk their old patrol routes with their eyes shut. Time your crossing.' },
                { kind: 'fight', title: 'Wolves in the dormitory', text: 'A loud fight in a quiet room. Where you fight decides how many you wake.' },
                { kind: 'big', title: 'They all turn over', text: 'As the last wolf falls, every sleeper in the hall turns to face the stairs. Then you hear the song too.' },
            ],
            leavesKnowing: 'They are not dead, and not guarding. Something is keeping them asleep.',
        },
        {
            id: 'song',
            name: 'Lullaby',
            replaces: 'Takes the place of West Wall Walk.',
            objective: 'Follow the song to the top of the walk.',
            newThing: 'Song rings and drowsiness, up to three moons only.',
            spawns: 'Night Candles, sleepwalking husks, Ravens that drop asleep mid-air.',
            beats: [
                { kind: 'teach', title: 'First verse', text: 'Rings come down the gallery, slowly, one at a time. Nothing else happens. You feel your steps get heavy.' },
                { kind: 'teach', title: 'A draught', text: 'Cold air blows through the murder holes. Stand in it and the moons go out.' },
                { kind: 'fight', title: 'Night Candles', text: 'Their light is warm and makes you drowsy. Put them out, or fight in the dark.' },
                { kind: 'big', title: 'Lost time', text: 'The screen fades in the middle of a gallery. You are ten steps further on, and there are blankets round your shoulders.' },
            ],
            leavesKnowing: 'Gaps in the song are safe. Cold wakes you.',
        },
        {
            id: 'rooms',
            name: 'Turn Down the Bed',
            replaces: 'Takes the place of Royal Chambers. All four rooms, as painted.',
            objective: 'Light the three candles by the bed. One can only be lit asleep.',
            newThing: 'Falling asleep, and the dream.',
            spawns: 'Four Hollow Maids, Bolsters among the cushions, sleepwalkers.',
            beats: [
                { kind: 'calm', title: 'Lovely rooms', text: 'A fire, a bath, a table laid for supper. Nothing attacks until you touch something.' },
                { kind: 'teach', title: 'The fifth moon', text: 'A quiet corner by the hearth, on purpose. The first player to sleep there wakes up in the dream, with the maid at a safe distance.' },
                { kind: 'fight', title: 'Maids', text: 'They ignore anyone who is awake and moving. They come for sleepers, with a blanket.' },
                { kind: 'big', title: 'Nine nights', text: 'The echo at the bedside. The king will not sleep, because of a door nobody else can see.' },
                { kind: 'big', title: 'One more door', text: 'In the dream, the third candle stands in front of a door in the north wall. Awake, that wall is blank.' },
            ],
            leavesKnowing: 'Sleep is a tool. Never leave a body alone.',
        },
        {
            id: 'lady',
            name: 'The King’s Rest',
            replaces: 'Takes the place of Royal Bedchamber (the Alpha Wolf stand-in).',
            objective: 'Let her rest.',
            newThing: 'The sheets, in phase 2. In phase 3, nothing: only less of what you had.',
            spawns: 'The Lady, two maids at the start and two more at 65%.',
            beats: [
                { kind: 'calm', title: 'One pillow each', text: 'You may lie down. She is delighted if you do.' },
                { kind: 'fight', title: 'Lullaby', text: 'She leads you round the four rooms. You learn to fight near the water.' },
                { kind: 'big', title: 'Half the party asleep', text: 'Players in the dream and players awake fight in the same rooms at the same time, for the same goal.' },
                { kind: 'big', title: 'Hush', text: 'The music stops. All the music, the game’s too. Then she runs.' },
                { kind: 'calm', title: 'The door', text: 'The last page of the wing, and your way into the story of what the king let in.' },
            ],
            leavesKnowing: 'There is a door, and it opens from this side.',
        },
    ],
    maps: [
        {
            id: 'waking',
            label: 'Awake',
            caption: 'The four royal rooms exactly as they are painted now. Only furniture is new. Each room has one comfort (warm colours) and one thing that wakes you.',
            terrain: () => castleBlock(59, 44, 2, 2),
            props: FURNITURE,
            zones: [
                { label: 'Drowsy', color: '#ff9d5c', shape: { kind: 'ellipse', col: 27, row: 3, rx: 5, ry: 4 } },
                { label: 'Drowsy', color: '#ff9d5c', shape: { kind: 'ellipse', col: 40, row: 40, rx: 4, ry: 4 } },
                { label: 'Wakes you', color: '#7dd3fc', shape: { kind: 'ellipse', col: 11, row: 33, rx: 8, ry: 7 } },
            ],
            routes: [{ label: 'Her walk in phase 1', color: '#8fb8ff', dashed: true, points: [[11, 10], [21, 11], [32, 10], [32, 21], [32, 38], [21, 37.5], [5, 35], [8, 25], [11, 12]] }],
            markers: [
                { n: 1, col: 2, row: 11, kind: 'start', title: 'The way in', text: 'From the guard room.' },
                { n: 2, col: 15, row: 8.5, kind: 'big', title: 'The bed', text: 'Phase 2 happens here. The sheets run out from it.' },
                { n: 3, col: 27, row: 4, title: 'Hearth', text: 'The solar’s fire. Mission 3 teaches sleep in front of it.' },
                { n: 4, col: 11, row: 33, title: 'The baths', text: 'Cold now. Clears every moon and makes you quick.' },
                { n: 5, col: 26, row: 26, title: 'Oratory bell', text: 'Wakes every sleeper at once. Takes a full round to ring.' },
                { n: 6, col: 37, row: 25.4, kind: 'enemy', title: 'Council table', text: 'Laid for supper. The chairs’ cushions are Bolsters.' },
                { n: 7, col: 4, row: 4.5, title: 'Dressing room', text: 'A child’s bed behind a screen. No enemies, ever.' },
            ],
        },
        {
            id: 'dream',
            label: 'Asleep',
            caption: 'The same rooms as sleepers see them. Walls that are thin in the dream let you cross quickly, so sleepers move round the wing by different routes from players who are awake.',
            terrain: dreamTerrain,
            props: [...FURNITURE.filter((p) => p.kind !== 'pillow'), { kind: 'door', col: 14, row: 0, w: 2, h: 1 }],
            wash: 'rgba(40,58,140,0.34)',
            zones: [],
            routes: [{ label: 'Cutting the three threads', color: '#c9dcff', points: [[27, 5], [21, 5], [15, 2], [5, 14], [5, 21], [11, 26], [11, 40], [18, 38]] }],
            markers: [
                { n: 1, col: 27, row: 5.5, kind: 'start', title: 'Where you fell asleep', text: 'Your body stays here. You have to come back to it.' },
                { n: 2, col: 15, row: 1.6, kind: 'big', title: 'The door', text: 'Not there when you are awake. In mission 3 it is shut. After the boss it is open.' },
                { n: 3, col: 5.5, row: 21, title: 'Thin walls', text: 'Four short cuts that only sleepers can use.' },
                { n: 4, col: 11, row: 33.6, title: 'The deep pool', text: 'In the dream the baths have no floor, and a path you can just see.' },
                { n: 5, col: 28.5, row: 32.5, title: 'Flowers', text: 'They grow where the king used to pace.' },
            ],
        },
        {
            id: 'wing',
            label: 'The whole wing',
            caption: 'All four missions on today’s map. Nothing is repainted. The barracks fill with sleepers, and the song comes down the wall walk from the royal rooms.',
            terrain: () => castleBlock(58, 44, 3, 3),
            zones: [{ label: 'Sleepers', color: '#8fb8ff', shape: { kind: 'rect', col: 45, row: 45, w: 20, h: 12 } }],
            routes: [
                { label: '1. The Night Watch', color: '#4ade80', points: [[54, 64], [54, 54], [44, 54], [24, 54]] },
                { label: '2. Lullaby', color: '#60a5fa', points: [[20, 54], [20, 24], [17, 24], [17, 41.5], [14, 41.5], [14, 11], [20, 11]] },
                { label: '3 and 4. The royal rooms', color: '#ffb44d', points: [[22, 11], [32, 10], [54, 10], [54, 38], [43, 37.5]] },
            ],
            markers: [
                { n: 1, col: 54, row: 61, kind: 'start', title: 'Barracks yard', text: 'Everyone breathes together.' },
                { n: 2, col: 33, row: 54, kind: 'big', title: 'Portcullis hall', text: 'They all turn over, and face the stairs.' },
                { n: 3, col: 20, row: 36, title: 'Galleries', text: 'Rings of song come down the lanes. Murder holes let in cold air.' },
                { n: 4, col: 14, row: 16, kind: 'big', title: 'Lost time', text: 'You are ten steps further on, with blankets round your shoulders.' },
                { n: 5, col: 37, row: 6, kind: 'big', title: 'The bed', text: 'Missions 3 and 4.' },
            ],
        },
    ],
    mechanics: [
        {
            id: 'drowsy', name: 'Drowsy', pick: true, size: 'Medium', demo: 'drowsy',
            what: 'Up to five moons. Each slows your whole clock by about a tenth. At five you fall asleep.',
            answer: 'Watch your moons, and wash before the fifth.',
            why: 'It teaches time dilation by making you feel it.',
            ladder: {
                song: { step: 'teach', how: 'Three moons at most. You cannot fall asleep yet.' },
                rooms: { step: 'test', how: 'All five, from the fire as well as the song.' },
                lady: { step: 'test', how: 'Every attack adds some.' },
                boss: { step: 'boss', how: 'All phases.' },
            },
        },
        {
            id: 'song', name: 'Song with a gap', pick: true, size: 'Medium', demo: 'drowsy',
            what: 'Rings spread out from the singer. Each has a gap, and the gap moves with the tune.',
            answer: 'Be where the gap will be.',
            why: 'Slow and readable, and players will hum it.',
            ladder: {
                watch: { step: 'hint', how: 'Heard at the end, not seen.' },
                song: { step: 'teach', how: 'One ring at a time down a corridor.' },
                boss: { step: 'boss', how: 'Phase 1. In phase 3, silence.' },
            },
        },
        {
            id: 'wake', name: 'Cold wakes you', pick: true, size: 'Low', demo: 'drowsy',
            what: 'Draughts, bath water and the bell clear your moons. Water also makes you quick for 5 seconds.',
            answer: 'Fight near something cold.',
            why: 'Gives the rooms their jobs, and shows fast time next to slow time.',
            ladder: {
                song: { step: 'teach', how: 'Draughts from the murder holes.' },
                rooms: { step: 'test', how: 'The baths, one room away.' },
                boss: { step: 'boss', how: 'Phase 3 is won in the water.' },
            },
        },
        {
            id: 'dream', name: 'Asleep, not out', pick: true, size: 'Large', demo: 'asleep',
            what: 'Your body stays behind. You play on as a dream self who sees things others cannot. Touch your body to wake.',
            answer: 'Do the job in the dream. Get back in time.',
            why: 'The best idea here. Being beaten by the main attack opens a second game instead of a waiting screen.',
            ladder: {
                watch: { step: 'hint', how: 'Sleepers murmur, all looking at the same empty wall.' },
                rooms: { step: 'teach', how: 'One quiet corner, one candle to light.' },
                boss: { step: 'boss', how: 'Phase 2 needs somebody asleep.' },
            },
        },
        {
            id: 'tuck', name: 'Tucked in', pick: true, size: 'Low', demo: 'asleep',
            what: 'A maid who reaches a sleeping body wraps it up. That player needs two bells, or a friend, to wake.',
            answer: 'Guard the bodies.',
            why: 'Gives awake players a clear job.',
            ladder: {
                song: { step: 'hint', how: 'You wake with a blanket round you.' },
                rooms: { step: 'teach', how: 'Maids, one at a time.' },
                boss: { step: 'boss', how: 'Phase 2, two at once.' },
            },
        },
        {
            id: 'sheets', name: 'The sheets', pick: true, size: 'Medium', demo: 'coverlet',
            what: 'Long strips of cloth slide towards the bed, carrying whatever stands on them. Others slide away.',
            answer: 'Stand on bare floor, or ride one the right way.',
            why: 'The only new thing in the boss fight, and you can read it before it moves.',
            ladder: {
                rooms: { step: 'hint', how: 'One sheet slides, once, and takes a chair with it.' },
                boss: { step: 'boss', how: 'Phase 2.' },
            },
        },
        {
            id: 'sheep', name: 'Counting sheep', pick: true, size: 'Medium', demo: 'sheep',
            what: 'Rams jump over the bed on a beat, each to its own mark. Only the landing hurts.',
            answer: 'Learn the order, and stand where one has just landed.',
            why: 'Everybody gets the joke, and it is a proper pattern too.',
            ladder: {
                rooms: { step: 'teach', how: 'Two rams in the dream, slowly.' },
                boss: { step: 'boss', how: 'Phase 1, ten at a time.' },
            },
        },
        { id: 'sleepers', name: 'Do not wake them', pick: false, size: 'Low', what: 'Rooms full of sleeping enemies that wake if bumped or hurt.', answer: 'Walk round them. Mind your area attacks.', why: 'I use it as the whole of mission 1, and the husks already do it. It is not starred only because the boss does not need it.' },
        { id: 'canopy', name: 'Behind the curtains', pick: false, size: 'Medium', what: 'She draws the bed curtains. Her outline shows on one of four, and she comes out of that one.', answer: 'Watch the shadow, not the curtain.', why: 'Lovely, but close to what the King’s Shadow idea does better.' },
        { id: 'candles', name: 'Bedtime candles', pick: false, size: 'Low', what: 'She snuffs candles one by one. When the last goes out, everybody gains two moons.', answer: 'Relight them.', why: 'The tower and the garden already ask you to look after lights.' },
        { id: 'nightmare', name: 'Bad dream', pick: false, size: 'Medium', what: 'A sleeper’s nightmare walks about in the waking world until they wake.', answer: 'Wake your friend, or fight it.', why: 'Good for higher difficulty. As a base rule it punishes sleeping, which I want people to try.' },
        { id: 'pillowfight', name: 'Pillow fight', pick: false, size: 'Low', what: 'Cushions can be thrown. They do no damage and knock back a long way.', answer: 'Knock maids off bodies.', why: 'Very silly. Keep it in a drawer.' },
        { id: 'story', name: 'Bedtime story', pick: false, size: 'Medium', what: 'She tells a story. Whatever she says next happens: "and then it rained".', answer: 'Listen, and move early.', why: 'A telegraph made of words is clever, but slow to read in a group.' },
        { id: 'swap', name: 'Rooms that swap', pick: false, size: 'Large', what: 'Asleep, the doors lead to different rooms.', answer: 'Learn the dream’s map.', why: 'Hard to follow on a shared screen. Thin walls give most of the feeling for less.' },
        { id: 'yawn', name: 'Yawning', pick: false, size: 'Low', what: 'A drowsy hero passes one moon to anyone standing next to them.', answer: 'Spread out when sleepy.', why: 'Funny and cheap. A good candidate if you want more pressure in groups.' },
        { id: 'teeth', name: 'Warm milk', pick: false, size: 'Low', what: 'Cups that heal you and give two moons.', answer: 'A fair trade, sometimes.', why: 'Could be a nice pickup in mission 3.' },
        { id: 'clock', name: 'Stopped clocks', pick: false, size: 'Medium', what: 'Clocks in each room set how fast time runs there.', answer: 'Wind them.', why: 'A second time system on top of drowsiness. Too much at once.' },
        { id: 'weight', name: 'Heavy blankets', pick: false, size: 'Low', what: 'Blankets fall on an area. You move slowly until you shake them off.', answer: 'Dodge, or cut free.', why: 'The sheets already do this, with more to think about.' },
    ],
    enemies: [
        { name: 'Sleepwalker', sprite: HUSK, status: 'in game', size: 'Low', stats: '42 health, speed 40', does: 'A husk on patrol with its eyes shut. The game already has husks that walk a route and wake when bumped or hurt.', where: 'Missions 1, 2 and 3.' },
        { name: 'Night Candle', sprite: CONCEPT_SPRITES.candle, status: 'new', size: 'Low', stats: '12 health, does not move', does: 'Gives light and drowsiness in the same circle. Kill it and you are awake in the dark.', where: 'Mission 2, and as threads in the dream.' },
        { name: 'Hollow Maid', sprite: MAID, status: 'new', size: 'Medium', stats: '40 health, speed 55', does: 'Ignores you while you move. Goes to anyone asleep and tucks them in.', where: 'Mission 3 and the boss fight.' },
        { name: 'Bolster', sprite: CONCEPT_SPRITES.bolster, status: 'new', size: 'Low', stats: '26 health', does: 'A cushion, until you stand next to it. Holds you for a moment and adds a moon.', where: 'Mission 3, one in every three cushions.' },
        { name: 'Dream Ram', sprite: CONCEPT_SPRITES.ram, status: 'new', size: 'Low', stats: 'Cannot be hurt', does: 'Jumps, lands, trots off. An attack in the shape of a sheep.', where: 'The dream in mission 3, then the boss.' },
        { name: 'The Lady of the Bedchamber', sprite: LADY, status: 'new', size: 'Large', stats: '170 health per player', does: 'Song, sheep, sheets, threads.', where: 'Heard from mission 1. Boss of mission 4.' },
    ],
    demos: REST_DEMOS,
    build: {
        questions: [
            'Real time: should drowsiness slow only what your hero does, or the player’s own view as well?',
            'Turn based: a slowed hero gets their next turn later. Is that enough, or should they also see it on the timeline as a longer round?',
            'Can one player play two bodies for a moment? The dream self is a second unit with the same cards.',
            'Playing alone, should she ever require you to be asleep? I suggest yes, with a slow maid and a shorter dream.',
            'Do you want the door? It points at an answer to what happened to the king, even if it does not give one.',
        ],
        fresh: [
            { what: 'Dream layer', size: 'Large', note: 'Units, walls and lights that only some players can see and touch. The expensive part. Useful later for ghosts, spirits and echoes.' },
            { what: 'Body and dream self', size: 'Medium', note: 'A hero leaves a body behind and controls a second unit until they touch.' },
            { what: 'Stacking slow', size: 'Low', note: 'Moons on top of the time dilation buff that exists, with a different ending at five.' },
            { what: 'Ring with a gap', size: 'Low', note: 'A spreading ring hitbox with an opening. Any singer, bell or shockwave can use it.' },
            { what: 'Sliding floor', size: 'Medium', note: 'Areas that carry units. Good for rivers, conveyor traps and wind as well.' },
        ],
        reuse: [
            { what: 'The four rooms', where: 'Used as painted. Only furniture and lights change.' },
            { what: 'Time dilation', where: 'Slow and fast already work for units, in both modes.' },
            { what: 'Sleeping patrols', where: 'Husks in the courtyard already walk routes and wake when bumped.' },
            { what: 'Reviving by standing close', where: 'Waking a friend is the same action.' },
            { what: 'Echo scenes', where: 'For the bedside memory.' },
            { what: 'Steady-beat casting', where: 'The Court Magician’s attacks already keep a beat. Sheep need the same.' },
        ],
    },
};
