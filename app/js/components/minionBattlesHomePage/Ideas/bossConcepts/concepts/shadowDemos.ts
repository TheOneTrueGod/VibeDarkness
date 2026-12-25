/** Playable sketches for the King's Shadow: a boss made of the shadows your own lamps cast. */
import { TerrainType } from '../../../../../games/minion_battles/terrain/TerrainType';
import { CONCEPT_SPRITES } from '../conceptSprites';
import { DemoWorld, HERO_RADIUS, tile, type DemoDef, type DemoFoe, type DemoInput } from '../demo/demoWorld';
import type { Light, Painter } from '../demo/painter';
import { angleDelta, clamp, dist, type Vec } from '../demo/shapes';
import { own, paint, room } from '../demo/rooms';

const { Brick, Dirt, Rock } = TerrainType;
const VIOLET = '#c9b3ff';
const LAMP_GLOW = 'rgba(255,190,90,0.22)';

interface Lamp extends Vec {
    lit: boolean;
    r: number;
}

/** The strip of floor a body standing in lamplight throws into shadow: starts at its sides and widens away. */
function shadowQuad(lamp: Vec, body: Vec, r: number, length: number): Vec[] {
    const a = Math.atan2(body.y - lamp.y, body.x - lamp.x);
    const nx = -Math.sin(a);
    const ny = Math.cos(a);
    const d = Math.max(r + 1, dist(lamp, body));
    const far = r * (1 + length / d);
    const end = { x: body.x + Math.cos(a) * length, y: body.y + Math.sin(a) * length };
    return [
        { x: body.x + nx * r, y: body.y + ny * r },
        { x: end.x + nx * far, y: end.y + ny * far },
        { x: end.x - nx * far, y: end.y - ny * far },
        { x: body.x - nx * r, y: body.y - ny * r },
    ];
}

abstract class LampWorld extends DemoWorld {
    readonly lamps: Lamp[] = [];
    /** How dark unlit floor is. */
    night = 0.8;
    override dim = 0.12;

    addLamp(at: Vec, lit = true, r = 330): Lamp {
        const lamp = { x: at.x, y: at.y, lit, r };
        this.lamps.push(lamp);
        return lamp;
    }

    lights(): Light[] {
        return this.lamps.filter((l) => l.lit).map((l) => ({ x: l.x, y: l.y, r: l.r, strength: 0.96, glow: LAMP_GLOW }));
    }

    paintLamps(p: Painter): void {
        for (const l of this.lamps) {
            p.disc(l, 13, '#2a2018', '#0c0806', 2);
            p.disc(l, 8, l.lit ? '#ffd36b' : '#4b4238');
            if (l.lit) p.disc(l, 4, '#fff6d8');
        }
    }
}

/** Claws that run along a shadow. */
function paintClaw(p: Painter, from: Vec, angle: number, length: number, k: number): void {
    const at = { x: from.x + Math.cos(angle) * length * k, y: from.y + Math.sin(angle) * length * k };
    for (const off of [-0.5, 0, 0.5]) {
        const tip = { x: at.x + Math.cos(angle + off * 0.6) * 34, y: at.y + Math.sin(angle + off * 0.6) * 34 };
        p.line({ x: at.x + Math.cos(angle + Math.PI / 2) * off * 26, y: at.y + Math.sin(angle + Math.PI / 2) * off * 26 }, tip, VIOLET, 6);
    }
}

class ReachDemo extends LampWorld {
    private readonly king: DemoFoe;
    private claws: { angle: number; t: number }[] = [];
    private touched = false;
    private static readonly ARM = 250;

