/* osu! private servers the site knows (owner 2026-12-11): Akatsuki and Mamestagram.
   Both have a public read-only API with no key. Used by the event (a player binds their
   private-server name, proved by a code on that server's userpage) and later by the bot.

     Akatsuki     https://akatsuki.gg/api/v1/…   (Ripple-style)
     Mamestagram  https://api.mamesosu.net/v1/…  (bancho.py-style; the main site mamesosu.net blocks bots)

   user(name) -> { id, name, cc } | null (no such player); throws when the server can't be reached.
   userpage(user) -> the userpage's text (BBCode source), '' if empty. */

const UA = { 'User-Agent': 'Hanabi (osu! community site)', Accept: 'application/json' };

async function getJSON(url) {
    const ctl = new AbortController();
    const timer = setTimeout(() => ctl.abort(), 8000);
    try {
        const res = await fetch(url, { headers: UA, signal: ctl.signal });
        if (res.status === 404) return null;
        if (!res.ok) throw new Error(`${new URL(url).host} ${res.status}`);
        return await res.json();
    } finally { clearTimeout(timer); }
}

const SERVERS = {
    akatsuki: {
        label: 'Akatsuki',
        site: 'https://akatsuki.gg',
        profile: (id) => `https://akatsuki.gg/u/${id}`,
        async user(name) {
            const j = await getJSON(`https://akatsuki.gg/api/v1/users?name=${encodeURIComponent(name)}`);
            if (!j || j.code !== 200 || !j.id) return null;
            return { id: String(j.id), name: j.username, cc: String(j.country || '').toLowerCase() };
        },
        async userpage(u) {
            const j = await getJSON(`https://akatsuki.gg/api/v1/users/userpage?id=${encodeURIComponent(u.id)}`);
            return (j && j.userpage) || '';
        },
    },
    mamestagram: {
        label: 'Mamestagram',
        site: 'https://mamesosu.net',
        profile: (id) => `https://web.mamesosu.net/profile/${id}`,
        async user(name) {
            const j = await getJSON(`https://api.mamesosu.net/v1/get_player_info?scope=info&name=${encodeURIComponent(name)}`);
            const i = j && j.player && j.player.info;
            if (!i || !i.id) return null;
            return { id: String(i.id), name: i.name, cc: String(i.country || '').toLowerCase(), page: i.userpage_content || '' };
        },
        async userpage(u) {
            if (u.page != null) return u.page;
            const j = await getJSON(`https://api.mamesosu.net/v1/get_player_info?scope=info&id=${encodeURIComponent(u.id)}`);
            return (j && j.player && j.player.info && j.player.info.userpage_content) || '';
        },
    },
};

module.exports = { SERVERS };
