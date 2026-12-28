import React from 'react';
import type { CampaignCharacter } from '../../../character_defs/CampaignCharacter';
import { SPECTATOR_ID, isControlEnemy } from '../../../state';
import { TestIds } from '../../../../../testing/testIds';
import { CharacterSelectStatus, type CharacterSelectStatusProps } from './CharacterSelectStatus';

interface CharacterSelectFooterProps extends CharacterSelectStatusProps {
    activeTab: 'characters' | 'players' | 'replay';
    /** 'overview' = loadout; 'grid' = pick / change character (Ready hidden). */
    view: 'overview' | 'grid';
    mySelection: string | null;
    effectivelyReady: boolean;
    setReadyLoading: boolean;
    characterToEdit: CampaignCharacter | null;
    onSetReady: () => void;
    onOpenEditor: () => void;
    /** "Edit Character" is offered only to admins and players who know the Upgrades system. */
    canEditCharacter: boolean;
    /** Set while the character editor is open: the footer shows only Back and Ready. */
    onBack?: () => void;
}

const SECONDARY_BUTTON =
    'px-6 py-3 text-sm font-medium rounded-lg border border-border-custom bg-surface-light text-white hover:bg-border-custom transition-colors cursor-pointer';

/** Buttons under the character grid, and for a spectator or enemy player. With a character's loadout up, `PrepDock` has them. */
export function CharacterSelectFooter({
    activeTab,
    view,
    mySelection,
    effectivelyReady,
    setReadyLoading,
    characterToEdit,
    onSetReady,
    onOpenEditor,
    canEditCharacter,
    onBack,
    ...status
}: CharacterSelectFooterProps) {
    if (activeTab === 'players') return null;

    const showReady = view !== 'grid';
    const showEditCharacter =
        canEditCharacter
        && !!mySelection
        && mySelection !== SPECTATOR_ID
        && !isControlEnemy(mySelection)
        && !!characterToEdit;
    const readyBlocked = effectivelyReady || setReadyLoading;
    const readyBtn = showReady && mySelection && (
        <button
            type="button"
            data-testid={TestIds.characterSelectReady}
            disabled={readyBlocked}
            className={`px-14 py-4 text-2xl min-w-[12rem] font-bold rounded-lg transition-colors shadow-lg ${
                readyBlocked
                    ? 'bg-gray-600 text-gray-400 cursor-default'
                    : 'bg-primary text-secondary hover:opacity-90 cursor-pointer'
            }`}
            onClick={onSetReady}
        >
            Ready
        </button>
    );

    return (
        <div className="flex shrink-0 flex-col items-center px-5 pt-4">
            <div className="flex flex-wrap items-center justify-center gap-4">
                {onBack ? (
                    <button type="button" className={SECONDARY_BUTTON} onClick={onBack}>
                        Back
                    </button>
                ) : showEditCharacter && (
                    <button type="button" className={SECONDARY_BUTTON} onClick={onOpenEditor}>
                        Edit Character
                    </button>
                )}
                {readyBtn}
            </div>
            {/* On its own line: beside the buttons it would push them aside whenever it came or went. */}
            {!onBack && <CharacterSelectStatus {...status} />}
        </div>
    );
}
