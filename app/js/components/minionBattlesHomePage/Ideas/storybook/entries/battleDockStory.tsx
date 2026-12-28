import React, { useMemo, useState } from 'react';
import { abilitySourceOf } from '../../../../../games/minion_battles/abilities/abilitySources';
import { getAbility } from '../../../../../games/minion_battles/abilities/AbilityRegistry';
import { initializeAbilityRuntimeForUnit } from '../../../../../games/minion_battles/abilities/abilityUses';
import { ShieldBuff } from '../../../../../games/minion_battles/buffs/ShieldBuff';
import { TimeDilationBuff } from '../../../../../games/minion_battles/buffs/TimeDilationBuff';
import {
    GALE_SPIN_ABILITY_ID,
    SWIFT_DASH_ABILITY_ID,
    WHIRLING_EDGE_ABILITY_ID,
    WIND_BLADE_ABILITY_ID,
    WIND_SLASH_ABILITY_ID,
} from '../../../../../games/minion_battles/card_defs/17_winddancer_core/winddancerConstants';
import { CORE_ITEM_IDS, getItemDef } from '../../../../../games/minion_battles/character_defs/items';
import type { GameEngine } from '../../../../../games/minion_battles/game/GameEngine';
import { REALTIME_CARD_KEY_LABELS } from '../../../../../games/minion_battles/game/realtimeInput/realtimeKeymap';
import { MIASMA_SLOW_AURA_COLOR, MIASMA_SLOW_TEMPO } from '../../../../../games/minion_battles/game/terrainEffects/terrainEffectDefs';
import type { Unit } from '../../../../../games/minion_battles/game/units/Unit';
import { createResourceFromId } from '../../../../../games/minion_battles/resources/createResourceFromId';
import { Movement } from '../../../../../games/minion_battles/resources/Movement';
import { buildTinyBattleEngine, placePlayerFromLoadout } from '../../../../../games/minion_battles/testing/harness/buildTinyBattleEngine';
import BattleDock, { type BattleDockProps } from '../../../../../games/minion_battles/ui/components/battleDock/BattleDock';
import { MOVE_PAUSE_PLAQUE_LABEL } from '../../../../../games/minion_battles/ui/components/battleUiSlots/MovePauseCardsOverlay';
import { buildPresetNotice } from '../../../../../games/minion_battles/ui/components/battleNotices';
import BattleNoticeSlot from '../../../../../games/minion_battles/ui/components/BattleNoticeSlot';
import { ComboMeterBadge } from '../../../../../games/minion_battles/ui/components/ComboMeter';
import ITSTimelineControls from '../../../../../games/minion_battles/ui/components/ITSTimelineControls';
import TurnIndicator from '../../../../../games/minion_battles/ui/components/TurnIndicator';
import {
    BATTLE_TURN_PROMPT_LADDER,
    TurnPromptPlaqueFrame,
    turnPromptLayersAt,
} from '../../../../../games/minion_battles/ui/components/turnPrompt/turnPromptStyles';
import { teammateChipLabel, type TeammateStatusChip } from '../../../../../games/minion_battles/ui/pages/battlePhase/turnIndicatorState';
import RealtimeStatusBar from '../../../../../games/minion_battles/ui/pages/realtimeBattle/RealtimeStatusBar';
import { Battlefield } from '../../bottomBar/bottomBarFrame';
import { controlBoolean, controlNumber, controlString, type StorybookControlValues, type StorybookEntry } from '../storybookTypes';

const LOCAL_PLAYER_ID = 'storybook_p1';
const FIELD_H = 440;
/** The battlefield between both side columns on a 1920 px monitor at 125% scaling. */
const DEFAULT_WIDTH = 896;

// ---- Hero ----

/** `value` is the core's name in the URL, e.g. `light` or `bloodmage`. */
const CORES = Object.entries(CORE_ITEM_IDS)
    .map(([key, itemId]) => ({ value: key.replace(/Core$/, '').toLowerCase(), label: getItemDef(itemId)?.name ?? key, itemId }))
    .sort((a, b) => Number(b.itemId === CORE_ITEM_IDS.LightCore) - Number(a.itemId === CORE_ITEM_IDS.LightCore));

