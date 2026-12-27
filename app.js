/* Data centre spend vs mega projects. No dependencies. */
(function () {
  'use strict';

  const SVGNS = 'http://www.w3.org/2000/svg';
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

  const isProj = (kind) => kind === 'guidance' || kind === 'forecast';
  const kindTag = (kind) => (kind === 'forecast' ? ' (forecast)' : kind === 'guidance' ? ' (guidance)' : kind === 'estimate' ? ' (partly est.)' : '');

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
    const real = years.filter((y) => !isProj(byYear[y].kind));
    const latest = real[real.length - 1];
    const projYear = years.find((y) => isProj(byYear[y].kind));
    const firstY = years[0];

    for (const y of [latest, projYear].filter(Boolean)) {
      const c = byYear[y];
      const t = capexTotal(c);
      rows.push({
        id: 'capex-' + y, dc: true, category: 'Data centres',
        name: `Big Tech capex, ${y} alone${kindTag(c.kind)}`,
        years: String(y), value: cpi.adjust(t, y),
        original: `${fmt(t)} nominal (${dc.companies.join(', ')})`,
        status: isProj(c.kind) ? 'planned' : 'complete',
        confidence: c.kind === 'actual' ? 'high' : 'medium',
        note: c.note, sources: c.sources,
      });
    }
    let cum = 0, cumNom = 0;
    const cumSources = [];
    for (const c of dc.capex.filter((c) => c.year <= latest)) {
      const t = capexTotal(c);
      cum += cpi.adjust(t, c.year); cumNom += t;
      for (const s of c.sources) if (!cumSources.find((x) => x.url === s.url)) cumSources.push(s);
    }
    rows.push({
      id: 'capex-cum', dc: true, category: 'Data centres',
      name: `Big Tech capex, ${firstY}–${latest} cumulative`,
      years: `${firstY}–${latest}`, value: cum,
      original: `${fmt(cumNom)} nominal, summed year by year`,
      status: 'complete', confidence: 'medium',
      note: `Each year is inflation-adjusted separately. ${latest} is Q1–Q3 reported plus Q4 guidance.`,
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
    return { rows, latestTotal: capexTotal(byYear[latest]), latestYear: latest, latestKind: byYear[latest].kind, latestYtd: byYear[latest].ytd };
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
  const gState = { range: 'all', log: false, hidden: null };

  function buildSeries() {
    const { cpi, dc, mega } = DATA;
    const out = [];
    // Data centres: cumulative Big Tech capex, each year adjusted separately.
    const pts = [{ x: 0, y: 0 }];
    let cum = 0, guidanceFrom = null;
    dc.capex.forEach((c, i) => {
      const t = dc.companies.reduce((s, k) => s + (c.values[k] || 0), 0);
      cum += cpi.adjust(t, c.year);
      if (isProj(c.kind) && guidanceFrom == null) guidanceFrom = i;
      pts.push({ x: i + 1, y: cum, year: c.year });
    });
    out.push({ id: 'dc', dc: true, category: 'Data centres', defaultOn: true, color: DC_COLOR,
      sourceShort: 'Company reports', sourceUrl: (dc.capex[dc.capex.length - 1].sources[0] || {}).url,
      name: `Big Tech capex (${dc.capex[0].year}–)`, short: 'Big Tech capex',
      start: dc.capex[0].year, pts, est: false, guidanceFrom,
      note: 'Amazon, Alphabet, Microsoft and Meta. Dashed final year is an analyst forecast.' });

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
        start: p.start_year, pts, est: !p.profile, category: p.category, defaultOn: p.default_on !== false,
        color: p.color || '#6f7f8f', sourceShort: p.source_short, sourceUrl: (p.sources[0] || {}).url, ongoing: p.status === 'ongoing',
        note: p.profile ? p.profile_note : 'No annual figures published: total spread evenly across ' + p.start_year + '–' + p.end_year + '.' });
    }
    return out;
  }

  const DC_COLOR = '#c0545f';

  // Monotone cubic (Fritsch–Carlson) path: smooth, never overshoots, so cumulative lines stay monotone.
  function smoothPath(pts) {
    const n = pts.length;
    if (n < 2) return '';
    if (n === 2) return `M${pts[0][0]},${pts[0][1]}L${pts[1][0]},${pts[1][1]}`;
    const dx = [], m = [], t = [];
    for (let i = 0; i < n - 1; i++) { dx[i] = pts[i + 1][0] - pts[i][0]; m[i] = (pts[i + 1][1] - pts[i][1]) / dx[i]; }
    t[0] = m[0]; t[n - 1] = m[n - 2];
    for (let i = 1; i < n - 1; i++) t[i] = m[i - 1] * m[i] <= 0 ? 0 : (m[i - 1] + m[i]) / 2;
    for (let i = 0; i < n - 1; i++) {
      if (m[i] === 0) { t[i] = t[i + 1] = 0; continue; }
      const a = t[i] / m[i], b = t[i + 1] / m[i], s = a * a + b * b;
      if (s > 9) { const k = 3 / Math.sqrt(s); t[i] = k * a * m[i]; t[i + 1] = k * b * m[i]; }
    }
    let d = `M${pts[0][0].toFixed(1)},${pts[0][1].toFixed(1)}`;
    for (let i = 0; i < n - 1; i++) {
      const h3 = dx[i] / 3;
      d += `C${(pts[i][0] + h3).toFixed(1)},${(pts[i][1] + t[i] * h3).toFixed(1)} ${(pts[i + 1][0] - h3).toFixed(1)},${(pts[i + 1][1] - t[i + 1] * h3).toFixed(1)} ${pts[i + 1][0].toFixed(1)},${pts[i + 1][1].toFixed(1)}`;
    }
    return d;
  }

  const niceCeil = (v) => {
    const mag = Math.pow(10, Math.floor(Math.log10(v)));
    return [1, 2, 2.5, 5, 10].map((k) => k * mag).find((k) => k >= v - 1e-9);
  };
  const yrs = (n) => `${n}yr`;

  function renderGrowth() {
    const host = document.getElementById('growth-chart');
    const all = DATA.series || (DATA.series = buildSeries());
    if (!gState.hidden) gState.hidden = new Set(all.filter((s) => !s.defaultOn).map((s) => s.id));
    const series = all.filter((s) => !gState.hidden.has(s.id));
    renderToggles(all);
    renderSourceLine(series);
    if (!series.length) {
      host.replaceChildren(h('p', { class: 'empty' }, 'No projects selected. Tick some below.'));
      return;
    }
    const W = Math.max(320, host.clientWidth);
    const narrow = W < 640;
    const H = narrow ? 420 : 560;
    const left = narrow ? 44 : 62, right = narrow ? 8 : 24, top = narrow ? 56 : 24, bottom = 50;
    const pw = W - left - right, ph = H - top - bottom;
    const fullMax = Math.max(...series.map((s) => s.pts.length - 1));
    const xMax = gState.range === '10' ? 10 : Math.ceil((fullMax + 2) / 10) * 10;
    const vis = series.map((s) => ({ ...s, v: s.pts.filter((p) => p.x <= xMax) }));

    // Y range: fit the comparison projects; the data-centre line may run off the top (as a projection would).
    const others = vis.filter((s) => !s.dc);
    const dc = vis.find((s) => s.dc);
    const dcActual = dc ? dc.v.slice(0, (dc.guidanceFrom ?? dc.v.length - 1) + 1) : [];
    const dcLastActual = dcActual[dcActual.length - 1];
    let yNeed = Math.max(1, ...others.flatMap((s) => s.v.map((p) => p.y)), dcLastActual ? dcLastActual.y * 1.08 : 0);
    if (dc) yNeed = Math.max(yNeed, 1000);
    const logMin = 1;
    let yMax, yTicks;
    if (gState.log) {
      yMax = Math.pow(10, Math.ceil(Math.log10(Math.max(...vis.flatMap((s) => s.v.map((p) => p.y))))));
      yTicks = [1, 10, 100, 1000, 10000].filter((t) => t <= yMax);
    } else {
      const step = niceCeil(yNeed / (yNeed > 1500 ? 5 : 4));
      yMax = Math.ceil(yNeed / step - 1e-9) * step;
      yTicks = [];
      for (let t = 0; t <= yMax + 1e-9; t += step) yTicks.push(t);
    }
    const X = (x) => left + x / xMax * pw;
    const Y = gState.log
      ? (v) => top + ph * (1 - (Math.log10(Math.max(v, logMin)) - Math.log10(logMin)) / (Math.log10(yMax) - Math.log10(logMin)))
      : (v) => top + ph * (1 - v / yMax);

    const svg = el('svg', { viewBox: `0 0 ${W} ${H}`, width: W, height: H, class: 'growth' });
    const clipId = 'plot-clip';
    const defs = el('defs');
    const cp = el('clipPath', { id: clipId });
    cp.append(el('rect', { x: left - 6, y: 0, width: pw + right + 6, height: top + ph + 1 }));
    defs.append(cp);
    svg.append(defs);

    // Title block, top right (as in a printed chart)
    const tg = el('g', { class: 'ctitle' });
    const tx = narrow ? left : left + pw;
    const anchor = narrow ? 'start' : 'end';
    tg.append(el('text', { class: 'ct-main', x: tx, y: narrow ? 18 : top + 34, 'text-anchor': anchor }, 'Data centres vs. mega projects'));
    tg.append(el('text', { class: 'ct-sub', x: tx, y: narrow ? 38 : top + 60, 'text-anchor': anchor }, `Cumulative inflation-adjusted cost, ${DATA.cpi.base} US$`));
    svg.append(tg);

    const g = el('g', { class: 'grid' }), ax = el('g', { class: 'axis' });
    for (const t of yTicks) {
      if (t > 0) g.append(el('line', { x1: left, x2: left + pw, y1: Y(t), y2: Y(t) }));
      ax.append(el('text', { class: 'tick', x: left - 8, y: Y(t) + 5, 'text-anchor': 'end' }, fmtAxis(t)));
    }
    ax.append(el('line', { class: 'axis-line', x1: left, x2: left, y1: top, y2: top + ph }));
    ax.append(el('line', { class: 'axis-line', x1: left, x2: left + pw, y1: top + ph, y2: top + ph }));
    const xStep = xMax <= 12 ? 1 : 10;
    for (let x = 0; x <= xMax; x += xStep) ax.append(el('text', { class: 'tick', x: X(x), y: top + ph + 20, 'text-anchor': 'middle' }, String(x)));
    ax.append(el('text', { class: 'axis-title', x: left + pw / 2, y: H - 6, 'text-anchor': 'middle' }, 'Years from start of programme'));
    svg.append(g, ax);

    const plot = el('g', { 'clip-path': `url(#${clipId})` });
    svg.append(plot);
    const groups = [];
    for (const s of [...vis].sort((a, b) => (a.dc ? 1 : 0) - (b.dc ? 1 : 0))) {
      const grp = el('g', { class: 'series' + (s.dc ? ' dc' : ''), 'data-id': s.id });
      const xy = (pts) => pts.map((p) => [X(p.x), Y(p.y)]);
      let end;
      if (s.dc) {
        const gi = s.guidanceFrom ?? s.v.length - 1;
        const solid = s.v.slice(0, gi + 1), proj = s.v.slice(gi);
        grp.append(el('path', { class: 'line dc', d: smoothPath(xy(solid)), stroke: s.color }));
        if (proj.length > 1) grp.append(el('path', { class: 'line proj', d: smoothPath(xy(proj)), stroke: s.color }));
        end = solid[solid.length - 1];
        if (proj.length > 1) {
          const a = proj[proj.length - 2], b = proj[proj.length - 1];
          const txt = `${b.year || ''} forecast: ≈${fmtB(b.y)} cumulative`;
          let lx, ly;
          if (Y(b.y) < top) { // runs off the top: label where the dashed line leaves the chart
            const f = (yMax - a.y) / (b.y - a.y);
            lx = X(a.x + f * (b.x - a.x)) + 8; ly = top + 14;
          } else {
            grp.append(el('circle', { class: 'dot', cx: X(b.x), cy: Y(b.y), r: 3.5, fill: s.color, opacity: 0.6 }));
            lx = X(b.x) + 8; ly = Y(b.y) + 4;
          }
          grp.append(el('text', { class: 'proj-label', x: lx, y: ly, style: `fill:${s.color};font-size:${narrow ? 10.5 : 13}px;font-style:italic` }, txt));
          s.projBox = { x0: lx, x1: lx + txt.length * (narrow ? 5.5 : 6.8), y0: ly - 14, y1: ly + 4 };
        }
      } else {
        grp.append(el('path', { class: 'line', d: smoothPath(xy(s.v)), stroke: s.color }));
        end = s.v[s.v.length - 1];
      }
      grp.append(el('circle', { class: 'dot', cx: X(end.x), cy: Y(end.y), r: s.dc ? 4.5 : 4, fill: s.color }));
      plot.append(grp);
      groups.push({ s, grp, end });
    }

    // Two-line labels in the series colour: name, then "$X, Nyr".
    const fs = narrow ? 11 : 15, lh = fs * 1.3, cw = fs * 0.5;
    const placed = [];
    const cands = groups.map(({ s, grp, end }) => {
      const years = end.x;
      const clipped = end.x < s.pts.length - 1; // cut off by the 10-year window
      const l1 = s.dc ? 'Data centre capex' : (narrow ? truncate(s.short, 22) : s.short);
      const l2 = s.dc ? `≈${fmtB(end.y)} in ${years} years` : `${fmtB(end.y)}, ${clipped ? `${years}yr so far` : yrs(years) + (s.ongoing ? ' (to date)' : '')}`;
      const w = Math.max(l1.length, l2.length) * cw + 8;
      let x = X(end.x) + 7, anchor = 'start';
      if (x + w > W - 2) { x = X(end.x) - 7; anchor = 'end'; }
      return { s, grp, l1, l2, w, x, anchor, y0: Y(end.y) + fs * 0.35, end };
    });
    // Biggest projects get first pick of label space; a label with no clear spot is dropped
    // (the line keeps its colour, toggle swatch and tooltip).
    cands.sort((a, b) => (b.s.dc - a.s.dc) || (b.end.y - a.end.y));
    const box = (l, y) => ({ x0: l.anchor === 'start' ? l.x : l.x - l.w, x1: l.anchor === 'start' ? l.x + l.w : l.x, y0: y - fs, y1: y + lh + 2 });
    const clash = (A, B) => A.x0 < B.x1 && B.x0 < A.x1 && A.y0 < B.y1 && B.y0 < A.y1;
    const dcProj = vis.find((s) => s.dc && s.projBox);
    if (dcProj) placed.push({ b: dcProj.projBox });
    const titleBox = narrow ? { x0: 0, x1: W, y0: 0, y1: top - 4 } : { x0: left + pw - 420, x1: W, y0: top, y1: top + 70 };
    for (const l of cands) {
      let ok = null;
      for (const off of [0, 1, -1, 2, -2, 3, -3, 4, -4, 5, -5]) {
        const y = l.y0 + off * lh;
        if (y - fs < top - 2 || y + lh > top + ph + 2) continue;
        const B = box(l, y);
        if (clash(B, titleBox) || placed.some((p) => clash(B, p.b))) continue;
        ok = { y, b: B, off }; break;
      }
      if (!ok) continue;
      placed.push(ok);
      if (Math.abs(ok.off) >= 2) { // moved well away from its point: draw a thin leader line
        const ex = X(l.end.x), ey = Y(l.end.y);
        const ly = ok.off < 0 ? ok.y + lh + 2 : ok.y - fs + 2;
        l.grp.append(el('path', { class: 'leader', d: `M${ex},${ey}L${l.x - (l.anchor === 'start' ? 3 : -3)},${ly}`, stroke: l.s.color }));
      }
      const t = el('text', { class: 'end-label', x: l.x, y: ok.y, 'text-anchor': l.anchor, style: `fill:${l.s.color};font-size:${fs}px` });
      t.append(el('tspan', { x: l.x, dy: 0 }, l.l1));
      t.append(el('tspan', { x: l.x, dy: lh }, l.l2));
      l.grp.append(t);
      if (l.s.dc && l.end.year && !narrow) {
        l.grp.append(el('text', { class: 'year-tag', x: X(l.end.x) - 7, y: Y(l.end.y) + 4, 'text-anchor': 'end', style: `font-size:${fs * 0.85}px` }, String(l.end.year)));
      }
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
      const html = `<div class="tt-title">Year ${x} from start</div><table>${rows.map((r) =>
        `<tr${r.s === best ? ' style="font-weight:600"' : ''}><td><span class="tt-sw" style="background:${r.s.color}"></span>${esc(r.s.short)}${r.s.pts[x] && r.s.pts[x].year ? ` <span class="tt-sub">(${r.s.pts[x].year})</span>` : ''}</td><td class="num">${fmt(r.v)}${r.done && x > 0 ? ' ✓' : ''}</td></tr>`).join('')}</table>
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

  // "$620B" / "$1.3T" style for chart labels.
  function fmtB(v) {
    if (v >= 1000) return '$' + (v / 1000).toFixed(v >= 10000 ? 0 : 1) + 'T';
    if (v >= 10) return '$' + Math.round(v) + 'B';
    return '$' + v.toFixed(1).replace(/\.0$/, '') + 'B';
  }

  // "$250B" style axis labels, like the printed chart.
  function fmtAxis(v) {
    if (v === 0) return '$0';
    if (v >= 1000) return '$' + (v / 1000).toString().replace(/(\.\d{2})\d+$/, '$1') + 'T';
    if (v < 1) return '$' + Math.round(v * 1000) + 'M';
    return '$' + Math.round(v) + 'B';
  }

  function renderSourceLine(series) {
    const box = document.getElementById('g-sources');
    if (!box) return;
    const seen = new Map();
    for (const s of series) if (s.sourceShort && !seen.has(s.sourceShort)) seen.set(s.sourceShort, s);
    const parts = [];
    for (const [name, s] of seen) {
      if (parts.length) parts.push(' · ');
      parts.push(h('a', { href: s.sourceUrl, target: '_blank', rel: 'noopener', style: `color:${s.color}` }, name));
    }
    box.replaceChildren('Sources: ', ...parts);
  }

  function renderToggles(all) {
    const box = document.getElementById('g-toggles');
    if (box.childElementCount) { // already built: just sync ticks so keyboard focus isn't lost
      box.querySelectorAll('input[data-id]').forEach((cb) => { cb.checked = !gState.hidden.has(cb.dataset.id); });
      return;
    }
    const cats = [...new Set(all.map((s) => s.category))];
    box.replaceChildren(...cats.map((c) => h('div', { class: 'tgroup' },
      h('span', { class: 'tcat' }, c),
      h('div', { class: 'titems' }, ...all.filter((s) => s.category === c).map((s) => {
        const cb = h('input', { type: 'checkbox', 'data-id': s.id });
        cb.checked = !gState.hidden.has(s.id);
        cb.addEventListener('change', () => { cb.checked ? gState.hidden.delete(s.id) : gState.hidden.add(s.id); renderGrowth(); });
        const sw = h('i', { class: 'lsw' + (s.dc ? ' dc' : ''), style: `border-top-color:${s.color}` });
        return h('label', { class: 'tog' }, cb, sw, s.short + (s.est ? '*' : ''));
      })))));
  }

  function wireGrowth() {
    document.querySelectorAll('input[name="g-range"]').forEach((r) => r.addEventListener('change', (e) => { gState.range = e.target.value; renderGrowth(); }));
    document.getElementById('g-log').addEventListener('change', (e) => { gState.log = e.target.checked; renderGrowth(); });
    const all = () => DATA.series || (DATA.series = buildSeries());
    document.getElementById('g-all').addEventListener('click', () => { gState.hidden = new Set(); renderGrowth(); });
    document.getElementById('g-none').addEventListener('click', () => { gState.hidden = new Set(all().map((s) => s.id)); renderGrowth(); });
    document.getElementById('g-reset').addEventListener('click', () => { gState.hidden = null; renderGrowth(); });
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
      const guidance = isProj(c.kind);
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
        const html = `<div class="tt-title">${esc(k)}, ${c.year}${kindTag(c.kind)}</div><div class="tt-big">${fmt(v)}</div><div class="tt-sub">nominal US$</div>`;
        shape.addEventListener('mousemove', (e) => showTip(e, html));
        shape.addEventListener('mouseleave', hideTip);
        svg.append(shape);
        acc += v;
      });
      svg.append(el('text', { class: 'value', x: cx + bw / 2, y: y(acc) - 6, 'text-anchor': 'middle' }, fmt(totals[i])));
      svg.append(el('text', { class: 'axis-label', x: cx + bw / 2, y: H - bottom + 18, 'text-anchor': 'middle' }, c.year + (c.kind === 'forecast' ? ' (fcst)' : c.kind === 'guidance' ? ' (guid.)' : '')));
    });
    host.replaceChildren(svg);

    const legend = document.getElementById('capex-legend');
    legend.replaceChildren(...comps.map((k, j) => h('span', {}, h('i', { class: 'sw', style: `background:var(${colors[j]})` }), k)),
      h('span', {}, h('i', { class: 'sw sw-planned' }), 'Forecast (future year)'));

    const tbl = document.getElementById('capex-table');
    const head = h('tr', {}, h('th', {}, 'Year'), ...comps.map((k) => h('th', { class: 'num' }, k)), h('th', { class: 'num' }, 'Total'), h('th', {}, 'Notes & sources'));
    const body = dc.capex.map((c, i) => h('tr', {},
      h('td', {}, `${c.year}${kindTag(c.kind)}`),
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
      `In ${built.latestYear}, Amazon, Alphabet, Microsoft and Meta ${built.latestKind === 'actual' ? 'spent' : 'are on track to spend'} <strong>${fmt(built.latestTotal)}</strong> on capital expenditure, most of it on AI data centres. That is ${parts.join(' and ')}, inflation-adjusted, in a single year.`;
    const est = cpi.estimated.length ? ` CPI for ${cpi.estimated.join(', ')} is estimated.` : '';
    document.getElementById('meta').textContent =
      `All figures in ${cpi.base} US dollars unless noted. Data last updated ${DATA.dc.last_updated}.${est}`;
  }

  // ---------- theme ----------
  function wireTheme() {
    const btns = [...document.querySelectorAll('[data-theme-choice]')];
    const current = () => document.documentElement.dataset.theme || 'auto';
    const sync = () => btns.forEach((b) => b.setAttribute('aria-pressed', String(b.dataset.themeChoice === current())));
    btns.forEach((b) => b.addEventListener('click', () => {
      const t = b.dataset.themeChoice;
      if (t === 'auto') delete document.documentElement.dataset.theme; else document.documentElement.dataset.theme = t;
      try { t === 'auto' ? localStorage.removeItem('theme') : localStorage.setItem('theme', t); } catch (e) {}
      sync();
      if (DATA) { renderGrowth(); renderCapex(); } // charts read some colours at render time
    }));
    sync();
  }

  // ---------- boot ----------
  async function load() {
    const get = (p) => fetch(p, { cache: 'no-cache' }).then((r) => { if (!r.ok) throw new Error(p + ' ' + r.status); return r.json(); });
    const [cpiRaw, mega, dc, news] = await Promise.all(['data/cpi.json', 'data/megaprojects.json', 'data/datacentres.json', 'data/news.json'].map(get));
    DATA = { cpi: makeCpi(cpiRaw), mega, dc, news };
    DATA.built = buildRows(DATA);
    wireTheme(); renderHeader(); wireGrowth(); renderGrowth(); renderCapex(); renderNews(); renderSources();
    let t; window.addEventListener('resize', () => { clearTimeout(t); t = setTimeout(() => { renderGrowth(); renderCapex(); }, 120); });
    window.matchMedia('(prefers-color-scheme: dark)').addEventListener?.('change', () => { renderGrowth(); renderCapex(); });
  }
  load().catch((e) => { document.getElementById('lede').textContent = 'Failed to load data: ' + e.message; console.error(e); });
})();
