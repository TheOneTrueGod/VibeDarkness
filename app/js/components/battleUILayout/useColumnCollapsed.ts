/**
 * Whether a battle side column is collapsed, remembered in this browser's localStorage so it stays that way
 * from battle to battle.
 */
import { useCallback, useState } from 'react';

export type BattleColumnSide = 'left' | 'right';

const storageKey = (side: BattleColumnSide) => `minionBattles.collapsedColumn.${side}`;

function readCollapsed(side: BattleColumnSide): boolean {
    try {
        return window.localStorage.getItem(storageKey(side)) === '1';
    } catch {
        return false;
    }
}

export function useColumnCollapsed(side: BattleColumnSide): [boolean, () => void] {
    const [collapsed, setCollapsed] = useState(() => readCollapsed(side));
    const toggle = useCallback(() => {
        setCollapsed((was) => {
            try {
                window.localStorage.setItem(storageKey(side), was ? '0' : '1');
            } catch {
                // Storage can be unavailable (private mode); the choice then lasts for this battle only.
            }
            return !was;
        });
    }, [side]);
    return [collapsed, toggle];
}
