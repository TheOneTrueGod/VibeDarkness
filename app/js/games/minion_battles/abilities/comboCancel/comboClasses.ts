/**
 * Combo classes: which abilities may follow which in a combo chain.
 *
 * An ability's `comboClass` ("Combo A") says what kind of combo link it is; its `combosInto` ("Combos into
 * B or C") says which classes may follow it at its combo window. The window itself still comes from the
 * ability's Combo grant (`innateCombo` / research); `combosInto` only narrows who may follow. An empty
 * `combosInto` means nothing may follow, so the cast ends the chain even when research grants Combo.
 *
 * The filter rides on the existing conditional-cancel tag filter as one derived tag
 * (`comboClassFilterTag(['B', 'C'])` = `'ComboClass:B|C'`), matched by `unitAbilityHasTag` like the derived
 * `Combo` tag. So every place that already honours a tag filter (the pause check, order validation, ITS
 * preview, the ability bar) honours combo classes with no extra wiring, and it serializes as a plain string.
 */

export const COMBO_CLASSES = ['A', 'B', 'C', 'D'] as const;
export type ComboClass = (typeof COMBO_CLASSES)[number];

/** The ability fields combo classes read. */
export interface ComboClassSource {
    readonly comboClass?: ComboClass;
    readonly combosInto?: readonly ComboClass[];
}

const COMBO_CLASS_TAG_PREFIX = 'ComboClass:';

/** A derived tag-filter entry naming the combo classes it admits (see `comboClassFilterTag`). */
export type ComboClassFilterTag = `ComboClass:${string}`;

/** Tooltip colour for combo lines (the `Combo` tag's amber in `abilityTagCatalog`). */
export const COMBO_CLASS_TOOLTIP_COLOUR = '#E6A817';

/** The derived tag-filter entry that admits only abilities whose `comboClass` is one of `classes`. */
export function comboClassFilterTag(classes: readonly ComboClass[]): ComboClassFilterTag {
    return `ComboClass:${classes.join('|')}`;
}

/** The classes a `comboClassFilterTag` admits, or null when `tag` is not one. */
export function parseComboClassFilterTag(tag: string): readonly string[] | null {
    if (!tag.startsWith(COMBO_CLASS_TAG_PREFIX)) return null;
    const body = tag.slice(COMBO_CLASS_TAG_PREFIX.length);
    return body.length === 0 ? [] : body.split('|');
}

/**
 * Whether `ability` passes a combo class filter tag. Null when `tag` is not a combo class filter (the caller
 * falls back to ordinary tag matching).
 */
export function abilityMatchesComboClassTag(ability: ComboClassSource | null | undefined, tag: string): boolean | null {
    const classes = parseComboClassFilterTag(tag);
    if (classes === null) return null;
    return ability?.comboClass !== undefined && classes.includes(ability.comboClass);
}

/** "A", "B or C", "A, B or C". */
export function formatComboClassList(classes: readonly ComboClass[]): string {
    if (classes.length <= 1) return classes.join('');
    return `${classes.slice(0, -1).join(', ')} or ${classes[classes.length - 1]}`;
}

/**
 * The one tooltip line for a classed ability: "Combo A into B or C. Limit 1".
 * - `into ...` only when something may follow (`combosInto` non-empty, or omitted = "into any").
 * - `Limit N` is the Combo grant (`{Combo N}`: appearances per chain); omitted when unlimited (`null`) or when the
 *   ability has no Combo grant (`undefined`; it can still be a follow-up, but ends the chain).
 * "Combo" is its own token, so the tooltip glossary still explains it.
 */
export function comboClassTooltipLine(ability: ComboClassSource, limit: number | null | undefined): string {
    const c = COMBO_CLASS_TOOLTIP_COLOUR;
    let line = `{Combo:${c}} {${ability.comboClass ?? '?'}:${c}}`;
    const into = ability.combosInto;
    if (limit !== undefined && into === undefined) line += ` into {any:${c}}`;
    else if (limit !== undefined && into && into.length > 0) line += ` into {${formatComboClassList(into)}:${c}}`;
    if (typeof limit === 'number') line += `. Limit {${limit}:${c}}`;
    return line;
}
