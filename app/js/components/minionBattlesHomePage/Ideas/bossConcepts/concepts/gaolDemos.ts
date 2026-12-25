/** Playable sketches of the Jailor's abilities. */
import { TerrainType } from '../../../../../games/minion_battles/terrain/TerrainType';
import { UNIT_SPRITE_URLS } from '../../../../../games/minion_battles/game/units/unit_defs/unitSprites';
import { CONCEPT_SPRITES } from '../conceptSprites';
import { DemoWorld, TILE, tile, type DemoDef, type DemoFoe, type DemoHero } from '../demo/demoWorld';
import type { Painter } from '../demo/painter';
import { clamp, dist, nearestOnSegment, type Vec } from '../demo/shapes';
import { own, paint, room } from '../demo/rooms';

/** Three tiles of chain, for one round. */
const LEASH = 3 * TILE;
const ROUND = 10;
const IRON = '#ffb44d';

function floor(cols: number, rows: number) {
    return own(paint(room(cols, rows), [1, Math.floor(rows / 2) - 1, cols - 2, 2, TerrainType.Dirt]));
}

/** A leash drawn as its limit, its chain (straight when pulled, bowed when slack) and a pie for the time left. */
function paintLeash(p: Painter, hero: DemoHero, anchor: Vec, length: number, share: number): void {
    const pull = clamp(dist(hero, anchor) / length, 0, 1);
    p.limit(anchor, length, IRON, { fill: 0.07, alpha: 0.9 });
    p.disc(anchor, 9, '#3b3f46', '#c4cad4');
    p.chain(anchor, hero, { sag: (1 - pull) * 26 });
    p.clock({ x: anchor.x, y: anchor.y - 24 }, 9, share, IRON);
}

class LeashDemo extends DemoWorld {
    private readonly jailor: DemoFoe;
    private stake: DemoFoe | null = null;
    private chainLeft = 0;

    constructor() {
        super(floor(18, 12));
        this.jailor = this.addFoe(tile(13, 5), CONCEPT_SPRITES.jailor, { name: 'The Jailor', r: 30, maxHp: 210, speed: 30 });
        this.addHero(tile(5, 5), 'warrior');
        this.addHero(tile(10, 9), 'ranger', { goal: tile(9, 9) });
        this.every(1, 14, (n) => this.shackle(n === 1));
    }

    private shackle(breakable: boolean): void {
        const { hero } = this;
        this.status = 'He slams the chain down';
        this.strike({ kind: 'circle', x: hero.x, y: hero.y, r: 26 }, 0.7, {
            damage: 0,
            color: IRON,
            track: (s) => Object.assign(s.shape, { x: hero.x, y: hero.y }),
            onLand: () => {
                hero.leash = { x: hero.x, y: hero.y, length: LEASH };
                hero.goal = { x: hero.x, y: hero.y };
                this.chainLeft = ROUND;
                this.status = 'Shackled: three tiles of chain, for one round';
                this.ring(hero, LEASH, IRON);
                this.stake = this.addFoe(hero, CONCEPT_SPRITES.stake, { r: 13, maxHp: 12, ring: '#c4cad4', ghost: true, showBar: breakable });
                this.attacks();
                if (breakable) this.after(1.5, () => (this.status = 'An ally can break the stake'));
            },
        });
    }

    /** Each one covers part of the circle, never all of it. */
    private attacks(): void {
        const { jailor, hero } = this;
        const at = () => hero.leash ?? hero;
        this.after(0.8, () => this.strike({ kind: 'circle', x: hero.x, y: hero.y, r: 66 }, 1.3));
        this.after(2.9, () => {
            const a = Math.atan2(at().y - jailor.y, at().x - jailor.x);
            this.strike({ kind: 'lane', x0: jailor.x, y0: jailor.y, x1: jailor.x + Math.cos(a) * 520, y1: jailor.y + Math.sin(a) * 520, w: 96 }, 1.4);
        });
        this.after(5, () => this.strike({ kind: 'ring', x: at().x, y: at().y, r0: 62, r1: LEASH + 30 }, 1.5));
        this.after(7.2, () => {
            const { x, y } = at();
            for (const dy of [-74, 74]) this.strike({ kind: 'lane', x0: x - 190, y0: y + dy, x1: x + 190, y1: y + dy, w: 88 }, 1.5);
        });
    }

