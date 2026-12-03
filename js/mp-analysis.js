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

function renderMpMatch() {
    const box = document.getElementById('mp-result');
    if (!box || !mpData) return;
    const d = mpData;
    const s = mpStats(d);
    if (!s.rows.length) { box.innerHTML = `<p class="mp-note">${escHtml(t('mp_no_maps'))}</p>`; return; }
    const fmt = (n) => Math.round(n).toLocaleString();
    const flag = (cc) => (cc && typeof flagUrl === 'function' ? `<img class="mp-flag" src="${flagUrl(cc)}" alt="${escHtml(cc)}" onerror="this.remove()">` : '');
    const date = d.start ? new Date(d.start).toLocaleString(siteLang === 'en' ? 'en-GB' : siteLang, { dateStyle: 'medium', timeStyle: 'short' }) : '';
    // "OWC2025: (United States) VS (Poland)" → the two side names, when the title gives them
    const sidesName = /\(([^)]+)\)\s*vs\.?\s*\(([^)]+)\)/i.exec(d.name || '');
    const head = s.team
        ? `<div class="mp-score"><span class="mp-side" style="--c:${MP_TEAM.red}">${escHtml(sidesName ? sidesName[1] : t('mp_red'))}</span><b>${s.wins.red}</b><i>:</i><b>${s.wins.blue}</b><span class="mp-side" style="--c:${MP_TEAM.blue}">${escHtml(sidesName ? sidesName[2] : t('mp_blue'))}</span></div>`
        : `<div class="mp-score is-ffa">${escHtml(t('mp_ffa', { n: s.list.length }))}</div>`;
    const mapRows = s.rows.map((r) => {
        const sideCell = s.team
            ? `<td class="mp-num" style="color:${MP_TEAM.red}">${fmt(r.sides.red)}</td><td class="mp-num" style="color:${MP_TEAM.blue}">${fmt(r.sides.blue)}</td><td><span class="mp-win" style="--c:${MP_TEAM[r.winner] || '#888'}">${escHtml(r.winner ? t(`mp_${r.winner}`) : '—')}</span></td>`
            : `<td colspan="2">${r.top ? `${flag((d.users[r.top.user] || {}).country)}${escHtml((d.users[r.top.user] || {}).name || '')}` : '—'}</td><td class="mp-num">${r.top ? fmt(r.top.score) : '—'}</td>`;
        return `<tr><td class="mp-idx">${r.i}</td>
            <td class="mp-map"><span class="mp-cover" style="background-image:url('https://assets.ppy.sh/beatmaps/${r.g.map.set}/covers/list@2x.jpg')"></span><span class="mp-map-text"><a href="https://osu.ppy.sh/b/${r.g.map.id}" target="_blank" rel="noopener">${escHtml(r.g.map.title)}</a><small>${escHtml(r.g.map.version)}${r.g.map.stars ? ` · ${r.g.map.stars.toFixed(2)}★` : ''}</small></span></td>
            <td><span class="mp-pick">${escHtml(r.pick)}</span></td>${sideCell}</tr>`;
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
                <thead><tr><th>#</th><th>${escHtml(t('mp_map'))}</th><th>Mods</th>${s.team ? `<th>${escHtml(t('mp_red'))}</th><th>${escHtml(t('mp_blue'))}</th><th>${escHtml(t('mp_winner'))}</th>` : `<th colspan="2">${escHtml(t('mp_top'))}</th><th>${escHtml(t('mp_score'))}</th>`}</tr></thead>
                <tbody>${mapRows}</tbody></table></div></div>
            <div class="mp-card"><h4>${escHtml(t('mp_players'))} <small title="${escHtml(t('mp_cost_help'))}">ⓘ ${escHtml(t('mp_cost_note'))}</small></h4><div class="mp-scroll"><table class="mp-table">
                <thead><tr><th>${escHtml(t('mp_player'))}</th><th>${escHtml(t('mp_maps_short'))}</th><th>${escHtml(t('mp_avg_score'))}</th><th>${escHtml(t('mp_avg_acc'))}</th><th title="${escHtml(t('mp_cost_help'))}">${escHtml(t('mp_cost'))}</th></tr></thead>
                <tbody>${playerRows}</tbody></table></div></div>
        </div>`;
}
