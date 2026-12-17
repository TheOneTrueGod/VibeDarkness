/**
 * Admin join panel (Debug Console, Admin tab): bring a campaign character into a running battle,
 * summon a unit def, take over a unit, release controlled units, and watch command status.
 * Every action is an admin command; the host decides it at a pause plane (see game/admin/AGENTS.md).
 */
import React, { useEffect, useMemo, useState } from 'react';
import type { CampaignCharacterPayload, LobbyClient } from '../../LobbyClient';
import type { BattleDebugBridge } from '../../contexts/DebugConsoleContext';
import type { AdminCommandEntry } from '../../games/minion_battles/game/battlenet/types';
import { buildAdminCharacterSnapshot } from '../../games/minion_battles/game/admin/adminCharacterSnapshot';
import { getAdminSummonCatalog } from '../../games/minion_battles/game/admin/adminSummonCatalog';
import { BATTLE_ENGINE_KNOWLEDGE_KEYS } from '../../accountKnowledge';
import { DebugButton } from './DebugButton';

interface AdminJoinBattlePanelProps {
    bridge: BattleDebugBridge;
    lobbyClient: LobbyClient;
    localPlayerId: string;
    /** Account knowledge (keyed by knowledge id); the engine-relevant keys ride in the join snapshot. */
    accountKnowledge?: Record<string, unknown>;
}

interface PanelUnit {
    id: string;
    name: string;
    characterId: string;
    teamId: string;
    ownerId: string | null;
}

function readUnits(gameState: Record<string, unknown> | null): PanelUnit[] {
    const raw = gameState?.units;
    if (!Array.isArray(raw)) return [];
    const out: PanelUnit[] = [];
    for (const u of raw as Array<Record<string, unknown>>) {
        if (typeof u?.id !== 'string') continue;
        const alive = (typeof u.hp === 'number' ? u.hp > 0 : true) && u.active !== false;
        if (!alive) continue;
        out.push({
            id: u.id,
            name: typeof u.name === 'string' ? u.name : u.id,
            characterId: typeof u.characterId === 'string' ? u.characterId : '',
            teamId: typeof u.teamId === 'string' ? u.teamId : '',
            ownerId: typeof u.ownerId === 'string' ? u.ownerId : null,
        });
    }
    return out;
}

const STATUS_STYLE: Record<AdminCommandEntry['status'], string> = {
    pending: 'text-amber-300',
    scheduled: 'text-sky-300',
    applied: 'text-emerald-400',
    rejected: 'text-red-400',
    failed: 'text-red-400',
};

function describeCommand(entry: AdminCommandEntry): string {
    const c = entry.command;
    if (!c) return entry.commandId;
    switch (c.kind) {
        case 'joinCharacter':
            return `join as ${c.character.name}`;
        case 'spawnUnitDef':
            return `summon ${c.characterId} (${c.teamId}, ${c.control})`;
        case 'takeControl':
        case 'releaseControl':
        case 'healUnit':
        case 'killUnit':
        case 'moveUnit':
            return `${c.kind} ${c.unitId}`;
        case 'setWorldModifierDisabled':
            return `${c.disabled ? 'disable' : 'enable'} modifier ${c.modifierId}`;
        case 'addWorldModifier':
            return `add modifier ${c.presetId}`;
    }
}

function SectionTitle({ children }: { children: React.ReactNode }) {
    return <div className="text-[11px] text-amber-400 font-mono font-semibold uppercase tracking-wide">{children}</div>;
}

