import React, { useState } from 'react';
import AbilitySlot from '../../../../../games/minion_battles/ui/components/AbilitySlot';
import RealtimeStatusPlaque from '../../../../../games/minion_battles/ui/components/realtime/RealtimeStatusPlaque';
import RealtimeStatusBar from '../../../../../games/minion_battles/ui/pages/realtimeBattle/RealtimeStatusBar';
import type { RealtimeStatusPlayers } from '../../../../../games/minion_battles/ui/components/realtime/realtimeStatusView';
import type { RealtimeStatus } from '../../../../../games/minion_battles/game/realtimenet/realtimeNetTypes';
import { REALTIME_CARD_KEY_LABELS } from '../../../../../games/minion_battles/game/realtimeInput/realtimeKeymap';
import { getAbility } from '../../../../../games/minion_battles/abilities/AbilityRegistry';
import {
    GALE_SPIN_ABILITY_ID,
    SWIFT_DASH_ABILITY_ID,
    WHIRLING_EDGE_ABILITY_ID,
    WIND_BLADE_ABILITY_ID,
    WIND_SLASH_ABILITY_ID,
} from '../../../../../games/minion_battles/card_defs/17_winddancer_core/winddancerConstants';
import { controlBoolean, controlNumber, controlString, type StorybookEntry } from '../storybookTypes';

const PLAYERS: RealtimeStatusPlayers = {
    host: { name: 'Hana', isHost: true },
    me: { name: 'Max' },
    sam: { name: 'Sam' },
    ann: { name: 'Ann' },
};

interface HudCase {
    value: string;
    label: string;
    status: Partial<RealtimeStatus>;
    /** Who is looking; default a joiner. */
    viewer?: 'me' | 'host';
    notice?: string;
}

const CASES: readonly HudCase[] = [
    { value: 'running', label: 'Running', status: {} },
    { value: 'paused', label: 'Paused by a teammate', status: { phase: 'paused', pausedBy: 'sam' } },
    { value: 'paused-self', label: 'Paused by you', status: { phase: 'paused', pausedBy: 'me' } },
    { value: 'starting', label: 'Starting', status: { phase: 'starting' } },
    { value: 'joining', label: 'Starting, waiting for a player', status: { phase: 'starting', waitingFor: ['sam'] }, viewer: 'host' },
    { value: 'briefing', label: 'Waiting for others to click Start', status: { phase: 'briefing', waitingFor: ['host', 'sam'] } },
    { value: 'waiting', label: 'Waiting for a player', status: { phase: 'waiting', waitingFor: ['sam'] } },
    { value: 'waiting-two', label: 'Waiting for two players', status: { phase: 'waiting', waitingFor: ['sam', 'ann'] } },
    { value: 'no-host', label: 'No connection to the host', status: { phase: 'waiting', waitingFor: ['host'] } },
    { value: 'catching-up', label: 'You are behind', status: { phase: 'waiting', waitingFor: ['me'] } },
    { value: 'resyncing', label: 'Getting back in sync', status: { phase: 'resyncing' } },
    { value: 'absent', label: 'Playing without a player', status: { absent: ['sam'] } },
    {
        value: 'notice',
        label: 'Custom notice',
        status: { phase: 'paused' },
        notice: 'The game keeps falling out of sync, so it is staying paused.',
    },
];

/** Sample powers, in bar order. */
const HAND = [WHIRLING_EDGE_ABILITY_ID, SWIFT_DASH_ABILITY_ID, WIND_BLADE_ABILITY_ID, WIND_SLASH_ABILITY_ID, GALE_SPIN_ABILITY_ID];

function KeyedHand() {
    const [selected, setSelected] = useState<string | null>(HAND[0]!);
    const [hovered, setHovered] = useState<string | null>(null);
    return (
        <div className="flex flex-wrap justify-center gap-2 pt-2">
            {HAND.map((id, index) => {
                const ability = getAbility(id);
                if (!ability) return null;
                const maxUses = Math.max(1, ability.maxUses ?? 1);
                return (
                    <AbilitySlot
                        key={id}
                        ability={ability}
                        runtime={{
                            currentUses: maxUses, maxUses, recoveryElapsed: 0,
                            recoveryChargesByType: {}, active: true, replacedAbilityId: null,
                        }}
                        isSelected={selected === id}
                        disabledReason={null}
                        onSelect={() => setSelected((s) => (s === id ? null : id))}
                        isHovered={hovered === id}
                        onHoverChange={(on) => setHovered(on ? id : null)}
                        isMobile={false}
                        showMobileDescription={false}
                        onMobileDescriptionToggle={() => {}}
                        onMobileDescriptionDismiss={() => {}}
                        hotkeyLabel={REALTIME_CARD_KEY_LABELS.power[index]}
                    />
                );
            })}
        </div>
    );
}

/** Real-time battle HUD: the status plaque in each of its states, over hand cards with their key badges. */
export const REALTIME_HUD_STORY: StorybookEntry = {
    id: 'realtime-hud',
    name: 'Real Time HUD',
    description:
        'RealtimeStatusPlaque (in the turn plaque\'s place) and AbilitySlot key badges. state picks the case, e.g. ?state=paused, ?state=waiting-two, ?state=no-host, ?state=resyncing. speed is the world speed; cards=0 hides the hand. variant=strip is the panel header row with its gear.',
    controls: [
        {
            kind: 'select',
            id: 'variant',
            label: 'Variant',
            options: [
                { value: 'plaque', label: 'Plaque' },
                { value: 'strip', label: 'Strip (panel header)' },
            ],
            defaultValue: 'plaque',
        },
        {
            kind: 'select',
            id: 'state',
            label: 'State',
            options: CASES.map((c) => ({ value: c.value, label: c.label })),
            defaultValue: 'running',
        },
        { kind: 'range', id: 'speed', label: 'World speed', min: 25, max: 100, step: 25, defaultValue: 50, unit: '%' },
        { kind: 'toggle', id: 'cards', label: 'Cards with key badges', defaultValue: true },
    ],
    render: (values) => {
        const hudCase = CASES.find((c) => c.value === controlString(values, 'state')) ?? CASES[0]!;
        const plaqueProps = {
            status: { phase: 'running' as const, pausedBy: null, waitingFor: [], absent: [], ...hudCase.status },
            players: PLAYERS,
            localPlayerId: hudCase.viewer ?? 'me',
            basePace: controlNumber(values, 'speed') / 100,
            roundNumber: 3,
            onTogglePause: () => {},
            onContinueWithout: () => {},
        };
        return (
            // Room above the plaque for the Continue buttons.
            <div className="flex w-full max-w-4xl flex-col justify-end gap-2 rounded-lg border border-border-custom bg-dark-900/60 px-2 pb-6 pt-24">
                {controlString(values, 'variant') === 'strip' ? (
                    <div className="w-[388px] self-center rounded-lg border border-border-custom bg-dark-800 p-3">
                        {/* The bar takes a notice code, not free text. */}
                        <RealtimeStatusBar
                            {...plaqueProps}
                            variant="strip"
                            notice={hudCase.notice ? 'repeated-desync' : null}
                        />
                    </div>
                ) : (
                    <RealtimeStatusPlaque {...plaqueProps} notice={hudCase.notice} />
                )}
                {controlBoolean(values, 'cards') && <KeyedHand />}
            </div>
        );
    },
};
