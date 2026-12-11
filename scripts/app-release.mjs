/* Publish a new version of the Hanabi desktop app (owner approves every release first):
     1. cd desktop && bump "version" in package.json, npm run dist
     2. write desktop/release-notes/<version>.md: Chinese, then a line "---", then English
     3. node scripts/app-release.mjs            (add --dry to only show what would happen)
   It makes the GitHub release v<version> with the installer, its blockmap and latest.yml (electron-updater in
   the installed apps finds it there), then the Discord bot posts the notes in "Have Fun !" #my-website-update-inform
   (owner 2026-12-11: that channel only, not #announcement). The bot token comes from .env. */
import fs from 'node:fs';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const ROOT = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const DRY = process.argv.includes('--dry');
const REPO = 'hanabirn/osu-collection-hanabi';
const GUILD = 'Have Fun !', CHANNEL = 'my-website-update-inform';
const version = JSON.parse(fs.readFileSync(path.join(ROOT, 'desktop/package.json'), 'utf8')).version;
const out = path.join(ROOT, 'desktop/dist-app');
const files = ['Hanabi-Setup.exe', 'Hanabi-Setup.exe.blockmap', 'latest.yml'].map((f) => path.join(out, f));
const notesFile = path.join(ROOT, `desktop/release-notes/${version}.md`);

const fail = (msg) => { console.error(msg); process.exit(1); };
for (const f of files) if (!fs.existsSync(f)) fail(`missing ${path.relative(ROOT, f)}: run npm run dist in desktop/ first`);
const built = /version:\s*(\S+)/.exec(fs.readFileSync(files[2], 'utf8'));
if (!built || built[1] !== version) fail(`latest.yml is for ${built && built[1]}, package.json says ${version}: build again`);
if (!fs.existsSync(notesFile)) fail(`write ${path.relative(ROOT, notesFile)} first (Chinese, a line "---", English)`);
const [zh, en = ''] = fs.readFileSync(notesFile, 'utf8').split(/^---\s*$/m).map((s) => s.trim());

const env = Object.fromEntries(fs.readFileSync(path.join(ROOT, '.env'), 'utf8').split(/\r?\n/)
    .map((l) => l.match(/^([A-Z_]+)=(.*)$/)).filter(Boolean).map((m) => [m[1], m[2].replace(/^["']|["']$/g, '')]));
const H = { Authorization: `Bot ${env.DISCORD_BOT_TOKEN}`, 'User-Agent': 'DiscordBot (hanabi, 1)', 'Content-Type': 'application/json' };
const api = async (p, init) => { const r = await fetch(`https://discord.com/api/v10${p}`, { headers: H, ...init }); if (!r.ok) fail(`Discord ${p}: ${r.status} ${await r.text()}`); return r.json(); };

console.log(`Hanabi App v${version}: ${files.map((f) => path.basename(f)).join(', ')}`);
if (DRY) { console.log('--- 中文 ---\n' + zh + '\n--- English ---\n' + en); process.exit(0); }

// 1. the GitHub release
execFileSync('gh', ['release', 'create', `v${version}`, ...files, '--repo', REPO, '--target', 'main', '--title', `Hanabi App v${version}`, '--notes-file', notesFile], { stdio: 'inherit' });

// 2. the bot's post
const page = `https://github.com/${REPO}/releases/tag/v${version}`;
const dl = `https://github.com/${REPO}/releases/latest/download/Hanabi-Setup.exe`;
const cut = (s) => (s.length > 3800 ? s.slice(0, 3800) + '…' : s);
const guild = (await api('/users/@me/guilds')).find((g) => g.name === GUILD) || fail(`the bot is not in ${GUILD}`);
const channel = (await api(`/guilds/${guild.id}/channels`)).find((c) => c.name === CHANNEL) || fail(`no #${CHANNEL}`);
const embeds = [
    { title: `🎆 Hanabi 桌面 App v${version}`, url: page, color: 0xff66aa, thumbnail: { url: 'https://osu.hanabirn.xyz/assets/icons/icon-192.png' },
        description: cut(`${zh}\n\n⬇ **[下載 Hanabi-Setup.exe](${dl})**　已經安裝的會自動更新（關掉 App 時安裝）。`) },
];
if (en) embeds.push({ title: `🎆 Hanabi desktop app v${version}`, color: 0xff66aa, footer: { text: 'Hanabi · osu.hanabirn.xyz' },
    description: cut(`${en}\n\n⬇ **[Download Hanabi-Setup.exe](${dl})**  Installed apps update by themselves (when the app closes).`) });
await api(`/channels/${channel.id}/messages`, { method: 'POST', body: JSON.stringify({ embeds }) });
console.log(`posted in #${CHANNEL}`);
