# Server Console: setup guide

From nothing to everything running: your Minecraft servers, Discord, backups and
updates, all controlled from a browser on your PC or phone.

Takes about 30 minutes the first time. Do the steps in order.

---

## 1. What you need

| | Why | Where |
|---|---|---|
| Windows 10 or 11 PC | Runs everything | The PC your servers are on |
| **Node.js 22 or newer** (LTS) | Runs the Server Console | https://nodejs.org (the LTS button) |
| **Java 21** | All the Mods 10 and other Minecraft 1.21 packs | https://adoptium.net → Temurin 21 (JDK) |
| **Java 25** | FTB Evolution 2 and other Minecraft 26 packs | https://adoptium.net → Temurin 25 (JDK) |
| **playit** | Lets players connect without showing your home IP | https://playit.gg/download |
| Your server folder | The folder with `startserver.bat`, `mods` and `server.properties` | Already on your PC |

Install both Javas if you run both packs: the console picks the right one for each server.

---

## 2. Install the Server Console

1. Download the newest **Server-Console-x.y.z.zip** from the repository's **Releases** page on GitHub.
2. Right-click the zip → **Extract All**.
3. Open the extracted folder and double-click **Install Server Console.bat**. It:
   - checks Node.js (and opens the download page if it's missing or too old);
   - copies the console to `C:\Server Console` (or a folder you type);
   - can bring over your password, servers and backups from the older dashboard;
   - adds **Server Console** shortcuts to the Desktop and Start menu;
   - asks whether to start it when you sign in to Windows (say **Yes** for a server PC);
   - offers to remove old startup shortcuts (Start ATM10 Server, Start Dashboard),
     so the servers don't get started twice.
4. When Windows Firewall asks, tick **Private networks** and click **Allow**
   (that's what lets your phone open it at home).

**Updating later:** from 1.4.0 on, the console updates itself from GitHub (**Dashboard settings → Console updates**), downloading only the files that changed. You can also always download the newer zip and run **Install Server Console.bat** again.
Your settings, password, servers and backups are kept.

---

## 3. First start

1. Double-click **Server Console** on the Desktop. Your browser opens at http://localhost:8765.
2. **Choose a password.** You'll use it on your phone too.
3. Click **Find servers in a folder**, choose the folder you keep your servers in (for example
   `E:\MC Servers`) and click **Find servers**. Tick the ones to add and give them names.
   (Or **Server already on this PC** to pick one server folder.)
4. Check the settings and click **Save and open dashboard**.
5. Open **Server settings** for the server and set:
   - **Dashboard name** (e.g. All the Mods 10) and **Short pack name** (e.g. ATM10);
   - **Join address shown in Discord**: your playit address, e.g. `bloom.playit.plus`;
   - **Daily restart time**, e.g. `02:00`;
   - tick **Restart automatically if the server crashes**;
   - tick **Start this server when the console opens**;
   - leave **Java path** blank (Advanced) and click **Check Java**: it should say ✓.
6. Click **Save settings**, then **Start server**.

Only start and stop servers from the console from now on. Close any old server window first.

---

## 4. Turn on RCON (recommended)

RCON lets the console stop a server cleanly (world saved) even if the console itself had
to restart. In each server's `server.properties` (Files tab, or Notepad), with the server stopped:

```
enable-rcon=true
rcon.port=25575
rcon.password=PICK-A-LONG-RANDOM-PASSWORD
broadcast-rcon-to-ops=false
```

Use letters and numbers only. **Never** forward port 25575 on your router or make a playit tunnel for it.

---

## 5. Let players connect (playit)

1. Install playit and sign in; make a **Minecraft Java** tunnel to `127.0.0.1` port `25565`.
2. Give players the playit address (e.g. `bloom.playit.plus`). Your home IP stays hidden.
3. Make sure playit starts with Windows (it does by default).
4. Don't forward port 25565 on your router.

The console's **Health & problems** tab shows whether playit is running.

---

## 6. Discord

In Discord, make a webhook in each channel: **Edit Channel → Integrations → Webhooks → New
Webhook → Copy Webhook URL**. Then in the console, **Dashboard settings → Discord**:

- **Live status channel webhook** (e.g. `#server-status`): one message per server that updates
  itself every minute.
- **Alerts channel webhook** (e.g. `#server-alerts`): server up/down, crashes with the reason,
  joins, backups, daily restarts, lag, low disk, new pack versions.
- **Join address**, then **Save** and **Send test message**.

**Discord bot (slash commands)** — **Dashboard settings → Discord bot**:
1. https://discord.com/developers/applications → **New Application** → **Bot** → **Reset Token** → copy.
2. Paste the token, **Save**. When it says **Online**, click **Add the bot to your Discord server**.
3. Admin role: turn on Discord **Developer Mode** (User Settings → Advanced), right-click your
   admin role → **Copy Role ID**, paste it in, **Save**.

Everyone can use `/status`, `/players`, `/updates` and `/signup`; admins also `/start`,
`/stop`, `/restart`, `/backup`, `/say` and `/whitelist`.

**Sign-ups:** choose how they work under **Dashboard settings → Discord bot → Sign-ups**:
an admin approves each request (recommended), let anyone in automatically, or off. Players
type `/signup TheirMinecraftName`; approved players are whitelisted on every server and get
a DM with the join address. Approve requests with `/whitelist requests` or on the Players tab.

---

## 7. Open it from your phone

- **At home:** the Wi-Fi address in Dashboard settings, e.g. `http://192.168.1.20:8765`.
- **Anywhere:** install **Tailscale** (free) on the PC and on your phone, same account. The
  Tailscale address appears in Dashboard settings.
- In your phone's browser, **Add to Home Screen** for an app icon.
- Never port-forward the console (port 8765).

---

## 8. Day to day

| You want to… | Where |
|---|---|
| See if it's running, players, TPS | Overview, or `/status` in Discord |
| Know why it crashed | Health & problems (and the Discord crash alert) |
| Back up now / restore | Backups (every backup is checked automatically) |
| Update the modpack | Updates (CurseForge and FTB packs: preview, then **Update now**; **Roll back** if needed) |
| Post messages in game chat on a timer | Server settings → Announcements |
| See who did what | Dashboard settings → Activity |
| Update the console | Dashboard settings → Console updates (or let it update itself) |
| Save power when nobody plays | Server settings → When nobody is playing: sleep mode and memory saver |
| A recap of the day | The daily summary in Discord (Dashboard settings → Daily summary), or `/summary` |
| Let a friend in | `/whitelist add Name` in Discord, or Players → Whitelist |
| Approve sign-ups | `/whitelist requests` in Discord, or Players → Sign-up requests |

---

## 9. Coming from the older tools

If you used **ServerCheck.ps1**, **Start ATM10 Server.bat** or the older dashboard:
- The installer can bring over the dashboard's data (step 2).
- **Close the "Server Watch" (ServerCheck.ps1) window for good.** The console does its job,
  and running both doubles every Discord message.
- Put the same webhook URLs into Dashboard settings → Discord. The console keeps editing the
  status message ServerCheck.ps1 already posted, when it can.

---

## 10. If something's wrong

| Problem | Fix |
|---|---|
| Browser says it can't connect | The Server Console window isn't open: double-click the Desktop shortcut. |
| "Java not found" / wrong Java | Install the Java the Health tab names; leave the Java path blank. |
| Server crashes on start | Health & problems explains why, often with a one-click fix. |
| Players can't connect | Is playit running (Health tab)? Same pack version as the server? |
| Discord messages twice | ServerCheck.ps1 is still running: close it. |
| Forgot the console password | Close the console, open `data\config.json` in Notepad, delete the `"auth"` section, save, start again. |
| Console keeps crashing | It stops after 4 crashes in 10 minutes; the error is in `data\console-crash.log`. |

---

## 11. Uninstall

Close the console (Stop the servers, then Ctrl+C), delete the shortcuts from the Desktop,
Start menu and `shell:startup`, then delete the install folder. Your server folders and worlds
are separate and stay. Backups made by the console are in its `data\backups` folder: copy
them somewhere first if you want to keep them.
