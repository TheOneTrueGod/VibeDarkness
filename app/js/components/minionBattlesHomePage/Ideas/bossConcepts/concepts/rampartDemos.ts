/** Playable sketches of the Rampart: a boss that chases, and leaves the ground different behind it. */
import { TerrainType } from '../../../../../games/minion_battles/terrain/TerrainType';
import { CONCEPT_SPRITES } from '../conceptSprites';
import { DemoWorld, HERO_RADIUS, TILE, tile, type DemoDef, type DemoFoe, type DemoHero } from '../demo/demoWorld';
import type { Painter } from '../demo/painter';
import { clamp, dist, type Vec } from '../demo/shapes';
import { own, paint, room } from '../demo/rooms';

const { Brick, Dirt, Grass, Gravel, Rock, ShallowWater, ThickGrass, Water } = TerrainType;

/** Three tiles across: bigger than any unit in the game today. */
const BODY = 60;
const EMBER = '#ff7a3d';

/** Solid ground it cannot walk over without breaking. */
function solid(type: TerrainType): boolean {
    return type === Brick || type === Rock;
}

/** Outside the west wall: curtain, moat, road, trees. `cols` long. */
function outside(cols: number, rows: number) {
    let t = paint(
        room(cols, rows, { floor: Grass, wall: null }),
        [0, 0, cols, 1, Brick],
        [0, 1, cols, 1, Water],
        [0, 2, cols, 1, ShallowWater],
        [0, 7, cols, 2, Dirt],
    );
    for (let c = 6; c < cols - 4; c += 9) t = paint(t, [c, 4, 3, 1, ThickGrass], [c + 4, 10, 3, 2, ThickGrass], [c + 5, 4, 1, 1, Rock], [c + 1, 10, 1, 1, Rock]);
    return own(t);
}

class ChaseDemo extends DemoWorld {
    private readonly boss: DemoFoe;
    private readonly walls: { col: number; gap: number }[] = [];
    private ploughed = -1;

    constructor() {
        super(outside(76, 12));
        this.dim = 0.26;
        this.boss = this.addFoe({ x: 60, y: 7.7 * TILE }, CONCEPT_SPRITES.rampart, { name: 'The Rampart', r: BODY, maxHp: 320, speed: 58 });
        this.addHero(tile(8, 6), 'warrior');
        this.addHero(tile(10, 8), 'ranger');
        this.hazards.push((x, y, ahead) => BODY + HERO_RADIUS + 26 - Math.hypot(x - (this.boss.x + this.boss.speed * ahead), y - this.boss.y));
        this.status = 'It never stops. Fight while you give ground';
        this.every(2.5, 8, () => this.slam());
        this.every(4.6, 8, (n) => this.raise([5, 9, 4, 8][n % 4]));
    }

    private slam(): void {
        const { boss } = this;
        this.status = 'The drawbridge comes down in front of it';
        this.strike({ kind: 'lane', x0: boss.x, y0: boss.y, x1: boss.x + 330, y1: boss.y, w: 110 }, 1.6, {
            track: (s) => Object.assign(s.shape, { x0: boss.x, x1: boss.x + 330 }),
            onLand: () => this.burst({ x: boss.x + 250, y: boss.y }, '#c9b79a', 90, 16),
        });
    }

    /** A wall comes up across the road, two tiles short of closed. */
    private raise(gap: number): void {
        const col = Math.floor((this.boss.x + 720) / TILE);
        if (col >= this.terrain[0].length - 2) return;
        this.status = 'A wall rises ahead, with one way through';
        this.walls.push({ col, gap });
        for (let row = 3; row < 12; row++) {
            if (row === gap || row === gap + 1) continue;
            const at = tile(col, row);
            this.strike({ kind: 'circle', ...at, r: 18 }, 1.5, { damage: 0, color: '#c9b79a', quiet: true, onLand: () => this.setTerrain(col, row, Brick) });
        }
    }

