/** Idea 2: the castle wall gets up and follows you round the outside of the castle. */
import { TerrainType } from '../../../../../games/minion_battles/terrain/TerrainType';
import { fillEllipse, type TerrainArray } from '../../../../../games/minion_battles/terrain/mapTools';
import { UNIT_SPRITE_URLS } from '../../../../../games/minion_battles/game/units/unit_defs/unitSprites';
import type { BossConcept } from '../conceptTypes';
import { CONCEPT_SPRITES } from '../conceptSprites';
import { castleBlock, overlay, withBelt } from '../castleBase';
import { paint } from '../demo/rooms';
import { RAMPART_DEMOS } from './rampartDemos';

const { Brick, Dirt, Grass, Gravel, Rock, ShallowWater, ThickGrass, Water } = TerrainType;

/** New ground added outside the castle's own segments, in tiles. */
const BELT = 14;
const WATCHTOWERS = [[10, 72], [1, 52], [10, 30], [1, 14], [24, 9], [42, 1], [58, 9]] as const;
type Rect = readonly [number, number, number, number, TerrainType];

/** West and north of the castle: the road the chase follows, before anything has happened to it. */
function chaseGround(): TerrainArray {
    const out: TerrainArray = Array.from({ length: 88 + BELT }, () => new Array<TerrainType>(66 + BELT).fill(Grass));
    const trees: Rect[] = [];
    for (let i = 0; i < 46; i++) {
        // Scattered, but the same every time.
        const along = (i * 37) % 92;
        const across = (i * 11) % 13;
        const [c, r] = i % 2 ? [across, along + 8] : [along - 6, across % 12];
        if ((c >= 4 && c <= 9 && r > 3) || (r >= 4 && r <= 9 && c > 3) || c < 0 || c > 78) continue;
        trees.push(i % 3 ? [c, r, 1, 1, Rock] : [c, r, 3, 2, ThickGrass]);
    }
    return paint(
        overlay(out, castleBlock(58, 43, 3, 4), BELT, BELT),
        ...trees,
        [5, 5, 3, 88, Dirt],
        [5, 5, 75, 3, Dirt],
        [5, 90, 10, 2, Dirt],
        ...WATCHTOWERS.map(([c, r]) => [c, r, 3, 3, Brick] as const),
    );
}

/** The same ground after the run north and east. */
function ruinedGround(): TerrainArray {
    const heaps: Rect[] = [];
    for (let k = 12; k < 88; k += 5) heaps.push([k % 2 ? 4 : 9, k, 1, 2, Rock]);
    for (let k = 14; k < 72; k += 6) heaps.push([k, k % 4 ? 9 : 4, 2, 1, Rock]);
    let t = paint(
        chaseGround(),
        // The hole it climbed out of.
        [24, 82, 4, 6, Gravel],
        [21, 83, 3, 4, ShallowWater],
        [5, 9, 4, 80, Gravel],
        [5, 5, 70, 4, Gravel],
        // What is left of the walls it raised and walked through.
        ...[78, 40, 20].flatMap((r) => [[0, r, 4, 1, Brick], [10, r, 8, 1, Brick]] as const),
        ...[34, 66].flatMap((c) => [[c, 0, 1, 4, Brick], [c, 10, 1, 7, Brick]] as const),
        ...heaps,
        ...WATCHTOWERS.filter((_, i) => i % 2 === 0).flatMap(([c, r]) => [[c, r, 3, 3, Gravel], [c, r, 1, 2, Rock], [c + 2, r + 1, 1, 2, Rock]] as const),
    );
    // Two broken banks: the moat is over the road.
    t = fillEllipse(t, { col: 2, row: 56 }, { col: 22, row: 69 }, ShallowWater);
    t = fillEllipse(t, { col: 9, row: 59 }, { col: 23, row: 66 }, Water);
    t = fillEllipse(t, { col: 44, row: 3 }, { col: 57, row: 22 }, ShallowWater);
    return paint(t, [0, 58, 3, 8, Grass]);
}

/** The last charge: through the moat, the curtain wall and the guard room, into the king's bedroom. */
function lastStand(): TerrainArray {
    return paint(
        ruinedGround(),
        [8, 44, 38, 5, Gravel],
        [20, 43, 2, 1, Rock],
        [23, 49, 3, 1, Rock],
        [30, 43, 1, 1, Rock],
        [34, 49, 2, 1, Rock],
        [37, 43, 1, 1, Rock],
    );
}

