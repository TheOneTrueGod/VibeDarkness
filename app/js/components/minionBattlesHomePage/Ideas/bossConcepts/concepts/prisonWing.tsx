/**
 * Chapter 3, the missions before the Jailor: his wing redrawn as a prison, three missions of two map pieces each, and
 * an Iron Warden who is a smaller Jailor. The fight itself is on the Jailor's own page (`jailor.tsx`).
 *
 * All three are built. Numbers are read from the game, so that the page cannot fall behind a tuning pass.
 */
import {
    HEAD_WARDEN_BASE_HP,
    HEAD_WARDEN_BIG_DAMAGE,
    HEAD_WARDEN_HP_PER_PLAYER,
    HEAD_WARDEN_SHACKLE,
    WARDEN_BASE_HP,
    WARDEN_BIG_DAMAGE,
    WARDEN_FLICK,
    WARDEN_HP_PER_PLAYER,
    WARDEN_SHACKLE,
    WARDEN_SLAM,
    WARDEN_STAKE_HITS,
} from '../../../../../games/minion_battles/card_defs/12_enemy_warden/wardenConstants';
import {
    CELL_RAT_BITE,
    CELL_RAT_HP,
    CELL_RAT_SPEED,
    GAOL_STAKE_HP_PARTY,
    GAOL_STAKE_HP_SOLO,
    JAILOR_BASE_HP,
    JAILOR_HP_PER_PLAYER,
    JAILOR_SHACKLE,
} from '../../../../../games/minion_battles/card_defs/19_enemy_jailor/jailorConstants';
import { LIGHTS_OUT } from '../../../../../games/minion_battles/card_defs/20_castle_traps/bellConstants';
import { PLATE_RESET_SEC, WALL_ARROW } from '../../../../../games/minion_battles/card_defs/20_castle_traps/trapConstants';
import { UNIT_SPRITE_URLS } from '../../../../../games/minion_battles/game/units/unit_defs/unitSprites';
import { intakeRats } from '../../../../../games/minion_battles/storylines/WorldOfDarkness/missions/castle/intakeLayout';
import { SLEEPING_HUSK_CELLS } from '../../../../../games/minion_battles/storylines/WorldOfDarkness/missions/castle/lightsOutLayout';
import { LONG_WALK_WINCHES, longWalkDirectors } from '../../../../../games/minion_battles/storylines/WorldOfDarkness/missions/castle/longWalkLayout';
import { CELL_SIZE } from '../../../../../games/minion_battles/terrain/TerrainGrid';
import { LISTENING_ROOM_ECHOES } from '../../../../../storylines/worldOfDarkness/chapter3.script';
import type { BossConcept } from '../conceptTypes';
import { CONCEPT_SPRITES } from '../conceptSprites';
import { JAILOR_CONCEPT } from './jailor';
import { PRISON_DEMOS } from './prisonDemos';
import { PRISON_MAPS } from './prisonMaps';

const JAILOR = CONCEPT_SPRITES.jailor;
const WARDEN = UNIT_SPRITE_URLS.iron_warden;
const HEAD_WARDEN = UNIT_SPRITE_URLS.head_warden;
const HUSK = UNIT_SPRITE_URLS.husk;
const KING = UNIT_SPRITE_URLS.chess_king;

const CHAIN_TILES = WARDEN_SHACKLE.lengthPx / CELL_SIZE;
const HEAD_CHAIN_TILES = HEAD_WARDEN_SHACKLE.lengthPx / CELL_SIZE;
const RATS = intakeRats({ afterTrigger: '', untilTrigger: '' });
const INTAKE_RATS = RATS.type === 'continuousSpawn' ? `${RATS.spawns[0].spawnCount} every ${RATS.trigger.intervalRounds} round, never more than ${RATS.maxAliveOfKind} alive` : '';
const SLEEPERS = SLEEPING_HUSK_CELLS.flatMap(({ at }) => at).length;

/** One of The Long Walk's packs: how many come alone and with a friend, and how often if on a clock. */
function walkPack(id: string): { solo: number; duo: number; every: number } {
    const pack = longWalkDirectors().find((d) => d.id === id);
    if (pack?.type !== 'packs') throw new Error(`The Long Walk has no pack ${id}`);
    return { solo: pack.size[0].count, duo: pack.size[1].count, every: 'everySeconds' in pack.clock ? pack.clock.everySeconds : 0 };
}
const CROWD = walkPack('long_walk_crowd');
const DRAIN = walkPack('long_walk_rats');

