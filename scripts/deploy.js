#!/usr/bin/env node
/**
 * Deploy script: bump version, build, zip production files, upload via SFTP, unzip on server,
 * then apply any pending data migrations on the server (backend/scripts/migrate.php — only
 * migrations newer than the server's recorded version run).
 *
 * Hashed build assets (dist/assets/*-<hash>.*) that the server already has, with the same size,
 * are left out of the zip (see scripts/deployAssetDiff.js); pass --full to upload everything.
 * Usage: npm run deploy [-- --no-build] [-- --no-migrate] [-- --full]
 * Optional .env.deploy key: DEPLOY_PHP_BIN (server PHP CLI path; default `php`).
 *
 * Requires `.env.deploy` placed ONE LEVEL ABOVE the project root (i.e. alongside VibeDarkness/,
 * not inside it). This keeps secrets out of the repo directory entirely.
 * See `.env.deploy.example` in that same parent directory for the required fields.
 */

import { execSync } from 'child_process';
import fs from 'fs';
import path from 'path';
import { posix } from 'node:path';
import { fileURLToPath } from 'url';
import archiver from 'archiver';
import { Client } from 'ssh2';
import { HASHED_ASSETS_DIR, partitionBuildFiles, shouldStore } from './deployAssetDiff.js';

/** Single files to include in the deploy archive (relative to project root). */
const DEPLOY_FILES = [
  'index.php',
  'composer.json',
  'composer.lock',
  'global_constants.js',
  'global_constants.php',
];

/** Files shipped under a different name: [source relative to project root, name in the archive]. */
const DEPLOY_RENAMED_FILES = [
  // Apache rules for the site root: serve dist/assets directly, route everything else to index.php.
  ['deploy/apache.htaccess', '.htaccess'],
];

/** Build output directory: zipped file by file, leaving out assets the server already has. */
const BUILD_DIR = 'dist';

/** Other directories to include whole in the deploy archive (relative to project root). */
const DEPLOY_DIRS = [
  'backend',
  'vendor',
];

/** Output zip filename (created in project root). */
const DEPLOY_ZIP_NAME = 'deploy.zip';

const DEFAULT_REMOTE_PATH = '~/public_html/darkness.jprevoe.com';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const rootDir = path.resolve(__dirname, '..');
// .env.deploy lives one level above the project root so it is never inside the repo directory.
const deployEnvDir = path.resolve(rootDir, '..');
const zipPath = path.join(rootDir, DEPLOY_ZIP_NAME);
const packageJsonPath = path.join(rootDir, 'package.json');

function loadDeployEnv() {
  const envPath = path.join(deployEnvDir, '.env.deploy');
  if (!fs.existsSync(envPath)) {
    return {};
  }
  const out = {};
  for (const line of fs.readFileSync(envPath, 'utf8').split('\n')) {
    const trimmed = line.trim();
    if (!trimmed || trimmed.startsWith('#')) {
      continue;
    }
    const eq = trimmed.indexOf('=');
    if (eq === -1) {
      continue;
    }
    const key = trimmed.slice(0, eq).trim();
    let val = trimmed.slice(eq + 1).trim();
    if (
      (val.startsWith('"') && val.endsWith('"'))
      || (val.startsWith("'") && val.endsWith("'"))
    ) {
      val = val.slice(1, -1);
    }
    out[key] = val;
  }
  return out;
}

function requireDeployConfig(env) {
  const missing = ['DEPLOY_SSH_HOST', 'DEPLOY_SSH_USER', 'DEPLOY_SSH_KEY'].filter((k) => !env[k]);
  if (missing.length > 0) {
    throw new Error(
      `Missing ${missing.join(', ')} in .env.deploy. Copy .env.deploy.example from the Programming/ directory (one level above VibeDarkness/) and fill in your SSH details.`,
    );
  }
  const keyPath = path.resolve(rootDir, env.DEPLOY_SSH_KEY);
  if (!fs.existsSync(keyPath)) {
    throw new Error(`SSH private key not found: ${keyPath}`);
  }
  return {
    host: env.DEPLOY_SSH_HOST,
    port: Number(env.DEPLOY_SSH_PORT || 22),
    username: env.DEPLOY_SSH_USER,
    privateKeyPath: keyPath,
    passphrase: env.DEPLOY_SSH_PASSPHRASE || undefined,
    remotePath: env.DEPLOY_REMOTE_PATH || DEFAULT_REMOTE_PATH,
    /** PHP CLI on the server (override if `php` is not on the SSH PATH). */
    phpBin: env.DEPLOY_PHP_BIN || 'php',
  };
}

function bumpPatchVersion(version) {
  const match = /^(\d+)\.(\d+)\.(\d+)(.*)$/.exec(version);
  if (!match) {
    throw new Error(`Invalid package.json version: ${version}`);
  }
  const major = match[1];
  const minor = match[2];
  const patch = Number(match[3]) + 1;
  return `${major}.${minor}.${patch}`;
}