    /** Everything under it is ground to gravel; stone is heaped at the edges of the furrow. */
    private plough(): void {
        const col = Math.floor((this.boss.x + BODY * 0.7) / TILE);
        if (col === this.ploughed) return;
        this.ploughed = col;
        const mid = Math.floor(this.boss.y / TILE);
        let broke = false;
        for (let row = mid - 1; row <= mid + 1; row++) {
            broke ||= solid(this.terrain[row]?.[col] ?? Grass);
            this.setTerrain(col, row, Gravel);
        }
        if (col % 3 === 0) this.setTerrain(col - 1, mid - 2, Rock);
        if (col % 4 === 1) this.setTerrain(col - 1, mid + 2, Rock);
        if (broke) this.burst({ x: col * TILE, y: this.boss.y }, '#c9b79a', 100, 18);
    }

    override update(dt: number): void {
        const { boss } = this;
        boss.x += boss.speed * dt;
        this.plough();
        this.heroes.forEach((h, i) => {
            const next = this.walls.find((w) => (w.col + 1) * TILE > h.x - 12);
            const ahead = boss.x + 350 + i * 50;
            h.goal = { x: ahead, y: (i ? 9.3 : 5.6) * TILE };
            if (next && next.col * TILE < ahead + 60) {
                // Line up with the gap first, then go through it.
                const gapY = (next.gap + 1) * TILE;
                const linedUp = Math.abs(h.y - gapY) < 14;
                h.goal = { x: linedUp ? (next.col + 2) * TILE : Math.min(h.x, next.col * TILE - 24), y: gapY };
            }
            this.fireAt(h, boss, dt, { every: 1.1, range: 700, damage: 2 });
        });
        this.view.x = clamp(boss.x - 130, 0, this.width - 20 * TILE);
    }
}

class BaitDemo extends DemoWorld {
    private readonly boss: DemoFoe;
    private readonly towers = [tile(16, 2), tile(3, 9), tile(16, 9), tile(3, 2)].map((t) => ({ x: t.x + 20, y: t.y + 20, standing: true }));
    private aim = 0;
    private speedNow = 0;
    private charging = false;
    private downFor = 0;
    private plates = 3;

    constructor() {
        super(own(paint(room(21, 13, { floor: Grass, wall: null }), ...[[16, 2], [3, 9], [16, 9], [3, 2]].map(([c, r]) => [c, r, 2, 2, Brick] as const))));
        this.dim = 0.26;
        this.boss = this.addFoe(tile(10, 6), CONCEPT_SPRITES.rampart, { name: 'The Rampart', r: BODY, maxHp: 320 });
        this.addHero(tile(12, 3), 'warrior');
        this.addHero(tile(8, 9), 'ranger');
        this.hazards.push((x, y, ahead) => {
            if (!this.charging) return 0;
            const t = this.towers[this.aim];
            const a = Math.atan2(t.y - this.boss.y, t.x - this.boss.x);
            const along = (x - this.boss.x) * Math.cos(a) + (y - this.boss.y) * Math.sin(a);
            const off = Math.abs((x - this.boss.x) * Math.sin(a) - (y - this.boss.y) * Math.cos(a));
            return along > -BODY && ahead < 1.2 ? BODY + 24 - off : 0;
        });
        this.after(0.8, () => this.lineUp(0));
    }

    private lineUp(i: number): void {
        this.aim = i % this.towers.length;
        const t = this.towers[this.aim];
        if (i > 0 && i % this.towers.length === 0) return;
        this.status = 'Stand in front of a tower and it will line up on you';
        const { boss } = this;
        const a = Math.atan2(t.y - boss.y, t.x - boss.x);
        const d = dist(t, boss);
        const side = { x: -Math.sin(a), y: Math.cos(a) };
        const at = { x: boss.x + Math.cos(a) * (d - 90), y: boss.y + Math.sin(a) * (d - 90) };
        this.heroes[0].goal = at;
        this.heroes[1].goal = { x: boss.x + side.x * 170 + Math.cos(a) * 60, y: boss.y + side.y * 170 + Math.sin(a) * 60 };
        this.after(2.6, () => {
            this.strike({ kind: 'lane', x0: boss.x, y0: boss.y, x1: t.x, y1: t.y, w: BODY * 2 }, 1.7, {
                quiet: true,
                onLand: () => {
                    this.charging = true;
                    this.speedNow = 50;
                    this.status = 'The longer it runs, the faster it gets';
                },
            });
        });
    }

