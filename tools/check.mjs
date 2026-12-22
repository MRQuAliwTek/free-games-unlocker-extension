// Static sanity check: manifest references and translations, JS syntax,
// relative imports.
// Run: node tools/check.mjs
import { readFileSync, existsSync, readdirSync, statSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { dirname, join, resolve, relative } from 'node:path';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const problems = [];
const must = (cond, msg) => {
  if (!cond) problems.push(msg);
};

const manifest = JSON.parse(readFileSync(join(root, 'manifest.json'), 'utf8'));
must(manifest.manifest_version === 3, 'manifest_version must be 3');
const referenced = [
  manifest.background.service_worker,
  manifest.action.default_popup,
  manifest.options_ui.page,
  ...Object.values(manifest.icons),
  ...Object.values(manifest.action.default_icon),
  ...manifest.content_scripts.flatMap((c) => c.js),
];
for (const f of referenced) must(existsSync(join(root, f)), `manifest references a missing file: ${f}`);

// The manifest's name and description come from _locales. The browser refuses
// to load the extension when the default locale lacks one of them; any other
// language would silently show English. The lengths are Chrome's limits.
const MAX_LENGTH = { name: 75, short_name: 12, description: 132 };
const localesDir = join(root, '_locales');
const locales = existsSync(localesDir)
  ? readdirSync(localesDir, { withFileTypes: true }).filter((d) => d.isDirectory()).map((d) => d.name)
  : [];
must(locales.includes(manifest.default_locale), `default_locale "${manifest.default_locale}" has no folder in _locales`);
const usedMessages = new Set([...JSON.stringify(manifest).matchAll(/__MSG_(\w+)__/g)].map((m) => m[1]));
for (const locale of locales) {
  let messages;
  try {
    messages = JSON.parse(readFileSync(join(localesDir, locale, 'messages.json'), 'utf8'));
  } catch (e) {
    problems.push(`_locales/${locale}/messages.json: ${e.message}`);
    continue;
  }
  const message = (key) => String((messages[key] && messages[key].message) || '').trim();
  for (const key of usedMessages) must(message(key), `_locales/${locale}/messages.json has no text for ${key}`);
  for (const [field, max] of Object.entries(MAX_LENGTH)) {
    const { length } = manifest[field].replace(/__MSG_(\w+)__/g, (m, key) => message(key));
    must(length <= max, `_locales/${locale}: the ${field} has ${length} characters, ${max} is the limit`);
  }
}

function walk(dir) {
  return readdirSync(dir).flatMap((name) => {
    const p = join(dir, name);
    if (['node_modules', '.git'].includes(name)) return [];
    return statSync(p).isDirectory() ? walk(p) : [p];
  });
}

const files = walk(root).filter((p) => /\.(m?js)$/.test(p));
for (const file of files) {
  try {
    execFileSync(process.execPath, ['--check', file], { stdio: 'pipe' });
  } catch (e) {
    problems.push(`syntax error in ${relative(root, file)}:\n${e.stderr}`);
  }
  const src = readFileSync(file, 'utf8');
  for (const m of src.matchAll(/^\s*import\s[^'"]*['"](\.{1,2}\/[^'"]+)['"]/gm)) {
    const target = resolve(dirname(file), m[1]);
    must(existsSync(target), `${relative(root, file)} imports a missing module ${m[1]}`);
  }
}

for (const html of walk(join(root, 'ui')).filter((p) => p.endsWith('.html'))) {
  const src = readFileSync(html, 'utf8');
  for (const m of src.matchAll(/(?:src|href)="([^"#:]+)"/g)) {
    must(existsSync(resolve(dirname(html), m[1])), `${relative(root, html)} references a missing file ${m[1]}`);
  }
}

if (problems.length) {
  console.error(problems.join('\n'));
  process.exit(1);
}
console.log(`OK: manifest (${locales.length} languages), ${files.length} script files and UI references look consistent.`);
