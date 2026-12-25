/** Playable sketches of the Jailor's fight: one part at a time, then all of it. Each is a script over `JailorArena`. */
import { TerrainType } from '../../../../../games/minion_battles/terrain/TerrainType';
import { UNIT_SPRITE_URLS } from '../../../../../games/minion_battles/game/units/unit_defs/unitSprites';
import { CONCEPT_SPRITES } from '../conceptSprites';
import { DemoWorld, tile, type DemoDef, type DemoFoe, type DemoHero, type DemoInput } from '../demo/demoWorld';
import type { Painter } from '../demo/painter';
import { clamp, type Vec } from '../demo/shapes';
import { own, room } from '../demo/rooms';
import { IRON, JailorArena, RAT_BITE_SECONDS, paintRatBite, ratBiteAt, type Script } from './jailorArena';

/** Health he loses over each phase in the sketch, as shares of all of it. */
const PHASES = [1, 0.65, 0.3, 0];

/** Chained, with arrows and a trip to earn. */
class ShackleDemo extends JailorArena {
    constructor(players = 1) {
        super({ size: 14, players });
        this.fire = 0.55;
    }

    /** The second chain is the one friends break, or that you break yourself when you are alone. */
    private breaking = false;

    protected override frees(): boolean {
        return this.breaking;
    }

    protected override target(hero: DemoHero): DemoFoe {
        const own = this.chainOf(hero);
        return this.breaking && this.heroes.length === 1 && own && own.total - own.left > 1 ? own.stake : super.target(hero);
    }

    protected override *script(): Script {
        const { hero } = this;
        for (;;) {
            yield* this.stalk(0.8);
            this.breaking = false;
            yield* this.shackle(hero);
            for (const kind of [0, 1, 2, 3]) yield* this.chainAttack(hero, kind);
            yield* this.stalk(2.4);
            this.breaking = true;
            yield* this.shackle(hero);
            this.status = this.heroes.length > 1 ? 'A friend goes for the stake, and leaves him alone meanwhile' : 'Alone: a few hits of your own break the stake';
            for (const kind of [2, 0]) yield* this.chainAttack(hero, kind);
            yield* this.stalk(1.5);
        }
    }
}

/** Two big attacks before he charges, so the trip has to be earned. */
class TripDemo extends JailorArena {
    constructor(players = 1) {
        super({ size: 16, players });
        this.fire = 0.5;
    }

    protected override *script(): Script {
        const { hero } = this;
        for (;;) {
            yield* this.stalk(0.6);
            yield* this.shackle(hero, 12);
            this.status = 'No charge yet: first stay on your feet';
            for (const kind of [0, 3, 2]) yield* this.chainAttack(hero, kind);
            yield* this.rush(hero);
            yield* this.stalk(2);
        }
    }
}

class BellDemo extends JailorArena {
    constructor(players = 1) {
        super({ size: 14, players });
        this.fire = 0.5;
        this.jailor.y -= 60;
    }

    protected override *script(): Script {
        for (let n = 0; ; n++) {
            this.turn = -Math.PI / 2 + n * 0.7;
            yield* this.bell([1, 0, 2][n % 3], n % 2 === 0);
            this.status = 'Arrows do not wait for the bell';
            yield* this.stalk(2.4);
        }
    }
}

class TimeDemo extends JailorArena {
    constructor(players = 1) {
        super({ size: 14, players });
        this.fire = 0.6;
        this.jailor.x = this.centre.x;
        this.jailor.y = this.centre.y;
    }

    protected override *script(): Script {
        for (let n = 0; ; n++) {
            yield* this.serveTime([1, 2, 0][n % 3]);
            this.status = 'Slow heroes, full speed arrows: stay out of the blue third';
            yield* this.slam(this.heroes[n % this.heroes.length]);
            yield* this.stalk(1.6);
            yield* this.slam(this.nearestHero(this.jailor), 84);
            yield* this.stalk(1.4);
        }
    }
}

/** Six sizes of yard and the fire that goes with them, faster than in the fight. */
class WallsDemo extends JailorArena {
    constructor(players = 1) {
        super({ size: 20, players });
        this.fire = 0.12;
    }

    protected override *script(): Script {
        const sizes = [18, 16, 14, 12, 10];
        for (const [i, size] of sizes.entries()) {
            yield* this.stalk(1.6);
            yield* this.slam(this.heroes[i % this.heroes.length], 70 + i * 4);
            yield* this.stalk(0.8);
            yield* this.close(size, 2);
            this.fire = 0.15 + ((i + 1) / sizes.length) * 0.85;
            this.status = `${size} tiles across`;
        }
        for (let i = 0; ; i++) {
            yield* this.slam(this.heroes[i % this.heroes.length], 90);
            yield* this.stalk(1);
        }
    }
}