/**
 * Equipped in this order beside what a hero has with no weapon (Punch, the Light Core's Swing Mace): Mace, Charged Rocks
 * (a mode strip), then Charged Shield, one item with two cards.
 */
const WEAPON_ITEMS = ['014', '011', '016'];
const TORCH_ITEM = '005';
/** Only the Torch exists as an item, so more of them are other utility abilities with no item. */
const MORE_UTILITY_ABILITIES = ['0602', '0611'];

/** Powers research adds to a core, for more powers than a new hero has. */
const CORE_POWERS: Readonly<Record<string, readonly string[]>> = {
    [CORE_ITEM_IDS.LightCore]: ['0801', '0804', '0805'],
    [CORE_ITEM_IDS.GravityCore]: ['0901', '0902', '0903', '0904'],
    [CORE_ITEM_IDS.EarthCore]: ['0530', '0536', '0537', '0539'],
    [CORE_ITEM_IDS.CommandCore]: ['0704', '0712', '0714', '0715'],
    [CORE_ITEM_IDS.BloodMageCore]: ['0301', '0304', '1501'],
    [CORE_ITEM_IDS.ArmoryCore]: ['1001', '1002', '1004', '1005'],
    [CORE_ITEM_IDS.StormCore]: ['1301', '1302', '1303', '1304'],
    [CORE_ITEM_IDS.WinddancerCore]: [WIND_SLASH_ABILITY_ID, WIND_BLADE_ABILITY_ID, SWIFT_DASH_ABILITY_ID, WHIRLING_EDGE_ABILITY_ID, GALE_SPIN_ABILITY_ID],
};
/** Not 0306 beside 1501: that card shows as 0306 in its Blood mode. */
const ANY_POWERS = ['0537', '1501', '0114', '0104', '0901', '0301', '0801'];
const MORE_RESOURCES = ['reflex', 'water', 'static', 'rock'];

interface HeroOptions {
    coreId: string;
    weapons: number;
    utilities: number;
    powers: number;
    resources: number;
    hurt: boolean;
    buffs: number;
}

/** Exactly `count` resources in the row: the core's own first, partly filled so both kinds of pip show. */
function giveResources(unit: Unit, engine: GameEngine, count: number): void {
    const kept = new Set(unit.resources.filter((r) => !r.reservesSlotsOf).slice(0, count).map((r) => r.id));
    unit.resources = unit.resources.filter((r) => kept.has(r.reservesSlotsOf ?? r.id));
    for (const id of MORE_RESOURCES) {
        if (kept.size >= count) break;
        const resource = kept.has(id) ? null : createResourceFromId(id);
        if (!resource) continue;
        unit.attachResource(resource, engine.eventBus);
        kept.add(id);
    }
    for (const r of unit.resources) if (r.current === 0 && !r.reservesSlotsOf) r.add(Math.ceil(r.max * 0.4));
    unit.attachResource(new Movement(), engine.eventBus);
}

function spawnHero(equipment: string[]): { engine: GameEngine; unit: Unit } {
    const engine = buildTinyBattleEngine({ gridW: 6, gridH: 6, localPlayerId: LOCAL_PLAYER_ID });
    const { player } = placePlayerFromLoadout(engine, { playerId: LOCAL_PLAYER_ID, world: { x: 100, y: 100 }, equipment });
    return { engine, unit: player };
}

const weaponsOf = (unit: Unit) => unit.abilities.filter((id) => abilitySourceOf(unit, id)?.slot === 'weapon');