    constructor() {
        super(own(paint(room(20, 13), [1, 6, 18, 1, Dirt])));
        for (const [c, r] of [[4, 3], [15, 3], [4, 9], [15, 9]]) this.addLamp(tile(c, r), true, 360);
        this.lamps[2].lit = false;
        this.lamps[3].lit = false;
        this.king = this.addFoe(tile(9.5, 6), CONCEPT_SPRITES.shadowKing, { name: 'The King’s Shadow', r: 32, maxHp: 190, ring: VIOLET });
        this.addHero(tile(7, 9), 'warrior', { goal: tile(8, 3) });
        this.addHero(tile(13, 9), 'ranger', { goal: tile(11, 3) });
        this.status = 'Two lamps lit: two arms. Click a lamp to light it or put it out';
        this.every(1.4, 3, () => this.strikeArms());
        this.after(6.1, () => this.auto(3, true, 'A third lamp gives it a third arm'));
        this.after(15.1, () => this.auto(0, false, 'Put one out, and that arm is gone'));
        this.after(18.1, () => this.auto(1, false, 'One lamp: easy to read, but look how little you can see'));
    }

    private auto(i: number, lit: boolean, text: string): void {
        if (this.touched) return;
        this.lamps[i].lit = lit;
        this.ring(this.lamps[i], 60, lit ? '#ffd36b' : VIOLET);
        this.status = text;
    }

    private arms(): { lamp: Lamp; angle: number }[] {
        return this.lamps.filter((l) => l.lit).map((lamp) => ({ lamp, angle: Math.atan2(this.king.y - lamp.y, this.king.x - lamp.x) }));
    }

    private strikeArms(): void {
        const { king } = this;
        const arms = this.arms();
        if (!arms.length) {
            // Nothing lit: the whole room is its shadow.
            this.status = 'No lamps at all: everywhere is its shadow';
            for (const h of this.heroes) this.strike({ kind: 'circle', x: h.x, y: h.y, r: 74 }, 1.2, { color: VIOLET });
        }
        for (const { angle } of arms) {
            this.strike(
                { kind: 'lane', x0: king.x, y0: king.y, x1: king.x + Math.cos(angle) * ReachDemo.ARM, y1: king.y + Math.sin(angle) * ReachDemo.ARM, w: 92 },
                1.5,
                { color: VIOLET, onLand: () => this.claws.push({ angle, t: 0 }), quiet: true },
            );
        }
    }

    override update(dt: number, input: DemoInput): void {
        for (const at of input.clicks) {
            const lamp = this.lamps.find((l) => dist(l, at) < 44);
            if (!lamp) continue;
            lamp.lit = !lamp.lit;
            this.touched = true;
            this.ring(lamp, 60, lamp.lit ? '#ffd36b' : VIOLET);
            const n = this.lamps.filter((l) => l.lit).length;
            this.status = n ? `${n} lit: ${n} ${n === 1 ? 'arm' : 'arms'}` : 'No lamps at all: everywhere is its shadow';
        }
        this.claws.forEach((c) => (c.t += dt));
        this.claws = this.claws.filter((c) => c.t < 0.35);
        const arms = this.arms();
        this.heroes.forEach((h, i) => {
            // Stand on the lamp side, where no arm can point.
            const base = arms.length ? arms[i % arms.length].angle + Math.PI : -Math.PI / 2;
            h.goal = { x: this.king.x + Math.cos(base + (i ? 0.3 : -0.3)) * 150, y: this.king.y + Math.sin(base + (i ? 0.3 : -0.3)) * 130 };
            this.fireAt(h, this.king, dt, { every: 1.3 });
        });
    }

    override paintUnder(p: Painter): void {
        p.darkness(this.night, this.lights());
        for (const { lamp } of this.arms()) p.poly(shadowQuad(lamp, this.king, this.king.r, ReachDemo.ARM), 'rgba(12,6,26,0.62)', 'rgba(201,179,255,0.4)', 1.5);
        this.paintLamps(p);
    }

    override paintOver(p: Painter): void {
        for (const c of this.claws) paintClaw(p, this.king, c.angle, ReachDemo.ARM, clamp(c.t / 0.22, 0, 1));
    }
}

class CrosslightDemo extends LampWorld {
    private readonly king: DemoFoe;
    private readonly lantern: Lamp;
    private seen = false;
    private legs = 0;

