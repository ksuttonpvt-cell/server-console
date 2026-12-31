# Changelog

## 2.7.0 — install Chunky and spark with one click

- **Install Chunky / Install spark:** when a server doesn't have them, the Pregenerate and Find
  lag cards offer to install them. The console picks the right build for the server's loader and
  Minecraft version from Modrinth, checks the download, saves it in the mods folder and offers
  to restart. Both are server-side only; players don't need them.
- The console remembers each server's Minecraft version from its last start.

## 2.6.0 — CPU priority

- **CPU priority** per server (Server settings): normal, above normal (recommended for big builds)
  or high. Windows gives the Minecraft server CPU time before other programs on the PC, so games
  or browsers don't slow its tick. Applies straight away, and again after restarts. It doesn't add
  cores: see `docs/research/Using more CPU cores in ATM10.md` for what does and doesn't help.

## 2.5.0 — pregenerate the world

- **Pregenerate the world** (Health & problems): generates the land around spawn ahead of time
  with Chunky (included in All the Mods packs), so exploring doesn't lag the server. Pick the
  size (1,000 to 20,000 blocks, with time and disk estimates) and the world (Overworld, Nether,
  End); watch live progress (percent, chunks, time left, speed); pause, continue or cancel.
- **Pauses by itself while players are online** (optional, on by default) and carries on when
  they've left; carries on after a restart; sleep mode waits until it's finished.
- Discord tells you when it's done (new alert type, on by default).

## 2.4.0 — scheduled wake-ups

- **While asleep, wake up every N hours** (Server settings → When nobody is playing): the
  server starts by itself and runs until nobody has been on for your sleep-mode minutes, then
  falls asleep again. Keeps farms, machines and crops going now and then. 0 = never.
- These scheduled wake-ups (and the sleep after them) don't post in Discord; they show in the
  activity log. If someone joins while it's awake, it's a normal wake-up again.

## 2.3.0 — in-game chat, Find lag fixed

- **In-game chat page** (💬 Chat in the side bar): what players say, with their faces, plus joins,
  leaves and [Server] messages, live. Type a message to send it to everyone in the game; it shows
  as **[Console]**.
- **Find lag returns the link reliably:** the console now also reads spark's own activity log
  (`config/spark/activity.json`), so the report link is found even when it isn't printed in the
  console, and links with color codes around them are recognised. If spark really sends nothing,
  the message shows spark's last words so the cause is clear.

## 2.2.2 — small fixes

- "Never check" for console updates now really doesn't contact GitHub (only **Check now** does).
- The "port already in use" message says to ignore the start window's "crashed 4 times" line,
  which isn't true in that case.

## 2.2.1 — updates install by themselves

- **Automatic updates are now the standard:** consoles that were on "Tell me" switch to
  automatic once (choosing "Tell me" again later is kept).
- **Checks GitHub every 30 minutes** (was every 6 hours) and **installs right away**, not only at
  night: your Minecraft servers keep running and players stay connected while it updates. Only a
  server started by a very old version (before 1.5.0) would need a restart; then it waits for the
  fallback time and an empty server.
