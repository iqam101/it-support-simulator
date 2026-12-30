# IT Support Simulator

A desktop training game for IT Support Specialists. You work the service desk of a fictional
company (Brightwave Logistics) using simulated copies of the tools a real technician uses.
Nothing connects to a real network, so nothing can be broken.

[![IT Support Simulator in 25 seconds (silent preview)](docs/video/it-support-simulator-preview.webp)](docs/video/it-support-simulator.mp4?raw=true)

The 25 seconds above play without sound. **[Download the video with the voice-over](docs/video/it-support-simulator.mp4?raw=true)**
(MP4, 10 MB): the ticket queue, Active Directory, PowerShell, the servers, the Coach and
CorporateCraft. Music: Sascha Ende, ende.app (CC BY 4.0).

![The simulated work PC with the Coach beside it](docs/screenshots/01-desktop.png)

## Who it is for

An IT Support Specialist learns the job by doing it, and a real company cannot let a beginner
practise on its live accounts and servers. This simulator is the place to practise first.

- **New starters on a service desk** work real-looking tickets before they touch production.
- **Students and career changers** get the hands-on experience that job adverts and interviews
  ask for: resetting a password in Active Directory, assigning a licence, reading `ipconfig`.
- **Team leads and trainers** hand it to a new colleague for the first weeks, next to shadowing.
- **Working technicians** rehearse what they rarely get to do: wipe a device, restore a file,
  restart a server, handle a compromised account.

Everything a click changes is explained. The **Coach** on the right says what each button is,
why it exists and how a real company uses it, and after every change it tells you what really
happened behind the scenes.

## A working day inside the company

You are Alex Morgan, the new technician at Brightwave Logistics, a company with its own
Active Directory domain, five servers and Microsoft 365. This is what a shift looks like.

**1. The queue.** Requests arrive the way they do in a real company: a phone call, an email, a
walk-up, a portal form, a monitoring alert. Each ticket shows who is asking, the request in the
user's own words, what a good technician checks first, and the tools for the job. You set the
priority, fix the problem and write the resolution; the simulator checks the fix itself.

![Service Desk: the ticket queue and one open ticket](docs/screenshots/02-service-desk.png)

**2. Accounts and access.** Most first-line work happens in Active Directory Users and
Computers: reset a password, unlock an account, add somebody to a group, disable a leaver. The
console has the real tree, menus, dialogs and error messages.

![Active Directory Users and Computers with the right-click menu of a user](docs/screenshots/03-active-directory.png)

**3. The cloud side.** The same people exist in Microsoft 365. Licences, MFA, shared mailboxes
and mail forwarding are handled in the admin centers (Microsoft 365, Entra, Exchange, Intune),
and you learn which accounts are synced from the servers and which live only in the cloud.

![Microsoft 365 admin center: active users](docs/screenshots/04-microsoft-365.png)

**4. The command line.** A working PowerShell window answers the commands a technician types
every day (`ping`, `nslookup`, `ipconfig`, `gpupdate`, `Get-ADUser`, `Enter-PSSession`…), with
results that match the state of the simulated network. A cheat sheet sits beside it, and each
new command you learn earns XP.

![Windows PowerShell with ping and nslookup, and the cheat sheet](docs/screenshots/05-terminal.png)

**5. Second line: the servers.** Harder tickets arrive as you level up, and they take you into
the Windows Server 2022 tools: Server Manager, DNS, DHCP, Group Policy, file shares and quotas,
backup, IIS, and Remote Desktop to each of the five servers.

![Server Manager dashboard](docs/screenshots/06-server-manager.png)

**6. Training shifts.** *Start training* turns the day's tickets into a marked shift of three,
five or eight cases, each broken into tasks that are ticked off as you do them. You can also
practise one topic at a time, from a locked account to a compromised one.

![Training mode: shift sizes and topics](docs/screenshots/07-training.png)

**7. Build the company yourself.** In the CorporateCraft mini game you build the offices and the
network behind all of this: switches, fibre between buildings, a router and a firewall. The
network tester shows the way traffic takes from any PC.

![CorporateCraft: a finished campus with the network tester on a warehouse PC](docs/screenshots/08-corporatecraft.png)

**8. Remote support.** When a user calls, you connect to their PC, find the fault at the
command prompt, fix it and log off, as you would with a remote tool at work.

![A remote session: finding and ending a runaway process](docs/screenshots/09-remote-session.png)

