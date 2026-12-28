/**
 * The hero on the Prepare screen's bar, in the ring the battle's bar gives them: Hunger is the lower half with its
 * number at the foot, and the core is a badge on the ring. Press the portrait to choose another character.
 */
import { ArrowLeftRight, Ham, Lock } from 'lucide-react';
import { HUNGER_ORANGE } from '../../../../../../components/ResourcePill';
import type { CampaignCharacter } from '../../../../character_defs/CampaignCharacter';
import { HUNGER_BAR_TOOLTIP } from '../../../../character_defs/hungerHealth';
import { getEquippedForSlot, getItemDef, ITEM_ICON_URLS } from '../../../../character_defs/items';
import type { VisibleEquipmentSlot } from '../../../../character_defs/items/equipmentSlots';
import { getPortrait } from '../../../../character_defs/portraits';
import type { FrameGlow } from '../../../../themes/frameGlow';
import { hungerBarFillPercent } from '../../../components/CharacterEditor/CharacterHungerBar';
import { HeroRing } from '../../../components/battleDock/HeroRing';
import { OVERHANG_BOTTOM, OVERHANG_TOP, heroTileHeight } from '../../../components/battleDock/heroTileGeometry';
import { useEquipmentDrop, usePrepEquipmentContext } from './PrepEquipmentContext';

const HUNGER_TRACK = '#3b2410';
const CORE_PX = 28;
const SWAP_PX = 22;
/** The badges sit on the ring's upper corners, clear of its centre top. */
const CORNER_DEG = 48;

/** Middle of a badge on the ring, `side` -1 left or 1 right. */
function cornerSeat(size: number, side: -1 | 1): { left: number; top: number } {
    const rad = (CORNER_DEG * Math.PI) / 180;
    const r = size / 2 - 5;
    return { left: size / 2 + side * r * Math.sin(rad), top: size / 2 - r * Math.cos(rad) };
}

function CoreBadge({ slot, size, glow, highlight }: { slot: VisibleEquipmentSlot; size: number; glow: FrameGlow; highlight: boolean }) {
    const { equipment } = usePrepEquipmentContext();
    const itemId = getEquippedForSlot(equipment, 'core');
    const iconUrl = itemId ? ITEM_ICON_URLS[itemId] : undefined;
    const name = itemId ? (getItemDef(itemId)?.name ?? itemId) : 'No core';
    const title = `Core: ${name}${slot.locked ? ' (locked)' : ''}`;
    return (
        <span
            className="absolute flex -translate-x-1/2 -translate-y-1/2 items-center justify-center rounded-full border-2"
            style={{
                ...cornerSeat(size, 1),
                width: CORE_PX,
                height: CORE_PX,
                borderColor: highlight ? '#fcd34d' : glow.edge,
                background: `radial-gradient(circle at 50% 40%, ${glow.pool}, #0b1120 85%)`,
            }}
            role="img"
            aria-label={title}
            title={title}
        >
            {iconUrl && <img src={iconUrl} alt="" className={`h-4 w-4 object-contain ${slot.locked ? 'opacity-60' : ''}`} draggable={false} />}
            {slot.locked && (
                <span className="absolute -bottom-1 -right-1 rounded-full bg-black p-0.5">
                    <Lock className="h-2.5 w-2.5 text-white" aria-hidden />
                </span>
            )}
        </span>
    );
}

export function PrepHeroTile({ character, size, core, glow, onChangeCharacter }: {
    character: CampaignCharacter;
    size: number;
    core: VisibleEquipmentSlot | null;
    glow: FrameGlow;
    onChangeCharacter: () => void;
}) {
    const portrait = getPortrait(character.portraitId);
    const name = character.name || (portrait?.name ?? 'Character');
    const hunger = Math.max(0, Math.floor(character.hunger));
    // The whole tile takes a core: the badge alone is a small target.
    const { state, dropProps } = useEquipmentDrop(core);
    return (
        <div
            data-classname="PrepHeroTile"
            className="relative shrink-0"
            style={{ width: size, height: heroTileHeight(size), paddingTop: OVERHANG_TOP }}
            {...dropProps}
        >
            <HeroRing
                size={size}
                picture={portrait?.picture}
                name={name}
                layers={[
                    { from: 0, to: 1, color: HUNGER_TRACK },
                    { from: 0, to: hungerBarFillPercent(hunger, character.maxHunger) / 100, color: HUNGER_ORANGE },
                ]}
            >
                <button
                    type="button"
                    onClick={onChangeCharacter}
                    title="Change character"
                    aria-label={`Change character (${name})`}
                    className="group absolute inset-0 cursor-pointer rounded-full"
                >
                    <span className="absolute inset-2 rounded-full transition-shadow group-hover:shadow-[inset_0_0_0_2px_rgba(255,255,255,0.8)]" />
                    <span
                        className="absolute flex -translate-x-1/2 -translate-y-1/2 items-center justify-center rounded-full border border-gray-400 bg-black text-gray-200 transition-colors group-hover:border-white group-hover:bg-gray-700 group-hover:text-white"
                        style={{ ...cornerSeat(size, -1), width: SWAP_PX, height: SWAP_PX }}
                    >
                        <ArrowLeftRight size={12} strokeWidth={2.5} aria-hidden />
                    </span>
                </button>
                {state !== 'idle' && (
                    <span
                        className={`pointer-events-none absolute -inset-0.5 rounded-full border-2 border-amber-300 ${
                            state === 'over' ? 'border-solid bg-amber-300/25' : 'border-dashed'
                        }`}
                    />
                )}
                {core && <CoreBadge slot={core} size={size} glow={glow} highlight={state !== 'idle'} />}
                <span
                    className="absolute left-1/2 flex -translate-x-1/2 items-center gap-1 whitespace-nowrap rounded-full border bg-black px-2 text-[11px] font-semibold leading-[15px] tabular-nums text-gray-100"
                    style={{ bottom: -OVERHANG_BOTTOM, borderColor: HUNGER_ORANGE }}
                    title={HUNGER_BAR_TOOLTIP}
                    aria-label={`Hunger ${hunger} of ${character.maxHunger}`}
                >
                    <Ham size={11} stroke={HUNGER_ORANGE} strokeWidth={2.5} aria-hidden />
                    {hunger}/{character.maxHunger}
                </span>
            </HeroRing>
        </div>
    );
}
