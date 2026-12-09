/**
 * How a research node's tooltip shows what it changes (`ResearchAbilityPreview`):
 * - `inline` (default): one description per stat or ability, removed words in red, a white arrow, then added
 *   words in green ("Deals 2 → 3 damage").
 * - `columns`: the older Before → After columns (stat boxes and ability cards side by side).
 *
 * A per-browser setting (Debug Toggles), which a {@link ResearchPreviewStyleContext} provider can override
 * (the Storybook's `diff` control).
 */

import { createContext, useContext, useSyncExternalStore } from 'react';
import { createStoredToggle } from '../storedToggle';

export type ResearchPreviewStyle = 'inline' | 'columns';

const columnsToggle = createStoredToggle('vibedarkness.options.researchPreviewColumns', false);

export function getResearchPreviewStyle(): ResearchPreviewStyle {
    return columnsToggle.get() ? 'columns' : 'inline';
}

export function setResearchPreviewStyle(style: ResearchPreviewStyle): void {
    columnsToggle.set(style === 'columns');
}

export const subscribeResearchPreviewStyle = columnsToggle.subscribe;

/** Overrides the stored style for every preview below it. `null` (the default) uses the stored setting. */
export const ResearchPreviewStyleContext = createContext<ResearchPreviewStyle | null>(null);

/** The style a preview should draw: the nearest override, else the stored setting. */
export function useResearchPreviewStyle(): ResearchPreviewStyle {
    const override = useContext(ResearchPreviewStyleContext);
    const stored = useSyncExternalStore(subscribeResearchPreviewStyle, getResearchPreviewStyle, getResearchPreviewStyle);
    return override ?? stored;
}
