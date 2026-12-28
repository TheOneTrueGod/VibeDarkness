import React from 'react';

export type CharacterSelectAdminTab = 'characters' | 'players' | 'replay';

interface CharacterSelectAdminTabsCornerProps {
    activeTab: CharacterSelectAdminTab;
    setActiveTab: (tab: CharacterSelectAdminTab) => void;
}

/** Admin Characters / Players / Replay switcher, at the foot of the left column. */
export function CharacterSelectAdminTabsCorner({
    activeTab,
    setActiveTab,
}: CharacterSelectAdminTabsCornerProps) {
    const tabBtn = (tab: CharacterSelectAdminTab, label: string) => (
        <button
            type="button"
            className={`min-w-0 flex-1 px-1 py-1.5 rounded-lg border text-xs font-medium transition-colors ${
                activeTab === tab
                    ? 'border-primary bg-surface-light text-white'
                    : 'border-border-custom bg-surface text-muted hover:text-white hover:border-primary'
            }`}
            onClick={() => setActiveTab(tab)}
        >
            {label}
        </button>
    );

    return (
        <div className="flex w-full items-stretch gap-2">
            {tabBtn('characters', 'Characters')}
            {tabBtn('players', 'Players')}
            {tabBtn('replay', 'Replay')}
        </div>
    );
}