    private release(text: string): void {
        this.hero.leash = null;
        this.chainLeft = 0;
        if (this.stake) {
            this.burst(this.stake, '#c4cad4', 46);
            this.removeFoe(this.stake);
            this.stake = null;
        }
        this.status = text;
        this.hero.goal = tile(5, 5);
    }

    override update(dt: number): void {
        if (this.chainLeft > 0) {
            this.chainLeft -= dt;
            if (this.stake && this.stake.hp <= 0) this.release('The stake breaks: free early');
            else if (this.chainLeft <= 0) this.release('The chain wears off');
        }
        const near = this.hero.leash ?? tile(9, 5);
        if (dist(this.jailor, near) > 190) this.moveFoe(this.jailor, near, this.jailor.speed, dt);
        const breaking = this.stake?.showBar && this.chainLeft < 8.5;
        this.fireAt(this.heroes[1], breaking && this.stake ? this.stake : this.jailor, dt, { every: 1.1 });
        this.fireAt(this.hero, this.jailor, dt, { every: 1.6 });
    }

    override paintUnder(p: Painter): void {
        const { hero } = this;
        if (hero.leash) paintLeash(p, hero, hero.leash, hero.leash.length, this.chainLeft / ROUND);
    }
}

class ClotheslineDemo extends DemoWorld {
    private readonly jailor: DemoFoe;
    private readonly anchor = tile(9, 6);
    private charge: { from: Vec; to: Vec } | null = null;
    private running = false;
    private downFor = 0;
    /** Walking to the end of the hall for the next charge. */
    private back = false;

    constructor() {
        super(floor(18, 12));
        this.jailor = this.addFoe(tile(2, 5), CONCEPT_SPRITES.jailor, { name: 'The Jailor', r: 30, maxHp: 210 });
        this.addHero({ x: this.anchor.x, y: this.anchor.y + 30 }, 'warrior', { leash: { ...this.anchor, length: LEASH }, goal: this.anchor, brave: true });
        this.addHero(tile(15, 4), 'ranger', { goal: tile(15, 4) });
        this.every(1, 10, (n) => this.aim(n % 2 === 0));
    }

    /** He charges the free hero. The chained one picks the far side of his path, so the chain lies across it. */
    private aim(leftToRight: boolean): void {
        const y = this.anchor.y - 58;
        const from = { x: this.jailor.x, y: this.jailor.y };
        const to = { x: leftToRight ? 16 * TILE : 2 * TILE, y };
        this.charge = { from, to };
        this.status = 'He is about to charge your friend';
        this.hero.goal = { x: this.anchor.x, y: this.anchor.y - LEASH + 4 };
        this.strike({ kind: 'lane', x0: from.x, y0: from.y, x1: to.x, y1: to.y, w: 60 }, 2.2, {
            quiet: true,
            active: 0.05,
            damage: 0,
            onLand: () => (this.running = true),
        });
        this.heroes[1].goal = { x: leftToRight ? 15.5 * TILE : 2.5 * TILE, y: y + 110 };
    }

    override update(dt: number): void {
        const { jailor, hero, charge } = this;
        if (this.downFor > 0) {
            this.downFor -= dt;
            if (this.downFor <= 0) {
                this.status = 'He gets up and goes to line up again';
                this.hero.goal = this.anchor;
                this.back = true;
            }
        } else if (this.back && charge) {
            if (this.moveFoe(jailor, charge.to, 150, dt)) this.back = false;
        } else if (this.running && charge) {
            const arrived = this.moveFoe(jailor, charge.to, 330, dt);
            const pull = dist(hero, this.anchor) / LEASH;
            const cross = nearestOnSegment(jailor.x, jailor.y, this.anchor.x, this.anchor.y, hero.x, hero.y);
            const crossing = dist(cross, jailor) < 14 && dist(cross, this.anchor) > 12 && dist(cross, hero) > 12;
            if (crossing && pull > 0.85) {
                this.running = false;
                this.downFor = 4;
                this.status = 'Tripped by a tight chain: he takes double damage';
                this.say(jailor, 'TRIPPED', '#ffe08a', 24, 1.6);
                this.burst(jailor, IRON, 80, 18);
                this.hurtFoe(jailor, 25, '');
            } else if (arrived) {
                this.running = false;
                this.status = 'He missed. Next time, pull the chain tight across his path';
                this.ring(jailor, 70, '#ff4d3d');
            }
            if (dist(this.heroes[1], jailor) < 46) this.heroes[1].goal = { x: this.heroes[1].x, y: jailor.y + 130 };
        }
        const open = this.downFor > 0;
        for (const h of this.heroes) this.fireAt(h, jailor, dt, { every: open ? 0.6 : 1.8, damage: open ? 6 : 3 });
    }

