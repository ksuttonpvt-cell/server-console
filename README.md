# Server Console

Runs and watches your Minecraft servers on your own Windows PC. Open it in a
browser on that PC or on your phone. It keeps your Discord up to date by itself.

Built with All the Mods 10 and FTB Evolution 2 in mind; works with other
NeoForge and Forge packs too. See [ROADMAP.md](ROADMAP.md) for what's coming.

## Install

1. Download the newest **Server-Console-x.y.z.zip** from this repository's **Releases** page and extract it.
2. Double-click **Install Server Console.bat**. It checks Node.js, installs to
   `C:\Server Console`, makes Desktop / Start menu / start-with-Windows shortcuts, and can
   bring over the older dashboard's settings.
3. Follow **[SETUP.md](SETUP.md)**: password, adding your servers, RCON, Discord, phone access.

Updating: run the installer from a newer zip; your settings and backups are kept.
See [CHANGELOG.md](CHANGELOG.md) for what changed.

## What it does

- **Start / Stop / Restart** with a live console. Stopping saves the world properly.
- **Live stats** for the last hour: players, TPS (server speed), memory and CPU.
- **Players:** op, kick, ban and whitelist with one click.
- **Backups:** back up now, every few hours, and during the daily restart while the
  server is off. Download or restore a backup. Stored in `data\backups`.
- **Every backup is checked** right after it's made: the console reads the whole backup
  back and makes sure the world's key files (`level.dat` and the map's region files) are
  in it. Discord says **✅ Checked**, or sends a red **Backup is damaged** alert. A
  damaged backup never pushes a good one out; it's deleted once a newer good backup
  exists. Older backups get a **Check** button on the Backups tab. Restoring a damaged
  backup asks you twice.
- **Health & problems:** when the server crashes, it explains why in plain language and
  how to fix it, e.g. "polyeng needs polymorph, which isn't installed", with a
  **Disable** button for leftover mods (moved to `mods-disabled`; you can enable them again).
  Also shows free disk space, which Java the pack needs, and whether playit is running.
- **Files:** browse and edit configs, `server.properties` and logs. The old version is kept as `.bak`.
- **Server settings:** memory, game settings, all of `server.properties`, restart after a
  crash, daily restart with warnings, start with the console.
- **Minecraft look with real artwork:** item icons, block textures, player faces and a Mods page
  with each mod's logo, read from the game files on your PC (`lib/art.js`). Nothing is copied
  or uploaded.
- **Updates itself** from GitHub (Dashboard settings → Console updates), downloading only the
  files that changed. Tell-me or automatic mode, with Undo. **Zero downtime:** servers run in a
  small keeper program (`lib/host.js`) and keep running while the console restarts.
- **Sleep mode and idle memory saver** (Server settings → When nobody is playing): stop an empty
  server and wake it when someone tries to join, and give unused memory back while it's empty.
- **Daily summary** in Discord, every morning (Dashboard settings → Daily summary): for each
  server, who played and for how long, the peak and new players, uptime and crashes,
  average and lowest TPS, backups, disk space and pack version. `/summary` shows it so far.
- **Announcements:** messages posted in game chat on a timer (your Discord link, the
  restart time, how to claim land), only while someone is online. Server settings →
  Announcements; each has its own timer, an on/off switch and **Send now**.
- **Right Java automatically** and **NeoForge installed automatically** after a pack update.
- **Add server:** add another server folder, or import a server pack zip.

## Pack updates (Updates tab)

The console checks for new versions of your modpack every 6 hours and tells Discord
("New version: ATM10 8.9"). It guesses the pack from the server's name; check it under
**Updates → This pack** (CurseForge `all-the-mods-10`, or FTB pack `135` for FTB Evolution 2).

To update a CurseForge pack like All the Mods 10:
1. **Get the server files.** With a free CurseForge API key (Dashboard settings), click
   **Download and prepare**. Without one, download `ServerFiles-x.y.zip` from the pack's
   CurseForge page (Additional Files) and **choose** or **upload** it on the Updates tab.
