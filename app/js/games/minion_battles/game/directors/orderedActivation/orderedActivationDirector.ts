/**
 * Ordered Activation director: a group of special tiles that must be woken in the right order (a rune puzzle).
 *
 * - **Answer:** at creation it rolls `length` distinct symbols from the group's tiles (`SpecialTile.symbol`) and
 *   publishes them as battle variables `${answerVariable}_0..n`, so anything else (a creature that shouts the runes)
 *   can give hints without knowing this director.
 * - **Entry:** it notes tiles as they wake, however they were woken. Tiles that wake on the same tick are noted in
 *   tile order. A noted tile that something else puts out leaves the entry.
 * - **Check:** only once `length` tiles are awake, so the answer cannot be found one tile at a time.
 * - **Right:** `solvedVariable` becomes 1, the tiles still asleep are locked, the published answer goes back to 0 and
 *   the director is finished.
 * - **Wrong:** the whole group goes out (`extinguishTile`), the entry clears, `wrongVariable` goes up by one and each
 *   tile gives a short red pulse. A hero still standing by a tile starts waking it again.
 */

import type { EngineContext } from '../../EngineContext';
import { getBattleVariable, setBattleVariable } from '../../battleVariables';
import { cellCentre } from '../../boardPieces/boardView';
import { Effect } from '../../effects/Effect';
import type { SpecialTile } from '../../specialTiles/SpecialTile';
import { extinguishTile } from '../../specialTiles/wakeSpecialTile';
import { CELL_SIZE } from '../../../terrain/TerrainGrid';
import { defineDirectorType, type DirectorContext } from '../directorTypes';
import { sequenceMatches } from './sequenceMatch';

export const ORDERED_ACTIVATION_DIRECTOR_TYPE = 'orderedActivation' as const;

export interface OrderedActivationDirectorConfig {
    type: typeof ORDERED_ACTIVATION_DIRECTOR_TYPE;
    id: string;
    /** `SpecialTile.groupId` of the tiles. Each carries a distinct `symbol` of 1 or more (0 means "no answer"). */
    tileGroup: string;
    /** How many symbols the answer has. */
    length: number;
    /** The answer is a loop: any starting point is right. Default false. */
    cyclic?: boolean;
    /** Prefix of the published answer: `${answerVariable}_0..n` hold its symbols in order, 0 once solved. */
    answerVariable: string;
    /** Set to 1 when solved. */
    solvedVariable: string;
    /** Goes up by one on each wrong answer. */
    wrongVariable?: string;
}

export interface OrderedActivationDirectorState {
    tileGroup: string;
    cyclic: boolean;
    answerVariable: string;
    solvedVariable: string;
    wrongVariable?: string;
    /** The rolled symbols, in order. */
    answer: number[];
    /** Ids of the awake tiles, in the order they woke. */
    entry: string[];
}

const WRONG_PULSE_COLORS = [0xfca5a5, 0xef4444, 0x7f1d1d] as const;
const WRONG_PULSE_SEC = 0.6;
const WRONG_PULSE_RADIUS = CELL_SIZE * 0.9;

function groupTiles(engine: EngineContext, tileGroup: string): SpecialTile[] {
    return engine.specialTiles.filter((t) => t.groupId === tileGroup && t.hp > 0);
}

/** `length` distinct symbols of the group, in a random order. Throws when the group does not have that many. */
function rollAnswer(engine: EngineContext, config: OrderedActivationDirectorConfig): number[] {
    const symbols = new Set<number>();
    for (const tile of groupTiles(engine, config.tileGroup)) {
        if (tile.symbol !== undefined && tile.symbol > 0) symbols.add(tile.symbol);
    }
    if (config.length < 1 || symbols.size < config.length) {
        throw new Error(
            `Director "${config.id}": tile group "${config.tileGroup}" has ${symbols.size} symbols, needs ${config.length}`,
        );
    }
    const pool = [...symbols];
    const answer: number[] = [];
    while (answer.length < config.length) {
        // Scale a 16-bit draw rather than take its remainder: the RNG's low bits repeat in short cycles.
        const draw = engine.generateRandomInteger(0, 0xffff);
        answer.push(...pool.splice(Math.floor((draw / 0x10000) * pool.length), 1));
    }
    return answer;
}