    override onHeroShotLands(foe: DemoFoe, damage: number): void {
        if (this.downFor > 0) this.hurtFoe(foe, damage * 2);
        else this.hurtFoe(foe, 1, 'armour', '#c9b79a');
    }

    override update(dt: number): void {
        const { boss } = this;
        const t = this.towers[this.aim];
        if (this.charging) {
            this.speedNow += 300 * dt;
            this.moveFoe(boss, t, this.speedNow, dt);
            if (dist(boss, t) < BODY + 26) {
                this.charging = false;
                t.standing = false;
                this.downFor = 4;
                this.plates = Math.max(0, this.plates - 1);
                this.speedNow = 0;
                this.status = 'Crash. A plate falls off and it is stunned: hit it now';
                const col = Math.floor(t.x / TILE) - 1;
                const row = Math.floor(t.y / TILE) - 1;
                [[0, 0, Rock], [1, 0, Gravel], [0, 1, Gravel], [1, 1, Rock], [-1, 1, Gravel], [2, 0, Rock]].forEach(([c, r, type]) => this.setTerrain(col + c, row + r, type));
                this.burst(boss, '#c9b79a', 150, 26, 0.9);
                this.say(boss, 'CRASH', '#ffe08a', 26, 1.4);
                this.hurtFoe(boss, 20, '');
                const side = Math.sign(this.width / 2 - boss.x) || 1;
                this.heroes.forEach((h, i) => (h.goal = { x: boss.x + side * 170, y: boss.y + (i ? 60 : -60) }));
            }
        } else if (this.downFor > 0) {
            this.downFor -= dt;
            if (this.downFor <= 0) this.after(0.1, () => this.lineUp(this.aim + 1));
        } else if (dist(boss, tile(10, 6)) > 4 && !this.strikes.length) {
            this.moveFoe(boss, tile(10, 6), 120, dt);
        }
        for (const h of this.heroes) this.fireAt(h, boss, dt, { every: this.downFor > 0 ? 0.5 : 1.5, range: 700, damage: 2 });
    }

    override paintUnder(p: Painter): void {
        this.towers.forEach((t, i) => {
            if (t.standing) p.limit(t, 44, i === this.aim ? '#ffe08a' : 'rgba(255,255,255,0.35)', { dash: [4, 6] });
        });
        if (this.charging) {
            const t = this.towers[this.aim];
            const a = Math.atan2(t.y - this.boss.y, t.x - this.boss.x);
            for (let i = 1; i <= 4; i++) {
                p.disc({ x: this.boss.x - Math.cos(a) * i * this.speedNow * 0.06, y: this.boss.y - Math.sin(a) * i * this.speedNow * 0.06 }, BODY * (1 - i * 0.12), `rgba(255,122,61,${0.2 - i * 0.04})`);
            }
        }
    }

    override paintOver(p: Painter): void {
        const { ctx } = p;
        ctx.save();
        ctx.lineWidth = 8;
        for (let i = 0; i < 3; i++) {
            const a = -Math.PI / 2 + (i * Math.PI * 2) / 3;
            ctx.strokeStyle = i < this.plates ? '#c9b79a' : 'rgba(255,122,61,0.35)';
            ctx.beginPath();
            ctx.arc(this.boss.x, this.boss.y, BODY + 8, a + 0.12, a + (Math.PI * 2) / 3 - 0.12);
            ctx.stroke();
        }
        ctx.restore();
    }
}

interface MovingWall {
    x: number;
    /** Middle of the gap. */
    gap: number;
    /** -1 moves left, 1 right. */
    dir: number;
}

class RaiseDemo extends DemoWorld {
    private readonly walls: MovingWall[] = [];
    private static readonly SPEED = 44;
    private static readonly THICK = 36;
    private static readonly GAP = 46;

    constructor() {
        super(own(paint(room(20, 12), [1, 5, 18, 2, Dirt])));
        this.addHero(tile(6, 5), 'warrior');
        this.addHero(tile(5, 7), 'ranger');
        this.status = 'A wall slides down the hall. Find the gap';
        this.every(0.5, 8.2, (n) => {
            const dir = n % 2 ? 1 : -1;
            this.walls.push({ x: dir < 0 ? 19 * TILE : TILE, gap: [3.5, 8.5, 5, 9][n % 4] * TILE, dir });
        });
        this.hazards.push((x, y, ahead) => {
            let worst = 0;
            for (const w of this.walls) {
                const wx = w.x + w.dir * RaiseDemo.SPEED * ahead;
                const near = RaiseDemo.THICK / 2 + HERO_RADIUS + 6 - Math.abs(x - wx);
                const outsideGap = Math.abs(y - w.gap) - (RaiseDemo.GAP - HERO_RADIUS + 4);
                worst = Math.max(worst, Math.min(near, outsideGap));
            }
            return worst;
        });
    }