    constructor() {
        super(own(room(19, 12)));
        this.addLamp(tile(3, 5.5), true, 430);
        this.king = this.addFoe(tile(9, 5.5), CONCEPT_SPRITES.shadowKing, { name: 'The King’s Shadow', r: 32, maxHp: 360, ring: VIOLET });
        this.addHero(tile(6, 9), 'ranger', { goal: tile(8, 9.5) });
        this.addHero(tile(5, 3), 'warrior', { goal: tile(6, 2.5) });
        this.lantern = this.addLamp(this.heroes[1], true, 270);
        this.status = 'Lit from one side it is only a shadow. Your attacks go through';
        this.after(4, () => {
            this.status = 'The warrior carries a lantern round to the far side';
            this.heroes[1].goal = tile(11.5, 2.4);
        });
        this.after(7, () => (this.heroes[1].goal = tile(15, 5.5)));
        this.every(3, 5, () => {
            const h = this.heroes[this.legs++ % 2 ? 0 : 1];
            const a = Math.atan2(h.y - this.king.y, h.x - this.king.x);
            this.strike({ kind: 'cone', x: this.king.x, y: this.king.y, angle: a, half: 0.42, range: 270 }, 1.5, { color: VIOLET });
        });
        this.after(17, () => {
            this.status = 'It walks away to line the lights up again. Keep moving with it';
            this.heroes[1].goal = tile(15.5, 9);
        });
    }

    private crossed(): boolean {
        const [a, b] = this.lamps.map((l) => Math.atan2(l.y - this.king.y, l.x - this.king.x));
        return Math.abs(angleDelta(a, b)) > 1.95;
    }

    override onHeroShotLands(foe: DemoFoe, damage: number): void {
        if (this.seen) this.hurtFoe(foe, damage * 2);
        else this.say({ x: foe.x, y: foe.y - 30 }, 'passes through', VIOLET, 13);
    }

    override update(dt: number): void {
        const bearer = this.heroes[1];
        this.lantern.x = bearer.x;
        this.lantern.y = bearer.y;
        const was = this.seen;
        this.seen = this.crossed();
        if (this.seen && !was) {
            this.status = 'Lit from both sides, it has nowhere to be. Now it is solid';
            this.ring(this.king, 80, '#ffffff');
        } else if (!this.seen && was && this.time < 17) this.status = 'Only one side again';
        this.king.ring = this.seen ? '#ffffff' : VIOLET;
        this.king.alpha = this.seen ? 1 : 0.55;
        if (this.time > 17) this.moveFoe(this.king, tile(11, 3), 40, dt);
        for (const h of this.heroes) this.fireAt(h, this.king, dt, { every: 0.9, range: 700 });
    }

    override paintUnder(p: Painter): void {
        p.darkness(this.night, this.lights());
        for (const l of this.lamps) p.poly(shadowQuad(l, this.king, this.king.r, 210), `rgba(12,6,26,${this.seen ? 0.25 : 0.6})`);
        this.paintLamps(p);
    }

    override paintOver(p: Painter): void {
        const h = this.heroes[1];
        p.disc({ x: h.x + 16, y: h.y + 10 }, 7, '#ffd36b', '#3a2a08');
        if (this.seen) p.limit(this.king, 42, '#ffffff', { dash: [], alpha: 0.5 + Math.sin(this.time * 8) * 0.3, width: 3 });
    }
}

class OwnShadowDemo extends LampWorld {
    private readonly lamp: Lamp;
    private readonly shades: DemoFoe[] = [];
    private pinned = 0;
    private shown = false;

    constructor() {
        super(own(paint(room(19, 13), [3, 3, 1, 1, Rock], [15, 3, 1, 1, Rock], [3, 9, 1, 1, Rock], [15, 9, 1, 1, Rock])));
        this.lamp = this.addLamp(tile(9, 6), true, 430);
        this.addHero(tile(14, 6), 'warrior', { goal: tile(14, 6) });
        this.shades.push(this.addFoe(tile(17, 9.5), CONCEPT_SPRITES.shade, { name: 'Shade', r: 20, maxHp: 30, speed: 58, ring: VIOLET }));
        this.status = 'Far from the lamp your shadow is long, and it can step on it';
        this.after(6.5, () => {
            this.shown = true;
            this.status = 'Close to the lamp it is short. Keep the lamp between you and it';
        });
        this.after(13, () => {
            this.shades.push(this.addFoe(tile(1.5, 2), CONCEPT_SPRITES.shade, { name: 'Shade', r: 20, maxHp: 30, speed: 50, ring: VIOLET }));
            this.status = 'Two of them: now circle the lamp';
        });
    }

