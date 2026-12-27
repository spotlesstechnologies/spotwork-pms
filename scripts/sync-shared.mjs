// Copies shared/ into each web application's src/shared, so each one builds on
// its own. `--check` fails when a copy has drifted (used in CI).
import { cpSync, existsSync, readdirSync, readFileSync, rmSync } from 'node:fs';
import { join } from 'node:path';

const root = join(import.meta.dirname, '..');
const source = join(root, 'shared');
const check = process.argv.includes('--check');
const list = (dir) =>
  existsSync(dir)
    ? readdirSync(dir, { recursive: true, withFileTypes: true })
        .filter((e) => e.isFile())
        .map((e) => join(e.parentPath, e.name).slice(dir.length + 1))
        .sort()
    : [];
const read = (dir, file) => readFileSync(join(dir, file), 'utf8').replaceAll('\r\n', '\n');

let drift = false;
for (const app of ['spotwork-frontend', 'spotwork-admin']) {
  const target = join(root, app, 'src', 'shared');
  if (check) {
    const names = new Set([...list(source), ...list(target)]);
    for (const name of names) {
      const same = existsSync(join(source, name)) && existsSync(join(target, name)) && read(source, name) === read(target, name);
      if (!same) {
        drift = true;
        console.error(`${app}/src/shared/${name} differs from shared/${name}`);
      }
    }
  } else {
    rmSync(target, { recursive: true, force: true });
    cpSync(source, target, { recursive: true });
  }
}
if (drift) {
  console.error('Edit shared/, then run: node scripts/sync-shared.mjs');
  process.exit(1);
}
console.log(check ? 'Shared code is in sync.' : 'Shared code copied.');
