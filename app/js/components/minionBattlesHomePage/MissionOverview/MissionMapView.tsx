import React, { useEffect, useMemo, useRef, useState } from 'react';
import { ListTree, Moon, Sun } from 'lucide-react';
import { Camera } from '../../../games/minion_battles/game/Camera';
import { GameRenderer } from '../../../games/minion_battles/game/GameRenderer';
import BattleCanvas from '../../../games/minion_battles/ui/components/BattleCanvas';
import type { IBaseMissionDef } from '../../../games/minion_battles/storylines/BaseMissionDef';
import {
    buildMissionPreviewEngine,
    MISSION_PREVIEW_PLAYER_ID,
    type MissionPreview,
} from '../../../games/minion_battles/storylines/missionOverview/buildMissionPreviewEngine';
import {
    collectHuskPatrolShapes,
    collectMissionOverlayShapes,
    type MissionOverlayLayer,
} from '../../../games/minion_battles/storylines/missionOverview/missionOverlayShapes';
import { applyPreviewMapClick } from '../../../games/minion_battles/storylines/missionOverview/previewMapPointer';
import { placeMissionSpawns } from '../../../games/minion_battles/storylines/missionOverview/placeMissionSpawns';
import type {
    MissionSpawnPlacement,
    StartingUnitInput,
} from '../../../games/minion_battles/storylines/missionOverview/missionSpawnSummary';
import { TestIds } from '../../../testing/testIds';
import { buildMissionOverlayContainer } from './missionOverlayGraphics';
import MissionOverlaySidebar from './MissionOverlaySidebar';
import MissionSpawnPopover from './MissionSpawnPopover';
import MissionStoryView from './MissionStoryView';

interface ViewState {
    preview: MissionPreview;
    camera: Camera;
}

const DEFAULT_LAYERS: ReadonlySet<MissionOverlayLayer> = new Set(['triggerZones', 'objectiveAreas', 'huskPatrols']);

/** Copy `text`, falling back to a hidden textarea where the async clipboard API is refused. */
async function copyText(text: string): Promise<boolean> {
    try {
        await navigator.clipboard.writeText(text);
        return true;
    } catch {
        try {
            const area = document.createElement('textarea');
            area.value = text;
            area.style.position = 'fixed';
            area.style.opacity = '0';
            document.body.appendChild(area);
            area.select();
            const ok = document.execCommand('copy');
            area.remove();
            return ok;
        } catch {
            return false;
        }
    }
}

/**
 * The mission's real map (the battle renderer at tick 0), draggable and zoomable, with a darkness
 * toggle, zone overlay toggles and the spawn / trigger popover.
 */
