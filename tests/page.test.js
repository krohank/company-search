// There is no build step to notice a wrong name, so these tests do: scripts,
// ids and icons that the code asks for must exist.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile, readdir } from 'node:fs/promises';

const read = (file) => readFile(new URL(`../${file}`, import.meta.url), 'utf8');
const html = await read('public/index.html');
const icons = await read('public/assets/icons.svg');
const names = await readdir(new URL('../public/js/', import.meta.url));
const scripts = await Promise.all(names.map(async (name) => ({ name, code: await read(`public/js/${name}`) })));
const all = (text, pattern) => [...text.matchAll(pattern)].map((match) => match[1]);

test('every script is loaded together with the page', () => {
  assert.deepEqual(all(html, /rel="modulepreload" href="js\/([^"]+)"/g).sort(), names.filter((name) => name !== 'app.js').sort());
});

test('every id the code looks up is on the page', () => {
  const made = scripts.flatMap(({ code }) => all(code, /\bid: '([\w-]+)'/g));
  const known = new Set([...all(html, /\bid="([\w-]+)"/g), ...made]);
  for (const { name, code } of scripts) {
    for (const id of all(code, /\$\('([\w-]+)'\)/g)) assert.ok(known.has(id), `${name} looks for #${id}`);
  }
});

test('labels and descriptions in the page point at something', () => {
  const ids = new Set(all(html, /\bid="([\w-]+)"/g));
  const used = all(html, /\b(?:for|data-for|aria-labelledby|aria-describedby|aria-controls)="([^"]+)"/g).flatMap((value) => value.split(' '));
  for (const id of used) assert.ok(ids.has(id), `nothing has the id ${id}`);
  assert.equal(ids.size, all(html, /\bid="([\w-]+)"/g).length, 'an id is used twice');
});

test('every icon exists', () => {
  const known = new Set(all(icons, /<symbol id="([\w-]+)"/g));
  const used = [
    ...all(html, /icons\.svg#([\w-]+)/g),
    ...scripts.flatMap(({ code }) => [...all(code, /\bicon\('([\w-]+)'\)/g), ...all(code, /\b(?:copyButton|show)\('([\w-]+)'/g)]),
  ];
  for (const name of used) assert.ok(known.has(name), `no icon called ${name}`);
});

test('the browser is allowed to load the Firebase files the code asks for', async () => {
  const { code } = scripts.find(({ name }) => name === 'firebase.js');
  const [sdk] = all(code, /SDK = '([^']+)'/g);
  const policy = JSON.parse(await read('vercel.json')).headers[0].headers.find(({ key }) => key === 'Content-Security-Policy').value;
  const allowed = policy.match(/script-src ([^;]+)/)[1].split(' ');
  assert.ok(allowed.some((source) => sdk.startsWith(source)), `${sdk} is not in script-src`);
});