**9. What your design is worth.** *Run a day* tests the network with a power cut, an attack
from the Internet, a cut fibre and a hot afternoon, and reports the uptime.

![The report after a simulated working day](docs/screenshots/10-day-report.png)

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
| **Outlook** | Your mailbox and the shared IT Helpdesk mailbox: requests by email, phishing reports, message headers. |
| **Microsoft Teams** | Chat with users, call them, escalate to second line in the IT channels. |
| **Quick Assist** | Remote control of a user's PC with their consent. The tools you open then run on *their* PC. |
| **File Explorer** | Drives and shares, "Access denied", the Security tab, Effective Access, Previous Versions. |
| **Settings** | Network, printers, apps, accounts and Windows Update of one PC. |
| **Control Panel** | All 38 classic items in Category and icon views: Network Connections and IPv4 properties, Windows Defender Firewall, Programs and Features, Devices and Printers, Credential Manager, User Accounts, System Properties, Power, Sound and more. Opens from the same names as on a real PC (`control`, `ncpa.cpl`, `appwiz.cpl`, `sysdm.cpl`, `control printers`). |
| **Task Manager** | Frozen programs, heavy processes, start-up apps, up time. |
| **Services · Event Viewer · Device Manager** | Restart a service, read the logs for the cause, check drivers and hardware. |
| **Entra admin center** | Sign-in logs, MFA methods, Conditional Access, devices. |
| **Exchange admin center** | Mailbox permissions, message trace, mail flow rules, quarantine. |
| **Intune admin center** | Device compliance, Sync / Restart / Wipe, BitLocker recovery keys. |
| **Group Policy · DNS · DHCP** | The server consoles: GPO links and results, DNS records, scopes, leases and reservations. |
| **Remote Desktop Connection** | Sign in to any of the five servers (`mstsc`): credential prompt, certificate warning, the real connection errors, the server's own desktop, Start menu and Shutdown Event Tracker. |
| **Server Manager** | Dashboard tiles that turn red, Local Server properties, All Servers, role pages, File and Storage Services (volumes, disks, shares), Best Practices Analyzer, and the Add / Remove Roles and Features, New Share and New Volume wizards. |
| **Windows Server consoles** | Computer Management, Disk Management, File Server Resource Manager, Windows Server Backup, Print Management, IIS Manager, Local Security Policy, Windows Defender Firewall with Advanced Security, Local Users and Groups, Certificates, Task Scheduler, Performance Monitor, Resource Monitor, Registry Editor, System Configuration, System Information, AD Sites and Services, Domains and Trusts, AD Administrative Center, ADSI Edit. |
| **Knowledge Base** | The team playbook: procedures and the reasons behind them. |
| **Coach** (right-hand panel) | Hover or click anything for an explanation; after every change it explains what really happened. |

XP and levels: resolving tickets (fewer hints = more XP), choosing the right priority and
trying new commands earn XP. Higher levels unlock harder tickets.

## Windows Server 2022

The company has five servers: **BW-DC01** and **BW-DC02** (domain controllers, DNS, DHCP),
**BW-FS01** (file server and backups), **BW-PRINT01** (print server, still on Server 2019) and
**BW-WEB01** (IIS, the intranet). Each has its own roles and features, disks and volumes, shares,
services, firewall, local policy, scheduled tasks and settings, and every tool reads and changes
the same state.

Three ways to work on a server, as in a real company:

1. **From your own PC** — Server Manager and the admin consoles (Start menu › *Windows Server*)
   manage all five servers remotely.
2. **PowerShell** — add `-ComputerName BW-FS01` (or `-CimSession BW-FS01` for the disk, volume
   and share cmdlets, as in real PowerShell) to a command, run one command there with
   `Invoke-Command -ComputerName BW-FS01 { … }`, or open a session with `Enter-PSSession BW-FS01`.
   Server commands include `Get-WindowsFeature`, `Install-WindowsFeature`, `Get-Disk`,
   `Get-Volume`, `Resize-Partition`, `New-Volume`, `Get-SmbShare`, `New-SmbShare`, `vssadmin`,
   `wbadmin`, `Get-PrintJob`, `Get-IISAppPool`, `Start-WebAppPool`, `Invoke-WebRequest`,
   `Get-WinEvent`, `Restart-Computer`, `repadmin`, `dcdiag`, `netdom query fsmo`, `w32tm`,
   `sconfig`. Type `help` for the full list.
3. **Remote Desktop** — sign in to the server; tools started from its Start menu run *on that
   server* and carry a blue "Remote Desktop" strip.

