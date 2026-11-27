# Music

Client-side music transport for Minion Battles. Owns playlists, preload, crossfade, and persisted volume / mute / autoplay. React chrome lives in `ui/components/MusicPlayer.tsx` (global title bar).

| File | Purpose |
|------|---------|
| `MusicPlayerController.ts` | Dual-channel playback singleton: play/pause, playlists, single songs, preload, crossfade |
| `playlists.ts` | Song asset URLs and the menu / battle / boss playlist definitions |
| `musicPlayerSettings.ts` | localStorage load/save for volume, mute, and autoplay/autopause |
| `crossfadeTiming.ts` | Pure fade-window math (in/out offsets vs duration) |
| `playlistIdForGamePhase.ts` | Which playlist to request for a lobby game phase + mission type |
| `musicLoadGate.ts` | `whenEssentialAssetsLoaded()`: resolves after page `load` + browser idle; the singleton's `loadGate` |

## Downloads are polite

Music is not essential, so it must never compete with the game's own assets:

- **Nothing before the gate.** Until `loadGate` resolves, `play` / `preload` calls only record intent (status may read `playing`); audio elements are created with `preload = 'none'`, so creating one downloads nothing.
- **One download at a time.** A single download slot is shared by background preloads and the playing song. The slot frees on the element's `suspend` (browser stopped fetching) or `error` event, or after `MUSIC_DOWNLOAD_SLOT_TIMEOUT_MS`.
- **The requested playlist goes first.** `playPlaylist` moves its songs to the front of the queue; `preloadSong` / `preloadPlaylist` / `preloadAll` append.
- **Caching is the server's job.** Built assets are served by `backend/Http/StaticAssetResponder.php` (before the PHP session starts) with long-lived `Cache-Control`, ETag, and byte-range support.
