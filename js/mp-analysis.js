/* ===== 玩家 → 比賽分析 (MP 分析) =====
   Paste a multiplayer match (osu.ppy.sh/community/matches/… or its id): the
   match from netlify/functions/mp-match.js, drawn as one screen — the score
   line (team matches: maps won per side), every map with its mods, winner
   and totals, and each player's numbers.

   Match cost is Bathbot's (MaxOhn/Bathbot, ISC licence; bathbot/src/commands/osu/match_costs.rs,
   written here anew): for each map a player played, their score over the map's average score; the
   mean of those + 0.5, times 1.5^(((maps played − 1) / (maps − 1))^0.6) for taking part, times
   1 + 0.02 per mod combination past two, plus up to 0.5 for the tiebreaker (a quarter of their
   score there over its average). Warm-up maps at the start can be left out. Also: each player by
   pool (NM / HD / HR / DT / FM / TB), how far above the map's average they were on each map in
   standard deviations (z), their share of the team's score, and the score lead map by map. */
let mpData = null;
let mpReq = 0;
const MP_TEAM = { red: '#ff5a7a', blue: '#4ea2ff' };
const mpUrl = (id) => (window.MP_SAMPLES && window.MP_SAMPLES[id]) || `/.netlify/functions/mp-match?id=${encodeURIComponent(id)}`;

async function lookupMpMatch(raw) {
    const input = document.getElementById('mp-input');
    const val = String(raw != null ? raw : input ? input.value : '').trim();
    const box = document.getElementById('mp-result');
    if (!val || !box) return;
    if (input && raw != null) input.value = val;
    const m = /(?:matches|mp)\/(\d+)/.exec(val) || /^(\d{3,12})$/.exec(val);
    if (!m) { box.innerHTML = `<p class="mp-note is-bad">${escHtml(t('mp_bad_input'))}</p>`; return; }
    const req = ++mpReq;
    box.innerHTML = `<p class="mp-note">${escHtml(t('gallery_loading'))}</p>`;
    try {
        const r = await fetch(mpUrl(m[1]));
        if (req !== mpReq) return;
        if (r.status === 404) { box.innerHTML = `<p class="mp-note is-bad">${escHtml(t('mp_not_found'))}</p>`; return; }
        if (!r.ok) throw new Error(String(r.status));
        mpData = await r.json();
        renderMpMatch();
    } catch (e) {
        console.error('mp: load failed', e);
        if (req === mpReq) box.innerHTML = `<p class="mp-note is-bad">${escHtml(t('mp_fail'))}</p>`;
    }
}

let mpWarm = 0;          // warm-up maps left out of the numbers
let mpTab = 'players';
const MP_POOL_ORDER = ['NM', 'HD', 'HR', 'DT', 'FM', 'EZ', 'FL', 'TB'];
const mpPool = (pick) => {
    if (/DT|NC/.test(pick)) return 'DT';
    if (/HR/.test(pick)) return 'HR';
    if (/HD/.test(pick)) return 'HD';
    if (/EZ/.test(pick)) return 'EZ';
    if (/FL/.test(pick)) return 'FL';
    return pick === 'FM' ? 'FM' : pick === 'NM' ? 'NM' : pick;
};