export default function MissionMapView({
    mission,
    onSelectMission,
}: {
    mission: IBaseMissionDef;
    /** Select another mission in the overview (the story view's "Leads to" links). */
    onSelectMission: (missionId: string) => void;
}) {
    // One renderer for the panel's lifetime; missions swap terrain and engine (same pattern as the
    // Ability Test scenario preview).
    const [renderer] = useState(() => new GameRenderer());
    const [view, setView] = useState<ViewState | null>(null);
    const [lightOn, setLightOn] = useState(true);
    const [layers, setLayers] = useState<ReadonlySet<MissionOverlayLayer>>(DEFAULT_LAYERS);
    const [popoverOpen, setPopoverOpen] = useState(false);
    const [storyOpen, setStoryOpen] = useState(false);
    const [mapGeneration, setMapGeneration] = useState(0);
    const [unitRevision, setUnitRevision] = useState(0);
    const [selectedUnitId, setSelectedUnitId] = useState<string | null>(null);
    const [pointer, setPointer] = useState<{ x: number; y: number; col: number; row: number } | null>(null);
    const [copied, setCopied] = useState<string | null>(null);
    const spawnsButtonRef = useRef<HTMLButtonElement>(null);
    const missionHasDarkness = mission.lightLevelEnabled ?? true;

    // Planning view: draw enemies the preview player cannot see, so starting units stay on the map.
    useEffect(() => {
        renderer.setShowAllUnits(true);
        return () => renderer.setShowAllUnits(false);
    }, [renderer]);

    // Build the preview in an effect so StrictMode's double-invoke gets a fresh engine each time.
    // mapGeneration rebuilds it (the Reset control).
    useEffect(() => {
        setSelectedUnitId(null);
        setPointer(null);
        setCopied(null);
        renderer.setDebugUnitOutline(null);
        const preview = buildMissionPreviewEngine(mission);
        const grid = preview.terrainManager.grid;
        renderer.setTerrain(preview.terrainManager);
        const camera = new Camera(800, 600, grid.worldWidth, grid.worldHeight);
        const player = preview.engine.getLocalPlayerUnit();
        camera.snapTo(player?.x ?? grid.worldWidth / 2, player?.y ?? grid.worldHeight / 2);
        camera.setZoomLevel(Camera.ZOOM_LEVELS[0]);
        setView({ preview, camera });
        return () => {
            setView(null);
            renderer.unbindFromEngine(preview.engine);
            preview.engine.destroy();
        };
    }, [mission, renderer, mapGeneration]);

    useEffect(() => {
        renderer.setMissionLightConfig(missionHasDarkness && lightOn, mission.globalLightLevel ?? 0);
    }, [renderer, missionHasDarkness, lightOn, mission.globalLightLevel, view]);

    const shapes = useMemo(() => {
        // Spawn adds units in place, so `unitRevision` is what makes this re-read them.
        if (!view || unitRevision < 0) return [];
        const engine = view.preview.engine;
        return [
            ...collectMissionOverlayShapes(mission, { pois: engine.mapPOIs, zones: engine.mapZones }),
            ...collectHuskPatrolShapes(engine.getUnits()),
        ];
    }, [mission, view, unitRevision]);

    useEffect(() => {
        if (!view) return;
        const overlay = buildMissionOverlayContainer(shapes, layers);
        renderer.setWorldOverlay(overlay);
        return () => {
            renderer.setWorldOverlay(null);
            overlay.destroy({ children: true });
        };
    }, [renderer, view, shapes, layers]);

    const startingUnits = useMemo<StartingUnitInput[]>(() => {
        if (!view) return [];
        return view.preview.engine
            .getUnits()
            .filter((u) => u.teamId !== 'player' && u.ownerId !== MISSION_PREVIEW_PLAYER_ID)
            .map((u) => ({
                characterId: u.characterId,
                name: u.name,
                teamId: u.teamId,
                baseHp: u.maxHp,
                stackSize: u.stackSize,
                abilities: u.abilities,
            }));
    }, [view]);

    const toggleLayer = (id: MissionOverlayLayer) =>
        setLayers((prev) => {
            const next = new Set(prev);
            if (next.has(id)) next.delete(id);
            else next.add(id);
            return next;
        });

    const layerCounts = useMemo(() => {
        const counts = new Map<MissionOverlayLayer, number>();
        for (const s of shapes) counts.set(s.layer, (counts.get(s.layer) ?? 0) + 1);
        return counts;
    }, [shapes]);

    const resetMap = () => setMapGeneration((n) => n + 1);

    const onCanvasClick = (screenX: number, screenY: number) => {
        if (!view) return;
        const world = view.camera.screenToWorld(screenX, screenY);
        const result = applyPreviewMapClick(view.preview.engine, world, selectedUnitId, mission.name);
        if (result.selectedUnitId !== selectedUnitId) {
            setSelectedUnitId(result.selectedUnitId);
            renderer.setDebugUnitOutline(result.selectedUnitId);
        }
        if (result.changedLight) renderer.invalidateDarknessOverlay();
        if (result.groundLabel) {
            const label = result.groundLabel;
            void copyText(label).then((ok) => setCopied(ok ? `Copied ${label}` : label));
        }
    };

    const onCanvasMouseMove = (screenX: number, screenY: number) => {
        if (!view) return;
        const world = view.camera.screenToWorld(screenX, screenY);
        const cell = view.preview.terrainManager.grid.worldToGrid(world.x, world.y);
        setPointer({ x: world.x, y: world.y, col: cell.col, row: cell.row });
    };

    const spawnOnMap = (placements: readonly MissionSpawnPlacement[], playerCount: number) => {
        const engine = view?.preview.engine;
        if (!engine) return;
        placeMissionSpawns(engine, placements, playerCount);
        setUnitRevision((n) => n + 1);
    };

    return (
        <div data-classname="MissionMapView" className="flex h-full min-h-0 flex-col">
            <div className="shrink-0 flex flex-wrap items-center gap-2 border-b border-border-custom px-3 py-2">
                <button
                    type="button"
                    disabled={!missionHasDarkness}
                    onClick={() => setLightOn((v) => !v)}
                    aria-pressed={missionHasDarkness && lightOn}
                    title={missionHasDarkness ? 'Show or hide the darkness layer (what the players can see lit)' : 'This mission has no darkness'}
                    className={`inline-flex items-center gap-1.5 rounded border px-2 py-1 text-xs font-medium transition-colors disabled:opacity-50 ${
                        missionHasDarkness && lightOn
                            ? 'border-primary bg-surface-light text-white'
                            : 'border-border-custom text-gray-300 hover:bg-surface-light'
                    }`}
                >
                    {missionHasDarkness && lightOn ? <Moon size={14} /> : <Sun size={14} />}
                    {missionHasDarkness ? `Light layer: ${lightOn ? 'on' : 'off'}` : 'No darkness'}
                </button>
                <button
                    type="button"
                    data-testid={TestIds.missionOverviewReset}
                    onClick={resetMap}
                    title="Clear spawned units and restore the starting enemies"
                    className="ml-auto rounded border border-border-custom px-2 py-1 text-xs font-medium text-gray-200 hover:bg-surface-light hover:text-white"
                >
                    Reset
                </button>
                <button
                    ref={spawnsButtonRef}
                    type="button"
                    onClick={() => setPopoverOpen((v) => !v)}
                    aria-expanded={popoverOpen}
                    className="inline-flex items-center gap-1.5 rounded border border-primary px-2 py-1 text-xs font-semibold text-primary hover:bg-surface-light"
                >
                    <ListTree size={14} />
                    Spawns &amp; triggers
                </button>
            </div>
            <div className="flex min-h-0 flex-1">
                <div className="relative flex min-h-0 min-w-0 flex-1 flex-col overflow-hidden">
                {view ? (
                    <BattleCanvas
                        engine={view.preview.engine}
                        camera={view.camera}
                        renderer={renderer}
                        followLocalPlayer={false}
                        onCanvasClick={onCanvasClick}
                        onCanvasMouseMove={onCanvasMouseMove}
                    />
                ) : (
                    <div className="flex-1 flex items-center justify-center text-sm text-muted">Building map…</div>
                )}
                <div className="pointer-events-none absolute left-3 top-2 flex flex-col gap-1">
                    <p
                        data-testid={TestIds.missionOverviewPointer}
                        className="rounded bg-black/60 px-2 py-0.5 font-mono text-[11px] tabular-nums text-gray-200"
                    >
                        {pointer
                            ? `map ${Math.round(pointer.x)}, ${Math.round(pointer.y)} · col ${pointer.col}, row ${pointer.row}`
                            : 'map — · col —, row —'}
                    </p>
                    {copied && (
                        <p
                            data-testid={TestIds.missionOverviewCopied}
                            className="pointer-events-auto select-text rounded bg-black/60 px-2 py-0.5 font-mono text-[11px] text-gray-200"
                        >
                            {copied}
                        </p>
                    )}
                </div>
                <p className="pointer-events-none absolute bottom-2 left-3 rounded bg-black/60 px-2 py-0.5 text-[11px] text-gray-300">
                    Drag to pan · click a token to select it, click it again to clear · click open ground to move and copy · click a crystal to toggle its light
                </p>
                {storyOpen && <MissionStoryView mission={mission} onClose={() => setStoryOpen(false)} onSelectMission={onSelectMission} />}
                </div>
                <MissionOverlaySidebar
                    layers={layers}
                    counts={layerCounts}
                    onToggle={toggleLayer}
                    storyOpen={storyOpen}
                    onToggleStory={() => setStoryOpen((v) => !v)}
                />
            </div>
            {popoverOpen && (
                <MissionSpawnPopover
                    mission={mission}
                    startingUnits={startingUnits}
                    anchorRef={spawnsButtonRef}
                    onClose={() => setPopoverOpen(false)}
                    onSpawn={spawnOnMap}
                    onReset={resetMap}
                />
            )}
        </div>
    );
}
