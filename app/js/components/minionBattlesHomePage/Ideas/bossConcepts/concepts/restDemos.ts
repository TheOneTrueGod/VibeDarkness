/** Playable sketches for the King's Rest: drowsiness, and a boss who only wants you to lie down. */
import { TerrainType } from '../../../../../games/minion_battles/terrain/TerrainType';
import { fillEllipse } from '../../../../../games/minion_battles/terrain/mapTools';
import { CONCEPT_SPRITES } from '../conceptSprites';
import { DemoWorld, HERO_RADIUS, TILE, tile, type DemoDef, type DemoFoe, type DemoHero } from '../demo/demoWorld';
import type { Painter } from '../demo/painter';
import { angleDelta, clamp, dist, type Vec } from '../demo/shapes';
import { own, paint, room } from '../demo/rooms';
import { sprite } from '../demo/sprites';

const { Dirt, ShallowWater } = TerrainType;
const MOON = '#8fb8ff';
/** Drowsiness that puts you to sleep. */
const ASLEEP_AT = 5;

function paintBed(p: Painter, x: number, y: number, w: number, h: number): void {
    p.rect(x, y, w, h, '#5d1f30', '#2a0d14', 8, 4);
    p.rect(x + 10, y + 8, w - 20, h * 0.24, '#efe6d8', '#a89c86', 6, 2);
    p.rect(x + 6, y + h * 0.36, w - 12, h * 0.58, '#8a3046', undefined, 6);
    p.line({ x: x + 8, y: y + h * 0.42 }, { x: x + w - 8, y: y + h * 0.42 }, '#d1a14c', 3);
}

/** Moons over a hero's head: how sleepy they are. */
function paintDrowsy(p: Painter, h: DemoHero, stacks: number, time: number): void {
    for (let i = 0; i < ASLEEP_AT; i++) {
        const at = { x: h.x + (i - 2) * 10, y: h.y - h.r - 20 };
        p.disc(at, 3.8, i < stacks ? MOON : 'rgba(0,0,0,0.55)', 'rgba(143,184,255,0.7)', 1.2);
    }
    if (stacks < 2) return;
    const k = (time * 0.6) % 1;
    p.text(h.x + 20 + k * 12, h.y - 22 - k * 24, 'z', { size: 12 + k * 6, color: MOON, alpha: 1 - k });
}

interface SongRing {
    r: number;
    gap: number;
    passed: Set<string>;
}

class DrowsyDemo extends DemoWorld {
    private readonly lady: DemoFoe;
    private readonly rings: SongRing[] = [];
    private readonly stacks = [0, 0];
    private brisk = 0;
    private readonly bath = tile(4, 9);
    private readonly hearth = { x: 15.5 * TILE, y: 1.6 * TILE };
    /** The warrior's place by the fire. */
    private readonly seat = tile(15, 3);
    private warm = 0;
    private static readonly RING_SPEED = 74;
    private static readonly GAP = 0.62;

    constructor() {
        let t = paint(room(19, 13), [8, 1, 3, 11, Dirt]);
        t = fillEllipse(t, { col: 2, row: 7 }, { col: 6, row: 11 }, ShallowWater);
        super(own(t));
        this.lady = this.addFoe(tile(9, 4), CONCEPT_SPRITES.lady, { name: 'The Lady', r: 28, maxHp: 180, ring: MOON });
        this.addHero(tile(15, 4), 'warrior', { goal: this.seat });
        this.addHero(tile(8, 9), 'ranger', { goal: tile(9, 9) });
        this.status = 'She sings. The gap in each ring is a breath';
        this.every(0.6, 2.7, (n) => this.rings.push({ r: 30, gap: [1.4, 0.5, 2, 1.1, 2.3, 0.8][n % 6], passed: new Set() }));
        this.hazards.push((x, y, ahead, hero) => {
            // The first hero shows what the song does; the second shows how to miss it.
            if (hero === this.heroes[0]) return 0;
            let worst = 0;
            for (const ring of this.rings) {
                if (ring.passed.has(hero.id)) continue;
                const d = Math.hypot(x - this.lady.x, y - this.lady.y);
                const near = HERO_RADIUS + 8 - Math.abs(d - (ring.r + DrowsyDemo.RING_SPEED * ahead));
                const off = Math.abs(angleDelta(ring.gap, Math.atan2(y - this.lady.y, x - this.lady.x)));
                worst = Math.max(worst, Math.min(near, (off - DrowsyDemo.GAP) * d + HERO_RADIUS));
            }
            return worst;
        });
    }