function mpStats(d, warm = 0) {
    const all = d.games.filter((g) => g.scores.length);
    warm = Math.max(0, Math.min(warm, all.length - 1));
    const team = all.some((g) => g.teamType === 'team-vs' || g.teamType === 'tag-team-vs');
    const players = new Map();
    const P = (id) => {
        if (!players.has(id)) players.set(id, { id, name: (d.users[id] || {}).name || `#${id}`, country: (d.users[id] || {}).country || '', team: null, maps: 0, total: 0, acc: 0, rels: [], combos: new Set(), pools: {}, z: {}, wins: 0, tbRel: null });
        return players.get(id);
    };
    const wins = { red: 0, blue: 0 };
    const rows = all.map((g, i) => {
        const scores = g.scores.filter((x) => x.score > 0);
        const avg = scores.length ? scores.reduce((a, x) => a + x.score, 0) / scores.length : 0;
        const sd = scores.length > 1 ? Math.sqrt(scores.reduce((a, x) => a + (x.score - avg) ** 2, 0) / scores.length) : 0;
        const sides = { red: 0, blue: 0 };
        for (const x of scores) if ((x.team === 'red' || x.team === 'blue') && x.pass) sides[x.team] += x.score;
        const top = [...scores].sort((a, b) => b.score - a.score)[0];
        const perPlayer = new Set(scores.map((x) => x.mods.filter((m) => m !== 'NF').sort().join('')));
        const mods = g.mods.filter((x) => x !== 'NF');
        const pick = mods.length ? mods.join('') : perPlayer.size > 1 ? 'FM' : [...perPlayer][0] || 'NM';
        let winner = null;
        if (team && (sides.red || sides.blue)) winner = sides.red > sides.blue ? 'red' : 'blue';
        return { i: i + 1, g, scores, avg, sd, sides, top, winner, pick, pool: mpPool(pick), warm: i < warm, margin: Math.abs(sides.red - sides.blue) };
    });
    const counted = rows.filter((r) => !r.warm);
    for (const r of counted) if (r.winner) wins[r.winner]++;
    // Bathbot's tiebreaker: a finished match of more than four maps won by one
    const tb = !d.live && counted.length > 4 && team && Math.abs(wins.red - wins.blue) === 1 ? counted[counted.length - 1] : null;
    if (tb) tb.pool = 'TB';
    for (const r of counted) {
        for (const x of r.scores) {
            const p = P(x.user);
            const rel = r.avg ? x.score / r.avg : 0;
            if (x.team === 'red' || x.team === 'blue') p.team = p.team || x.team;
            p.maps++; p.total += x.score; p.acc += x.acc || 0; p.rels.push(rel);
            p.combos.add(x.mods.filter((m) => m !== 'NF').sort().join(''));
            (p.pools[r.pool] = p.pools[r.pool] || []).push(rel);
            p.z[r.i] = { z: r.sd ? (x.score - r.avg) / r.sd : 0, score: x.score, acc: x.acc, rel };
            if (r === tb) p.tbRel = rel;
        }
        if (r.top) P(r.top.user).wins++;
    }
    const G = counted.length;
    const teamTotal = { red: 0, blue: 0 };
    for (const p of players.values()) if (p.team) teamTotal[p.team] += p.total;
    const list = [...players.values()].map((p) => {
        const perf = p.rels.reduce((a, b) => a + b, 0) / p.rels.length + 0.5;
        const part = Math.pow(1.5, Math.pow(G <= 1 ? 0 : (p.maps - 1) / (G - 1), 0.6));
        const modsF = 1 + 0.02 * Math.max(0, p.combos.size - 2);
        const tbB = p.tbRel != null ? Math.min(0.5, 0.25 * p.tbRel) : 0;
        const pools = {};
        for (const [k, v] of Object.entries(p.pools)) pools[k] = v.reduce((a, b) => a + b, 0) / v.length;
        return { ...p, perf, part, modsF, tbB, pools, cost: perf * part * modsF + tbB,
            avgScore: p.total / p.maps, avgAcc: p.acc / p.maps, share: p.team && teamTotal[p.team] ? p.total / teamTotal[p.team] : 0 };
    }).sort((a, b) => b.cost - a.cost);
    const pools = MP_POOL_ORDER.filter((k) => counted.some((r) => r.pool === k)).concat([...new Set(counted.map((r) => r.pool))].filter((k) => !MP_POOL_ORDER.includes(k)));
    let lead = 0;
    const leadLine = counted.map((r) => ({ i: r.i, d: r.sides.red - r.sides.blue, lead: (lead += r.sides.red - r.sides.blue), winner: r.winner }));
    return { team, rows, counted, list, wins, mvp: list[0], pools, tb, leadLine, warm };
}

