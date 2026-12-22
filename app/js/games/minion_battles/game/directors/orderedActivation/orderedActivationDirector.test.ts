/**
 * Ordered Activation director on a real GameEngine. Tiles are woken directly (`wakeSpecialTile`) and the director is
 * ticked by hand: how a tile wakes belongs to the special tile tests.
 */
import { describe, expect, it } from 'vitest';
import { getBattleVariable, setBattleVariable } from '../../battleVariables';
import { GameEngine } from '../../GameEngine';
import { resetGameObjectIdCounter } from '../../GameObject';
import type { SpecialTile } from '../../specialTiles/SpecialTile';
import { extinguishTile, wakeSpecialTile } from '../../specialTiles/wakeSpecialTile';
import { RUNE_STONE_TILE_DEFAULTS } from '../../../storylines/specialTileDefs';
import type { OrderedActivationDirectorConfig } from './orderedActivationDirector';
import { sequenceMatches } from './sequenceMatch';

const ID = 'puzzle';
const GROUP = 'runes';
const LENGTH = 4;
const SYMBOLS = [1, 2, 3, 4, 5, 6, 7, 8];

function addRune(engine: GameEngine, symbol: number, groupId = GROUP): void {
    engine.addSpecialTile({
        id: `${groupId}_${symbol}`,
        defId: RUNE_STONE_TILE_DEFAULTS.defId,
        col: symbol,
        row: 1,
        hp: 1,
        maxHp: 1,
        groupId,
        symbol,
    });
}

function makeEngine(seed = 7, config: Partial<OrderedActivationDirectorConfig> = {}): GameEngine {
    resetGameObjectIdCounter(1);
    const engine = new GameEngine();
    engine.prepareForNewGame({ localPlayerId: 'p1', randomSeed: seed });
    for (const symbol of SYMBOLS) addRune(engine, symbol);
    addRune(engine, 1, 'other');
    engine.directorManager.add({
        type: 'orderedActivation',
        id: ID,
        tileGroup: GROUP,
        length: LENGTH,
        cyclic: true,
        answerVariable: 'answer',
        solvedVariable: 'solved',
        wrongVariable: 'wrong',
        ...config,
    });
    return engine;
}

function saveAndRestore(engine: GameEngine): GameEngine {
    const json = JSON.parse(JSON.stringify(engine.toJSON()));
    return GameEngine.fromJSON(json, 'p1', null, { inferMissingOrderPause: false });
}

const publishedAnswer = (engine: GameEngine): number[] =>
    Array.from({ length: LENGTH }, (_, i) => getBattleVariable(engine, `answer_${i}`));
const isSolved = (engine: GameEngine): boolean => getBattleVariable(engine, 'solved') === 1;
const wrongCount = (engine: GameEngine): number => getBattleVariable(engine, 'wrong');
const tick = (engine: GameEngine): void => engine.directorManager.tick(0.1);

function rune(engine: GameEngine, symbol: number): SpecialTile {
    return engine.specialTiles.find((t) => t.groupId === GROUP && t.symbol === symbol)!;
}

function awakeSymbols(engine: GameEngine): number[] {
    return engine.specialTiles.filter((t) => t.groupId === GROUP && !t.dormant).map((t) => t.symbol!);
}

/** Wake runes one tick apart. */
function wakeInOrder(engine: GameEngine, symbols: readonly number[]): void {
    for (const symbol of symbols) {
        wakeSpecialTile(engine.eventBus, rune(engine, symbol));
        tick(engine);
    }
}

const rotated = (symbols: readonly number[], by: number): number[] => [...symbols.slice(by), ...symbols.slice(0, by)];

describe('sequenceMatches', () => {
    it('accepts every rotation of a cyclic answer, and no reversal', () => {
        const answer = [5, 2, 7, 3];
        for (let by = 0; by < answer.length; by++) {
            expect(sequenceMatches(answer, rotated(answer, by), true)).toBe(true);
            expect(sequenceMatches(answer, rotated([...answer].reverse(), by), true)).toBe(false);
        }
    });

    it('accepts only the exact order when not cyclic, and never another length', () => {
        expect(sequenceMatches([5, 2, 7, 3], [5, 2, 7, 3], false)).toBe(true);
        expect(sequenceMatches([5, 2, 7, 3], [2, 7, 3, 5], false)).toBe(false);
        expect(sequenceMatches([5, 2, 7, 3], [5, 2, 7], true)).toBe(false);
        expect(sequenceMatches([5, 2, 7, 3], [5, 2, 7, 3, 5], true)).toBe(false);
    });
});

