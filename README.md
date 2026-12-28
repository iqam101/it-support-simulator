# IT Support Simulator

A desktop training game for IT Support Specialists. You work the service desk of a fictional
company (Brightwave Logistics) using simulated copies of the tools a real technician uses.
Nothing connects to a real network, so nothing can be broken.

## Start it

**Standalone app (no Node.js needed):** open `dist/IT Support Simulator-win32-x64/` and
double-click **IT Support Simulator.exe**. To put it on another PC, copy that whole folder
(or unzip `dist/IT Support Simulator (Windows).zip` there) — the .exe needs the files beside it.

**Install it for your Windows user** (copies the built app to your Programs folder, adds Desktop
and Start Menu shortcuts, and opens it — no admin rights needed):

```
powershell -NoProfile -ExecutionPolicy Bypass -File .\tools\install.ps1
```

**From source (for development):** double-click **Start Simulator.bat**, or run:

```
npm install   (first time only)
npm start
```

This route requires [Node.js](https://nodejs.org).

Progress is saved automatically; **Reset simulation** (top right) starts again from day one.

## Updates

The **⬆ Update** button (top right of the app) asks GitHub for the latest release of
`iqam101/it-support-simulator`. If it is newer, one click downloads it and reloads the app;
XP and progress are kept. A gold dot on the button means an update is waiting.

How it works: each release carries a small `app-bundle.json` holding the simulator's content
(the `app/` folder). The app downloads that file, checks it, unpacks it into its own data
folder and loads from there. The `.exe` is not replaced. A release that changes `main.js` or
`preload.js` needs the full download instead — raise `minShell` in `package.json` to the new
version and the Update button will send people to the download page.

### Publishing a new version

1. Change the code, then raise `"version"` in `package.json` (for example 1.1.0 → 1.2.0).
2. `npm run release` — builds the standalone app, its zip and `app-bundle.json` into `dist/`.
3. Commit and push, then publish (the tag must match the version):

```
gh release create v1.2.0 "dist/IT Support Simulator (Windows).zip" dist/app-bundle.json --title "v1.2.0" --notes "What changed"
```

Everyone's Update button will then offer 1.2.0.

## What is inside

| Tool | What you practise |
|---|---|
| **Service Desk** | 16 tickets arriving by email, phone, walk-up, portal and alert. Triage the priority, fix it, write the resolution. |
| **Active Directory** | Users, groups, computers and OUs: reset passwords, unlock accounts, group access, joiners, leavers, computer accounts. |
| **Microsoft 365 admin center** | Licences, MFA, shared mailboxes, forwarding, admin roles, hybrid (synced vs cloud-only) accounts. |
| **Terminal** | Real commands — `ipconfig`, `ping`, `nslookup`, `gpupdate`, `net user`, `Get-ADUser`, `Enter-PSSession` … — against the simulated network. |
| **Knowledge Base** | The team playbook: procedures and the reasons behind them. |
| **Coach** (right-hand panel) | Hover or click anything for an explanation; after every change it explains what really happened. |

XP and levels: resolving tickets (fewer hints = more XP), choosing the right priority and
trying new commands earn XP. Higher levels unlock harder tickets.

## How the code is organised

```
main.js              Electron window + updater
preload.js           The update functions the page is allowed to call
app/index.html       Page layout
app/css/style.css    All styling
app/js/data.js       The simulated company + saved state
app/js/explain.js    Every Coach explanation (add new ones here)
app/js/app.js        Shell: navigation, Coach, dialogs, XP, dashboard
app/js/ad.js         Active Directory console
app/js/m365.js       Microsoft 365 admin center
app/js/terminal.js   Terminal and its commands
app/js/tickets.js    Tickets and Knowledge Base articles
tools/               Dev helpers (release builder, browser preview server, key checker)
```

To add a ticket, append an object to `Sim.TICKETS` in `tickets.js` — its `check()` function
decides when the problem counts as fixed.

Independent training simulation. Not affiliated with or endorsed by Microsoft.