/** A hero spawned from real equipment, then cut down or topped up to the counts asked for. */
function buildHero({ coreId, weapons, utilities, powers, resources, hurt, buffs }: HeroOptions): { engine: GameEngine; unit: Unit } {
    // The Mace adds no weapon to a core that has Swing Mace already, so count what each item leaves the hero with.
    const weaponItems: string[] = [];
    for (const itemId of WEAPON_ITEMS) {
        if (weaponsOf(spawnHero([coreId, ...weaponItems]).unit).length >= weapons) break;
        weaponItems.push(itemId);
    }
    const { engine, unit } = spawnHero([coreId, ...weaponItems, ...(utilities > 0 ? [TORCH_ITEM] : [])]);

    const weaponIds = weaponsOf(unit).slice(0, weapons);
    const torchIds = unit.abilities.filter((id) => abilitySourceOf(unit, id)?.slot === 'utility');
    const ownPowers = unit.abilities.filter((id) => !abilitySourceOf(unit, id));
    const powerIds = [...new Set([...ownPowers, ...(CORE_POWERS[coreId] ?? []), ...ANY_POWERS])].filter(getAbility).slice(0, powers);
    const moreUtilities = MORE_UTILITY_ABILITIES.slice(0, Math.max(0, utilities - 1));
    // The equipment's cards keep their real order, and research cards come after them.
    const wanted = new Set([...weaponIds, ...torchIds, ...powerIds]);
    unit.abilities = [...new Set([...unit.abilities.filter((id) => wanted.has(id)), ...powerIds, ...moreUtilities])];
    unit.abilitySources = [
        ...unit.abilitySources.filter((s) => wanted.has(s.abilityId)),
        ...moreUtilities.map((abilityId) => ({ abilityId, slot: 'utility' as const, itemId: null })),
    ];
    initializeAbilityRuntimeForUnit(unit);

    giveResources(unit, engine, resources);
    if (hurt) {
        unit.hp = Math.round(unit.maxHp * 0.4);
        unit.hpInjury = Math.round(unit.maxHp * 0.2);
        unit.addBuff(new ShieldBuff(8, 0), engine.gameTime, engine.roundNumber);
    }
    for (let i = 0; i < buffs; i++) {
        const slow = i % 2 === 0;
        unit.addBuff(
            new TimeDilationBuff({
                sourceId: `storybook_${i}`,
                tempo: slow ? MIASMA_SLOW_TEMPO : 2,
                durationSeconds: 2 + 1.5 * i,
                auraColor: slow ? MIASMA_SLOW_AURA_COLOR : undefined,
            }),
            engine.gameTime,
            engine.roundNumber,
        );
    }
    return { engine, unit };
}

// ---- Turn states ----

const TURN_STATES = [
    { value: 'turn', label: 'Your turn' },
    { value: 'preview', label: 'Preview (other cards swap)' },
    { value: 'waiting', label: 'Waiting' },
    { value: 'reaction', label: 'Reaction pause' },
    { value: 'combo', label: 'Combo pause' },
    { value: 'move', label: 'Final-move pause' },
] as const;
type TurnState = (typeof TURN_STATES)[number]['value'];

/** What `useBattleDock` passes the hand in each state, while `castId` is being used. */
function handStateProps(state: TurnState, castId: string): Partial<BattleDockProps> {
    switch (state) {
        case 'turn':
            return { isMyTurn: true };
        case 'preview':
            return {
                isMyTurn: false,
                itsPreviewPhase: 'done',
                itsAbilityId: castId,
                currentCastAbilityId: castId,
                canSwapToAbility: (ability) => ability.id !== castId && ability.actionChannel !== 'special',
            };
        case 'waiting':
            return { isMyTurn: false };
        case 'reaction':
            return { isMyTurn: true, isReactionPause: true };
        case 'combo':
            return {
                isMyTurn: true,
                currentCastAbilityId: castId,
                conditionalCancelContext: { activeAbilityId: castId },
                comboPauseChainIds: [castId],
            };
        case 'move':
            return { isMyTurn: false, itsPreviewPhase: 'paused', itsAbilityId: castId, currentCastAbilityId: castId, atFinalMovePause: true };
    }
}

const noop = () => {};
const NO_SESSION = { current: null };
const AUTO_COMMIT_REF = { current: false };
const sampleTicks = () => ({ savedLocalTick: 0, playaheadTick: 30 });

