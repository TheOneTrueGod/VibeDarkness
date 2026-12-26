/**
 * Chapter 3, the missions before the Jailor: his wing redrawn as a prison, three missions of two map pieces each, and
 * an Iron Warden who is a smaller Jailor. The fight itself is on the Jailor's own page (`jailor.tsx`).
 *
 * Mission 1 is built; missions 2 and 3 are placeholders in the game on the new map.
 */
import { UNIT_SPRITE_URLS } from '../../../../../games/minion_battles/game/units/unit_defs/unitSprites';
import type { BossConcept } from '../conceptTypes';
import { CONCEPT_SPRITES } from '../conceptSprites';
import { JAILOR_CONCEPT } from './jailor';
import { PRISON_DEMOS } from './prisonDemos';
import { PRISON_MAPS } from './prisonMaps';

const JAILOR = CONCEPT_SPRITES.jailor;
const WARDEN = UNIT_SPRITE_URLS.iron_warden;
const HUSK = UNIT_SPRITE_URLS.husk;
const KING = UNIT_SPRITE_URLS.chess_king;

export const PRISON_WING_CONCEPT: BossConcept = {
    id: 'chapter3-jailor-missions',
    name: 'The Jailor’s prison (missions)',
    wing: 'Three missions that lead up to the Jailor, on the upper left of the castle redrawn as a prison.',
    tagline: 'First you are chained. Then you walk where he wants you to walk. Then the lights go out.',
    accent: '#ffb44d',
    sections: ['overview', 'missions', 'map', 'demos', 'enemies', 'mechanics', 'story', 'build'],
    pitch: [
        'Three missions, then the finished fight. Each has two map pieces and asks for one new thing: the chain, the traps, the bell.',
        'The new map and mission 1 are in the game. Missions 2 and 3 are placeholders: their map, a way out and the usual castle waves.',
        'The Iron Warden is the thread through all three. He has the Jailor’s own chain, strip and slam, a size smaller, so that by the last mission players read the boss’s attacks without being told.',
        'Each mission puts him in different company: husks, then rats, then the bell. The chain stays the same. What it costs you to be on it does not.',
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
        { label: 'The risk', text: 'Being chained too often gets old. So never more than one chain at a time, 6 seconds at most, and always a stake you can break.' },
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
                when: 'During mission 3, at the chair in the Listening Room',
                title: 'The chair',
                lines: [
                    { text: 'Brass pipes run along the wall, one from every cell. They all lead to the same chair.', tint: '#3a2320' },
                    { text: 'You put your ear to one. Someone is breathing. Then, very quietly: "Is he gone?"', cast: [{ sprite: HUSK, dim: true }], tint: '#241a24' },
                ],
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
            objective: 'Defeat the Iron Warden at the winch, then leave west through the portcullis.',
            newThing: 'The chain. You can move, fight and use cards, but only within three tiles of the stake.',
            tutorial: 'Yes, the only one in the wing: the first time a player is chained.',
            spawns: '2 Iron Wardens, one after the other. 2 husks by their beds, then pairs for as long as a Warden stands. Never two called pairs at once.',
            map: 'intake',
            demos: ['chain', 'husks'],
            beats: [
                { kind: 'calm', title: 'Made beds', text: 'The door shuts behind you. Two husks stand by their bunks in the east half, and there is a way round them to the west doorway.' },
                { kind: 'teach', title: 'The first chain', text: 'The counting square, and one Iron Warden standing guard. Nobody else. He sees you and chains one hero, the tutorial stops the game for that player, and then he uses his strip and his slam.' },
                { kind: 'fight', title: 'He bangs on the door', text: 'At half health he calls husks in, one from each bunkhouse doorway. Another pair follows a while after the last one is dead, until he falls.' },
                { kind: 'big', title: 'Two pens at a time', text: 'The bars to the intake hall open. The second Warden stands at the winch between four pillars. Two pens open at a time, always on opposite sides, and you see the husks behind the bars first. His own call at half health hurries the next pair. The pillars stop his strip, so there are good and bad places to be chained.' },
                { kind: 'calm', title: 'The portcullis', text: 'He falls, the portcullis goes up, no more pens open, and you leave west.' },
            ],
            leavesKnowing: 'A chain is three tiles long, the stake breaks, and the chain is only as dangerous as what walks towards you.',
        },
        {
            id: 'walk',
            name: 'The Long Walk',
            status: 'placeholder',
            replaces: 'Was West Wall Walk, cut from three map pieces to two and with wider lanes.',
            objective: 'Walk the lane to the winch room. Turn the winch.',
            newThing: 'Traps: slits that shoot on a beat, and floor plates that make a whole row shoot. They hit rats too.',
            tutorial: 'None. The first slit stands alone, and a rat sets off the first plate in front of you.',
            spawns: 'Cell rats in packs of 5, one more for each friend. 1 Iron Warden at the winch.',
            map: 'walk',
            demos: ['walk'],
            beats: [
                { kind: 'teach', title: 'Three slits', text: 'An empty lane and three slits on a slow beat. Each lights up before it shoots, exactly like the slits in the Jailor’s yard.' },
                { kind: 'teach', title: 'The rat goes first', text: 'A rat runs over a pale stone. It clicks, a row of lines lights up, and a second later there is no rat.' },
                { kind: 'fight', title: 'The drain', text: 'Both grates open and the first swarm comes out. There is a plate in the middle of the room, and now you know what it is for.' },
                { kind: 'fight', title: 'The long run', text: 'The drain does not shut. From here a pack comes up behind you every twelve seconds. Ahead are more plates, and two iron rings that chain the first foot they touch. Rats go for whoever is chained.' },
                { kind: 'big', title: 'The winch', text: 'An Iron Warden at the top of the lane, with rats still coming up behind you. Beat him first, or slip past him to the winch: turning it shuts the drain and opens the way out.' },
            ],
            leavesKnowing: 'Slits light up before they shoot. A light hit is sometimes the better choice. Rats love a chain.',
        },
        {
            id: 'lights',
            name: 'Lights Out',
            status: 'placeholder',
            replaces: 'Was Royal Chambers, on the southern half of the new cell block.',
            objective: 'Reach the winch in the office. Get back to the yard gate.',
            newThing: 'The bell. Two cells stay lit. Four seconds later the dark runs through everything else.',
            tutorial: 'None. The first bell rings with nothing else around and a lit cell on either side of you.',
            spawns: '4 husks asleep in the cells, 1 Iron Warden on the way there, 1 Head Warden on the way back. The Jailor, behind bars.',
            map: 'cells',
            demos: ['bell'],
            beats: [
                { kind: 'calm', title: 'Behind the bars', text: 'Through the first window you see him. He walks his round, stops at the bell, and rings it. You are not in his yard yet, and he does not look at you.' },
                { kind: 'teach', title: 'The first bell', text: 'All lamps go out but two. Four seconds on a clock over his head. Then the cells you did not choose go dark, and yours locks for a moment.' },
                { kind: 'fight', title: 'Somebody is in there', text: 'The near lit cell has two husks asleep in it. The far one is a run. A Warden is about to chain one of you. The bell does not wait, but one lit cell is always within reach of a chain.' },
                { kind: 'calm', title: 'The Listening Room', text: 'The chair where all the pipes meet. No bell while you are in here.' },
                { kind: 'fight', title: 'The Head Warden', text: 'The winch turns, and he comes round the corner: a stronger Warden with a longer chain.' },
                { kind: 'big', title: 'He looks up', text: 'You come back to the gate. In the yard the counting stops. He looks at you, walks to the gate, and opens it himself.' },
            ],
            leavesKnowing: 'When the bell rings, first find the safe place. He has seen you.',
        },
    ],
    maps: PRISON_MAPS,
    mechanics: [
        {
            id: 'chain', name: 'The chain', pick: true, size: 'Low', demo: 'chain',
            what: 'A circle follows one hero for a second, then chains them within three tiles of a stake for 6 seconds. The stake has health: 16 when you are alone, 26 with friends.',
            answer: 'Fight on inside the circle, break the stake, or wait it out.',
            why: 'Already built for the Jailor. It only needs smaller numbers.',
            ladder: {
                intake: { step: 'teach', how: 'Alone with one Warden, with the tutorial. Then with husks, and between pillars.' },
                walk: { step: 'test', how: 'Iron rings in the floor, with rats coming.' },
                lights: { step: 'test', how: 'Chained when the bell rings.' },
                boss: { step: 'boss', how: '10 seconds, a stronger stake, two at once later.' },
            },
        },
        {
            id: 'husks', name: 'Two husks at a time', pick: true, size: 'Low', demo: 'husks',
            what: 'Husks come in pairs from two sides: at the first Warden’s call, then out of the pens in the intake hall.',
            answer: 'Thin them out, or get off the chain before they arrive.',
            why: 'Your idea, and the clearest way to show why a chain matters: the husks do not change, you do.',
            ladder: {
                intake: { step: 'teach', how: 'Pairs until each Warden falls, never two called pairs at once.' },
                lights: { step: 'test', how: 'Asleep in a lit cell you may need.' },
            },
        },
        {
            id: 'shapes', name: 'Strip and slam', pick: true, size: 'Low', demo: 'chain',
            what: 'The Jailor’s chain lane and iron slam, narrower and for 6 damage instead of 12.',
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
            what: 'A slit lights up, a line shows on the floor, and an arrow follows it. 2 damage.',
            answer: 'Step off the line, block it, or take it.',
            why: 'The same arrows as in the Jailor’s yard, at a pace you can study.',
            ladder: {
                walk: { step: 'teach', how: 'Three slits on a beat.' },
                boss: { step: 'boss', how: 'From every wall, faster as he weakens.' },
            },
        },
        {
            id: 'plates', name: 'Floor plates', pick: true, size: 'Medium', demo: 'walk',
            what: 'A pale stone. Anyone who steps on it, rat or hero, makes a row of slits shoot across the lane one second later. It resets after three.',
            answer: 'Walk round it. Or stand so that the rats do not.',
            why: 'A trap you can use is worth much more than one you only avoid.',
            ladder: { walk: { step: 'teach', how: 'The rat shows it, then you use it.' } },
        },
        {
            id: 'rats', name: 'Cell rats', pick: true, size: 'Low', demo: 'walk',
            what: 'Packs of small, fast rats: 4 health, 1 damage. They go for a chained hero first.',
            answer: 'Anything that hits more than one. Or a plate.',
            why: 'Built for the boss fight, and one per hit is all they are worth, so a swarm reads as a swarm.',
            ladder: {
                walk: { step: 'teach', how: 'One, then a pack, then a pack every twelve seconds.' },
                boss: { step: 'boss', how: 'Three packs through the grates.' },
            },
        },
        {
            id: 'bell', name: 'The bell', pick: true, size: 'Medium', demo: 'bell',
            what: 'All lamps go out but two. Four seconds later everything outside a lit cell takes 12 damage. The lit cells lock for two seconds.',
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
            name: 'Iron Warden', sprite: WARDEN, status: 'in game', size: 'Medium', stats: '150 health when you are alone, 140 more for each friend. About 17 hits alone.',
            does: 'A smaller Jailor. Stands guard until he notices you. Chain, strip, slam, a short flick for anyone who stays close, and a call for husks at half health.',
            where: 'Two in mission 1, one in mission 2, one in mission 3.',
            compare: {
                columns: ['Iron Warden', 'The Jailor'],
                rows: [
                    { label: 'Health', cells: ['150 alone, 140 more per friend', '600 alone, 200 more per friend'] },
                    { label: 'Chain', cells: ['Marks for 1 second, holds for 6', 'Marks for 0.8 seconds, holds for 10'] },
                    { label: 'Stake', cells: ['16 health alone, 26 with friends', '26 health alone, 42 with friends'] },
                    { label: 'Strip', cells: ['1.6 tiles wide, 6 damage', '2.4 tiles wide, 12 damage'] },
                    { label: 'Slam', cells: ['6 damage, 1.8 seconds of warning', '12 damage, a bigger circle'] },
                    { label: 'Up close', cells: ['Chain flick, 2 damage', 'Key ring, 3 damage and a shove'] },
                    { label: 'Calls for help', cells: ['Once, at half health: husks', 'Three times: cell rats'] },
                    { label: 'Charge', cells: ['', 'Yes'] },
                ],
            },
        },
        { name: 'Head Warden', sprite: WARDEN, status: 'new look', size: 'Low', stats: 'A stronger Warden, with a ring of keys on his belt', does: 'Everything above, with a longer chain. No charge: that is the Jailor’s alone.', where: 'Mission 3, on the way back to the gate.' },
        { name: 'Cell Rats', sprite: CONCEPT_SPRITES.rat, status: 'in game', size: 'Low', stats: '4 health, 1 damage, speed 72', does: 'As in the boss fight. Traps kill them in one hit.', where: 'Mission 2.' },
        { name: 'Husk', sprite: HUSK, status: 'in game', size: 'Low', stats: '42 health, speed 40', does: 'Unchanged. Slow, with a grab that hurts up close.', where: 'Missions 1 and 3. In mission 1, never more than one called pair at a time.' },
        { name: 'The Jailor', sprite: JAILOR, status: 'in game', size: 'Low', stats: 'Cannot be reached', does: 'Walks his round in the yard and rings the bell. Does not fight.', where: 'Mission 3, on the other side of the bars.' },
    ],
    demos: PRISON_DEMOS,
    build: {
        questions: [],
        decisions: [
            'You see the Jailor through the bars in mission 3, and walk round the yard you will fight him in.',
            'The charge and tripping him are not taught in any mission. They are kept as a surprise for the boss fight.',
            'Enemies keep coming. In mission 1, husks in pairs until each Warden falls. In mission 2, rats until the winch is turned.',
            'Traps and the bell run on the same clock in both modes, with warnings half again as long in real time.',
            'The Warden’s old hook and shield are deleted. They were not fun.',
        ],
        steps: [
            { what: 'Redraw the map (done)', text: 'Eight rooms have new floors, walls, lamps and furniture. The castle’s own checks followed: every room can be reached, doors line up, and there is still some natural rock for Earth Core.' },
            { what: 'Update every picture of the map (done)', text: 'Mission previews and the Mission Map are drawn from the rooms, so they changed along with them. The saved tile pictures next to each room were made again. Mission points and the fog around them moved to fit.' },
            { what: 'Fit the boss fight in (done)', text: 'The yard is part of the map now instead of being painted over the old rooms. It looks and plays as it did.' },
            { what: 'The new Iron Warden, and the first-chain tutorial (done)', text: 'His attacks are the Jailor’s with smaller numbers.' },
            { what: 'Gates and mission 1 (done), then you play it', text: 'It proves the Warden and the chain. Better to know that before two more missions lean on them.' },
            { what: 'Traps and mission 2', text: 'Slits, plates and floor rings as pieces any mission can place.' },
            { what: 'The bell and mission 3', text: 'Including the Jailor behind the bars and the open gate at the end.' },
        ],
        fresh: [
            { what: 'Wall traps', size: 'Medium', note: 'Slits placed on a map, set off by a beat, a plate or an event, in patterns: one, a row, one after the other. The Jailor’s yard already draws the arrows and the warning lines.' },
            { what: 'Floor triggers', size: 'Low', note: 'A tile that does something when anyone steps on it: set off slits, or put a chain on them. For any trap in any mission.' },
            { what: 'Safe places', size: 'Medium', note: 'One attack that covers an area except for a few marked shelters, on a clock or on a cue. The bell is its first use. A storm or a flood could be the next.' },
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
