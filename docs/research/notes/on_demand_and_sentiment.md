# On-demand / free Minecraft hosts (Exaroton, Aternos) and community sentiment about panels

Research date: 2026-12. Most official support pages carry no visible date. Forum and community sources are often 1-4 years old, and they are flagged where that matters.

## Exaroton: credits model, auto-start, Discord bot, mobile app, API, modpacks, backups, players, software, sharing

### Takeaway
Exaroton is a pay-per-hour service built around "on only while someone is playing." The server starts when a player tries to join and stops after a timer once the last player leaves. Friends get delegated control through a Discord bot with role permissions, shared access, and shared credit pools. It also has a very complete REST and websocket API that covers console, tick time, RAM, backups, files and player lists. It is the closest model for a friends-server panel.

### Cited Findings
- **Billing:** Prepaid credits with no subscription. It costs 1 credit per GB of RAM per hour while the server is online (for example, 2 GB for 4 h = 8 credits). Offline storage costs up to 10 credits a month, with up to 10 GB per server. It is marketed as "Save up to 90% server costs." The free trial needs no payment method. — [exaroton.com](https://exaroton.com/)
- **Credit pools:** Friends can share the server's costs. — [exaroton.com](https://exaroton.com/)
- **Auto-start:** The server starts when a player joins, so nobody has to open the panel. It auto-stops after the last player leaves, "after a time you set." — [exaroton.com](https://exaroton.com/)
- **Auto-start details:** The "Start when any player joins" option is on the Options page. It works on Java Edition from 1.7.10 up, and Bedrock only on the latest version. Some modded clients may be incompatible, and support for a new MC release can take a few days. Banned players can never trigger a start. You can limit starting to whitelisted players or OPs. The in-game messages for a started or forbidden start can be customised with `{{username}}`/`{{address}}` placeholders. — [exaroton support: auto start](https://support.exaroton.com/hc/en-us/articles/15338752897181)
- **Discord bot:** Users link their Discord account in exaroton account settings, then run `/link <server>` to attach a server to a guild. `/embed <server>` posts a live status message whose buttons start, stop and restart the server. `/server-permissions add <server> <role> <permission>` lets a Discord role, even @everyone, start the server. There is also `/unlink` and `/help`. — [exaroton support: Discord bot](https://support.exaroton.com/hc/en-us/articles/360019687777-Using-the-exaroton-Discord-bot)
- **API (REST):** Base `https://api.exaroton.com/v1`, with a Bearer token from account settings. It covers:
  - servers: list, create, get and delete
  - start (optionally using your own credits), stop, restart, execute command, and extend the stop timer
  - logs, including upload to mclo.gs
  - RAM, MOTD and properties such as autostop and auto-update
  - player lists (whitelist, ops, banned)
  - file read, write and delete, and config files (read options, update them)
  - software install
  - backups: list, create, rename, delete and restore, plus auto-backup settings
  - custom domains, share access, credit pools, regions and transfer between regions
  
  — [exaroton developer docs](https://developers.exaroton.com/)
- **API (websocket):** `/servers/{id}/websocket` has these streams: status (subscribed by default), console (with up to 500 lines of backfill, and you can send commands), tick (average tick time, Java 1.16+), stats (memory), heap (more accurate Java RAM), and "management" (the Minecraft server management protocol). — [exaroton developer docs](https://developers.exaroton.com/)
- **Modpacks:** "500+ modpacks" with one-click install. — [exaroton.com](https://exaroton.com/)
  - Packs come from CurseForge, Modrinth, ATLauncher and the FTB App, installed in the server's "software" section.
  - "exaroton updates modpacks automatically."
  - Custom mixes are covered by a separate "Install Mods" guide.
  
  — [exaroton support: install modpacks](https://support.exaroton.com/hc/en-us/articles/4415404404625-Install-modpacks-Minecraft-Java-Edition)
- **Software and features:** The listed software includes Vanilla, Paper, Fabric, Forge, NeoForge, Bedrock Vanilla and "custom software." Other listed features are automatic backups, player management (kick, op, whitelist, ban) and "share access." — [exaroton.com](https://exaroton.com/)
- **Backups:** Users set the maximum number of automatic backups to keep, and the oldest automatic backup is deleted when the cap is hit. Backups can go to linked backup services, including cloud storage such as Google Drive. Services fill in the configured order, and once all of them are full, no new automatic backups are made. You can restore on the server's backups page. Backups from another server or an unlinked service are restored from the account backups page. — [exaroton support: backups](https://support.exaroton.com/hc/en-us/articles/360019857278-Creating-and-restoring-backups)
- **User sentiment (Trustpilot):**
  - Praise: "panel is actually very easy to use," affordable, and "performance is way better than aternos."
  - Complaints: no Asian datacenters, so there is lag for players in Asia. One group reported a server "stuck on starting" with no refund (a single anecdote).
  
  — [Trustpilot exaroton](https://au.trustpilot.com/review/exaroton.com)

### Inferences
- The best ideas to borrow are:
  - wake-on-join with a whitelist/OP gate and a custom "server is starting, rejoin in ~1 min" kick message
  - an idle auto-stop timer, plus an "extend stop timer" action
  - a Discord status embed with Start/Stop/Restart buttons and role-based permissions
  - live tick-time and RAM streams alongside the console
  - a one-click "upload log to mclo.gs" for crash help
  - backups with a retention cap that prunes the oldest automatically
- Exaroton treats the modpack as "server software." Swapping software or packs is therefore a first-class action, not a file-manager chore.

### Gaps
- I could not confirm an official exaroton mobile app. Store searches returned nothing, and the homepage does not mention one. The site appears to rely on a mobile-friendly web panel plus the Discord bot.
- The typical cold-start time for wake-on-join is not documented.
- Whether automatic modpack updates create a backup first, and how they handle breaking world changes, is not documented.
- API rate limits were not in the portion of the docs I read (the page was truncated at 100k characters).

## Aternos: queue, auto-shutdown, starting from Discord/app, friend access, modpacks/plugins, backups, limitations

### Takeaway
Aternos is free, and the cost shows up as friction. Starting means joining a capacity queue that can take minutes to hours at peak. You must click "Confirm" near the front of the queue or lose your place, and idle servers shut down quickly. Friends get granular permissions on the website. There is no official mobile app or Discord bot; staff declined to make an app. RAM, storage and modpack support are constrained.

### Cited Findings
- **Queue:**
  - When demand exceeds capacity, clicking Start puts you in a queue that shows your position and an estimated wait.
  - Pressing Stop leaves the queue and loses your position.
  - Near the front, a green **Confirm** button appears. If you don't confirm in time, you are removed and must start again.
  - After confirming, the server typically starts in a few minutes. Aternos points to exaroton as the queue-free paid option.
  
  — [Aternos support: queue](https://support.aternos.org/hc/en-us/articles/360026950812)
- **Wait times:** Forum users report waits from under a minute to several hours. A staff member called "30 minutes or more in the peak times" pretty good, and 2024 complaints mention up to 3 h. These are user reports, mostly older. — [Aternos board: waiting time](https://board.aternos.org/thread/10200-waiting-time-is-ridiculous/); [sikayetvar complaint](https://www.sikayetvar.com/en/aternos-us/aternos-server-queue-times-ruin-gameplay-experience)
- **Idle shutdown:** A user forum post says servers stop after about 10 minutes with no players, and another says custom idle-timeout settings get overridden. This is anecdotal and I found no official statement. — [Aternos board: shutdown timer](https://board.aternos.org/thread/42568-shutdown-timer/)
- **Friend access:** Friends need their own Aternos account and are added by Aternos username, not Minecraft name.
  - The permissions are Start, Stop/Restart, Console, Backups, Duplicate, Share access and Options. Start is needed to see the server page at all.
  - Options also allows editing permissions, so it effectively grants everything.
  - Aternos warns that friends' changes can't be undone.
  
  — [Aternos support: share access](https://support.aternos.org/hc/en-us/articles/360026950952-Share-access)
- **Mobile app:** Staff declined a mobile app suggestion, saying they would rather spend resources on the main website. This thread is old, so re-verify. — [Aternos board: mobile app suggestion](https://board.aternos.org/thread/10531-mobile-app-suggestion/)
- **Discord:** There is no official bot. Third-party bots exist (e.g. sleeyax/aternos-discord-bot), but that project was archived around 2023 and noted reports of account bans for automation. It recommended exaroton instead. — [GitHub sleeyax/aternos-discord-bot](https://github.com/sleeyax/aternos-discord-bot)
- **Modpacks:** Packs come from CurseForge, Modrinth, ATLauncher and the FTB App.
  - The server runs one modpack at a time, and you can't add, remove or configure individual mods inside it. Custom sets must go through manual mod install.
  - Aternos auto-updates modpacks.
  - Modded servers start much slower.
  - The install page says nothing about world data or backups.
  
  — [Aternos support: install modpacks](https://support.aternos.org/hc/en-us/articles/4409967265425-Install-modpacks)
- **Modpack testing:** Staff test packs only so far as they start and allow basic play, and they remove packs that don't work. — [Aternos board](https://board.aternos.org/thread/21122-suggestion-to-modded-servers/)
- **Storage:** 4 GB per server, and the server won't start once you hit it. — [Aternos support: max server size](https://support.aternos.org/hc/en-us/articles/360035144691)
- **Inactive servers:** Deleted after "several months" unused. Users with a linked email are warned several days ahead. — [Aternos support: server deletion](https://support.aternos.org/hc/en-us/articles/360030845111)
- **RAM:** Staff say more RAM isn't possible because the service is free. A "2 GB" figure is user-reported, not official. — [Aternos board: more RAM](https://board.aternos.org/thread/85281-plz-add-more-ram/)
- **Third-party view:** Free hosting "may suffer from lag and performance issues, especially with … complex mods." — [SaaSHub](https://www.saashub.com/compare-scalacube-vs-aternos)

### Inferences
- What players dislike about Aternos is waiting for a start they can't control. That includes having to babysit a Confirm button.
- A self-hosted friends panel can beat Aternos simply by starting instantly. It should also make "a friend can start it from their phone or Discord" frictionless.
- The Aternos permission model is a useful template: Start separate from Stop, then Console, Backups and Options. So is its pitfall: the Options permission quietly grants everything. A good panel should keep "can start" separate from "can change settings" and avoid privilege-escalation paths.
- The silence on backups before a modpack update is a common gap for both hosts. An automatic pre-update snapshot would be a differentiator.

### Gaps
- I could not reach the official Aternos FAQ (HTTP 403), so the idle-shutdown timing and current free RAM are unconfirmed.
- The Aternos backup feature details (automatic vs manual, retention, restore UX) were not retrieved.
- I found no 2025-2026 changes to Aternos policy in the sources I could reach.

## Across panels: most-requested features and top frustrations (friend-group and modded focus)

### Takeaway
The clearest documented wishes are about backups: scheduled backups at a chosen time, automatic purge/retention, backup tasks that block until finished before the next step, upload/restore of custom backups, and browsable or versioned backups. Next come file-management quality of life, software/Java selection, and modded-specific tools: Spark for lag diagnosis, Chunky for pregeneration, a Discord chat bridge and a web map. I found thin direct evidence for "mobile access" and "notifications" wishes beyond vendor marketing.

### Cited Findings
- **Pterodactyl backup requests:**
  - Make backup tasks in schedules "blocking," so later commands wait (#4796).
  - Wait for the previous task or a server state, e.g. stop, back up, restart (#2872).
  - Scheduled backups should replace old ones instead of hitting the limit (#2683).
  - Auto-purge backups older than N days (#3228).
  - Daily backup at a chosen time such as 3 AM (#1291).
  - Upload custom backups to S3 and restore from the panel (#3402).
  - The original backup system request asked for quotas, offsite storage (B2/S3/GCS), scheduling and in-panel restore (#114).
  
  — [#4796](https://github.com/pterodactyl/panel/issues/4796), [#2872](https://github.com/pterodactyl/panel/issues/2872), [#2683](https://github.com/pterodactyl/panel/issues/2683), [#3228](https://github.com/pterodactyl/panel/issues/3228), [#1291](https://github.com/Pterodactyl/Panel/issues/1291), [#3402](https://github.com/pterodactyl/panel/issues/3402), [#114](https://github.com/Pterodactyl/Panel/issues/114)
- **Admincraft feedback thread on Pterodactyl, AMP and Multicraft:** The thread asked what is slow or missing. The page I could reach showed only the original post, not the replies. The search summary of the replies listed SFTP, a file manager with a trash bin, a server software selector, a custom Java image selector, drag-and-drop folders, Git-based versioning, better server sorting, bulk log cleanup sorted by size, and versioned or browsable backups. This is a secondhand summary and about two years old. — [Answeroverflow mirror of Admincraft thread](https://www.answeroverflow.com/m/1265405580541956188)
- **Modded lag and crash diagnosis:** Spark is the standard profiler and is used to diagnose memory crashes on small modded servers. Chunky is recommended for pregeneration, together with the world border. Caveat: pregeneration lags the server while it runs and grows the world file. Paper and Spigot plugins can't be used on modded servers. This Admincraft thread is around 3 years old. — [Answeroverflow Admincraft OOM thread](https://www.answeroverflow.com/m/1129705961704144987)
- **Discord chat bridge on modded servers:** Needs a loader-specific mod. For example, Tellurium Chat Bridge (Fabric) relays chat and also exposes TPS/MSPT through Discord commands, whereas "Bridge" requires Paper/Spigot. — [TelluriumChatBridge](https://github.com/TelluriumMC/TelluriumChatBridge); [JcbSm/Bridge](https://github.com/JcbSm/Bridge)
- **Web map:** BlueMap renders 3D world models in a web viewer. — [Sportskeeda server-side mods](https://sportskeeda.com/minecraft/best-minecraft-server-side-mods)
- **Vendor-advertised panel features:** Email notification when the server goes offline and 2FA (NeManager). Backup create/restore and real-time network settings in a mobile hosting app (Vex Hosting). This is marketing, not user demand. — [NeMa GitHub](https://github.com/TunkDesign/NeMa); [Vex Hosting app](https://apps.apple.com/us/app/-/id6701985714)
- **Modpack auto-updates:** Both Exaroton and Aternos auto-update installed modpacks and require clients to match the version. Neither article mentions protecting the world before an update. — [exaroton](https://support.exaroton.com/hc/en-us/articles/4415404404625-Install-modpacks-Minecraft-Java-Edition); [Aternos](https://support.aternos.org/hc/en-us/articles/4409967265425-Install-modpacks)
- **Modpack updates outside the panel:** CurseForge's own guidance on updating a pack says custom changes get overwritten unless you update into a new profile. — [CurseForge support](https://support.curseforge.com/support/solutions/articles/9000206622)

### Inferences
These are synthesis for a self-hosted friends/modded panel, not sourced facts.
- **Backups:**
  - Scheduled backups with a time picker and retention or auto-purge.
  - A "stop, back up, start" sequence that blocks properly.
  - An automatic backup before any modpack, software or version change, with a one-click rollback.
  - Integrity verification of backup archives, which is relevant to the user's "backup damaged" report.
  - Browsable backups, so you can restore one file or folder.
- **Friend control:**
  - Wake-on-join, idle auto-stop, and a Discord embed with Start/Stop buttons and role gating.
  - A clear "who started/stopped it" activity log.
- **Lag and crash understanding:**
  - A live TPS/MSPT and RAM graph next to the console.
  - One-click Spark profile.
  - "Upload crash log to mclo.gs" or a plain-language crash summary that points to the culprit mod.
- **Modded extras:**
  - A Chunky pregen button with progress shown.
  - Optional BlueMap link.
  - Discord chat bridge status.
  - Join/leave notifications.
- **Version check:** Players must match the modpack version. A panel could show the current pack name, version and download link so friends can fix version-mismatch kicks themselves.

### Gaps
- I could not retrieve primary Reddit threads (r/admincraft, r/feedthebeast) directly. The community-wish evidence leans on GitHub issues and Admincraft Discord mirrors, not Reddit.
- I found no sourced data on how popular playtime stats, achievements, scheduled restarts or mobile push notifications are as requests. Those remain plausible but unverified.
- I found no direct sourced complaints about "modpack update broke my world," though it is widely discussed anecdotally. The closest evidence is that neither host's docs mention backups around auto-updates.
