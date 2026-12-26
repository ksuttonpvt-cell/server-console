# Server Console

Runs and watches your Minecraft servers on your own Windows PC. Open it in a
browser on that PC or on your phone. It keeps your Discord up to date by itself.

Built with All the Mods 10 and FTB Evolution 2 in mind; works with other
NeoForge and Forge packs too. See [ROADMAP.md](ROADMAP.md) for what's coming.

## First time

1. Install **Node.js** (LTS) from https://nodejs.org. Nothing else needs installing.
2. Install the **Java** your packs need, from https://adoptium.net:
   Java 21 for All the Mods 10, Java 25 for FTB Evolution 2. Keep both.
3. Put this folder somewhere permanent, e.g. `C:\Server Console`.
4. Double-click **Start Server Console.bat**. Your browser opens at http://localhost:8765.
   - If Windows Firewall asks, tick **Private networks** and click Allow (needed for your phone).
5. Choose a password.
6. Click **Server already on this PC** and pick your server folder (the one with
   `startserver.bat`, `mods` and `server.properties`).
7. Check the settings and click **Save and open dashboard**.

**Only one program should start the server.** Close any old server window first,
and from now on start and stop servers from the console.

## Coming from the old dashboard + ServerCheck.ps1

1. Click **Stop** for each running server, then press **Ctrl+C** in the old dashboard window.
2. Copy everything from this folder **over** your old dashboard folder, then delete the old
   `Start Dashboard.bat`. **Keep the `data` folder**: it has your password, servers and backups.
3. **Retire ServerCheck.ps1:** close the "Server Watch" window. The console now does its job.
   Don't run both, or Discord gets every message twice.
4. In `shell:startup` (Win+R), replace old shortcuts (Start ATM10 Server, Start Dashboard)
   with one for **Start Server Console.bat**.
5. Open **Dashboard settings → Discord** and paste in the same two webhook URLs
   `ServerCheck.ps1` used (the `#server-status` one and the `#server-alerts` one), and the
   join address `bloom.playit.plus`. The console keeps editing the same status message
   ServerCheck.ps1 posted, if it can.
6. In each server's **Server settings**: daily restart time (e.g. 02:00), tick
   **Start this server when the console opens**, short pack name (e.g. ATM10).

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

FTB packs (FTB Evolution 2) get the version checks and alerts; updating them still means
running FTB's server installer for the new version in the server folder.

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
| `/updates` | everyone | Is a new modpack version out? |
| `/start`, `/stop`, `/restart` | admins | Start, stop (world saved first) or restart a server |
| `/backup` | admins | Back up the world now |
| `/say` | admins | Send a message to everyone in the game |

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
`lib/updater.js` (applying and rolling back pack updates), `lib/rcon.js`, `lib/runstate.js`.

Tests run the console against a pretend Minecraft server (`test/fakemc.js`) and a pretend
Discord (`test/mockdiscord.js`), no real Discord or Minecraft needed:
- `node test/integration.js` — status message, alerts, crash explanations, health
- `node test/bot.js` — slash commands, admin permissions, activity log
- `node test/backupcheck.js` — good, incomplete and corrupt backups, alerts, pruning
- `node test/selfrestart.js` — the console crashing and restarting, taking servers back, giving up
- `node test/rcon.js` — the RCON client
- `node test/updates.js` — version checks, update preview, applying, a failed update, rollback
- `node test/announce.js` — scheduled announcements
