import { describe, expect, it } from 'vitest';
import {
    BUFF_PX,
    MOVE_PILL_H_PX,
    RING_W,
    buffOverflow,
    buffSeats,
    healthShares,
    healthStretches,
    moveWidth,
} from './heroTileGeometry';

const SIZE = 96;

describe('buffSeats', () => {
    for (const maxMoves of [0, 1, 2, 3, 4]) {
        it(`keeps seats apart and clear of ${maxMoves} movement points`, () => {
            const seats = buffSeats(SIZE, maxMoves);
            expect(seats.length).toBeGreaterThan(0);
            seats.forEach((a, i) => {
                for (const b of seats.slice(i + 1)) {
                    expect(Math.hypot(a.x - b.x, a.y - b.y)).toBeGreaterThan(BUFF_PX);
                }
            });
            const pill = {
                left: SIZE / 2 - moveWidth(maxMoves) / 2,
                right: SIZE / 2 + moveWidth(maxMoves) / 2,
                top: RING_W / 2 + 1 - MOVE_PILL_H_PX / 2,
                bottom: RING_W / 2 + 1 + MOVE_PILL_H_PX / 2,
            };
            for (const seat of seats) {
                const dx = seat.x - Math.max(pill.left, Math.min(seat.x, pill.right));
                const dy = seat.y - Math.max(pill.top, Math.min(seat.y, pill.bottom));
                expect(Math.hypot(dx, dy)).toBeGreaterThanOrEqual(BUFF_PX / 2);
            }
        });
    }
});

describe('buffOverflow', () => {
    it('accounts for every buff, giving one seat to the count when they do not fit', () => {
        for (let count = 0; count <= 12; count++) {
            const { shown, hidden } = buffOverflow(count, 6);
            expect(shown + hidden).toBe(count);
            expect(shown + (hidden > 0 ? 1 : 0)).toBeLessThanOrEqual(6);
        }
        expect(buffOverflow(6, 6)).toEqual({ shown: 6, hidden: 0 });
        expect(buffOverflow(7, 6)).toEqual({ shown: 5, hidden: 2 });
    });
});

describe('healthShares', () => {
    it('never lets health or shield run past the injury', () => {
        for (const hp of [0, 30, 100, 140]) {
            for (const injury of [0, 40, 100, 130]) {
                const s = healthShares({ hp, maxHp: 100, injury, shieldHp: 60 });
                expect(s.health + s.injury).toBeLessThanOrEqual(1);
                expect(s.shield + s.injury).toBeLessThanOrEqual(1);
            }
        }
    });

    it('draws nothing for a hero with no max health', () => {
        expect(healthShares({ hp: 5, maxHp: 0, injury: 5, shieldHp: 5 })).toEqual({ health: 0, shield: 0, injury: 0 });
    });
});

describe('healthStretches', () => {
    it('cuts a stretch into segments that stay inside it', () => {
        const stretches = healthStretches(0, 0.6);
        expect(stretches).toHaveLength(3);
        for (const s of stretches) {
            expect(s.from).toBeGreaterThanOrEqual(0);
            expect(s.to).toBeLessThanOrEqual(0.6);
        }
        expect(healthStretches(0, 0)).toEqual([]);
    });
});