    override paintUnder(p: Painter): void {
        paintLeash(p, this.hero, this.anchor, LEASH, 0.7);
        if (dist(this.hero, this.anchor) > LEASH * 0.85) p.line(this.anchor, this.hero, 'rgba(255,224,138,0.55)', 12);
    }

    override paintOver(p: Painter): void {
        if (this.downFor <= 0) return;
        for (let i = 0; i < 3; i++) {
            const a = this.time * 4 + (i * Math.PI * 2) / 3;
            p.disc({ x: this.jailor.x + Math.cos(a) * 24, y: this.jailor.y - 40 + Math.sin(a) * 7 }, 4, '#ffe08a');
        }
    }
}

class LockdownDemo extends DemoWorld {
    private readonly centre = tile(8, 6);
    private readonly jailor: DemoFoe;
    /** Bar lines run out from the middle at these angles. */
    private readonly spokes = [-Math.PI / 2, Math.PI / 6, (5 * Math.PI) / 6];
    private raised = 0;
    private safe = 0;
    private warned = false;

    constructor() {
        super(own(room(17, 13)));
        this.centre = tile(8, 6);
        this.jailor = this.addFoe(this.centre, CONCEPT_SPRITES.jailor, { name: 'The Jailor', r: 30, maxHp: 210 });
        this.addHero(tile(4, 8), 'warrior');
        this.addHero(tile(12, 8), 'ranger');
        this.hazards.push((x, y) => (this.warned && this.raised === 0 ? 0 : this.raised > 0 ? 12 - this.barGap(x, y) : 0));
        this.every(1, 10, (n) => this.lockdown([1, 2, 0][n % 3]));
    }

    /** The middle of a wedge between two bar lines. */
    private wedge(i: number): { angle: number; at: Vec } {
        const angle = this.spokes[i] + Math.PI / 3;
        return { angle, at: { x: this.centre.x + Math.cos(angle) * 155, y: this.centre.y + Math.sin(angle) * 145 } };
    }

    private lockdown(safe: number): void {
        this.safe = safe;
        this.warned = true;
        this.status = 'The bell tolls. Two lamps go red, one stays green';
        this.heroes.forEach((h, i) => {
            const { at, angle } = this.wedge(safe);
            h.goal = { x: at.x + Math.cos(angle + Math.PI / 2) * (i ? 34 : -34), y: at.y + Math.sin(angle + Math.PI / 2) * (i ? 34 : -34) };
        });
        this.after(3.6, () => {
            this.raised = 1;
            this.warned = false;
            this.status = 'Bars. You stay where you chose to stand';
            this.burst(this.centre, '#c4cad4', 60);
        });
        [0, 1, 2]
            .filter((i) => i !== safe)
            .forEach((i, k) =>
                this.after(4 + k * 1.1, () =>
                    this.strike({ kind: 'cone', x: this.centre.x, y: this.centre.y, angle: this.wedge(i).angle, half: Math.PI / 3 - 0.03, range: 330 }, 1.2),
                ),
            );
        this.after(7.6, () => {
            this.raised = 0;
            this.status = 'The bars drop';
        });
    }

    private barGap(x: number, y: number): number {
        let best = Infinity;
        for (const a of this.spokes) {
            const p = nearestOnSegment(x, y, this.centre.x, this.centre.y, this.centre.x + Math.cos(a) * 420, this.centre.y + Math.sin(a) * 420);
            best = Math.min(best, Math.hypot(p.x - x, p.y - y));
        }
        return best;
    }

    override extraBlocked(x: number, y: number, body: number): boolean {
        return this.raised > 0 && this.barGap(x, y) < body + 3;
    }

    override update(dt: number): void {
        for (const h of this.heroes) this.fireAt(h, this.jailor, dt);
    }

