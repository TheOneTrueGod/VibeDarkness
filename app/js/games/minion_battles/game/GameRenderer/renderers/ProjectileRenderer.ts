import type { Container } from 'pixi.js';
import { Projectile } from '../../projectiles/Projectile';
import type { Unit } from '../../units/Unit';
import type { AssetRegistry } from '../AssetRegistry';
import { getProjectileDef } from '../../projectiles/projectile_defs';
import { LOCK_FROZEN_TINT, LOCK_MEMBER_TINT } from '../../activeFrameLock/lockPresentation';

const Z_PROJECTILES = 11;

export class ProjectileRenderer {
    private projectileVisuals: Map<string, Container> = new Map();
    /**
     * The radius each visual was drawn at. A projectile can change size after its visual is built
     * (a station grows it), and the visual may first be built at either size (e.g. ticks ran while
     * the tab was hidden), so scale from the drawn radius rather than from a fixed flight radius.
     */
    private drawnRadii: Map<string, number> = new Map();

    constructor(
        private readonly gameContainer: Container,
        private readonly _assets: AssetRegistry,
    ) {}

    setLayerVisible(visible: boolean): void {
        if (visible) return;
        for (const visual of this.projectileVisuals.values()) {
            visual.visible = false;
        }
    }

    render(
        projectiles: Projectile[],
        gameTime: number,
        getUnit?: (unitId: string) => Unit | undefined,
        /** True for an actor an open Active Frame Time Lock freezes (`isFrozenByLock`); omitted = never tinted. */
        isFrozenByLock?: (actorId: string) => boolean,
    ): void {
        for (const proj of projectiles) {
            let visual = this.projectileVisuals.get(proj.id);
            if (!visual) {
                visual = getProjectileDef(proj.projectileType).createVisual(proj);
                visual.zIndex = Z_PROJECTILES;
                this.projectileVisuals.set(proj.id, visual);
                this.drawnRadii.set(proj.id, proj.radius);
                this.gameContainer.addChild(visual);
            }
            visual.x = proj.x;
            visual.y = proj.y;
            visual.visible = proj.active;
            visual.tint = isFrozenByLock?.(proj.id) ? LOCK_FROZEN_TINT : LOCK_MEMBER_TINT;
            getProjectileDef(proj.projectileType).updateVisual(visual, proj, gameTime, getUnit);
            if (proj.rotationSpeed) {
                visual.rotation = (proj.rotation * Math.PI) / 180;
            }
            const drawnRadius = this.drawnRadii.get(proj.id) ?? 0;
            visual.scale.set(drawnRadius > 0 ? proj.radius / drawnRadius : 1);
        }

        const activeProjIds = new Set(projectiles.map((p) => p.id));
        for (const [id, visual] of this.projectileVisuals) {
            if (!activeProjIds.has(id)) {
                this.gameContainer.removeChild(visual);
                visual.destroy();
                this.projectileVisuals.delete(id);
                this.drawnRadii.delete(id);
            }
        }
    }

    destroy(): void {
        for (const visual of this.projectileVisuals.values()) visual.destroy();
        this.projectileVisuals.clear();
        this.drawnRadii.clear();
    }
}