function bumpPackagePatchVersion() {
  const pkg = JSON.parse(fs.readFileSync(packageJsonPath, 'utf8'));
  const previous = pkg.version;
  const next = bumpPatchVersion(previous);
  pkg.version = next;
  fs.writeFileSync(packageJsonPath, `${JSON.stringify(pkg, null, 2)}\n`, 'utf8');
  console.log(`Deploy: version ${previous} → ${next}`);
  return next;
}

function renderUploadProgress(transferred, total) {
  const width = 32;
  const pct = total > 0 ? transferred / total : 0;
  const filled = Math.round(width * pct);
  const bar = '█'.repeat(filled) + '░'.repeat(width - filled);
  const mb = (n) => (n / 1024 / 1024).toFixed(1);
  process.stdout.write(
    `\rDeploy: upload [${bar}] ${(pct * 100).toFixed(0)}% ${mb(transferred)}/${mb(total)} MB`,
  );
}

function sshConnect(config) {
  return new Promise((resolve, reject) => {
    const conn = new Client();
    conn
      .on('ready', () => resolve(conn))
      .on('error', reject)
      .connect({
        host: config.host,
        port: config.port,
        username: config.username,
        privateKey: fs.readFileSync(config.privateKeyPath),
        ...(config.passphrase ? { passphrase: config.passphrase } : {}),
      });
  });
}

function sftpSession(conn) {
  return new Promise((resolve, reject) => {
    conn.sftp((err, sftp) => (err ? reject(err) : resolve(sftp)));
  });
}

function sftpRealpath(sftp, remote) {
  return new Promise((resolve, reject) => {
    sftp.realpath(remote, (err, abs) => (err ? reject(err) : resolve(abs)));
  });
}

async function resolveRemoteDir(sftp, configuredPath) {
  if (!configuredPath.startsWith('~/')) {
    return configuredPath;
  }
  const home = await sftpRealpath(sftp, '.');
  return posix.join(home, configuredPath.slice(2));
}

function sftpFastPut(sftp, localPath, remotePath, totalBytes) {
  return new Promise((resolve, reject) => {
    let lastPct = -1;
    sftp.fastPut(localPath, remotePath, {
      step: (transferred) => {
        const pct = totalBytes > 0 ? Math.floor((transferred / totalBytes) * 100) : 0;
        if (pct !== lastPct) {
          lastPct = pct;
          renderUploadProgress(transferred, totalBytes);
        }
      },
    }, (err) => {
      if (err) {
        reject(err);
        return;
      }
      renderUploadProgress(totalBytes, totalBytes);
      process.stdout.write('\n');
      resolve();
    });
  });
}

function sshExec(conn, command) {
  return new Promise((resolve, reject) => {
    conn.exec(command, (err, stream) => {
      if (err) {
        reject(err);
        return;
      }
      let stderr = '';
      stream.on('close', (code) => {
        if (code === 0) {
          resolve();
          return;
        }
        reject(new Error(`Remote command failed (exit ${code}): ${stderr.trim() || command}`));
      });
      stream.stderr.on('data', (chunk) => {
        stderr += chunk.toString();
      });
      stream.resume();
    });
  });
}

/** Like sshExec, but streams the remote output to the console and resolves with the exit code. */
function sshExecStreamed(conn, command) {
  return new Promise((resolve, reject) => {
    conn.exec(command, (err, stream) => {
      if (err) {
        reject(err);
        return;
      }
      stream.on('close', (code) => resolve(code ?? 0));
      stream.on('data', (chunk) => process.stdout.write(`  [server] ${chunk}`));
      stream.stderr.on('data', (chunk) => process.stderr.write(`  [server] ${chunk}`));
    });
  });
}

/** Exit code from backend/scripts/migrate.php when another run holds the lock. */
const MIGRATE_EXIT_LOCKED = 3;

/**
 * Applies pending data migrations on the server (backend/scripts/migrate.php). The server
 * tracks the applied version in storage/_migrations/ledger.json, so this is a no-op unless
 * this deploy ships a new migration. The code is already live at this point, so a failure
 * does not abort the deploy; it is reported loudly and the process exits non-zero.
 */
async function runRemoteMigrations(conn, quotedDir, phpBin) {
  console.log('Deploy: applying pending data migrations on server...');
  try {
    const code = await sshExecStreamed(conn, `cd ${quotedDir} && ${phpBin} backend/scripts/migrate.php`);
    if (code === 0) {
      console.log('Deploy: migrations up to date.');
      return;
    }
    process.exitCode = 1;
    const reason = code === MIGRATE_EXIT_LOCKED ? 'another migration run is in progress' : `exit code ${code}`;
    console.error(
      `Deploy: MIGRATION FAILED (${reason}). The new code is live; check the output above, fix, `
      + `then rerun on the server: cd <deploy dir> && ${phpBin} backend/scripts/migrate.php`,
    );
  } catch (e) {
    process.exitCode = 1;
    console.error(`Deploy: MIGRATION NOT RUN — could not execute on server: ${e.message}`);
  }
}

