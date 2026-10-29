// Linux: Plymentor in the desktop's applications menu when it runs from an AppImage (the .deb and .rpm packages
// install their own entry in /usr/share/applications). The entry is the student's own (~/.local/share/applications,
// $XDG_DATA_HOME), named after the app's id (plymentor.desktop) so that the desktop matches the window to it — its
// icon in the dock —, and written again when the AppImage has moved or been updated (a new file name). An entry that
// Plymentor did not write is left alone.
import { existsSync, mkdirSync, readFileSync, renameSync, writeFileSync } from 'node:fs';
import { homedir } from 'node:os';
import { dirname, isAbsolute, join } from 'node:path';

const MARK = 'X-Plymentor-AppImage=true';

// a desktop entry's Exec argument, quoted (the Desktop Entry Specification: \ " ` $ escaped inside the quotes)
const quoted = file => `"${file.replace(/[\\"`$]/g, c => `\\${c}`)}"`;

export function desktopEntry(appImage) {
  return [
    '[Desktop Entry]',
    'Type=Application',
    'Name=Plymentor',
    'GenericName=Chess trainer',
    'Comment=Chess training with an AI coach and Stockfish',
    `Exec=${quoted(appImage)} %U`,
    'Icon=plymentor',
    'Terminal=false',
    'Categories=Game;BoardGame;Education;',
    'Keywords=chess;stockfish;coach;training;openings;',
    'StartupWMClass=plymentor',
    MARK,
    '',
  ].join('\n');
}

/**
 * appImage: the AppImage the app runs from ($APPIMAGE); icon: a PNG of the icon (256 px). Returns what it did:
 * 'written', 'current', or why not ('package', 'not ours', 'failed').
 */
export function addAppImageToMenu({ appImage, icon, env = process.env, systemEntry = '/usr/share/applications/plymentor.desktop', log = () => {} }) {
  if (existsSync(systemEntry)) return 'package';
  const data = env.XDG_DATA_HOME && isAbsolute(env.XDG_DATA_HOME) ? env.XDG_DATA_HOME : join(homedir(), '.local', 'share');
  const file = join(data, 'applications', 'plymentor.desktop');
  const text = desktopEntry(appImage);
  let before = null;
  try {
    before = readFileSync(file, 'utf8');
  } catch {
    /* not there yet */
  }
  if (before !== null && !before.includes(MARK)) return 'not ours';
  if (before === text) return 'current';
  try {
    const png = join(data, 'icons', 'hicolor', '256x256', 'apps', 'plymentor.png');
    mkdirSync(dirname(png), { recursive: true });
    writeFileSync(png, readFileSync(icon));
    mkdirSync(dirname(file), { recursive: true });
    writeFileSync(`${file}.tmp`, text);
    renameSync(`${file}.tmp`, file); // (the menu never sees half an entry)
    log(`the applications menu has Plymentor (${appImage})`);
    return 'written';
  } catch (e) {
    log('the applications menu entry could not be written:', e);
    return 'failed';
  }
}