2. **Check the preview.** Nothing has changed yet. It shows which folders are replaced,
   new / updated / removed mods, and the NeoForge change. Tick any mods **you added
   yourself** (like Chunky) to keep them; the console remembers your choice.
3. **Click Update now.** The console warns players and stops the server, makes a
   **checked backup**, swaps in `mods`, `config`, `kubejs`, `datapacks` and the rest,
   merges `local`, copies the new `startserver.bat`, updates the version in the MOTD, and
   starts the server (installing the new NeoForge on the way). Your `server.properties`,
   memory settings, whitelist, ops and world are never replaced.
4. **If it doesn't start,** Discord says why, and **Roll back** puts the old pack back,
   optionally with the world from just before the update.

The old pack is kept in the server's `.console-update` folder for the last 2 updates.
Discord: `/updates` tells anyone whether a new version is out.

**FTB packs** (FTB Evolution 2) update the same way, with no installer and no zip: click
**Download and prepare** and the console builds the new version's server files from FTB's
own file list. Files the server already has are reused, so only what changed is
downloaded; client-only mods and shader packs are left out, and every file's checksum is
checked. The new NeoForge version is installed on the first start.

## Discord

Set up under **Dashboard settings → Discord**, using webhooks (Discord: Edit Channel →
Integrations → Webhooks → New Webhook → Copy Webhook URL):

- **Live status:** one message per server that updates itself every minute: online or
  offline, players and names, TPS, modpack and Minecraft version, PC memory and CPU.
  Turns yellow while starting, restarting or lagging, and red with the reason when it crashes.
- **Alerts** (tick the ones you want): server up, stopped, crashed with the reason,
  player joined/left, backup saved, daily restart, lag (TPS low for a minute), low disk space.

Keep webhook URLs private: anyone with one can post in that channel.

### Discord bot (commands)

Add a bot under **Dashboard settings → Discord bot** to use slash commands in your Discord:

| Command | Who can use it | What it does |
|---|---|---|
| `/status` | everyone | The live status card for each server |
| `/players` | everyone | Who's online |
| `/summary` | everyone | Today's numbers so far (players, uptime, TPS, backups) |
| `/updates` | everyone | Is a new modpack version out? |
| `/start`, `/stop`, `/restart` | admins | Start, stop (world saved first) or restart a server |
| `/backup` | admins | Back up the world now |
| `/say` | admins | Send a message to everyone in the game |
| `/whitelist add/remove/list` | admins | Manage who can join, on every server or one |
| `/whitelist requests` | admins | Sign-up requests, with Approve / Deny buttons |
| `/signup` | everyone | Ask to play: give your Minecraft name |

**Sign-ups:** players type `/signup TheirMinecraftName`. The name is checked with Mojang,
then an admin approves it (Discord buttons, or the **Players** tab on the console), or
it's let in automatically, depending on **Dashboard settings → Discord bot → Sign-ups**.
Approved players are added to the whitelist of every server, get a DM with the join
address, and (optionally) a Discord role such as Player. One Minecraft name per Discord member; an optional role can be required.

"Admins" are people with the admin role you pick in the console, plus anyone who is an
administrator of your Discord server. Others get a private "only server admins" reply.

Setup (about 5 minutes; the steps are also on the settings page):
1. Go to https://discord.com/developers/applications → **New Application**, e.g. "Server Console".
2. **Bot** → **Reset Token** → copy it, paste it into the console, Save. No privileged intents are needed.
3. When it shows **Online**, click **Add the bot to your Discord server**.
4. Optional admin role: Discord **User Settings → Advanced → Developer Mode** on, then
   **Server Settings → Roles** → right-click the role → **Copy Role ID** → paste into the console.

The bot needs **Node.js 22 or newer** (the current LTS is fine). The token stays in
`data\config.json` on your PC; never share it.

### Activity log

**Dashboard settings → Activity** shows who started, stopped, backed up or changed what,
from the web page or from Discord.

## Using it from your phone