    /** Longer the further you stand from the lamp. */
    private shadowLength(h: Vec): number {
        return clamp(dist(h, this.lamp) * 0.95, 30, 230);
    }

    private tip(h: Vec): Vec {
        const a = Math.atan2(h.y - this.lamp.y, h.x - this.lamp.x);
        const l = this.shadowLength(h) * 0.8;
        return { x: h.x + Math.cos(a) * l, y: h.y + Math.sin(a) * l };
    }

    override update(dt: number): void {
        const { hero, lamp } = this;
        this.pinned = Math.max(0, this.pinned - dt);
        hero.held = this.pinned > 0;
        const tip = this.tip(hero);
        if (this.shown) {
            // Stay on the far side of the lamp from the nearest shade.
            const near = this.shades.reduce((a, b) => (dist(a, tip) < dist(b, tip) ? a : b));
            const a = Math.atan2(lamp.y - near.y, lamp.x - near.x);
            hero.goal = { x: lamp.x + Math.cos(a) * 62, y: lamp.y + Math.sin(a) * 62 };
        }
        for (const s of this.shades) {
            if (this.pinned > 0) continue;
            this.moveFoe(s, tip, s.speed, dt);
            // Anywhere along the shadow counts, not only the tip.
            const along = clamp(((s.x - hero.x) * (tip.x - hero.x) + (s.y - hero.y) * (tip.y - hero.y)) / Math.max(1, dist(tip, hero) ** 2), 0, 1);
            const on = { x: hero.x + (tip.x - hero.x) * along, y: hero.y + (tip.y - hero.y) * along };
            if (dist(on, s) < 16 + along * 12) {
                this.pinned = 2;
                this.say(hero, 'PINNED', VIOLET, 20, 1.6);
                this.ring(s, 40, VIOLET);
                this.after(2, () => {
                    const away = Math.atan2(s.y - hero.y, s.x - hero.x);
                    s.x = clamp(s.x + Math.cos(away) * 150, 60, this.width - 60);
                    s.y = clamp(s.y + Math.sin(away) * 150, 60, this.height - 60);
                });
            }
        }
    }

    override paintUnder(p: Painter): void {
        p.darkness(this.night, this.lights());
        const quad = shadowQuad(this.lamp, this.hero, HERO_RADIUS * 0.8, this.shadowLength(this.hero));
        p.poly(quad, this.pinned > 0 ? 'rgba(120,80,220,0.7)' : 'rgba(12,6,26,0.72)', this.pinned > 0 ? VIOLET : 'rgba(201,179,255,0.35)', 2);
        this.paintLamps(p);
    }

    override paintOver(p: Painter): void {
        if (this.pinned > 0) p.limit(this.hero, 28, VIOLET, { dash: [3, 5], width: 3 });
    }
}

class DoubleDemo extends LampWorld {
    private readonly trails: Vec[][] = [[], []];
    private readonly doubles: DemoFoe[] = [];
    private readonly king: DemoFoe;
    /** Steps the double is behind. */
    private static readonly LAG = 180;

