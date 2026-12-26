# Server Console roadmap

One program on your Windows PC that runs and watches your Minecraft servers,
controlled from a browser (PC or phone) and from Discord.

## Phase 1: one app instead of three ✅
- Live Discord status message per server that edits itself (replaces ServerCheck.ps1),
  reusing the message ServerCheck.ps1 already posted.
- Discord alerts: up, stopped, crashed (with the reason), join/leave, backup, daily restart, lag, low disk.
- Crash reader: explains crash reports and loading errors in plain language with a fix,
  and a one-click "Disable mod" for leftover mods (moved to `mods-disabled`, can be undone).
- Health & problems page: disk space, Java needed vs installed, playit running.
- Right Java per pack, NeoForge auto-install after pack updates, start with the console,
  daily restart with backup while the server is off, port clash protection.

## Phase 2: control from Discord ✅
- A Discord bot (built on Node's own WebSocket, no packages): `/status`, `/players`,
  `/start`, `/stop`, `/restart`, `/backup`, `/say`. (`/update check` comes with phase 3.)
- Control commands only for an admin role you choose; everyone else gets status.
- Activity log: who did what, from the web or Discord.

## Extras ✅
- Backup checking: every backup is read back and checked for `level.dat` and the map;
  damaged backups are flagged in Discord and never push out a good one.
- Self-restart: the console starts itself again after a crash, takes back servers that
  kept running (stopping them through RCON when possible), and gives up after 4 crashes
  in 10 minutes.
- Scheduled announcements in game chat, only while players are online.

## Phase 3: one-click pack updates ✅
- Watch CurseForge (no key needed) and FTB for new pack versions; Discord alert and `/updates`.
- Update assistant: preview first, then backup (checked), swap mods/config/kubejs/datapacks
  (old ones kept), merge `local`, keep your own mods, update the MOTD, install NeoForge.
- Automatic download of CurseForge server files with an optional API key.
- One-click rollback, optionally with the world from just before the update.

## Phase 3b: FTB updates ✅
- FTB packs (FTB Evolution 2) update from the console too: the server files are built from
  FTB's file list, reusing unchanged files and checking every checksum. No installer needed.

## Phase 4: polish and any server
- Fabric, Forge, NeoForge and vanilla.
- Mods page: search, compare with the pack, enable/disable.
- Off-PC backup copies (OneDrive / Google Drive folder).
- Windows installer, tray icon, start with Windows.
