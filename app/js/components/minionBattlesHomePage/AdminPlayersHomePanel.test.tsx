import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it, vi } from 'vitest';
import type { AccountState } from '../../types';
import { AccountCard } from './AdminPlayersHomePanel';

const account: AccountState = {
    id: 3,
    name: 'Ada',
    role: 'user',
    fire: 0,
    water: 0,
    earth: 0,
    air: 0,
};

function renderCard(overrides: Partial<AccountState> = {}) {
    return renderToStaticMarkup(
        <AccountCard
            account={{ ...account, ...overrides }}
            onSelect={vi.fn()}
            onToggleFavorite={vi.fn()}
            now={0}
        />,
    );
}

describe('AccountCard favourite button', () => {
    it('offers a track button beside the player name when the player is not tracked', () => {
        const html = renderCard();
        expect(html.match(/<button/g)).toHaveLength(2);
        expect(html).toContain('aria-label="Track this player"');
        expect(html).toContain('aria-pressed="false"');
        expect(html).toContain('fill="none"');
        expect(html).toContain('Ada');
    });

    it('shows a filled heart that can stop tracking when the player is tracked', () => {
        const html = renderCard({ adminFavorite: true });
        expect(html).toContain('aria-label="Stop tracking this player"');
        expect(html).toContain('aria-pressed="true"');
        expect(html).toContain('fill="currentColor"');
    });
});