const THINKING_CHIP: TeammateStatusChip = {
    playerId: 'p2', playerName: 'Ally', kind: 'thinking', abilityName: null, thinkingSeconds: 12, label: teammateChipLabel('thinking', null, 12),
};
const LOCKED_IN_CHIP: TeammateStatusChip = {
    playerId: 'p3', playerName: 'Bramble', kind: 'locked_in', abilityName: null, thinkingSeconds: null, label: teammateChipLabel('locked_in', null, null),
};

function TurnRow({ state, notices }: { state: TurnState; notices: boolean }) {
    const endCombo = { onEndCombo: noop, disabled: state !== 'combo', title: 'End Combo (Space)' };
    const pauseLabel =
        state === 'combo' ? { text: 'Combo', title: 'Pick a Combo ability to chain' } : state === 'move' ? MOVE_PAUSE_PLAQUE_LABEL : null;
    const previewing = state === 'preview' || state === 'move';
    return (
        <TurnPromptPlaqueFrame layers={state === 'turn' ? turnPromptLayersAt(BATTLE_TURN_PROMPT_LADDER, 0) : {}}>
            <TurnIndicator
                variant="strip"
                state="your_turn"
                allyName="Ally"
                awaitingServerAfterSubmit={state === 'waiting'}
                teammateChips={notices ? [THINKING_CHIP, LOCKED_IN_CHIP] : []}
                noticeSlot={
                    <>
                        <BattleNoticeSlot notices={notices ? [buildPresetNotice('cast_interrupted', { abilityName: 'Fireball' })] : []} />
                        {state === 'combo' && <ComboMeterBadge count={2} endCombo={endCombo} />}
                    </>
                }
                itsControls={
                    previewing ? (
                        <ITSTimelineControls
                            state={state === 'move' ? 'paused' : 'done'}
                            sessionRef={NO_SESSION}
                            getItsPlayaheadTicks={sampleTicks}
                            setOrderSubmitFailed={noop}
                            autoCommitItsAttemptedRef={AUTO_COMMIT_REF}
                            pauseLabel={pauseLabel}
                        />
                    ) : null
                }
                sideControls={{
                    passAction: {
                        onPass: noop,
                        disabled: state === 'preview' || state === 'waiting',
                        title: state === 'reaction' ? 'Pass: let it land (free) (Space)' : 'Pass: wait (Space)',
                        ...(state === 'move' ? { label: 'Move' } : {}),
                    },
                    roundInfo: { roundNumber: 3, progress: 0.4, isPaused: true },
                    endComboAction: endCombo,
                    pauseLabel,
                }}
            />
        </TurnPromptPlaqueFrame>
    );
}

function RealtimeRow({ waiting }: { waiting: boolean }) {
    return (
        <RealtimeStatusBar
            variant="strip"
            status={{ phase: waiting ? 'waiting' : 'running', pausedBy: null, waitingFor: waiting ? ['p2'] : [], absent: [] }}
            players={{ [LOCAL_PLAYER_ID]: { name: 'You', isHost: true }, p2: { name: 'Ally' } }}
            localPlayerId={LOCAL_PLAYER_ID}
            basePace={0.5}
            roundNumber={3}
            onTogglePause={noop}
            onContinueWithout={noop}
            notice={null}
        />
    );
}

// ---- Preview ----

/** Cards can be picked and their modes switched, as in battle. */
function DockPreview({ hero, realtime, state, notices }: { hero: ReturnType<typeof buildHero>; realtime: boolean; state: TurnState; notices: boolean }) {
    const { engine, unit } = hero;
    const [selected, setSelected] = useState<number | null>(null);
    const [modes, setModes] = useState<Record<string, string>>({});
    const castId = unit.abilities.includes(WIND_SLASH_ABILITY_ID) ? WIND_SLASH_ABILITY_ID : unit.abilities.find((id) => !abilitySourceOf(unit, id));
    return (
        <BattleDock
            abilityIds={unit.abilities}
            playerUnit={unit}
            isMyTurn
            roundNumber={engine.roundNumber}
            gameTime={engine.gameTime}
            selectedCardIndex={selected}
            onSelectCard={(handIndex) => setSelected((prev) => (prev === handIndex ? null : handIndex))}
            gameState={engine}
            allUnits={engine.units}
            abilityModeByAbilityId={modes}
            onSetAbilityMode={(abilityId, mode) => setModes((prev) => ({ ...prev, [abilityId]: mode }))}
            {...(realtime
                ? { hotkeyLabels: REALTIME_CARD_KEY_LABELS, turnIndicator: <RealtimeRow waiting={state === 'waiting'} /> }
                : { ...handStateProps(state, castId ?? ''), turnIndicator: <TurnRow state={state} notices={notices} /> })}
        />
    );
}

