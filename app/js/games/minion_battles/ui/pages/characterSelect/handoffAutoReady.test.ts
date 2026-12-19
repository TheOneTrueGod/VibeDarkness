import { describe, expect, it } from 'vitest';
import { SPECTATOR_ID } from '../../../state';
import { handoffAllowsSkippingPrepare, isSoloHandoff, loadoutAllowsAutoReady } from './handoffAutoReady';

describe('isSoloHandoff', () => {
    it('is solo with one player and one carried character', () => {
        expect(isSoloHandoff({ p1: {} }, { p1: 'char_1' })).toBe(true);
    });

    it('is not solo when the carried selections name a party, even before others appear', () => {
        expect(isSoloHandoff({ p1: {} }, { p1: 'char_1', p2: 'char_2' })).toBe(false);
    });

    it('is not solo once a second player is in the lobby', () => {
        expect(isSoloHandoff({ p1: {}, p2: {} }, { p1: 'char_1' })).toBe(false);
    });

    it('does not count spectators as party characters', () => {
        expect(isSoloHandoff({ p1: {} }, { p1: 'char_1', p2: SPECTATOR_ID })).toBe(true);
    });
});

describe('loadoutAllowsAutoReady', () => {
    it('waits for the ability picker to report', () => {
        expect(loadoutAllowsAutoReady(true, null)).toBe(false);
        expect(loadoutAllowsAutoReady(true, false)).toBe(false);
        expect(loadoutAllowsAutoReady(true, true)).toBe(true);
    });

    it('needs no report when there is no picker', () => {
        expect(loadoutAllowsAutoReady(false, null)).toBe(true);
    });
});

describe('handoffAllowsSkippingPrepare', () => {
    it('skips Prepare when every available ability fits in the slots', () => {
        expect(handoffAllowsSkippingPrepare(true, false)).toBe(true);
    });

    it('shows Prepare when more abilities are available than slots', () => {
        expect(handoffAllowsSkippingPrepare(true, true)).toBe(false);
    });

    it('waits for the ability picker to report', () => {
        expect(handoffAllowsSkippingPrepare(true, null)).toBe(false);
    });

    it('needs no report when there is no picker', () => {
        expect(handoffAllowsSkippingPrepare(false, null)).toBe(true);
    });
});