export default function AdminJoinBattlePanel({ bridge, lobbyClient, localPlayerId, accountKnowledge }: AdminJoinBattlePanelProps) {
    const [characters, setCharacters] = useState<CampaignCharacterPayload[] | null>(null);
    const [charactersError, setCharactersError] = useState<string | null>(null);
    const [bossesOnly, setBossesOnly] = useState(true);
    const [summonControl, setSummonControl] = useState<'issuer' | 'ai'>('issuer');
    const [summonTeam, setSummonTeam] = useState<'player' | 'enemy'>('enemy');
    const [canIssue, setCanIssue] = useState(false);
    const [pickLabel, setPickLabel] = useState<string | null>(null);
    const [entries, setEntries] = useState<readonly AdminCommandEntry[]>([]);
    const [units, setUnits] = useState<PanelUnit[]>([]);
    const [overrides, setOverrides] = useState<Record<string, unknown>>({});

    useEffect(() => {
        let cancelled = false;
        lobbyClient
            .getMyCharacters()
            .then((list) => {
                if (!cancelled) setCharacters(list);
            })
            .catch((e: unknown) => {
                if (!cancelled) setCharactersError(e instanceof Error ? e.message : 'Failed to load characters');
            });
        return () => {
            cancelled = true;
        };
    }, [lobbyClient]);

    useEffect(() => {
        const update = () => {
            setCanIssue(bridge.canIssueAdminCommands());
            setPickLabel(bridge.getAdminTargetPickLabel());
            setEntries([...bridge.getAdminCommands()]);
            const gs = bridge.getSnapshot({ includeGameState: true }).gameState;
            setUnits(readUnits(gs));
            const co = gs?.controlOverrides;
            setOverrides(co && typeof co === 'object' ? (co as Record<string, unknown>) : {});
        };
        update();
        const unsub = bridge.subscribeAdminCommands(update);
        const id = window.setInterval(update, 300);
        return () => {
            unsub();
            window.clearInterval(id);
            bridge.cancelAdminTargetPick();
        };
    }, [bridge]);

    const catalog = useMemo(() => getAdminSummonCatalog(), []);
    const visibleCatalog = bossesOnly ? catalog.filter((e) => e.isBoss) : catalog;
    const [summonId, setSummonId] = useState<string>('');
    const effectiveSummonId = visibleCatalog.some((e) => e.characterId === summonId)
        ? summonId
        : (visibleCatalog[0]?.characterId ?? '');

    const knowledgeKeys = useMemo(
        () => Object.keys(accountKnowledge ?? {}).filter((k) => BATTLE_ENGINE_KNOWLEDGE_KEYS.includes(k)),
        [accountKnowledge],
    );

    const myControlled = units.filter((u) => u.ownerId === localPlayerId && overrides[u.id] != null);

    const startPick = (label: string, onPicked: (pick: { x: number; y: number }) => void) => {
        bridge.beginAdminTargetPick({ mode: 'point', label, onPicked });
        setPickLabel(label);
    };

    const joinWith = (character: CampaignCharacterPayload) =>
        startPick(`place ${character.name ?? 'character'}`, (at) => {
            bridge.issueAdminCommand({
                kind: 'joinCharacter',
                character: buildAdminCharacterSnapshot(character, knowledgeKeys),
                at,
            });
        });

    const summon = () => {
        if (!effectiveSummonId) return;
        const characterId = effectiveSummonId;
        startPick(`place ${characterId}`, (at) => {
            bridge.issueAdminCommand({ kind: 'spawnUnitDef', characterId, teamId: summonTeam, at, control: summonControl });
        });
    };

    const takeOver = () => {
        bridge.beginAdminTargetPick({
            mode: 'unit',
            label: 'take over a unit',
            filter: (unit) => unit.isAlive() && unit.ownerId !== localPlayerId,
            onPicked: ({ unitId }) => {
                bridge.issueAdminCommand({ kind: 'takeControl', unitId });
            },
        });
        setPickLabel('take over a unit');
    };

    const cancelPick = () => {
        bridge.cancelAdminTargetPick();
        setPickLabel(null);
    };

    return (
        <div className="flex flex-col gap-4 text-sm">
            {!canIssue && (
                <div className="text-[12px] text-amber-300 font-mono">
                    Admin commands unavailable: not connected to the host.
                </div>
            )}
            {pickLabel && (
                <div className="flex items-center gap-3">
                    <span className="text-[12px] text-amber-300 font-mono">Click the map: {pickLabel}</span>
                    <DebugButton onClick={cancelPick}>Cancel pick</DebugButton>
                </div>
            )}
            <div className="text-[11px] text-muted font-mono">
                Commands land at the next pause plane. Status shows Pending until the host schedules it.
            </div>

            <section className="flex flex-col gap-2">
                <SectionTitle>My characters</SectionTitle>
                {charactersError && <p className="m-0 text-red-400 text-xs">{charactersError}</p>}
                {!characters && !charactersError && <p className="m-0 text-muted text-xs">Loading...</p>}
                {characters && characters.length === 0 && <p className="m-0 text-muted text-xs">No characters.</p>}
                <div className="flex flex-wrap gap-2">
                    {characters?.map((c) => (
                        <DebugButton key={c.id} disabled={!canIssue} onClick={() => joinWith(c)} title={c.id}>
                            Join as {c.name ?? c.id}
                        </DebugButton>
                    ))}
                </div>
            </section>

            <section className="flex flex-col gap-2">
                <SectionTitle>Summon</SectionTitle>
                <div className="flex flex-wrap items-center gap-3 text-xs">
                    <label className="flex items-center gap-1">
                        <input type="checkbox" checked={bossesOnly} onChange={(e) => setBossesOnly(e.target.checked)} />
                        Bosses only
                    </label>
                    <select
                        className="bg-surface-light border border-border-custom rounded px-2 py-1 text-white"
                        value={effectiveSummonId}
                        onChange={(e) => setSummonId(e.target.value)}
                    >
                        {visibleCatalog.map((e) => (
                            <option key={e.characterId} value={e.characterId}>
                                {e.name}
                                {e.isBoss ? ' (boss)' : ''}
                            </option>
                        ))}
                    </select>
                    <select
                        className="bg-surface-light border border-border-custom rounded px-2 py-1 text-white"
                        value={summonControl}
                        onChange={(e) => setSummonControl(e.target.value as 'issuer' | 'ai')}
                    >
                        <option value="issuer">Control: Me</option>
                        <option value="ai">Control: AI</option>
                    </select>
                    <select
                        className="bg-surface-light border border-border-custom rounded px-2 py-1 text-white"
                        value={summonTeam}
                        onChange={(e) => setSummonTeam(e.target.value as 'player' | 'enemy')}
                    >
                        <option value="enemy">Team: Enemy</option>
                        <option value="player">Team: Player</option>
                    </select>
                    <DebugButton disabled={!canIssue || !effectiveSummonId} onClick={summon}>
                        Summon...
                    </DebugButton>
                </div>
            </section>

            <section className="flex flex-col gap-2">
                <SectionTitle>Take over</SectionTitle>
                <div>
                    <DebugButton disabled={!canIssue} onClick={takeOver}>
                        Pick a unit to take over...
                    </DebugButton>
                </div>
            </section>

            <section className="flex flex-col gap-2">
                <SectionTitle>My controlled units</SectionTitle>
                {myControlled.length === 0 ? (
                    <p className="m-0 text-muted text-xs">None taken over or summoned under your control.</p>
                ) : (
                    <div className="flex flex-col gap-1">
                        {myControlled.map((u) => (
                            <div key={u.id} className="flex items-center gap-2 text-xs">
                                <span className="text-white">
                                    {u.name} <span className="text-muted">({u.id}, {u.teamId})</span>
                                </span>
                                <DebugButton
                                    disabled={!canIssue}
                                    onClick={() => bridge.issueAdminCommand({ kind: 'releaseControl', unitId: u.id })}
                                    onMouseEnter={() => bridge.setUnitHover(u.id)}
                                    onMouseLeave={() => bridge.setUnitHover(null)}
                                >
                                    Release
                                </DebugButton>
                            </div>
                        ))}
                    </div>
                )}
            </section>

            <section className="flex flex-col gap-1">
                <SectionTitle>Command status</SectionTitle>
                {entries.length === 0 ? (
                    <p className="m-0 text-muted text-xs">No commands yet.</p>
                ) : (
                    [...entries]
                        .sort((a, b) => b.updatedAtMs - a.updatedAtMs)
                        .slice(0, 20)
                        .map((e) => (
                            <div key={e.commandId} className="flex items-center gap-2 text-xs font-mono">
                                <span className={STATUS_STYLE[e.status]}>{e.status}</span>
                                <span className="text-white truncate">{describeCommand(e)}</span>
                                {e.atTick != null && <span className="text-muted">tick {e.atTick}</span>}
                                {e.status === 'pending' && <span className="text-muted">Waiting for a pause plane</span>}
                                {e.reason && <span className="text-red-400">{e.reason}</span>}
                            </div>
                        ))
                )}
            </section>
        </div>
    );
}