    constructor() {
        super(own(paint(room(19, 13), [8, 5, 1, 1, Brick], [10, 5, 1, 1, Brick], [8, 7, 1, 1, Brick], [10, 7, 1, 1, Brick])));
        this.night = 0.62;
        this.addLamp(tile(9, 6), true, 520);
        this.king = this.addFoe(tile(9, 2.2), CONCEPT_SPRITES.shadowKing, { name: 'The King’s Shadow', r: 32, maxHp: 420, hp: 125, ring: VIOLET });
        this.addHero(tile(4, 4), 'warrior', { goal: tile(4, 9) });
        this.addHero(tile(14, 9), 'ranger', { goal: tile(14, 4) });
        this.status = 'Your shadows get up';
        this.after(2.8, () => {
            this.status = 'Each one does what you did three seconds ago. Do not go back that way';
            this.heroes.forEach((h, i) => {
                this.doubles.push(this.addFoe(this.trails[i][0], CONCEPT_SPRITES.shade, { r: HERO_RADIUS, showBar: false, ring: VIOLET, alpha: 0.85, ghost: true }));
                this.burst(h, VIOLET, 50);
            });
        });
        const loop = [tile(4, 9), tile(9, 10), tile(14, 9), tile(14, 4), tile(9, 4), tile(4, 4)];
        this.every(0.5, 3.1, (n) => this.heroes.forEach((h, i) => (h.goal = loop[(n + i * 3) % loop.length])));
        this.every(4, 3.4, (n) => {
            const h = this.heroes[n % 2];
            this.strike({ kind: 'circle', x: h.x, y: h.y, r: 56 }, 1.3, { color: VIOLET });
        });
        this.hazards.push((x, y, ahead) => {
            if (!this.doubles.length) return 0;
            let worst = 0;
            for (const trail of this.trails) {
                const at = trail[Math.min(trail.length - 1, Math.round(ahead * 60))];
                if (at) worst = Math.max(worst, HERO_RADIUS * 2 + 6 - Math.hypot(at.x - x, at.y - y));
            }
            return worst;
        });
    }

    override update(dt: number): void {
        this.heroes.forEach((h, i) => {
            const trail = this.trails[i];
            trail.push({ x: h.x, y: h.y });
            if (trail.length > DoubleDemo.LAG) trail.shift();
            const double = this.doubles[i];
            if (double) {
                double.x = trail[0].x;
                double.y = trail[0].y;
                for (const other of this.heroes) {
                    if (dist(double, other) > HERO_RADIUS * 1.5 || other.flash > 0) continue;
                    this.hurtHero(other, 6);
                    other.flash = 1;
                }
            }
            this.fireAt(h, this.king, dt, { every: 1.5, range: 700 });
        });
    }

    override paintUnder(p: Painter): void {
        p.darkness(this.night, this.lights());
        this.paintLamps(p);
        if (!this.doubles.length) return;
        for (const trail of this.trails) {
            for (let i = 0; i < trail.length; i += 9) p.disc(trail[i], 3.2, `rgba(201,179,255,${0.75 - (i / trail.length) * 0.55})`);
        }
    }
}

class EclipseDemo extends LampWorld {
    private readonly king: DemoFoe;
    private static readonly POOL = 128;

    constructor() {
        super(own(paint(room(21, 12), [5, 2, 1, 1, Rock], [15, 2, 1, 1, Rock], [5, 9, 1, 1, Rock], [15, 9, 1, 1, Rock])));
        this.night = 0.86;
        this.king = this.addFoe(tile(10, 1.8), CONCEPT_SPRITES.shadowKing, { name: 'The King’s Shadow', r: 32, maxHp: 420, hp: 120, ring: VIOLET, ghost: true });
        this.addHero(tile(9, 6), 'warrior');
        this.addHero(tile(12, 6), 'ranger');
        this.status = 'Eclipse. Only the chandelier is left, and it is swinging';
        this.hazards.push((x, y, ahead) => {
            const c = this.pool(this.time + ahead);
            return Math.hypot(x - c.x, y - c.y) - (EclipseDemo.POOL - HERO_RADIUS - 8);
        });
        this.every(3, 3.4, () => {
            this.strike({ kind: 'ring', x: 0, y: 0, r0: EclipseDemo.POOL, r1: 1200 }, 2, {
                color: VIOLET,
                foretold: true,
                track: (s, dt) => Object.assign(s.shape, this.pool(this.time + dt)),
                onLand: () => (this.status = 'Everything in the dark is hit at once. Stay with the light'),
            });
        });
        this.every(4.6, 6.8, () => {
            const c = this.pool(this.time + 1.4);
            this.strike({ kind: 'circle', x: c.x, y: c.y - 62, r: 42 }, 1.4);
        });
    }