The same Run names work as on Windows: `servermanager`, `compmgmt.msc`, `diskmgmt.msc`,
`fsrm.msc`, `printmanagement.msc`, `inetmgr`, `secpol.msc`, `wf.msc`, `lusrmgr.msc`, `certlm.msc`,
`taskschd.msc`, `perfmon`, `resmon`, `regedit`, `msconfig`, `msinfo32`, `dssite.msc`, `domain.msc`,
`dsac`, `adsiedit.msc`.

## Training mode

**🎯 Start training** (top bar, Welcome page or the Training icon) starts a *shift*: the tickets
received for the day (the open ones in your queue plus freshly generated practice cases), each
broken down into tasks. You do the work in the real tools; the simulator ticks a task off the
moment it sees it done in the simulated company.

- **Three kinds of task:** must be done · 🔍 investigation (optional, earns marks) · 🛡 good
  practice (must still be true when you resolve, for example "password left alone").
- **Marks out of 100 per ticket:** 20 right priority · 45 fixed and resolved · 20 investigation
  and good practice · 15 working without hints. The shift ends with a grade (A to D), a report
  showing where the marks went, and bonus XP.
- **Practise one topic** creates a single case of a chosen kind (lockout, forgotten password,
  disabled account, VPN and share access, licence, MFA, shared mailbox, DNS, DHCP, print spooler,
  Group Policy, Windows updates, camera, trust relationship, forwarding, compromised account,
  leaver). The simulator really breaks that thing for a random person or PC, and **Withdraw**
  puts it back.
- **Server cases:** file server drive almost full, a new disk to prepare and share, a new
  department share, a stopped service on a server, the intranet answering 503, a blocked print
  queue on the print server, a failed backup, an approved server restart, installing a feature.

## AI coach (optional, OpenRouter)

