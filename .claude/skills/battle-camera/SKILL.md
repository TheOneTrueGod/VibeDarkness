---
name: battle-camera
description: Camera, viewport, and zoom for the Minion Battles battle view. Use when editing Camera.ts, zoom levels, coordinate conversion, pan/follow behaviour, or how GameRenderer applies the camera transform.
---

# Battle Camera

## Overview

`Camera` (`game/Camera.ts`) is **ephemeral view state** — it is never serialized or checkpointed.
`BattleCanvas` (`ui/components/BattleCanvas.tsx`) mutates it freely; `GameRenderer` reads it to position the Pixi `gameContainer`.

## Key Properties

| Property | Description |
|----------|-------------|
| `x`, `y` | World point drawn at the middle of the clear area |
| `zoom` | Current zoom multiplier (always one of `ZOOM_LEVELS`) |
| `viewportWidth`, `viewportHeight` | Canvas dimensions in CSS pixels |
| `clearHeight` | `viewportHeight` less the bottom inset |
| `screenCenterX`, `screenCenterY` | Screen position of the middle of the clear area |
| `worldWidth`, `worldHeight` | Map bounds in world pixels |

## Viewport inset

UI that floats over the bottom of the canvas is declared with `setViewportInsets({ bottom })` (default 0); `BattleCanvas` passes its `bottomInsetPx` prop through. The camera treats the area above the inset as the screen: conversions, zoom, dead zone, snap, follow and clamp all use it. Changing the inset only re-clamps.

- Never write `viewportHeight / 2` for "the middle": use `screenCenterY`.
- The canvas is still drawn in full. Anything asking "what is drawn?" (visible-tile bounds) uses `viewportHeight`, e.g. `screenToWorld(viewportWidth, viewportHeight)`.
- `ObjectiveMarkerOverlay` clamps off-screen markers to the clear area.

## Zoom

Discrete steps only: `Camera.ZOOM_LEVELS = [0.5, 0.75, 1.0, 1.5, 2.0]`.

- `zoomIn(pivotScreenX, pivotScreenY)` — step up one level, keeping the pivot world point fixed on screen.
- `zoomOut(pivotScreenX, pivotScreenY)` — step down one level.
- `setZoomLevel(level)` — set zoom to an exact level and re-clamp; use when camera position is already correct (e.g. after `snapTo`).

**All zoom input** uses the player unit's current screen position as the pivot so the character stays in place on screen. Falls back to the clear area's middle if no player unit exists.

## Coordinate Conversions

Both methods are zoom-aware:

```
worldToScreen:  screenX = (worldX - camera.x) * zoom + camera.screenCenterX
screenToWorld:  worldX  = (screenX - camera.screenCenterX) / zoom + camera.x
```

Always use these methods when converting player input (clicks, drags) to world positions.

## Camera Bounds (Clamp)

The camera clamp enforces a 300 px buffer outside the map (around the clear area):

```
halfW  = viewportWidth  / (2 * zoom)   // half-width of visible world area (halfH uses clearHeight)
minX   = halfW  - 300                  // left edge of visible area ≥ -300
maxX   = worldWidth - halfW + 300      // right edge ≤ worldWidth + 300
```

If `minX > maxX` (viewport wider than map + buffer), the camera is centered on `worldWidth / 2`.

## Applying the Camera in GameRenderer

`GameRenderer.render` (in `GameRenderer.ts`) positions the Pixi `gameContainer`:

```typescript
this.gameContainer.scale.set(camera.zoom);
this.gameContainer.x = -camera.x * camera.zoom + camera.screenCenterX;
this.gameContainer.y = -camera.y * camera.zoom + camera.screenCenterY;
```

## Pan and Follow

- `panBy(dx, dy)` — move camera by a **world-space** delta, then clamp.
- `centerOn(wx, wy)` — auto-follow with dead zone (centre 50% of the clear area); smooth lerp.
- `snapTo(wx, wy)` — instant snap.

**Scenes:** while a scene plays (`engine.isSceneActive`, see `game/triggers/AGENTS.md`), `SceneCamera` (`game/SceneCamera.ts`) glides to whoever is speaking (or to the echo), holds them in the middle, and glides back afterwards. Until the scene is over `BattleCanvas` ignores every camera input: drag, keys, wheel, zoom, Home. Only the way back can be cut short by panning. A new kind of scene needs its focus added to `sceneViewOf`. `followLocalPlayer={false}` views have no scene camera.

**Drag pan:** screen-space pixel delta must be divided by `zoom` before calling `panBy` so the map moves naturally under the cursor.

**WASD/arrow keys:** use world-space speed directly; no zoom division needed.

**Free look:** `BattleCanvas` `followLocalPlayer={false}` turns off auto-follow and pivots zoom on the clear area's middle instead of the player (Mission Overview uses it).

## Input Wiring (BattleCanvas)

| Input | Action |
|-------|--------|
| Scroll wheel (on canvas) | `zoomIn` / `zoomOut` pivoted on the player unit's screen position |
| T / F key | `zoomIn` pivoted on the player unit's screen position |
| G / R key | `zoomOut` pivoted on the player unit's screen position |
| Home / H key | `snapTo` player unit + `setZoomLevel(1.0)` + resume auto-follow |
| WASD / arrows | `panBy` at `PAN_SPEED` world px/frame |
| Left-drag | `panBy(-dx/zoom, -dy/zoom)` per pointer-move event |

The wheel listener must be added as a native DOM listener with `{ passive: false }` so
`preventDefault()` can suppress page scroll. Do not use a React `onWheel` prop for this.
