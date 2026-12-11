/* ===== 玩家 → 比賽分析 (MP 分析) =====
   Paste a multiplayer match (osu.ppy.sh/community/matches/… or its id): the
   match from netlify/functions/mp-match.js, drawn as one screen — the score
   line (team matches: maps won per side), every map with its mods, winner
   and totals, and each player's numbers with a match cost and the MVP.

   Match cost: for each map a player played, their score over the map's
   average score; the mean of those, times (maps played / most maps anyone
   played)^(1/3) so a player who sat out most maps isn't ranked on two good
   ones. 1.00 is an average performance in this match. */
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

function mpStats(d) {
    const games = d.games.filter((g) => g.scores.length);
    const team = games.some((g) => g.teamType === 'team-vs' || g.teamType === 'tag-team-vs');
    const players = new Map();
    const P = (id) => {
        if (!players.has(id)) players.set(id, { id, name: (d.users[id] || {}).name || `#${id}`, country: (d.users[id] || {}).country || '', team: null, maps: 0, total: 0, acc: 0, rel: 0, wins: 0 });
        return players.get(id);
    };
    const wins = { red: 0, blue: 0 };
    const rows = games.map((g, i) => {
        const scores = g.scores.filter((s) => s.score > 0);
        const avg = scores.length ? scores.reduce((a, s) => a + s.score, 0) / scores.length : 0;
        const sides = { red: 0, blue: 0 };
        for (const s of scores) {
            const p = P(s.user);
            if (s.team === 'red' || s.team === 'blue') { p.team = s.team; if (s.pass) sides[s.team] += s.score; }
            p.maps++; p.total += s.score; p.acc += s.acc || 0; p.rel += avg ? s.score / avg : 0;
        }
        const top = [...scores].sort((a, b) => b.score - a.score)[0];
        if (top) P(top.user).wins++;
        let winner = null;
        if (team && (sides.red || sides.blue)) { winner = sides.red > sides.blue ? 'red' : 'blue'; wins[winner]++; }
        // the pick's mods: the map's own, or "FM" when players chose their own
        const perPlayer = new Set(scores.map((s) => s.mods.filter((x) => x !== 'NF').sort().join('')));
        const mods = g.mods.filter((x) => x !== 'NF');
        const pick = mods.length ? mods.join('') : perPlayer.size > 1 ? 'FM' : [...perPlayer][0] || 'NM';
        return { i: i + 1, g, avg, sides, top, winner, pick, margin: Math.abs(sides.red - sides.blue) };
    });
    const most = Math.max(1, ...[...players.values()].map((p) => p.maps));
    const list = [...players.values()].map((p) => ({ ...p, avgScore: p.maps ? p.total / p.maps : 0, avgAcc: p.maps ? p.acc / p.maps : 0, cost: p.maps ? (p.rel / p.maps) * Math.cbrt(p.maps / most) : 0 }))
        .sort((a, b) => b.cost - a.cost);
    return { team, rows, list, wins, mvp: list[0] };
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

function renderMpMatch() {
    const box = document.getElementById('mp-result');
    if (!box || !mpData) return;
    const d = mpData;
    const s = mpStats(d);
    if (!s.rows.length) { box.innerHTML = `<p class="mp-note">${escHtml(t('mp_no_maps'))}</p>`; return; }
    const fmt = (n) => Math.round(n).toLocaleString();
    const flag = (cc) => (cc && typeof flagUrl === 'function' ? `<img class="mp-flag" src="${flagUrl(cc)}" alt="${escHtml(cc)}" onerror="this.remove()">` : '');
    const date = d.start ? new Date(d.start).toLocaleString(siteLang === 'en' ? 'en-GB' : siteLang, { dateStyle: 'medium', timeStyle: 'short' }) : '';
    const sides = s.team ? mpSides(d, s) : null;
    const sideTag = (c, big) => `<span class="mp-side${big ? '' : ' is-small'}" style="--c:${MP_TEAM[c]}" title="${escHtml(mpSideLabel(sides[c], c, false))}">${mpSideImg(sides[c], big)}<span>${escHtml(mpSideLabel(sides[c], c, !big))}</span></span>`;
    const head = s.team
        ? `<div class="mp-score">${sideTag('red', true)}<b>${s.wins.red}</b><i>:</i><b>${s.wins.blue}</b>${sideTag('blue', true)}</div>`
        : `<div class="mp-score is-ffa">${escHtml(t('mp_ffa', { n: s.list.length }))}</div>`;
    const mapRows = s.rows.map((r) => {
        const sideCell = s.team
            ? `<td class="mp-num" style="color:${MP_TEAM.red}">${fmt(r.sides.red)}</td><td class="mp-num" style="color:${MP_TEAM.blue}">${fmt(r.sides.blue)}</td><td><span class="mp-win" style="--c:${MP_TEAM[r.winner] || '#888'}">${escHtml(r.winner ? mpSideLabel(sides[r.winner], r.winner, true) : '—')}</span></td>`
            : `<td colspan="2">${r.top ? `${flag((d.users[r.top.user] || {}).country)}${escHtml((d.users[r.top.user] || {}).name || '')}` : '—'}</td><td class="mp-num">${r.top ? fmt(r.top.score) : '—'}</td>`;
        // the row: the map's wide cover behind it, fading into the card under the numbers
        const cover = r.g.map.set ? ` style="--cover:url('https://assets.ppy.sh/beatmaps/${encodeURIComponent(r.g.map.set)}/covers/slimcover@2x.jpg')"` : '';
        return `<tr class="mp-maprow"${cover}><td class="mp-idx">${r.i}</td>
            <td class="mp-map"><span class="mp-map-text"><a href="https://osu.ppy.sh/b/${r.g.map.id}" target="_blank" rel="noopener">${escHtml(r.g.map.title)}</a><small>${escHtml(r.g.map.version)}${r.g.map.stars ? ` · ${r.g.map.stars.toFixed(2)}★` : ''}</small></span></td>
            <td><span class="mp-mods" title="${escHtml(r.pick)}">${mpModBadges(r.pick)}</span></td>${sideCell}</tr>`;
    }).join('');
    const playerRows = s.list.map((p, i) => `<tr${p.team ? ` style="--c:${MP_TEAM[p.team]}"` : ''}>
        <td class="mp-player${p.team ? ' has-team' : ''}">${i === 0 ? '<span class="mp-mvp" title="MVP">👑</span>' : ''}${flag(p.country)}<a href="https://osu.ppy.sh/users/${p.id}" target="_blank" rel="noopener">${escHtml(p.name)}</a></td>
        <td class="mp-num">${p.maps}</td><td class="mp-num">${fmt(p.avgScore)}</td><td class="mp-num">${(p.avgAcc * 100).toFixed(2)}%</td>
        <td class="mp-num mp-cost"><b>${p.cost.toFixed(2)}</b></td></tr>`).join('');
    box.innerHTML = `<div class="mp-head">
            <div><h3 class="mp-name"><a href="https://osu.ppy.sh/community/matches/${d.id}" target="_blank" rel="noopener">${escHtml(d.name || `#${d.id}`)}</a>${d.live ? `<span class="mp-live">${escHtml(t('mp_live'))}</span>` : ''}</h3>
            <p class="mp-sub">${escHtml(date)} · ${escHtml(t('mp_maps_played', { n: s.rows.length }))}</p></div>
            ${head}
        </div>
        <div class="mp-body">
            <div class="mp-card"><h4>${escHtml(t('mp_maps'))}</h4><div class="mp-scroll"><table class="mp-table">
                <thead><tr><th>#</th><th>${escHtml(t('mp_map'))}</th><th>Mods</th>${s.team ? `<th class="mp-th-side">${sideTag('red', false)}</th><th class="mp-th-side">${sideTag('blue', false)}</th><th>${escHtml(t('mp_winner'))}</th>` : `<th colspan="2">${escHtml(t('mp_top'))}</th><th>${escHtml(t('mp_score'))}</th>`}</tr></thead>
                <tbody>${mapRows}</tbody></table></div></div>
            <div class="mp-card"><h4>${escHtml(t('mp_players'))} <small title="${escHtml(t('mp_cost_help'))}">ⓘ ${escHtml(t('mp_cost_note'))}</small></h4><div class="mp-scroll"><table class="mp-table">
                <thead><tr><th>${escHtml(t('mp_player'))}</th><th>${escHtml(t('mp_maps_short'))}</th><th>${escHtml(t('mp_avg_score'))}</th><th>${escHtml(t('mp_avg_acc'))}</th><th title="${escHtml(t('mp_cost_help'))}">${escHtml(t('mp_cost'))}</th></tr></thead>
                <tbody>${playerRows}</tbody></table></div></div>
        </div>`;
}
