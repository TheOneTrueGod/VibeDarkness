import { formatTooltipNumber } from '../tooltipTokens';
import { BLEED_STACKS_PER_DAMAGE } from '../../buffs/BleedBuff';
import { BLEED_TICKS_PER_ROUND } from '../../game/dotTick';
import { BRIGHT_DURATION_ROUNDS, getBrightDef, spawnBrightLight, type EngineWithLight } from '../brightKeyword';
import { devourLightKeyword } from './devourLightKeyword';
import { rendKeyword } from './rendKeyword';
import { packKeyword } from './packKeyword';
import { pierceKeyword } from './pierceKeyword';
import { CONDUCTIVE_MARK_DEF } from '../../buffs/marks/conductiveMark';
import { GUARD_SHIELD_FLOOR, GUARD_SHIELD_MAX_HITS } from '../../card_defs/07_command_core/0712_Guard/guardConstants';
import { BLOOD_PACT_HP_COST } from '../../card_defs/03_blood_mage/0305_BloodPact/0305Constants';
import type { AbilityKeywordUse, KeywordDef, KeywordId, KeywordResolve } from './keywordTypes';
import { listCharacterKeywords } from '../../research/characterKeywords';

const registry = new Map<KeywordId, KeywordDef>();

export function registerKeyword(def: KeywordDef): void {
    registry.set(def.id, def);
}

/**
 * Attach a cast-time `resolve` to an already-registered keyword. Lets a keyword whose def must stay
 * import-light (loaded by tooltip UI) get its runtime behaviour from a separate runtime module
 * (e.g. `rendRuntime.ts`) without the def importing it.
 */
export function registerKeywordResolver(id: KeywordId, resolve: KeywordResolve): void {
    const def = registry.get(id);
    if (!def) throw new Error(`Unknown keyword: ${id}`);
    registry.set(id, { ...def, resolve });
}

export function getKeyword(id: KeywordId): KeywordDef | undefined {
    return registry.get(id);
}

/** Tooltip text for a keyword use, without braces (e.g. `Bright 3`). Throws for unknown ids. */
export function formatKeywordText(id: KeywordId, n: number): string {
    const def = registry.get(id);
    if (!def) throw new Error(`Unknown keyword: ${id}`);
    return def.formatTooltip(n);
}

/** Reminder card for a described keyword shown in a tooltip. */
export interface KeywordGlossaryEntry {
    /** Keyword text as shown, e.g. `Rend 2`. */
    title: string;
    /** Legacy-encoded reminder text, e.g. `Deals {2} damage to nearby bleeding enemies.` */
    description: string;
}

/**
 * Glossary term (a status or mechanic, e.g. Bleed) shown as a reminder card when a tooltip
 * highlights one of its `matches` (case-insensitive, e.g. `{Bleed}` or `{bleeding}`), alone or
 * followed by a number (`{Bleed 3}`, `{Stun 2}`).
 */
export interface GlossaryTermDef {
    title: string;
    matches: readonly string[];
    /** Legacy-encoded reminder text. */
    description: string;
}

const glossaryTerms: GlossaryTermDef[] = [];

export function registerGlossaryTerm(def: GlossaryTermDef): void {
    glossaryTerms.push(def);
}

/**
 * Reminder entries for described keywords and glossary terms that appear in a tooltip.
 * `keywordTexts` are the tooltip's dynamic segment texts (e.g. `Rend 2`, `Bleed`); each one found
 * yields one entry, in first-seen order without duplicates.
 */
export function keywordGlossaryEntries(keywordTexts: readonly string[]): KeywordGlossaryEntry[] {
    const entries: KeywordGlossaryEntry[] = [];
    const seen = new Set<string>();
    for (const text of keywordTexts) {
        const lower = text.trim().toLowerCase();
        // `Stun 2` and `Echo 2` both match on the leading word.
        const word = lower.replace(/\s+[\d./]+$/, '').replace(/:.*$/, '');
        for (const term of glossaryTerms) {
            if (seen.has(term.title) || !term.matches.some((m) => m.toLowerCase() === word)) continue;
            seen.add(term.title);
            entries.push({ title: term.title, description: term.description });
        }
        for (const def of registry.values()) {
            if (!def.describe) continue;
            if (def.inlineForms?.includes(lower)) {
                if (seen.has(def.displayName)) continue;
                seen.add(def.displayName);
                entries.push({ title: def.displayName, description: def.describe(1) });
                continue;
            }
            const prefix = `${def.displayName} `;
            if (!text.startsWith(prefix)) continue;
            const n = Number(text.slice(prefix.length));
            if (!Number.isFinite(n) || seen.has(text)) continue;
            seen.add(text);
            entries.push({ title: text, description: def.describe(n) });
        }
    }
    return entries;
}

