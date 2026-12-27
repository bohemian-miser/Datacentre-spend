#!/usr/bin/env node
// Sanity-checks the data files. Run: node scripts/validate.mjs
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const load = (f) => JSON.parse(readFileSync(join(root, 'data', f), 'utf8'));
const errors = [];
const err = (m) => errors.push(m);

const cpi = load('cpi.json');
const mega = load('megaprojects.json');
const dc = load('datacentres.json');
const news = load('news.json');

const cpiYears = Object.keys(cpi.values).map(Number).sort((a, b) => a - b);
const minY = cpiYears[0], maxY = cpiYears.at(-1);
if (!cpi.values[cpi.base_year]) err(`cpi.base_year ${cpi.base_year} has no CPI value`);
const checkYear = (y, where) => {
  if (typeof y !== 'number' || y < minY || y > maxY) err(`${where}: dollar year ${y} outside CPI table ${minY}-${maxY}`);
};
const checkSources = (s, where) => {
  if (!Array.isArray(s) || s.length === 0) return err(`${where}: needs at least one source`);
  for (const x of s) if (!x.title || !/^https?:\/\//.test(x.url || '')) err(`${where}: bad source ${JSON.stringify(x)}`);
};
const isNum = (n) => typeof n === 'number' && isFinite(n) && n > 0;

const ids = new Set();
for (const p of mega.projects) {
  const w = `megaprojects/${p.id}`;
  if (ids.has(p.id)) err(`${w}: duplicate id`); ids.add(p.id);
  for (const k of ['name', 'category', 'years', 'status', 'confidence']) if (!p[k]) err(`${w}: missing ${k}`);
  if (!isNum(p.cost_bn)) err(`${w}: cost_bn must be a positive number`);
  checkYear(p.dollar_year, w);
  if (!['complete', 'ongoing', 'planned'].includes(p.status)) err(`${w}: bad status`);
  checkSources(p.sources, w);
  if (p.trajectory) {
    if (!Number.isInteger(p.start_year) || !Number.isInteger(p.end_year) || p.end_year < p.start_year) err(`${w}: trajectory needs integer start_year <= end_year`);
    checkYear(p.start_year, w); checkYear(p.end_year, w);
    if (p.profile) {
      const ks = Object.keys(p.profile).map(Number);
      if (ks.some((k) => k < p.start_year || k > p.end_year)) err(`${w}: profile years must fall within start_year-end_year`);
      if (!Object.values(p.profile).some(isNum)) err(`${w}: profile needs at least one positive value`);
    }
  }
}

if (!/^\d{4}-\d{2}-\d{2}$/.test(dc.last_updated || '')) err('datacentres.last_updated must be YYYY-MM-DD');
let prevYear = 0;
for (const c of dc.capex) {
  const w = `datacentres/capex/${c.year}`;
  if (c.year <= prevYear) err(`${w}: capex years must be ascending`); prevYear = c.year;
  checkYear(c.year, w);
  if (!['actual', 'guidance', 'estimate', 'forecast'].includes(c.kind)) err(`${w}: bad kind`);
  for (const co of dc.companies) if (!isNum(c.values[co])) err(`${w}: missing value for ${co}`);
  checkSources(c.sources, w);
}
for (const o of dc.other_builders || []) { checkYear(o.dollar_year, `other_builders/${o.name}`); checkSources(o.sources, `other_builders/${o.name}`); if (!isNum(o.cost_bn)) err(`other_builders/${o.name}: bad cost`); }
for (const p of dc.projects || []) { checkYear(p.dollar_year, `projects/${p.id}`); checkSources(p.sources, `projects/${p.id}`); if (!isNum(p.cost_bn)) err(`projects/${p.id}: bad cost`); }

let prevDate = '9999';
for (const n of news.items) {
  const w = `news/${n.date} ${n.headline?.slice(0, 40)}`;
  if (!/^\d{4}-\d{2}-\d{2}$/.test(n.date || '')) err(`${w}: bad date`);
  if (n.date > prevDate) err(`${w}: news must be newest first`); prevDate = n.date;
  if (!n.headline) err(`${w}: missing headline`);
  if (!/^https?:\/\//.test(n.url || '')) err(`${w}: bad url`);
  if (n.amount_bn != null && !isNum(n.amount_bn)) err(`${w}: amount_bn must be null or positive`);
}

if (errors.length) { console.error('Data validation FAILED:\n- ' + errors.join('\n- ')); process.exit(1); }
console.log(`OK: ${mega.projects.length} mega projects, ${dc.capex.length} capex years, ${news.items.length} news items. CPI ${minY}-${maxY}, base ${cpi.base_year}.`);