- A broken update isn't retried every half hour.
- **If an older copy of the console is still running** (it holds the web page's port), the new
  one now says so plainly, with what to do, instead of quietly failing to start.

## 2.2.0 — find what's causing lag

- **Find lag** (Health & problems, and the button under Performance on every page): runs the
  **spark** profiler for 30 seconds to 5 minutes and gives you the link to its report, which
  shows which mods, machines or entities take the server's time. The link is also posted in your
  Discord alerts channel and the activity log. All the Mods packs include spark.
- **Automatic when it lags:** when the lag alert fires (TPS under 15 for a minute), a 60-second
  profile runs by itself and the report link follows the alert in Discord (at most once an hour;
  switch it off in Server settings).
- **`/lag` in Discord** for admins: runs a profile and answers with the report link.

## 2.1.0 — Discord control panel and smarter backups

Ideas from comparing other server panels and hosts (see `docs/research`).

- **Discord control panel:** type `/panel` in a channel and the bot posts a status message with
  **Start / Wake up, Restart, Stop and Back up** buttons that keeps itself up to date. Pick a role
  (Dashboard settings → Discord bot) whose members may press Start / Wake up, for example your
  Minecraft role; Stop, Restart and Back up are for admins. Every press goes in the activity log.
  The bot's invite link now also asks to post messages.
- **Skip backups when nobody played:** automatic and daily backups are skipped if the world
  hasn't changed since the last one. "Back up now" always backs up.
- **A second copy of each backup:** pick a folder on another drive, a NAS or a cloud-synced
  folder (Google Drive, OneDrive). Each copy is checked, and Discord tells you if copying fails.
- **Keep backups by count, age and type:** keep the newest N, optionally delete them after N days
  (the newest is always kept), and keep "before an update" backups separately so routine backups
  never push them out. (Before, before-update backups were never cleaned up at all.)
- **Share a log:** one click uploads the server log or the newest crash report to mclo.gs and
  gives you a link to send when asking for help. IP addresses and passwords are blanked out first.

## 2.0.0 — the new look

A new layout and real Minecraft artwork. Nothing about how your servers run has changed.

- **Three columns:** sections on the left (with item icons), the page in the middle, and a
  control panel on the right with Start / Stop / Restart, who's online (with their skin faces),
  speed, memory and CPU, and the quick actions. On a phone: sections, then Start / Stop, then
  the page.
- **Real artwork from your own game files:** vanilla textures and items are read from the
  Minecraft game installed on this PC (found automatically for CurseForge and the normal
  launcher, or set it in Dashboard settings → Game pictures); mod logos and items are read from
  each server's mods folder. They're only shown on this page, never copied or uploaded. Without
  the game file, simple icons are used.
- **Dirt-and-grass top bar, deepslate side bar, stone control panel**, and an Overview banner
  with items from your server's mods.
- **New Mods page:** every mod with its logo, version, author and a few of its items; search;
  switch mods off and on (moved here from Health & problems, where crash fixes still offer it).
- **Player faces** next to names: online now, Players, whitelist and sign-ups.
- **Dashboard settings** have a section list on the left.
- **Simpler:** quick actions and "say" live in the control panel on every page, not just the
  Overview; the server's folder path moved to a tooltip.

## 1.8.1 — bug fixes

- **Backups made while the server was running were empty on Windows and marked "damaged".**
  A running server locks `world/session.lock`; the backup tool couldn't read it and skipped the
  rest of the world folder. Lock files are now left out of backups (Minecraft recreates them),
  and any file that can't be read is reported instead of ignored. Backups made during the
  daily restart (server stopped) were not affected.
- **Backups now notice when the world has finished saving.** On a busy server (once the console
  log was full, which ATM10 reaches in minutes) every backup waited 30 seconds and went ahead
  without the confirmation.
- **A failed restore puts your world back** instead of leaving the server without one.
- **Less load on Windows:** memory and CPU readings use one PowerShell that stays open, instead
  of starting a new one every 8 seconds per server; readings never pile up.
- **No pings from the bot:** a Discord display name like "@everyone" in a sign-up is shown as
  text instead of pinging the whole server. Applies to every message the console sends.
- **Restart times just after midnight** (like 00:05) now get their 10 / 5 / 1 minute warnings.
- **Sleep mode:** the nightly backup still happens when the server fell asleep after people
  played; sleeping counts as available (not downtime) in the daily summary; removing a
  sleeping server frees its port; starting a server whose port another one sleeps on is refused
  with a clear message.
- **Files tab:** letters like é, ü and emoji in big files are no longer garbled when saving.
- **Sign-ups:** a removed player's Minecraft name can be signed up again by someone else.
- **The bot's invite link asks for Manage Roles**, so the player role works without extra setup.
- Expired logins are cleaned out of the settings file.

## 1.8.0 — public alerts channel, version in the top bar

- **Public alerts channel** (Dashboard settings → Discord → *Public alerts channel webhook*): a
  player-friendly feed with server up / stopped / down, daily restarts, sleeping and waking,
  and the daily summary. Crashes only say it went down (and whether it's restarting), without
  the details; the summary leaves out disk space and backups. Each kind can be switched off.
  Your admin alerts channel keeps everything.
- **The Server Console version is shown next to its name** at the top of every page, with a
  **🆕 Update ready** badge when a new version is waiting (click it to install).
- Saving only some Discord settings no longer switches off the alert ticks.
- Fixed: the **Live console** on the Overview tab grew with every line instead of staying a
  small box that scrolls.

## 1.7.0 — player role on approval

- **Give approved players a Discord role** (Dashboard settings → Discord bot → *Give approved
  players this role*): when a sign-up is approved (Discord buttons, the web page or automatic
  mode), the bot gives them that role, for example your Minecraft or Player role. When they're
  removed from every server's whitelist, the role is taken away and they can sign up again.
- If the bot isn't allowed to change roles, the player still gets in, and the reason (Manage
  Roles permission, role order) is shown and logged.

## 1.6.0 — sleep mode and idle memory saver

Both are per server, in **Server settings → When nobody is playing**, and off until you turn them on.

- **Sleep mode:** after a set time with nobody online (30 minutes by default), the server stops
  and the console answers on its port instead. Players still see it in their server list as
  "💤 Sleeping - join to wake it up"; trying to join starts it ("try again in about 4 minutes").
  If the whitelist is on, only whitelisted players can wake it. Discord is told when it sleeps
  and who woke it; `/start` and the **Wake up** button work too. It stays asleep through console
  restarts, and the daily restart just takes the backup while it sleeps.
- **Idle memory saver:** Java settings that let the server give unused memory back to Windows,
  plus, after a set time with nobody online (10 minutes by default), the console asks Java to
  free memory right away (needs a Java JDK; with only a JRE, Java does it slowly by itself).
  Back to normal the moment someone joins. Takes effect the next time the server starts.

## 1.5.0 — zero-downtime updates

- **Servers keep running when the console restarts.** Each Minecraft server now runs inside a
  small keeper program. When the console restarts (for an update, or even after a crash), your
  servers stay up and players stay connected; the console reconnects to them within seconds,
  with the recent log. Console updates no longer stop anything.
- **Page-only updates don't restart at all:** if an update only changes the web page or the
  docs, it's installed and open pages reload themselves.
- If the console gives up after crashing 4 times, it stops the servers cleanly instead of
  leaving them running with nothing watching them.
- Closing the console window or pressing Ctrl+C still stops your servers cleanly.
- Note: servers that were started by an older version are restarted once by this update.

## 1.4.0 — the console updates itself

- **Console updates from GitHub:** Dashboard settings → Console updates. The console checks
  GitHub every 6 hours and downloads **only the files that changed** (compared by their git
  hash). Choose: tell me (Discord notice + **Update now** button), install automatically at a
  set time when nobody is playing, or never.
- Safe: every file is checked against GitHub before anything is replaced; a broken update is
  refused; your settings, servers and backups (`data/`) are never touched; running servers are
  stopped cleanly (players get a 1-minute warning) and started again afterwards. **Undo the
  last console update** puts the old files back.
- **Console tab fits the window:** no more scrolling the page; the mouse wheel scrolls the log,
  which stays put while you read. **Jump to newest** takes you back to the bottom.
- Crash explanations: "file in use by another process" now says a second copy of the server is
  probably running, and how to find and stop it.

## 1.3.0 — daily summary, find servers in a folder

- **Daily summary in Discord**, each morning at a time you choose: for each server, who played
  and for how long, the peak and new players, uptime and crashes, daily restart, average and
  lowest TPS, lag spells, backups (and whether they checked out), disk space, pack version and
  updates. Green, yellow or red at a glance. **Post one now** in Dashboard settings, and
  **`/summary`** in Discord shows the numbers so far. The numbers survive a console restart.
- **Find servers in a folder:** Add server → point at the folder you keep your servers in
  (like `E:\MC Servers`), tick the ones found, name them, add them all at once.
- "FTB E2" is recognised as FTB Evolution 2 for update checks.

## 1.2.0 — whitelist and sign-ups from Discord

- **`/whitelist add / remove / list`** for admins: names are checked with Mojang (typos are
  caught, capitalisation fixed), on every server or one, whether the server is running or not.
- **Sign-ups:** players type **`/signup TheirMinecraftName`**. An admin approves or denies with
  buttons (`/whitelist requests` in Discord, or the console's Players tab), or sign-ups let
  people in automatically, or are off. Approved players are whitelisted on every server and
  get a DM with the join address. One Minecraft name per Discord member; an optional role
  can be required; denied players can ask again after a day.
- **Players tab:** the whitelist with add/remove, and sign-up requests with Approve/Deny.
- Discord alert for new sign-up requests; everything goes in the activity log.

## 1.1.0 — FTB pack updates

- **FTB packs update from the console** (FTB Evolution 2): **Download and prepare** builds the
  new version's server files from FTB's own file list, then the usual preview, **Update now**
  and **Roll back** apply. No FTB installer needed.
- Only changed files are downloaded: files the server already has with the same checksum
  are reused. Client-only mods and shader/resource packs are left out.
- Every downloaded file is checked against FTB's checksum; damaged downloads are retried,
  and an unsafe path in a file list stops the build.
- The console reads the pack's NeoForge version from the build, installs it on the first
  start, and picks the matching Java (25 for Minecraft 26).

## 1.0.0 — first release

Everything in one program: it replaces the older dashboard, ServerCheck.ps1 and the start files.

- **Runs your servers:** start, stop, restart, live console, players, files, settings;
  the right Java per pack; NeoForge installed automatically after pack updates; start with
  the console; restart after crashes; daily restart with warnings and a backup.
- **Discord:** a live status message per server, alerts (up, stopped, crashed with the reason,
  join/leave, backups, daily restart, lag, low disk, new versions), and a bot with `/status`,
  `/players`, `/updates`, and for admins `/start`, `/stop`, `/restart`, `/backup`, `/say`.
- **Crash explanations** in plain language, with one-click fixes for leftover mods.
- **Health page:** disk space, Java, playit.
- **Backups** that are checked after every save; damaged ones never push out good ones.
- **Pack updates:** new-version alerts, a preview, one-click update, and rollback.
- **Scheduled announcements** in game chat.
- **Activity log** of who did what, from the web page or Discord.
- **Self-restart** if the console itself crashes, taking back servers that kept running.
- **Installer** with shortcuts, start with Windows, and moving over the old dashboard's data.