- **At home:** open the Wi-Fi address shown in Dashboard settings, e.g. `http://192.168.1.20:8765`.
- **Anywhere:** install **Tailscale** (free) on the PC and your phone, signed in to the same
  account. Then open the Tailscale address shown in Dashboard settings.
- **Don't** port-forward the console on your router.
- Tip: in your phone's browser, use "Add to Home Screen" for an app icon.

## If the Server Console itself crashes

**Start Server Console.bat** starts it again by itself after 10 seconds:
- A Minecraft server keeps running when the console crashes, but the console can't
  control that copy any more. The restarted console stops it and starts it again under
  its control. With **RCON turned on** in `server.properties` (`enable-rcon=true` and an
  `rcon.password`), that stop saves the world properly; without RCON it has to be forced
  closed, and the last few minutes may not be saved.
- Discord gets a **Server Console restarted after a crash** alert with the error.
- If it crashes **4 times in 10 minutes**, it stops trying, tells Discord, and leaves
  the servers off. The error is in `data\console-crash.log`.

## Stopping

- Click **Stop** in the console first, then close the window.
- Or press Ctrl+C in the window: it stops servers safely before exiting.
- Closing the window with the X can close the server without saving.

## Troubleshooting

- **"Java not found" / wrong Java:** install the Java the Health page asks for, or set the
  Java path under Server settings → Advanced.
- **Server won't start automatically:** under Server settings → Advanced, set
  *Custom start command* to `startserver.bat`.
- **Forgot your password:** close the console, open `data\config.json` in Notepad, delete the
  `"auth"` section, save, and start again.

## For developers

No packages: `node server.js` runs it. `lib/discord.js` (webhooks and messages),
`lib/bot.js` (Discord bot over Node's built-in WebSocket), `lib/crash.js` (crash
explanations), `lib/health.js` (disk, Java, playit), `lib/activity.js` (activity log),
`lib/backupcheck.js` (checks each backup), `lib/packs.js` (new versions, downloads),
`lib/updater.js` (applying and rolling back pack updates), `lib/ftb.js` (building FTB versions), `lib/whitelist.js` (whitelist and sign-ups), `lib/stats.js` (daily summary), `lib/selfupdate.js` (updating the console itself), `lib/sleeper.js` (sleep mode), `lib/rcon.js`, `lib/runstate.js`.

Tests run the console against a pretend Minecraft server (`test/fakemc.js`) and a pretend
Discord (`test/mockdiscord.js`), no real Discord or Minecraft needed:
- `node test/integration.js` — status message, alerts, crash explanations, health
- `node test/bot.js` — slash commands, admin permissions, activity log
- `node test/backupcheck.js` — good, incomplete and corrupt backups, alerts, pruning
- `node test/selfrestart.js` — the console crashing and restarting, taking servers back, giving up
- `node test/rcon.js` — the RCON client
- `node test/updates.js` — version checks, update preview, applying, a failed update, rollback
- `node test/announce.js` — scheduled announcements
- `node test/ftb.js` — building FTB pack versions from FTB's file list, the FTB update and rollback
- `node test/whitelist.js` — /whitelist, /signup with approve buttons and DMs, sign-up modes
- `node test/summary.js` — the daily summary's numbers, a console restart, the automatic post
- `node test/scan.js` — finding servers in a folder
- `node test/sleep.js` — sleep mode (with a small Minecraft client) and the idle memory saver
- `node test/selfrestart-legacy.js` — the same, for servers started without a keeper
- `node test/selfupdate.js` — the console updating itself from a pretend GitHub, Undo, bad downloads

## Version numbers

Versions look like **1.8.0**:

- **First number**: big releases (major changes).
- **Second number**: smaller updates with new features (up to 99).
- **Third number**: bug fixes only.

The running version is shown next to "Server Console" at the top of every page, and the
changes in each version are in [CHANGELOG.md](CHANGELOG.md).

## License

MIT, see [LICENSE](LICENSE). Free to use, change and share, with no warranty.
