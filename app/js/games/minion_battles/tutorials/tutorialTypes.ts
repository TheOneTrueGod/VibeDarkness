/**
 * Tutorial definitions: short guided step sequences shown to one player in a battle.
 *
 * A tutorial belongs to an account knowledge key (`knowledgeKey`); one key may carry zero, one or many
 * tutorials. Progress is stored on that knowledge entry (`knowledge[key].tutorials[id]`), so which
 * tutorial to show, and from which step, comes from the player's own account. Tutorials are UI only:
 * they never touch the simulation, and each player sees their own.
 */
import type { HudAnchorId } from '../ui/components/hudAnchors';

/**
 * Which units a trigger or pointer means. Every field given must hold; an empty filter matches any
 * living unit.
 */
export interface TutorialUnitFilter {
    characterId?: string;
    /** Only unit stacks of at least this many members (`Unit.stackSize`). */
    minStackSize?: number;
    /** Only units hostile to the local player. */
    hostile?: boolean;
    /** Only units whose juggernaut border is showing now (inside a juggernaut window). */
    inJuggernautWindow?: boolean;
    /** Only units that are enraged (`UnitTag.Enraged`). */
    enraged?: boolean;
}

/** When a tutorial starts. */
export type TutorialTrigger =
    | {
          /** At the start of a battle in `missionId`, on the local player's first turn. */
          type: 'battleStart';
          missionId: string;
          /** Only while the battle clock is under this many seconds (default {@link DEFAULT_BATTLE_START_WINDOW_SECONDS}). */
          withinSeconds?: number;
      }
    | {
          /**
           * On any of the local player's turns (in any mission) while a living unit matching `unit` is on
           * screen. Use it to explain a unit or mechanic the first time the player meets it.
           */
          type: 'unitOnScreen';
          unit: TutorialUnitFilter;
      }
    | {
          /**
           * In any mission, while the local player is a waiter at a reaction pause (their unit has
           * `reactionPending`; see `reactionPauseQuery.ts`). Pair it with `requiresKnowledge` and `pauseGame`.
           */
          type: 'reactionPause';
      }
    | {
          /**
           * On any of the local player's turns (in any mission) while a card in their hand costs `resourceId`,
           * as its own cost or as the toll for comboing out of it (`abilityCostResourceIds`). Use it to explain
           * a resource the first time the player can spend it.
           */
          type: 'abilityCostInHand';
          resourceId: string;
      }
    | {
          /**
           * In any mission, while the local player's unit is held in a grab (`GrabbedBuff`; `localGrabDefIds`).
           * `grabDefId` limits it to one grab def (e.g. `huskGrasp`). Pair it with `pauseGame`, since the hold is short.
           */
          type: 'localUnitGrabbed';
          grabDefId?: string;
      }
    | {
          /**
           * In any mission, while a live chain holds the local player's unit (`isLocalUnitChained`). Pair it with
           * `pauseGame`, since it starts mid-fight.
           */
          type: 'localUnitChained';
      }
    | {
          /**
           * Outside battle: whenever `screen` is showing for the local player (the screen decides when it
           * applies and starts it with `findScreenTutorial`). Never matches in a battle.
           */
          type: 'screen';
          screen: TutorialScreenId;
      };

/** Non-battle screens that can host a tutorial (`screen` trigger). */
export type TutorialScreenId =
    /** Prepare screen while the character knows more abilities than they have slots (the Known Abilities picker). */
    'prepKnownAbilities';

export const DEFAULT_BATTLE_START_WINDOW_SECONDS = 1;

/** Something on screen a step points at. Targets that are missing just show no pointer. */
export type TutorialPointerTarget =
    /** The living unit matching the filter nearest the local player's unit. */
    | ({ type: 'unit' } & TutorialUnitFilter)
    /**
     * The special tile with this `defId` nearest the local player's unit, or, with `cell`, the one on
     * that grid cell (a specific light the tutorial is about).
     */
    | { type: 'specialTile'; defId: string; cell?: { col: number; row: number } }
    /** The first of these abilities that is in the local player's hand. */
    | { type: 'abilityCard'; abilityIds: readonly string[] }
    /** The first card in the local player's hand that costs `resourceId` (see the `abilityCostInHand` trigger). */
    | { type: 'abilityCardCosting'; resourceId: string }
    /** Any registered DOM HUD anchor. */
    | { type: 'hudAnchor'; anchorId: HudAnchorId };

/** Coloured words a step's text can use as `{Term}` (see {@link TutorialStepDef.text}). */
export type TutorialTextTerm = 'Juggernaut';

/** What moves a step on to the next one. */
export type TutorialAdvance =
    /** The player clicks a button (`label`, default "Next" / "Got it" on the last step). */
    | { type: 'next'; label?: string }
    /**
     * The local player submits an order. `withMove`: it must carry a movement target. `abilityIds`: its
     * primary ability must be one of these. Both given: both must hold.
     */
    | { type: 'localOrder'; withMove?: boolean; abilityIds?: readonly string[] };

export interface TutorialStepDef {
    /**
     * Step text. Tokens filled from the unit the step points at: `{stackSize}` — that unit's stack count
     * ("several" when there is no such unit). `{Juggernaut}` — the word, in the juggernaut colour
     * (`TUTORIAL_TEXT_TERM_COLORS`). A newline (`\n`) starts a new line.
     */
    text: string;
    pointAt?: TutorialPointerTarget;
    advance: TutorialAdvance;
    /**
     * Where the battle panel sits on the battle display (default `top`: top centre). Put it near what the
     * step points at, e.g. `bottomCenter` for a hand card or the resource HUD, `bottomLeft` for the hero. Battle only.
     */
    panelPosition?: TutorialPanelPosition;
}

/** Battle tutorial panel anchor on the battle display above the bottom bar; bottom positions keep a 14px gap from its edges. */
export type TutorialPanelPosition = 'top' | 'bottomCenter' | 'bottomLeft';

export interface TutorialDef {
    /** Unique across all tutorials; the key its progress is stored under. */
    id: string;
    /** Account knowledge that carries this tutorial's progress (a `tutorial`-type key in `accountKnowledge.ts`). */
    knowledgeKey: string;
    /** Short heading shown above the step text. */
    title: string;
    trigger: TutorialTrigger;
    /**
     * Only show to players whose account has this knowledge key (a systems key, e.g. `Reactions`). Progress is
     * still stored under `knowledgeKey`, which must be a recordable `tutorial` key.
     */
    requiresKnowledge?: string;
    /**
     * Hold this player's simulation while the tutorial is up, and let it start at any moment of the battle
     * (not only on their turn): the hold is what makes it safe to interrupt live play. The game resumes when
     * the tutorial finishes or is skipped. Local only; other players are not paused.
     */
    pauseGame?: boolean;
    steps: readonly TutorialStepDef[];
}

/** Player actions a tutorial step can wait on. */
export type TutorialEvent = {
    type: 'localOrder';
    /** Primary ability of the order (`wait` for a move-only order). */
    abilityId: string;
    hasMove: boolean;
};
