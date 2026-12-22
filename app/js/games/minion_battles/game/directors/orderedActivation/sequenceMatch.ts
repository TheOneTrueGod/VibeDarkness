/**
 * Whether `given` is the sequence `answer`. With `cyclic` the answer is a loop: any starting point is right (5273
 * accepts 2735, 7352 and 3527), but the same symbols in reverse or any other order are not.
 */
export function sequenceMatches(answer: readonly number[], given: readonly number[], cyclic: boolean): boolean {
    const n = answer.length;
    if (given.length !== n) return false;
    if (n === 0) return true;
    const starts = cyclic ? n : 1;
    for (let start = 0; start < starts; start++) {
        if (given.every((symbol, i) => symbol === answer[(start + i) % n])) return true;
    }
    return false;
}