**✨ AI coach** (top bar) lets you paste your own [OpenRouter](https://openrouter.ai) API key and
choose a model. With a key saved:

- **AI-written cases:** the model writes a new ticket (fresh wording, person and red herrings)
  around one of the faults above. The fault is still injected and checked by the simulator, so an
  AI case is marked exactly like any other. One can join every training shift automatically.
- **Ask the AI coach:** a button in every ticket opens a short chat that knows the ticket, its
  task list and what you did last, and nudges rather than hands over the answer.

Where the key goes: the page passes it once to the desktop program (`ai-main.js`), which stores
it encrypted with your Windows account (Electron `safeStorage`) in the app's data folder and
sends it only to `openrouter.ai`. The page cannot read it back. What is sent to the model is the
fictional ticket, its task list, your recent actions inside the simulator and your question.
The model's text is always shown as plain text and never run. OpenRouter bills you for usage;
set a spending limit on the key.

The AI features need the desktop program from version 1.2.0 (they are not in the browser
preview, and an older `.exe` that only received a content update shows a "newer version needed"
note instead).

## CorporateCraft (mini game)

For a break between tickets: **CorporateCraft** is on the desktop and in the Start menu under
*Games*. It is a block-building game of its own in which you craft a company and its network.

1. **Break** what the last tenant left behind (crates, scrap, old electronics) to collect materials.
2. **Make** walls, desks and network equipment from them at the workbench. A supplier sells
   materials for the money a working day earns.
3. **Build** offices block by block, cable the desks to switches, link buildings with fibre and
   connect the company to the Internet through a router and a firewall.
4. **Simulate.** The *network tester* shows what any device reaches and which way its traffic
   goes. *Run a day* sends the traffic through your network and throws incidents at it: a power
   cut, an attack from the Internet, a cut fibre, a hot afternoon, a failed switch. The report
   gives the uptime and says what would have prevented each loss.
5. **Support.** Users call with PC problems (a stale DNS record, a stopped print spooler, a
   runaway process, a full disk, a missing mapped drive). Test their desk, press *Remote in*, find
   the fault at the command prompt (`ipconfig`, `ping`, `nslookup`, `tasklist`, `sc query`,
   `net use`…), fix it and type `logoff`.

**Templates** (*New site*):

| Template | What you build |
|---|---|
| Empty unit | One office: seats, server room, cabling, Wi-Fi, Internet through router and firewall |
| Business park | An office and a warehouse: access switches, a core switch, fibre between the buildings and a second route |
| Head office and branch | Two sites across a public road: an Internet line each, joined by a tunnel between the firewalls |
| Finished campus | A complete working company to explore, test and take apart (free build, no XP) |

Work orders give the site a purpose. The game checks them by itself and each pays XP once.
*Cable view* shows what is on the network, and the Coach explains what every device is for in a
real company. *Free build* gives unlimited blocks (no XP).

| Control | What it does |
|---|---|
| Left click | Use what is selected: place a block, break with the hammer, test with the tester |
| Right click | Break or pick up |
| `1`–`9`, `0` | Choose from the bar (Shift + wheel steps through it) |
| Mouse wheel, `+` `-` `F` | Zoom, and fit the whole site |
| Arrow keys, `W` `A` `S` `D`, wheel-drag | Move the map when zoomed in |
| `Q` / `E` | Turn the view |
| `X` | Cable view |

The site is saved separately from the simulation, so *Reset* does not flatten it. A site from
version 1.4.0 is kept and becomes an *Empty unit*.

## How the code is organised

```
main.js              Electron window + updater + the AI handlers
ai-main.js           OpenRouter side of the AI features: key storage and the two web requests
preload.js           The update and AI functions the page is allowed to call
app/index.html       Page layout
app/css/style.css    Styling of the desktop, Coach, AD, Microsoft 365, terminal, tickets
app/css/apps*.css    Styling of the other programs (one file per group, as below)
app/js/data.js       The simulated company + saved state
app/js/explain.js    Coach explanations for the desktop, AD, Microsoft 365, terminal, tickets
app/js/explain-*.js  Coach explanations for the other programs (add new ones here)
app/js/icons.js      Drawn icons (inline SVG): Windows-style, web-portal style, program icons
app/js/glyphs.js     Small one-colour line symbols (used instead of emoji): Sim.gl('name')
app/js/app.js        Training layer: Coach, dialogs, menus, notifications, XP, Welcome page
app/js/desktop.js    The Windows desktop: app windows, taskbar, Start menu, desktop icons
app/js/ad.js         Active Directory console
app/js/m365.js       Microsoft 365 admin center
app/js/terminal.js   Terminal and its commands
app/js/tickets.js    Tickets and Knowledge Base articles
app/js/apps-core.js  Shared by the programs below: extra saved state, "which PC is this window showing"
app/js/apps-office.js  Outlook, Teams, Quick Assist
app/js/apps-pc.js      File Explorer, Settings, Task Manager
app/js/apps-admin.js   Services, Event Viewer, Device Manager
app/js/apps-cloud.js   Entra, Exchange and Intune admin centers
app/js/apps-server.js  Group Policy Management, DNS Manager, DHCP
app/js/apps-cpl.js     Control Panel and its applets
app/js/server-core.js  Windows Server model: roles and features, disks, volumes, shares, backup, print queues, IIS
app/js/apps-srvmgr.js  Remote Desktop Connection and Server Manager
app/js/apps-srvwiz.js  Server Manager's wizards (roles and features, new share, new volume, post-deployment)
app/js/apps-srvfile.js Computer Management, Disk Management, FSRM, Windows Server Backup, Print Management
app/js/apps-srvsec.js  Local Security Policy, Firewall with Advanced Security, Local Users and Groups, Certificates
app/js/apps-srvsys.js  Task Scheduler, Performance Monitor, Resource Monitor, Registry Editor, msconfig, msinfo32
app/js/apps-srvad.js   AD Sites and Services, Domains and Trusts, Administrative Center, ADSI Edit, IIS Manager
app/js/terminal-server.js  The Windows Server commands of the terminal
app/js/training.js   Training mode: fault library, practice cases, shifts, task lists, marking
app/js/ai.js         AI settings dialog, AI-written cases, AI coach chat
app/js/craft.js      CorporateCraft, the mini game (styling in app/css/craft.css)
tools/               Dev helpers (release builder, browser preview server, key checker, screenshots)
docs/screenshots/    The pictures in this README; retake them with: npx electron tools/snaps.js
docs/video/          The launch video, its silent preview and its poster (made from the same screens, taken
                     at double size by setting SNAPS_SCALE=2 before running tools/snaps.js)
```

To add a ticket, append an object to `Sim.TICKETS` in `tickets.js` — its `check()` function
decides when the problem counts as fixed. To add a practice case, add a fault to `FAULTS` in
`training.js`: it says who it can happen to, how to break it, how to undo it, its tasks and the
ticket text.

Independent training simulation. Not affiliated with or endorsed by Microsoft.