    override update(dt: number): void {
        this.brisk = Math.max(0, this.brisk - dt);
        for (let i = this.rings.length - 1; i >= 0; i--) {
            const ring = this.rings[i];
            ring.r += DrowsyDemo.RING_SPEED * dt;
            if (ring.r > 560) this.rings.splice(i, 1);
            this.heroes.forEach((h, k) => {
                const d = dist(h, this.lady);
                if (ring.passed.has(h.id) || d > ring.r) return;
                ring.passed.add(h.id);
                const off = Math.abs(angleDelta(ring.gap, Math.atan2(h.y - this.lady.y, h.x - this.lady.x)));
                if (off < DrowsyDemo.GAP) this.say(h, 'missed', '#86efac', 13);
                else {
                    this.stacks[k] = Math.min(ASLEEP_AT - 1, this.stacks[k] + 1);
                    this.say(h, 'drowsy', MOON, 14);
                }
            });
        }
        const [first] = this.heroes;
        this.warm = dist(first, this.hearth) < 120 ? this.warm + dt : 0;
        if (this.warm > 3 && this.stacks[0] < ASLEEP_AT - 1) {
            this.warm = 0;
            this.stacks[0]++;
            this.say(first, 'so warm', '#ffc39a', 14);
        }
        if (this.stacks[0] >= 4 && first.goal !== this.bath) {
            first.goal = this.bath;
            this.status = 'One more and they fall asleep. Cold water wakes you up';
        }
        if (dist(first, this.bath) < 70 && this.stacks[0] > 0) {
            this.stacks[0] = 0;
            this.brisk = 5;
            this.status = 'Awake, and quicker than before for a few seconds';
            this.burst(first, '#bfe3ff', 60, 16);
            this.say(first, 'AWAKE', '#bfe3ff', 18);
            this.after(1.2, () => (first.goal = this.seat));
        }
        this.heroes.forEach((h, k) => {
            // Your whole clock slows: walking, casting, everything.
            h.tempo = (1 - this.stacks[k] * 0.11) * (k === 0 && this.brisk > 0 ? 1.35 : 1);
            this.fireAt(h, this.lady, dt, { every: 1.3, range: 700 });
        });
    }

    override paintUnder(p: Painter): void {
        p.rect(this.hearth.x - 44, TILE - 4, 88, 34, '#241a15', '#120c09', 4, 3);
        p.disc({ x: this.hearth.x, y: TILE + 14 }, 13 + Math.sin(this.time * 9) * 2, '#ff8a3d');
        p.limit(this.hearth, 120, '#ff8a3d', { fill: 0.1, alpha: 0.35, dash: [3, 9] });
        p.text(this.hearth.x, this.hearth.y + 112, 'warm: sleepier', { size: 12, color: '#ffc39a', alpha: 0.8 });
        p.text(this.bath.x, this.bath.y + 62, 'cold: wakes you', { size: 12, color: '#cfe8ff', alpha: 0.9 });
        const { ctx } = p;
        for (const ring of this.rings) {
            ctx.save();
            ctx.globalAlpha = clamp(1.3 - ring.r / 480, 0, 0.9);
            ctx.strokeStyle = MOON;
            for (const [w, dr] of [[6, 0], [2, -9]] as const) {
                ctx.lineWidth = w;
                ctx.beginPath();
                ctx.arc(this.lady.x, this.lady.y, Math.max(1, ring.r + dr), ring.gap + DrowsyDemo.GAP, ring.gap - DrowsyDemo.GAP + Math.PI * 2);
                ctx.stroke();
            }
            ctx.restore();
        }
    }

    override paintOver(p: Painter): void {
        this.heroes.forEach((h, k) => {
            paintDrowsy(p, h, this.stacks[k], this.time);
            if (k === 0 && this.brisk > 0) p.limit(h, h.r + 6, '#bfe3ff', { dash: [] });
        });
    }
}

interface Sheep {
    n: number;
    from: Vec;
    to: Vec;
    /** Seconds since it left the ground. */
    t: number;
    air: number;
}

class SheepDemo extends DemoWorld {
    private readonly flock: Sheep[] = [];
    private count = 0;
    private readonly bed = { x: 7.4 * TILE, y: 1.2 * TILE, w: 4.2 * TILE, h: 3.2 * TILE };