    override paintUnder(p: Painter): void {
        for (const a of this.spokes) {
            const end = { x: this.centre.x + Math.cos(a) * 420, y: this.centre.y + Math.sin(a) * 420 };
            if (this.raised > 0) {
                for (let d = 40; d < 420; d += 13) {
                    p.disc({ x: this.centre.x + Math.cos(a) * d, y: this.centre.y + Math.sin(a) * d }, 4.4, '#aab2bf', '#15181e', 1.5);
                }
            } else {
                p.line(this.centre, end, this.warned ? 'rgba(255,180,77,0.9)' : 'rgba(200,206,216,0.35)', this.warned ? 5 : 3, [10, 9]);
            }
        }
        if (!this.warned && this.raised === 0) return;
        [0, 1, 2].forEach((i) => {
            const { angle } = this.wedge(i);
            const at = { x: this.centre.x + Math.cos(angle) * 215, y: this.centre.y + Math.sin(angle) * 205 };
            const color = i === this.safe ? '#4ade80' : '#ff4d3d';
            p.disc(at, 22, `${color}44`);
            p.disc(at, 10, color, '#111');
        });
    }
}

class ReelDemo extends DemoWorld {
    private readonly jailor: DemoFoe;
    private readonly lengths = [260, 260];
    private reeling = false;
    private readonly pillars = [tile(5, 3), tile(5, 9), tile(13, 3), tile(13, 9)];

    constructor() {
        super(own(paint(room(19, 13), [5, 3, 1, 1, TerrainType.Rock], [5, 9, 1, 1, TerrainType.Rock], [13, 3, 1, 1, TerrainType.Rock], [13, 9, 1, 1, TerrainType.Rock])));
        this.jailor = this.addFoe(tile(9, 6), CONCEPT_SPRITES.jailor, { name: 'The Jailor', r: 30, maxHp: 210, hp: 62 });
        this.addHero(tile(6, 6), 'warrior', { goal: tile(4, 2) });
        this.addHero(tile(12, 7), 'ranger', { goal: tile(12, 9) });
        for (const [i, h] of this.heroes.entries()) h.leash = { x: this.jailor.x, y: this.jailor.y, length: this.lengths[i] };
        this.every(1.6, 9, () => this.reel());
    }

    /** The chain has caught on a pillar, so it cannot be pulled in. */
    private caught(h: DemoHero): Vec | null {
        for (const pillar of this.pillars) {
            const p = nearestOnSegment(pillar.x, pillar.y, this.jailor.x, this.jailor.y, h.x, h.y);
            if (dist(p, pillar) < 19 && dist(h, this.jailor) > dist(pillar, this.jailor)) return pillar;
        }
        return null;
    }

    private reel(): void {
        this.reeling = true;
        this.status = 'He reels everyone in. Put a pillar between you and him';
        this.after(3.4, () => {
            this.strike({ kind: 'circle', x: this.jailor.x, y: this.jailor.y, r: 140 }, 1.7, {
                onLand: () => {
                    this.status = 'The chains go slack again';
                    this.burst(this.jailor, IRON, 140, 22);
                },
            });
            this.reeling = false;
            this.lengths.fill(260);
        });
    }

    override update(dt: number): void {
        this.heroes.forEach((h, i) => {
            const snag = this.caught(h);
            if (this.reeling && !snag) this.lengths[i] = Math.max(92, this.lengths[i] - 62 * dt);
            if (h.leash) {
                h.leash.x = this.jailor.x;
                h.leash.y = this.jailor.y;
                h.leash.length = this.lengths[i];
            }
            this.fireAt(h, this.jailor, dt, { every: 1.5, damage: 1 });
        });
    }

    override paintUnder(p: Painter): void {
        this.heroes.forEach((h, i) => {
            const snag = this.caught(h);
            const pull = clamp(dist(h, this.jailor) / this.lengths[i], 0, 1);
            p.limit(this.jailor, this.lengths[i], snag ? '#4ade80' : IRON, { alpha: 0.5 });
            p.chain(this.jailor, h, { sag: snag ? 0 : (1 - pull) * 30 });
        });
    }

    override paintOver(p: Painter): void {
        for (const h of this.heroes) {
            const snag = this.caught(h);
            if (snag) p.text(snag.x, snag.y - 30, 'Caught', { size: 14, color: '#86efac' });
        }
    }
}

class SentenceDemo extends DemoWorld {
    /** The cell where time crawls, in px. */
    private readonly cell = { x: 6 * TILE, y: 3 * TILE, w: 6 * TILE, h: 6 * TILE };
    private readonly jailor: DemoFoe;
    private readonly slowed = new Set<object>();
    private static readonly SLOW = 0.35;
    /** Each wall of shots and the middle of its gap, so the heroes can read it as early as a player would. */
    private readonly volleys: { x: number; gap: number }[] = [];