    /** Where the light falls at time `t`. */
    private pool(t: number): Vec {
        return { x: this.width / 2 + Math.sin(t * 0.36) * 205, y: this.height / 2 + 20 + Math.sin(t * 0.72) * 34 };
    }

    override update(dt: number): void {
        const c = this.pool(this.time);
        this.heroes.forEach((h, i) => {
            h.goal = { x: c.x + (i ? 58 : -58), y: c.y + 20 };
            // In the light you are quick, in the dark you are slow.
            h.tempo = dist(h, c) < EclipseDemo.POOL ? 1.25 : 0.6;
            this.fireAt(h, this.king, dt, { every: 1.1, range: 700 });
        });
    }

    override paintUnder(p: Painter): void {
        const c = this.pool(this.time);
        p.darkness(this.night, [{ x: c.x, y: c.y, r: EclipseDemo.POOL * 1.5, strength: 1, glow: 'rgba(255,190,90,0.3)' }]);
        p.limit(c, EclipseDemo.POOL, '#ffd36b', { alpha: 0.8 });
        for (const h of this.heroes) p.poly(shadowQuad(c, h, HERO_RADIUS * 0.8, 40), 'rgba(12,6,26,0.55)');
    }

    override paintOver(p: Painter): void {
        const c = this.pool(this.time);
        const hook = { x: this.width / 2, y: -20 };
        const lampAt = { x: c.x, y: c.y - 74 };
        p.chain(hook, lampAt, { alpha: 0.75 });
        p.rect(lampAt.x - 30, lampAt.y - 4, 60, 8, '#7a5a22', '#2a1c08', 4);
        for (const dx of [-24, 0, 24]) p.disc({ x: lampAt.x + dx, y: lampAt.y - 9 }, 5, '#ffd36b');
    }
}

/** Mission-sized enemies: one puts lamps out, one carries light you can use. */
class SnuffDemo extends LampWorld {
    private readonly snuffer: DemoFoe;
    private readonly lighter: DemoFoe;
    private target = 0;
    private work = 0;
    private relight = 0;
    private readonly glow: Lamp;

    constructor() {
        super(own(paint(room(20, 11), [1, 5, 18, 1, Dirt], [6, 1, 1, 2, Brick], [13, 1, 1, 2, Brick], [6, 8, 1, 2, Brick], [13, 8, 1, 2, Brick])));
        for (const c of [3, 9.5, 16]) this.addLamp(tile(c, 1.8), true, 250);
        this.snuffer = this.addFoe(tile(2, 6), CONCEPT_SPRITES.snuffer, { name: 'Snuffer', r: 20, maxHp: 44, speed: 52, ring: VIOLET });
        this.lighter = this.addFoe(tile(18, 7), CONCEPT_SPRITES.lamplighter, { name: 'Lamplighter', r: 20, maxHp: 42, speed: 40 });
        this.addHero(tile(9, 8), 'warrior', { goal: tile(9, 6) });
        this.glow = this.addLamp(this.lighter, true, 170);
        this.status = 'The Snuffer goes from lamp to lamp';
    }

    override update(dt: number): void {
        const { snuffer, lighter, hero } = this;
        this.moveFoe(lighter, tile(this.time % 24 < 12 ? 4 : 17, 7), lighter.speed, dt);
        this.glow.x = lighter.x + 14;
        this.glow.y = lighter.y;
        const fixed = this.lamps.slice(0, 3);
        const aim = fixed[this.target];
        if (snuffer.hp <= 0) {
            if (!snuffer.hidden) {
                snuffer.hidden = true;
                this.burst(snuffer, VIOLET, 80, 18);
                this.status = 'Gone. Stand by a lamp for two seconds to light it again';
            }
        } else if (this.moveFoe(snuffer, { x: aim.x, y: aim.y + 40 }, snuffer.speed, dt)) {
            this.work += dt;
            if (this.work > 1.6) {
                this.work = 0;
                aim.lit = false;
                this.ring(aim, 60, VIOLET);
                this.target = (this.target + 1) % 3;
                if (this.target === 1) this.status = 'The Lamplighter is an enemy too, but its light is still light';
            }
        }
        const dark = fixed.find((l) => !l.lit);
        const hunting = snuffer.hp > 0 && this.time > 7;
        if (hunting) hero.goal = { x: snuffer.x - 110, y: snuffer.y + 70 };
        else if (dark) {
            hero.goal = { x: dark.x, y: dark.y + 46 };
            this.relight = dist(hero, dark) < 60 ? this.relight + dt : 0;
            if (this.relight > 2) {
                dark.lit = true;
                this.relight = 0;
                this.ring(dark, 80, '#ffd36b');
            }
        }
        this.fireAt(hero, snuffer.hp > 0 ? snuffer : undefined, dt, { every: this.time > 7 ? 0.7 : 2 });
    }