class RatsDemo extends JailorArena {
    constructor(players = 1) {
        super({ size: 14, players });
        this.fire = 0.2;
    }

    protected override *script(): Script {
        for (let n = 0; ; n++) {
            yield* this.stalk(0.5);
            this.releaseRats(4 + this.heroes.length, n % 4);
            yield 1.4;
            yield* this.slam(this.heroes[n % this.heroes.length], 80);
            yield* this.stalk(1.2);
            yield* this.slam(this.heroes[0], 90);
            yield* this.stalk(3);
        }
    }
}

/** The first three attacks are walked out of, the next three are met with the shield. */
class TallyDemo extends JailorArena {
    constructor(players = 1) {
        super({ size: 14, players });
        this.fire = 0.12;
        this.counting = true;
    }

    protected override *script(): Script {
        const { hero } = this;
        for (;;) {
            hero.stands = false;
            this.status = 'Every clean miss is one mark, and one notch more fire';
            for (let i = 0; i < 3; i++) {
                yield* this.slam(hero, 74);
                yield* this.stalk(0.7);
            }
            hero.stands = true;
            hero.blocks = hero.maxBlocks;
            this.status = 'A blocked attack leaves no mark';
            for (let i = 0; i < 2; i++) {
                yield* this.slam(hero, 74);
                yield* this.stalk(0.9);
            }
            hero.stands = false;
            for (let i = 0; i < 2; i++) {
                yield* this.slam(hero, 74);
                yield* this.stalk(0.7);
            }
            yield* this.stalk(4.5);
        }
    }
}

class ReinsDemo extends JailorArena {
    constructor(players = 1) {
        super({ size: 12, players });
        this.fire = 0.6;
        this.jailor.hp *= 0.3;
        this.jailor.x = this.centre.x;
        this.jailor.y = this.centre.y;
    }

    protected override *script(): Script {
        this.takeReins();
        for (let n = 0; ; n++) {
            yield 0.8;
            yield* this.reel();
            this.status = 'The chains go slack again';
            yield* this.slam(this.heroes[n % this.heroes.length], 72);
            yield 0.6;
        }
    }
}

/** All three phases, sped up a little: about 35 seconds each. */
class FightDemo extends JailorArena {
    private phase = 0;

    constructor(players = 1) {
        super({ size: 20, players });
        this.fire = 0.2;
        this.counting = true;
    }

    override onHeroShotLands(foe: DemoFoe, damage: number): void {
        super.onHeroShotLands(foe, damage);
        // A phase ends when its script does, so he never drops below its floor early.
        if (foe === this.jailor) foe.hp = Math.max(foe.hp, foe.maxHp * PHASES[this.phase + 1] + 1);
    }

    private *next(name: string): Script {
        this.phase++;
        this.jailor.hp = this.jailor.maxHp * PHASES[this.phase];
        this.say(this.jailor, name, IRON, 30, 2.4);
        this.ring(this.jailor, 180, IRON, 1);
        this.status = name;
        yield 1.2;
    }

    protected override frees(): boolean {
        return this.phase === 1;
    }

    protected override *script(): Script {
        const all = this.heroes;
        const last = all[all.length - 1];
        const { hero } = this;
        // Intake: one of him, one thing at a time, and a chain that turns into an opening.
        this.say(this.jailor, 'INTAKE', IRON, 30, 2.4);
        yield* this.stalk(1.6);
        yield* this.slam(hero);
        yield* this.shackle(hero, 12);
        for (const kind of [0, 1, 2]) yield* this.chainAttack(hero, kind);
        yield* this.rush(hero);
        yield* this.close(18);
        this.fire = 0.32;
        yield* this.slam(last, 78);
        yield* this.shackle(last, 12);
        for (const kind of [3, 0, 2]) yield* this.chainAttack(last, kind);
        yield* this.rush(last);

        // Lockdown: the floor in three, rats, and two chains when there are two heroes.
        yield* this.next('LOCKDOWN');
        yield* this.close(16);
        this.fire = 0.45;
        yield* this.serveTime(0);
        yield* this.slam(hero, 78);
        this.releaseRats(4 + all.length, 0);
        yield* this.stalk(3.4);
        yield* this.bell(1, true);
        yield* this.close(14);
        this.fire = 0.55;
        for (const h of all.slice(0, 2)) yield* this.shackle(h, 9);
        for (let i = 0; i < 2; i++) yield* this.slamChained();
        yield* this.stalk(1.4);
        yield* this.serveTime(2);
        yield* this.bell(0, false);
        this.releaseRats(4 + all.length, 2);
        yield* this.stalk(3);

        // The last name: every chain in his hands, and hardly any floor left.
        yield* this.next('THE LAST NAME');
        yield* this.close(12);
        this.fire = 0.7;
        yield* this.walkTo(this.centre, 150);
        this.takeReins();
        yield 0.8;
        yield* this.reel();
        yield* this.slam(hero, 72);
        yield* this.doubleBell(2, true);
        yield* this.close(10);
        this.fire = 0.85;
        yield* this.serveTime(1);
        this.releaseRats(4, 1);
        yield 2;
        yield* this.reel();
        yield* this.slam(last, 72);
        yield* this.doubleBell(1, true);
        this.jailor.hp = 1;
        this.fire = 0;
        this.slowed = null;
        this.status = 'The keys fall';
        this.burst(this.jailor, IRON, 200, 40, 1.4);
        yield Infinity;
    }
}

