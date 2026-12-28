/**
 * The row over the powers on the Prepare screen's bar, in the look of the battle's turn row: edit, equipment and
 * modifiers on the left, the hero's name, then Ready where Pass will be, and the lobby settings.
 */
import React from 'react';
import { ArrowLeft, Check } from 'lucide-react';
import { TestIds } from '../../../../../../testing/testIds';
import { PREP_ABILITY_SLOT_COUNT } from '../../../../storylines/questPrepLoadout';
import { LobbySettingsButton } from '../../../components/lobbySettings/LobbySettingsButton';
import { usePrepEquipmentContext } from './PrepEquipmentContext';
import { usePrepLoadoutContext } from './PrepLoadoutContext';

export interface PrepActionRowProps {
    ready: boolean;
    readyLoading: boolean;
    onReady: () => void;
    /** Why the modifiers keep the player from being ready, or null. */
    modifiersBlockReason: string | null;
    /** Omitted: the player can't edit the character. */
    onEditCharacter?: () => void;
    /** Omitted: there are no modifiers to edit. */
    onEditModifiers?: () => void;
    /** Set in a view opened from here (Edit Character, Edit Modifiers): Back takes the place of the other buttons. */
    onBack?: () => void;
}

/** Why Ready can't be pressed yet, or null. Shown as a notice over the bar too. */
export function useReadyBlockReason(modifiersBlockReason: string | null): string | null {
    const { abilityReady, readOnly, selectedPrimaryIds, grantedIds } = usePrepLoadoutContext();
    if (modifiersBlockReason) return modifiersBlockReason;
    if (abilityReady) return null;
    // Everything is brought, and is on its way in.
    if (readOnly) return 'Getting your abilities ready…';
    const missing = PREP_ABILITY_SLOT_COUNT - selectedPrimaryIds.filter((id) => !grantedIds.includes(id)).length;
    return `Pick ${missing} more ${missing === 1 ? 'ability' : 'abilities'} to continue`;
}

function RowButton({ title, active = false, className = '', ...rest }: { title: string; active?: boolean } & React.ButtonHTMLAttributes<HTMLButtonElement>) {
    return (
        <button
            type="button"
            title={title}
            aria-label={title}
            className={`flex h-6 flex-none cursor-pointer items-center justify-center gap-1 rounded-full border px-2.5 text-xs font-medium transition-colors ${
                active ? 'border-white bg-white/20 text-white' : 'border-gray-500/80 bg-black/40 text-gray-200 hover:border-gray-300 hover:bg-white/10 hover:text-white'
            } ${className}`}
            {...rest}
        />
    );
}

export function PrepActionRow({
    ready,
    readyLoading,
    onReady,
    modifiersBlockReason,
    onEditCharacter,
    onEditModifiers,
    onBack,
}: PrepActionRowProps) {
    const { character } = usePrepLoadoutContext();
    const { listAvailable, listOpen, setListOpen } = usePrepEquipmentContext();
    const blockReason = useReadyBlockReason(modifiersBlockReason);
    const disabled = ready || readyLoading || blockReason != null;
    const lineClass = ready ? 'border-border-custom' : blockReason ? 'border-amber-400/80' : 'border-emerald-500/80';
    return (
        <div className={`flex h-8 w-full items-center gap-1.5 border-b-2 pb-1 transition-colors ${lineClass}`}>
            {onBack ? (
                <RowButton title="Back to Prepare" onClick={onBack}>
                    <ArrowLeft size={12} strokeWidth={2.5} aria-hidden />
                    Back
                </RowButton>
            ) : (
                <>
                    {onEditCharacter && <RowButton title="Edit Character" onClick={onEditCharacter}>Edit</RowButton>}
                    {listAvailable && (
                        <RowButton
                            title="Equipment"
                            data-testid={TestIds.prepEquipmentDrawerHandle}
                            aria-expanded={listOpen}
                            active={listOpen}
                            onClick={() => setListOpen(!listOpen)}
                        >
                            Equipment
                        </RowButton>
                    )}
                    {onEditModifiers && <RowButton title="Edit Modifiers" onClick={onEditModifiers}>Modifiers</RowButton>}
                </>
            )}
            <span className="min-w-0 flex-1 truncate text-center text-sm font-bold uppercase leading-5 tracking-wide text-gray-200" title={character.name}>
                {character.name}
            </span>
            <button
                type="button"
                data-testid={TestIds.characterSelectReady}
                disabled={disabled}
                title={blockReason ?? undefined}
                onClick={onReady}
                className={`flex h-6 w-[76px] flex-none items-center justify-center gap-1 rounded-full border text-xs font-bold uppercase tracking-wide transition-colors ${
                    ready
                        ? 'cursor-default border-emerald-500/60 bg-emerald-950 text-emerald-300'
                        : disabled
                          ? 'cursor-not-allowed border-dark-600 bg-dark-800 text-gray-500'
                          : 'cursor-pointer border-primary bg-primary text-secondary hover:opacity-90'
                }`}
            >
                {ready && <Check size={12} strokeWidth={3} aria-hidden />}
                Ready
            </button>
            <LobbySettingsButton variant="icon" />
        </div>
    );
}
