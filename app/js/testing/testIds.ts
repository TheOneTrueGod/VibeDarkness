/**
 * Stable Playwright / e2e hooks. Prefer these over fragile text selectors.
 * Keep names kebab-case; do not encode display copy into the id.
 */
export const TestIds = {
    /** Prepare bottom band: opens the Lobby Settings popover. */
    lobbySettingsButton: 'lobby-settings-button',
    lobbySettingsPopover: 'lobby-settings-popover',
    lobbySettingsHostOnly: 'lobby-settings-host-only',
    /** Suffix with the setting key, e.g. lobby-setting-meshOrders */
    lobbySettingRowPrefix: 'lobby-setting-',

    loginUsername: 'login-username',
    loginPassword: 'login-password',
    loginSubmit: 'login-submit',
    loginModeToggle: 'login-mode-toggle',
    loginForm: 'login-form',

    campaignTabs: 'campaign-tabs',
    /** Suffix with TabId, e.g. campaign-tab-characters */
    campaignTabPrefix: 'campaign-tab-',

    charactersCreate: 'characters-create',
    charactersLoading: 'characters-loading',
    charactersChange: 'characters-change',
    charactersListPullout: 'characters-list-pullout',
    charactersListClose: 'characters-list-close',
    /** Suffix with character id */
    characterCardPrefix: 'character-card-',
    characterEditorMissionMapTab: 'character-editor-tab-mission-map',

    /** Upgrades tab: possessed (and for admins, unowned) research card grid */
    researchNodesGrid: 'research-nodes-grid',
    researchEligibleSection: 'research-eligible-section',
    researchPossessedSection: 'research-possessed-section',
    researchUnownedSection: 'research-unowned-section',
    /** Suffix with node id */
    researchNodeCardPrefix: 'research-node-card-',
    researchNodeRequirements: 'research-node-requirements',
    researchNodeDescription: 'research-node-description',
    researchNodeSource: 'research-node-source',
    /** Admin Remove button on a research node card; suffix is the node id. */
    researchNodeRemovePrefix: 'research-node-remove-',
    researchNodeTreeIcon: 'research-node-tree-icon',
    researchTreeListIcon: 'research-tree-list-icon',
    storyChoiceResearchTreeIcon: 'story-choice-research-tree-icon',
    storyChoiceResearchDescription: 'story-choice-research-description',
    researchGridResources: 'research-grid-resources',
    researchResetPurchased: 'research-reset-purchased',
    researchResetAdmin: 'research-reset-admin',
    campaignResetResources: 'campaign-reset-resources',

    /** Admin Players → Campaign data center */
    campaignDataPanel: 'campaign-data-panel',
    campaignDataRow: 'campaign-data-row',
    campaignDataCampaignSelect: 'campaign-data-campaign-select',
    campaignDataDarknessStrengthTab: 'campaign-data-tab-darkness-strength',
    missionHost: 'mission-host',
    /** Join Mission tab: lobby code input + Join by Code button */
    joinLobbyCodeInput: 'join-lobby-code-input',
    joinLobbyByCode: 'join-lobby-by-code',
    missionMapNodePrefix: 'mission-map-node-',
    /** Chapter button on the Mission Map toolbar — suffix with chapter id */
    missionMapChapterPrefix: 'mission-map-chapter-',

    /** Mission Map quest banks / optional / prep (Campaign Home) */
    questBankPickerPopup: 'quest-bank-picker-popup',
    questBankPickerClose: 'quest-bank-picker-close',
    missionMapSkipChapter: 'mission-map-skip-chapter',
    chapterSkipWizard: 'chapter-skip-wizard',
    chapterSkipApply: 'chapter-skip-apply',
    questBankTooltipClose: 'quest-bank-tooltip-close',
    missionMapTooltipClose: 'mission-map-tooltip-close',
    /** Inline Continue on the active quest row (Quests panel / bank tooltip). */
    questContinue: 'quest-continue',
    questAbandon: 'quest-abandon',
    questReset: 'quest-reset',
    questMarkVictory: 'quest-mark-victory',
    questAbandonConfirm: 'quest-abandon-confirm',
    questAbandonCancel: 'quest-abandon-cancel',
    questBankPrefix: 'quest-bank-',
    /** SVG quest-bank node on Mission Map — suffix with bank id */
    missionMapQuestBankPrefix: 'mission-map-quest-bank-',
    questBankTooltip: 'quest-bank-tooltip',
    questStartPrefix: 'quest-start-',
    questStartOptionalPrefix: 'quest-start-optional-',
    /** Admin quest-row mission skip pill — suffix with `{questDefId}-{slotIndex}`. */
    questAdminMissionPillPrefix: 'quest-admin-mission-pill-',
    questAdminSeekConfirm: 'quest-admin-seek-confirm',
    questAdminSeekCancel: 'quest-admin-seek-cancel',
    /** Optional Character-select header subtitle test id override target. */
    questPrepSubtitle: 'quest-prep-subtitle',
    /** Character-select Quest Prep ability picker root. */
    questPrepAbilityPicker: 'quest-prep-ability-picker',
    questPrepAbilitySlotBar: 'quest-prep-ability-slot-bar',
    prepEquipmentSlots: 'prep-equipment-slots',
    prepEquipmentDrawerHandle: 'prep-equipment-drawer-handle',
    prepEquipmentDrawer: 'prep-equipment-drawer',
    missionMarkVictory: 'mission-mark-victory',

    characterSelectReady: 'character-select-ready',
    storyNext: 'story-next',
    storyBack: 'story-back',
    storyChoicePrefix: 'story-choice-',
    storyChoiceDisabledTooltip: 'story-choice-disabled-tooltip',
    headerMissionId: 'header-mission-id',

    /** One circular buff or debuff icon. */
    buffIcon: 'buff-icon',
    /** A row of buff icons on a nameplate or under the HP bar. */
    buffIconRow: 'buff-icon-row',

    battleWait: 'battle-wait',
    battleAbilityModeStrip: 'battle-ability-mode-strip',
    battlePass: 'battle-pass',
    /** Hand card wrapper in the battle ability row; suffix is the shown ability id */
    battleAbilityCardPrefix: 'battle-ability-card-',
    battleDetails: 'battle-details',
    lobbyLeave: 'lobby-leave',
    battleReplay: 'battle-replay',
    /** "Watch Replay" on the victory / defeat screen and in the Lobby Archive; both open the replay screen. */
    endScreenWatchReplay: 'end-screen-watch-replay',
    lobbyArchiveWatchReplay: 'lobby-archive-watch-replay',
    lobbyArchiveCleanUp: 'lobby-archive-clean-up',
    /** Full-screen `ReplayScreen`. */
    replayScreen: 'replay-screen',
    replayExit: 'replay-exit',
    replayPlayPause: 'replay-play-pause',
    replayScrub: 'replay-scrub',
    replayClock: 'replay-clock',
    replayStatus: 'replay-status',
    replayGaps: 'replay-gaps',
    appLogout: 'app-logout',
    appSettings: 'app-settings',
    appSettingsPopover: 'app-settings-popover',
    abilityTooltipComplexitySelect: 'ability-tooltip-complexity-select',

    musicPlayer: 'music-player',
    musicPlayerPlayPause: 'music-player-play-pause',
    musicPlayerSkip: 'music-player-skip',
    musicPlayerReadout: 'music-player-readout',
    musicPlayerVolume: 'music-player-volume',
    musicPlayerMute: 'music-player-mute',

    /** Header tab that opens/closes the debug console drawer. */
    debugConsoleToggle: 'debug-console-toggle',

    /** Root marker with data-game-phase / data-game-tick attributes */
    gameSession: 'game-session',

    /** Mission objectives popover card (portaled to document.body) */
    objectivesPopover: 'objectives-popover',
    /** "Start" button on the intro objectives popover */
    objectivesPopoverStart: 'objectives-popover-start',

    /** Centred victory popover (objectives, Hunger to HP, rewards) */
    victoryPopover: 'victory-popover',
    /** Defeat modal root (Retry Mission / Abandon Quest / Leave). */
    defeatModal: 'defeat-modal',
    defeatModalRetry: 'defeat-modal-retry',
    /** Continue / Finish Quest button in the victory popover */
    victoryPopoverContinue: 'victory-popover-continue',

    /** Mission Overview: restore the preview map to its starting units. */
    missionOverviewReset: 'mission-overview-reset',
    /** Suffix with the spawn-group key. */
    missionOverviewSpawnPrefix: 'mission-overview-spawn-',
    /** Suffix with the spawn-group key. Round-number select on a round row. */
    missionOverviewRoundPrefix: 'mission-overview-round-',
    /** Mission Overview: mouse position in map pixels and tile col/row. */
    missionOverviewPointer: 'mission-overview-pointer',
    /** Mission Overview: last open-ground click copied to the clipboard. */
    missionOverviewCopied: 'mission-overview-copied',
    /** Suffix with a MissionOverlayLayer id. Layer toggle in the overview sidebar. */
    missionOverviewLayerPrefix: 'mission-overview-layer-',
    /** Mission Overview: sidebar button that opens the mission's story view. */
    missionOverviewStoryButton: 'mission-overview-story-button',
    /** Mission Overview story view and its sections. */
    missionStoryView: 'mission-story-view',
    missionStoryPre: 'mission-story-pre',
    missionStoryMid: 'mission-story-mid',
    missionStoryPost: 'mission-story-post',
    missionStoryOutcomes: 'mission-story-outcomes',
    /** Suffix with a mission id. "Leads to" link that selects that mission. */
    missionStoryOutcomePrefix: 'mission-story-outcome-',
    /** A dialogue box that carries on the previous box's line (same speaker). */
    missionStoryContinuation: 'mission-story-continuation',
} as const

export type TestId = (typeof TestIds)[keyof typeof TestIds];

export function campaignTabTestId(tabId: string): string {
    return `${TestIds.campaignTabPrefix}${tabId}`;
}

export function characterCardTestId(characterId: string): string {
    return `${TestIds.characterCardPrefix}${characterId}`;
}

export function missionMapNodeTestId(missionId: string): string {
    return `${TestIds.missionMapNodePrefix}${missionId}`;
}

export function missionMapChapterTestId(chapterId: string): string {
    return `${TestIds.missionMapChapterPrefix}${chapterId}`;
}

export function missionMapQuestBankTestId(bankId: string): string {
    return `${TestIds.missionMapQuestBankPrefix}${bankId}`;
}

export function battleAbilityCardTestId(abilityId: string): string {
    return `${TestIds.battleAbilityCardPrefix}${abilityId}`;
}

export function storyChoiceTestId(optionId: string): string {
    return `${TestIds.storyChoicePrefix}${optionId}`;
}

export function lobbySettingRowTestId(key: string): string {
    return `${TestIds.lobbySettingRowPrefix}${key}`;
}