function lapGround(): TerrainArray {
    const size = 154 + BELT * 2;
    return paint(
        withBelt(castleBlock(58, 43, 7, 7), BELT, Grass),
        [5, 5, 3, size - 10, Dirt],
        [size - 8, 5, 3, size - 10, Dirt],
        [5, 5, size - 10, 3, Dirt],
        [5, size - 8, size - 10, 3, Dirt],
    );
}

const RAMPART = CONCEPT_SPRITES.rampart;
const KING = UNIT_SPRITE_URLS.chess_king;
const HUSK = UNIT_SPRITE_URLS.husk;

export const RAMPART_CONCEPT: BossConcept = {
    id: 'wing-idea-rampart',
    name: '2. The Rampart (castle walls)',
    wing: 'Upper left wing where the walls themselves have started to move.',
    tagline: 'Every night the king put his hand on the wall and told it to keep them out. One night it answered.',
    accent: '#ff8a4d',
    pitch: [
        'The wing keeps getting smaller. Corridors on the map are gone. Doors have been bricked up from the inside. The wall is doing what it was told.',
        'Then a piece of it stands up: a tower’s width of stone with a gate for a mouth. It chases you up the west side of the castle and along the north, breaking everything on the way.',
        'And then it turns round, and you have to come back over the ground it broke.',
    ],
    heroDemo: 'chase',
    boss: {
        name: 'The Rampart',
        sprite: RAMPART,
        size: '3 tiles across, the largest unit in the game',
        health: '260 per player, plus 3 armour plates',
        speed: '58, building to 300 in a charge',
        arena: 'West and north outside the walls, about 150 tiles of road',
        line: 'It never stops coming, and nothing behind it is the way you left it.',
        phases: [
            {
                name: 'North',
                from: 100,
                to: 60,
                text: 'It tears itself out of the west wall and follows you up the road.',
                uses: ['The chase', 'Drawbridge slam ahead of itself', 'Walls raised across the road with one gap', 'Watchtowers to bait it into'],
                answer: 'Keep one screen ahead. Spend towers on armour plates.',
            },
            {
                name: 'Back again',
                from: 60,
                to: 25,
                text: 'It hits the north stair tower, sticks for a few seconds, and turns. The road is now furrows, stone heaps and flood water.',
                uses: ['The same chase over ruined ground', 'Bricklings climb out of the heaps', 'It throws the stone it left lying about'],
                answer: 'Use what it broke: heaps are cover, and deep water slows it.',
            },
            {
                name: 'Last wall standing',
                from: 25,
                to: 0,
                text: 'It gives up on you and charges the castle, straight through the curtain wall into the king’s bedroom. There it stops, in front of the bed.',
                uses: ['No more chasing: it will not leave the bed', 'Sweeps, and stone from the ceiling that stays'],
                answer: 'A normal fight at last, in a room it is closing in. End it quickly.',
            },
        ],
        notes: [
            'Going all the way round the castle is about 660 tiles. At hero speed that is 29 rounds of running before anyone attacks. North and back is about 260 tiles: 12 rounds of running, or 20 to 24 with the fighting.',
            'Anyone it catches is hit hard and thrown forward, never killed outright. A knocked-out player is carried on by the next checkpoint banner.',
            'The camera needs a rule for groups: everyone must stay within one screen, and the back edge of the screen is the boss.',
        ],
    },
    themes: [
        { title: 'Be careful what you ask for', text: 'The wall is not evil. It was asked to keep everyone out, and nobody ever told it who "everyone" was.', seen: 'Doors bricked up from inside, a guard walled into his post, the last stand in front of the bed.' },
        { title: 'The castle is alive, and tired', text: 'Stone breathes, cracks heal. Timber props hold walls back, not up.', seen: 'The scaffold mission, eyes in the masonry, dust falling on a slow beat.' },
        { title: 'Nothing stays put', text: 'The map you had is out of date. What breaks stays broken.', seen: 'Crossed-out plans in the barracks, moving walls, the road back.' },
    ],
    verdict: [
        { label: 'What it does best', text: 'It is the biggest spectacle of the four, and unlike any fight you have. The run back over ruined ground is something players will talk about.' },
        { label: 'For the Fallen King', text: 'Teaches speed that builds and resets (time dilation), and using the terrain as a weapon.' },
        { label: 'Fits the story', text: 'Shows the king’s fear changing the castle itself, without saying where the power came from.' },
        { label: 'The risk', text: 'The most work, and the hardest in turn based play: a chase needs players to act often. Slow players and groups that split up both need answers.' },
        { label: 'What it leaves', text: 'The four royal rooms are not used for fighting, so they become the quiet end of the wing.' },
    ],
    story: {
        scenes: [
            {
                id: 'tremors',
                when: 'Before mission 1',
                title: 'Three corridors',
                lines: [
                    { text: 'There is a crack over the barracks door. You are fairly sure it was not there when you started walking towards it.', tint: '#3a2418' },
                    { text: 'The sergeant’s plan of the castle is nailed to the wall. Someone has crossed out three corridors.', tint: '#3a2418' },
                    { text: 'Beside each one, in the same neat hand: gone.', tint: '#3a2418' },
                    { text: 'Dust falls from the ceiling. Then it stops. Then it falls again, slow and even, like breath.', cast: [{ sprite: RAMPART, dim: true, size: 140 }], tint: '#2a1a14' },
                ],
            },
            {
                id: 'echo',
                when: 'Echo in mission 2, on the wall walk',
                title: 'Keep them out',
                lines: [
                    { text: 'The dust hangs still. A man in a nightshirt and a crown stands with his palm against the stones.', cast: [{ sprite: KING }], tint: '#1d3350' },
                    { speaker: 'The King', text: 'Keep them out.', cast: [{ sprite: KING, size: 124 }], tint: '#1d3350' },
                    { speaker: 'A guard', text: 'Sire, there is nobody there.', cast: [{ sprite: KING, dim: true }, { sprite: UNIT_SPRITE_URLS.chess_pawn, size: 110 }], tint: '#1d3350' },
                    { speaker: 'The King', text: 'All of them.', cast: [{ sprite: KING, size: 124 }, { sprite: UNIT_SPRITE_URLS.chess_pawn, dim: true }], tint: '#1d3350' },
                    { text: 'Somewhere below, stone slides over stone. The guard turns to the door he came in by. There is no door.', cast: [{ sprite: UNIT_SPRITE_URLS.chess_pawn, size: 110 }], tint: '#16263c' },
                ],
            },
            {
                id: 'scaffold',
                when: 'Before mission 3',
                title: 'Not up',
                lines: [
                    { text: 'The north tower is full of timber. Beams as thick as your waist, wedged against the wall.', tint: '#3d2c17' },
                    { text: 'A mason has left a note for the next man. The hand is shaking.', tint: '#3d2c17' },
                    { speaker: 'The note', text: 'We are not holding it up. We are holding it back.', tint: '#4a3216' },
                    { text: 'Between two beams, a stone the size of a door opens. There is an eye behind it.', cast: [{ sprite: RAMPART, size: 160 }], tint: '#5a2c12' },
                ],
            },
            {
                id: 'before',
                when: 'Before the boss',
                title: 'It gets up',
                lines: [
                    { text: 'You are on the bridge when the west wall leans out over the moat.', tint: '#2c3a2a' },
                    { text: 'It does not fall. It puts one tower down in the grass, carefully, like a foot.', cast: [{ sprite: RAMPART, size: 170 }], tint: '#4a3a24' },
                    { text: 'You are outside. It was told to keep you out. It does not seem to know that it already has.', cast: [{ sprite: RAMPART, size: 190 }], tint: '#5a3216' },
                ],
            },
            {
                id: 'after',
                when: 'After the boss',
                title: 'The room it kept',
                lines: [
                    { text: 'The stones come to rest around the bed, in a ring, as if to keep the wind off it.', tint: '#2b2433' },
                    { text: 'The bed has not been slept in for a long time.', tint: '#2b2433' },
                    { text: 'In the corner furthest from the window, the floor is worn smooth. Someone sat here, night after night, with his back to the wall.', tint: '#2b2433' },
                    { text: 'You put your hand where his must have been. The stone is warm.', tint: '#4a2c1c' },
                ],
            },
        ],
        threads: [
            { question: 'Who did the king want kept out?', options: ['The darkness, before he let it in.', 'His own people.', 'Himself: he did not want to be able to go back.'] },
            { question: 'Why did the wall listen?', options: ['The darkness was already in the stone.', 'The wizard’s wards were in the walls, and heard an order.', 'The castle has always been alive, and always loyal.'] },
            { question: 'Is it dead at the end?', options: ['Yes.', 'No. It holds a door for you in the last mission.', 'It was never one creature: every wall is it.'] },
        ],
    },
    missions: [
        {
            id: 'tremors',
            name: 'Tremors',
            replaces: 'Takes the place of Barracks Wing.',
            objective: 'Get through the barracks to the portcullis hall and brace the gate.',
            newThing: 'Falling stone that stays where it lands.',
            spawns: 'Husks in the bunkhouses, Ravens over the yard, the first Bricklings in the hall.',
            beats: [
                { kind: 'calm', title: 'Dust on a beat', text: 'Every other round the ground shakes and dust falls. Nothing else, yet.' },
                { kind: 'teach', title: 'Shadows on the floor', text: 'Now the dust is stone. Dark circles show where. Each one leaves a block you can hide behind.' },
                { kind: 'fight', title: 'Bunkhouse', text: 'Husks and Ravens while the room slowly fills with stone.' },
                { kind: 'big', title: 'The gate that was a door', text: 'You reach the portcullis hall and the way out is a blank wall. As you watch, the last brick slides into place.' },
            ],
            leavesKnowing: 'The building is doing this on purpose.',
        },
        {
            id: 'moved',
            name: 'The Walls Have Moved',
            replaces: 'Takes the place of West Wall Walk.',
            objective: 'Climb the galleries before they close.',
            newThing: 'Moving walls with a gap, and keeping ahead of something.',
            spawns: 'Bricklings from the walls, Gargoyles on the rail, husks half set in stone.',
            beats: [
                { kind: 'teach', title: 'The gap', text: 'One wall slides down the first gallery, slowly, with nothing else in the room.' },
                { kind: 'fight', title: 'Gargoyles', text: 'They sit still until you pass, then drop on the last person in line. Do not trail behind.' },
                { kind: 'big', title: 'The gallery falls', text: 'The floor goes behind you, one row at a time, all the way to the guard room. This is a chase with training wheels.' },
                { kind: 'calm', title: 'Keep them out', text: 'The echo of the king with his hand on the wall. Then the campsite.' },
            ],
            leavesKnowing: 'Look for the gap. Do not stop. Do not be last.',
        },
        {
            id: 'scaffold',
            name: 'The Scaffold',
            replaces: 'New ground: north-west tower and north wall walk, painted but unused today.',
            objective: 'Reach the winch in the stair tower. Survive when the braces go.',
            newThing: 'Baiting a charge into something solid.',
            spawns: 'Two Buttresses, Sapper husks with powder, Bricklings.',
            beats: [
                { kind: 'calm', title: 'Not up', text: 'A forest of beams. The masons’ note.' },
                { kind: 'teach', title: 'The first Buttress', text: 'A walking support that charges in straight lines. It cannot be hurt from the front. It can be made to run into a pillar.' },
                { kind: 'fight', title: 'Powder', text: 'Sappers carry kegs towards the braces. Stop them, or use the blast on the second Buttress.' },
                { kind: 'big', title: 'The eye', text: 'The last brace snaps by itself. A stone the size of a door opens, looks at each of you in turn, and closes.' },
            ],
            leavesKnowing: 'Stand in front of something hard, then do not.',
        },
        {
            id: 'chase',
            name: 'The Rampart',
            replaces: 'Takes the place of Royal Bedchamber. A new large map outside the walls.',
            objective: 'Lead it north. Lead it back. Put it down.',
            newThing: 'The road back: the same ground, changed.',
            spawns: 'The Rampart, Bricklings from its own rubble on the way back.',
            beats: [
                { kind: 'big', title: 'It gets up', text: 'The west wall leans out over the moat and puts a tower down like a foot.' },
                { kind: 'fight', title: 'North', text: 'Slam, walls, towers. Two of the towers stand beside the moat bank, for players who want a lake.' },
                { kind: 'big', title: 'It turns round', text: 'It hits the stair tower at full speed. The top of the tower comes down on it. For a moment it is quiet.' },
                { kind: 'fight', title: 'Back again', text: 'Everything it broke is now in your way, and in its way.' },
                { kind: 'big', title: 'Through the wall', text: 'It stops chasing you, looks at the castle, and runs home.' },
                { kind: 'calm', title: 'The room it kept', text: 'After the fight you can walk the royal rooms. Nothing attacks. This is where the story pages play.' },
            ],
            leavesKnowing: 'The king never slept in that bed.',
        },
    ],
    maps: [
        {
            id: 'north',
            label: 'Boss: running north',
            caption: 'The west and north sides of the castle, with 14 new tiles of open ground outside. The castle itself is unchanged. The road is wide enough to dodge on and has watchtowers on both sides.',
            terrain: chaseGround,
            routes: [{ label: 'The run north', color: '#4ade80', points: [[28, 91], [6.5, 91], [6.5, 6.5], [72, 6.5]] }],
            zones: [{ label: 'It climbs out here', color: '#ff8a4d', shape: { kind: 'rect', col: 22, row: 81, w: 9, h: 8 } }],
            markers: [
                { n: 1, col: 30, row: 91, kind: 'start', title: 'Sally port bridge', text: 'You come out of the portcullis hall. The wall beside you gets up.' },
                { n: 2, col: 11.5, row: 73.5, title: 'First watchtower', text: 'The safest place to learn that it can be baited.' },
                { n: 3, col: 18, row: 62, title: 'Weak bank', text: 'Bait it here and the moat comes out over the road.' },
                { n: 4, col: 6.5, row: 7, kind: 'big', title: 'The corner', text: 'It cuts the corner through the north-west tower’s outworks. The only place it gains on you.' },
                { n: 5, col: 50, row: 18, title: 'Second weak bank', text: 'The same trick on the north side.' },
                { n: 6, col: 72, row: 12, kind: 'big', title: 'North stair tower', text: 'It hits this at full speed, and turns.' },
            ],
        },
        {
            id: 'back',
            label: 'Boss: coming back',
            caption: 'The same map a few minutes later. This is one possible result: which towers are down and where it is flooded depends on what the players did.',
            terrain: ruinedGround,
            routes: [{ label: 'One way back', color: '#fbbf24', points: [[72, 7], [59, 7], [57, 1.5], [44, 1.5], [40, 7], [12, 11], [12, 20], [6.5, 26], [6.5, 46], [12, 46]] }],
            markers: [
                { n: 1, col: 72, row: 12, kind: 'start', title: 'It turns', text: 'You get a few seconds’ head start.' },
                { n: 2, col: 50, row: 13, title: 'Flood', text: 'Wade at half speed, or squeeze past along the top.' },
                { n: 3, col: 34.5, row: 12, title: 'What is left of a wall', text: 'It raised this and then walked through it. Good cover from thrown stone.' },
                { n: 4, col: 11.5, row: 31.5, kind: 'enemy', title: 'Broken tower', text: 'Bricklings climb out of the heap.' },
                { n: 5, col: 13, row: 62, title: 'The lake', text: 'Lead it in here for free damage, if you still have time.' },
                { n: 6, col: 26, row: 85, title: 'The hole', text: 'Where it came from.' },
            ],
        },
        {
            id: 'end',
            label: 'Boss: last stand',
            caption: 'It leaves the road and charges the castle: over the moat, through the curtain wall and the guard room, into the king’s bedroom.',
            terrain: lastStand,
            props: [{ kind: 'bed', col: 49, row: 39, w: 4, h: 4 }],
            routes: [{ label: 'Its last charge', color: '#ff8a4d', points: [[8, 46.5], [44, 46.5]] }],
            zones: [{ label: 'Last fight', color: '#fbbf24', shape: { kind: 'rect', col: 37, row: 37, w: 20, h: 20 } }],
            markers: [
                { n: 1, col: 10, row: 50, kind: 'start', title: 'It looks at the castle', text: 'The chase ends. For once you follow it.' },
                { n: 2, col: 25, row: 50, kind: 'big', title: 'Through the wall', text: 'The breach stays open. Players who fell behind come in this way.' },
                { n: 3, col: 51, row: 44.5, kind: 'big', title: 'The bed', text: 'It stops here and will not move from it.' },
            ],
        },
        {
            id: 'inside',
            label: 'Missions 1 to 3',
            caption: 'Inside the walls, on today’s map. Mission 3 uses the north-west tower and north wall walk, which are painted but not in any mission.',
            terrain: () => castleBlock(58, 43, 3, 4),
            routes: [
                { label: '1. Tremors', color: '#4ade80', points: [[54, 86], [54, 76], [24, 76]] },
                { label: '2. The Walls Have Moved', color: '#60a5fa', points: [[20, 76], [20, 46], [17, 46], [17, 63.5], [14, 63.5], [14, 33]] },
                { label: '3. The Scaffold', color: '#ff8a4d', points: [[15.5, 30], [15.5, 16.5], [47, 16.5], [54, 16]] },
            ],
            markers: [
                { n: 1, col: 54, row: 78, kind: 'start', title: 'Barracks yard', text: 'The ground starts to shake.' },
                { n: 2, col: 33, row: 76, kind: 'big', title: 'Portcullis hall', text: 'The way out is bricked up while you watch.' },
                { n: 3, col: 20, row: 56, title: 'Galleries', text: 'Moving walls, then the floor falls in behind you.' },
                { n: 4, col: 12, row: 14, title: 'North-west tower', text: 'The braces.' },
                { n: 5, col: 34, row: 16.5, kind: 'enemy', title: 'North wall walk', text: 'Long, straight and full of pillars: made for baiting charges.' },
                { n: 6, col: 59, row: 16, kind: 'big', title: 'Stair tower', text: 'The eye. In the boss fight, it runs into this from the other side.' },
            ],
        },
        {
            id: 'lap',
            label: 'Bigger version: a full lap',
            caption: 'The whole castle, 182 tiles across. A full lap would be about 660 tiles: 29 rounds of running before any fighting. It would show off every wing from outside, but I think it is too long for one mission.',
            terrain: lapGround,
            routes: [{ label: 'Full lap', color: '#ff8a4d', points: [[14, 91], [6.5, 91], [6.5, 6.5], [175, 6.5], [175, 175], [6.5, 175], [6.5, 96]] }],
            markers: [
                { n: 1, col: 18, row: 91, kind: 'start', title: 'Sally port', text: 'Start and finish.' },
                { n: 2, col: 91, row: 14, title: 'Behind the throne room', text: 'Could show a light in the window.' },
                { n: 3, col: 168, row: 91, title: 'East breach', text: 'The way into the chapel yard.' },
                { n: 4, col: 91, row: 168, title: 'The gate', text: 'Where the chapter began, seen from outside again.' },
            ],
        },
    ],
    mechanics: [
        {
            id: 'chase', name: 'The chase', pick: true, size: 'Large', demo: 'chase',
            what: 'Your idea. It walks after you without stopping, a little slower than you run. Touching it hurts and throws you forward.',
            answer: 'Decide how many seconds of each round to run, and how many to fight.',
            why: 'Nothing else in the game asks this.',
            ladder: {
                moved: { step: 'teach', how: 'The gallery floor falls in behind you, slowly.' },
                scaffold: { step: 'hint', how: 'Something walks along inside the wall, keeping pace.' },
                chase: { step: 'test', how: 'North, with slams and walls.' },
                boss: { step: 'boss', how: 'And back over what it broke.' },
            },
        },
        {
            id: 'furrow', name: 'Everything it touches changes', pick: true, size: 'Medium', demo: 'chase',
            what: 'It grinds its path to gravel, heaps stone at the edges, and flattens trees and towers. It all stays.',
            answer: 'Think about the way back while you are still going out.',
            why: 'You asked for terrain that changes. Coming back is what makes it matter.',
            ladder: {
                tremors: { step: 'teach', how: 'Blocks that fall, stay.' },
                scaffold: { step: 'test', how: 'Buttresses knock pillars down for good.' },
                boss: { step: 'boss', how: 'Phase 2 is played on phase 1’s damage.' },
            },
        },
        {
            id: 'bait', name: 'Bait it into something solid', pick: true, size: 'Medium', demo: 'bait',
            what: 'Its charge follows whoever it chose. If it hits a tower it is stunned, and one armour plate falls off.',
            answer: 'Stand in front of a tower. Leave at the last moment.',
            why: 'Players feel clever, and it makes the watchtowers something you plan around.',
            ladder: {
                scaffold: { step: 'teach', how: 'One Buttress, one room of pillars.' },
                chase: { step: 'test', how: 'Towers on both sides of the road.' },
                boss: { step: 'boss', how: 'The only way through the armour.' },
            },
        },
        {
            id: 'tempo', name: 'Momentum', pick: true, size: 'Medium', demo: 'bait',
            what: 'It runs faster the longer it runs straight. A crash or a sharp turn sets it back to slow.',
            answer: 'Make it turn.',
            why: 'Shows time dilation as something you can see build up and can break.',
            ladder: {
                scaffold: { step: 'teach', how: 'A Buttress is faster down the long walk than across a room.' },
                boss: { step: 'boss', how: 'On the long north straight.' },
            },
        },
        {
            id: 'walls', name: 'Walls with a gap', pick: true, size: 'Medium', demo: 'raise',
            what: 'A wall slides down a corridor, or rises across a road, with one gap two tiles wide.',
            answer: 'Get to the gap early. Do not all pick the same second.',
            why: 'Simple to read, and it works with no enemies at all, so it is easy to teach.',
            ladder: {
                tremors: { step: 'hint', how: 'The last brick slides into the door as you arrive.' },
                moved: { step: 'teach', how: 'One slow wall, empty gallery.' },
                boss: { step: 'boss', how: 'Across the road, while it is behind you.' },
            },
        },
        {
            id: 'rubble', name: 'Falling stone stays', pick: true, size: 'Low', demo: 'rubble',
            what: 'Shadows show where stone will land. Each block is real terrain afterwards.',
            answer: 'Step aside, then use the block as cover.',
            why: 'The cheapest idea here, and useful for any mission in a ruin.',
            ladder: {
                tremors: { step: 'teach', how: 'The first new thing in the wing.' },
                moved: { step: 'test', how: 'Cover from the arrow slits.' },
                boss: { step: 'boss', how: 'Phase 3, in the bedroom.' },
            },
        },
        {
            id: 'flood', name: 'Break the moat', pick: true, size: 'Medium', demo: 'flood',
            what: 'A charge into the bank lets the moat out over the road. It wades very slowly.',
            answer: 'Good now, worse on the way back. Your choice.',
            why: 'The best example of players changing the map on purpose.',
            ladder: {
                boss: { step: 'boss', how: 'Two weak banks, both optional.' },
            },
        },
        { id: 'gate', name: 'Swallowed by the gate', pick: false, size: 'Large', what: 'Its gate opens and swallows one hero. They fight from a small room inside it until it is hurt enough to spit them out.', answer: 'Hit the beams inside while friends hit the outside.', why: 'Wonderful picture, but it is a second map running at the same time. Worth it only if you want one very expensive moment.' },
        { id: 'climb', name: 'Climb it', pick: false, size: 'Large', what: 'When it is stunned, a ladder lets heroes onto its back for a round.', answer: 'Get up, hit the bell on top, jump off before it stands.', why: 'Needs units riding units, which the engine does not do.' },
        { id: 'eats', name: 'It eats walls', pick: false, size: 'Medium', what: 'It stops at any standing wall and rebuilds a plate from it.', answer: 'Break the wall first, or lead it round.', why: 'Good, and fair, but it makes baiting it into towers confusing. One or the other.' },
        { id: 'arrows', name: 'Arrow slits', pick: false, size: 'Low', what: 'Its sides shoot straight lines of arrows, so running beside it is dangerous.', answer: 'Stay ahead of it or behind it.', why: 'A sensible extra attack. I left it out to keep the first version small.' },
        { id: 'ballista', name: 'Wall ballistas', pick: false, size: 'Medium', what: 'Old ballistas along the road can be turned and fired by hand.', answer: 'One player shoots, one player keeps it busy.', why: 'A set of its own controls for one mission.' },
        { id: 'dust', name: 'Dust cloud', pick: false, size: 'Low', what: 'A crash hides everything for a few seconds.', answer: 'Listen for the footsteps. Move sideways.', why: 'Hiding the boss right when players earned their free hits spoils the reward.' },
        { id: 'split', name: 'Split the party', pick: false, size: 'Medium', what: 'Its furrow is too deep to cross, so the party is stuck on two sides.', answer: 'Find a heap to climb over.', why: 'Fights against keeping everyone on one screen.' },
        { id: 'banners', name: 'Checkpoint banners', pick: false, size: 'Medium', what: 'Reaching a banner brings knocked-out players back.', answer: 'Get someone there.', why: 'We probably need this for the chase to be fair. It is support, not a mechanic to teach.' },
        { id: 'heal', name: 'Cracks that heal', pick: false, size: 'Low', what: 'Weak spots in walls close after a round, so timed breaks are needed.', answer: 'Break and go through quickly.', why: 'Nice for a puzzle room in mission 2.' },
        { id: 'set', name: 'Set in stone', pick: false, size: 'Low', what: 'Standing still too long near a wall roots you for a moment.', answer: 'Keep moving.', why: 'Fits the theme, but it is unfair in turn based play, where standing still is normal.' },
        { id: 'fullLap', name: 'All the way round', pick: false, size: 'Large', what: 'The chase goes round the entire castle and ends where it began.', answer: 'Endurance.', why: 'About 29 rounds of running. See the last map.' },
    ],
    enemies: [
        { name: 'Brickling', sprite: CONCEPT_SPRITES.brickling, status: 'new', size: 'Low', stats: '14 health, speed 75', does: 'A few bricks that got up. When it dies it leaves one block of rubble where it stood.', where: 'All four missions. Later, out of the Rampart’s own heaps.' },
        { name: 'Gargoyle', sprite: CONCEPT_SPRITES.gargoyle, status: 'new', size: 'Medium', stats: '36 health, still until you pass', does: 'Drops on the last person in line. Teaches the group not to spread out.', where: 'Mission 2 on the rails, and on two watchtowers.' },
        { name: 'Buttress', sprite: CONCEPT_SPRITES.buttress, status: 'new', size: 'Medium', stats: '70 health, armoured in front', does: 'Charges in a straight line, faster the further it goes. A crash stuns it and cracks the armour.', where: 'Two in mission 3. The boss in miniature.' },
        { name: 'Sapper husk', sprite: HUSK, status: 'new look', size: 'Low', stats: '42 health, speed 40', does: 'A husk carrying a powder keg. It explodes where it falls, whoever is there.', where: 'Mission 3.' },
        { name: 'Raven', sprite: UNIT_SPRITE_URLS.raven, status: 'in game', size: 'Low', stats: 'As in the game', does: 'Keeps the first mission moving while the new idea is still small.', where: 'Mission 1.' },
        { name: 'The Rampart', sprite: RAMPART, status: 'new', size: 'Large', stats: '260 health per player, 3 plates', does: 'Chase, slam, raised walls, charge.', where: 'Seen as an eye in mission 3. Boss of mission 4.' },
    ],
    demos: RAMPART_DEMOS,
    build: {
        questions: [
            'Turn based: should it keep walking while players choose their orders? I think not: it should move only when time moves, as everything else does.',
            'Real time: a chase will feel faster there. Same speed in both, or slower in real time?',
            'What happens to a player who falls a full screen behind? I suggest it picks them up and throws them ahead, with damage.',
            'Is a map this size acceptable? It is 80 by 102 tiles, about four times a normal mission.',
            'Are you happy for the royal rooms to have no fighting in them?',
        ],
        fresh: [
            { what: 'Pursuit behaviour', size: 'Large', note: 'A unit that follows a route at its own pace, with a rule for players who are too far ahead or behind. Useful for any future chase.' },
            { what: 'Terrain trail', size: 'Medium', note: 'A unit that repaints ground as it walks, from a small table of what turns into what.' },
            { what: 'Moving walls', size: 'Medium', note: 'Terrain that slides, carries units along and has a gap. The hardest part is keeping pathfinding right while it moves.' },
            { what: 'Charge that ends in a crash', size: 'Medium', note: 'Speeds up over distance and does something different depending on what it hits.' },
            { what: 'Armour plates', size: 'Low', note: 'Health that only certain hits remove.' },
            { what: 'Very large unit', size: 'Medium', note: 'At three tiles across it does not fit most paths. Pathfinding, hitboxes and camera all need checking.' },
        ],
        reuse: [
            { what: 'Changing terrain in play', where: 'Rock can be raised and broken today, and water levels can rise and fall.' },
            { what: 'Large dash attacks', where: 'Boars and the Alpha Wolf already charge in a straight line.' },
            { what: 'Drowning', where: 'Pushing units into deep water already works.' },
            { what: 'Time dilation', where: 'Speeding one unit up is built in, so momentum is a use of it, not new work.' },
            { what: 'Unused segments', where: 'The north-west tower, north wall walk and stair tower are painted and waiting.' },
        ],
    },
};