/** SFTP status code for a path that does not exist. */
const SFTP_NO_SUCH_FILE = 2;

function sftpReaddir(sftp, remote) {
  return new Promise((resolve, reject) => {
    sftp.readdir(remote, (err, list) => (err ? reject(err) : resolve(list)));
  });
}

/**
 * Lists the files under `remoteRoot/relDir` on the server, recursively.
 * @returns {Promise<Map<string, number>>} path relative to `remoteRoot` (posix) → size in bytes;
 *   empty when the folder does not exist yet (first deploy).
 */
async function listRemoteFiles(sftp, remoteRoot, relDir) {
  const sizes = new Map();
  const walk = async (rel) => {
    let entries;
    try {
      entries = await sftpReaddir(sftp, posix.join(remoteRoot, rel));
    } catch (e) {
      if (e.code === SFTP_NO_SUCH_FILE) {
        return;
      }
      throw e;
    }
    for (const entry of entries) {
      const childRel = posix.join(rel, entry.filename);
      if (entry.attrs.isDirectory()) {
        await walk(childRel);
      } else if (entry.attrs.isFile()) {
        sizes.set(childRel, entry.attrs.size);
      }
    }
  };
  await walk(relDir);
  return sizes;
}

/** Lists the files under `rootDir/relDir`, recursively, as `{ rel, abs, size }` (rel is posix). */
function listLocalFiles(relDir) {
  const files = [];
  const walk = (rel) => {
    for (const entry of fs.readdirSync(path.join(rootDir, rel), { withFileTypes: true })) {
      const childRel = posix.join(rel, entry.name);
      const abs = path.join(rootDir, childRel);
      if (entry.isDirectory()) {
        walk(childRel);
      } else if (entry.isFile()) {
        files.push({ rel: childRel, abs, size: fs.statSync(abs).size });
      }
    }
  };
  walk(relDir);
  return files;
}

const formatMb = (bytes) => `${(bytes / 1024 / 1024).toFixed(1)} MB`;

/**
 * Opens one SSH connection for the whole deploy: lists the assets already on the server,
 * zips what is missing, uploads, extracts and migrates.
 */
async function deploy(config, { migrate, full }) {
  const conn = await sshConnect(config);
  try {
    const sftp = await sftpSession(conn);
    const remoteDir = await resolveRemoteDir(sftp, config.remotePath);

    let remoteAssetSizes = null;
    if (full) {
      console.log('Deploy: uploading every build asset (--full).');
    } else {
      console.log(`Deploy: listing ${HASHED_ASSETS_DIR}/ on server...`);
      remoteAssetSizes = await listRemoteFiles(sftp, remoteDir, HASHED_ASSETS_DIR);
      console.log(`Deploy: server has ${remoteAssetSizes.size} build assets.`);
    }

    await createDeployZip(remoteAssetSizes);

    const zipBytes = fs.statSync(zipPath).size;
    const remoteZip = posix.join(remoteDir, DEPLOY_ZIP_NAME);
    console.log(`Deploy: uploading to ${remoteZip}...`);
    await sftpFastPut(sftp, zipPath, remoteZip, zipBytes);
    console.log('Deploy: extracting on server...');
    const quotedDir = `'${remoteDir.replace(/'/g, `'\\''`)}'`;
    const quotedZip = `'${remoteZip.replace(/'/g, `'\\''`)}'`;
    // The zip lands in the web root; remove it once extracted so it is never downloadable.
    await sshExec(conn, `cd ${quotedDir} && unzip -o ${quotedZip} && rm -f ${quotedZip}`);
    console.log('Deploy: remote extract complete.');
    if (migrate) {
      await runRemoteMigrations(conn, quotedDir, config.phpBin);
    } else {
      console.log('Deploy: skipping migration (--no-migrate).');
    }
  } finally {
    conn.end();
  }
}

/**
 * Writes deploy.zip. Build files are added one by one: hashed assets the server already has
 * (`remoteAssetSizes`, null = none) are left out, and already-compressed media is stored
 * rather than deflated again.
 */