    constructor() {
        super(own(paint(room(19, 13), [1, 6, 17, 2, Dirt])));
        this.addHero(tile(6, 8), 'warrior', { goal: tile(7, 8) });
        this.addHero(tile(13, 9), 'ranger', { goal: tile(12, 8) });
        this.status = 'Count them: they jump on the beat, and only the landing hurts';
        const rows: Vec[][] = [
            // A row with a hole in it, then a ring with a safe middle, then two diagonals.
            [2, 5, 11, 14, 17].map((c) => tile(c - 0.5, 7)).concat([2, 5, 11, 14, 17].map((c) => tile(c - 0.5, 10))),
            Array.from({ length: 8 }, (_, i) => ({ x: 9.5 * TILE + Math.cos((i * Math.PI) / 4) * 165, y: 8 * TILE + Math.sin((i * Math.PI) / 4) * 135 })),
            [0, 1, 2, 3, 4, 5].flatMap((i) => [tile(2 + i * 3, 6 + (i % 3) * 2)]),
        ];
        this.every(0.8, 7.2, (n) => {
            rows[n % rows.length].forEach((to, i) => this.after(i * 0.42, () => this.leap(to, i)));
        });
    }

    private leap(to: Vec, i: number): void {
        this.count++;
        const side = i % 2 ? 1 : -1;
        const from = { x: this.bed.x + this.bed.w / 2 + side * 60, y: this.bed.y + this.bed.h * 0.4 };
        const air = 1.7;
        this.flock.push({ n: this.count, from, to, t: 0, air });
        this.strike({ kind: 'circle', x: to.x, y: to.y, r: 50 }, air, { color: MOON, onLand: () => this.burst(to, '#efe6d8', 60, 14) });
    }

    override update(dt: number): void {
        for (let i = this.flock.length - 1; i >= 0; i--) {
            this.flock[i].t += dt;
            if (this.flock[i].t > this.flock[i].air + 0.7) this.flock.splice(i, 1);
        }
    }

    override paintUnder(p: Painter): void {
        const { bed } = this;
        paintBed(p, bed.x, bed.y, bed.w, bed.h);
    }

    override paintOver(p: Painter): void {
        const img = sprite(CONCEPT_SPRITES.ram);
        for (const s of this.flock) {
            const k = clamp(s.t / s.air, 0, 1);
            const lift = Math.sin(k * Math.PI) * 120;
            const x = s.from.x + (s.to.x - s.from.x) * k;
            const y = s.from.y + (s.to.y - s.from.y) * k - lift;
            const r = 22 + lift * 0.08;
            p.ctx.save();
            p.ctx.globalAlpha = s.t > s.air ? 1 - (s.t - s.air) / 0.7 : 1;
            if (img) p.ctx.drawImage(img, x - r, y - r, r * 2, r * 2);
            p.text(x, y - r - 8, String(s.n), { size: 15, color: '#dbe7ff' });
            p.ctx.restore();
        }
    }
}

class AsleepDemo extends DemoWorld {
    private readonly lady: DemoFoe;
    private readonly maid: DemoFoe;
    private readonly body = tile(4, 9);
    private readonly knots: DemoFoe[] = [];
    private dreaming = false;
    private shield = true;
    private tucked = false;

    constructor() {
        super(own(paint(room(19, 13), [1, 6, 17, 2, Dirt])));
        this.lady = this.addFoe(tile(14, 6), CONCEPT_SPRITES.lady, { name: 'The Lady', r: 28, maxHp: 180, ring: MOON });
        this.maid = this.addFoe(tile(16, 11), CONCEPT_SPRITES.maid, { name: 'Hollow Maid', r: 18, maxHp: 48, speed: 30 });
        this.addHero(this.body, 'warrior', { goal: this.body, brave: true });
        this.addHero(tile(7, 6), 'ranger', { goal: tile(7, 7) });
        this.status = 'Too drowsy. They fall asleep where they stand';
        this.after(1.4, () => {
            this.dreaming = true;
            this.status = 'You wake up inside the dream. Now you can see her threads';
            for (const at of [tile(4, 3), tile(10, 3), tile(15, 9.6)]) {
                this.knots.push(this.addFoe(at, CONCEPT_SPRITES.candle, { name: 'Thread', r: 15, maxHp: 9, ring: MOON, ghost: true }));
            }
            this.hero.alpha = 0.75;
        });
        this.hero.held = true;
    }

    override onHeroShotLands(foe: DemoFoe, damage: number): void {
        if (foe === this.lady && this.shield) this.hurtFoe(foe, 0, 'asleep', MOON);
        else this.hurtFoe(foe, damage);
    }