/** One row of the Ideas Glossary: a glossary term, or a described keyword shown at `n` = 1. */
export interface GlossaryListEntry extends KeywordGlossaryEntry {
    kind: 'term' | 'keyword';
}

/**
 * Every glossary term (`registerGlossaryTerm`) and every keyword with `describe` (its reminder at `n` = 1,
 * titled with the bare display name), sorted by title. Read-only; feeds the Ideas Glossary sub-tab.
 */
export function listGlossaryEntries(): GlossaryListEntry[] {
    const entries: GlossaryListEntry[] = glossaryTerms.map((t) => ({ kind: 'term', title: t.title, description: t.description }));
    for (const def of registry.values()) {
        if (!def.describe) continue;
        entries.push({ kind: 'keyword', title: def.displayName, description: def.describe(1) });
    }
    return entries.sort((a, b) => a.title.localeCompare(b.title));
}

/** Legacy-encoded tooltip line for a keyword use (e.g. `{Bright 3}`). */
export function formatKeywordLine(use: Pick<AbilityKeywordUse, 'keyword' | 'n'>): string {
    return `{${formatKeywordText(use.keyword, use.n)}}`;
}

registerKeyword({
    id: 'bright',
    displayName: 'Bright',
    formatTooltip: (n) => `Bright ${n}`,
    describe: (n) => {
        const brightness = getBrightDef(n)?.lightAmount ?? n;
        const half = BRIGHT_DURATION_ROUNDS / 2;
        const unit = half === 1 ? 'round' : 'rounds';
        return `Creates a light of brightness {${brightness}} here. It stays at full strength for {${half}} ${unit}, then fades out over {${half}} more ${unit}.`;
    },
    resolve: (ctx, n) => {
        spawnBrightLight(ctx.engine as EngineWithLight, ctx.caster.x, ctx.caster.y, n, undefined, {
            unitId: ctx.caster.id,
            abilityId: ctx.abilityId,
            teamId: ctx.caster.teamId,
        });
        return { triggered: true };
    },
});

/**
 * `{Bright X}`: a Bright whose magnitude the ability decides at cast time. One plain reminder card stands
 * in for every Bright N it could make.
 */
registerGlossaryTerm({
    title: 'Bright X',
    matches: ['bright x'],
    description: 'Creates a light on the ground. It stays at full strength for a while, then fades out.',
});

/**
 * `{Dodge}` / `{Dodging}`: the move is an iFrame dash. Abilities get it from an `'iframe'`-tagged timing
 * interval (`unitHasIFrames`), so the copy and the rule share one name.
 */
registerGlossaryTerm({
    title: 'Dodge',
    matches: ['dodge', 'dodging'],
    description: 'Attacks cannot hit you while you move.',
});

/**
 * `{Tracking}`: the windup keeps aiming at its target. Abilities get it from a `'tracking'`-tagged timing
 * interval (`AbilityStatic.onTrackingTick`), drawn orange on the battle timeline.
 */
registerGlossaryTerm({
    title: 'Tracking',
    matches: ['tracking'],
    description: 'Keeps turning to follow its target while the timeline is orange, then its aim holds.',
});

/** `{Grab}`: the grab CC (`crowdControl/grab/`). */
registerGlossaryTerm({
    title: 'Grab',
    matches: ['grab', 'grabs', 'grabbed'],
    description: 'Holds the target in place until released. Goes through blocks.',
});

/**
 * Knockback and Pull are the same forced-movement mechanic (tiered by `crowdControl/knockbackKeywords.ts`)
 * in opposite directions, so both are built from one factory and cannot drift apart.
 */
function forcedMovementKeyword(
    id: 'knockback' | 'pull',
    displayName: string,
    describeText: string,
    inlineForms: readonly string[],
): KeywordDef {
    return {
        id,
        displayName,
        formatTooltip: (n) => `${displayName} ${formatTooltipNumber(n)}`,
        describe: () => describeText,
        inlineForms,
    };
}

/** `verb`, `verbs`, `verbed`, `verbing` + `back`/`in`, plain and with `them`/`it` (e.g. `knock them back`). */
function forcedMovementInlineForms(forms: readonly string[], particle: string): string[] {
    return forms.flatMap((verb) => [`${verb} ${particle}`, `${verb} them ${particle}`, `${verb} it ${particle}`]);
}

registerKeyword(forcedMovementKeyword(
    'knockback',
    'Knockback',
    'Pushes the target away and interrupts it.',
    forcedMovementInlineForms(['knock', 'knocks', 'knocked', 'knocking'], 'back'),
));
registerKeyword(forcedMovementKeyword(
    'pull',
    'Pull',
    'Pulls the target toward the source and interrupts it.',
    forcedMovementInlineForms(['pull', 'pulls', 'pulled', 'pulling'], 'in'),
));

