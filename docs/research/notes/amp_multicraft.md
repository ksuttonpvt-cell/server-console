# AMP (CubeCoders) and Multicraft: Feature Inventory (as of Dec 2026)

## Minecraft-specific features (modpacks, plugin/mod browsers, server types, Java)

### Takeaway
AMP has the stronger Minecraft tooling as of 2026. A unified "Store" (added Feb 2026) browses Modrinth, CurseForge, Paper Hangar and SpiGet for mods, plugins and modpacks, with automatic game and loader detection. AMP also supports Vanilla, Paper, Forge, NeoForge, Fabric, Sponge, Velocity and Bedrock, and corrected per-modloader Java selection in mid-2026. Multicraft offers JAR selection, a basic plugin manager and a config editor; its own pages list no modpack installer.

### Cited Findings
- **AMP Store:** AMP 2.7.0 "Deimos" (26 Feb 2026) added a Store plugin for mods, plugins and modpacks. Its sources are Modrinth, CurseForge, Steam Workshop, Paper Hangar, SpiGet and AMP Themes. In 2.7.2 (31 Mar 2026) the Store gained automatic game and loader detection and a "Clear Cache & Data" button — [AMP 2.7 release notes](https://discourse.cubecoders.com/t/amp-deimos-2-7-0-release-notes/38578)
- **AMP 2.7 Minecraft changes:**
  - Paper and Velocity sources were updated, and Paper now grabs the latest build and defaults to the latest version.
  - A "Set as startup Jar" action was added.
  - Forge/NeoForge startup crashes on slow version fetches were fixed.
  - Schedule triggers for Goals/Challenges were added.
  - Sleep mode was fixed for Forge/NeoForge (Apr 2026).
  — [AMP 2.7 release notes](https://discourse.cubecoders.com/t/amp-deimos-2-7-0-release-notes/38578)
- **AMP 2.8.0 Minecraft changes (22 Jun 2026):**
  - Java version selection on startup was corrected, with support for multiple modloaders.
  - 2.8.0.10 (15 Oct 2026) fetches version lists only for the selected server type, at most hourly, with a refresh button. It also fixed Sponge on modern versions and added retries for Forge/NeoForge version fetches.
  - Join/leave tracking improved for renamed players.
  - New Minecraft instances default to "Backup While Running."
  - 2.8.0.6 added many missing server settings.
  — [AMP 2.8 release notes](https://discourse.cubecoders.com/t/amp-proteus-2-8-0-release-notes/40953)
- **AMP config-drift detection:** AMP 2.6.4.2 (2 Dec 2025) detects manual edits to config files it manages, warns, and can import the changes. This is currently Minecraft-only — [AMP 2.6.4 notes](https://discourse.cubecoders.com/t/amp-phobos-2-6-4-release-notes/35690)
- **AMP Minecraft workflow per a host's guide (vendor-adjacent source):**
  - Server types: Vanilla, Paper, Forge and Fabric, with the jar downloaded automatically on first start. A Bedrock type also exists.
  - Plugin manager for Spigot/Paper and a mod manager for Forge/Fabric.
  - A server.properties form editor, whitelist/ban/OP management, world upload and switching, and a live console.
  - Java/JVM flags go in the instance's Java Args field, and the guide advises installing OpenJDK 21 for MC 1.20.5+.
  — [Space-Node AMP guide (Apr 2026, updated Oct 2026)](https://space-node.net/blog/amp-cubecoders-minecraft-panel-guide-2026)
- **Multicraft Minecraft tools:**
  - Users can pick their own server JAR if the admin allows it.
  - An "integrated plugin manager," customizable executable and command-line options, and optional setup scripts.
  - A config file editor that auto-detects new plugin config files.
  - Players can be given items or teleported from their profile.
  — [Multicraft features](https://www.multicraft.org/site/page/features)
- **Multicraft scope:** CubeCoders' 2022 comparison describes Multicraft as Minecraft-only (vendor comparison, potentially biased) — [CubeCoders comparison](https://discourse.cubecoders.com/t/feature-set-comparison-amp-vs-other-panels/2293)

### Inferences
- AMP's one-stop Store (Modrinth + CurseForge + Hangar + SpiGet in one UI) plus per-loader Java selection is the current bar for self-hosted Minecraft panels. It arrived only in 2026, so older reviews will say AMP lacks a mod browser.
- Multicraft's Minecraft tooling looks largely unchanged since about 2022.

### Gaps
- The sources do not confirm whether AMP's Store installs FTB or Technic modpacks. The 2.7 notes list only Modrinth and CurseForge among modpack-capable sources.
- No source confirms whether AMP auto-downloads Java runtimes or relies on a system install. The guide implies you install OpenJDK yourself.
- No 2025-26 source documents Multicraft modpack installation.

## Scheduling/triggers, backups, file manager, SFTP

### Takeaway
AMP has a mature trigger/scheduler engine. Recent additions include state conditions, "wait for state" tasks and queued event triggers. Its backup system was heavily reworked in 2025-26: "Dirty-only" backups, staging with cloning, live "Backup While Running" for Minecraft, smart exclusions, S3, and 2x speed. Multicraft has basic scheduled tasks and rotating world backups, plus a built-in FTP server and web FTP client.

### Cited Findings
- **AMP "Dirty" backups (2.6.4, 13 Nov 2025):** A scheduled backup set to "Dirty Only" runs only if players were online or joined since the last backup, which avoids identical hourly backups. Sticky became a flag on "Take a backup," and policy errors now explain what to change. 2.6.4.2 (2 Dec 2025) added:
  - A Dirty option on "Stop, Take a backup and Restart."
  - Scheduler conditions on application state.
  - A "Wait for the application to be in a specific state" task.
  - Searchable permissions.
  — [AMP 2.6.4 notes](https://discourse.cubecoders.com/t/amp-phobos-2-6-4-release-notes/35690)
- **AMP scheduler UI (2.6.4):** The scheduler UI was redesigned, key/value settings became editable in place, and a schedulable "server info publishing" task was added — [AMP 2.6.4 notes](https://discourse.cubecoders.com/t/amp-phobos-2-6-4-release-notes/35690)
- **AMP backups in 2.7 (2026):**
  - About 2x faster backups with more detailed status.
  - Failed S3 uploads no longer show as successful, and S3 timeouts are longer.
  - The scheduler pauses during an S3 upload.
  - The backup plugin no longer crashes on multiple errors.
  - New instances ship sample schedules.
  - Fixed file-lock conflicts and missed-trigger tick math.
  — [AMP 2.7 notes](https://discourse.cubecoders.com/t/amp-deimos-2-7-0-release-notes/38578)
- **AMP backups in 2.8 (Jun-Oct 2026):**
  - Staging with cloning (hardlinks on Linux were later replaced by cloning).
  - Quiesce support for Minecraft Java and Bedrock.
  - Smart Backup Exclusions on by default.
  - A single-file error no longer fails the whole backup.
  - "Shutdown for Backups" was replaced by "Backup While Running," which only Minecraft Java/Bedrock support by default.
  - Configurable staging location, S3 to anonymous services without keys, correct free-space checks, and clear errors when staging runs out of space.
  — [AMP 2.8 notes](https://discourse.cubecoders.com/t/amp-proteus-2-8-0-release-notes/40953)
- **AMP triggers in 2.8:**
  - Event triggers now queue instead of being dropped (timed triggers still drop).
  - Disabled triggers no longer fire after startup.
  - Unsupported tasks are hidden.
  - "Restart Even If Not Running" option.
  - Console-command tasks for RCON games.
  — [AMP 2.8 notes](https://discourse.cubecoders.com/t/amp-proteus-2-8-0-release-notes/40953)
- **AMP file manager (2.7.2):** Download a folder as a zip, drag-and-drop folder upload, faster loading, and remembering the last location — [AMP 2.7 notes](https://discourse.cubecoders.com/t/amp-deimos-2-7-0-release-notes/38578)
- **AMP SFTP:** AMP has per-instance SFTP — [dev.to 2026 roundup](https://dev.to/selfhostingsh/best-self-hosted-game-server-panels-in-2026-44c9). AMP 2.6.1 added public-key authentication for SFTP in all editions — [AMP 2.6.1 notes](https://discourse.cubecoders.com/t/amp-phobos-2-6-1-release-notes/25278)
- **AMP backup caveat:** A host's guide notes that AMP's built-in backups stay on the host unless you configure an off-machine copy — [Space-Node guide](https://space-node.net/blog/amp-cubecoders-minecraft-panel-guide-2026)
- **Multicraft scheduling, backups and files:**
  - Scheduled tasks for backups, world saves, restarts and in-game messages.
  - Periodic auto-save and auto-restart on crash.
  - World backups downloadable from the server view, multiple rotating backups, and world switching.
  - A built-in FTP server and a web FTP client.
  - Admins can block users from granting FTP access.
  — [Multicraft features](https://www.multicraft.org/site/page/features)
- **Multicraft 2.5.0 preview:** The 2.5.0 preview (Nov 2023) added a drag-and-drop web FTP client, Tebex integration, an FTP template repository, ARM64 and a new Flat theme. It was "currently not available for download," and 2.4.2 (Feb 2022) remains recommended — [Multicraft news](https://multicraft.org/site/page/news)

### Inferences
- Ideas worth copying from AMP for a Minecraft panel:
  - Dirty-only backups (skip when no one played).
  - Live backups using Minecraft's save-off/save-all quiesce.
  - Staging copies so the live world isn't read mid-write.
  - Per-file error tolerance.
  - Clear policy-error messages.
  - Event triggers that queue rather than drop.
- Silent backup failures and false "success" on failed uploads were real AMP bugs fixed in 2026. That is a cautionary example for any panel's backup reporting.

### Gaps
- No precise documentation was found for AMP's retention policy settings (count/size limits). The 2.6.4 notes reference "policy-related backup errors," which implies limits exist.
- No source says whether Multicraft offers remote or S3 backups. None was found.

## Player management, console, metrics/performance

### Takeaway
Both panels have a live console and player kick/ban tools. AMP adds performance graphs, per-instance CPU/RAM limits and player join/leave tracking. Its console went from real-time WebSocket to one-second polling in Dec 2025 after a security fix.

### Cited Findings
- **AMP console change:** A Dec 2025 patch (20251210) removed AMP's WebSocket functionality to fix a security vulnerability. "The console now updates every second instead of in real time" — [AMP 2.6.4 notes](https://discourse.cubecoders.com/t/amp-phobos-2-6-4-release-notes/35690)
- **AMP monitoring:** AMP offers a dashboard of all instances, performance graphs, resource limits, crash detection and auto-restarts — [dev.to 2026 roundup](https://dev.to/selfhostingsh/best-self-hosted-game-server-panels-in-2026-44c9). Analytics is an Advanced/Enterprise feature — [CubeCoders editions sheet](https://discourse.cubecoders.com/t/editions-comparison-sheet/2247)
- **AMP 2.8 UI:**
  - An "Advertised Connection Address" setting.
  - Setting changes push live to other browser sessions (added in 2.7).
  - A four-option update button (this instance, all instances, system tools, everything).
  — [AMP 2.8 notes](https://discourse.cubecoders.com/t/amp-proteus-2-8-0-release-notes/40953)
- **AMP sleep mode in the UI:** Sleeping instances show the server icon in grayscale, and wake messages support non-Latin text — [AMP 2.8 notes](https://discourse.cubecoders.com/t/amp-proteus-2-8-0-release-notes/40953)
- **Multicraft players and console:**
  - Kick/ban from the web UI, plus give items or teleport.
  - An AJAX-updated live log, chat and player list.
  - Custom chat commands.
  - Superusers can see PIDs.
  - Daemon status overview and total memory per daemon.
  — [Multicraft features](https://www.multicraft.org/site/page/features)
- **Panel overhead:** AMP uses about 400 MB of RAM, per one comparison — [dev.to](https://dev.to/selfhostingsh/best-self-hosted-game-server-panels-in-2026-44c9)

### Inferences
- A one-second polling console is acceptable to AMP users, so a panel doesn't need complex streaming to be competitive.

### Gaps
- No source details AMP's player UI specifics (per-player history, playtime).
- No TPS/MSPT graph confirmation was found for either panel.

## Multi-user, security, API, Discord/notifications

### Takeaway
AMP has fine-grained per-instance permissions, sub-users, WebAuthn and TOTP 2FA, LDAP and OIDC SSO (OIDC only on paid tiers), an API browser and an audit log. As of 16 Dec 2026 (2.8.0.12) it also has a native Discord integration with a live status message and role-gated control buttons. Multicraft has a fixed multi-level permission system, TOTP and a full API aimed at billing integration.

### Cited Findings
- **AMP Discord (2.8.0.12, 16 Dec 2026):**
  - Instances post a live status message to a Discord channel, set up with a bot token and channel ID.
  - It shows name, state, players, uptime, CPU, memory and connection address, with each field toggleable.
  - It posts as an image card or plain embed.
  - Wake, Start, Stop, Restart and Update buttons are restricted to chosen Discord roles, and presses are logged in the audit log.
  — [AMP 2.8 notes](https://discourse.cubecoders.com/t/amp-proteus-2-8-0-release-notes/40953)
- **AMP sub-users (2.6.4):** Users can create sub-users with equal or fewer permissions. OIDC usernames are customizable — [AMP 2.6.4 notes](https://discourse.cubecoders.com/t/amp-phobos-2-6-4-release-notes/35690)
- **AMP security and API (2.7.2):**
  - The API browser shows required permissions.
  - iFrame embedding with an allowed-origins setting.
  - Stronger pairing tokens and about 10x faster token logins.
  - OIDC returns users to their last page.
  — [AMP 2.7 notes](https://discourse.cubecoders.com/t/amp-deimos-2-7-0-release-notes/38578)
- **CubeCoders' 2022 comparison (vendor-authored):**
  - AMP has WebAuthn plus TOTP 2FA, while Multicraft and Pterodactyl have TOTP only.
  - AMP has global or per-instance permission locks, while Multicraft has "fixed roles."
  - AMP supports LDAP SSO and Multicraft has none.
  - AMP has a plugin architecture and SDK, while Multicraft has neither.
  — [CubeCoders comparison (Oct 2022)](https://discourse.cubecoders.com/t/feature-set-comparison-amp-vs-other-panels/2293)
- **Edition gating:** Webhook integrations require Professional or higher. Custom branding, OIDC SSO, deployment templates, analytics and geo-filtering require Advanced or higher — [Editions sheet](https://discourse.cubecoders.com/t/editions-comparison-sheet/2247)
- **Multicraft users and API:**
  - Multi-level permissions per server and global co-admins.
  - Per-user panel language.
  - Optional IP-based authentication.
  - An API controlling "every aspect," with billing modules for WHMCS, Blesta and FOSSBilling.
  — [Multicraft features](https://www.multicraft.org/site/page/features)

### Inferences
- AMP's Discord design is a useful template: one live-updating status embed, per-field toggles, role-gated buttons, and audit logging of button presses.

### Gaps
- No Discord or webhook notification features were found for Multicraft.
- AMP's generic notification channels (e.g., email/push on crash) were not documented in the sources fetched.

## Sleep mode / on-demand start; updates

### Takeaway
AMP has a "sleep mode" that stops a Minecraft server and starts it when someone connects. Users repeatedly report it is unreliable on modded servers, though Forge/NeoForge fixes shipped in Apr 2026. AMP updates through DEB/RPM repositories, and its update button can update instances, system tools or everything.

### Cited Findings
- **How sleep mode works:** It completely stops the server and waits for a connection before restarting. Forum replies say it doesn't work reliably on modded servers because they start too slowly. There is a GitHub report of sleep failing on vanilla 1.21 (AMP 2.5.1.2) and a Forge 1.21 hang in "preparing to sleep" — [CubeCoders forum threads via search](https://discourse.cubecoders.com/t/startup-issue-with-minecraft-sleep-function-hanging-on-forge-minecraft-1-21/14839); [GitHub issue](https://github.com/CubeCoders/AMP/issues/1138)
- **Fixes:** Sleep mode was fixed for Forge/NeoForge in patch 20260423.1. The Minecraft update check was removed from the default schedule — [AMP 2.7 notes](https://discourse.cubecoders.com/t/amp-deimos-2-7-0-release-notes/38578)
- **Panel updates:** AMP updates via maintained DEB/RPM repositories, while Multicraft requires re-running setup — [CubeCoders comparison](https://discourse.cubecoders.com/t/feature-set-comparison-amp-vs-other-panels/2293)
- **Update button:** The 2.8.0.6 update button can update this instance, all instances, system tools, or everything — [AMP 2.8 notes](https://discourse.cubecoders.com/t/amp-proteus-2-8-0-release-notes/40953)
- **Release cadence:**
  - 2.6.4 (Nov 2025) and patches in Dec 2025.
  - 2.7.0 (Feb 2026) through 2.7.2 (Mar-Apr 2026).
  - 2.8.0 (Jun 2026) through 2.8.0.12 (16 Dec 2026).
  — [AMP release notes](https://discourse.cubecoders.com/t/amp-proteus-2-8-0-release-notes/40953)

### Inferences
- On-demand start is a valued feature, but it is fragile with slow-booting modpacks. Clear "waking up" feedback and timeouts are key.

### Gaps
- None of the sources describe a Multicraft sleep or on-demand feature.

## Windows support, install UX, mobile

### Takeaway
Both panels run on Windows. AMP ships an MSI and Windows service, and continues Windows-specific fixes in 2026 (Fluent-themed Instance Manager, graceful shutdown, no log locking). Multicraft offers a one-click Windows installer. Neither has a native mobile app; AMP is an installable PWA.

### Cited Findings
- **AMP on Windows (2.8):**
  - Improved graceful shutdown (OS_CLOSE no longer kills the server instantly).
  - The Instance Manager uses the Windows 11 Fluent theme.
  - Only ADS can be installed as a Windows service.
  - MSI upgrades keep a custom install folder.
  - AMP no longer locks game log files while reading them.
  — [AMP 2.8 notes](https://discourse.cubecoders.com/t/amp-proteus-2-8-0-release-notes/40953)
- **AMP containers:** AMP 2.7 switched Linux containers to rootless Podman, while Docker remains on Windows. AMPService logs to the Windows Event Log — [AMP 2.7 notes](https://discourse.cubecoders.com/t/amp-deimos-2-7-0-release-notes/38578)
- **CubeCoders' 2022 comparison:**
  - AMP installs with a single command and Multicraft is "mostly automated."
  - AMP configures firewalls automatically (including Windows Defender Firewall).
  - AMP sets up automatic Let's Encrypt HTTPS on Linux.
  - The "mobile app" is an installable PWA that requires HTTPS.
  - Multicraft has no mobile app.
  — [CubeCoders comparison](https://discourse.cubecoders.com/t/feature-set-comparison-amp-vs-other-panels/2293)
- **Multicraft on Windows:** A one-click Windows installer plus a "Windows Advanced" manual package. Windows and Linux daemons can be mixed under one panel — [Multicraft features](https://www.multicraft.org/site/page/features)
- **AMP on Linux:** Install via getamp.sh or the apt repo, which creates an ADS controller on port 8080. The guide advises SSH tunneling rather than opening the port — [Space-Node guide](https://space-node.net/blog/amp-cubecoders-minecraft-panel-guide-2026)

### Inferences
- Windows-hosted Minecraft panels face recurring issues with graceful shutdown and log-file locking. AMP was still fixing these in late 2026.

### Gaps
- No 2025-26 hands-on review of AMP's Windows install experience was found.

## Pricing, licensing, maintenance status

### Takeaway
AMP uses one-time licences:

| Edition | Price | Instances | Notes |
|---|---|---|---|
| Standard | £7.50 / $10 | 5 | 3 users, standalone only |
| Professional | £15 | 15 | Multi-server, webhooks |
| Advanced | £30 / $40 | 50 | Branding, OIDC, analytics |
| Enterprise | Subscription | Variable | Required for commercial use |

Multicraft was acquired by Nitrado (Aug 2024) and now has a Free tier (1 machine) plus a Dynamic subscription (25 servers free, then about $1.62 per server per month). Development appears stagnant: the last stable release is 2.4.2 (Feb 2022), and 2.5.0 has been a non-downloadable "preview" since Nov 2023.

### Cited Findings
- **Editions sheet:** Standard £7.50/$10, Professional £15/$30, Advanced £30/$40, Enterprise a variable subscription. Instances are 5/15/50/variable, and Standard allows 3 panel users. Only Enterprise permits commercial use. Support is community-level for Standard/Pro and priority for Advanced+ — [Editions sheet (posted Oct 2022, edits undated)](https://discourse.cubecoders.com/t/editions-comparison-sheet/2247)
- **Price conflict:** The Q3 2023 tier change put Professional at "£15 (about 20 EUR/USD)," which conflicts with the editions sheet's "$30." It also states Standard is standalone-only, Professional has 15 instances with controller/target support, and Advanced (renamed from Network Standard/Premium) costs £30 — [Q3 2023 tier changes](https://discourse.cubecoders.com/t/changes-to-amp-product-tiers-in-q3-2023/5178)
- **2.7.2 licence gating:** Instance cloning requires Professional or higher, and migration requires Advanced or higher — [AMP 2.7 notes](https://discourse.cubecoders.com/t/amp-deimos-2-7-0-release-notes/38578)
- **Third-party pricing summaries:** One calls AMP "$10 one-time" for personal use — [dev.to](https://dev.to/selfhostingsh/best-self-hosted-game-server-panels-in-2026-44c9). Another labels the $10/5-instance tier "Professional," which conflicts with the official name "Standard" — [Space-Node guide](https://space-node.net/blog/amp-cubecoders-minecraft-panel-guide-2026)
- **Multicraft pricing:**
  - Free: unlimited gameservers and players, 1 machine.
  - Dynamic: 25 servers free, then $1.62 per gameserver per month. Listed prices are 50 servers €74.50/$81, 100 for $162, and 1000 for $1,620.
  - Enterprise: custom.
  — [Multicraft pricing](https://www.multicraft.org/site/page/pricing)
- **Nitrado acquisition:** Nitrado announced the acquisition on 1 Aug 2024. A free Dynamic licence (25 gameservers) was introduced for companies under €10k monthly revenue — [search summary of Nitrado press release](https://gamedeveloper.com/press-release/nitrado-acquires-multicraft-revolutionizing-game-server-management) (the page fetch failed, so this is unverified directly)
- **Shockbyte's account:** Shockbyte (a competitor that left Multicraft) wrote in Feb 2025 that new owners raised prices "by over 1500%." In Jul 2025 it said Multicraft "didn't age well" and moved to its own panel — [Shockbyte blog via search](https://shockbyte.com/blog/migrations-shockbyte-control-panel) (biased source; page returned 403 on fetch)
- **Multicraft release history:** The news page lists 2.4.2 (8 Feb 2022) as the stable release and 2.5.0 as a preview (latest build 21 Nov 2023, "not available for download"). The last news item is dated Dec 2023. The copyright holder is xhost.ch GmbH — [Multicraft news](https://multicraft.org/site/page/news)

### Inferences
- Multicraft is effectively in maintenance mode or stagnant for self-hosters. It remains usable for free on one machine.
- AMP is actively developed, with roughly monthly patches through Dec 2026.

### Gaps
- No current (late-2026) official AMP price page could be read, because cubecoders.com/AMP renders via JavaScript. Prices are from forum posts dated 2022-2023 and may be outdated; the USD price of Professional is conflicting.
- Whether the Nitrado-era licence includes Windows is not stated.

## Recurring praise and complaints

### Takeaway
Praise for AMP centers on its polished UI, auto-configuration, wide game support, native (non-Docker) installs and frequent updates. Complaints center on cost and closed source, paid gating of multi-node and SSO, sleep-mode flakiness on modded servers, backup reliability bugs (fixed 2026), and a 2025 security-driven console downgrade. Multicraft complaints center on an aging UI and stalled development. Direct Reddit r/admincraft sentiment could not be retrieved.

### Cited Findings
- **AMP pros (host guide):** A polished, auto-configured UI, per-instance limits, scheduled tasks and backups, granular permissions, no Docker requirement, a REST API, and paid support. **Cons:** closed source, paid, multi-node needs paid tiers, and backups stay on-host by default — [Space-Node guide](https://space-node.net/blog/amp-cubecoders-minecraft-panel-guide-2026)
- **AMP cons (2026 roundup):** A paid licence, no Docker isolation by default ("less secure than Pterodactyl"), about 400 MB of panel RAM, and a proprietary module system — [dev.to](https://dev.to/selfhostingsh/best-self-hosted-game-server-panels-in-2026-44c9)
- **Sleep-mode complaints:** Recurring forum threads report sleep failing on modded servers, hanging in "preparing to sleep," and not sleeping automatically — [CubeCoders forum](https://discourse.cubecoders.com/t/minecraft-server-doesnt-manually-or-automatically-sleep/16470)
- **Bugs fixed in 2026:**
  - "Lost connection to the backend" and freezes during updates.
  - "Catastrophic Failure code -1" start/stop errors.
  - "Container name already in use."
  - Failed S3 uploads shown as successful.
  — [AMP 2.7 notes](https://discourse.cubecoders.com/t/amp-deimos-2-7-0-release-notes/38578)
- **Multicraft aging:** Shockbyte says Multicraft "didn't age well" (competitor source) — [Shockbyte](https://shockbyte.com/blog/why-shockbyte-upgraded-the-old-control-panel)

### Inferences
- Pain points a panel can win on: reliable sleep/wake for modded servers, trustworthy backup status reporting, and free multi-user access without paywalls.

### Gaps
- Searches did not surface r/admincraft threads directly, so no quantified community sentiment is available. TrustRadius and G2 pages for "AMP" mostly refer to other products named AMP.
