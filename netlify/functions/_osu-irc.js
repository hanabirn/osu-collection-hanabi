/* osu! private messages through Bancho's IRC (irc.ppy.sh:6667), for the event's winners (event-draw.js).
   No always-on bot is needed (owner 2026-12-14: no machine runs 24 h): the worker opens one TCP connection
   (Cloudflare's connect(), cloudflare:sockets; Node's net when run locally), logs in, sends, and quits.
   The account and its IRC password (osu! settings > Legacy API > IRC) are the secrets OSU_IRC_USERNAME and
   OSU_IRC_PASSWORD. An offline player gets the message when they next log in. A line stays well under IRC's
   512 bytes, so each message is sent as separate lines.
   sendOsuMessages([{ to, text: string | string[] }]) -> { sent: [bool per item], error? } */
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

async function openSocket(host, port) {
    try {
        const { connect } = await import('cloudflare:sockets');
        const sock = connect({ hostname: host, port });
        const writer = sock.writable.getWriter();
        const reader = sock.readable.getReader();
        return {
            write: (s) => writer.write(new TextEncoder().encode(s)),
            read: async () => { const r = await reader.read(); return r.done ? null : new TextDecoder().decode(r.value); },
            close: () => { try { sock.close(); } catch { /* closed */ } },
        };
    } catch {
        // local run (node): the same with net
        const net = require('net');
        const sock = net.connect(port, host);
        const queue = []; let wake = null, ended = false;
        sock.on('data', (b) => { queue.push(b.toString('utf8')); if (wake) wake(); });
        sock.on('close', () => { ended = true; if (wake) wake(); });
        sock.on('error', () => { ended = true; if (wake) wake(); });
        return {
            write: (s) => new Promise((r) => sock.write(s, r)),
            read: async () => { while (!queue.length && !ended) await new Promise((r) => { wake = r; }); wake = null; return queue.length ? queue.shift() : null; },
            close: () => sock.destroy(),
        };
    }
}

async function sendOsuMessages(list) {
    const user = process.env.OSU_IRC_USERNAME, pass = process.env.OSU_IRC_PASSWORD;
    const none = { sent: list.map(() => false) };
    if (!list.length) return none;
    if (!user || !pass) return { ...none, error: 'OSU_IRC_USERNAME / OSU_IRC_PASSWORD are not set' };
    const nickOf = (name) => String(name).replace(/ /g, '_');
    let sock;
    try {
        sock = await openSocket('irc.ppy.sh', 6667);
        let buf = '', welcomed = false, failed = null;
        const noSuch = new Set();
        // read lines in the background: answer PING, note the login result and unknown nicks (401)
        const pump = (async () => {
            for (;;) {
                const chunk = await sock.read();
                // a wrong account or IRC password: Bancho shows a notice and closes, with no 464
                if (chunk == null) { if (!welcomed) failed = failed || 'Bancho refused the login (check OSU_IRC_USERNAME / OSU_IRC_PASSWORD)'; break; }
                buf += chunk;
                let i;
                while ((i = buf.indexOf('\n')) >= 0) {
                    const line = buf.slice(0, i).replace(/\r$/, ''); buf = buf.slice(i + 1);
                    if (line.startsWith('PING')) await sock.write(`PONG${line.slice(4)}\r\n`);
                    const code = line.split(' ')[1];
                    if (code === '001') welcomed = true;
                    if (code === '464') failed = 'bad IRC password';
                    if (code === '401') noSuch.add((line.split(' ')[3] || '').toLowerCase());
                }
            }
        })();
        await sock.write(`PASS ${pass}\r\nNICK ${nickOf(user)}\r\nUSER ${nickOf(user)} 0 * :${nickOf(user)}\r\n`);
        for (let t = 0; t < 150 && !welcomed && !failed; t++) await sleep(100);
        if (!welcomed) { sock.close(); return { ...none, error: failed || 'Bancho did not answer' }; }
        for (const m of list) {
            for (const line of [].concat(m.text)) {
                await sock.write(`PRIVMSG ${nickOf(m.to)} :${String(line).replace(/[\r\n]+/g, ' ').slice(0, 400)}\r\n`);
                await sleep(1200); // Bancho's limit for normal accounts is about one message a second
            }
        }
        await sleep(2000); // a 401 (no such user) comes back within a moment
        await sock.write('QUIT :bye\r\n');
        await sleep(300);
        sock.close();
        pump.catch(() => {});
        // Bancho answers 401 (no such nick) for a player who is offline, yet the message still reaches them when they
        // log in (owner checked 2026-12-18: all three taiko group A players got it): so a 401 is not a failure, only noted
        return { sent: list.map(() => true), offline: list.map((m) => noSuch.has(nickOf(m.to).toLowerCase())) };
    } catch (err) {
        if (sock) sock.close();
        return { ...none, error: String(err && err.message || err) };
    }
}

module.exports = { sendOsuMessages };