export const PRISON_WING_CONCEPT: BossConcept = {
    id: 'chapter3-jailor-missions',
    name: 'The Jailor’s prison (missions)',
    wing: 'Three missions that lead up to the Jailor, on the upper left of the castle redrawn as a prison.',
    tagline: 'First you are chained. Then you walk where he wants you to walk. Then the lights go out.',
    accent: '#ffb44d',
    sections: ['overview', 'missions', 'map', 'demos', 'enemies', 'mechanics', 'story', 'build'],
    pitch: [
        'Three missions, then the finished fight. Each has two map pieces and asks for one new thing: the chain, the traps, the bell.',
        'The new map and all three missions are in the game. Missions 2 and 3 have been tuned with bots once; the rest is tuned by hand while playing.',
        'The Iron Warden is the thread through all three. He has the Jailor’s own chain, strip and slam, a size smaller, so that by the last mission players read the boss’s attacks without being told.',
        'Each mission puts him in different company: husks and rats, then the traps, then the bell. The chain stays the same. What it costs you to be on it does not.',
        'One tutorial in the whole wing, for the first chain. Everything else is shown before it can hurt you.',
    ],
    heroDemo: 'husks',
    parties: [1, 2],
    boss: { ...JAILOR_CONCEPT.boss, line: 'Waits at the end of this wing. His fight is finished and does not change.' },
    themes: [
        { title: 'You are being taken in', text: 'Intake, the walk, the cells, the yard. The missions follow the way every prisoner went.', seen: 'The bar on the outside of the first door, the portcullis, the open yard gate at the end.' },
        { title: 'The walls do not care', text: 'Arrows and plates hit rats as readily as heroes. The prison was not built against you. It is just on.', seen: 'A rat sets off the first plate. Scrubbed floor around every plate, and never on one.' },
        { title: 'He is always near', text: 'You hear him in mission 1 and see him in mission 3, walking his round on the other side of the bars.', seen: 'Counting overhead in the barracks, the windows onto the yard, the bell he rings himself.' },
    ],
    verdict: [
        { label: 'What changed on the map', text: 'Eight rooms: the barracks, the portcullis hall, two of the three wall walk rooms, and the four royal rooms. All doors to the rest of the castle stay put.' },
        { label: 'What stays', text: 'The boss fight, the guard room, the walls campsite and the wall walks in the north.' },
        { label: 'Left for the boss alone', text: 'The charge, tripping him with your chain, the walls closing in, the slow third, his key ring, and the last phase with every chain in his hands. He should still have surprises.' },
        { label: 'The risk', text: `Being chained too often gets old. So a Warden never has more than one chain out, ${WARDEN_SHACKLE.holdSec} seconds (the Head Warden’s ${HEAD_WARDEN_SHACKLE.holdSec}), and always a stake that breaks at hit number ${WARDEN_STAKE_HITS}.` },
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
                id: 'walk',
                when: 'Before mission 2',
                title: 'Mind the floor',
                lines: [
                    { text: 'Past the portcullis the lane is long, and every lamp in it is lit.', tint: '#3b2a14' },
                    { text: 'There are pale stones in the floor. Somebody has scrubbed around them for years, and never on them.', tint: '#3b2a14' },
                    { text: 'Something small runs behind the wall. Then something else. Then a great many.', cast: [{ sprite: CONCEPT_SPRITES.rat, dim: true }, { sprite: CONCEPT_SPRITES.rat, dim: true, size: 60 }], tint: '#241a24' },
                ],
            },
            {
                id: 'cells',
                when: 'Before mission 3',
                title: 'Bring them up',
                lines: [
                    { text: 'At the top of the walk the torches go still. Two figures stand at the rail, made of light.', cast: [{ sprite: KING }, { sprite: WARDEN }], tint: '#1d3350' },
                    { speaker: 'The King', text: 'I cannot hear them from down there.', cast: [{ sprite: KING, size: 124 }, { sprite: WARDEN, dim: true }], tint: '#1d3350' },
                    { speaker: 'A man with keys', text: 'They are not saying anything, sire. They are asleep.', cast: [{ sprite: KING, dim: true }, { sprite: WARDEN, size: 124 }], tint: '#1d3350' },
                    { speaker: 'The King', text: 'That is what they want you to think. Bring them up. Put them round my bed.', cast: [{ sprite: KING, size: 124 }, { sprite: WARDEN, dim: true }], tint: '#1d3350' },
                    { text: 'The light goes out. Beyond the door, somebody rings a bell.', tint: '#241a24' },
                ],
            },
            {
                id: 'listening',
                when: 'During mission 3, at the chair in the Listening Room, with no Warden left standing',
                title: 'The chair',
                lines: LISTENING_ROOM_ECHOES.map(({ line, figures }, i) => ({
                    text: line,
                    cast: figures.length ? [{ sprite: KING }] : [{ sprite: HUSK, dim: true }],
                    tint: i ? '#241a24' : '#3a2320',
                })),
            },
            {
                id: 'after',
                when: 'After the Jailor',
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
            status: 'built',
            replaces: 'Was Barracks Wing, on the same two map pieces.',
            objective: 'Defeat the Iron Warden in the counting square, then the one at the winch, then leave west through the portcullis.',
            newThing: 'The chain. You can move, fight and use cards, but only within three tiles of the stake.',
            tutorial: 'Yes, the only one in the wing: the first time a player is chained.',
            spawns: `2 Iron Wardens, one after the other. 2 husks who patrol the bunkhouse, then pairs for as long as a Warden stands, never two called pairs at once. Cell rats from the door behind you: ${INTAKE_RATS}.`,
            map: 'intake',
            demos: ['chain', 'husks'],
            beats: [
                { kind: 'calm', title: 'Made beds', text: 'Two husks walk the length of the bunkhouse and only wake when touched or hurt. The door shuts behind you, and rats start to come in by it.' },
                { kind: 'teach', title: 'The first chain', text: 'The counting square is dark but for a light by its west doorway. Walk in and it lights up around one Iron Warden standing guard. He chains one hero, the tutorial stops the game for that player, and then he uses his strip and his slam.' },
                { kind: 'fight', title: 'He bangs on the door', text: 'At half health he calls husks in, one from each bunkhouse doorway. Another pair follows a while after the last one is dead, until he falls.' },
                { kind: 'big', title: 'Two pens at a time', text: 'The bars to the intake hall open, and its lights come on when you walk in. The second Warden stands at the winch between four pillars. Two pens open at a time, always on opposite sides, and you see the husks behind the bars first. His own call at half health hurries the next pair. The pillars stop his strip, so there are good and bad places to be chained.' },
                { kind: 'calm', title: 'The portcullis', text: 'He falls, the portcullis goes up, no more pens open, and you leave west.' },
            ],
            leavesKnowing: `A chain is ${CHAIN_TILES} tiles long, the stake breaks at hit number ${WARDEN_STAKE_HITS}, and the chain is only as dangerous as what walks towards you.`,
        },
        {
            id: 'walk',
            name: 'The Long Walk',
            status: 'built',
            replaces: 'Was West Wall Walk, cut from three map pieces to two and with wider lanes.',
            objective: 'Turn three winches, one after another, then go through the door into the cell block.',
            newThing: 'The floor and the walls: slits that shoot, pale stones that set them off and iron rings that chain. They do it to anybody.',
            tutorial: 'None. The first slits stand alone, and a rat sets off the first plate in front of you.',
            spawns: `A rat, then a crowd of ${CROWD.solo} (${CROWD.duo} for two) and a husk behind it. From the drain ${DRAIN.solo} (${DRAIN.duo} for two) every ${DRAIN.every} seconds until the last winch is turned. Husks in the open cells. 1 Iron Warden at the top of the lane.`,
            map: 'walk',
            demos: ['walk'],
            beats: [
                { kind: 'teach', title: 'Three slits', text: 'An empty lane and three slits in the east wall, one after another on a slow beat. Each lights up before it shoots, like the slits in the Jailor’s yard.' },
                { kind: 'teach', title: 'The rat goes first', text: 'A rat runs over a pale stone. It clicks, a row of lines lights up, and there is no rat. Then a crowd comes the same way, over the same stone, with a husk slow behind it.' },
                { kind: 'fight', title: 'The drain', text: `Both grates open and the rats come out of one and the other by turns. There is a plate on each side of the room. The first winch is between the grates: hold it for ${LONG_WALK_WINCHES.drain.seconds} seconds and the bars at the foot of the lane go up.` },
                { kind: 'fight', title: 'The lowest cell', text: `The second winch is at the back of an open cell, ${LONG_WALK_WINCHES.cell.seconds} seconds of standing there. Husks get up out of the straw as you come in. The plate at the corner sends arrows through the cell.` },
                { kind: 'fight', title: 'Up the lane', text: 'The bars across the lane go up and the next cell lets go of its husks. Rows of slits behind more plates, and two iron rings that chain the first foot they touch, yours or theirs.' },
                { kind: 'big', title: 'The Warden and the last winch', text: `An Iron Warden at the top of the lane. Beat him or slip past him. From his call at half health, or once somebody is at the last winch, rats come out of the open cells as well. The upper cell’s husks come for whoever turns it (${LONG_WALK_WINCHES.top.seconds} seconds). It opens the way out and shuts the drain.` },
            ],
            leavesKnowing: 'Slits light up before they shoot. A trap is a weapon too. Somebody has to stand still while somebody else holds them off.',
        },
        {
            id: 'lights',
            name: 'Lights Out',
            status: 'built',
            replaces: 'Was Royal Chambers, on the southern half of the new cell block.',
            objective: 'Turn the winch in the office, defeat the Head Warden, and go back to the yard gate.',
            newThing: `The bell. Two cells stay lit. ${LIGHTS_OUT.warnSec} seconds later the dark comes up out of the floor everywhere else.`,
            tutorial: 'None. The first bell rings with nobody else around and a lit cell on either side of you.',
            spawns: `${SLEEPERS} husks asleep in the cells, 1 Iron Warden on the way there, the Head Warden when the winch turns, and husks after every bell. The Jailor, behind bars.`,
            map: 'cells',
            demos: ['bell'],
            beats: [
                { kind: 'calm', title: 'Behind the bars', text: 'You can see him from anywhere in the block. He walks his round, stops at the bell, and rings it. You are not in his yard, and he does not come for you.' },
                { kind: 'teach', title: 'The first bell', text: `All lamps go out but two, in the two nearest cells. A clock runs over his head. Then the dark takes ${LIGHTS_OUT.damage} from every hero who is not in a lit cell, and the lit cells’ bars shut for ${LIGHTS_OUT.lockSec} seconds. Husks are never touched by it.` },
                { kind: 'fight', title: 'Somebody is in there', text: 'Some cells have a husk asleep in them, and one of those is lit for the second bell, never both at once. A Warden is about to chain one of you. The bell waits for a chain that is being thrown or holds somebody, and no chain is thrown once it has rung. After every bell a husk walks out of the dark.' },
                { kind: 'calm', title: 'The Listening Room', text: 'The chair where all the pipes meet. No bell rings while everybody is in here or in the office. With no Warden left standing, the chair gives up two echoes.' },
                { kind: 'fight', title: 'The Head Warden', text: `The winch turns, and he comes round the corner: a stronger Warden with a longer chain. From now on the bell reaches the office too, with ${LIGHTS_OUT.lastWarnSec} seconds of warning.` },
                { kind: 'big', title: 'He looks up', text: 'When the Head Warden falls every lamp flares up and no husk is left. In the yard he stands by his bell and looks at you. You walk to the gate, and he comes and opens it himself.' },
            ],
            leavesKnowing: 'When the bell rings, first find the safe place. He has seen you.',
        },
    ],
    maps: PRISON_MAPS,
    mechanics: [
        {
            id: 'chain', name: 'The chain', pick: true, size: 'Low', demo: 'chain',
            what: `A circle follows one hero for ${WARDEN_SHACKLE.windupSec} second, then chains them within ${CHAIN_TILES} tiles of a stake for ${WARDEN_SHACKLE.holdSec} seconds. The stake breaks at hit number ${WARDEN_STAKE_HITS}, however hard the hits are.`,
            answer: 'Fight on inside the circle, break the stake, or wait it out.',
            why: 'Already built for the Jailor. It only needs smaller numbers.',
            ladder: {
                intake: { step: 'teach', how: 'Alone with one Warden, with the tutorial. Then with husks, and between pillars.' },
                walk: { step: 'test', how: 'Iron rings in the floor, and a Warden at the top of the lane.' },
                lights: { step: 'test', how: `The Head Warden’s is ${HEAD_CHAIN_TILES} tiles and ${HEAD_WARDEN_SHACKLE.holdSec} seconds, with the bell going.` },
                boss: { step: 'boss', how: `${JAILOR_SHACKLE.holdSec} seconds, a post with health, two at once later.` },
            },
        },
        {
            id: 'husks', name: 'Two husks at a time', pick: true, size: 'Low', demo: 'husks',
            what: 'Husks come in pairs from two sides: at the first Warden’s call, then out of the pens in the intake hall.',
            answer: 'Thin them out, or get off the chain before they arrive.',
            why: 'Your idea, and the clearest way to show why a chain matters: the husks do not change, you do.',
            ladder: {
                intake: { step: 'teach', how: 'Pairs until each Warden falls, never two called pairs at once.' },
                walk: { step: 'test', how: 'They get up out of the open cells.' },
                lights: { step: 'test', how: 'Asleep in a lit cell you may need, and one more after every bell.' },
            },
        },
        {
            id: 'shapes', name: 'Strip and slam', pick: true, size: 'Low', demo: 'chain',
            what: `The Jailor’s chain lane and iron slam, narrower and for ${WARDEN_BIG_DAMAGE} damage instead of 12. A Warden lunges with them: a weight on a chain for the slam, the chain driven straight for the strip.`,
            answer: 'Step out sideways. On a chain, step out in time. A pillar stops the strip.',
            why: 'Players learn the shapes on someone who forgives a mistake.',
            ladder: {
                intake: { step: 'teach', how: 'One at a time.' },
                walk: { step: 'test', how: 'At the top of the lane, with rats.' },
                lights: { step: 'test', how: 'In a corridor.' },
                boss: { step: 'boss', how: 'Bigger, and two more shapes.' },
            },
        },
        {
            id: 'slits', name: 'Arrow slits', pick: true, size: 'Low', demo: 'walk',
            what: `A slit lights up, a line shows on the floor, and ${WALL_ARROW.warnSec} seconds later an arrow follows it. ${WALL_ARROW.damage} damage to a hero, ${WALL_ARROW.creatureDamage} to anything else.`,
            answer: 'Step off the line, block it, or take it.',
            why: 'The same arrows as in the Jailor’s yard, at a pace you can study.',
            ladder: {
                walk: { step: 'teach', how: 'Three slits on a beat, then whole rows behind the plates.' },
                boss: { step: 'boss', how: 'From every wall, faster as he weakens.' },
            },
        },
        {
            id: 'plates', name: 'Floor plates', pick: true, size: 'Medium', demo: 'walk',
            what: `A pale stone. Anyone who steps on it, rat or hero, makes slits in every second row shoot across. It is ready again ${PLATE_RESET_SEC} seconds later.`,
            answer: 'Walk round it. Or stand so that the rats do not.',
            why: 'A trap you can use is worth much more than one you only avoid.',
            ladder: { walk: { step: 'teach', how: 'The rat shows it, then you use it.' } },
        },
        {
            id: 'rats', name: 'Cell rats', pick: true, size: 'Low', demo: 'walk',
            what: `Small, fast rats: ${CELL_RAT_HP} health, ${CELL_RAT_BITE.damage} damage. They go for a chained hero first.`,
            answer: 'Anything that hits more than one. Or a plate.',
            why: 'Built for the boss fight, and one per hit is all they are worth, so a swarm reads as a swarm.',
            ladder: {
                intake: { step: 'hint', how: 'A few at a time, from the door behind you.' },
                walk: { step: 'teach', how: 'One, then a crowd, then pack after pack.' },
                boss: { step: 'boss', how: 'Three packs through the grates.' },
            },
        },
        {
            id: 'bell', name: 'The bell', pick: true, size: 'Medium', demo: 'bell',
            what: `All lamps go out but two. ${LIGHTS_OUT.warnSec} seconds later every hero outside a lit cell takes ${LIGHTS_OUT.damage} damage. The lit cells lock for ${LIGHTS_OUT.lockSec} seconds.`,
            answer: 'Know where the next lit cell is, and what is in it.',
            why: 'Teaches the one habit the Jailor’s bell asks for: drop everything and find the safe place.',
            ladder: {
                lights: { step: 'teach', how: 'Alone, then with husks in the cells, then on a chain.' },
                boss: { step: 'boss', how: 'The safe place is part of the floor, and moves.' },
            },
        },
        { id: 'holes', name: 'Murder holes', pick: false, size: 'Low', what: 'Darkness thrown down from above into circles on the floor, as in the boss fight.', answer: 'Step out of the circle.', why: 'Works, and is already built. But slits, plates, rings and rats are enough for one walk.' },
        { id: 'closing', name: 'The closing cell', pick: false, size: 'Low', what: 'One cell gets smaller until a lever is pulled.', answer: 'Reach the lever.', why: 'It gives away the best surprise of the boss’s yard.' },
        { id: 'slow', name: 'The slow cell', pick: false, size: 'Low', what: 'A cell where heroes move at three quarters speed.', answer: 'In and out quickly.', why: 'Blue ground explains itself in the boss fight. It does not need a room of its own.' },
        { id: 'turnkey', name: 'Turnkeys', pick: false, size: 'Medium', what: 'Small enemies that throw a chain and run away with a key.', answer: 'Catch them.', why: 'From my first draft. The Warden does the chaining now, and a new enemy would be a second new thing.' },
        { id: 'chase', name: 'Bars behind you', pick: false, size: 'Low', what: 'On the long run, bars close the lane behind you one step at a time.', answer: 'Keep moving.', why: 'Rats from behind push just as hard, and you can fight them.' },
    ],
    enemies: [
        {
            name: 'Iron Warden', sprite: WARDEN, status: 'in game', size: 'Medium', stats: `${WARDEN_BASE_HP + WARDEN_HP_PER_PLAYER} health when you are alone, ${WARDEN_HP_PER_PLAYER} more for each friend.`,
            does: 'A smaller Jailor. Stands guard until he notices you. Chain, strip, slam, a short flick for anyone who stays close, and one call for help at half health.',
            where: 'Two in mission 1, one in mission 2, one in mission 3.',
            compare: {
                columns: ['Iron Warden', 'The Jailor'],
                rows: [
                    { label: 'Health', cells: [`${WARDEN_BASE_HP + WARDEN_HP_PER_PLAYER} alone, ${WARDEN_HP_PER_PLAYER} more per friend`, `${JAILOR_BASE_HP + JAILOR_HP_PER_PLAYER} alone, ${JAILOR_HP_PER_PLAYER} more per friend`] },
                    { label: 'Chain', cells: [`Marks for ${WARDEN_SHACKLE.windupSec} second, holds for ${WARDEN_SHACKLE.holdSec}`, `Marks for ${JAILOR_SHACKLE.windupSec} seconds, holds for ${JAILOR_SHACKLE.holdSec}`] },
                    { label: 'Stake', cells: [`Breaks at hit number ${WARDEN_STAKE_HITS}`, `${GAOL_STAKE_HP_SOLO} health alone, ${GAOL_STAKE_HP_PARTY} with friends`] },
                    { label: 'Strip', cells: [`1.6 tiles wide, ${WARDEN_BIG_DAMAGE} damage`, '2.4 tiles wide, 12 damage'] },
                    { label: 'Slam', cells: [`${WARDEN_BIG_DAMAGE} damage, ${WARDEN_SLAM.windupSec} seconds of warning`, '12 damage, a bigger circle'] },
                    { label: 'Up close', cells: [`Chain flick, ${WARDEN_FLICK.damage} damage`, 'Key ring, 3 damage and a shove'] },
                    { label: 'Calls for help', cells: ['Once, at half health: husks or rats, as the mission says', 'Three times: cell rats'] },
                    { label: 'Charge', cells: ['', 'Yes'] },
                ],
            },
        },
        { name: 'Head Warden', sprite: HEAD_WARDEN, status: 'in game', size: 'Medium', stats: `${HEAD_WARDEN_BASE_HP + HEAD_WARDEN_HP_PER_PLAYER} health when you are alone, ${HEAD_WARDEN_HP_PER_PLAYER} more for each friend.`, does: `Keeper of the keys. A ${HEAD_CHAIN_TILES} tile chain that holds ${HEAD_WARDEN_SHACKLE.holdSec} seconds, two strips along it before it lets go, ${HEAD_WARDEN_BIG_DAMAGE} damage. Comes for you from wherever he is. No charge: that is the Jailor’s alone.`, where: 'Mission 3, from the moment the winch turns.' },
        { name: 'Cell Rats', sprite: CONCEPT_SPRITES.rat, status: 'in game', size: 'Low', stats: `${CELL_RAT_HP} health, ${CELL_RAT_BITE.damage} damage, speed ${CELL_RAT_SPEED}`, does: 'As in the boss fight. Traps kill them in one hit.', where: 'Missions 1 and 2.' },
        { name: 'Husk', sprite: HUSK, status: 'in game', size: 'Low', stats: '42 health, speed 40', does: 'Slow, with a grab that hurts up close.', where: 'All three missions. In mission 1, never more than one called pair at a time.' },
        { name: 'The Jailor', sprite: JAILOR, status: 'in game', size: 'Low', stats: 'Cannot be reached', does: 'Walks his round in the yard, rings the bell, and in the end opens the gate. Does not fight.', where: 'Mission 3, on the other side of the bars.' },
    ],
    demos: PRISON_DEMOS,
    build: {
        questions: [],
        decisions: [
            'You see the Jailor through the bars in mission 3, and walk round the yard you will fight him in.',
            'The charge and tripping him are not taught in any mission. They are kept as a surprise for the boss fight.',
            'Enemies keep coming. In mission 1, husks in pairs until each Warden falls, and rats until the portcullis opens. In mission 2, rats until the last winch is turned. In mission 3, every bell brings husks.',
            'The bell hurts heroes only: not husks, and not the party’s nest or pets.',
            'The Head Warden has to fall before the Jailor opens the gate.',
            'Traps and the bell run on the same clock in both modes, with warnings half again as long in real time.',
            'The Warden’s old hook and shield are deleted. They were not fun.',
        ],
        steps: [
            { what: 'Redraw the map (done)', text: 'Eight rooms have new floors, walls, lamps and furniture. The castle’s own checks followed: every room can be reached, doors line up, and there is still some natural rock for Earth Core.' },
            { what: 'Update every picture of the map (done)', text: 'Mission previews and the Mission Map are drawn from the rooms, so they changed along with them. The saved tile pictures next to each room were made again. Mission points and the fog around them moved to fit.' },
            { what: 'Fit the boss fight in (done)', text: 'The yard is part of the map now instead of being painted over the old rooms. It looks and plays as it did.' },
            { what: 'The new Iron Warden, and the first-chain tutorial (done)', text: 'His attacks are the Jailor’s with smaller numbers.' },
            { what: 'Gates and mission 1 (done, played and reworked once)', text: 'It proves the Warden and the chain.' },
            { what: 'Traps and mission 2 (done, for you to play)', text: 'Slits, plates and floor rings as pieces any mission can place.' },
            { what: 'The bell and mission 3 (done, for you to play)', text: 'Including the Jailor behind the bars and the open gate at the end.' },
        ],
        fresh: [
            { what: 'Wall traps', size: 'Medium', note: 'Slits placed on a map, set off by a beat, a plate or an event: one, a row, one after the other.' },
            { what: 'Floor triggers', size: 'Low', note: 'A tile that does something when anyone steps on it: set off slits, or put a chain on them. For any trap in any mission.' },
            { what: 'Packs', size: 'Low', note: 'Creatures that keep coming out of the same holes, on a clock or on a cue, with a warning.' },
            { what: 'Safe places', size: 'Medium', note: 'One attack that covers an area except for a few marked shelters, on a clock or on a cue. The bell is its first use. A storm or a flood could be the next.' },
            { what: 'Somebody on a round', size: 'Low', note: 'A figure who is part of the map, walks a path and leaves it to do something. The Jailor at his bell and at the gate.' },
        ],
        reuse: [
            { what: 'The chain and its stake', where: 'Leash, stake with health and links, from the Jailor.' },
            { what: 'Attacks by size', where: 'The Jailor and the Warden share the chain, strip and slam, each with its own table of numbers.' },
            { what: 'Gates that open and shut', where: 'Bars, a portcullis or a door across a doorway, told when to move by the mission. Mission 1’s doors, pens and portcullis.' },
            { what: 'Cells that let prisoners out', where: 'A group at a time, never two groups at once. Mission 1’s husk pairs.' },
            { what: 'The first-chain tutorial', where: 'Stops the game for the player it happened to, once.' },
            { what: 'Arrows and warnings', where: 'From the walls of his yard.' },
            { what: 'Cell rats', where: 'Pack, bite, and going for chained heroes first.' },
            { what: 'Husks by their beds', where: 'They already stand still until hurt or bumped.' },
            { what: 'Prison furniture', where: 'Bars, grates, cells, lamps, stakes and the desk from the boss fight.' },
            { what: 'Something to stand beside', where: 'Dark crystals already wake when a hero stays next to them for a moment. The winch works the same way.' },
        ],
    },
};
