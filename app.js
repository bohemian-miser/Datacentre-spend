/* Data centre spend vs mega projects. No dependencies. */
(function () {
  'use strict';

  const SVGNS = 'http://www.w3.org/2000/svg';
  const state = { log: false, planned: true, hiddenCats: new Set() };
  let DATA = null;

  // ---------- helpers ----------
  const el = (tag, attrs = {}, text) => {
    const n = document.createElementNS(SVGNS, tag);
    for (const [k, v] of Object.entries(attrs)) n.setAttribute(k, v);
    if (text != null) n.textContent = text;
    return n;
  };
  const h = (tag, attrs = {}, ...kids) => {
    const n = document.createElement(tag);
    for (const [k, v] of Object.entries(attrs)) {
      if (k === 'class') n.className = v; else n.setAttribute(k, v);
    }
    for (const k of kids) if (k != null) n.append(k.nodeType ? k : String(k));
    return n;
  };
  const fmt = (bn) => {
    if (bn === 0) return '$0';
    if (bn >= 1000) return '$' + (bn / 1000).toFixed(bn >= 10000 ? 0 : 2).replace(/\.?0+$/, '') + 'tn';
    if (bn >= 100) return '$' + Math.round(bn) + 'bn';
    if (bn >= 1) return '$' + bn.toFixed(1).replace(/\.0$/, '') + 'bn';
    return '$' + Math.round(bn * 1000) + 'm';
  };
  const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));

  function makeCpi(cpi) {
    const pts = Object.entries(cpi.values).map(([y, v]) => [+y, v]).sort((a, b) => a[0] - b[0]);
    const at = (year) => {
      if (year <= pts[0][0]) return pts[0][1];
      for (let i = 1; i < pts.length; i++) {
        const [y1, v1] = pts[i];
        if (year === y1) return v1;
        if (year < y1) {
          const [y0, v0] = pts[i - 1];
          return v0 + (v1 - v0) * (year - y0) / (y1 - y0);
        }
      }
      return pts[pts.length - 1][1];
    };
    const base = cpi.base_year;
    return { base, at, adjust: (bn, year) => bn * at(base) / at(year), estimated: cpi.estimated || [] };
  }

  // ---------- build rows ----------
  function buildRows(d) {
    const { cpi, dc, mega } = d;
    const rows = [];
    const capexTotal = (c) => d.dc.companies.reduce((s, k) => s + (c.values[k] || 0), 0);
    const byYear = Object.fromEntries(dc.capex.map((c) => [c.year, c]));
    const years = dc.capex.map((c) => c.year).sort();
    const latest = years[years.length - 1];
    const prev = years[years.length - 2];
    const firstY = years[0];

    for (const y of [prev, latest]) {
      const c = byYear[y];
      const t = capexTotal(c);
      rows.push({
        id: 'capex-' + y, dc: true, category: 'Data centres',
        name: `Big Tech capex, ${y} alone${c.kind === 'guidance' ? ' (guidance)' : ''}`,
        years: String(y), value: cpi.adjust(t, y),
        original: `${fmt(t)} nominal (${dc.companies.join(', ')})`,
        status: c.kind === 'guidance' ? 'ongoing' : 'complete',
        confidence: c.kind === 'actual' ? 'high' : 'medium',
        note: c.note, sources: c.sources,
      });
    }
    let cum = 0, cumNom = 0;
    const cumSources = [];
    for (const c of dc.capex) {
      const t = capexTotal(c);
      cum += cpi.adjust(t, c.year); cumNom += t;
      for (const s of c.sources) if (!cumSources.find((x) => x.url === s.url)) cumSources.push(s);
    }
    rows.push({
      id: 'capex-cum', dc: true, category: 'Data centres',
      name: `Big Tech capex, ${firstY}–${latest} cumulative`,
      years: `${firstY}–${latest}`, value: cum,
      original: `${fmt(cumNom)} nominal, summed year by year`,
      status: 'ongoing', confidence: 'medium',
      note: `${latest} uses company guidance. Each year is inflation-adjusted separately.`,
      sources: cumSources,
    });
    for (const o of dc.other_builders || []) {
      rows.push({
        id: 'ob-' + o.name, dc: true, category: 'Data centres',
        name: `${o.name} capex, ${o.period}`, years: o.period,
        value: cpi.adjust(o.cost_bn, o.dollar_year),
        original: `${fmt(o.cost_bn)} nominal`, status: 'complete',
        confidence: o.kind === 'actual' ? 'high' : 'medium', note: o.note, sources: o.sources,
      });
    }
    for (const p of dc.projects || []) {
      rows.push({
        id: p.id, dc: true, category: 'Data centres', name: p.name, years: p.years,
        value: cpi.adjust(p.cost_bn, p.dollar_year), original: `${fmt(p.cost_bn)} (${p.dollar_year} $)`,
        status: p.status, confidence: 'medium', note: p.note, sources: p.sources,
      });
    }
    for (const p of mega.projects) {
      rows.push({
        id: p.id, dc: false, category: p.category, name: p.name, years: p.years,
        value: cpi.adjust(p.cost_bn, p.dollar_year),
        original: `${fmt(p.cost_bn)} in ${p.dollar_year} dollars${p.nominal_note ? ' · ' + p.nominal_note : ''}`,
        status: p.status, confidence: p.confidence, note: '', sources: p.sources,
      });
    }
    return { rows, latestTotal: capexTotal(byYear[latest]), latestYear: latest, latestKind: byYear[latest].kind };
  }

  // ---------- tooltip ----------
  const tip = () => document.getElementById('tooltip');
  function showTip(evt, html) {
    const t = tip();
    t.innerHTML = html; t.hidden = false;
    const r = t.getBoundingClientRect();
    let x = (evt.clientX ?? 0) + 14, y = (evt.clientY ?? 0) + 14;
    if (evt.clientX == null && evt.target.getBoundingClientRect) {
      const b = evt.target.getBoundingClientRect(); x = b.left + 40; y = b.bottom + 4;
    }
    if (x + r.width > window.innerWidth - 8) x = window.innerWidth - r.width - 8;
    if (y + r.height > window.innerHeight - 8) y = (evt.clientY ?? y) - r.height - 14;
    t.style.left = x + 'px'; t.style.top = y + 'px';
  }
  const hideTip = () => { tip().hidden = true; };

  // ---------- main chart ----------
  function renderChart() {
    const host = document.getElementById('chart');
    const { cpi } = DATA;
    const rows = DATA.built.rows
      .filter((r) => state.planned || r.status !== 'planned')
      .filter((r) => !state.hiddenCats.has(r.category))
      .sort((a, b) => b.value - a.value);

    const W = Math.max(320, host.clientWidth);
    const narrow = W < 640;
    // On narrow screens the label sits above its bar instead of to the left.
    const labelW = narrow ? 0 : 290;
    const valueW = 62;
    const rowH = narrow ? 40 : 26, barH = narrow ? 14 : 16, top = 24, bottom = 8;
    const barOff = narrow ? 20 : (rowH - barH) / 2;
    const plotW = W - labelW - valueW;
    const H = top + rows.length * rowH + bottom;
    const max = Math.max(...rows.map((r) => r.value), 1);
    const minLog = 1;
    const x = state.log
      ? (v) => (Math.log10(Math.max(v, minLog)) - Math.log10(minLog)) / (Math.log10(max * 1.05) - Math.log10(minLog)) * plotW
      : (v) => v / (max * 1.02) * plotW;

    const svg = el('svg', { viewBox: `0 0 ${W} ${H}`, width: W, height: H });
    const defs = el('defs');
    for (const [id, varName] of [['hatch-dc', '--dc'], ['hatch-other', '--other']]) {
      const color = getComputedStyle(host).getPropertyValue(varName).trim();
      const p = el('pattern', { id, width: 6, height: 6, patternUnits: 'userSpaceOnUse', patternTransform: 'rotate(45)' });
      p.append(el('rect', { width: 6, height: 6, fill: color, 'fill-opacity': 0.22 }));
      p.append(el('rect', { width: 2.5, height: 6, fill: color }));
      defs.append(p);
    }
    svg.append(defs);

    // grid + axis
    const ticks = state.log
      ? [1, 10, 100, 1000, 10000].filter((t) => t <= max * 1.05)
      : niceTicks(max, narrow ? 3 : 5);
    const g = el('g', { class: 'grid' });
    const ax = el('g', { class: 'axis' });
    for (const t of ticks) {
      const tx = labelW + x(t);
      g.append(el('line', { x1: tx, x2: tx, y1: top - 4, y2: H - bottom }));
      ax.append(el('text', { x: tx, y: top - 10, 'text-anchor': 'middle' }, fmt(t)));
    }
    svg.append(g, ax);

    rows.forEach((r, i) => {
      const y = top + i * rowH;
      const row = el('g', { class: 'row' + (r.dc ? ' dc' : ''), tabindex: 0, 'aria-label': `${r.name}: ${fmt(r.value)} in ${cpi.base} dollars` });
      row.append(el('rect', { class: 'hit', x: 0, y, width: W, height: rowH, fill: 'transparent', rx: 4 }));
      const lbl = narrow
        ? el('text', { class: 'label', x: 0, y: y + 14 }, truncate(r.name, 52))
        : el('text', { class: 'label', x: labelW - 10, y: y + rowH / 2 + 4, 'text-anchor': 'end' }, truncate(r.name, 44));
      row.append(lbl);
      const bw = Math.max(2, x(r.value));
      const planned = r.status === 'planned';
      const fill = planned ? `url(#hatch-${r.dc ? 'dc' : 'other'})` : `var(${r.dc ? '--dc' : '--other'})`;
      row.append(el('path', { d: barPath(labelW, y + barOff, bw, barH, 4), fill }));
      row.append(el('text', { class: 'value', x: labelW + bw + 6, y: y + barOff + barH / 2 + 4 }, fmt(r.value)));
      const html = tipHtml(r);
      row.addEventListener('mousemove', (e) => showTip(e, html));
      row.addEventListener('mouseleave', hideTip);
      row.addEventListener('focus', (e) => showTip(e, html));
      row.addEventListener('blur', hideTip);
      svg.append(row);
    });
    host.replaceChildren(svg);
  }

  function tipHtml(r) {
    const cpi = DATA.cpi;
    const src = (r.sources || []).slice(0, 2).map((s) => esc(s.title)).join('<br>');
    return `<div class="tt-title">${esc(r.name)}</div>
      <div class="tt-big">${fmt(r.value)} <span class="tt-sub">in ${cpi.base} US$</span></div>
      <div class="tt-sub">${esc(r.years)} · ${esc(r.original)}</div>
      ${r.status === 'planned' ? '<div class="tt-sub"><em>Pledged / planned, not yet spent</em></div>' : ''}
      ${r.note ? `<div class="tt-sub">${esc(r.note)}</div>` : ''}
      <div class="tt-sub">Confidence: ${esc(r.confidence)}</div>
      ${src ? `<div class="tt-sub" style="margin-top:.3rem">Source: ${src}</div>` : ''}`;
  }

  // Bar with 4px rounded data-end, square at the baseline.
  function barPath(x0, y, w, hgt, rad) {
    const r = Math.min(rad, w / 2, hgt / 2);
    return `M${x0},${y}H${x0 + w - r}Q${x0 + w},${y} ${x0 + w},${y + r}V${y + hgt - r}Q${x0 + w},${y + hgt} ${x0 + w - r},${y + hgt}H${x0}Z`;
  }
  function vBarPath(x, yBase, w, hgt, rad) {
    const r = Math.min(rad, w / 2, hgt);
    const yt = yBase - hgt;
    return `M${x},${yBase}V${yt + r}Q${x},${yt} ${x + r},${yt}H${x + w - r}Q${x + w},${yt} ${x + w},${yt + r}V${yBase}Z`;
  }
  const truncate = (s, n) => (s.length > n ? s.slice(0, n - 1) + '…' : s);
  function niceTicks(max, n) {
    const raw = max / n;
    const mag = Math.pow(10, Math.floor(Math.log10(raw)));
    const step = [1, 2, 2.5, 5, 10].map((m) => m * mag).find((s) => s >= raw);
    const out = [];
    for (let t = 0; t <= max * 1.02; t += step) out.push(t);
    return out;
  }

  // ---------- cumulative growth chart ----------
  const gState = { range: '10', log: false, war: false };

  function buildSeries() {
    const { cpi, dc, mega } = DATA;
    const out = [];
    // Data centres: cumulative Big Tech capex, each year adjusted separately.
    const pts = [{ x: 0, y: 0 }];
    let cum = 0, guidanceFrom = null;
    dc.capex.forEach((c, i) => {
      const t = dc.companies.reduce((s, k) => s + (c.values[k] || 0), 0);
      cum += cpi.adjust(t, c.year);
      if (c.kind === 'guidance' && guidanceFrom == null) guidanceFrom = i;
      pts.push({ x: i + 1, y: cum, year: c.year });
    });
    out.push({ id: 'dc', dc: true, name: 'Big Tech AI capex (2023–)', short: 'Big Tech AI capex',
      start: dc.capex[0].year, pts, est: false, guidanceFrom,
      note: 'Amazon, Alphabet, Microsoft and Meta. Final year is guidance.' });

    for (const p of mega.projects) {
      if (!p.trajectory) continue;
      const total = cpi.adjust(p.cost_bn, p.dollar_year);
      const years = [];
      for (let y = p.start_year; y <= p.end_year; y++) years.push(y);
      const w = years.map((y) => (p.profile ? (p.profile[y] || 0) : 1) / cpi.at(y));
      const sum = w.reduce((a, b) => a + b, 0);
      let c = 0;
      const pts = [{ x: 0, y: 0 }];
      years.forEach((y, i) => { c += total * w[i] / sum; pts.push({ x: i + 1, y: c, year: y }); });
      out.push({ id: p.id, dc: false, name: p.name, short: p.name.replace(/\s*\(.*\)$/, ''),
        start: p.start_year, pts, est: !p.profile, war: p.category === 'Defence & war' && p.id === 'ww2',
        note: p.profile ? p.profile_note : 'No annual figures published: total spread evenly across ' + p.start_year + '–' + p.end_year + '.' });
    }
    return out;
  }

  function renderGrowth() {
    const host = document.getElementById('growth-chart');
    const all = DATA.series || (DATA.series = buildSeries());
    const series = all.filter((s) => gState.war || !s.war);
    const W = Math.max(320, host.clientWidth);
    const narrow = W < 640;
    const H = narrow ? 360 : 440;
    const left = 52, right = narrow ? 112 : 215, top = 16, bottom = 36;
    const pw = W - left - right, ph = H - top - bottom;
    const xMax = gState.range === '10' ? 10 : Math.max(...series.map((s) => s.pts.length - 1));
    const vis = series.map((s) => ({ ...s, v: s.pts.filter((p) => p.x <= xMax) }));
    const yMaxRaw = Math.max(...vis.flatMap((s) => s.v.map((p) => p.y)));
    const logMin = 1;
    const yTicks = gState.log ? [1, 10, 100, 1000, 10000].filter((t) => t <= yMaxRaw * 1.5) : niceTicks(yMaxRaw, 5);
    const yMax = gState.log ? yMaxRaw * 1.3 : Math.max(yMaxRaw * 1.04, yTicks[yTicks.length - 1]);
    const X = (x) => left + x / xMax * pw;
    const Y = gState.log
      ? (v) => top + ph * (1 - (Math.log10(Math.max(v, logMin)) - Math.log10(logMin)) / (Math.log10(yMax) - Math.log10(logMin)))
      : (v) => top + ph * (1 - v / yMax);

    const svg = el('svg', { viewBox: `0 0 ${W} ${H}`, width: W, height: H });
    const g = el('g', { class: 'grid' }), ax = el('g', { class: 'axis' });
    for (const t of yTicks) {
      g.append(el('line', { x1: left, x2: left + pw, y1: Y(t), y2: Y(t) }));
      ax.append(el('text', { x: left - 6, y: Y(t) + 4, 'text-anchor': 'end' }, fmt(t)));
    }
    const xStep = xMax <= 12 ? 1 : xMax <= 25 ? 5 : 10;
    for (let x = 0; x <= xMax; x += xStep) ax.append(el('text', { x: X(x), y: top + ph + 16, 'text-anchor': 'middle' }, String(x)));
    ax.append(el('text', { x: left + pw / 2, y: H - 2, 'text-anchor': 'middle' }, 'Years since spending began'));
    svg.append(g, ax);

    const color = (s) => `var(${s.dc ? '--dc' : '--other'})`;
    const groups = [];
    // draw non-DC first so the DC line sits on top
    for (const s of [...vis].sort((a, b) => (a.dc ? 1 : 0) - (b.dc ? 1 : 0))) {
      const grp = el('g', { class: 'series' + (s.dc ? ' dc' : ''), 'data-id': s.id });
      const path = (pts) => pts.map((p, i) => `${i ? 'L' : 'M'}${X(p.x).toFixed(1)},${Y(p.y).toFixed(1)}`).join('');
      if (s.dc && s.guidanceFrom != null && s.guidanceFrom + 1 < s.v.length + 1) {
        const solid = s.v.slice(0, s.guidanceFrom + 1), dash = s.v.slice(s.guidanceFrom);
        grp.append(el('path', { class: 'line dc', d: path(solid), stroke: color(s) }));
        grp.append(el('path', { class: 'line dc est', d: path(dash), stroke: color(s) }));
      } else {
        grp.append(el('path', { class: 'line' + (s.est ? ' est' : '') + (s.dc ? ' dc' : ''), d: path(s.v), stroke: color(s) }));
      }
      const last = s.v[s.v.length - 1];
      grp.append(el('circle', { class: 'dot', cx: X(last.x), cy: Y(last.y), r: s.dc ? 4.5 : 3.5, fill: color(s) }));
      groups.push({ s, grp, last });
      svg.append(grp);
    }

    // End labels, nudged apart vertically so they don't collide.
    const labels = groups.map(({ s, grp, last }) => ({ s, grp, x: X(last.x) + 7, y: Y(last.y) + 4 }))
      .sort((a, b) => a.y - b.y);
    const gap = 13;
    for (let i = 1; i < labels.length; i++) if (labels[i].y - labels[i - 1].y < gap) labels[i].y = labels[i - 1].y + gap;
    const over = labels.length ? labels[labels.length - 1].y - (top + ph + 4) : 0;
    if (over > 0) {
      labels[labels.length - 1].y -= over;
      for (let i = labels.length - 2; i >= 0; i--) if (labels[i + 1].y - labels[i].y < gap) labels[i].y = labels[i + 1].y - gap;
    }
    for (const l of labels) {
      const txt = narrow ? truncate(l.s.short, 12) : truncate(l.s.short, 24);
      const val = fmt(l.s.v[l.s.v.length - 1].y);
      // Narrow screens: names only (values are in the tooltip), except the highlighted data-centre line.
      const label = narrow ? (l.s.dc ? val : txt) : `${txt} ${val}`;
      l.grp.append(el('text', { class: 'end-label' + (l.s.dc ? ' dc' : ''), x: l.x, y: l.y }, label));
    }

    // Crosshair + tooltip; the nearest line is highlighted.
    const cross = el('line', { class: 'crosshair', y1: top, y2: top + ph, visibility: 'hidden' });
    svg.append(cross);
    const hit = el('rect', { x: left, y: top, width: pw, height: ph, fill: 'transparent' });
    svg.append(hit);
    const valueAt = (s, x) => (x < s.pts.length ? s.pts[x].y : s.pts[s.pts.length - 1].y);
    const move = (e) => {
      const r = svg.getBoundingClientRect();
      const sx = (e.clientX - r.left) * (W / r.width), sy = (e.clientY - r.top) * (H / r.height);
      const x = Math.max(0, Math.min(xMax, Math.round((sx - left) / pw * xMax)));
      cross.setAttribute('x1', X(x)); cross.setAttribute('x2', X(x)); cross.setAttribute('visibility', 'visible');
      let best = null, bd = Infinity;
      for (const s of vis) { const d = Math.abs(Y(valueAt(s, x)) - sy); if (d < bd) { bd = d; best = s; } }
      host.classList.add('hovering');
      for (const { s, grp } of groups) grp.classList.toggle('hot', s === best);
      const rows = vis.map((s) => ({ s, v: valueAt(s, x), done: x >= s.pts.length - 1 })).sort((a, b) => b.v - a.v);
      const html = `<div class="tt-title">Year ${x} of spending</div><table>${rows.map((r) =>
        `<tr${r.s === best ? ' style="font-weight:600"' : ''}><td><span class="tt-sw" style="background:${color(r.s)}"></span>${esc(r.s.short)}${r.s.pts[x] && r.s.pts[x].year ? ` <span class="tt-sub">(${r.s.pts[x].year})</span>` : ''}</td><td class="num">${fmt(r.v)}${r.done && x > 0 ? ' ✓' : ''}</td></tr>`).join('')}</table>
        ${best ? `<div class="tt-sub" style="margin-top:.3rem">${esc(best.short)}: ${esc(best.note || '')}</div>` : ''}
        <div class="tt-sub">✓ = finished; total shown. ${DATA.cpi.base} US$.</div>`;
      showTip(e, html);
    };
    hit.addEventListener('mousemove', move);
    hit.addEventListener('mouseleave', () => {
      hideTip(); cross.setAttribute('visibility', 'hidden'); host.classList.remove('hovering');
      for (const { grp } of groups) grp.classList.remove('hot');
    });
    host.replaceChildren(svg);
  }

  function wireGrowth() {
    document.querySelectorAll('input[name="g-range"]').forEach((r) => r.addEventListener('change', (e) => { gState.range = e.target.value; renderGrowth(); }));
    document.getElementById('g-log').addEventListener('change', (e) => { gState.log = e.target.checked; renderGrowth(); });
    document.getElementById('g-war').addEventListener('change', (e) => { gState.war = e.target.checked; renderGrowth(); });
  }

  // ---------- capex stacked chart ----------
  function renderCapex() {
    const host = document.getElementById('capex-chart');
    const { dc } = DATA;
    const comps = dc.companies;
    const colors = ['--series-1', '--series-2', '--series-3', '--series-4'];
    const W = Math.max(320, host.clientWidth), H = 280;
    const left = 48, right = 8, top = 24, bottom = 30;
    const totals = dc.capex.map((c) => comps.reduce((s, k) => s + (c.values[k] || 0), 0));
    const max = Math.max(...totals);
    const ticks = niceTicks(max, 4);
    const yMax = ticks[ticks.length - 1] < max ? max * 1.05 : ticks[ticks.length - 1];
    const y = (v) => top + (H - top - bottom) * (1 - v / yMax);
    const n = dc.capex.length;
    const slot = (W - left - right) / n;
    const bw = Math.min(90, slot * 0.6);

    const svg = el('svg', { viewBox: `0 0 ${W} ${H}`, width: W, height: H });
    const defs = el('defs');
    colors.forEach((c, i) => {
      const color = getComputedStyle(host).getPropertyValue(c).trim();
      const p = el('pattern', { id: 'hatch-s' + i, width: 6, height: 6, patternUnits: 'userSpaceOnUse', patternTransform: 'rotate(45)' });
      p.append(el('rect', { width: 6, height: 6, fill: color, 'fill-opacity': 0.35 }));
      p.append(el('rect', { width: 3, height: 6, fill: color }));
      defs.append(p);
    });
    svg.append(defs);
    const g = el('g', { class: 'grid' }), ax = el('g', { class: 'axis' });
    for (const t of ticks) {
      g.append(el('line', { x1: left, x2: W - right, y1: y(t), y2: y(t) }));
      ax.append(el('text', { x: left - 6, y: y(t) + 4, 'text-anchor': 'end' }, fmt(t)));
    }
    svg.append(g, ax);

    dc.capex.forEach((c, i) => {
      const cx = left + slot * i + (slot - bw) / 2;
      let acc = 0;
      const guidance = c.kind === 'guidance';
      comps.forEach((k, j) => {
        const v = c.values[k] || 0;
        const y0 = y(acc), y1 = y(acc + v);
        const gap = j > 0 ? 2 : 0;
        const hgt = Math.max(0, y0 - y1 - gap);
        const isTop = j === comps.length - 1;
        const fill = guidance ? `url(#hatch-s${j})` : `var(${colors[j]})`;
        const shape = isTop
          ? el('path', { d: vBarPath(cx, y0 - gap, bw, hgt, 4), fill })
          : el('rect', { x: cx, y: y1, width: bw, height: hgt, fill });
        const html = `<div class="tt-title">${esc(k)}, ${c.year}${guidance ? ' (guidance)' : ''}</div><div class="tt-big">${fmt(v)}</div><div class="tt-sub">nominal US$</div>`;
        shape.addEventListener('mousemove', (e) => showTip(e, html));
        shape.addEventListener('mouseleave', hideTip);
        svg.append(shape);
        acc += v;
      });
      svg.append(el('text', { class: 'value', x: cx + bw / 2, y: y(acc) - 6, 'text-anchor': 'middle' }, fmt(totals[i])));
      svg.append(el('text', { class: 'axis-label', x: cx + bw / 2, y: H - bottom + 18, 'text-anchor': 'middle' }, c.year + (guidance ? ' (guid.)' : '')));
    });
    host.replaceChildren(svg);

    const legend = document.getElementById('capex-legend');
    legend.replaceChildren(...comps.map((k, j) => h('span', {}, h('i', { class: 'sw', style: `background:var(${colors[j]})` }), k)),
      h('span', {}, h('i', { class: 'sw sw-planned' }), 'Guidance (not yet reported)'));

    const tbl = document.getElementById('capex-table');
    const head = h('tr', {}, h('th', {}, 'Year'), ...comps.map((k) => h('th', { class: 'num' }, k)), h('th', { class: 'num' }, 'Total'), h('th', {}, 'Notes & sources'));
    const body = dc.capex.map((c, i) => h('tr', {},
      h('td', {}, `${c.year}${c.kind === 'guidance' ? ' (guidance)' : ''}`),
      ...comps.map((k) => h('td', { class: 'num' }, fmt(c.values[k] || 0))),
      h('td', { class: 'num' }, fmt(totals[i])),
      h('td', {}, c.note || '', ...srcLinks(c.sources))));
    tbl.replaceChildren(h('thead', {}, head), h('tbody', {}, ...body));
  }

  const srcLinks = (sources) => (sources || []).map((s) => h('a', { class: 'src', href: s.url, target: '_blank', rel: 'noopener' }, s.title));

  // ---------- news, sources, header ----------
  function renderNews() {
    const ul = document.getElementById('news');
    ul.replaceChildren(...DATA.news.items.map((n) => h('li', {},
      h('time', { datetime: n.date }, n.date),
      h('a', { href: n.url, target: '_blank', rel: 'noopener' }, n.headline),
      h('span', { class: 'amt' }, n.amount_bn != null ? fmt(n.amount_bn) : ''))));
  }

  function renderSources() {
    const base = DATA.cpi.base;
    const rows = [...DATA.built.rows].sort((a, b) => b.value - a.value);
    const head = h('tr', {}, h('th', {}, 'Project'), h('th', {}, 'Years'), h('th', { class: 'num' }, `${base} US$`), h('th', {}, 'Original figure'), h('th', {}, 'Confidence'), h('th', {}, 'Sources'));
    const body = rows.map((r) => h('tr', {},
      h('td', {}, r.dc ? h('strong', {}, r.name) : r.name, r.status === 'planned' ? ' (pledged)' : ''),
      h('td', {}, r.years),
      h('td', { class: 'num' }, fmt(r.value)),
      h('td', {}, r.original),
      h('td', {}, r.confidence),
      h('td', {}, ...srcLinks(r.sources))));
    document.getElementById('sources-table').replaceChildren(h('thead', {}, head), h('tbody', {}, ...body));
  }

  function renderHeader() {
    const { built, cpi } = DATA;
    const total = cpi.adjust(built.latestTotal, built.latestYear);
    const pick = (id) => built.rows.find((r) => r.id === id);
    const apollo = pick('apollo'), manhattan = pick('manhattan');
    const parts = [];
    if (apollo) parts.push(`about <strong>${(total / apollo.value).toFixed(1)}× the entire Apollo programme</strong>`);
    if (manhattan) parts.push(`<strong>${Math.round(total / manhattan.value)}× the Manhattan Project</strong>`);
    document.getElementById('lede').innerHTML =
      `In ${built.latestYear}, Amazon, Alphabet, Microsoft and Meta ${built.latestKind === 'guidance' ? 'expect to spend' : 'spent'} <strong>${fmt(built.latestTotal)}</strong> on capital expenditure, most of it on AI data centres. That is ${parts.join(' and ')}, inflation-adjusted, in a single year.`;
    const est = cpi.estimated.length ? ` CPI for ${cpi.estimated.join(', ')} is estimated.` : '';
    document.getElementById('meta').textContent =
      `All figures in ${cpi.base} US dollars unless noted. Data last updated ${DATA.dc.last_updated}.${est}`;
  }

  function renderFilters() {
    const cats = [...new Set(DATA.built.rows.map((r) => r.category))];
    const box = document.getElementById('cat-filters');
    box.replaceChildren(...cats.map((c) => {
      const cb = h('input', { type: 'checkbox' }); cb.checked = true;
      cb.addEventListener('change', () => { cb.checked ? state.hiddenCats.delete(c) : state.hiddenCats.add(c); renderChart(); });
      return h('label', {}, cb, ' ' + c);
    }));
    document.getElementById('opt-log').addEventListener('change', (e) => { state.log = e.target.checked; renderChart(); });
    document.getElementById('opt-planned').addEventListener('change', (e) => { state.planned = e.target.checked; renderChart(); });
  }

  // ---------- boot ----------
  async function load() {
    const get = (p) => fetch(p, { cache: 'no-cache' }).then((r) => { if (!r.ok) throw new Error(p + ' ' + r.status); return r.json(); });
    const [cpiRaw, mega, dc, news] = await Promise.all(['data/cpi.json', 'data/megaprojects.json', 'data/datacentres.json', 'data/news.json'].map(get));
    DATA = { cpi: makeCpi(cpiRaw), mega, dc, news };
    DATA.built = buildRows(DATA);
    renderHeader(); renderFilters(); wireGrowth(); renderChart(); renderGrowth(); renderCapex(); renderNews(); renderSources();
    let t; window.addEventListener('resize', () => { clearTimeout(t); t = setTimeout(() => { renderChart(); renderGrowth(); renderCapex(); }, 120); });
    window.matchMedia('(prefers-color-scheme: dark)').addEventListener?.('change', () => { renderChart(); renderGrowth(); renderCapex(); });
  }
  load().catch((e) => { document.getElementById('lede').textContent = 'Failed to load data: ' + e.message; console.error(e); });
})();
