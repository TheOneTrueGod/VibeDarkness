/**
 * World of Darkness, chapter III — The Lonely Castle.
 *
 * Keys follow the chapter's `missionIds` (Mission Map order). The castle missions' copy is
 * placeholder until the chapter's story is written: see `// TODO(story)`.
 */

import type { MissionScript } from '../missionScript';
import type { PreMissionStoryDef } from '../../games/minion_battles/storylines/storyTypes';
import type { EchoDef, SpokenLine } from '../../games/minion_battles/game/triggers/triggerTypes';
import { KING_CHARACTER_ID, KING_LAST_CHARACTER_ID } from '../../games/minion_battles/card_defs/21_enemy_king/kingConstants';
import { STORY_BACKGROUNDS } from '../../games/minion_battles/assets/story';
import { chapter2Scripts } from './chapter2.script';

/** Every campsite shares one script (`CampsiteMission` reads chapter 2's). */
const campsiteScript = chapter2Scripts.campsite;

/** Description of a campsite that only recovers Hunger (no research), e.g. the training campsite. */
export function restCampsiteDescription(hungerRecovery: number): string {
    return `A place to rest. Recover ${hungerRecovery} Hunger.`;
}

/** Description of a campsite that recovers Hunger and offers one Training upgrade, e.g. the kennels campsite. */
export function trainingCampsiteDescription(hungerRecovery: number): string {
    return `A place to rest. Recover ${hungerRecovery} Hunger and pick one Training upgrade.`;
}

/** Upgrades picked, one after another, at a Core Upgrade (`CoreUpgradeMission`). */
export const CORE_UPGRADE_PICKS = 2;
/** Offers shown per pick, at most (a slot with nothing left is dropped). */
export const CORE_UPGRADE_OFFERS_PER_PICK = 4;
export const CORE_UPGRADE_INTRO_TEXT = 'You take a moment to reflect on what has transpired';
/** Choice id of the n-th pick (1-based): each pick is its own choice phrase. Keeps its old `training_station` id so saved choices still match. */
export function coreUpgradeChoiceId(pick: number): string {
    return `training_station_choice_${pick}`;
}

const coreUpgradeScript: MissionScript = {
    name: 'Core Upgrade',
    description: 'Pause to reflect.  To grow stronger.',
};

// --- The Fallen King -------------------------------------------------------
// Said over his head during the fight (the `speak` trigger action). `'shadow'`: his shadow talking through him.
// The two narrator lines have nobody to say them, so the missions show them as messages.

/** Part one, as the battle opens. */
export const KING_OPENING_LINES: readonly SpokenLine[] = [
    { characterId: KING_CHARACTER_ID, text: 'You kept to the light all the way here. So did I, for eleven years.' },
    { characterId: KING_CHARACTER_ID, text: 'I locked up my cooks, my guards and my wizard. The traitor is still behind me.' },
    { characterId: KING_CHARACTER_ID, text: 'He is tired. I will do the talking now.', voice: 'shadow' },
];
/** The end of part one, as the gate goes up. */
export const KING_GATE_LINES: readonly SpokenLine[] = [
    { characterId: KING_CHARACTER_ID, text: 'Not the great hall. There are four hundred candles in there.' },
    { characterId: KING_CHARACTER_ID, text: 'I know. We counted them together, every night.', voice: 'shadow' },
];
/** Part two, as the last crystal of the great hall goes out. */
export const KING_BREAK_LINES: readonly SpokenLine[] = [
    { characterId: KING_LAST_CHARACTER_ID, text: 'Leave me one. Please. Leave me one.' },
    { characterId: KING_LAST_CHARACTER_ID, text: 'You had four hundred. You never slept once.', voice: 'shadow' },
];
export const KING_BREAK_NARRATION = 'The chandelier comes down, stands on its rim, and starts to roll.';
/** The nave goes dark. */
export const KING_ALTAR_LINES: readonly SpokenLine[] = [
    { characterId: KING_LAST_CHARACTER_ID, text: 'One left. Put it out and we can both sleep.', voice: 'shadow' },
    { characterId: KING_LAST_CHARACTER_ID, text: 'I tried. It will not go out.' },
];
/** The third pulse: the narration first, then his last line, before he is defeated. */
export const KING_END_NARRATION = 'He kneels in front of the altar. Behind him, for the first time, a shadow lies flat on the floor.';
export const KING_END_LINES: readonly SpokenLine[] = [
    { characterId: KING_LAST_CHARACTER_ID, text: 'Oh. There you are.' },
];

