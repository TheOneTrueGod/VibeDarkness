import { describe, expect, it } from 'vitest';
import {
    clampMapCamera,
    MAP_PAN_OVERSCROLL_PX,
    fullMapCamera,
    mapViewFromCamera,
    zoomMapCamera,
    MAP_MAX_ZOOM,
    type MapViewBox,
} from './useMapPanZoom';

/** A 2:1 map. */
const BASE: MapViewBox = { vbX: 100, vbY: 50, vbW: 800, vbH: 400 };

describe('mission map pan and zoom', () => {
    it('fits the whole map, centred, into a container of any shape', () => {
        // Wider than the map: full height, extra width split on both sides.
        expect(mapViewFromCamera(fullMapCamera(BASE), BASE, 4)).toEqual({ vbX: -300, vbY: 50, vbW: 1600, vbH: 400 });
        // Taller than the map: full width, extra height split above and below.
        expect(mapViewFromCamera(fullMapCamera(BASE), BASE, 1)).toEqual({ vbX: 100, vbY: -150, vbW: 800, vbH: 800 });
    });

    it('zooms toward the pivot, keeping it at the same place in the view', () => {
        const before = mapViewFromCamera(fullMapCamera(BASE), BASE, 2);
        const cam = zoomMapCamera(fullMapCamera(BASE), BASE, 2, 2, 300, 150);
        const after = mapViewFromCamera(cam, BASE, 2);
        expect(cam.zoom).toBeCloseTo(2);
        expect((300 - after.vbX) / after.vbW).toBeCloseTo((300 - before.vbX) / before.vbW);
        expect((150 - after.vbY) / after.vbH).toBeCloseTo((150 - before.vbY) / before.vbH);
    });

    it('never zooms out past the whole map or in past the max zoom', () => {
        expect(zoomMapCamera(fullMapCamera(BASE), BASE, 2, 0.5, 500, 250)).toEqual(fullMapCamera(BASE));
        expect(zoomMapCamera(fullMapCamera(BASE), BASE, 2, 100, 500, 250).zoom).toBeCloseTo(MAP_MAX_ZOOM);
    });

    it('keeps a panned view on the map, and centred on an axis it still covers', () => {
        // Aspect 4 at zoom 2: the view is 800 x 200, exactly the map's width, half its height.
        const cam = clampMapCamera({ zoom: 2, cx: -1000, cy: 9999 }, BASE, 4);
        expect(cam).toEqual({ zoom: 2, cx: 500, cy: 350 });
    });

    it('lets a pan run MAP_PAN_OVERSCROLL_PX screen px past every edge, and off centre on a covered axis', () => {
        // Aspect 4 at zoom 2: an 800 x 200 view drawn 400 px wide, so one screen px is 2 map units.
        const overscroll = { px: MAP_PAN_OVERSCROLL_PX, viewPxWidth: 400 };
        const slack = MAP_PAN_OVERSCROLL_PX * 2;
        const far = clampMapCamera({ zoom: 2, cx: -1000, cy: 9999 }, BASE, 4, MAP_MAX_ZOOM, overscroll);
        expect(far).toEqual({ zoom: 2, cx: 500 - slack, cy: 350 + slack });
        const otherWay = clampMapCamera({ zoom: 2, cx: 9999, cy: -9999 }, BASE, 4, MAP_MAX_ZOOM, overscroll);
        expect(otherWay).toEqual({ zoom: 2, cx: 500 + slack, cy: 150 - slack });
        // Inside the slack, the camera is left where it was dragged.
        expect(clampMapCamera({ zoom: 2, cx: 460, cy: 380 }, BASE, 4, MAP_MAX_ZOOM, overscroll)).toEqual({ zoom: 2, cx: 460, cy: 380 });
    });
});