    constructor() {
        super(own(paint(room(19, 12), [6, 2, 6, 1, TerrainType.Brick], [6, 9, 6, 1, TerrainType.Brick])));
        this.jailor = this.addFoe(tile(16, 5), CONCEPT_SPRITES.jailor, { name: 'The Jailor', r: 30, maxHp: 210 });
        this.addHero({ x: this.cell.x + 80, y: this.cell.y + 120 }, 'warrior', { goal: { x: this.cell.x + 80, y: this.cell.y + 120 } });
        this.addHero(tile(3, 7), 'ranger', { goal: tile(3, 6) });
        this.status = 'Inside the cell, time runs at a third of its speed';
        // Shots change speed at the cell's edges, which heroes must see coming.
        this.hazards.push((x, y, ahead) => {
            let worst = 0;
            for (const v of this.volleys) {
                const near = 36 - Math.abs(this.volleyAt(v.x, ahead) - x);
                if (near > 0) worst = Math.max(worst, Math.min(near, Math.abs(y - v.gap) - 26));
            }
            return worst;
        });
        this.every(1, 3.1, (n) => {
            const y = (n % 2 ? 3.8 : 3.3) * TILE;
            // One row at a time: a hero slowed by the cell has to be able to walk to the next gap.
            const gap = [1, 2, 3, 2, 1, 0][n % 6];
            this.volleys.push({ x: 15.2 * TILE, gap: y + (gap + 0.5) * 39 });
            for (let k = 0; k < 6; k++) {
                if (k === gap || k === gap + 1) continue;
                this.shoot({ x: 15.2 * TILE, y: y + k * 39 }, Math.PI, 215, { r: 9, color: IRON, life: 14 });
            }
        });
    }

    /** Where a wall of shots now at `x` will be in `seconds`: quick outside the cell, slow inside. */
    private volleyAt(x: number, seconds: number): number {
        const { x: left, w } = this.cell;
        let at = x;
        let rest = seconds;
        for (const [edge, speed] of [[left + w, 215], [left, 215 * SentenceDemo.SLOW]] as const) {
            if (at <= edge) continue;
            const needed = (at - edge) / speed;
            if (needed >= rest) return at - speed * rest;
            at = edge;
            rest -= needed;
        }
        return at - 215 * rest;
    }

    private inside(at: Vec): boolean {
        const { x, y, w, h } = this.cell;
        return at.x > x && at.x < x + w && at.y > y && at.y < y + h;
    }

    override update(dt: number): void {
        const k = SentenceDemo.SLOW;
        for (const s of this.shots) {
            const now = this.inside(s);
            if (now === this.slowed.has(s)) continue;
            const f = now ? k : 1 / k;
            s.vx *= f;
            s.vy *= f;
            if (now) this.slowed.add(s);
            else this.slowed.delete(s);
        }
        for (const v of this.volleys) v.x -= 215 * (this.inside({ x: v.x, y: v.gap }) ? k : 1) * dt;
        for (const h of this.heroes) {
            const next = this.volleys.find((v) => v.x > h.x - 30);
            if (next && h.goal) h.goal.y = next.gap;
            // Everyone in there is slow, but thinks at full speed: slow shots are easy to read and step round.
            h.tempo = this.inside(h) ? 0.6 : 1;
            this.fireAt(h, this.jailor, dt, { every: 2.2, range: 700 });
        }
    }

    override paintUnder(p: Painter): void {
        const { x, y, w, h } = this.cell;
        p.rect(x, y, w, h, 'rgba(120,170,255,0.16)');
        p.bars(x - 4, y, 8, h);
        p.bars(x + w - 4, y, 8, h);
        const c = { x: x + w / 2, y: y + h / 2 };
        p.limit(c, 70, '#a9c8ff', { alpha: 0.45, dash: [2, 10] });
        const a = this.time * 0.35 * 2 - Math.PI / 2;
        p.line(c, { x: c.x + Math.cos(a) * 56, y: c.y + Math.sin(a) * 56 }, 'rgba(169,200,255,0.7)', 3);
        p.line(c, { x: c.x + Math.cos(a / 12) * 34, y: c.y + Math.sin(a / 12) * 34 }, 'rgba(169,200,255,0.7)', 4);
    }
}

/** What the lead-up teaches with an enemy that already exists. */
class IntakeDemo extends DemoWorld {
    private readonly warden: DemoFoe;
    private hook: { t: number; hero: DemoHero; from: Vec } | null = null;

