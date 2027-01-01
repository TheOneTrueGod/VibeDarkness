/**
 * Camera - Viewport control for the battle canvas.
 *
 * The game world may be larger than the visible canvas. The camera
 * tracks an (x, y) offset representing the world point drawn at the middle
 * of the clear area (the viewport less any inset covered by UI) and provides
 * coordinate conversion methods.
 */

export class Camera {
    /** World-space X drawn at {@link screenCenterX}. */
    x: number = 0;
    /** World-space Y drawn at {@link screenCenterY}. */
    y: number = 0;
    /** Viewport width in pixels. */
    viewportWidth: number;
    /** Viewport height in pixels. */
    viewportHeight: number;
    /** Pixels at the bottom of the viewport that UI covers. */
    private insetBottom: number = 0;
    /** World bounds. */
    worldWidth: number;
    worldHeight: number;
    /** Smooth follow lerp factor (0..1, higher = faster). Chosen so the camera catches up within ~0.3–0.5 s. */
    lerpSpeed: number = 0.005;
    /** When the unit is within this many pixels of screen center after lerp, snap to centered for a clean stop. */
    private readonly centerSnapThresholdPx: number = 2;
    /** Convergence rate (per second) of {@link followLocked}: about 95% of the gap closes in 0.25 s. */
    private readonly lockedFollowRate: number = 12;

    /** Discrete zoom steps available. */
    static readonly ZOOM_LEVELS = [0.5, 0.75, 1.0, 1.5, 2.0];
    /** Current zoom multiplier (always one of ZOOM_LEVELS). */
    zoom: number = 1.0;

    constructor(viewportWidth: number, viewportHeight: number, worldWidth: number, worldHeight: number) {
        this.viewportWidth = viewportWidth;
        this.viewportHeight = viewportHeight;
        this.worldWidth = worldWidth;
        this.worldHeight = worldHeight;
        this.x = worldWidth / 2;
        this.y = worldHeight / 2;
    }

    /** Height of the part of the viewport that no UI covers. */
    get clearHeight(): number {
        return Math.max(0, this.viewportHeight - this.insetBottom);
    }

    /** Screen X of the middle of the clear area. */
    get screenCenterX(): number {
        return this.viewportWidth / 2;
    }

    /** Screen Y of the middle of the clear area. */
    get screenCenterY(): number {
        return this.clearHeight / 2;
    }

    /**
     * Tell the camera how much of the viewport's bottom UI covers. It only re-clamps, never re-centres,
     * so a player on free look is not pulled back to their unit.
     */
    setViewportInsets({ bottom }: { bottom: number }): void {
        this.insetBottom = Math.max(0, bottom);
        this.clamp();
    }

    /** Update the local focus target used for auto-follow. */
    setFocusTarget(targetX: number, targetY: number, _targetRadius: number = 0): void {
        this.clamp();
    }

    /**
     * When the focused unit leaves the ideal area (middle half of the clear area), smoothly
     * animates the camera until that unit is centered again. If the unit is inside the
     * dead zone, the camera does not pan.
     */
    centerOn(targetX: number, targetY: number, targetRadius: number = 0): void {
        this.setFocusTarget(targetX, targetY, targetRadius);
        const screen = this.worldToScreen(targetX, targetY);
        const deadZoneLeft = this.viewportWidth * 0.25;
        const deadZoneRight = this.viewportWidth * 0.75;
        const deadZoneTop = this.clearHeight * 0.25;
        const deadZoneBottom = this.clearHeight * 0.75;
        const outsideDeadZone =
            screen.x < deadZoneLeft ||
            screen.x > deadZoneRight ||
            screen.y < deadZoneTop ||
            screen.y > deadZoneBottom;
        if (outsideDeadZone) {
            this.x += (targetX - this.x) * this.lerpSpeed;
            this.y += (targetY - this.y) * this.lerpSpeed;
            this.clamp();
            // When we're close enough to centered, snap so the unit is exactly centered and the animation feels complete
            const screenAfter = this.worldToScreen(targetX, targetY);
            const dx = Math.abs(screenAfter.x - this.screenCenterX);
            const dy = Math.abs(screenAfter.y - this.screenCenterY);
            if (dx <= this.centerSnapThresholdPx && dy <= this.centerSnapThresholdPx) {
                this.x = targetX;
                this.y = targetY;
                this.clamp();
            }
        }
    }

