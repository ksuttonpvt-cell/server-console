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

## Phase 3: one-click pack updates
- Watch CurseForge and FTB for new pack versions; post "ATM10 8.9 is out" to Discord.
- Update assistant: backup, swap mods/config/kubejs/datapacks (old ones kept),
  merge `local`, find leftover mods, update the MOTD, install NeoForge.
- One-click rollback if the new version won't start.

## Phase 4: polish and any server
- Fabric, Forge, NeoForge and vanilla.
- Mods page: search, compare with the pack, enable/disable.
- Off-PC backup copies (OneDrive / Google Drive folder).
- Windows installer, tray icon, start with Windows.