    override extraBlocked(x: number, y: number, body: number): boolean {
        return this.walls.some((w) => Math.abs(x - w.x) < RaiseDemo.THICK / 2 + body && Math.abs(y - w.gap) > RaiseDemo.GAP - body);
    }

    override update(dt: number): void {
        for (let i = this.walls.length - 1; i >= 0; i--) {
            const w = this.walls[i];
            w.x += w.dir * RaiseDemo.SPEED * dt;
            if (w.x < TILE * 0.5 || w.x > this.width - TILE * 0.5) this.walls.splice(i, 1);
        }
        this.heroes.forEach((h, i) => {
            const coming = this.walls
                .filter((w) => (w.x - h.x) * -w.dir > -30)
                .sort((a, b) => Math.abs(a.x - h.x) - Math.abs(b.x - h.x))[0];
            h.goal = coming ? { x: h.x - coming.dir * 14, y: coming.gap } : { x: (coming ? 0 : 6 + i * 5) * TILE, y: 6 * TILE };
            for (const w of this.walls) {
                // Too slow: carried along until there is nowhere left to go.
                const inWall = Math.abs(h.x - w.x) < RaiseDemo.THICK / 2 + 14 && Math.abs(h.y - w.gap) > RaiseDemo.GAP - 12;
                if (!inWall) continue;
                h.x = clamp(w.x + w.dir * (RaiseDemo.THICK / 2 + 14), TILE + 14, this.width - TILE - 14);
                if (h.x <= TILE + 15 || h.x >= this.width - TILE - 15) this.hurtHero(h, 12);
            }
        });
    }

    override paintOver(p: Painter): void {
        const half = RaiseDemo.THICK / 2;
        for (const w of this.walls) {
            const parts = [
                [TILE, w.gap - RaiseDemo.GAP],
                [w.gap + RaiseDemo.GAP, this.height - TILE],
            ];
            for (const [y0, y1] of parts) {
                p.rect(w.x - half - 3, y0, half * 2 + 6, y1 - y0, 'rgba(0,0,0,0.4)');
                p.rect(w.x - half, y0, half * 2, y1 - y0, '#80594f', '#3b2622', 0, 3);
                for (let y = y0 + 14; y < y1; y += 14) p.line({ x: w.x - half + 2, y }, { x: w.x + half - 2, y }, 'rgba(40,22,18,0.6)', 2);
            }
            p.line({ x: w.x, y: w.gap }, { x: w.x + w.dir * 26, y: w.gap }, EMBER, 4);
            p.poly([{ x: w.x + w.dir * 36, y: w.gap }, { x: w.x + w.dir * 22, y: w.gap - 8 }, { x: w.x + w.dir * 22, y: w.gap + 8 }], EMBER);
        }
    }
}

class RubbleDemo extends DemoWorld {
    private readonly face: DemoFoe;
    private readonly slabs: { col: number; row: number }[] = [];

    constructor() {
        super(own(room(18, 12)));
        this.face = this.addFoe({ x: 17.1 * TILE, y: 6 * TILE }, CONCEPT_SPRITES.rampart, { name: 'The wall', r: 44, maxHp: 320, showBar: false });
        this.addHero(tile(5, 4), 'warrior');
        this.addHero(tile(7, 8), 'ranger');
        this.every(0.8, 11, (n) => this.cycle(n));
    }

