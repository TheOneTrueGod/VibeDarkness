import { describe, expect, it } from 'vitest';
import { clampMapView, mapViewZoom, zoomMapView, MAP_MAX_ZOOM, type MapViewBox } from './useMapPanZoom';

const BASE: MapViewBox = { vbX: 100, vbY: 50, vbW: 800, vbH: 400 };

describe('mission map pan and zoom', () => {
    it('zooms toward the pivot, keeping it at the same place in the view', () => {
        const zoomed = zoomMapView(BASE, BASE, 2, 300, 150);
        expect(mapViewZoom(zoomed, BASE)).toBeCloseTo(2);
        expect((300 - zoomed.vbX) / zoomed.vbW).toBeCloseTo((300 - BASE.vbX) / BASE.vbW);
        expect((150 - zoomed.vbY) / zoomed.vbH).toBeCloseTo((150 - BASE.vbY) / BASE.vbH);
    });

    it('never zooms out past the whole map or in past the max zoom', () => {
        expect(zoomMapView(BASE, BASE, 0.5, 500, 250)).toEqual(BASE);
        expect(mapViewZoom(zoomMapView(BASE, BASE, 100, 500, 250), BASE)).toBeCloseTo(MAP_MAX_ZOOM);
    });

    it('keeps a panned view inside the map', () => {
        const view = { vbX: -1000, vbY: 9999, vbW: 400, vbH: 200 };
        expect(clampMapView(view, BASE)).toEqual({ vbX: 100, vbY: 250, vbW: 400, vbH: 200 });
    });
});