/* ===== who the two sides are =====
   The title usually names them ("4DCI26: China vs Taiwan", "OWC2025: (United
   States) VS (Poland)", "ACR: (playerA) vs (playerB)"); the players say which
   name is red and which blue, and what to show with it:
   - a country (the side's players are from it) → its name in the site's
     language and its flag
   - an osu! team (the name is that team's, or every player of the side is in
     it) → the team's name and logo
   - a player (1v1 named after the players) → their avatar
   - otherwise → the name from the title with the side's players' avatars */
const mpNorm = (x) => String(x || '').toLowerCase().normalize('NFKD').replace(/[^\p{L}\p{N}]/gu, '');
function mpTitleSides(title) {
    let rest = String(title || '');
    const colon = rest.indexOf(':');
    if (colon >= 0) rest = rest.slice(colon + 1);
    const m = /^\s*\(?(.+?)\)?\s+vs\.?\s+\(?(.+?)\)?\s*$/i.exec(rest);
    return m ? [m[1].trim(), m[2].trim()] : null;
}
function mpRegionName(cc, lang) {
    try {
        const loc = lang === 'zh' ? 'zh-Hant-TW' : lang === 'zh-Hans' ? 'zh-Hans-CN' : lang;
        return new Intl.DisplayNames([loc], { type: 'region' }).of(cc);
    } catch { return ''; }
}
// what a side is, from its name (may be null) and its players
function mpSideInfo(name, players, users, guessCountry) {
    const us = players.map((p) => ({ ...p, ...(users[p.id] || {}) }));
    const n = mpNorm(name);
    const count = (key) => {
        const m = new Map();
        for (const u of us) { const k = key(u); if (k) m.set(k, (m.get(k) || 0) + 1); }
        return [...m.entries()].sort((a, b) => b[1] - a[1]);
    };
    for (const [cc] of count((u) => u.country)) {
        const u = us.find((x) => x.country === cc);
        if (n ? [cc, u.countryName, mpRegionName(cc, 'en')].some((x) => mpNorm(x) === n) : guessCountry === cc) return { kind: 'country', cc, fallback: u.countryName || cc };
    }
    const teams = count((u) => u.team && u.team.name);
    if (teams.length) {
        const [tn, k] = teams[0];
        const tm = us.find((x) => x.team && x.team.name === tn).team;
        if (n ? (mpNorm(tm.name) === n || mpNorm(tm.short) === n) : (k >= 2 && k === us.length)) return { kind: 'team', label: tm.name, short: tm.short || tm.name, img: tm.flag };
    }
    if (n) {
        const p = us.find((u) => mpNorm(u.name) === n);
        if (p) return { kind: 'player', label: p.name, img: p.avatar };
    }
    return { kind: 'players', label: name || null, avatars: us.sort((a, b) => b.maps - a.maps).slice(0, 4).map((u) => u.avatar).filter(Boolean) };
}
function mpSides(d, s) {
    const side = (c) => s.list.filter((p) => p.team === c);
    const red = side('red'), blue = side('blue');
    const names = mpTitleSides(d.name);
    // no names in the title: two sides each all from one (different) country
    const one = (ps) => { const cs = new Set(ps.map((p) => (d.users[p.id] || {}).country)); return cs.size === 1 ? [...cs][0] : null; };
    const rc = one(red), bc = one(blue);
    if (!names) {
        const g = rc && bc && rc !== bc;
        return { red: mpSideInfo(null, red, d.users, g ? rc : null), blue: mpSideInfo(null, blue, d.users, g ? bc : null) };
    }
    // the first name is usually red; the players decide when they say otherwise
    const fit = (nm, ps) => (mpSideInfo(nm, ps, d.users).kind === 'players' ? 0 : 1);
    const swap = fit(names[0], blue) + fit(names[1], red) > fit(names[0], red) + fit(names[1], blue);
    const [rn, bn] = swap ? [names[1], names[0]] : names;
    return { red: mpSideInfo(rn, red, d.users), blue: mpSideInfo(bn, blue, d.users) };
}
// the side's name in the current language (long for the score line, short for the table)
function mpSideLabel(info, color, short) {
    if (info.kind === 'country') return mpRegionName(info.cc, siteLang) || info.fallback;
    if (info.kind === 'team' && short) return info.short;
    return info.label || t(`mp_${color}`);
}
function mpSideImg(info, big) {
    const cls = big ? 'mp-side-img is-big' : 'mp-side-img';
    if (info.kind === 'country') return `<img class="${cls} is-flag" src="https://flagcdn.com/80x60/${escHtml(info.cc.toLowerCase())}.png" alt="" onerror="this.remove()">`;
    if (info.kind === 'team' && info.img) return `<img class="${cls} is-team" src="${escHtml(info.img)}" alt="" onerror="this.remove()">`;
    if (info.kind === 'player' && info.img) return `<img class="${cls} is-avatar" src="${escHtml(info.img)}" alt="" onerror="this.remove()">`;
    if (info.kind === 'players' && big && info.avatars.length) return `<span class="mp-avs">${info.avatars.map((a) => `<img src="${escHtml(a)}" alt="" onerror="this.remove()">`).join('')}</span>`;
    return '';
}