function BattleDockPreview({ values }: { values: StorybookControlValues }) {
    const coreId = (CORES.find((c) => c.value === controlString(values, 'core')) ?? CORES[0]!).itemId;
    const [weapons, utilities, powers, resources, buffs] = (['weapons', 'utilities', 'powers', 'resources', 'buffs'] as const).map((id) =>
        controlNumber(values, id),
    ) as [number, number, number, number, number];
    const hurt = controlBoolean(values, 'hurt');
    const hero = useMemo(
        () => buildHero({ coreId, weapons, utilities, powers, resources, hurt, buffs }),
        [coreId, weapons, utilities, powers, resources, hurt, buffs],
    );
    const width = controlNumber(values, 'width');
    const state = controlString(values, 'state') as TurnState;
    const realtime = controlString(values, 'mode') === 'realtime';
    return (
        <div className="w-full overflow-x-auto">
            <div className="relative mx-auto overflow-hidden rounded-md border border-border-custom" style={{ width, height: FIELD_H }}>
                <Battlefield width={width} height={FIELD_H} />
                <DockPreview key={`${realtime}-${state}`} hero={hero} realtime={realtime} state={state} notices={controlBoolean(values, 'notices')} />
            </div>
        </div>
    );
}

/** The battle's bottom bar, `BattleDock`, over a drawn battlefield. */
export const BATTLE_DOCK_STORY: StorybookEntry = {
    id: 'battle-dock',
    name: 'Battle Dock',
    planId: '0019',
    description:
        'BattleDock: the one panel over the foot of the battlefield. The hero and weapons on the left, powers under the turn row and resources, utility items on the right. The hero is a real one built from equipment; defaults are a new hero with the Light core. E.g. ?state=reaction&notices=1, ?state=combo&core=winddancer&powers=6, ?mode=realtime, ?core=weapons&weapons=4&utilities=3&powers=8, ?width=380 scales the panel down.',
    controls: [
        { kind: 'select', id: 'core', label: 'Core', options: CORES.map(({ value, label }) => ({ value, label })), defaultValue: CORES[0]!.value },
        { kind: 'range', id: 'weapons', label: 'Weapons', min: 0, max: 4, defaultValue: 2 },
        { kind: 'range', id: 'utilities', label: 'Utility items', min: 0, max: 3, defaultValue: 1 },
        { kind: 'range', id: 'powers', label: 'Powers', min: 1, max: 8, defaultValue: 1 },
        { kind: 'range', id: 'resources', label: 'Resources', min: 0, max: 3, defaultValue: 1 },
        {
            kind: 'select',
            id: 'mode',
            label: 'Mode',
            options: [
                { value: 'turns', label: 'Turn based' },
                { value: 'realtime', label: 'Real time' },
            ],
            defaultValue: 'turns',
        },
        { kind: 'select', id: 'state', label: 'State (real time: only Waiting differs)', options: TURN_STATES, defaultValue: 'turn' },
        { kind: 'toggle', id: 'notices', label: 'Notice and teammate chips', defaultValue: false },
        { kind: 'toggle', id: 'hurt', label: 'Hurt, injured and shielded', defaultValue: false },
        { kind: 'range', id: 'buffs', label: 'Buffs', min: 0, max: 8, defaultValue: 0 },
        { kind: 'range', id: 'width', label: 'Battlefield width', min: 280, max: 1400, step: 4, defaultValue: DEFAULT_WIDTH, unit: 'px' },
    ],
    render: (values) => <BattleDockPreview values={values} />,
};
