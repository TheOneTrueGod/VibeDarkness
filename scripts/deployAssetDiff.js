/**
 * Decides which build files a deploy must upload (used by scripts/deploy.js).
 *
 * Vite names every file under dist/assets/ after a hash of its contents
 * (`assets/[name]-[hash][extname]`, see vite.config.ts), so a file already on the server
 * with the same path holds the same bytes and does not need uploading again. The size is
 * compared as well, so a file left half-written by an interrupted unzip is sent again.
 */

/** Folder (relative to the deploy root) whose files carry a content hash in their names. */
export const HASHED_ASSETS_DIR = 'dist/assets';

/** `<name>-<hash>.<ext>`, or its sourcemap `<name>-<hash>.<ext>.map`. Vite hashes are 8+ chars. */
const HASHED_NAME = /-[A-Za-z0-9_-]{8,}\.[A-Za-z0-9]+(\.map)?$/;

/** Extensions that are already compressed: zipping them again only costs time. */
const STORE_EXTENSIONS = new Set([
  '.mp3', '.ogg', '.m4a', '.aac', '.opus',
  '.jpg', '.jpeg', '.png', '.webp', '.gif', '.avif',
  '.woff', '.woff2', '.zip', '.gz', '.br',
]);

/** True when `relPath` (posix, relative to the deploy root) is a content-hashed build asset. */
export function isHashedAsset(relPath) {
  return relPath.startsWith(`${HASHED_ASSETS_DIR}/`) && HASHED_NAME.test(relPath);
}

/** True when the file should go into the zip uncompressed (STORE) rather than deflated. */
export function shouldStore(relPath) {
  const dot = relPath.lastIndexOf('.');
  return dot !== -1 && STORE_EXTENSIONS.has(relPath.slice(dot).toLowerCase());
}

/**
 * Splits local build files into those to upload and those the server already has.
 *
 * @param {{ rel: string, size: number }[]} localFiles  Paths relative to the deploy root (posix).
 * @param {Map<string, number> | null} remoteSizes  Server files under HASHED_ASSETS_DIR (path → size);
 *   null uploads everything.
 * @returns {{ upload: typeof localFiles, skipped: typeof localFiles }}
 *   `upload` lists hashed assets first, so the zip extracts them before the index.html that
 *   references them.
 */
export function partitionBuildFiles(localFiles, remoteSizes) {
  const assets = [];
  const others = [];
  const skipped = [];
  for (const file of localFiles) {
    if (!isHashedAsset(file.rel)) {
      others.push(file);
    } else if (remoteSizes && remoteSizes.get(file.rel) === file.size) {
      skipped.push(file);
    } else {
      assets.push(file);
    }
  }
  return { upload: [...assets, ...others], skipped };
}