    /**
     * Keep the target centred: no dead zone, and the same motion at any frame rate. `dt` is the frame
     * time in seconds, `rate` how fast the gap closes per second. The map bounds still apply.
     */
    followLocked(targetX: number, targetY: number, dt: number, rate: number = this.lockedFollowRate): void {
        const blend = 1 - Math.exp(-rate * Math.max(0, dt));
        this.x += (targetX - this.x) * blend;
        this.y += (targetY - this.y) * blend;
        this.clamp();
    }

    /** Immediately snap the camera to a world position. */
    snapTo(targetX: number, targetY: number, _targetRadius: number = 0): void {
        this.x = targetX;
        this.y = targetY;
        this.clamp();
    }

    /** Move the camera by a world-space delta and keep the focused unit visible. */
    panBy(deltaX: number, deltaY: number): void {
        this.x += deltaX;
        this.y += deltaY;
        this.clamp();
    }

    /** Set zoom to an exact level (must be one of ZOOM_LEVELS) and re-clamp. Use when the camera position is already correct. */
    setZoomLevel(level: number): void {
        this.zoom = level;
        this.clamp();
    }

    /** Step zoom in one level, keeping the pivot screen point fixed in world space. */
    zoomIn(pivotScreenX: number, pivotScreenY: number): void {
        const idx = Camera.ZOOM_LEVELS.indexOf(this.zoom);
        if (idx < Camera.ZOOM_LEVELS.length - 1) {
            this._applyZoom(Camera.ZOOM_LEVELS[idx + 1], pivotScreenX, pivotScreenY);
        }
    }

    /** Step zoom out one level, keeping the pivot screen point fixed in world space. */
    zoomOut(pivotScreenX: number, pivotScreenY: number): void {
        const idx = Camera.ZOOM_LEVELS.indexOf(this.zoom);
        if (idx > 0) {
            this._applyZoom(Camera.ZOOM_LEVELS[idx - 1], pivotScreenX, pivotScreenY);
        }
    }

    /**
     * Apply a new zoom level while keeping the given screen-space pivot point
     * fixed at the same world position before and after the zoom change.
     */
    private _applyZoom(newZoom: number, pivotScreenX: number, pivotScreenY: number): void {
        const pivotWorld = this.screenToWorld(pivotScreenX, pivotScreenY);
        this.zoom = newZoom;
        // Solve: (pivotWorld.x - camera.x) * newZoom + screenCenterX = pivotScreenX
        this.x = pivotWorld.x - (pivotScreenX - this.screenCenterX) / newZoom;
        this.y = pivotWorld.y - (pivotScreenY - this.screenCenterY) / newZoom;
        this.clamp();
    }

    /**
     * Clamp camera so the clear area stays within the world bounds plus a buffer.
     * If the clear area (in world space) is larger than the map + buffer, center on the world.
     */
    private clamp(): void {
        const buffer = 300;
        const halfW = this.viewportWidth / (2 * this.zoom);
        const halfH = this.clearHeight / (2 * this.zoom);

        const minX = halfW - buffer;
        const maxX = this.worldWidth - halfW + buffer;
        this.x = minX <= maxX ? this.clampValue(this.x, minX, maxX) : this.worldWidth / 2;

        const minY = halfH - buffer;
        const maxY = this.worldHeight - halfH + buffer;
        this.y = minY <= maxY ? this.clampValue(this.y, minY, maxY) : this.worldHeight / 2;
    }

    private clampValue(value: number, min: number, max: number): number {
        if (min > max) return value;
        return Math.max(min, Math.min(max, value));
    }

    /** Convert a world-space coordinate to screen-space (zoom-aware). */
    worldToScreen(worldX: number, worldY: number): { x: number; y: number } {
        return {
            x: (worldX - this.x) * this.zoom + this.screenCenterX,
            y: (worldY - this.y) * this.zoom + this.screenCenterY,
        };
    }

    /** Convert a screen-space coordinate to world-space (zoom-aware). */
    screenToWorld(screenX: number, screenY: number): { x: number; y: number } {
        return {
            x: (screenX - this.screenCenterX) / this.zoom + this.x,
            y: (screenY - this.screenCenterY) / this.zoom + this.y,
        };
    }

    /** Update viewport size (e.g. on window resize). */
    setViewportSize(width: number, height: number): void {
        this.viewportWidth = width;
        this.viewportHeight = height;
        this.clamp();
    }
}