/** The rat's bite beside the swarmling's, large. */
class BiteDemo extends DemoWorld {
    private readonly pairs: { foe: DemoFoe; hero: DemoHero; home: Vec }[] = [];
    private age = 0;
    private static readonly CYCLE = 2.2;

    constructor() {
        super(own(room(9, 4, { floor: TerrainType.Dirt, wall: null })));
        this.counts = false;
        this.dim = 0.7;
        for (const [i, sprite] of [UNIT_SPRITE_URLS.swarmling, CONCEPT_SPRITES.rat].entries()) {
            const at = tile(1.1 + i * 4.4, 1.9);
            const foe = this.addFoe(at, sprite, { r: 12, showBar: false, ghost: true });
            const hero = this.addHero({ x: at.x + 52, y: at.y }, 'warrior', { ghost: true, held: true });
            this.pairs.push({ foe, hero, home: at });
        }
    }

    override update(dt: number, _input: DemoInput): void {
        const before = this.age;
        this.age = (this.age + dt) % BiteDemo.CYCLE;
        const lands = RAT_BITE_SECONDS - 0.28;
        if (before < lands && this.age >= lands) {
            for (const { hero } of this.pairs) {
                hero.flash = 0.18;
                this.say(hero, '-1', '#e2c4ff', 13);
            }
        }
        // Both hop in as they strike; only the look of the strike differs.
        const hop = clamp(1 - Math.abs(this.age - lands) / 0.12, 0, 1) * 9;
        for (const { foe, home } of this.pairs) foe.x = home.x + hop;
    }

    override paintOver(p: Painter): void {
        const [old, rat] = this.pairs;
        p.text(old.home.x + 26, 26, 'Swarmling, as today', { size: 14 });
        p.text(rat.home.x + 26, 26, 'Cell rat', { size: 14 });
        const lands = RAT_BITE_SECONDS - 0.28;
        if (this.age < lands) {
            const k = this.age / lands;
            p.disc({ x: old.hero.x - 10, y: old.hero.y }, 18 * (1 - k) + 3, 'rgba(255,60,40,0.3)', 'rgba(255,60,40,0.8)', 1.5);
        } else if (this.age < lands + 0.22) {
            const r = 8 + ((this.age - lands) / 0.22) * 9;
            const at = { x: old.hero.x - 12, y: old.hero.y };
            p.poly(Array.from({ length: 18 }, (_, i) => {
                const a = (i / 18) * Math.PI * 2;
                const q = i % 2 ? r * 0.5 : r;
                return { x: at.x + Math.cos(a) * q, y: at.y + Math.sin(a) * q };
            }), 'rgba(224,224,236,0.9)', '#000', 1);
        }
        if (this.age < RAT_BITE_SECONDS) {
            const { k, fade } = ratBiteAt(this.age);
            paintRatBite(p, { x: rat.hero.x - 6, y: rat.hero.y }, k, fade, 1.15);
        }
    }
}

const SQUARE = (tiles: number) => ({ cols: tiles + 2, rows: tiles + 2 });