registerKeyword(devourLightKeyword);
registerKeyword(rendKeyword);
registerKeyword(packKeyword);
registerKeyword(pierceKeyword);

registerGlossaryTerm({
    title: 'Bleed',
    matches: ['bleed', 'bleeding'],
    description: `Deals {1} damage per {${BLEED_STACKS_PER_DAMAGE}} stacks every {1/${BLEED_TICKS_PER_ROUND}} round.`,
});

registerGlossaryTerm({
    title: CONDUCTIVE_MARK_DEF.name,
    matches: ['conductive'],
    description: CONDUCTIVE_MARK_DEF.description,
});

registerGlossaryTerm({
    title: 'Echo',
    matches: ['echo'],
    description: 'This also happens at that many of your closest dropped weapons, using up some of their durability. A weapon with none left is destroyed.',
});

registerGlossaryTerm({
    title: 'Entombed',
    matches: ['entombed'],
    description: 'Allows the ability to be used while encased in rock.',
});

/**
 * `{Swift}`: the caster keeps full walking speed during the windup. Abilities get it from
 * `windupMovement: 'swift'` (`windupMovement.ts`), appended by `getDerivedAbilityTooltipLines`.
 */
registerGlossaryTerm({
    title: 'Swift',
    matches: ['swift'],
    description: 'You can move at full speed while you prepare this.',
});

/**
 * `{Darkness N}`: a tile that dims the light passing into it (`engine.addTileDarkness`). The trailing number
 * is stripped before matching, so every `{Darkness N}` shows this one card.
 */
registerGlossaryTerm({
    title: 'Darkness',
    matches: ['darkness'],
    description: 'Light entering this tile is that much dimmer.',
});

registerGlossaryTerm({
    title: 'Combo',
    matches: ['combo'],
    description:
        'At the start of its cooldown, use this or another ability instead of waiting. A number (or "Limit") is how many times this ability can appear in one chain and keep it going. "Combo A into B or C": this ability is class A, and only class B or C abilities may follow it.',
});

/** `{Brambles}`: Bramble Patch's thorn tiles (`bramble_slow`, `card_defs/07_command_core/0706_BramblePatch`). */
registerGlossaryTerm({
    title: 'Brambles',
    matches: ['brambles', 'bramble'],
    description: 'Slows movement and pricks shadow creatures until it wears out.',
});

/** `{Guard Shield}`: Guard's refilling shield (`buffs/guardShield.ts`). */
registerGlossaryTerm({
    title: 'Guard Shield',
    matches: ['guard shield'],
    description: `Shield that refills to {*${GUARD_SHIELD_FLOOR}} after every hit, for up to {${GUARD_SHIELD_MAX_HITS}} hits`,
});

registerGlossaryTerm({
    title: 'Constant Shield',
    matches: ['constant shield'],
    description: 'Shield that refills to its value after every hit, so each hit is reduced by that much. It ends when its time runs out, or after its hit limit',
});

registerGlossaryTerm({
    title: 'Stun',
    matches: ['stun', 'stuns', 'stunned'],
    description: 'Cannot move or act for that many seconds.',
});

/** `{Stagger}` / `{Stagger 0.5}`: weak stun (`crowdControl/tryApplyStagger.ts`). The trailing number is stripped before matching. */
registerGlossaryTerm({
    title: 'Stagger',
    matches: ['stagger', 'staggers', 'staggered'],
    description: 'Briefly stops the target from moving or acting. Armour absorbs it without spending a charge.',
});

/** `{Gust}`: clears harmful ground and air effects (`ClearHostileTerrain`). */
registerGlossaryTerm({
    title: 'Gust',
    matches: ['gust'],
    description: 'Destroys harmful ground and air effects in the area.',
});

/** `{Blood Shield}`: Blood Mend's fading shield. */
registerGlossaryTerm({
    title: 'Blood Shield',
    matches: ['blood shield'],
    description: 'Fades over time, and half of the shield lost this way is healed.',
});

/** `{Floor at 1}`: Blood Mend's HP-cost gate. The trailing number is stripped, so the match is `floor at`. */
registerGlossaryTerm({
    title: 'Floor at 1',
    matches: ['floor at'],
    description: 'This HP cost cannot drop you below 1 HP.',
});

/** `{Pact}`: Blood Pact's redirect. The HP drain number is this card's cost. */
registerGlossaryTerm({
    title: 'Pact',
    matches: ['pact'],
    description: `Shields soak half of the life taken through the link. The link costs {${BLOOD_PACT_HP_COST}} HP, lost evenly over its duration.`,
});

/** Character keywords (`research/characterKeywords.ts`, e.g. `{Lanternite Affinity}`) get a reminder card. */
for (const def of listCharacterKeywords()) {
    registerGlossaryTerm({ title: def.displayName, matches: [def.displayName], description: def.reminder });
}