describe('Ordered Activation director', () => {
    it('publishes distinct symbols of its group, the same for the same seed', () => {
        const answers = [1, 2, 3, 4, 5, 6, 7, 8, 9, 10].map((seed) => publishedAnswer(makeEngine(seed)));
        for (const answer of answers) {
            expect(new Set(answer).size).toBe(LENGTH);
            expect(answer.every((s) => SYMBOLS.includes(s))).toBe(true);
        }
        expect(new Set(answers.map(String)).size).toBeGreaterThan(1);
        expect(publishedAnswer(makeEngine(3))).toEqual(answers[2]);
    });

    it('rejects a group with too few symbols', () => {
        expect(() => makeEngine(1, { tileGroup: 'other' })).toThrow(/needs 4/);
    });

    it.each([0, 1, 2, 3])('is solved by the loop started at place %i', (by) => {
        const engine = makeEngine();
        const order = rotated(publishedAnswer(engine), by);
        wakeInOrder(engine, order.slice(0, 3));
        expect(isSolved(engine)).toBe(false);
        wakeInOrder(engine, order.slice(3));

        expect(isSolved(engine)).toBe(true);
        expect(wrongCount(engine)).toBe(0);
        expect(publishedAnswer(engine)).toEqual([0, 0, 0, 0]);
        expect(engine.directorManager.get(ID)!.finished).toBe(true);
        for (const symbol of SYMBOLS) {
            const used = order.includes(symbol);
            expect(rune(engine, symbol).dormant).toBe(!used);
            expect(rune(engine, symbol).activationLocked ?? false).toBe(!used);
        }
        expect(engine.specialTiles.find((t) => t.groupId === 'other')!.activationLocked).toBeUndefined();
    });

    it('puts the group out on a wrong order, and can be solved afterwards', () => {
        const engine = makeEngine();
        const answer = publishedAnswer(engine);
        wakeInOrder(engine, [...answer].reverse());

        expect(isSolved(engine)).toBe(false);
        expect(wrongCount(engine)).toBe(1);
        expect(awakeSymbols(engine)).toEqual([]);
        expect(engine.specialTiles.some((t) => t.activationLocked)).toBe(false);
        expect(engine.effects.filter((e) => e.effectType === 'Pulse')).toHaveLength(SYMBOLS.length);
        expect(publishedAnswer(engine)).toEqual(answer);

        wakeInOrder(engine, answer);
        expect(isSolved(engine)).toBe(true);
        expect(wrongCount(engine)).toBe(1);
    });

    it('says nothing about a wrong start until enough tiles are awake', () => {
        const engine = makeEngine();
        const answer = publishedAnswer(engine);
        const wrong = SYMBOLS.filter((s) => !answer.includes(s)).slice(0, 3);
        wakeInOrder(engine, wrong);
        expect(awakeSymbols(engine)).toHaveLength(3);
        expect(wrongCount(engine)).toBe(0);
    });

    it('notes tiles woken on the same tick in tile order', () => {
        // The last two runes wake together, later one first: the entry still reads in tile order.
        const solveWithTie = (seed: number): { ascending: boolean; solved: boolean } => {
            const engine = makeEngine(seed);
            const answer = publishedAnswer(engine);
            wakeInOrder(engine, answer.slice(0, 2));
            wakeSpecialTile(engine.eventBus, rune(engine, answer[3]!));
            wakeSpecialTile(engine.eventBus, rune(engine, answer[2]!));
            tick(engine);
            return { ascending: answer[2]! < answer[3]!, solved: isSolved(engine) };
        };
        const results = Array.from({ length: 20 }, (_, i) => solveWithTie(i + 1));
        for (const { ascending, solved } of results) expect(solved).toBe(ascending);
        expect(new Set(results.map((r) => r.ascending)).size).toBe(2);
    });

    it('drops a tile from the entry when something else puts it out', () => {
        const engine = makeEngine();
        const answer = publishedAnswer(engine);
        const stray = SYMBOLS.find((s) => !answer.includes(s))!;
        wakeInOrder(engine, [stray]);
        extinguishTile(rune(engine, stray), false);
        wakeInOrder(engine, answer);
        expect(isSolved(engine)).toBe(true);
    });

    it('keeps the answer and the entry through a checkpoint half way', () => {
        const engine = makeEngine();
        const answer = publishedAnswer(engine);
        // Start at the second symbol, so the order the tiles woke in matters after the restore.
        const order = rotated(answer, 1);
        wakeInOrder(engine, order.slice(0, 2));

        const right = saveAndRestore(engine);
        expect(right.directorManager.toJSON()).toEqual(engine.directorManager.toJSON());
        expect(publishedAnswer(right)).toEqual(answer);
        wakeInOrder(right, order.slice(2));
        expect(isSolved(right)).toBe(true);

        const wrong = saveAndRestore(engine);
        wakeInOrder(wrong, order.slice(2).reverse());
        expect(isSolved(wrong)).toBe(false);
        expect(wrongCount(wrong)).toBe(1);
    });

    it('stays finished after a restore', () => {
        const engine = makeEngine();
        wakeInOrder(engine, publishedAnswer(engine));
        const restored = saveAndRestore(engine);
        setBattleVariable(restored, 'solved', 0);
        tick(restored);
        expect(isSolved(restored)).toBe(false);
        expect(restored.directorManager.get(ID)!.finished).toBe(true);
    });
});