export const JAILOR_DEMOS: readonly DemoDef[] = [
    {
        id: 'fight',
        title: 'The whole fight',
        caption: 'All three phases, a little faster than they would really go. The yard starts 20 tiles across and ends at 10. Arrows and darkness come over the walls from the first minute, and never stop to let a big attack finish.',
        notes: [
            'Red is big: 12 damage, and there is always a way out of it. Pale and violet are light: 1 to 3 damage, and nobody promises you a way out.',
            'The dots under a hero are shield uses (grey) and dodges (blue). They come back slowly.',
            'Watch the heroes choose: they walk through an arrow to get out of a slam, and only raise a shield when they can afford to stand still.',
        ],
        ...SQUARE(20),
        seconds: 122,
        create: (players) => new FightDemo(players),
    },
    {
        id: 'leash',
        title: 'Shackle, with the walls shooting',
        caption: 'The same chain and the same big shapes as before. Now arrows cross the circle while you read them, so the spot that is safe from him is often in the path of something small.',
        notes: [
            'First chain: hold out for the round. Second chain: break the stake.',
            'With a friend, they break it, and he is left alone while they do. On your own, three hits of yours do it, and those are hits he does not take.',
            'The hanging chain stays as it was: it sags when you are close and pulls straight at its limit.',
        ],
        ...SQUARE(14),
        seconds: 26,
        create: (players) => new ShackleDemo(players),
    },
    {
        id: 'trip',
        title: 'Earn the trip',
        caption: 'After a shackle he keeps to three big attacks before he will charge, about 7 seconds. Last that long on a short chain and you get your chance: stand beside the stake, let him aim, then step across his line and pull the chain tight.',
        notes: [
            'It works alone. He aims at the chained hero, and the step across the line is what trips him.',
            'Breaking the stake early is the safe choice, and gives the trip away.',
            'Down for 4 seconds, taking double damage.',
        ],
        ...SQUARE(16),
        seconds: 34,
        create: (players) => new TripDemo(players),
    },
    {
        id: 'bell',
        title: 'The bell tolls',
        caption: 'Four steps. He walks to the middle. The lines and rings light up. Everything that will be hit is marked at the same moment. Everything marked is hit at the same moment.',
        notes: [
            'Two of the three parts are marked, and in the last one every other ring round him. So you need the right side and the right distance.',
            'The ring at his feet is always marked. Hugging him never works.',
            'The first toll leaves the near ring safe, the next one the far ring, so the answer changes.',
        ],
        ...SQUARE(14),
        seconds: 27,
        create: (players) => new BellDemo(players),
    },
    {
        id: 'time',
        title: 'Serving time',
        caption: 'The same three parts as the bell. One of them runs at half speed for heroes, and for nobody else. Arrows cross it as fast as anywhere, so it is ground to stay out of. Every so often it moves.',
        notes: [
            'It is outlined for 2 seconds before it moves, so you can leave in time.',
            'The point where all three parts meet would be the best place to stand, so he guards it: stay within 2 tiles of him and he swings his key ring. It is a light hit that shoves you out, and a shield stops it.',
        ],
        ...SQUARE(14),
        seconds: 30,
        create: (players) => new TimeDemo(players),
    },
    {
        id: 'walls',
        title: 'The yard closes in, and shoots back',
        caption: 'All six sizes in half a minute, with the arena fire that goes with each. The bars grind in one tile on every side and push anyone in the way. They do no damage: the lost floor is the cost.',
        notes: [
            'Arrows: a line from the slit for three quarters of a second, then a straight shot. Step aside, or raise a shield.',
            'Darkness: a violet circle where it will land. It is thrown at where you are going, so standing still or running straight on both cost you.',
            'From the middle of the fight, some arrows come as a row of four with gaps to stand in.',
        ],
        ...SQUARE(20),
        seconds: 40,
        create: (players) => new WallsDemo(players),
    },
    {
        id: 'rats',
        title: 'Cell rats',
        caption: 'He opens the grates in one wall and a small pack runs in. One hit kills a rat. Left alone, they are what stops you from standing still with your shield up.',
        notes: ['Five rats for one hero, one more for each friend.', 'They go for a chained hero first.', 'Never during the bell: that one is about where you stand.'],
        ...SQUARE(14),
        seconds: 24,
        create: (players) => new RatsDemo(players),
    },
    {
        id: 'bite',
        title: 'The rat’s bite, close up',
        caption: 'Left: the swarmling’s hit today, a shrinking red circle and a white star. Right: the rat’s. Two rows of long front teeth hang open over the target, shiver, then snap shut.',
        notes: ['The open teeth are the warning, so the red circle is not needed.', 'It is one new look for a basic attack, so wolves or other animals can use it at another size.'],
        cols: 9,
        rows: 4,
        seconds: 11,
        create: () => new BiteDemo(),
    },
    {
        id: 'tally',
        title: 'Tally marks',
        caption: 'Each time one of his big attacks touches nobody, he scratches a mark on the wall, and the arena fire goes up a notch. At five he calls it in: every slit fires, and the wall is wiped clean.',
        notes: [
            'A block counts as a hit, so shielding a big attack keeps the wall clean. So does taking it.',
            'Dodging everything is still a good way to play. It is just the loud way.',
            'One mark for each attack, however many heroes there are, so two players do not fill it twice as fast.',
        ],
        ...SQUARE(14),
        seconds: 25,
        create: (players) => new TallyDemo(players),
    },
    {
        id: 'reel',
        title: 'Reel in (last phase)',
        caption: 'Every chain is in his hands now, and four posts have come up out of the floor. He pulls. Get a post between you and him and the chain catches on it. If not, you are at his feet when the slam comes, with just time to run.',
        notes: ['The posts also stop arrows, so for once there is cover, on one side.', 'Gold ring: you are being pulled. Green ring: caught.'],
        ...SQUARE(12),
        seconds: 26,
        create: (players) => new ReinsDemo(players),
    },
];