// the pick's mods as the site's hexagon badges (js/score-card.js scModBadge); FM / NM too
function mpModBadges(pick) {
    const list = pick === 'FM' || pick === 'NM' ? [pick] : (String(pick).match(/[A-Z0-9]{2}/g) || [pick]);
    return typeof scModBadge === 'function' ? list.map((m) => scModBadge(m)).join('') : escHtml(pick);
}

// a cell's colour from how far above (pink) or below (blue) the average: z in standard deviations
function mpHeat(z) {
    const v = Math.max(-1, Math.min(1, z / 2));
    return v >= 0 ? `rgba(255, 102, 170, ${(0.12 + v * 0.6).toFixed(2)})` : `rgba(78, 162, 255, ${(0.12 - v * 0.5).toFixed(2)})`;
}
// the score lead map by map: a bar per map (its margin, the winner's colour) and the running lead as a line
function mpLeadSvg(s, h, labels) {
    const L = s.leadLine;
    if (!L.length) return '';
    const W = Math.max(320, Math.min(600, Math.round((document.getElementById('mp-result') || {}).clientWidth / 2 || 600))), pad = 18, top = labels ? 16 : 6, bot = labels ? 18 : 6;
    const maxD = Math.max(1, ...L.map((x) => Math.abs(x.d)), ...L.map((x) => Math.abs(x.lead)));
    const mid = top + (h - top - bot) / 2, half = (h - top - bot) / 2;
    const step = (W - pad * 2) / L.length;
    const y = (v) => mid - (v / maxD) * half;
    const bars = L.map((x, i) => `<rect x="${(pad + i * step + step * 0.2).toFixed(1)}" width="${(step * 0.6).toFixed(1)}" y="${Math.min(y(x.d), mid).toFixed(1)}" height="${Math.abs(y(x.d) - mid).toFixed(1)}" rx="2" fill="${MP_TEAM[x.d >= 0 ? 'red' : 'blue']}" opacity="0.45"><title>#${x.i}: ${x.d >= 0 ? '+' : ''}${Math.round(x.d).toLocaleString()}</title></rect>`).join('');
    const pts = L.map((x, i) => `${(pad + i * step + step / 2).toFixed(1)},${y(x.lead).toFixed(1)}`);
    const dots = L.map((x, i) => `<circle cx="${(pad + i * step + step / 2).toFixed(1)}" cy="${y(x.lead).toFixed(1)}" r="3" fill="${MP_TEAM[x.lead >= 0 ? 'red' : 'blue']}"><title>#${x.i} · ${x.lead >= 0 ? '+' : ''}${Math.round(x.lead).toLocaleString()}</title></circle>`).join('');
    const nums = labels ? L.map((x, i) => `<text x="${(pad + i * step + step / 2).toFixed(1)}" y="${h - 4}" text-anchor="middle">${x.i}</text>`).join('') : '';
    const end = L[L.length - 1].lead;
    return `<svg class="mp-lead" viewBox="0 0 ${W} ${h}" preserveAspectRatio="none" role="img" aria-label="${escHtml(t('mp_lead'))}">
        <line x1="${pad}" x2="${W - pad}" y1="${mid}" y2="${mid}" stroke="currentColor" opacity="0.25"/>${bars}
        <polyline points="${pts.join(' ')}" fill="none" stroke="#fff" stroke-width="2" opacity="0.85"/>${dots}${nums}
        ${labels && end ? `<text x="${pad}" y="11" class="mp-lead-cap" style="fill:${MP_TEAM[end > 0 ? 'red' : 'blue']}">${escHtml(t('mp_lead_end', { side: labels[end > 0 ? 'red' : 'blue'], n: Math.round(Math.abs(end)).toLocaleString() }))}</text>` : ''}</svg>`;
}

