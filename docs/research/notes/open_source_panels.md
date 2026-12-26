# Open-source self-hosted Minecraft/game server panels (Pterodactyl, Pelican, Crafty 4, PufferPanel, MCSManager)

Research date: 2026-12-26. The research budget (~18 tool calls) ran out before every key question could be answered for all five panels. Many official doc deep links returned 404. These notes separate cited facts from background knowledge, which is marked "[background knowledge, unverified this session]". The report writer should treat background items as lower confidence.

## Q1: Release state and platform support (Windows native vs Docker/Linux)

### Takeaway
- **Crafty 4 and MCSManager** are the only two of the five that run natively on Windows: unzip and run, no Docker.
- **Pterodactyl and Pelican** need Linux with Docker on every game node (Wings).
- **PufferPanel** is Linux/Docker-oriented. Its v3 line is in maintenance-mode patch releases.
- **Pterodactyl and Pelican** both shipped major releases in December. Pterodactyl went to 2.0 and Pelican to 1.0.

### Cited Findings
**Pterodactyl**
- v2.0.0 is the first stable 2.0. The release page lists it on "09 Dec" (year not shown; the page footer says 2026). [GitHub releases](https://github.com/pterodactyl/panel/releases)
- 2.0 headline features, from beta.1 on 14 Oct:
  - extensions and themes
  - a unified admin area
  - an egg catalog
  - tags
  - a reworked console
  - Laravel 13 and React 19
  [GitHub releases](https://github.com/pterodactyl/panel/releases)
- beta.3 added custom user avatars, a panel logo setting and a secure password generator. It also fixed the file editor, uploads and console behaviour. [GitHub releases](https://github.com/pterodactyl/panel/releases)
- Security releases on the 1.x line:
  - v1.15.2 (21 Oct) fixed "php2shell" CVEs.
  - v1.15.3 (30 Nov) was a security release the maintainers recommend for all installs.
  [GitHub releases](https://github.com/pterodactyl/panel/releases)
- Caution: the CVE IDs the fetch tool returned (CVE-2026-109618/109619) have an unusual format. I did not verify them.
- Releases were sparse from June to October, then came every 2-4 weeks during the 2.0 beta cycle. [GitHub releases](https://github.com/pterodactyl/panel/releases)

**Pelican Panel** (a Pterodactyl fork)
- Licences: Panel AGPLv3, Wings MIT. [Pelican docs](https://pelican.dev/docs/)
- Wings manages Docker containers, one per server. "Eggs" are templates and "Yolks" are curated Docker images. [Pelican docs](https://pelican.dev/docs/); [GitHub](https://github.com/pelican-dev/panel)
- 1.0 is the first stable release. It came after 2.5 years of betas and 5 release candidates, released "December 9". [Laravel News](https://laravel-news.com/pelican-panel-1-0)
- Year conflict: a search summary attributed the release to 2025. The article itself says Laravel 13 and Filament 5, which points to late 2026. Treat the year as uncertain.
- The player UI was rebuilt in Filament, replacing the React client. 1.0 requires PHP 8.4/8.5 and Wings 1.0.0 per node. [Laravel News](https://laravel-news.com/pelican-panel-1-0)
- The panel database can now be PostgreSQL. [newreleases.io via search](https://newreleases.io/project/github/pelican/panel/release/v1.0.0)
- Supported workloads: Minecraft, SteamCMD games, databases, Discord bots, voice servers. [GitHub](https://github.com/pelican-dev/panel)

**Crafty Controller 4**
- Windows: an executable you unzip and run, with no install. Also offers Docker-Compose, a Linux bash installer, macOS and UnRAID. [craftycontrol.com](https://craftycontrol.com/)
- Runs any jar-based server plus Bedrock EXEs. Examples given: Paper, Spigot, Waterfall, CatServer, ATM3. [craftycontrol.com](https://craftycontrol.com/)
- SteamCMD support is listed as "on the way". [Crafty docs](https://docs.craftycontrol.com/)
- Recent versions:
  - v4.5.0 (Aug 24, 2025)
  - 4.5.1-4.5.3 (Aug 24 - Sep 2, 2025)
  - 4.5.4 (Sep 15, 2025)
  - v4.8.0 (2026-01-22)
  [search of GitLab tags](https://gitlab.com/crafty-controller/crafty-4/-/tags); [newreleases v4.8.0](https://newreleases.io/project/gitlab/crafty-controller/crafty-4/release/v4.8.0)

**PufferPanel**
- Apache-2.0 licence, default branch `v3`. Includes Docker support and server templates, with built-in tags for Minecraft, SRCDS and Discord. [GitHub](https://github.com/pufferpanel/pufferpanel)
- v3.0.0 on 19 Jan. Patch releases ran through v3.0.9 on 14 Jul; the year is not shown, likely 2025. [GitHub releases](https://github.com/pufferpanel/pufferpanel/releases)
- Recent changes are small:
  - force-delete servers on offline nodes (3.0.9)
  - symlink creation disabled for safety (3.0.8)
  - Docker timeout raised to 15 min (3.0.3)
  [GitHub releases](https://github.com/pufferpanel/pufferpanel/releases)
- The repository has 118 open issues. [GitHub](https://github.com/pufferpanel/pufferpanel)

**MCSManager**
- Runs on Windows, Linux and macOS. It needs no database, only Node.js (the README says 22.23.4+; that exact version is unverified).
- Windows: a zip package; double-click `start.bat`.
- Linux: a one-line install script for Ubuntu, CentOS, Debian and Arch, which registers `mcsm-daemon` and `mcsm-web` services.
- Docker Compose is also available, including rootless Docker via `DOCKER_HOST`. Instances can run as Docker containers or as direct processes.
[GitHub](https://github.com/MCSManager/MCSManager); [docs](https://docs.mcsmanager.com/)

### Inferences
- **Windows hosts without Docker:** only Crafty and MCSManager are realistic options.
- **Pterodactyl and Pelican** both need a Linux Docker host for Wings, but are the most feature-complete multi-tenant options.
- **PufferPanel** releases in 2025 were mostly maintenance, so it looks the least active.
- **Pterodactyl 2.0** adds extensions and themes, catching up with the plugin ecosystem Pelican built during its fork.

### Gaps
- Exact year of Pelican 1.0 (2025 vs 2026). Sources conflict.
- PufferPanel's official OS support statement. I believe it ships native Linux packages (deb/rpm) and has no official Windows support [background knowledge, unverified].

## Q2: Modpack/mod installers, plugin browsers, templates/eggs, Java version handling

### Takeaway
I found little hard evidence of built-in CurseForge, Modrinth or FTB modpack installers in any of the five cores. The cited material is about templates and app markets.

### Cited Findings
- **Pelican:**
  - Eggs define the Docker image plus install and start steps. [Laravel News](https://laravel-news.com/pelican-panel-1-0)
  - The 1.0 plugin system can add pages, resources, form fields, table columns, tabs, wizard steps and widgets. Admins install plugins from a "Plugin Hub". [newreleases summary](https://newreleases.io/project/github/pelican/panel/release/v1.0.0); [Laravel News](https://laravel-news.com/pelican-panel-1-0)
  - The plugin API, server API, egg format and config keys are promised compatible until 2.0. [Laravel News](https://laravel-news.com/pelican-panel-1-0)
- **Pterodactyl 2.0** adds an "egg catalog" and "extensions". [GitHub releases](https://github.com/pterodactyl/panel/releases)
- **MCSManager** has one-click deployment from a built-in application marketplace, can create instances from templates or any Docker Hub image, and has a drag-and-drop dashboard. The page does not mention modpack or plugin markets. [GitHub](https://github.com/MCSManager/MCSManager)
- **Crafty** gives full control over server jar version and startup flags, according to a user comment. [AlternativeTo](https://alternativeto.net/software/crafty-controller)
- **Crafty 4.8.0** includes a "startup crash caused by a large bucket cache refresh" fix. This refers to its server-jar download catalogue ("Big Bucket"). [newreleases v4.8.0](https://newreleases.io/project/gitlab/crafty-controller/crafty-4/release/v4.8.0)
- **PufferPanel** has server templates. [GitHub](https://github.com/pufferpanel/pufferpanel)

### Inferences
- **Pterodactyl and Pelican** handle Java versions through the egg's Docker image selector (Java 8/11/17/21 Yolks images per server) [background knowledge, unverified].
- **Modpack installs on Pterodactyl and Pelican** are usually done through community eggs or plugins, not core. Examples are the "Modpack installer" or "Minecraft mod/plugin manager" addons, many of them paid on BuiltByBit for Pterodactyl [background knowledge, unverified].
- **Crafty** uses the host JVM, with a per-server Java path or executable setting [background knowledge, unverified].

### Gaps
- No confirmed native CurseForge, Modrinth or FTB installer in any panel core. Doc pages for Crafty server creation and MCSManager markets returned 404 or lacked detail.

## Q3: Scheduling, backups, file manager

### Takeaway
- **Crafty** has a scheduler, a backup manager with snapshot-style (deduplicated) backups since 4.5.0, and in-place restores.
- **Pelican** schedules backups to S3.
- I could not confirm specifics for Pterodactyl, PufferPanel and MCSManager this session.

### Cited Findings
- **Crafty** docs list these modules:
  - Server Backup Manager
  - Server Task Scheduler
  - Server File Manager
  [Crafty docs](https://docs.craftycontrol.com/)
- **Crafty backup history:**
  - 4.4.8 (May 2025): backups refactored for efficiency, with in-place restores.
  - 4.5.0 (Aug 2025): "Snapshot Style Backups".
  [search of changelog](https://newreleases.io/project/gitlab/crafty-controller/crafty-4/release/v4.4.8)
- **Crafty 4.8.0 backup and file security fixes:**
  - CVE-2026-0805: traversal in snapshot backups.
  - CVE-2026-0963: traversal in server file operations.
  - Backup dispatch errors no longer crash the command watcher.
  - "Local file imports were removed."
  [newreleases v4.8.0](https://newreleases.io/project/gitlab/crafty-controller/crafty-4/release/v4.8.0)
- **Pelican:** "Schedule backups and send them to S3". Backup hosts can be scoped by role. [Laravel News](https://laravel-news.com/pelican-panel-1-0); [newreleases](https://newreleases.io/project/github/pelican/panel/release/v1.0.0)
- **PufferPanel:** console, file management and SFTP. [GitHub](https://github.com/pufferpanel/pufferpanel)
- **MCSManager:** the daemon handles file management, with no details on the page. The docs have a File API. [GitHub](https://github.com/MCSManager/MCSManager); [docs](https://docs.mcsmanager.com/)
- **Pterodactyl 2.0 betas:** upload and file-editor fixes. [GitHub releases](https://github.com/pterodactyl/panel/releases)

### Inferences
- **Pterodactyl 1.x scheduling and backups** [background knowledge, unverified]:
  - Schedules use cron syntax, with chained tasks (send command, power action, create backup) and time offsets.
  - Backups go to local Wings storage or S3-compatible storage as tar.gz, with a per-server backup limit set by the admin. Restore, locked backups and an ignore list (`.pteroignore`) are supported.
  - The file manager includes a Monaco editor, upload, archive/unarchive, chmod and SFTP on port 2022.
  - Pelican inherits all of these.
- **MCSManager** has scheduled tasks (interval or cron-style; commands and power actions) and an online file manager with zip/unzip and an editor [background knowledge, unverified].

### Gaps
- Retention settings, compression format and remote targets for Crafty. The docs backup page returned 404.
- MCSManager backup feature: I don't believe a native backup system exists. Unverified.
- PufferPanel scheduling and backups.

## Q4: Player management, console, metrics

### Cited Findings
- **Crafty:**
  - manage players, run commands, change server settings [craftycontrol.com](https://craftycontrol.com/)
  - "Server Metrics" and an "Open-Metrics (Prometheus)" exporter [Crafty docs](https://docs.craftycontrol.com/)
  - a public status page [Crafty docs](https://docs.craftycontrol.com/)
- **Pelican 1.0:**
  - edit `server.properties` in the browser
  - restart and watch logs as the server comes back up
  - a live console shows who is joining
  [Laravel News](https://laravel-news.com/pelican-panel-1-0)
- **Pterodactyl 2.0:** "reworked console". [GitHub releases](https://github.com/pterodactyl/panel/releases)
- **MCSManager:** web-based terminal. [GitHub](https://github.com/MCSManager/MCSManager)

### Inferences
- **Pterodactyl and Pelican** show live CPU, RAM and network graphs per server from Docker stats. They have no built-in TPS or player-count graphs and no whitelist/ops/bans UI in core; plugins or community addons fill that gap [background knowledge, unverified].
- **Crafty** graphs CPU, RAM and player counts, and has a player list with online players [background knowledge, partial].

### Gaps
- Console command history, filtering and ANSI support per panel, and whitelist/ban UIs, were not verified for any panel.

## Q5: Multi-user, permissions, auth, API

### Cited Findings
- **Crafty:**
  - user/role configuration
  - TOTP 2FA
  - passkeys (added in 4.8.0, Jan 2026)
  - API v2
  - Argon2 password hashing
  - SSL by default
  [Crafty docs](https://docs.craftycontrol.com/); [newreleases v4.8.0](https://newreleases.io/project/gitlab/crafty-controller/crafty-4/release/v4.8.0); [craftycontrol.com](https://craftycontrol.com/)
- **Pelican 1.0:**
  - roles with permissions, limitable to specific nodes; the limit applies to servers, backup hosts, database hosts and mounts
  - OAuth login
  - passkeys
  - frozen, documented response shapes for the application and client APIs
  [Laravel News](https://laravel-news.com/pelican-panel-1-0); [newreleases](https://newreleases.io/project/github/pelican/panel/release/v1.0.0)
- **PufferPanel:** authorization, groups, scopes and OAuth2 modules. [GitHub](https://github.com/pufferpanel/pufferpanel)
- **MCSManager:** admins create users and assign instances to them, in a "granular multi-user permission system". Isolation comes from Docker plus file permission checks. API key and API docs are available. [GitHub](https://github.com/MCSManager/MCSManager); [docs](https://docs.mcsmanager.com/)

### Inferences
- **Pterodactyl 1.x** has subusers with granular per-server permissions, TOTP 2FA, client and application API keys, and a per-server activity log (since 1.11) [background knowledge, unverified].

### Gaps
- Audit logs for Crafty, MCSManager and PufferPanel.

## Q6: World management, notifications/webhooks/Discord, mobile, on-demand start/sleep

### Cited Findings
- **Crafty:** "Server Webhooks" doc section [Crafty docs](https://docs.craftycontrol.com/), and a built-in mobile PWA [craftycontrol.com](https://craftycontrol.com/).
- **Pelican 1.0:** built-in Discord webhooks were removed, a breaking change. Webhooks were redesigned and can be extended through plugins. [newreleases summary](https://newreleases.io/project/github/pelican/panel/release/v1.0.0)

### Gaps
- No evidence found of built-in on-demand start or sleep (auto-start on player connect) in any of the five. That usually needs external tools such as a sleeping-server proxy plugin [background knowledge].
- World upload, reset and multi-world UIs were not verified for any panel.
- Native mobile apps: only Crafty's PWA is confirmed.

## Q7: Praise and complaints

### Cited Findings
- **PufferPanel** setup is easier than Pterodactyl's, which takes "noticeably more effort" (user comment). [AlternativeTo](https://alternativeto.net/software/pufferpanel/)
- **PufferPanel** is good enough for basic hosting for a few friends. [AlternativeTo](https://alternativeto.net/software/pufferpanel/)
- **Crafty** praise: full control over jar version and flags; auto-backups. [AlternativeTo](https://alternativeto.net/software/crafty-controller)
- **Crafty** testimonial: admins can control which actions staff can perform. [craftycontrol.com](https://craftycontrol.com/)
- **Pelican 1.0** breaks the Discord webhook and API input aliases, so existing integrations must be checked. [newreleases summary](https://newreleases.io/project/github/pelican/panel/release/v1.0.0)
- **Crafty** has had repeated security issues: path traversal CVEs in file operations and snapshot backups in Jan 2026. [newreleases v4.8.0](https://newreleases.io/project/gitlab/crafty-controller/crafty-4/release/v4.8.0)
- **Pterodactyl 1.x** has had security issues: "php2shell" CVEs patched in v1.15.2. [GitHub releases](https://github.com/pterodactyl/panel/releases)

### Inferences
- Common themes in community discussion [background knowledge, unverified]:
  - **Pterodactyl and Pelican** setup is complex (Docker, Wings, SSL, database, nodes and allocations) and overkill for a single home server.
  - **Crafty** is liked for Windows support and simplicity, but is less polished and limited to Minecraft.
  - **MCSManager's** documentation and community are largely Chinese-language.

### Gaps
- No Reddit r/admincraft or r/selfhosted threads were retrieved; the search returned only AlternativeTo. Community sentiment is thin here.
