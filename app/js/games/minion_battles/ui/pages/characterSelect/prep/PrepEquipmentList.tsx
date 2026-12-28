import { useEffect, useMemo, useRef, useState } from 'react';
import { BowArrow, CircleDot, Search, Sword, Wrench, X, type LucideIcon } from 'lucide-react';
import { getItemDef, ITEM_ICON_URLS } from '../../../../character_defs/items';
import {
    filterItemIdsByFilters,
    filterItemIdsByName,
    type EquipmentFilterId,
} from '../../../../character_defs/items/equipmentSlots';
import { TestIds } from '../../../../../../testing/testIds';
import { PREP_EQUIPMENT_DRAG_TYPE, usePrepEquipmentContext } from './PrepEquipmentContext';
import { PrepPanel, PrepPanelHeader } from './PrepPanel';

/** Icon for each equipment filter button (order and labels come from `getEquipmentFilters`). */
const FILTER_ICONS: Record<EquipmentFilterId, LucideIcon> = {
    melee: Sword,
    ranged: BowArrow,
    utility: Wrench,
    core: CircleDot,
};

/**
 * The Prepare screen's equipment list, in Known Abilities' place while it is open: a search box, filters and the
 * player's items. Drag an item onto a slot on the bar (or a core onto the hero) to equip it. Escape closes it.
 */
export function PrepEquipmentList() {
    const searchRef = useRef<HTMLInputElement>(null);
    const { equipment, inventoryItemIds, filters: filterDefs, canEdit, saving, hasSlotFor, setDraggingItemId, setListOpen } =
        usePrepEquipmentContext();

    useEffect(() => {
        searchRef.current?.focus();
        const onKey = (e: KeyboardEvent) => {
            if (e.key === 'Escape') setListOpen(false);
        };
        window.addEventListener('keydown', onKey);
        return () => window.removeEventListener('keydown', onKey);
    }, [setListOpen]);

    const [query, setQuery] = useState('');
    const [filters, setFilters] = useState<ReadonlySet<EquipmentFilterId>>(() => new Set());
    const items = useMemo(
        () => filterItemIdsByFilters(filterItemIdsByName(inventoryItemIds, query), filters),
        [inventoryItemIds, query, filters],
    );
    const toggleFilter = (id: EquipmentFilterId) => {
        setFilters((prev) => {
            const next = new Set(prev);
            if (next.has(id)) next.delete(id);
            else next.add(id);
            return next;
        });
    };

    const filterButtons = (
        <div className="flex shrink-0 items-center gap-1" role="group" aria-label="Filter items">
            {filterDefs.map(({ id, label }) => {
                const Icon = FILTER_ICONS[id];
                const active = filters.has(id);
                return (
                    <button
                        key={id}
                        type="button"
                        title={label}
                        aria-label={label}
                        aria-pressed={active}
                        onClick={() => toggleFilter(id)}
                        className={`cursor-pointer rounded-md border p-1 transition-colors ${
                            active
                                ? 'border-primary bg-primary/20 text-white'
                                : 'border-border-custom text-muted hover:text-white'
                        }`}
                    >
                        <Icon className={id === 'core' ? 'h-3 w-3' : 'h-3.5 w-3.5'} aria-hidden />
                    </button>
                );
            })}
        </div>
    );
    const search = (
        <label className="flex min-w-0 items-center gap-1.5 rounded-md border border-border-custom bg-dark-900/60 px-2 py-1">
            <Search className="h-3.5 w-3.5 shrink-0 text-muted" aria-hidden />
            <input
                type="text"
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder="Search items"
                aria-label="Search items"
                ref={searchRef}
                className="min-w-0 flex-1 bg-transparent text-xs text-white outline-none placeholder:text-muted"
            />
        </label>
    );

    return (
        // One height, so it does not jump while the player searches.
        <PrepPanel data-testid={TestIds.prepEquipmentDrawer} className="basis-[300px]">
            <PrepPanelHeader
                title="Equipment"
                left={search}
                right={(
                    <>
                        {saving && <span>Saving…</span>}
                        {filterButtons}
                        <button
                            type="button"
                            aria-label="Close equipment"
                            onClick={() => setListOpen(false)}
                            className="cursor-pointer rounded-md p-1 text-muted transition-colors hover:text-white"
                        >
                            <X className="h-4 w-4" aria-hidden />
                        </button>
                    </>
                )}
            />
            <p className={`shrink-0 pb-2 text-center text-[11px] ${canEdit ? 'text-muted' : 'text-yellow-400/80'}`}>
                {canEdit ? 'Drag an item onto its slot on the bar.' : 'Equipment is locked during a quest.'}
            </p>
            <ul className="grid min-h-0 flex-1 grid-cols-3 content-start gap-1 overflow-y-auto">
                {items.map((itemId) => (
                    <ListItem
                        key={itemId}
                        itemId={itemId}
                        equipped={equipment.includes(itemId)}
                        noSlot={!hasSlotFor(itemId)}
                        draggable={canEdit && !equipment.includes(itemId) && hasSlotFor(itemId)}
                        onDragStart={() => setDraggingItemId(itemId)}
                        onDragEnd={() => setDraggingItemId(null)}
                    />
                ))}
                {items.length === 0 && (
                    <li className="col-span-3 py-2 text-center text-xs text-muted">No items found.</li>
                )}
            </ul>
        </PrepPanel>
    );
}

function ListItem({
    itemId,
    equipped,
    noSlot,
    draggable,
    onDragStart,
    onDragEnd,
}: {
    itemId: string;
    equipped: boolean;
    /** No visible slot accepts it (e.g. the utility slot is still locked by knowledge). */
    noSlot: boolean;
    draggable: boolean;
    onDragStart: () => void;
    onDragEnd: () => void;
}) {
    const def = getItemDef(itemId);
    const iconUrl = ITEM_ICON_URLS[itemId];
    const slotText = def?.slots.join(' / ') ?? '';

    return (
        <li
            draggable={draggable}
            onDragStart={(e) => {
                e.dataTransfer.setData(PREP_EQUIPMENT_DRAG_TYPE, itemId);
                e.dataTransfer.setData('text/plain', itemId);
                e.dataTransfer.effectAllowed = 'copy';
                onDragStart();
            }}
            onDragEnd={onDragEnd}
            title={def?.description ?? def?.name}
            className={`flex items-center gap-2 rounded-md border px-2 py-1 text-xs ${
                draggable
                    ? 'cursor-grab border-border-custom bg-surface-light text-white hover:border-primary'
                    : 'cursor-default border-border-custom/50 text-muted opacity-60'
            }`}
        >
            {iconUrl ? (
                <img src={iconUrl} alt="" className="h-6 w-6 shrink-0 object-contain" draggable={false} />
            ) : (
                <span className="h-6 w-6 shrink-0" aria-hidden />
            )}
            <span className="min-w-0 flex-1 truncate">{def?.name ?? itemId}</span>
            <span className="shrink-0 text-[10px] capitalize text-muted">{equipped ? 'Equipped' : noSlot ? 'No slot' : slotText}</span>
        </li>
    );
}