    constructor() {
        super(own(paint(room(18, 11), [8, 2, 2, 2, TerrainType.Rock], [8, 7, 2, 2, TerrainType.Rock])));
        this.warden = this.addFoe(tile(14, 5), UNIT_SPRITE_URLS.iron_warden, { name: 'Iron Warden', r: 26, maxHp: 160, speed: 34 });
        this.addHero(tile(4, 5), 'warrior', { goal: tile(8, 5) });
        this.every(1.2, 6, () => {
            const { hero, warden } = this;
            this.status = 'The hook: a straight line, so step out of it or behind a pillar';
            const a = Math.atan2(hero.y - warden.y, hero.x - warden.x);
            this.strike({ kind: 'lane', x0: warden.x, y0: warden.y, x1: warden.x + Math.cos(a) * 260, y1: warden.y + Math.sin(a) * 260, w: 40 }, 0.95, {
                color: IRON,
                damage: 4,
                quiet: true,
                onLand: () => (this.hook = { t: 0, hero, from: { x: warden.x + Math.cos(a) * 260, y: warden.y + Math.sin(a) * 260 } }),
            });
        });
    }

    override update(dt: number): void {
        if (this.hook && (this.hook.t += dt) > 0.6) this.hook = null;
        if (dist(this.warden, this.hero) > 200) this.moveFoe(this.warden, this.hero, this.warden.speed, dt);
        this.fireAt(this.hero, this.warden, dt);
    }

    override paintOver(p: Painter): void {
        if (this.hook) p.chain(this.warden, this.hook.from, { alpha: 1 - this.hook.t / 0.6 });
    }
}

export const GAOL_DEMOS: readonly DemoDef[] = [
    {
        id: 'leash',
        title: 'Shackled',
        caption:
            'The Jailor stakes a hero to the floor with three tiles of chain for one round, then attacks the circle they are stuck in. The first time the chain wears off on its own. The second time a friend breaks the stake.',
        notes: [
            'Every attack leaves a gap inside the circle. That is the rule for every pattern in this wing.',
            'The gap moves: behind you, to either side, then right on top of the stake.',
            'The chain bows when slack and pulls straight at its limit, so you can feel the edge without reading a number.',
        ],
        cols: 18,
        rows: 12,
        seconds: 28,
        create: () => new LeashDemo(),
    },
    {
        id: 'clothesline',
        title: 'Trip him with your own chain',
        caption: 'He charges the free hero. The chained one runs to the end of their chain, so it lies tight across his path. He trips, and takes double damage while he is down.',
        notes: ['A slack chain does nothing, so the chained player has to commit to one spot.', 'It turns the worst moment of the fight, being chained, into the best one.'],
        cols: 18,
        rows: 12,
        seconds: 20,
        create: () => new ClotheslineDemo(),
    },
    {
        id: 'lockdown',
        title: 'Lockdown',
        caption: 'The bell tolls and lines on the floor light up. When it stops, bars rise along them and cut the yard into three. Two parts are about to be swept clean. The lamps say which one is not.',
        notes: ['The danger is decided before the bars go up, so the choice is where to stand, not how to dodge.', 'With several players, being split up is its own problem: he can chain someone in a part you cannot reach.'],
        cols: 17,
        rows: 13,
        seconds: 30,
        create: () => new LockdownDemo(),
    },
    {
        id: 'reel',
        title: 'Reel in (last phase)',
        caption: 'Now the chains are held in his hands, and he pulls. Keep a pillar between you and him and the chain catches on it. Otherwise you are dragged to his feet, with just enough time to run before the slam.',
        notes: ['The same leash as before, with the anchor walking around.', 'Watch the ring: gold is shrinking, green is caught.'],
        cols: 19,
        rows: 13,
        seconds: 28,
        create: () => new ReelDemo(),
    },
    {
        id: 'sentence',
        title: 'Serving time',
        caption: 'One cell where time crawls. You move slowly in there, but so does everything thrown at you. A punishment if he locks you in, and a shelter if you walk in by choice.',
        notes: ['This is the wing teaching time dilation in one fixed, visible place, before the Fallen King uses it anywhere he likes.'],
        cols: 19,
        rows: 12,
        seconds: 18,
        create: () => new SentenceDemo(),
    },
    {
        id: 'intake',
        title: 'The first hook (Barracks Wing)',
        caption: 'The Iron Warden is finished and has never been placed in a mission. Its hook is the wing’s first lesson: chains come in straight lines, and stone stops them.',
        cols: 18,
        rows: 11,
        seconds: 18,
        create: () => new IntakeDemo(),
    },
];