/** Narrator lines before the battle, one dialogue phrase per line. */
function preMissionLine(...lines: string[]): PreMissionStoryDef {
    return {
        phrases: lines.map((text) => ({
            type: 'dialogue' as const,
            speakerId: '1',
            text,
            portraitSide: 'left' as const,
            backgroundImage: STORY_BACKGROUNDS.campfire,
        })),
    };
}

/** Length of each echo's scene and Time Stop (the engine allows 5 at most). */
const ECHO_SECONDS = 4.5;

/** One echo of the wizard's tower: the king, then the man he asked. */
function towerEcho(id: string, line: string): EchoDef {
    return {
        id,
        line,
        seconds: ECHO_SECONDS,
        figures: [
            { sprite: 'chess_king', dx: -44, dy: 0 },
            { sprite: 'court_magician', dx: 44, dy: 0, faceLeft: true, enterAtSec: 0.8 },
        ],
    };
}

// TODO(story): placeholder lines.
/**
 * The wizard's tower's four echoes in story order, two per mission. Each mission plays its own list in order,
 * whichever of its seals breaks first.
 */
export const WIZARDS_TOWER_ECHOES: Readonly<Record<'east' | 'west', readonly EchoDef[]>> = {
    east: [
        towerEcho('wt_echo_traitor', '"There is a traitor in my court. Build me a cage."'),
        towerEcho('wt_echo_four_seals', '"Four seals, far apart. No single hand must ever open it."'),
    ],
    west: [
        towerEcho('wt_echo_names', 'He strikes out name after name. One is left.'),
        towerEcho('wt_echo_step_inside', '"Step inside. Show me that it holds."'),
    ],
};

// TODO(story): placeholder line.
/** Chat line as the east end's ending starts, after both of its echoes. */
export const WIZARDS_TOWER_EYES_OPEN_LINE = 'In the great circle, the figure opens its eyes.';

/** Lights Out, in the Listening Room: what comes back when somebody comes near the chair, one after the other. */
export const LISTENING_ROOM_ECHOES: readonly EchoDef[] = [
    {
        id: 'lights_out_chair',
        line: 'One pipe from every cell. They all lead to this chair.',
        seconds: ECHO_SECONDS,
        figures: [{ sprite: 'chess_king', dx: 0, dy: 0 }],
    },
    {
        id: 'lights_out_pipe',
        line: 'Somebody breathes in the pipe. Then, very quietly: "Is he gone?"',
        seconds: ECHO_SECONDS,
        figures: [],
    },
];

