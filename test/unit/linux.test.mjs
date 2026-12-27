// What only the Linux version does (desktop/linux-menu.js and store.js, run here in Node, on any system): the
// AppImage's entry in the applications menu, and where the data folder is.
import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { homedir, tmpdir } from 'node:os';
import { join } from 'node:path';
import { addAppImageToMenu, desktopEntry } from '../../desktop/linux-menu.js';
import { dataRoot } from '../../desktop/store.js';

const tmp = mkdtempSync(join(tmpdir(), 'cc-linux-'));
after(() => rmSync(tmp, { recursive: true, force: true }));

test('the AppImage’s menu entry: where it is, its icon, written again when the AppImage moved, never over another one', () => {
  const data = join(tmp, 'data');
  const icon = join(tmp, 'icon.png');
  writeFileSync(icon, 'png bytes');
  const env = { XDG_DATA_HOME: data };
  const add = appImage => addAppImageToMenu({ appImage, icon, env, systemEntry: join(tmp, 'no-package.desktop') });
  const entry = join(data, 'applications', 'plymentor.desktop');
  assert.equal(add('/home/s/Apps/Plymentor-1.0.1-x86_64.AppImage'), 'written');
  const text = readFileSync(entry, 'utf8');
  assert.match(text, /^Exec="\/home\/s\/Apps\/Plymentor-1\.0\.1-x86_64\.AppImage" %U$/m);
  assert.match(text, /^StartupWMClass=plymentor$/m, 'the window is matched to it (the app id: package.json desktopName)');
  assert.match(text, /^Icon=plymentor$/m);
  assert.equal(readFileSync(join(data, 'icons', 'hicolor', '256x256', 'apps', 'plymentor.png'), 'utf8'), 'png bytes');
  assert.equal(add('/home/s/Apps/Plymentor-1.0.1-x86_64.AppImage'), 'current');
  assert.equal(add('/home/s/Apps/Plymentor-1.0.2-x86_64.AppImage'), 'written', 'after an update (a new name)');
  assert.match(readFileSync(entry, 'utf8'), /Plymentor-1\.0\.2/);
  // the student's own entry stays; so does the menu when a package has its own
  writeFileSync(entry, '[Desktop Entry]\nName=My chess\nExec=/opt/mine\n');
  assert.equal(add('/home/s/Apps/Plymentor-1.0.2-x86_64.AppImage'), 'not ours');
  assert.equal(readFileSync(entry, 'utf8'), '[Desktop Entry]\nName=My chess\nExec=/opt/mine\n');
  const system = join(tmp, 'plymentor.desktop');
  writeFileSync(system, '[Desktop Entry]');
  assert.equal(addAppImageToMenu({ appImage: '/x.AppImage', icon, env: { XDG_DATA_HOME: join(tmp, 'other') }, systemEntry: system }), 'package');
});

test('the menu entry quotes the AppImage’s path as the desktop entry specification says', () => {
  assert.match(desktopEntry('/home/s/My Apps/Ply"mentor$1`x`\\.AppImage'), /^Exec="\/home\/s\/My Apps\/Ply\\"mentor\\\$1\\`x\\`\\\\\.AppImage" %U$/m);
});

test('the data folder: %LOCALAPPDATA% on Windows, the XDG data folder on Linux', () => {
  assert.equal(dataRoot({ LOCALAPPDATA: 'C:\\Users\\s\\AppData\\Local' }, 'win32'), 'C:\\Users\\s\\AppData\\Local');
  assert.equal(dataRoot({ XDG_DATA_HOME: '/data/s' }, 'linux'), '/data/s');
  assert.equal(dataRoot({ XDG_DATA_HOME: 'relative' }, 'linux'), join(homedir(), '.local', 'share'), 'a relative XDG_DATA_HOME is ignored');
  assert.equal(dataRoot({}, 'linux'), join(homedir(), '.local', 'share'));
});

test('each system’s releases and source code have their own repository', async () => {
  const { repository, repositoryUrl } = await import('../../desktop/repository.js');
  assert.equal(repositoryUrl('linux'), 'https://github.com/zomBeeone/plymentor-linux');
  assert.equal(repositoryUrl('win32'), 'https://github.com/zomBeeone/plymentor');
  assert.equal(repository('darwin'), 'plymentor');
});

test('Stockfish’s Linux archive: the files asked for are taken out of the .tar.gz, a broken one is refused', async () => {
  const { untar } = await import('../../scripts/stockfish-native.mjs');
  const { gzipSync } = await import('node:zlib');
  const entry = (name, text, type = '0') => {
    const h = Buffer.alloc(512);
    h.write(name, 0);
    h.write('0000755\0', 100);
    h.write(`${text.length.toString(8).padStart(11, '0')}\0`, 124);
    h.write('        ', 148);
    h.write(type, 156);
    h.write(`${h.reduce((a, b) => a + b, 0).toString(8).padStart(6, '0')}\0 `, 148);
    return Buffer.concat([h, Buffer.from(text), Buffer.alloc((512 - (text.length % 512)) % 512)]);
  };
  const tar = Buffer.concat([entry('stockfish/', '', '5'), entry('stockfish/wiki/Home.md', 'x'.repeat(700)), entry('stockfish/stockfish-linux', 'the program'), entry('stockfish/AUTHORS', 'the authors'), Buffer.alloc(1024)]);
  const files = untar(gzipSync(tar), ['stockfish-linux', 'AUTHORS', 'missing']);
  assert.deepEqual([...files].map(([n, b]) => [n, b.toString()]), [['stockfish-linux', 'the program'], ['AUTHORS', 'the authors']]);
  tar[513] ^= 1;
  assert.throws(() => untar(gzipSync(Buffer.concat([Buffer.from(tar.subarray(0, 512)), Buffer.alloc(512, 7), tar.subarray(1024)])), ['AUTHORS']), /broken/);
});