    override update(dt: number): void {
        const { hero, lady, maid, body } = this;
        hero.held = !this.dreaming && this.time < 1.4;
        if (this.dreaming) {
            const next = this.knots.find((k) => k.hp > 0);
            this.knots.forEach((k) => (k.hidden = k.hp <= 0));
            if (next) {
                const d = Math.max(1, dist(next, hero));
                hero.goal = { x: next.x - ((next.x - hero.x) / d) * 50, y: next.y - ((next.y - hero.y) / d) * 50 };
                this.fireAt(hero, dist(next, hero) < 130 ? next : undefined, dt, { every: 0.55 });
            } else {
                if (this.shield) {
                    this.shield = false;
                    this.status = 'Her threads are cut. Get back to your body before the maid does';
                    this.burst(lady, MOON, 110, 22);
                }
                hero.goal = body;
                if (dist(hero, body) < 24) {
                    this.dreaming = false;
                    hero.alpha = 1;
                    hero.goal = tile(8, 7);
                    this.status = 'Awake. Everyone can hurt her now';
                    this.burst(hero, '#bfe3ff', 60, 16);
                    this.knots.forEach((k) => this.removeFoe(k));
                }
            }
        } else if (!this.shield) {
            this.fireAt(hero, lady, dt, { every: 0.8 });
        }
        if (maid.hp > 0) {
            if (!this.tucked && this.moveFoe(maid, { x: body.x + 34, y: body.y + 10 }, maid.speed, dt)) {
                this.tucked = true;
                this.say(body, 'TUCKED IN', '#ffb3b3', 18, 2);
            }
        } else if (!maid.hidden) {
            maid.hidden = true;
            this.burst(maid, '#efe6d8', 60);
        }
        const [, friend] = this.heroes;
        this.fireAt(friend, maid.hp > 0 && this.time > 7 ? maid : lady, dt, { every: 1.2 });
    }

    override paintUnder(p: Painter): void {
        if (this.shield) p.limit(this.lady, 46, MOON, { fill: 0.18, dash: [] });
        if (!this.dreaming) return;
        for (const k of this.knots) if (k.hp > 0) p.line(k, this.lady, 'rgba(143,184,255,0.7)', 3, [2, 7]);
        const { body } = this;
        p.disc(body, 20, '#4a1010', '#4ECDC4', 2.5);
        p.rect(body.x - 24, body.y - 2, 48, 26, 'rgba(138,48,70,0.85)', '#d1a14c', 8);
        const k = (this.time * 0.5) % 1;
        p.text(body.x + 18 + k * 14, body.y - 18 - k * 26, 'z', { size: 14 + k * 8, color: MOON, alpha: 1 - k });
    }

    override paintOver(p: Painter): void {
        if (!this.dreaming) return;
        p.ctx.save();
        p.ctx.globalCompositeOperation = 'lighter';
        p.rect(0, 0, this.width, this.height, 'rgba(38,58,130,0.32)');
        p.ctx.restore();
        p.limit(this.hero, 28, MOON, { alpha: 0.6 + Math.sin(this.time * 5) * 0.3, dash: [] });
    }
}

interface Strip {
    row: number;
    /** Tiles tall. */
    h: number;
    /** Px a second; positive pulls towards the bed. */
    v: number;
}

class CoverletDemo extends DemoWorld {
    private readonly strips: Strip[] = [
        { row: 2, h: 2, v: 0 },
        { row: 5, h: 2, v: 0 },
        { row: 8, h: 2, v: 0 },
    ];
    private readonly bed = { x: 15 * TILE, y: 2.6 * TILE, w: 3.6 * TILE, h: 6.8 * TILE };
    private readonly lady: DemoFoe;

    constructor() {
        super(own(room(20, 12)));
        this.lady = this.addFoe(tile(17, 5.5), CONCEPT_SPRITES.lady, { name: 'The Lady', r: 28, maxHp: 180, ring: MOON, ghost: true });
        this.addHero(tile(7, 3), 'warrior', { goal: tile(7, 3) });
        this.addHero(tile(9, 8), 'ranger', { goal: tile(8, 8) });
        this.hazards.push((x) => x - (this.bed.x - HERO_RADIUS - 26));
        this.every(0.6, 7, (n) => {
            const pull = [[0, 2], [1], [0, 1], [2, 1]][n % 4];
            this.status = pull.length > 1 ? 'Two strips pull at once. Stand on bare floor, or ride the third away' : 'The sheets slide towards the bed, with you on them';
            this.strips.forEach((s, i) => (s.v = pull.includes(i) ? 62 : -46));
            const [free] = [0, 1, 2].filter((i) => !pull.includes(i));
            this.heroes.forEach((h, i) => {
                const row = this.strips[free ?? 1].row;
                h.goal = { x: (6 + i * 3) * TILE, y: (row + 1) * TILE };
            });
            for (let k = 0; k < 3; k++) {
                this.after(1.6 + k * 1.2, () => {
                    const h = this.heroes[k % 2];
                    this.strike({ kind: 'circle', x: h.x + (this.under(h)?.v ?? 0) * 0.8, y: h.y, r: 50 }, 1.3, { color: MOON });
                });
            }
        });
        this.every(6.2, 7, () => this.strips.forEach((s) => (s.v = 0)));
    }

