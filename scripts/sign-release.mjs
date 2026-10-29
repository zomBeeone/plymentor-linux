// Signs a release for Plymentor's updates, after `npm run dist`:
//   npm run release:sign
// Takes release/Plymentor-<version>-setup.exe (the releases have only the installer) and the notes of <version> in
// CHANGELOG.md, signs them with the release key (scripts/release-key.mjs), and writes release/latest.yml — the file the
// app's updater reads from the newest GitHub release — with the signed entry (desktop/update-manifest.js). It then reads
// that file the way the app does, with the key the app has built in (desktop/update-key.js), and lists the files to
// upload.
//
// The Linux version (built on Linux with `npm run dist:linux`: the AppImage, the .deb, the .rpm and electron-builder's
// latest-linux.yml) is signed on the release computer too — the key stays there:
//   npm run release:sign -- --linux [folder]      (the folder with those four files; release/linux, else release)
// writes the signed latest-linux.yml next to them.
import { createHash } from 'node:crypto';
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import yaml from 'js-yaml';
import { APP_VERSION } from '../shared/protocol.js';
import { LINUX_FILES, hashFile, readRelease, setupName, signRelease } from '../desktop/update-manifest.js';
import { RELEASE_KEYS } from '../desktop/update-key.js';
import { KEY_FILE, publicHalf } from './release-key.mjs';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const args = process.argv.slice(2);
const linux = args.includes('--linux');
const given = args.find(a => !a.startsWith('--'));
const dir = given ? resolve(given) : linux && existsSync(join(root, 'release', 'linux')) ? join(root, 'release', 'linux') : join(root, 'release');
const version = APP_VERSION;
const fail = msg => {
  console.error(msg);
  process.exit(1);
};

const pkg = JSON.parse(readFileSync(join(root, 'package.json'), 'utf8'));
if (pkg.version !== version) fail(`package.json says ${pkg.version}, shared/protocol.js ${version}.`);
if (!existsSync(KEY_FILE)) fail(`No release key at ${KEY_FILE} (scripts/release-key.mjs).`);
const key = readFileSync(KEY_FILE, 'utf8');
if (!RELEASE_KEYS.includes(publicHalf(key))) fail(`The release key ${KEY_FILE} is not the one the app trusts (desktop/update-key.js).`);

// the notes and the date of this version: its section of CHANGELOG.md ("## 1.0.0 — 2026-10-23 — title")
const changelog = readFileSync(join(root, 'CHANGELOG.md'), 'utf8').replace(/\r\n/g, '\n');
const at = changelog.indexOf(`\n## ${version} `);
if (at < 0) fail(`CHANGELOG.md has no section for ${version}.`);
const section = changelog.slice(at + 1, changelog.indexOf('\n## ', at + 1) >>> 0);
const heading = section.slice(0, section.indexOf('\n'));
const date = /\b(\d{4}-\d{2}-\d{2})\b/.exec(heading)?.[1];
if (!date) fail(`The CHANGELOG.md heading of ${version} has no date: ${heading}`);
const notes = `${heading.replace(/^##\s*/, '')}\n\n${section.slice(heading.length).trim()}`;
const sha256 = f => createHash('sha256').update(readFileSync(f)).digest('hex');

if (linux) {
  // electron-builder's latest-linux.yml describes the three files (the AppImage's entry with the size of the blockmap
  // inside it, for differential downloads): it stays as it is, with the signed entry added
  const ymlFile = join(dir, 'latest-linux.yml');
  if (!existsSync(ymlFile)) fail(`Missing ${ymlFile}: build with npm run dist:linux (on Linux) and copy its release/ files here.`);
  const built = yaml.load(readFileSync(ymlFile, 'utf8'));
  if (built.plymentor) console.log('(latest-linux.yml was signed before: signing it again)');
  if (built.version !== version) fail(`${ymlFile} is of version ${built.version}, not ${version}.`);
  const release = { platform: 'linux', version, date, notes };
  const paths = {};
  for (const [id, name] of Object.entries(LINUX_FILES)) {
    const file = join(dir, name(version));
    if (!existsSync(file)) fail(`Missing ${file}.`);
    release[id] = await hashFile(file);
    paths[id] = file;
    const entry = built.files?.find(f => f.url === name(version));
    if (!entry || entry.sha512 !== release[id].sha512 || Number(entry.size) !== release[id].size) fail(`${ymlFile} does not describe ${name(version)} as it is.`);
  }
  if (built.files.length !== Object.keys(LINUX_FILES).length) fail(`${ymlFile} lists other files too: ${built.files.map(f => f.url).join(', ')}`);
  const latest = { ...built, releaseDate: built.releaseDate || new Date().toISOString(), plymentor: signRelease(release, key) };
  // (JSON is YAML: electron-updater reads it as it is)
  writeFileSync(ymlFile, `${JSON.stringify(latest, null, 2)}\n`);
  const check = readRelease(yaml.load(readFileSync(ymlFile, 'utf8')), RELEASE_KEYS, 'linux');
  if (check.version !== version) fail('The signed latest-linux.yml could not be read back.');
  console.log(`Signed the Linux version of Plymentor ${version} (${date}). Upload these four files to the GitHub release v${version}:`);
  for (const f of [...Object.values(paths), ymlFile]) console.log(`  ${f}`);
  console.log('\nSHA-256:');
  for (const f of Object.values(paths)) console.log(`${sha256(f)}  ${f.split(/[\\/]/).pop()}`);
  process.exit(0);
}

const setupFile = join(dir, setupName(version));
for (const f of [setupFile, `${setupFile}.blockmap`]) if (!existsSync(f)) fail(`Missing ${f}: run npm run dist first.`);
const setup = await hashFile(setupFile);
// electron-builder's own latest.yml must describe the same installer (its blockmap belongs to it)
const built = yaml.load(readFileSync(join(dir, 'latest.yml'), 'utf8'));
if (built.plymentor) console.log('(latest.yml was signed before: signing it again)');
else if (built.version !== version || built.sha512 !== setup.sha512) fail(`release/latest.yml is not the one electron-builder wrote for this installer.`);

const signed = signRelease({ version, date, notes, setup }, key);
const latest = {
  version,
  files: [{ url: setupName(version), sha512: setup.sha512, size: setup.size }],
  path: setupName(version),
  sha512: setup.sha512,
  releaseDate: new Date().toISOString(),
  plymentor: signed,
};
// (JSON is YAML: electron-updater reads it as it is)
writeFileSync(join(dir, 'latest.yml'), `${JSON.stringify(latest, null, 2)}\n`);

// read back as the app will
const check = readRelease(yaml.load(readFileSync(join(dir, 'latest.yml'), 'utf8')), RELEASE_KEYS, 'win32');
if (check.version !== version) fail('The signed latest.yml could not be read back.');

console.log(`Signed Plymentor ${version} (${date}). Upload these three files to the GitHub release v${version}:`);
for (const f of [setupFile, `${setupFile}.blockmap`, join(dir, 'latest.yml')]) console.log(`  ${f}`);
console.log(`\nSHA-256:\n${sha256(setupFile)}  ${setupName(version)}`);
