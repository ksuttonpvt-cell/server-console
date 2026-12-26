# Commercial Minecraft Host Control Panels (Apex, Shockbyte, BisectHosting, PebbleHost, Sparked Host, BerryByte): Feature Inventory, 2025-2026

Method note: Research date 2026-12-26. Shockbyte's and Apex's own sites returned HTTP 403 to direct fetches. For those two hosts, official claims come from search-result snippets of their pages (URLs cited), plus third-party reviews. BisectHosting's changelog and control-panel page, PebbleHost's mods page, and Sparked Host's Apollo page were fetched directly. I found no usable Reddit threads (r/admincraft, r/feedthebeast) through search, so the sentiment below comes from Trustpilot, SpigotMC and review blogs, which are weaker sources.

## Which panel each host uses and its signature features

### Takeaway
The big hosts have moved to custom in-house panels: BisectHosting "Starbase", Shockbyte's new panel (July 2025), Sparked Host "Apollo", and PebbleHost's "Game Panel". Apex is still on a customized Multicraft. The headline features are now one-click modpack catalogs, "instances" or "profiles" for swapping worlds and modpacks, and, at Bisect, an in-panel AI assistant (Biko) that detects crashes, runs Spark and makes changes after the user approves them.

### Cited Findings
- **Apex Hosting:** runs a customized Multicraft. The official guide covers server management, FTP file access, one-click backups, start/stop/restart and user management — [Apex guide (search snippet)](https://apexminecrafthosting.com/guides/minecraft/control-panel/working-with-your-multicraft-control-panel/)
- **Apex signature features:**
  - **"Game File" dropdown:** search for a modpack, then follow the prompts "Change Version > Generate New World > Restart Now" — [Apex guide](https://apexminecrafthosting.com/guides/minecraft/control-panel/installing-a-mod-pack-on-your-server/)
  - **"Modbox":** a mod browser with direct CurseForge integration, and installed mods can be updated from the panel — [Apex Modbox post](https://apexminecrafthosting.com/introducing-modbox-for-minecraft-one-click-modding/)
  - **"Server Profiles":** Apex recommends creating a new profile before switching modpacks so old mods and configs don't conflict. There is also a "Reset Server Files" option — [Apex manual modpack guide](https://apexminecrafthosting.com/how-to-manually-install-a-modpack/)
  - The installer blocks packs whose RAM needs exceed the plan ("you'll need to increase the server's memory to select your desired modpack"). Guides state per-pack requirements such as 6GB RAM and Java 17 — [Apex guide](https://apexminecrafthosting.com/guides/minecraft/control-panel/installing-a-mod-pack-on-your-server/)
- **Shockbyte:** launched a new control panel in July 2025, replacing the old panel. Features named in the launch post:
  - a modpack catalog ("CurseForge and more") that detects and installs the correct modloader
  - one-click backup restore
  - "Safe updates — auto-backup before any major changes"

  Source: [Shockbyte blog, "Our New Control Panel Has Been Upgraded" (search snippet)](https://shockbyte.com/blog/why-shockbyte-upgraded-the-old-control-panel)
- **Shockbyte "Instances" (early 2025):** run multiple game instances on one server (for example vanilla and modded) and swap between them in one click — [Shockbyte blog: Instances](https://shockbyte.com/en-gb/blog/the-shockbyte-control-panel-instances)
- **Conflict:** a third-party review updated in Aug 2026 still describes Shockbyte as running Multicraft and calls its UI "dated compared with Pterodactyl" — [Game Hosting Guides](https://gamehostingguides.com/reviews/shockbyte/). Shockbyte's own posts date the new custom panel to July 2025, so the review is likely outdated on this point.
- **BisectHosting "Starbase" (control-panel page):**
  - Automatic Modpack Installer (2,300+ Minecraft modpacks)
  - Instance Manager ("switch between them with one click without losing progress")
  - Plugins & Datapack Installer, with one-click datapacks
  - Jar Menu
  - File Manager with drag-and-drop upload and an in-panel editor
  - Scheduled Tasks (backups, restarts, broadcast announcements)
  - Server health graphs (memory, CPU, disk)
  - Sub Users + 2FA
  - Player Manager
  - Advanced Config Editor
  - Free MySQL database

  Source: [Bisect control panel page](https://www.bisecthosting.com/control-panel)
- **Bisect "Biko" assistant (changelog):**
  - Aug 2026: explains "service unavailable" errors and links to support.
  - Oct 2026: auto-creates support tickets and reads compressed logs.
  - Dec 2026: can restart the server, change settings and files, manage backups and schedules, and install plugins and mods, "with your approval first". It also spots crashes and restart loops, and opens tickets with context attached.

  Source: [Bisect changelog](https://www.bisecthosting.com/changelog)
- **Bisect, other changelog items:**
  - "Fleets" multi-server management (Nov 2026): bulk start/stop/restart/command across servers, shared settings, performance and player monitoring, tags and filters
  - "BisectBoost" temporary RAM boosting
  - "Import Server" from another host
  - "Donations" (server costs funded by players as account credit; Dec 2026 added recurring and custom amounts plus a "How to get your first donation" walkthrough)
  - "Config Shortcuts" with wildcard matching
  - Enable/disable mods and plugins from the File Manager (Oct 2026)
  - Themes (Ash, Graphite) and 6 added languages

  Sources: [Bisect changelog](https://www.bisecthosting.com/changelog); [Fleets blog](https://www.bisecthosting.com/blog/introducing-starbase-fleets-multi-server-management-bisecthosting-feature)
- **PebbleHost:** "Game Panel" at panel.pebblehost.com. The page does not name the underlying software. Listed features:
  - live console
  - restart after a crash
  - built-in firewall manager
  - usage statistics
  - RAM increase on the fly
  - one-click extra ports (Votifier, Dynmap)
  - free MySQL database ($1/mo per extra)
  - plugin installer and custom JAR
  - SFTP and web file manager
  - 2FA and an API
  - sub-users

  Source: [PebbleHost mods page](https://pebblehost.com/minecraft-server-hosting-with-mods)
- **Sparked Host "Apollo"** (in-house panel). Feature list from its features page:
  - Activity Logs, Console, File Manager, Player Lists, Database Management
  - Server Importer, Automatic Backups, Server Schedules, Subdomain Creator, Subusers
  - Plugin Manager, Config Installer, SSH Keys, API
  - one-click installs of Plugins, Modpacks, Versions, Datapacks, Worlds, Votifier, Properties, "Player Tools" and specific mods
  - a "Server Splitter" (split one plan's resources into several servers)

  Source: [Sparked Host Apollo page](https://sparkedhost.com/features/apollo-panel)
- **BerryByte:** has a Modpacks tab (search, then Install; the matching Forge version is set automatically). The manual route is to upload a server archive and set the Forge version on the Startup tab. The tab layout (Startup tab) suggests a Pterodactyl-style panel, but this is unconfirmed. The docs list common failures: a corrupted upload, and client/server modpack version mismatch — [BerryByte docs](https://docs.berrybyte.net/games/minecraft/installing-modpacks.md)

### Inferences
- "Instances" or "profiles" (several saved server setups, swapped in one click) are now standard at Bisect, Shockbyte and Apex. For a friends-and-modpacks panel, this is probably the most useful "nice touch": try a new pack without destroying the old world.
- An AI assistant with crash and restart-loop detection, Spark analysis and approval-gated actions is the newest differentiator (Bisect, late 2026). The pattern itself (detect crash, explain it, offer a fix) is reproducible without AI by parsing crash reports.
- Taking a backup automatically before any install or update (Shockbyte, PebbleHost) is a cheap, high-value safety feature.

### Gaps
- I could not confirm whether PebbleHost's or BerryByte's panels are Pterodactyl-based; their pages don't say.
- I could not fetch the Shockbyte known-issues page. A search snippet says it lists stuck-loading backups and instances, and advises using the file manager instead of the modpack installer "for now" — [Shockbyte known issues](https://shockbyte.com/blog/the-new-shockbyte-control-panel-known-issues-common-fixes) (unverified in full).

## One-click modpacks, version switching and updating, plugin installers

### Takeaway
All the hosts covered offer one-click modpack catalogs. The sources and counts claimed:

| Host | Sources | Count claimed |
|---|---|---|
| PebbleHost | CurseForge, FTB, Modrinth, Technic | 12,000+ |
| BisectHosting | not stated | 2,300+ |
| Shockbyte | CurseForge, FTB, Technic, ATLauncher | 1,000–3,000+ (sources conflict) |

PebbleHost advertises the best update flow: pick a version, install or update in one click, keep worlds, with a backup taken first.

### Cited Findings
- **PebbleHost installer:**
  - "Every pack on CurseForge, FTB, Modrinth, Technic & more is available in our panel", with 12,000+ modpacks
  - pick a version and install or update in one click while keeping existing worlds
  - a backup is created before each installation
  - custom packs go in via SFTP or the web file manager, then you select the Forge or Fabric version

  Source: [PebbleHost](https://pebblehost.com/minecraft-server-hosting-with-mods)
- Another PebbleHost page says switching modpacks usually means starting a fresh world, so back up first — [PebbleHost modpacks page](https://pebblehost.com/minecraft-server-with-mod-packs). A search summary also claimed the installer does "client-side mod filtering", but the fetched page did not mention it, so this is unverified.
- **Shockbyte:** the one-click installer draws from CurseForge, FTB, Technic and ATLauncher — [Shockbyte homepage (search snippet)](https://shockbyte.com/); [Shockbyte modpack installer blog](https://shockbyte.com/blog/the-shockbyte-control-panel-modpack-installer). Modpack counts conflict across sources: "1,000+", "2,000+" and "3,000+" — [Shockbyte search summary](https://shockbyte.com/blog/why-shockbyte-upgraded-the-old-control-panel).
- **Bisect:**
  - 2,300+ modpacks, plus a datapack and plugin installer — [Bisect](https://www.bisecthosting.com/control-panel)
  - instance and modloader setup flows were standardized (Oct 2026), and Cleanroom modloader support was added (Nov 2026) — [Bisect changelog](https://www.bisecthosting.com/changelog)
- **Apex:**
  - modpack picker in the Game File dropdown (the version switch prompts to generate a new world) — [Apex](https://apexminecrafthosting.com/guides/minecraft/control-panel/installing-a-mod-pack-on-your-server/)
  - Modbox CurseForge mod browser with in-panel mod updates — [Apex Modbox](https://apexminecrafthosting.com/introducing-modbox-for-minecraft-one-click-modding/)
  - several reviews advise a manual backup before modpack updates — [space-node Apex panel guide](https://space-node.net/blog/apex-hosting-panel-login-guide-2026); [selfmadenewbie review](https://selfmadenewbie.com/apex-hosting-review/)
- **Sparked Apollo:** one-click Modpacks, Versions, Plugins, Datapacks, Worlds, Specific Mods — [Sparked](https://sparkedhost.com/features/apollo-panel)
- **Third-party Pterodactyl addons** (relevant for self-hosted panels): "Minecraft Modpack Installer" and "Modpack & Mods Installer" Blueprint extensions do one-click CurseForge and Modrinth modpack and mod installs — [BuiltByBit modpack installer](https://builtbybit.com/resources/minecraft-modpack-installer.55821/update/175068/); [BuiltByBit Blueprint addon](https://builtbybit.com/resources/modpack-mods-installer-blueprint.93733/updates?page=1)

### Inferences
- The best-in-class flow: a version dropdown per installed pack, then automatic pre-update backup, then an update that preserves the world.
- Hosts still mostly warn that switching packs means a new world. Pairing pack switches with instances or profiles solves this.
- A browser for individual mods inside an installed pack (Apex Modbox), plus enable/disable toggles for mods (Bisect, Oct 2026), helps with debugging crashes ("disable this mod and retry").

### Gaps
- No host documents whether its updater preserves user-edited configs or detects client-only mods. These are the main pain points of updating modded servers.

## Backups, world management, scheduled tasks

### Takeaway
Daily automatic backups with short retention (3–7 days at Bisect) and one-click restore are the baseline. PebbleHost Premium adds hourly incremental backups. Shockbyte backs up automatically before major changes. Pregeneration is handled with the Chunky plugin through guides, not a panel button.

### Cited Findings
- **Bisect backup retention conflicts across Bisect's own pages:**
  - Help center: automatic backups daily, past 7 days viewable, restore from the Backups tab after stopping the server — [Bisect help](https://help.bisecthosting.com/hc/en-us/articles/40100812794395)
  - Marketing page: "3 days of free server backups" — [Bisect control panel](https://www.bisecthosting.com/control-panel)
  - Retention may depend on plan.
- **Bisect, backup and schedule fixes and features:**
  - fixed "scheduled backups not running" and "scheduled tasks not firing at set times" (Oct 2026)
  - scheduled tasks can automate backups, restarts and broadcasts

  Sources: [Bisect changelog](https://www.bisecthosting.com/changelog); [Bisect](https://www.bisecthosting.com/control-panel)
- **PebbleHost:**
  - Premium: free daily backups plus hourly incremental backups
  - worlds downloadable any time
  - no retention stated
  - only backup scheduling is mentioned (no general task scheduler on the page)

  Source: [PebbleHost](https://pebblehost.com/minecraft-server-hosting-with-mods)
- **Shockbyte:**
  - one-click restore, unlimited backups on higher tiers, auto-backup before major changes
  - "Shockbyte Plus" (paid membership) perk: +20 GB extra backup storage for one server at a time

  Source: [Shockbyte blog (search snippet)](https://shockbyte.com/blog/why-shockbyte-upgraded-the-old-control-panel). Retention and slots are plan-dependent and not always documented — [Game Hosting Guides](https://gamehostingguides.com/reviews/shockbyte/).
- **Apex backup claims conflict:** one review says daily automated backups; another says schedule and retention are configurable but the default retention isn't published — [gameserver.rentals](https://www.gameserver.rentals/apex-hosting); [gamehostingguides Apex](https://gamehostingguides.com/reviews/apex-hosting/)
- **Pregeneration at Apex:** the optimization guide recommends the Chunky plugin, a 5,000-block radius, and under 20,000 blocks, with commands run from the panel console — [Apex optimization guide](https://apexminecrafthosting.com/guides/minecraft/control-panel/server-optimization/); [Apex Chunky guide](https://apexminecrafthosting.com/chunky-plugin/). A competitor benchmark claims Apex took 9m33s longer on a 16,129-chunk Chunky job (competitor source, treat with caution) — [Godlike benchmark](https://godlike.host/godlike-vs-apex-hosting-minecraft-server-benchmark-blog/)
- **World tools:**
  - Sparked Apollo lists one-click "Worlds" installs and a "Server Importer" — [Sparked](https://sparkedhost.com/features/apollo-panel)
  - Bisect has "Import Server" from another host — [Bisect changelog](https://www.bisecthosting.com/changelog)
  - Apex has "Generate New World" and "Reset Server Files" — [Apex](https://apexminecrafthosting.com/how-to-manually-install-a-modpack/)

### Inferences
- Commercial retention is short (3–7 days). A self-hosted panel can easily beat this with configurable retention, pre-change snapshots and hourly incrementals.
- Bisect's Oct 2026 fix for scheduled backups not running shows that silent backup failure is a real-world problem. Panels should surface the last backup's success or failure and verify archive integrity.
- No host was found offering a one-click pregeneration button. This is an opportunity (wrap Chunky commands with a progress bar).

### Gaps
- Off-site backup storage was not clearly documented by any host.
- Backup integrity verification was not mentioned by any host.

## Player management, sub-users, console, performance metrics, crash detection

### Takeaway
Sub-users with granular permissions, a Player Manager and resource graphs are standard. Spark integration and crash-loop detection exist only at Bisect, through Biko as of Dec 2026. PebbleHost advertises auto-restart after a crash.

### Cited Findings
- **Bisect:**
  - Sub Users with per-action permissions (send commands, stop/restart, edit files), with 2FA encouraged
  - Player Manager
  - health graphs (memory, CPU, disk)

  Source: [Bisect](https://www.bisecthosting.com/control-panel)
- **Bisect Biko and Spark (Dec 2026):** "Biko can install and run Spark on compatible Minecraft servers, read the report, and help locate lag"; it also flags crashes and restart loops. The changelog does not mention TPS — [Bisect changelog](https://www.bisecthosting.com/changelog)
- **Bisect Fleets:** monitors performance and player activity across servers — [Bisect Fleets blog](https://www.bisecthosting.com/blog/introducing-starbase-fleets-multi-server-management-bisecthosting-feature)
- **PebbleHost:** restart after a crash, usage statistics, sub-users, firewall manager — [PebbleHost](https://pebblehost.com/minecraft-server-hosting-with-mods)
- **Shockbyte:** sub-users with granular permissions (a co-admin gets console access without the master password); RAM and JVM tuning in the panel; crash handling not described — [Game Hosting Guides](https://gamehostingguides.com/reviews/shockbyte/)
- **Apex sub-users, conflicting reviews:** one says sub-accounts have granular permissions; another says permission controls are thinner than Pterodactyl's — [gamehostingguides Apex](https://gamehostingguides.com/reviews/apex-hosting/); [selfmadenewbie](https://selfmadenewbie.com/apex-hosting-review/)
- **Apex crash handling:** crash messages appear in the console and logs; no automated crash tool was found — [space-node](https://space-node.net/blog/apex-hosting-panel-login-guide-2026)
- **Sparked Apollo:** Player Lists, Activity Logs, Subusers, "Player Tools" — [Sparked](https://sparkedhost.com/features/apollo-panel)

### Inferences
- Crash explanation is the frontier. A non-AI version is very feasible:
  - parse crash-reports/*.txt and latest.log for known signatures (missing dependency, mod mismatch, OOM, wrong Java version)
  - show a plain-English card
  - detect restart loops (N crashes in M minutes, then stop auto-restarting and alert)
- Activity logs (who did what) are standard at Sparked, and Bisect redesigned its own (Aug 2026). They are useful when friends share access.

### Gaps
- No host publicly documents a live TPS/MSPT graph in the panel.
- No source details player-manager capabilities (whitelist, op, ban UI).

## Discord, mobile, status pages, subdomains, DDoS, templates

### Takeaway
Free subdomains (PebbleHost, Sparked) and DDoS protection are universal. Bisect and Sparked also host Discord bots. I found no evidence of a dedicated mobile app from any of these hosts; Bisect only notes mobile-friendly ticketing.

### Cited Findings
- **PebbleHost:** free subdomain under .my.pebble.host; DDoS protection of 800 Gbps (Premium) and 480 Gbps (Budget); 24/7 Discord support — [PebbleHost](https://pebblehost.com/minecraft-server-hosting-with-mods)
- **Shockbyte:**
  - premium subdomains are a Shockbyte Plus perk; a subdomain keeps the address even if the IP changes — [Shockbyte KB/blog (search snippet)](https://shockbyte.com/blog/why-shockbyte-upgraded-the-old-control-panel)
  - DDoS protection on all plans — [TechRadar/Yahoo](https://tech.yahoo.com/gaming/articles/best-game-server-hosting-2025-084228138.html)
  - Discord is not an official support channel — [Game Hosting Guides](https://gamehostingguides.com/reviews/shockbyte/)
- **Sparked Apollo:** Subdomain Creator; also hosts Discord bots — [Sparked](https://sparkedhost.com/features/apollo-panel); [producthunter review](https://producthunter.co/sparked-host-review/)
- **Bisect:**
  - WARCON added as a Discord bot hosting option
  - creating support tickets on mobile made easier (Nov 2026)
  - Donations feature (a "community" touch)

  Source: [Bisect changelog](https://www.bisecthosting.com/changelog)

### Inferences
- "Templates" in the sense of saved server configs map to instances and profiles. Bisect's "Config Shortcuts" (quick links to common config files, with wildcard matching) is a small, copyable nice touch.

### Gaps
- No evidence found of public per-server status pages, Discord webhooks for server events (start/stop/crash notifications), or native mobile apps from these four hosts. Searches returned nothing, so this is absence of evidence, not proof.

## Onboarding UX: setup flows, wizards, knowledge base integration

### Takeaway
Onboarding has three parts:
- **In-panel help:** Bisect's Biko assistant answers questions and opens tickets with context.
- **Guided prompts:** Apex's install flow walks through "Change Version > Generate New World > Restart Now".
- **Importers:** Bisect and Sparked each have one for moving from another host.

Hosts otherwise rely heavily on knowledge base articles (Apex has a per-modpack install guide).

### Cited Findings
- **Bisect:**
  - Biko answers questions without leaving the panel and auto-creates tickets
  - "How to get your first donation" walkthrough
  - Import Server wizard
  - instance and modloader setup flows standardized (Oct 2026)

  Source: [Bisect changelog](https://www.bisecthosting.com/changelog)
- **Apex:** per-modpack KB guides (e.g., SkyFactory 5, FTB Inferno, GreedyCraft) that give RAM and Java requirements — [Apex FTB Inferno guide](https://apexminecrafthosting.com/guides/minecraft/modpacks/how-to-install-ftb-inferno-on-your-minecraft-server); [Apex GreedyCraft](https://apexminecrafthosting.com/guides/minecraft/modpacks/how-to-install-greedycraft-on-your-minecraft-server)
- **BerryByte:** docs list common failures (corrupted upload, client/server version mismatch) — [BerryByte docs](https://docs.berrybyte.net/games/minecraft/installing-modpacks.md)

### Inferences
- A good self-hosted pattern:
  - a first-run wizard (choose vanilla or modpack, pick a pack, auto-size RAM/Java from pack metadata, accept the EULA, create the world)
  - an inline "what your friends need to install" card (client modpack name and version, plus a CurseForge or Modrinth link) to cover the common client/server mismatch issue BerryByte describes

### Gaps
- No screenshots or step-by-step accounts of first-login flows were found for Shockbyte's or PebbleHost's new panels.

## Customer praise and complaints

### Takeaway
- **Shockbyte:** support delays are the dominant complaint, and its new panel had launch-era bugs (stuck backups and instances).
- **Apex:** seen as stable but expensive.
- **PebbleHost:** praised for value, with mixed support reviews.
- **Bisect:** little direct complaint data found.

Caveat: these come from Trustpilot, SpigotMC and affiliate-style review sites, not Reddit.

### Cited Findings
- **Shockbyte:**
  - "5–12 day support delays" (2025 review blog) — [wisehosting](https://wisehosting.com/blog/apex-hosting-vs-shockbyte)
  - multi-day ticket delays, no phone support, opaque CPU allocation, soft-capped "unlimited" storage — [Game Hosting Guides](https://gamehostingguides.com/reviews/shockbyte/)
  - TechRadar says the latest panel "is much better laid out than the older one" — [TechRadar](https://www.techradar.com/pro/website-hosting/i-wanted-a-fully-modded-minecraft-server-heres-what-i-did)
- **Shockbyte known issues** (stuck backups and instances, connectivity, advice to avoid the modpack installer temporarily) — [Shockbyte known issues (search snippet)](https://shockbyte.com/blog/the-new-shockbyte-control-panel-known-issues-common-fixes)
- **Apex:** "most stable host for small modded servers" (one user); pricing "$$$" — [SpigotMC thread](https://www.spigotmc.org/threads/best-minecraft-server-hosts-2025-updated.691400/)
- **PebbleHost:** "good bang for buck" at about $1/GB — [SpigotMC](https://www.spigotmc.org/threads/best-minecraft-server-hosts-2025-updated.691400/). Trustpilot is mixed: one user had issues with Bisect and Shockbyte "but never with Pebblehost"; others report login problems and "beyond worthless" support — [Trustpilot PebbleHost](https://www.trustpilot.com/review/pebblehost.com?b=MTYxNTg5MTA4NzAwMHw2MDUwOGE4ZmY4NWQ3NTA2NGM0MmRhNWY)

### Inferences
- The pain points users report are reliability of backups and installers and slow support. They are not about missing features. For a self-hosted panel, the matching advantage is trustworthy, verified backups and clear error messages.

### Gaps
- No r/admincraft or r/feedthebeast threads were retrieved; search returned none. Community sentiment on specific panel UX (for example, Starbase vs Apollo) remains unverified.