    private cycle(n: number): void {
        this.status = 'Stone falls where the shadows are, and stays there';
        const spots = n % 2 ? [[6, 2], [10, 5], [7, 8]] : [[8, 3], [11, 8], [6, 6]];
        spots.forEach(([col, row], i) =>
            this.after(i * 1, () =>
                this.strike({ kind: 'circle', x: (col + 0.5) * TILE, y: (row + 1) * TILE, r: 52 }, 1.3, {
                    onLand: () => {
                        this.setTerrain(col, row, Rock);
                        this.setTerrain(col, row + 1, Rock);
                        this.slabs.push({ col, row });
                        this.burst({ x: (col + 0.5) * TILE, y: (row + 1) * TILE }, '#c9b79a', 70, 14);
                    },
                }),
            ),
        );
        this.after(4.2, () => {
            this.status = 'Arrow slits open. Get behind what just fell on you';
            this.heroes.forEach((h, i) => {
                const s = this.slabs[i === 0 ? 0 : 1];
                if (s) h.goal = { x: (s.col - 0.75) * TILE, y: (s.row + 1) * TILE };
            });
            for (let row = 1; row < 11; row++) {
                const stop = this.slabs.filter((s) => row === s.row || row === s.row + 1).reduce((c, s) => Math.max(c, s.col + 1), 1);
                this.strike({ kind: 'lane', x0: 16.4 * TILE, y0: (row + 0.5) * TILE, x1: stop * TILE, y1: (row + 0.5) * TILE, w: TILE }, 3.2, { active: 0.35, color: EMBER });
            }
        });
        this.after(8.6, () => {
            this.status = 'The arrows break the cover up, so it never lasts';
            for (const s of this.slabs.splice(0)) {
                this.setTerrain(s.col, s.row, Gravel);
                this.setTerrain(s.col, s.row + 1, Gravel);
                this.burst({ x: (s.col + 0.5) * TILE, y: (s.row + 1) * TILE }, '#9a8c72', 60);
            }
            this.heroes[0].goal = tile(5, 4);
            this.heroes[1].goal = tile(7, 8);
        });
    }

    override update(dt: number): void {
        for (const h of this.heroes) this.fireAt(h, this.face, dt, { every: 2, range: 700 });
    }
}

class FloodDemo extends DemoWorld {
    private readonly boss: DemoFoe;
    private readonly flood: { col: number; row: number; at: number; deep: boolean }[] = [];
    private broken = false;
    private target: Vec = tile(5, 8);

    constructor() {
        super(own(paint(room(21, 13, { floor: Grass, wall: null }), [0, 0, 21, 1, Brick], [0, 1, 21, 2, Water], [0, 3, 21, 1, Rock], [0, 8, 21, 2, Dirt], [16, 5, 1, 1, Rock], [4, 11, 1, 1, Rock], [12, 11, 2, 1, ThickGrass], [15, 6, 5, 4, Dirt])));
        this.dim = 0.26;
        this.boss = this.addFoe(tile(3, 8), CONCEPT_SPRITES.rampart, { name: 'The Rampart', r: BODY, maxHp: 320, speed: 64 });
        this.addHero(tile(11, 7), 'warrior', { goal: tile(11, 6) });
        this.addHero(tile(13, 9), 'ranger', { goal: tile(13, 9) });
        this.hazards.push((x, y, ahead) => {
            const d = Math.max(1, dist(this.target, this.boss));
            const go = Math.min(d, this.pace() * ahead);
            const bx = this.boss.x + ((this.target.x - this.boss.x) / d) * go;
            const by = this.boss.y + ((this.target.y - this.boss.y) / d) * go;
            return BODY + HERO_RADIUS + 22 - Math.hypot(x - bx, y - by);
        });
        this.status = 'Bait it into the moat bank';
        this.strikeBank();
    }

    private strikeBank(): void {
        this.after(1.2, () => {
            this.strike({ kind: 'lane', x0: this.boss.x, y0: this.boss.y, x1: 10 * TILE, y1: 3.6 * TILE, w: BODY * 2 }, 1.8, { quiet: true, onLand: () => (this.target = { x: 9 * TILE, y: 4.4 * TILE }) });
            this.heroes[0].goal = tile(15, 7);
            this.heroes[1].goal = tile(17, 9);
        });
    }

    private pace(): number {
        const under = this.terrainAt(this.boss.x, this.boss.y);
        if (under === ShallowWater || under === Water) return 24;
        return this.broken ? 60 : 190;
    }

