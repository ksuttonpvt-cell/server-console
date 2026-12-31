# Using more CPU cores in ATM10 (research, December 2026)

Minecraft runs each server's main tick (mobs, machines, pipes, farms, redstone) on one thread.
Nothing safely splits that tick across cores in a large NeoForge modpack. What helps is moving
other work off it, giving the work it does less to do, and running more servers side by side.

| Mod | What it does | For ATM10 |
|---|---|---|
| ModernFix, FerriteCore | Faster startup, less memory | Already included ([fan-run mod list](https://all-themods-web.pages.dev/mod-list)) |
| C2ME | Spreads chunk generation and loading across cores | NeoForge 1.21.1 build is an alpha (0.3.0+alpha.0.21, Nov 2024) ([CurseForge](https://www.curseforge.com/minecraft/mc-mods/c2me/files/5879395)); an unofficial add-on fixes a server freeze ([C2ME Extras](https://www.modpackindex.com/mod/263860/c2me-extras)). Pregeneration gives most of the benefit without the risk. |
| Async / HariEntity | Ticks entities on several threads | Not recommended: the project calls itself experimental and warns of incorrect entity behaviour and crashes ([Modrinth](https://modrinth.com/project/async)) |
| Path Finder, All Roads Lead to Rome | Limit mob pathfinding work per tick (no extra cores, less main-thread work) | Lower risk; worth testing only if a spark report shows mobs or villagers near the top ([Path Finder](https://www.curseforge.com/minecraft/mc-mods/path-finder/files/8422253), [All Roads Lead to Rome](https://www.curseforge.com/minecraft/mc-mods/all-roads-lead-to-rome)) |

What the Server Console does for it: Find lag (spark) shows what each build costs, Pregenerate
the world takes world generation out of play time, CPU priority keeps other programs from taking
the tick's time, and two servers can run side by side, each with its own core.

Always try a new performance mod on a copy of the server first.