function renderMpMatch() {
    const box = document.getElementById('mp-result');
    if (!box || !mpData) return;
    const d = mpData;
    const s = mpStats(d, mpWarm);
    if (!s.rows.length) { box.innerHTML = `<p class="mp-note">${escHtml(t('mp_no_maps'))}</p>`; return; }
    const fmt = (n) => Math.round(n).toLocaleString();
    const flag = (cc) => (cc && typeof flagUrl === 'function' ? `<img class="mp-flag" src="${flagUrl(cc)}" alt="${escHtml(cc)}" onerror="this.remove()">` : '');
    const date = d.start ? new Date(d.start).toLocaleString(siteLang === 'en' ? 'en-GB' : siteLang, { dateStyle: 'medium', timeStyle: 'short' }) : '';
    const sides = s.team ? mpSides(d, s) : null;
    const sideTag = (c, big) => `<span class="mp-side${big ? '' : ' is-small'}" style="--c:${MP_TEAM[c]}" title="${escHtml(mpSideLabel(sides[c], c, false))}">${mpSideImg(sides[c], big)}<span>${escHtml(mpSideLabel(sides[c], c, !big))}</span></span>`;
    const head = s.team
        ? `<div class="mp-score">${sideTag('red', true)}<b>${s.wins.red}</b><i>:</i><b>${s.wins.blue}</b>${sideTag('blue', true)}</div>`
        : `<div class="mp-score is-ffa">${escHtml(t('mp_ffa', { n: s.list.length }))}</div>`;
    const pname = (p, short) => `${flag(p.country)}<a href="https://osu.ppy.sh/users/${p.id}" target="_blank" rel="noopener"${short ? ` title="${escHtml(p.name)}"` : ''}>${escHtml(p.name)}</a>`;

    const mapRows = s.rows.map((r) => {
        const margin = r.winner ? `<small class="mp-margin" style="color:${MP_TEAM[r.winner]}">+${fmt(r.margin)}</small>` : '';
        const sideCell = s.team
            ? `<td class="mp-num" style="color:${MP_TEAM.red}">${fmt(r.sides.red)}</td><td class="mp-num" style="color:${MP_TEAM.blue}">${fmt(r.sides.blue)}</td><td><span class="mp-win" style="--c:${MP_TEAM[r.winner] || '#888'}">${escHtml(r.winner ? mpSideLabel(sides[r.winner], r.winner, true) : '—')}</span>${margin}</td>`
            : `<td colspan="2">${r.top ? `${flag((d.users[r.top.user] || {}).country)}${escHtml((d.users[r.top.user] || {}).name || '')}` : '—'}</td><td class="mp-num">${r.top ? fmt(r.top.score) : '—'}</td>`;
        const cover = r.g.map.set ? ` style="--cover:url('https://assets.ppy.sh/beatmaps/${encodeURIComponent(r.g.map.set)}/covers/slimcover@2x.jpg')"` : '';
        return `<tr class="mp-maprow${r.warm ? ' is-warm' : ''}"${cover}><td class="mp-idx">${r.i}</td>
            <td class="mp-map"><span class="mp-map-text"><a href="https://osu.ppy.sh/b/${r.g.map.id}" target="_blank" rel="noopener">${escHtml(r.g.map.title)}</a><small>${r.warm ? `<em class="mp-warm-tag">${escHtml(t('mp_warm_tag'))}</em>` : ''}${escHtml(r.g.map.version)}${r.g.map.stars ? ` · ${r.g.map.stars.toFixed(2)}★` : ''}</small></span></td>
            <td><span class="mp-mods" title="${escHtml(r.pick)}">${mpModBadges(r === s.tb ? 'TB' : r.pick)}</span></td>${sideCell}</tr>`;
    }).join('');
    const mapCard = `<div class="mp-card"><h4>${escHtml(t('mp_maps'))}</h4>
        <div class="mp-scroll"><table class="mp-table">
        <thead><tr><th>#</th><th>${escHtml(t('mp_map'))}</th><th>Mods</th>${s.team ? `<th class="mp-th-side">${sideTag('red', false)}</th><th class="mp-th-side">${sideTag('blue', false)}</th><th>${escHtml(t('mp_winner'))}</th>` : `<th colspan="2">${escHtml(t('mp_top'))}</th><th>${escHtml(t('mp_score'))}</th>`}</tr></thead>
        <tbody>${mapRows}</tbody></table></div></div>`;

    const costTitle = (p) => t('mp_cost_parts', { perf: p.perf.toFixed(2), part: p.part.toFixed(2), mods: p.modsF.toFixed(2), tb: p.tbB.toFixed(2) });
    const poolCells = (p) => s.pools.map((k) => { const v = p.pools[k]; return `<td class="mp-heat"${v != null ? ` style="background:${mpHeat((v - 1) * 4)}" title="${escHtml(k)} · ${v.toFixed(2)}"` : ''}>${v != null ? v.toFixed(2) : ''}</td>`; }).join('');
    const maxShare = Math.max(0.01, ...s.list.map((p) => p.share));
    const shareCell = (p) => `<td class="mp-share"${p.team ? ` style="--c:${MP_TEAM[p.team]}"` : ''}><span class="mp-share-bar"><i style="width:${(p.share / maxShare * 100).toFixed(0)}%"></i></span><span>${(p.share * 100).toFixed(0)}%</span></td>`;
    const warmSel = `<label class="mp-warm" title="${escHtml(t('mp_warm_help'))}">${escHtml(t('mp_warm'))} <select onchange="mpWarm=+this.value;renderMpMatch()">${[0, 1, 2, 3].filter((n) => n < s.rows.length).map((n) => `<option value="${n}"${n === s.warm ? ' selected' : ''}>${n}</option>`).join('')}</select></label>`;
    const playerRow = (p, i, cols) => `<tr${p.team ? ` style="--c:${MP_TEAM[p.team]}"` : ''}>
        <td class="mp-player${p.team ? ' has-team' : ''}">${i === 0 ? '<span class="mp-mvp" title="MVP">👑</span>' : ''}${pname(p)}</td>${cols}</tr>`;

    let right;
    {
        const tabs = [['players', t('mp_tab_players')], ['pools', t('mp_tab_pools')], ['z', t('mp_tab_z')]].concat(s.team ? [['lead', t('mp_tab_lead')]] : []);
        if (!tabs.some((x) => x[0] === mpTab)) mpTab = 'players';
        let body;
        if (mpTab === 'players') {
            body = `<table class="mp-table"><thead><tr><th>${escHtml(t('mp_player'))}</th><th class="mp-num">${escHtml(t('mp_maps_short'))}</th><th class="mp-num">${escHtml(t('mp_avg_score'))}</th><th class="mp-num">${escHtml(t('mp_avg_acc'))}</th>${s.team ? `<th title="${escHtml(t('mp_share_help'))}">${escHtml(t('mp_share'))}</th>` : ''}<th class="mp-num" title="${escHtml(t('mp_cost_help'))}">${escHtml(t('mp_cost'))}</th></tr></thead>
                <tbody>${s.list.map((p, i) => playerRow(p, i, `<td class="mp-num">${p.maps}</td><td class="mp-num">${fmt(p.avgScore)}</td><td class="mp-num">${(p.avgAcc * 100).toFixed(2)}%</td>${s.team ? shareCell(p) : ''}<td class="mp-num mp-cost" title="${escHtml(costTitle(p))}"><b>${p.cost.toFixed(2)}</b></td>`)).join('')}</tbody></table>`;
        } else if (mpTab === 'pools') {
            body = `<table class="mp-table mp-ptable"><thead><tr><th>${escHtml(t('mp_player'))}</th>${s.pools.map((k) => `<th class="mp-heat-h">${escHtml(k)}</th>`).join('')}</tr></thead>
                <tbody>${s.list.map((p, i) => playerRow(p, i, poolCells(p))).join('')}</tbody></table><p class="mp-foot">${escHtml(t('mp_pools_help'))}</p>`;
        } else if (mpTab === 'z') {
            const cols = s.counted;
            body = `<table class="mp-table mp-ptable mp-ztable"><thead><tr><th>${escHtml(t('mp_player'))}</th>${cols.map((r) => `<th class="mp-heat-h" title="${escHtml(r.g.map.title)}">${r.i}</th>`).join('')}</tr></thead>
                <tbody>${s.list.map((p, i) => playerRow(p, i, cols.map((r) => { const c = p.z[r.i]; return `<td class="mp-heat"${c ? ` style="background:${mpHeat(c.z)}" title="#${r.i} ${escHtml(r.g.map.title)} · ${fmt(c.score)} · ${(c.acc * 100).toFixed(2)}%"` : ''}>${c ? `${c.z >= 0 ? '+' : ''}${c.z.toFixed(1)}` : ''}</td>`; }).join(''))).join('')}</tbody></table><p class="mp-foot">${escHtml(t('mp_z_help'))}</p>`;
        } else {
            body = `${mpLeadSvg(s, window.innerWidth < 600 ? 220 : 300, { red: mpSideLabel(sides.red, 'red', false), blue: mpSideLabel(sides.blue, 'blue', false) })}<p class="mp-foot">${escHtml(t('mp_lead_help'))}</p>`;
        }
        right = `<div class="mp-card"><h4 class="mp-tabs">${tabs.map(([k, l]) => `<button type="button" class="mp-tab${k === mpTab ? ' is-on' : ''}" onclick="mpTab='${k}';renderMpMatch()">${escHtml(l)}</button>`).join('')}${warmSel}</h4>
            <div class="mp-scroll">${body}</div></div>`;
    }
    box.innerHTML = `<div class="mp-head">
            <div><h3 class="mp-name"><a href="https://osu.ppy.sh/community/matches/${d.id}" target="_blank" rel="noopener">${escHtml(d.name || `#${d.id}`)}</a>${d.live ? `<span class="mp-live">${escHtml(t('mp_live'))}</span>` : ''}</h3>
            <p class="mp-sub">${escHtml(date)} · ${escHtml(t('mp_maps_played', { n: s.rows.length }))}${s.warm ? ` · ${escHtml(t('mp_warm_left', { n: s.warm }))}` : ''}</p></div>
            ${head}
        </div>
        <div class="mp-body">${mapCard}${right}</div>`;
}