    private under(at: Vec): Strip | undefined {
        return this.strips.find((s) => at.y > s.row * TILE && at.y < (s.row + s.h) * TILE);
    }

    override floorFlow(at: Vec): Vec {
        return { x: this.under(at)?.v ?? 0, y: 0 };
    }

    override update(dt: number): void {
        for (const h of this.heroes) {
            if (h.x > this.bed.x - 8 && Math.abs(h.y - (this.bed.y + this.bed.h / 2)) < this.bed.h / 2) {
                this.hurtHero(h, 15);
                this.say(h, 'TUCKED IN', '#ffb3b3', 18);
                h.x = 4 * TILE;
            }
            this.fireAt(h, this.lady, dt, { every: 1.6, range: 700 });
        }
    }

    override paintUnder(p: Painter): void {
        const { ctx } = p;
        for (const s of this.strips) {
            const y = s.row * TILE;
            const x0 = TILE;
            const w = this.bed.x - x0 + 10;
            p.rect(x0, y + 3, w, s.h * TILE - 6, 'rgba(122,44,64,0.72)', '#d1a14c', 6, 2);
            if (s.v === 0) continue;
            ctx.save();
            ctx.beginPath();
            ctx.rect(x0, y + 3, w, s.h * TILE - 6);
            ctx.clip();
            const shift = (((this.time * s.v) % 48) + 48) % 48;
            for (let x = x0 - 48 + shift; x < x0 + w + 48; x += 48) {
                const d = Math.sign(s.v) * 12;
                ctx.beginPath();
                ctx.moveTo(x - d, y + 16);
                ctx.lineTo(x + d, y + (s.h * TILE) / 2);
                ctx.lineTo(x - d, y + s.h * TILE - 16);
                ctx.lineWidth = 5;
                ctx.lineCap = 'round';
                ctx.strokeStyle = s.v > 0 ? 'rgba(255,190,190,0.75)' : 'rgba(170,230,200,0.65)';
                ctx.stroke();
            }
            ctx.restore();
        }
        paintBed(p, this.bed.x, this.bed.y, this.bed.w, this.bed.h);
    }
}

export const REST_DEMOS: readonly DemoDef[] = [
    {
        id: 'drowsy',
        title: 'Her song',
        caption: 'Rings of song spread through the room. Each one that touches you makes you drowsier, and your whole clock slows down: steps, casts, cooldowns. The ranger stands in the gaps. The warrior does not, and has to run for the cold bath.',
        notes: [
            'Five moons over your head are the whole display. At five, you fall asleep.',
            'The fire is the trap: it is the cosiest place in the room, and it makes you drowsier.',
            'Cold water clears it all and makes you quick for a moment: slow time and fast time, taught in one room.',
        ],
        cols: 19,
        rows: 13,
        seconds: 32,
        create: () => new DrowsyDemo(),
    },
    {
        id: 'asleep',
        title: 'Asleep',
        caption: 'Falling asleep does not take you out of the fight. Your body stays where it fell, and you carry on in the dream, where you can see the threads that protect her. Cut them, then get back before the maid tucks you in.',
        notes: ['Players may start falling asleep on purpose. That is the idea.', 'In a group, someone has to guard the bodies.', 'Alone, the maid is slower.'],
        cols: 19,
        rows: 13,
        seconds: 26,
        create: () => new AsleepDemo(),
    },
    {
        id: 'sheep',
        title: 'Counting sheep',
        caption: 'They jump over the bed on a steady beat, and each lands on its mark. In the air they hurt nobody. The order is the pattern: watch the first few and you know where the last will be.',
        cols: 19,
        rows: 13,
        seconds: 22,
        create: () => new SheepDemo(),
    },
    {
        id: 'coverlet',
        title: 'The sheets',
        caption: 'Long sheets run across the floor to the bed. When she pulls, everything on them slides towards her. Reach the bed and you are tucked in. The others slide the opposite way, so they can carry you to safety.',
        cols: 20,
        rows: 12,
        seconds: 29,
        create: () => new CoverletDemo(),
    },
];