    /** Water runs out from the break, one ring of tiles at a time. */
    private breakBank(): void {
        this.broken = true;
        this.status = 'The moat pours out. It can wade, but slowly';
        this.burst(this.boss, '#9fd0ff', 160, 26, 0.9);
        const from = [[9, 3], [10, 3], [8, 3]];
        const seen = new Map<string, number>(from.map(([c, r]) => [`${c},${r}`, 0]));
        const queue = [...from];
        while (queue.length) {
            const [c, r] = queue.shift()!;
            const steps = seen.get(`${c},${r}`)!;
            this.flood.push({ col: c, row: r, at: this.time + steps * 0.32, deep: steps < 2 });
            if (steps >= 9) continue;
            for (const [dc, dr] of [[0, 1], [1, 0], [-1, 0]]) {
                const key = `${c + dc},${r + dr}`;
                const type = this.terrain[r + dr]?.[c + dc];
                if (type === undefined || type === Rock || type === Brick || seen.has(key) || c + dc > 14) continue;
                seen.set(key, steps + 1);
                queue.push([c + dc, r + dr]);
            }
        }
    }

    override update(dt: number): void {
        const { boss } = this;
        const there = this.moveFoe(boss, this.target, this.pace(), dt);
        if (there && !this.broken && this.target.y < 5 * TILE) {
            this.breakBank();
            this.after(2.4, () => (this.target = tile(17, 7)));
        }
        for (let i = this.flood.length - 1; i >= 0; i--) {
            const f = this.flood[i];
            if (f.at > this.time) continue;
            this.setTerrain(f.col, f.row, f.deep ? Water : ShallowWater);
            this.flood.splice(i, 1);
        }
        const wading = this.broken && this.pace() < 30;
        if (wading && this.time > 7) this.status = 'Up to its gate in water: this is when you hit it';
        for (const h of this.heroes) this.fireAt(h, boss, dt, { every: wading ? 0.7 : 1.5, range: 700, damage: wading ? 5 : 2 });
        if (boss.x > 14 * TILE) this.moveAway();
    }

    private moveAway(): void {
        this.heroes.forEach((h: DemoHero, i) => (h.goal = tile(18, i ? 11 : 4)));
    }
}

export const RAMPART_DEMOS: readonly DemoDef[] = [
    {
        id: 'chase',
        title: 'The chase',
        caption: 'It walks a little slower than you run, and it does not stop. Behind it the grass is a furrow of gravel with stone heaped at the edges. Ahead of you, walls come out of the ground with one gap in them.',
        notes: [
            'You always know where it is going. The question is how much of your round to spend hitting it.',
            'The walls it raises stay until it walks through them.',
            'Everything it does to the ground is still there on the way back.',
        ],
        cols: 20,
        rows: 12,
        seconds: 32,
        create: () => new ChaseDemo(),
    },
    {
        id: 'bait',
        title: 'Bait it into a tower',
        caption: 'Stand in front of something solid. It lines up, starts slow, and gets faster the further it runs. Step aside, and it hits the tower instead: one plate gone, and four seconds of open health.',
        notes: ['Damage without a crash only scratches the armour.', 'Speed that builds and resets is this wing’s way of teaching time dilation.', 'Each tower works once. When they are gone, so is the easy way.'],
        cols: 21,
        rows: 13,
        seconds: 34,
        create: () => new BaitDemo(),
    },
    {
        id: 'raise',
        title: 'The walls have moved',
        caption: 'The same idea with no enemy at all. In the wall walk mission, a wall slides along the gallery at a slow walk. You go through the gap, or it carries you with it.',
        cols: 20,
        rows: 12,
        seconds: 33,
        create: () => new RaiseDemo(),
    },
    {
        id: 'rubble',
        title: 'What falls stays',
        caption: 'Stone drops from the ceiling and becomes real terrain. Then the arrow slits open, and the stone that nearly hit you is the only cover in the room.',
        notes: ['Good players will steer where the stones land.', 'Characters who shape rock can make their own cover.'],
        cols: 18,
        rows: 12,
        seconds: 22,
        create: () => new RubbleDemo(),
    },
    {
        id: 'flood',
        title: 'Break the moat',
        caption: 'Bait a charge into the moat bank and the water comes out over the road. It wades at a crawl. On the way back, that stretch is a lake.',
        cols: 21,
        rows: 13,
        seconds: 24,
        create: () => new FloodDemo(),
    },
];
