import React, { useState } from 'react';
import BattleUISlotLayout from '../../../../../components/battleUILayout/BattleUISlotLayout';
import type { StoryBackgroundFit } from '../../../storylines/storyTypes';

interface PreMissionStoryLayoutProps {
    backgroundImage?: string;
    /** How the backdrop fills the centre (default `cover`); see {@link StoryBackgroundFit}. */
    backgroundFit?: StoryBackgroundFit;
    bgOpacity: number;
    /** Drawn behind the story in place of an image (e.g. the mission map). */
    backdrop?: React.ReactNode;
    /** Dialogue/VN text stays bottom-aligned; group votes center in the scroll area. Defaults to 'center'. */
    contentJustify?: 'end' | 'center';
    /** Header slot content, forwarded from GameScreen via Game.tsx. */
    headerSlot?: React.ReactNode;
    /** Right column slot content (lobby sidebar), forwarded from GameScreen via Game.tsx. */
    sidebarSlot?: React.ReactNode;
    /** Left column slot content (player statuses). */
    leftColumn?: React.ReactNode;
    /** Bottom-left corner slot content (e.g. dialogue speaker portrait). */
    bottomLeftCorner?: React.ReactNode;
    /** Set false to let bottomLeftCorner's content fill the corner edge-to-edge. Defaults to true. */
    bottomLeftCornerPadded?: boolean;
    /** Bottom-right corner slot content (e.g. dialogue speaker portrait). */
    bottomRightCorner?: React.ReactNode;
    /** Set false to let bottomRightCorner's content fill the corner edge-to-edge. Defaults to true. */
    bottomRightCornerPadded?: boolean;
    /** Bottom row slot content (e.g. dialogue text or choice grid). */
    bottomRow?: React.ReactNode;
    /** Optional className for the bottom-row content cell. */
    bottomRowClassName?: string;
    /** Floating action (e.g. dialogue "Next"), pinned bottom-center of the center slot, just above the bottom row. */
    centerFloatingNext?: React.ReactNode;
    /** Loading/resync overlay, rendered absolutely within the center slot. */
    centerOverlay?: React.ReactNode;
    /**
     * Ref to the scene above the floating actions, so choice tooltips can sit top-centre on the image without
     * covering Back / Next.
     */
    tooltipStageRef?: React.Ref<HTMLDivElement>;
    children: React.ReactNode;
}

export default function PreMissionStoryLayout({
    backgroundImage,
    backgroundFit = 'cover',
    bgOpacity,
    backdrop,
    contentJustify = 'center',
    headerSlot,
    sidebarSlot,
    leftColumn,
    bottomLeftCorner,
    bottomLeftCornerPadded,
    bottomRightCorner,
    bottomRightCornerPadded,
    bottomRow,
    bottomRowClassName,
    centerFloatingNext,
    centerOverlay,
    tooltipStageRef,
    children,
}: PreMissionStoryLayoutProps) {
    const justify = contentJustify === 'center' ? 'justify-center' : 'justify-end';
    return (
        <BattleUISlotLayout
            header={headerSlot}
            leftColumn={leftColumn}
            rightColumn={sidebarSlot}
            bottomLeftCorner={bottomLeftCorner}
            bottomLeftCornerPadded={bottomLeftCornerPadded}
            bottomRightCorner={bottomRightCorner}
            bottomRightCornerPadded={bottomRightCornerPadded}
            bottomRow={bottomRow}
            bottomRowClassName={bottomRowClassName}
            center={
                <div className="w-full h-full flex flex-col overflow-hidden bg-black relative">
                    {backdrop}
                    {backgroundImage && backgroundFit === 'letterbox' && (
                        <LetterboxBackdrop key={backgroundImage} url={backgroundImage} opacity={bgOpacity} />
                    )}
                    {backgroundImage && backgroundFit === 'cover' && (
                        <div
                            className="absolute inset-0 bg-cover bg-center transition-opacity duration-500 z-0"
                            style={{
                                backgroundImage: `url("${backgroundImage}")`,
                                opacity: bgOpacity,
                            }}
                        />
                    )}
                    <div className={`relative z-10 flex-1 flex flex-col min-h-0 ${justify} items-center overflow-y-auto overflow-x-hidden`}>
                        <div className={`w-full max-w-[1200px] flex flex-col flex-1 min-h-0 ${justify} mx-auto px-3 sm:px-6 min-w-0`}>
                            {children}
                        </div>
                    </div>
                    {/* The scene above the floating actions (the tooltip stage), then the actions pinned bottom-centre. */}
                    <div className="pointer-events-none absolute inset-0 z-10 flex flex-col">
                        <div ref={tooltipStageRef} className="min-h-0 flex-1" />
                        {centerFloatingNext && (
                            <div className="flex justify-center pb-4">
                                <div className="pointer-events-auto">{centerFloatingNext}</div>
                            </div>
                        )}
                    </div>
                    {centerOverlay}
                </div>
            }
        />
    );
}

/**
 * The whole image over a blurred, enlarged copy of itself: a landscape image spans the full width,
 * a portrait one the full height, and the blur fills the bars either side.
 */
function LetterboxBackdrop({ url, opacity }: { url: string; opacity: number }) {
    const [portrait, setPortrait] = useState(false);
    return (
        <div
            className="absolute inset-0 z-0 overflow-hidden transition-opacity duration-500"
            style={{ opacity }}
            data-testid="story-backdrop-letterbox"
        >
            <div
                className="absolute -inset-8 bg-cover bg-center scale-110 blur-2xl brightness-75"
                style={{ backgroundImage: `url("${url}")` }}
            />
            <div className="absolute inset-0 flex items-center justify-center">
                <img
                    src={url}
                    alt=""
                    draggable={false}
                    className={portrait ? 'h-full w-auto max-w-none' : 'w-full h-auto max-h-none'}
                    onLoad={(e) => {
                        const img = e.currentTarget;
                        setPortrait(img.naturalHeight > img.naturalWidth);
                    }}
                />
            </div>
        </div>
    );
}
