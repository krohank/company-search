// Small helpers for building the page.
import { toWords } from './search.js';

export const $ = (id) => document.getElementById(id);

// Builds an element. Text always goes in as text, never as HTML, so nothing
// typed in a box can run as code.
export function el(tag, props = {}, ...children) {
  const node = document.createElement(tag);
  for (const [key, value] of Object.entries(props)) {
    if (value === undefined || value === null || value === false) continue;
    if (key === 'class') node.className = value;
    else if (key.startsWith('on')) node.addEventListener(key.slice(2), value);
    else node.setAttribute(key, value === true ? '' : value);
  }
  node.append(...children.flat(2).filter((child) => child || child === 0));
  return node;
}

export function icon(name) {
  const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
  svg.setAttribute('class', 'icon');
  svg.setAttribute('aria-hidden', 'true');
  const use = document.createElementNS('http://www.w3.org/2000/svg', 'use');
  use.setAttribute('href', `assets/icons.svg#${name}`);
  svg.append(use);
  return svg;
}

export const plural = (n, one, many) => `${n.toLocaleString('en-IN')} ${n === 1 ? one : many}`;
export const countCompanies = (n) => plural(n, 'company', 'companies');
export const shorten = (text, max = 48) => (text.length > max ? `${text.slice(0, max).trimEnd()}…` : text);
export const quoted = (text) => `“${shorten(text.trim().replace(/\s+/g, ' '))}”`;

export const statusTag = (status) => el('span', {
  class: `status status--${status.toLowerCase().replace(/\s+/g, '-')}`,
}, status);

// Marks the letters that matched, and sets "Private Limited" back so the part
// that identifies the company is what you read.
export function nameParts(name, matched) {
  const ending = name.match(/( Private| Pvt)? (Limited|Ltd)$/)?.[0] ?? '';
  const main = name.slice(0, name.length - ending.length);
  const parts = main.split(/([A-Za-z0-9]+)/).map((piece) => {
    const word = toWords(piece)[0];
    const letters = matched?.get(word);
    if (!word || !letters) return piece;
    return [el('mark', {}, piece.slice(0, letters)), piece.slice(letters)];
  });
  return [...parts.flat(), ending && el('span', { class: 'ending' }, ending)];
}

export function numberParts(number, range) {
  if (!range) return [number];
  const [from, to] = range;
  return [number.slice(0, from), el('mark', {}, number.slice(from, to)), number.slice(to)];
}

let announceTimer;
// Tells people using a screen reader what changed.
export function announce(text) {
  clearTimeout(announceTimer);
  announceTimer = setTimeout(() => { $('announce').textContent = text; }, 500);
}

let toastTimer;
// A short message at the bottom of the screen, with an optional way to undo.
export function toast(text, undo) {
  clearTimeout(toastTimer);
  const box = $('toast');
  const hide = () => { box.hidden = true; };
  box.replaceChildren(el('span', {}, text), undo
    ? el('button', { type: 'button', onclick: () => { hide(); undo(); } }, 'Undo') : '');
  box.hidden = false;
  toastTimer = setTimeout(hide, undo ? 8000 : 4000);
}

export function download(filename, text) {
  const link = el('a', { href: URL.createObjectURL(new Blob([text], { type: 'text/csv' })), download: filename });
  link.click();
  setTimeout(() => URL.revokeObjectURL(link.href), 1000);
}