export const chapter3Scripts = {
    campsite_ch3: coreUpgradeScript,
    core_upgrade_ch3_garden: coreUpgradeScript,
    core_upgrade_ch3_tower: coreUpgradeScript,
    east_of_the_cave: {
        name: 'East of the Cave',
        description:
            'A second way out of the cave leads east along an old road, toward a castle standing alone in the dark.',
        preMissionStory: preMissionLine(['The cave opens in an unfamiliar direction.  What happened while you were resting?', 'As you explore, you feel a resonance with the crystals in the area.'].join('\n')),
        objectives: {
            reach_bridge: 'Explore the new cave exit',
        },
    },
    go_fishing: {
        name: 'Go Fishing',
        description: 'A still pond beside the road. Every fish you catch is food for the road ahead.',
        preMissionStory: {
            phrases: [
                {
                    type: 'dialogue' as const,
                    speakerId: '1',
                    text: 'You decide to take a break and go fishing!',
                    portraitSide: 'left' as const,
                    backgroundImage: STORY_BACKGROUNDS.mountainLake,
                },
            ],
        },
    },
    the_castle_courtyard: {
        name: 'The Castle Courtyard',
        description:
            'Past the moat bridge, the castle gate stands open. Something in the courtyard keeps the dark alive.',
        objectives: {
            destroy_spawners: 'Destroy Spawners',
            reach_north_path: 'Reach the path north',
            attune_crystals: 'Attune all of the crystals',
        },
    },
    // TODO(story): placeholder copy for the optional training branch.
    kennels_and_range: {
        name: 'The Kennels',
        description: "The castle's kennels have gone dark. A corrupted crystal pulses in each one, and the hounds that come out of them are no longer hounds.",
        objectives: {
            purify_crystals: 'Purify the corrupted crystals',
            defeat_wolves: 'Defeat the wolves',
        },
        preMissionStory: preMissionLine('You hear howls coming from the yard.  From the kennels come shadowy simulacrum of the former tenants.'),
    },
    training_grounds: {
        name: 'The Training Grounds',
        description: "The castle's old sparring pit, where soldiers once drilled. Learn to chain your attacks into Combos here.",
        objectives: {
            defeat_wolves: 'Defeat the wolves',
        },
        preMissionStory: preMissionLine(
            'The darkness grows thicker the deeper you go into the castle. More creatures pour out of it every time you stop to catch your breath.',
            'Single blows are no longer enough. You have had to work out new techniques to keep up: strikes that flow one into the next.',
            "The old sparring pit is as good a place as any to put them to the test. The crystals around the rim still burn, and the wolves have found you.",
        ),
    },
    campsite_ch3_training_a: campsiteScript,
    // TODO(story): placeholder copy for the garden branch.
    overgrown_garden: {
        name: 'The Overgrown Garden',
        description: "East of the courtyard, the castle's gardens have run wild. Paths wind through the herb beds and the orchard.",
        objectives: {
            clean_up: 'Clean up the garden',
        },
        preMissionStory: preMissionLine('Through the east door the herb beds have grown over the paths. Something rustles in the orchard.'),
    },
    garden_heart: {
        name: 'The Garden Heart',
        description: "Past the pond, in the queen's garden, something has made its den.",
        objectives: {
            defeat_boss: 'Defeat the beast in the garden',
        },
        preMissionStory: preMissionLine('The fountain still runs. Beyond it, among the hedges, something large is waiting.'),
    },
    // TODO(story): placeholder copy for the castle's main path.
    castle_crossroads: {
        name: 'The Crossroads',
        description: 'Beyond the courtyard, old roads cross among the trees. The great hall stands to the north.',
        objectives: {
            enter_hall: 'Enter the great hall',
            survive_horde: 'Survive the horde',
            eliminate: 'Eliminate them',
        },
        preMissionStory: preMissionLine('The courtyard is quiet now. North, past the trees, a lamp still burns in the great hall.'),
    },
    // TODO(story): placeholder copy for the wizard tower branch.
    chapel_wing: {
        name: 'The Chapel Wing',
        description: 'East of the crossroads an old stone chapel stands in its churchyard. Something dark has taken root inside.',
        objectives: {
            purify_chapel: 'Purify the chapel',
            survive_onslaught: 'Survive the onslaught',
            reach_exit: 'Exit to the north',
        },
        preMissionStory: preMissionLine('The chapel doors hang open. At the far end, something pulses darkly.'),
    },
    east_wall_walk: {
        name: 'The East Wall Walk',
        description: 'From the breach, the old wall walk winds north through guard rooms and galleries toward the tower.',
        objectives: {
            reach_exit: "Reach the wizard's tower door",
        },
        preMissionStory: preMissionLine('Stairs climb from the breach onto the wall. Far along it, a tower door glows faintly.'),
    },
    campsite_ch3_walls: campsiteScript,
    // TODO(story): placeholder copy for the two halves of the wizard's tower.
    wizards_tower: {
        name: "The Wizard's Tower",
        description: 'The wall walk door opens into the east rooms of the tower. Someone stands chained in the great circle.',
        objectives: {
            break_lab_seal: 'Break the seal in the alchemy lab',
            break_binding_seal: 'Break the seal at the binding circle',
        },
        preMissionStory: preMissionLine(
            'The tower door gives way. Inside the air hums, and channels of pale water run from room to room toward the middle of the floor.\n' +
                'A figure stands in the great circle, faint as breath on glass, held by chains that run out into the dark. It does not stir.\n' +
                'Whatever holds that figure was made to last.',
        ),
    },
    wizards_tower_west: {
        name: 'The Study',
        description: 'Two seals are broken. Two more hold the figure in the circle, among the books on the far side of the tower.',
        objectives: {
            break_library_seal: 'Break the seal in the great library',
            break_study_seal: 'Break the seal in the study',
        },
        preMissionStory: preMissionLine(
            'You come round to the west side of the circle. The figure has opened its eyes, and they follow you.\n' +
                'A king who trusts no one leaves nothing to chance. The last two seals wait in the library and the study.',
        ),
    },
    court_magician_tower: {
        name: 'The Court Magician',
        description: 'In the heart of the tower, the court magician waits in his summoning circle.',
        objectives: {
            defeat_court_magician: 'Defeat the court magician',
        },
        preMissionStory: preMissionLine('Crystals hang in the air over the great circle. In the middle of them, a figure turns to look.'),
    },
    // The prison wing: The Intake, The Long Walk, Lights Out, then the Jailor.
    barracks_wing: {
        name: 'The Intake',
        description: 'The barracks were turned into the way into a prison. Somebody in there is still counting.',
        objectives: {
            defeat_warden_square: 'Defeat the Iron Warden in the counting square',
            defeat_warden_winch: 'Defeat the Iron Warden at the winch',
            reach_exit: 'Leave through the portcullis',
        },
        preMissionStory: preMissionLine(
            'The barracks door is barred. The bar is on the outside.',
            'Inside, the bunks are made. On each pillow lies a belt, folded, with the buckle cut off.',
            'A ledger lies open on the table. Name. Crime. Door.',
            'The first page is thieves. The second page is cooks, and a stable boy. Under crime, someone has written: looked at me.',
            'Above you, something heavy drags across the floor. It stops. It starts to count.',
        ),
    },
    west_wall_walk: {
        name: 'The Long Walk',
        description: 'Past the portcullis a long lane climbs beside the open cells to the door of the cell block.',
        objectives: {
            turn_drain_winch: 'Turn the winch in the drain room',
            turn_cell_winch: 'Turn the winch in the open cell',
            turn_winch: 'Turn the winch at the top of the lane',
            reach_exit: 'Go through the cell block door',
        },
        preMissionStory: preMissionLine(
            'Past the portcullis the lane is long, and every lamp in it is lit.',
            'There are pale stones in the floor. Somebody has scrubbed around them for years, and never on them.',
            'Something small runs behind the wall. Then something else. Then a great many.',
        ),
    },
    royal_chambers: {
        name: 'Lights Out',
        description: "The king's own rooms are a cell block now. The winch for the yard gate is in the keeper's office.",
        objectives: {
            turn_winch: "Turn the winch in the keeper's office",
            defeat_head_warden: 'Defeat the Head Warden',
            reach_exit: 'Go back to the yard gate',
        },
        preMissionStory: preMissionLine(
            'At the top of the walk the torches go still. Two figures stand at the rail, made of light.',
            'The king says: "I cannot hear them from down there."',
            'A man hung with keys says: "They are not saying anything, sire. They are asleep."',
            'The king says: "That is what they want you to think. Bring them up. Put them round my bed."',
            'The light goes out. Beyond the door, somebody rings a bell.',
        ),
    },
    royal_bedchamber: {
        name: 'The Last Name',
        description: 'The king had a prison built inside his own rooms, and its keeper is still at work.',
        objectives: {
            defeat_boss: 'Defeat the Jailor',
        },
        preMissionStory: preMissionLine(
            "These were the king's rooms. There is still a carpet. The bars go straight through it.",
            'The yard gate is open. It was not open a moment ago. You go in, and it shuts behind you.',
            'A man hung with keys stands at the far end with a list in his hand. Every name on it is crossed out but the last. The last line is blank.',
            'He looks at you for a long time. Then he takes out his pen.',
        ),
    },
    great_hall: {
        name: 'The Great Hall',
        description: 'The hall before the throne room has been laid out as a chessboard, and its black pieces are awake.',
        objectives: {
            clear_board: 'Clear the board',
            follow_king: 'Follow the king',
        },
        preMissionStory: preMissionLine(
            'The great hall floor is a chessboard of black and white stone. At the far end, sixteen black pieces stand in their ranks, and they turn to face you.',
        ),
    },
    the_kings_court: {
        name: "The King's Court",
        description: 'Only the crystals by the throne are burning. The king’s shadow means to put them out.',
        objectives: {
            board_dark: 'Survive',
            turn_west_winch: 'Turn the west winch',
            turn_east_winch: 'Turn the east winch',
            reach_exit: 'Leave through the gate',
        },
        preMissionStory: preMissionLine(
            'The throne room doors stand open. Only the crystals by the throne are lit.',
            'The king sits on his throne and watches you walk up to him. Behind you the portcullis comes down. His shadow is already getting up.',
        ),
    },
    the_last_light: {
        name: 'The Last Light',
        description: 'The dark is coming for the rest of the castle. Follow the light to the chapel, where the king can be ended.',
        objectives: {
            follow_light: 'Follow the light',
            shadows_home: 'Bring your shadows home',
        },
        preMissionStory: preMissionLine(
            'The great hall is still bright. Over the middle of it a chandelier swings, and nobody has touched it.',
            'Along the west wall the crystals flicker. The king steps out from between them.',
        ),
    },
} satisfies Record<string, MissionScript>;
