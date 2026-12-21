import React, { useMemo } from 'react';
import {
    ACTIVE_FRAME_LOCK_LONG_CASTER_SECONDS,
    buildActiveFrameLockAudit,
    type ActiveFrameLockAuditRow,
} from '../../../../../games/minion_battles/abilities/activeFrameLockAudit';
import { controlString, matchesSearch, type StorybookEntry } from '../storybookTypes';

const FLAG_OPTIONS = [
    { value: 'all', label: 'All' },
    { value: 'long', label: 'Long (over 1s)' },
    { value: 'none', label: 'Never locks' },
    { value: 'ok', label: 'Unflagged' },
] as const;

function fmt(n: number | null): string {
    return n === null ? '-' : n.toFixed(2);
}

function matchesFlag(row: ActiveFrameLockAuditRow, flag: string): boolean {
    if (flag === 'long' || flag === 'none') return row.flag === flag;
    if (flag === 'ok') return row.flag === null;
    return true;
}

function AuditTable({ flag, query }: { flag: string; query: string }) {
    const all = useMemo(() => buildActiveFrameLockAudit(), []);
    const rows = useMemo(
        () =>
            all
                .filter((r) => matchesFlag(r, flag) && matchesSearch(query, r.abilityId, r.name))
                .sort((a, b) => b.casterSeconds - a.casterSeconds || a.abilityId.localeCompare(b.abilityId)),
        [all, flag, query],
    );
    return (
        <div className="flex flex-col gap-2 text-gray-200">
            <p className="text-xs text-gray-400">
                {rows.length} of {all.length} abilities, longest caster time first. Caster seconds is how long the
                caster alone moves while the lock is open; over {ACTIVE_FRAME_LOCK_LONG_CASTER_SECONDS}s is flagged
                long.
            </p>
            <table className="text-xs border-collapse">
                <thead>
                    <tr className="text-left text-gray-400">
                        <th className="px-2 py-1">Id</th>
                        <th className="px-2 py-1">Name</th>
                        <th className="px-2 py-1 text-right">Open at</th>
                        <th className="px-2 py-1 text-right">Caster until</th>
                        <th className="px-2 py-1 text-right">Caster s</th>
                        <th className="px-2 py-1">Waits for children</th>
                        <th className="px-2 py-1">Spec from</th>
                        <th className="px-2 py-1">Flag</th>
                    </tr>
                </thead>
                <tbody>
                    {rows.map((r) => (
                        <tr key={r.abilityId} className="border-t border-border-custom" data-flag={r.flag ?? ''}>
                            <td className="px-2 py-1 font-mono">{r.abilityId}</td>
                            <td className="px-2 py-1">{r.name}</td>
                            <td className="px-2 py-1 text-right">{fmt(r.openAt)}</td>
                            <td className="px-2 py-1 text-right">{fmt(r.casterUntil)}</td>
                            <td className="px-2 py-1 text-right">{r.openAt === null ? '-' : r.casterSeconds.toFixed(2)}</td>
                            <td className="px-2 py-1">{r.openAt === null ? '-' : r.waitForChildren ? 'yes' : 'no'}</td>
                            <td className="px-2 py-1">{r.source}</td>
                            <td className={`px-2 py-1 ${r.flag === 'long' ? 'text-amber-400' : 'text-gray-500'}`}>
                                {r.flag ?? ''}
                            </td>
                        </tr>
                    ))}
                </tbody>
            </table>
        </div>
    );
}

export const ACTIVE_FRAME_LOCK_AUDIT_STORY: StorybookEntry = {
    id: 'active-frame-lock-audit',
    name: 'Active Frame Lock audit',
    description:
        'Every ability a card uses, with when the Active Frame Time Lock opens, how long the caster alone moves under it, and where its lock spec came from. E.g. ?flag=long for the abilities that hold the lock over a second, ?ability=punch to search.',
    controls: [
        { kind: 'select', id: 'flag', label: 'Flag', options: FLAG_OPTIONS, defaultValue: 'all' },
        { kind: 'search', id: 'ability', label: 'Ability', placeholder: 'id or name', defaultValue: '' },
    ],
    render: (values) => <AuditTable flag={controlString(values, 'flag')} query={controlString(values, 'ability')} />,
};