    override paintUnder(p: Painter): void {
        p.darkness(this.night, [...this.lights(), { x: this.hero.x, y: this.hero.y, r: 90, strength: 0.6 }]);
        this.paintLamps(p);
        if (this.work > 0) p.clock({ x: this.lamps[this.target].x, y: this.lamps[this.target].y - 28 }, 9, 1 - this.work / 1.6, VIOLET);
        if (this.relight > 0) p.clock({ x: this.hero.x, y: this.hero.y - 46 }, 9, this.relight / 2, '#ffd36b');
    }
}

export const SHADOW_DEMOS: readonly DemoDef[] = [
    {
        id: 'reach',
        title: 'Its arms are the shadows you make',
        caption: 'It can only strike along its own shadow, and it has one shadow for every lamp that is lit. More light means you see more, and it reaches more. No light at all means it reaches everywhere.',
        howTo: 'Click a lamp to light it or put it out. Hold the mouse button to lead the hero.',
        notes: ['Stand between it and the lamp: a shadow never points towards its light.', 'You will want one or two lamps. Which ones is up to you, and it keeps moving.', 'Light has been the good thing in every mission so far. Here it is a choice.'],
        cols: 20,
        rows: 13,
        seconds: 26,
        create: () => new ReachDemo(),
    },
    {
        id: 'crosslight',
        title: 'Light it from both sides',
        caption: 'Lit from one side, it is only a shadow and attacks pass through. Carry a lantern round to the other side and it turns solid.',
        notes: ['One player becomes the lantern, and is chased for it.', 'Alone, you set the lantern down and fight from beside it.'],
        cols: 19,
        rows: 12,
        seconds: 28,
        create: () => new CrosslightDemo(),
    },
    {
        id: 'ownshadow',
        title: 'Mind your own shadow',
        caption: 'You have a shadow too. If a Shade steps on it, you are pinned. Far from the lamp it is long and easy to catch. Close to the lamp it is short. The first few seconds show what goes wrong.',
        cols: 19,
        rows: 13,
        seconds: 30,
        create: () => new OwnShadowDemo(),
    },
    {
        id: 'double',
        title: 'Your shadow gets up',
        caption: 'In the last phase it takes your own shadows from you. Each follows the path you walked three seconds ago, so wherever you have just been is dangerous.',
        notes: ['The dots show the way it will come.', 'In turn based play this reads very well: it does your last round again.'],
        cols: 19,
        rows: 13,
        seconds: 28,
        create: () => new DoubleDemo(),
    },
    {
        id: 'eclipse',
        title: 'Eclipse',
        caption: 'Its biggest attack. Every lamp goes out except the chandelier, which it has set swinging. The dark is hit all at once. Walk with the light. In the light you are quick, in the dark you are slow.',
        cols: 21,
        rows: 12,
        seconds: 30,
        create: () => new EclipseDemo(),
    },
    {
        id: 'snuff',
        title: 'The Snuffer and the Lamplighter',
        caption: 'The small enemies on the way there. One puts your lamps out. The other is a husk still doing its rounds, and the light it carries works for you too, so you may want to kill it last.',
        cols: 20,
        rows: 11,
        seconds: 24,
        create: () => new SnuffDemo(),
    },
];