async function createDeployZip(remoteAssetSizes) {
  console.log(`Deploy: creating ${DEPLOY_ZIP_NAME}...`);
  const buildFiles = fs.existsSync(path.join(rootDir, BUILD_DIR)) ? listLocalFiles(BUILD_DIR) : [];
  const { upload, skipped } = partitionBuildFiles(buildFiles, remoteAssetSizes);
  const sum = (files) => files.reduce((n, f) => n + f.size, 0);
  console.log(
    `Deploy: build files — ${upload.length} to upload (${formatMb(sum(upload))}), `
    + `${skipped.length} already on server (${formatMb(sum(skipped))} skipped).`,
  );

  const output = fs.createWriteStream(zipPath);
  const archive = archiver('zip', { zlib: { level: 9 } });

  await new Promise((resolve, reject) => {
    output.on('close', resolve);
    output.on('error', reject);
    archive.on('error', reject);
    archive.pipe(output);

    for (const name of DEPLOY_FILES) {
      const fullPath = path.join(rootDir, name);
      if (fs.existsSync(fullPath)) {
        archive.file(fullPath, { name });
      }
    }
    for (const [source, name] of DEPLOY_RENAMED_FILES) {
      archive.file(path.join(rootDir, source), { name });
    }
    for (const name of DEPLOY_DIRS) {
      const fullPath = path.join(rootDir, name);
      if (fs.existsSync(fullPath) && fs.statSync(fullPath).isDirectory()) {
        archive.directory(fullPath, name);
      }
    }
    // Hashed assets come first in `upload`, so they extract before the index.html that needs them.
    for (const file of upload) {
      archive.file(file.abs, { name: file.rel, store: shouldStore(file.rel) });
    }

    archive.finalize();
  });
  console.log(`Deploy: ${DEPLOY_ZIP_NAME} is ${formatMb(fs.statSync(zipPath).size)}.`);
}

const noBuild = process.argv.includes('--no-build');
const noMigrate = process.argv.includes('--no-migrate');
const fullUpload = process.argv.includes('--full');

const deployConfig = requireDeployConfig(loadDeployEnv());

bumpPackagePatchVersion();

if (noBuild) {
  console.log('Deploy: skipping build (--no-build).');
} else {
  console.log('Deploy: building frontend...');
  execSync('npm run build', {
    cwd: rootDir,
    stdio: 'inherit',
  });
}

await deploy(deployConfig, { migrate: !noMigrate, full: fullUpload });

console.log('Deploy: done.');

/***
 * AGENTS: DO NOT MODIFY THIS SECTION.  IT IS FOR HUMAN INSTRUCTION ONLY.
 *
 * Step 1: Enable SSH in GoDaddy
 * Go to GoDaddy Products
 * Under Web Hosting, click Manage on your cPanel account
 * Settings → Server → SSH access → Manage
 * Turn SSH access on
 * GoDaddy will show connection info, typically:
 *
 * Host: something like server123.web-hosting.com or an IP
 * Username: your cPanel username (not your email)
 * Port: 22
 * Password: same as your cPanel password
 * Save those — you’ll need them to test.
 *
 * Step 2: Set up SSH keys (recommended)
 * Password auth works for a quick test, but for npm run deploy you want a key so you’re not storing your cPanel password in a script.
 *
 * Generate a key on your Windows machine
 * In PowerShell:
 *
 * ssh-keygen -t ed25519 -C "vibedarkness-deploy" -f $env:USERPROFILE\.ssh\godaddy_deploy
 * Press Enter for no passphrase (convenient for automation) or set one if you prefer.
 *
 * That creates:
 *
 * Private key: C:\Users\Jeremy\.ssh\godaddy_deploy (never commit this)
 * Public key: C:\Users\Jeremy\.ssh\godaddy_deploy.pub
 * Add the public key in cPanel
 * Log into cPanel (not WHM unless you’re on a reseller plan — regular hosting uses cPanel)
 * Security → SSH Access → Manage SSH Keys
 * Import Key
 * Paste the contents of godaddy_deploy.pub
 * Click Import, then Manage → Authorize on that key
 * Test the connection
 * ssh -i $env:USERPROFILE\.ssh\godaddy_deploy YOUR_CPANEL_USER@YOUR_SSH_HOST
 * If it works, you’ll get a shell on the server. Type pwd — you’ll usually land in /home/YOUR_CPANEL_USER.
 *
 * Find your web root:
 *
 * ls
 * # look for public_html (main site) or a subfolder if you use addon domains
 * For this project the deploy target is:
 *
 * ~/public_html/darkness.jprevoe.com
 * Step 3: Test file upload manually
 * Once SSH works, test scp:
 *
 * scp -i $env:USERPROFILE\.ssh\godaddy_deploy deploy.zip YOUR_CPANEL_USER@YOUR_SSH_HOST:~/public_html/darkness.jprevoe.com/
 * Then SSH in and unzip:
 *
 * ssh -i $env:USERPROFILE\.ssh\godaddy_deploy YOUR_CPANEL_USER@YOUR_SSH_HOST "cd public_html/darkness.jprevoe.com && unzip -o deploy.zip"
 * If unzip isn’t found, try tar -xf deploy.zip or extract via cPanel File Manager once to confirm the zip is valid.
 */