function publishAnswer(engine: EngineContext, answerVariable: string, symbols: readonly number[]): void {
    symbols.forEach((symbol, i) => setBattleVariable(engine, `${answerVariable}_${i}`, symbol));
}

function solve(state: OrderedActivationDirectorState, tiles: readonly SpecialTile[], ctx: DirectorContext): void {
    for (const tile of tiles) if (tile.dormant) extinguishTile(tile, true);
    publishAnswer(ctx.engine, state.answerVariable, state.answer.map(() => 0));
    setBattleVariable(ctx.engine, state.solvedVariable, 1);
}

function reset(state: OrderedActivationDirectorState, tiles: readonly SpecialTile[], ctx: DirectorContext): void {
    const { engine } = ctx;
    state.entry = [];
    for (const tile of tiles) {
        extinguishTile(tile, false);
        engine.addEffect(
            new Effect({
                ...cellCentre(tile),
                duration: WRONG_PULSE_SEC,
                effectType: 'Pulse',
                effectData: { colors: [...WRONG_PULSE_COLORS], maxRadius: WRONG_PULSE_RADIUS },
                pauseBehaviour: 'hold',
            }),
        );
    }
    if (state.wrongVariable !== undefined) {
        setBattleVariable(engine, state.wrongVariable, getBattleVariable(engine, state.wrongVariable) + 1);
    }
}

export const ORDERED_ACTIVATION_DIRECTOR = defineDirectorType<
    OrderedActivationDirectorConfig,
    OrderedActivationDirectorState
>({
    id: ORDERED_ACTIVATION_DIRECTOR_TYPE,
    create(config, ctx) {
        const answer = rollAnswer(ctx.engine, config);
        publishAnswer(ctx.engine, config.answerVariable, answer);
        return {
            tileGroup: config.tileGroup,
            cyclic: config.cyclic ?? false,
            answerVariable: config.answerVariable,
            solvedVariable: config.solvedVariable,
            ...(config.wrongVariable !== undefined ? { wrongVariable: config.wrongVariable } : {}),
            answer,
            entry: [],
        };
    },
    tick(state, ctx) {
        const tiles = groupTiles(ctx.engine, state.tileGroup);
        const awake = new Map(tiles.filter((t) => !t.dormant).map((t) => [t.id, t]));
        state.entry = state.entry.filter((id) => awake.has(id));
        for (const id of awake.keys()) if (!state.entry.includes(id)) state.entry.push(id);

        const length = state.answer.length;
        if (state.entry.length < length) return;
        // More than `length` only when several woke on this tick: the first ones in tile order count.
        const given = state.entry.slice(0, length).map((id) => awake.get(id)?.symbol ?? 0);
        if (!sequenceMatches(state.answer, given, state.cyclic)) {
            reset(state, tiles, ctx);
            return;
        }
        solve(state, tiles, ctx);
        return 'finished';
    },
    toJSON: (s) => ({
        tileGroup: s.tileGroup,
        cyclic: s.cyclic,
        answerVariable: s.answerVariable,
        solvedVariable: s.solvedVariable,
        ...(s.wrongVariable !== undefined ? { wrongVariable: s.wrongVariable } : {}),
        answer: [...s.answer],
        entry: [...s.entry],
    }),
    fromJSON: (d) => ({
        tileGroup: String(d.tileGroup),
        cyclic: d.cyclic === true,
        answerVariable: String(d.answerVariable),
        solvedVariable: String(d.solvedVariable),
        ...(typeof d.wrongVariable === 'string' ? { wrongVariable: d.wrongVariable } : {}),
        answer: [...(d.answer as number[])],
        entry: [...((d.entry as string[] | undefined) ?? [])],
    }),
});
