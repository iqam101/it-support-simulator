// =============================================================================
// explain-cpl.js — what the Coach says about the Control Panel and its applets.
//
// Pure data. Each line is:  cp(key, title, explanation, { real, warn, cmd })
//   real = how it is in a real company     warn = a mistake to avoid
//   cmd  = the same thing as a command (most applets have a name you can type
//          into Run, the Start menu or PowerShell)
// A screen element points at its explanation with  data-x="key".
// =============================================================================
(function () {
  const cp = Sim.addX('Control Panel');

  // ---- the program and its window ---------------------------------------------
  cp('rail.cpl', 'Control Panel', 'The classic Windows settings program. Windows 11 moved many pages to the Settings app, but the pages technicians use most never moved: Network Connections, Programs and Features, Devices and Printers, Credential Manager, System Properties, Windows Defender Firewall, Mail.', { real: 'Experienced technicians rarely click through it. They type the applet\'s name: <code>ncpa.cpl</code>, <code>appwiz.cpl</code>, <code>sysdm.cpl</code>. Learn those three first.', cmd: 'control' });
  cp('cp.window', 'Control Panel', 'Shows the settings of <b>one PC</b>: your own, or a user\'s PC when you opened it inside a Quick Assist session or at their desk. The strip at the top tells you which.', { real: 'The applets are small files ending in <b>.cpl</b> in C:\\Windows\\System32. Typing the file name opens that applet directly.', cmd: 'control' });
  cp('cp.address', 'Address bar', 'Where you are: Control Panel › category › applet. Click any part to go back up to it.', { real: 'In a real window you can type an applet name here too.' });
  cp('cp.nav.back', 'Back and Forward', 'Go back to the page you were on, or forward again.');
  cp('cp.nav.up', 'Up', 'Go one level up: from an applet to its category, from a category to the home page.');
  cp('cp.nav.refresh', 'Refresh', 'Reads the page again and clears the search box.');
  cp('cp.search', 'Search Control Panel', 'Type part of a name or a task ("printer", "firewall", "proxy", "hidden files") to find the applet that holds it. Faster than remembering which category it is in.', { real: 'The Start menu searches the same list: press the Windows key and type "credential" or "uninstall".' });
  cp('cp.viewby', 'View by', '<b>Category</b> groups the applets into eight topics with the most common tasks as links. <b>Large icons</b> and <b>Small icons</b> show every applet in one alphabetical list ("All Control Panel Items").', { real: 'Most technicians switch to Small icons once and never switch back: every item is one click away and always in the same place.' });
  cp('cp.home', 'Control Panel Home', 'Back to the first page of the Control Panel.');
  cp('cp.organise', 'Organise', 'The menu of the classic folder windows: layout, select all, folder options, close.');
  cp('cp.uac', 'User Account Control', 'The user of this PC is a <b>standard user</b>. Changing a system setting needs administrator rights, so Windows dims the screen and asks for an administrator\'s name and password. You type <b>your</b> admin account; the user keeps working as themselves afterwards.', { real: 'Every item marked with the blue-and-yellow shield raises this prompt. Through Quick Assist the prompt is only visible to you if you chose "take full control" and the company allows it.', warn: 'Never solve the prompt by making the user a local administrator. Do the task with your own account and leave their rights as they are.' });

  // ---- the eight categories -----------------------------------------------------
  cp('cp.cat.sec', 'System and Security', 'The health of the PC: firewall, Windows details, power, backups, BitLocker encryption and the administrative tools.');
  cp('cp.cat.net', 'Network and Internet', 'How the PC is connected: Network and Sharing Center (adapters, IP settings) and Internet Options (proxy, trusted sites).', { cmd: 'ncpa.cpl' });
  cp('cp.cat.hw', 'Hardware and Sound', 'Printers and other devices, sound, power options and AutoPlay.', { cmd: 'control printers' });
  cp('cp.cat.prog', 'Programs', 'Uninstall, change or repair installed programs, switch Windows features on or off, and choose default programs.', { cmd: 'appwiz.cpl' });
  cp('cp.cat.usr', 'User Accounts', 'The account signed in on this PC, the passwords Windows has saved for it (Credential Manager) and the Outlook mail profiles.');
  cp('cp.cat.look', 'Appearance and Personalisation', 'Taskbar, File Explorer options (hidden files, extensions), fonts and accessibility.');
  cp('cp.cat.clock', 'Clock and Region', 'Date, time and time zone, and the regional format for dates, numbers and currency.', { cmd: 'timedate.cpl' });
  cp('cp.cat.ease', 'Ease of Access', 'Tools for people who see, hear or type with difficulty: Magnifier, Narrator, On-Screen Keyboard, Sticky Keys, speech recognition.');

  // ---- every applet in "All Control Panel Items" -----------------------------------
  cp('cp.a.tools', 'Windows Tools', 'A folder of shortcuts to the administration programs: Services, Event Viewer, Task Manager, Computer Management, Registry Editor and more. Called "Administrative Tools" before Windows 11.', { cmd: 'control admintools' });
  cp('cp.a.autoplay', 'AutoPlay', 'What Windows does when a USB stick, memory card or disc is inserted: open the folder, ask, or nothing.');
  cp('cp.a.backup', 'Backup and Restore (Windows 7)', 'The old Windows backup program, kept so that backups made with it can still be restored. Not used for company data.');
  cp('cp.a.bitlocker', 'BitLocker Drive Encryption', 'Encrypts the whole drive so a lost or stolen laptop cannot be read. Here you see whether it is on, suspend it, and back up the recovery key.', { real: 'Mandatory on company laptops. The 48-digit recovery key is stored with the device in Entra ID / Intune.', cmd: 'manage-bde -status' });
  cp('cp.a.color', 'Color Management', 'Colour profiles for monitors and printers. Only matters for design and print work.', { cmd: 'colorcpl' });
  cp('cp.a.cred', 'Credential Manager', 'The user names and passwords Windows has saved for this user: for websites, network shares and programs such as Office and OneDrive.', { real: 'The place to look when an account keeps locking out after a password change: an entry here is still offering the <b>old</b> password.', cmd: 'control keymgr.dll' });
  cp('cp.a.datetime', 'Date and Time', 'The clock, the time zone and where the PC gets its time from.', { real: 'A clock more than five minutes off makes domain sign-in fail.', cmd: 'timedate.cpl' });
  cp('cp.a.defaults', 'Default Programs', 'Which program opens which file type. On Windows 11 the links lead to Settings › Apps › Default apps.');
  cp('cp.a.devmgr', 'Device Manager', 'Opens Device Manager: every piece of hardware and its driver.', { cmd: 'devmgmt.msc' });
  cp('cp.a.printers', 'Devices and Printers', 'The printers this user can print to, and the devices plugged into the PC. Set the default printer, look at a print queue, add or remove a printer.', { real: 'Windows 11 opens Settings › Printers &amp; scanners for most of these tasks; the classic view is still reachable and many technicians prefer it.', cmd: 'control printers' });
  cp('cp.a.ease', 'Ease of Access Center', 'Accessibility tools and the keyboard helpers (Sticky Keys, Filter Keys) that sometimes get switched on by accident.', { cmd: 'control access.cpl' });
  cp('cp.a.fxopts', 'File Explorer Options', 'How File Explorer behaves: show hidden files, show file extensions, single or double click.', { cmd: 'control folders' });
  cp('cp.a.filehist', 'File History', 'Windows\' own backup of a user\'s personal folders to an external or network drive. Off on company PCs, where OneDrive does this job.');
  cp('cp.a.fonts', 'Fonts', 'The fonts installed on this PC, with a preview of each.', { cmd: 'control fonts' });
  cp('cp.a.index', 'Indexing Options', 'The catalogue Windows Search keeps of files and Outlook mail. Rebuilding it is the fix when Outlook search finds nothing.', { cmd: 'control srchadmin.dll' });
  cp('cp.a.inet', 'Internet Options', 'Proxy server, trusted sites, security zones and the reset button for the old Internet Explorer engine, which Office sign-in windows and IE mode in Edge still use.', { cmd: 'inetcpl.cpl' });
  cp('cp.a.kbd', 'Keyboard', 'Key repeat speed and cursor blink rate. The keyboard <b>layout</b> (UK/US) is under Settings › Time &amp; language.', { cmd: 'control keyboard' });
  cp('cp.a.mail', 'Mail (Microsoft Outlook)', 'Outlook\'s mail profiles, accounts and data files, reachable even when Outlook itself will not start. This is where you create a new Outlook profile.', { real: 'The applet only exists on PCs with the desktop Outlook installed.', cmd: 'control mlcfg32.cpl' });
  cp('cp.a.mouse', 'Mouse', 'Button assignment, double-click speed, pointer speed and wheel.', { cmd: 'main.cpl' });
  cp('cp.a.nsc', 'Network and Sharing Center', 'One page with the network the PC is on, whether it has internet access, and links to the adapter settings.', { cmd: 'control /name Microsoft.NetworkAndSharingCenter' });
  cp('cp.a.ncpa', 'Network Connections', 'The network adapters of this PC (Ethernet, Wi-Fi, Bluetooth). Disable and enable them, read their status, set the IP configuration.', { real: 'The most-typed applet name in IT support.', cmd: 'ncpa.cpl' });
  cp('cp.a.phone', 'Phone and Modem', 'Dialling rules and modems, from the days of dial-up. Still present, almost never needed.', { cmd: 'telephon.cpl' });
  cp('cp.a.power', 'Power Options', 'Power plans, what the power button and the laptop lid do, and the Fast start-up switch.', { cmd: 'powercfg.cpl' });
  cp('cp.a.appwiz', 'Programs and Features', 'The list of installed desktop programs, with Uninstall, Change and Repair. Also installed Windows updates and optional Windows features.', { real: 'It shows the same programs as Settings › Apps › Installed apps, without the Store apps.', cmd: 'appwiz.cpl' });
  cp('cp.a.recovery', 'Recovery', 'System Restore and the recovery drive: ways back after a bad driver, update or program install.');
  cp('cp.a.region', 'Region', 'How dates, times, numbers and currency are written. Independent of the display language.', { cmd: 'intl.cpl' });
  cp('cp.a.remoteapp', 'RemoteApp and Desktop Connections', 'Subscribes the PC to programs published from a Remote Desktop server. Empty unless the company uses that.');
  cp('cp.a.secmaint', 'Security and Maintenance', 'A status page: firewall, antivirus, User Account Control, updates, drive health. Red and yellow bars point at what needs attention. Formerly "Action Center".', { cmd: 'wscui.cpl' });
  cp('cp.a.sound', 'Sound', 'Playback and recording devices, which one is the default, and their volume levels.', { real: 'Open this for every "no sound" and "they cannot hear me" ticket.', cmd: 'mmsys.cpl' });
  cp('cp.a.speech', 'Speech Recognition', 'Set up dictation and voice control, and the microphone they depend on.');
  cp('cp.a.storage', 'Storage Spaces', 'Combines several extra disks into one protected volume. Not used on single-disk office PCs.');
  cp('cp.a.sync', 'Sync Center', 'Offline Files: local copies of network folders that synchronise in the background. Kept off at Brightwave.', { cmd: 'mobsync' });
  cp('cp.a.sys', 'System', 'Name, domain, processor, memory and Windows version of the PC. Windows 11 shows this page in Settings › System › About; the classic <b>System Properties</b> dialog is one link further (or <code>sysdm.cpl</code>).', { cmd: 'sysdm.cpl' });
  cp('cp.a.taskbar', 'Taskbar and Navigation', 'Taskbar alignment, auto-hide and which buttons it shows. Windows 11 opens Settings › Personalisation › Taskbar.');
  cp('cp.a.trouble', 'Troubleshooting', 'The built-in troubleshooters: wizards that test for the common faults and fix the simple ones by themselves.', { real: 'Microsoft is retiring the classic troubleshooters in favour of the Get Help app; on current Windows 11 several of these links redirect there.' });
  cp('cp.a.users', 'User Accounts', 'The account signed in on this PC, its type (standard user or administrator) and the User Account Control setting.', { cmd: 'control userpasswords' });
  cp('cp.a.fw', 'Windows Defender Firewall', 'The firewall built into Windows. It blocks connections coming <b>in</b> to the PC unless a rule allows them, with separate settings for domain, private and public networks.', { cmd: 'firewall.cpl' });
  cp('cp.a.mobility', 'Windows Mobility Center', 'A laptop\'s quick panel: brightness, volume, battery, external display, presentation mode.', { cmd: 'mblctr' });
  cp('cp.a.work', 'Work Folders', 'Synchronises a folder with a company file server set up for it. Brightwave uses OneDrive instead.');

  // ---- Network and Sharing Center / Network Connections ----------------------------
  cp('cp.nsc.active', 'Active network', 'The network the PC is connected to and its type. <b>Domain network</b> means the PC found a domain controller and is on the company network. <b>Unidentified network / No network access</b> means it has a cable but no usable address.', { real: 'Windows picks the firewall profile from this: domain, private or public.' });
  cp('cp.nsc.adapters', 'Change adapter settings', 'Opens Network Connections, the list of adapters.', { cmd: 'ncpa.cpl' });
  cp('cp.nsc.sharing', 'Advanced sharing settings', 'Network discovery and file and printer sharing, per network type. They are the friendly front of firewall rules.');
  cp('cp.nsc.media', 'Media streaming options', 'Lets the PC stream music and video to other devices. A home feature; off at work.');
  cp('cp.nsc.new', 'Set up a new connection or network', 'A wizard for broadband, VPN or a hidden Wi-Fi network. On a company PC only the VPN option is relevant, and it leads to Settings.');
  cp('cp.nsc.trouble', 'Troubleshoot problems', 'Runs Windows Network Diagnostics on the Ethernet adapter. It can enable a disabled adapter and renew the address; it cannot repair a server.');
  cp('cp.ncpa', 'Network Connections', 'One tile per adapter with its state: the network name when connected, <b>Unidentified network</b> when it has no proper address, <b>Not connected</b>, or <b>Disabled</b> (grey). Right-click an adapter for its menu; double-click for its status.', { cmd: 'ncpa.cpl' });
  cp('cp.ncpa.bar', 'Command bar', 'Buttons for the selected adapter. They are the same commands as the right-click menu.');
  cp('cp.nic.eth', 'Ethernet', 'The wired network adapter. In the office this carries all of the PC\'s traffic.', { cmd: 'Get-NetAdapter' });
  cp('cp.nic.wifi', 'Wi-Fi', 'The wireless adapter of the laptop. "Not connected" while the laptop is docked on a cable.');
  cp('cp.nic.bt', 'Bluetooth Network Connection', 'Networking over Bluetooth (sharing a phone\'s connection). Almost always "Not connected", and harmless.');
  cp('cp.nic.disable', 'Disable / Enable', 'Switches the adapter off or on in Windows. Disable, wait, Enable restarts the adapter from nothing: it detects the network again and asks DHCP for a fresh address.', { real: 'The software version of unplugging the cable. A quick first test for "connected but nothing works".', warn: 'Never disable the adapter your own remote session travels over: you cut yourself off and nobody at the PC can turn it back on.', cmd: 'Restart-NetAdapter -Name Ethernet' });
  cp('cp.nic.status', 'Status', 'Opens the status window of the adapter: connected or not, speed, bytes sent and received, and the Details button with the IP configuration.');
  cp('cp.nic.diag', 'Diagnose', 'Runs Windows Network Diagnostics on this adapter. It checks the adapter, the address, the gateway and DNS, and applies simple fixes (enable the adapter, renew the address).', { real: 'Worth running because it costs nothing, but read the result: "Not fixed" tells you the fault is somewhere else, usually on a server.', cmd: 'msdt.exe /id NetworkDiagnosticsNetworkAdapter' });
  cp('cp.nic.rename', 'Rename', 'Changes the label of the connection. Only cosmetic.');
  cp('cp.nic.props', 'Properties', 'The protocols and services bound to this adapter, and the door to the IPv4 settings.');
  cp('cp.nic.details', 'Network Connection Details', 'The full IP configuration of the adapter in one table: address, mask, gateway, DHCP server, DNS servers, lease times and MAC address.', { real: 'Exactly what <code>ipconfig /all</code> prints. Use whichever is quicker for you; over the phone, the command is easier to dictate.', cmd: 'ipconfig /all' });
  cp('cp.st.conn', 'IPv4 / IPv6 Connectivity', '<b>Internet</b> = the PC reached the outside world. <b>No network access</b> = it did not. IPv6 showing "No network access" is normal on a network that runs on IPv4.');
  cp('cp.st.media', 'Media State and Duration', '"Enabled" means a cable is plugged in and the switch port answers. Duration is how long the link has been up: a duration of two minutes on a PC that has been on all day means the link dropped.');
  cp('cp.st.speed', 'Speed', 'The speed negotiated with the network switch. An office PC should show 1.0 Gbps.', { real: '<b>100 Mbps</b> or 10 Mbps on a gigabit network points to a damaged cable or a worn wall socket: swap the cable before anything else.' });
  cp('cp.st.activity', 'Activity', 'Bytes sent and received since the link came up. Sent rising while Received stays at 0 means the PC is talking and nobody answers.');
  cp('cp.det.suffix', 'Connection-specific DNS Suffix', 'The domain name handed out by DHCP. It is what lets you type <code>bw-fs01</code> instead of the full <code>bw-fs01.brightwave.local</code>.');
  cp('cp.det.desc', 'Description', 'The make and model of the network adapter, as Device Manager shows it.');
  cp('cp.det.mac', 'Physical Address', 'The MAC address: the hardware address burnt into the adapter. The network team asks for it to find the PC on a switch or to make a DHCP reservation.', { cmd: 'getmac /v' });
  cp('cp.det.dhcp', 'DHCP Enabled', '<b>Yes</b>: the PC asks a DHCP server for its address (normal for workstations). <b>No</b>: the address was typed in by hand (normal for servers and printers).');
  cp('cp.det.ip', 'IPv4 Address', 'The address of this PC on the network. Workstations at Brightwave are in 10.10.20.x, servers in 10.10.0.x.');
  cp('cp.det.apipa', 'Autoconfiguration IPv4 Address (169.254.x.x)', 'The PC asked for an address and <b>no DHCP server answered</b>, so Windows invented one starting with 169.254 (APIPA). With it the PC can reach nothing: no gateway, no domain, no internet.', { real: 'Seeing 169.254 tells you where to look: cable and switch port, then the DHCP server (service running? scope active? addresses left?).', cmd: 'ipconfig /renew' });
  cp('cp.det.mask', 'Subnet Mask', 'Says which part of the address is the network. 255.255.255.0 means the first three numbers: PCs whose first three numbers match talk directly, everything else goes through the gateway.');
  cp('cp.det.gw', 'Default Gateway', 'The router this PC sends everything to that is not on its own network: other floors, the servers, the internet. An empty gateway means the PC is confined to its own subnet.', { cmd: 'ping 10.10.20.1' });
  cp('cp.det.dhcpsrv', 'DHCP Server', 'The server that handed out this address. If a PC shows a DHCP server you do not recognise, somebody has plugged a home router into the network.');
  cp('cp.det.dns', 'DNS Servers', 'The servers this PC asks to turn names into addresses. On a domain PC they must be the <b>domain controllers</b> (10.10.0.10 and 10.10.0.11), because only they know the names inside brightwave.local.', { warn: 'A public DNS server such as 8.8.8.8 here makes websites work and everything internal fail.', cmd: 'nslookup bw-fs01' });
  cp('cp.det.lease', 'Lease Obtained / Lease Expires', 'A DHCP address is lent for a period (here eight days). Halfway through, the PC quietly asks to renew it.');
  cp('cp.det.wins', 'WINS / NetBIOS', 'Name resolution from the 1990s, before DNS took over. Empty on modern networks.');
  cp('cp.det.ipv6', 'Link-local IPv6 Address', 'An IPv6 address every adapter gives itself (it starts with fe80). It works only on the local network segment and needs no attention.');
  cp('cp.np.tab', 'Networking', 'What is bound to this adapter: clients, services and protocols.');
  cp('cp.np.adapter', 'Connect using', 'The physical adapter this connection uses.');
  cp('cp.np.configure', 'Configure', 'Opens the adapter in Device Manager: driver, speed and duplex, power management ("allow the computer to turn off this device to save power").');
  cp('cp.np.items', 'This connection uses the following items', 'The building blocks of Windows networking on this adapter. <b>Client for Microsoft Networks</b> opens shared folders, <b>Internet Protocol Version 4</b> is the address configuration. Select IPv4 and press Properties.', { warn: 'Leave the tick boxes alone. Unticking IPv6 "to fix the network" is folklore and Microsoft advises against it.' });
  cp('cp.np.install', 'Install', 'Adds a client, service or protocol from a driver. Not needed on modern networks.');
  cp('cp.np.ipv4', 'Properties (of the selected item)', 'With <b>Internet Protocol Version 4 (TCP/IPv4)</b> selected, this opens the address settings: automatic or typed in.');
  cp('cp.ip.tab', 'IPv4 Properties', 'Where a PC gets its IP address and DNS servers from: automatically (DHCP) or typed in by hand (static).', { real: 'On a workstation both should say "automatically". A workstation with hand-typed values is the first thing to suspect when it alone cannot reach something.', cmd: 'Get-NetIPConfiguration' });
  cp('cp.ip.auto', 'Obtain an IP address automatically', 'The PC asks a DHCP server for its address, mask and gateway each time it connects. Correct for every workstation and laptop.', { cmd: 'Set-NetIPInterface -InterfaceAlias Ethernet -Dhcp Enabled' });
  cp('cp.ip.manual', 'Use the following IP address', 'A <b>static</b> address: you type the address, the mask and the gateway, and they stay until someone changes them. Used for servers, printers and network equipment, which must always be found at the same address.', { warn: 'Two devices with the same address knock each other off the network. Static addresses must come from the network team\'s list, outside the DHCP range.', cmd: 'New-NetIPAddress -InterfaceAlias Ethernet -IPAddress 10.10.20.50 -PrefixLength 24 -DefaultGateway 10.10.20.1' });
  cp('cp.ip.dnsauto', 'Obtain DNS server address automatically', 'The DNS servers come from DHCP together with the address. Change DNS on the DHCP server and every PC follows at its next renewal.');
  cp('cp.ip.dnsman', 'Use the following DNS server addresses', 'DNS servers typed in by hand. On a domain PC they must be the domain controllers.', { real: 'A user who once typed 8.8.8.8 here "to make the internet faster" is a real and recurring ticket: websites work, the intranet, drive mappings and sign-in do not.', cmd: 'Set-DnsClientServerAddress -InterfaceAlias Ethernet -ResetServerAddresses' });
  cp('cp.ip.validate', 'Validate settings upon exit', 'Runs the network troubleshooter after OK, to test whether the new settings work.');
  cp('cp.ip.advanced', 'Advanced TCP/IP Settings', 'Extra addresses and gateways, the DNS suffix list and WINS. Server territory.');
  cp('cp.ip.advdns', 'DNS suffixes', 'Which domain names Windows appends when you type a short name such as <code>intranet</code>.');
  cp('cp.ip.advreg', 'Register this connection\'s addresses in DNS', 'The PC writes its own name and address into the company DNS, so others can find it by name. Leave ticked.', { cmd: 'ipconfig /registerdns' });
  cp('cp.ip.ok', 'OK', 'Windows checks that the values are well-formed and applies them at once; no restart. It does <b>not</b> check that they are right for this network.');
  cp('cp.share.profile', 'Network profile', 'Windows keeps separate sharing settings for Private, Public and Domain networks, and uses the set that matches the network the PC is on right now.');
  cp('cp.share.nd', 'Network discovery', 'Whether this PC shows up under Network in File Explorer and can see others there.');
  cp('cp.share.fps', 'File and printer sharing', 'Whether other computers may connect to shared folders and printers on this PC. It also governs the hidden admin share <code>\\\\PC\\C$</code> and whether the PC answers <code>ping</code>.', { warn: 'Never turn this on for the Public profile.' });
  cp('cp.share.save', 'Save changes', 'Applies the choices. They are stored as firewall rules, so you will find the same result under Windows Defender Firewall › Allowed apps.');

  // ---- Windows Defender Firewall ---------------------------------------------------
  cp('cp.fw.domain', 'Domain networks', 'The profile used while the PC can reach a domain controller: in the office or on the VPN. The most trusting of the three, because the other devices are company devices.');
  cp('cp.fw.private', 'Private networks', 'A network the user marked as trusted, such as their home network.');
  cp('cp.fw.public', 'Guest or public networks', 'Hotel, café, airport, or any network Windows cannot identify. The strictest profile, and the one that protects a laptop on the road.', { real: 'A PC that loses contact with the domain controllers (wrong DNS, no DHCP address) falls back to the Public profile — and then remote management of it stops working. That is a symptom, not the fault.' });
  cp('cp.fw.allow', 'Allow an app or feature', 'The list of programs and Windows features that may accept incoming connections, with a tick per network type.');
  cp('cp.fw.onoff', 'Turn Windows Defender Firewall on or off', 'One switch per network profile.', { warn: 'Off is for a two-minute test at most. If something only works with the firewall off, the fix is a rule for that one program or port.', cmd: 'Set-NetFirewallProfile -Profile Domain,Private,Public -Enabled True' });
  cp('cp.fw.off', 'Firewall turned off', 'With the firewall off, every listening service on this PC is reachable by every device on the network.', { real: 'Security and Maintenance raises a red message, and Intune or Group Policy normally switches it back on.' });
  cp('cp.fw.blockall', 'Block all incoming connections', 'Ignores the list of allowed apps too. A panic button for hostile networks.');
  cp('cp.fw.notify', 'Notify me when the firewall blocks a new app', 'The "Windows Security Alert: allow access?" box. A standard user cannot say yes; the prompt needs an administrator.');
  cp('cp.fw.restore', 'Restore defaults', 'Throws away all local firewall changes: profiles on, allowed-apps list as shipped. Rules from Group Policy are not affected.', { cmd: 'netsh advfirewall reset' });
  cp('cp.fw.advanced', 'Advanced settings', 'The full firewall console: every single inbound and outbound rule with its program, port and profile.', { real: 'Second line works here; rules for many PCs are created in Group Policy or Intune, not on each PC.', cmd: 'wf.msc' });
  cp('cp.fw.inbound', 'Inbound Rules', 'What may connect <b>to</b> this PC. Everything not listed is blocked.', { cmd: 'Get-NetFirewallRule -Direction Inbound -Enabled True' });
  cp('cp.fw.outbound', 'Outbound Rules', 'What this PC may connect to. By default everything is allowed, which is why browsing works without any rule.');
  cp('cp.fw.change', 'Change settings', 'Unlocks the tick boxes. Needs administrator rights.');
  cp('cp.fw.list', 'Allowed apps and features', 'Each row is a group of firewall rules. Ticked = other computers may start a connection to it on that type of network.');
  cp('cp.fw.rule', 'Allowed app', 'Tick a network type to allow incoming connections for this feature there. <b>Remote Desktop</b> is TCP 3389, <b>File and Printer Sharing</b> is TCP 445 plus ping.', { warn: 'Think twice before ticking Public.', cmd: 'Enable-NetFirewallRule -DisplayGroup "Remote Desktop"' });
  cp('cp.fw.gpo', 'Managed by Group Policy', 'This rule is delivered by a Group Policy Object and is greyed out: it cannot be changed on the PC. It is what lets IT manage the PC remotely (PowerShell remoting, Services and Event Viewer from another computer).', { real: '"For your security, some settings are managed by your system administrator" is the sign that a policy owns the setting. Change it in the GPO, not here.', cmd: 'gpresult /r' });
  cp('cp.fw.details', 'Details', 'Shows what the selected feature is for.');
  cp('cp.fw.another', 'Allow another app', 'Adds a rule for a program you browse to. In a company this is done centrally so every PC gets the same rule.');
  cp('cp.fw.risk', 'What are the risks?', 'Every allowed app is a door into the PC. If that program has a security hole, anything on the network can reach it. Allow as little as possible, on as few network types as possible.');

  // ---- Programs and Features -------------------------------------------------------
  cp('cp.app.list', 'Installed programs', 'Every desktop program installed on this PC with publisher, install date, size and version. Select one to get its Uninstall, Change or Repair buttons.', { real: 'Sort by <b>Installed On</b> when a PC "was fine until last week": the newest entries are your suspects.', cmd: 'Get-Package' });
  cp('cp.app.row', 'Installed program', 'Select it to act on it. The version number is what a software vendor\'s support will ask for first.');
  cp('cp.app.unwanted', 'Unwanted software', 'A program nobody in IT installed. These arrive bundled with "free" downloads, start with Windows, show adverts and slow the PC down.', { real: 'Remove it, then ask how it got there: a user who could install it has more rights than they should.' });
  cp('cp.app.uninstall', 'Uninstall', 'Runs the program\'s own uninstaller. Needs administrator rights.', { real: 'Software deployed by Intune comes back at the next sync; to remove that for good, remove the assignment in Intune.', cmd: 'winget uninstall "name"' });
  cp('cp.app.change', 'Change', 'Opens the program\'s installer to add or remove parts. For Microsoft 365 it offers Quick Repair and Online Repair.');
  cp('cp.app.repair', 'Repair', 'Puts missing or damaged program files back without touching the user\'s data. For Microsoft 365: <b>Quick Repair</b> takes minutes and needs no internet; <b>Online Repair</b> downloads and reinstalls Office.', { real: 'Try Quick Repair first. Online Repair needs a stable connection for 15–40 minutes and signs the user out of Office.' });
  cp('cp.app.updates', 'View installed updates', 'The Windows updates on this PC with their KB numbers and install dates.', { real: 'The KB number is how you match "it broke on Wednesday" to "KB5046633 was installed on Wednesday".', cmd: 'Get-HotFix' });
  cp('cp.app.update', 'Installed update', 'One Windows update. KB + number is its article in Microsoft\'s knowledge base.');
  cp('cp.app.upduninstall', 'Uninstall an update', 'Removes one update. A last resort for a single PC, and only until the fixed version arrives.', { warn: 'Security updates are removed only with second line\'s agreement.', cmd: 'wusa /uninstall /kb:5046633' });
  cp('cp.app.features', 'Turn Windows features on or off', 'Optional parts of Windows: .NET Framework 3.5, Hyper-V, Telnet Client, Windows Subsystem for Linux, the old SMB 1.0 protocol and more.', { cmd: 'optionalfeatures' });
  cp('cp.app.network', 'Install a program from the network', 'Programs published through Active Directory would appear here. Brightwave publishes software in the Company Portal (Intune) instead.');
  cp('cp.feat.net35', '.NET Framework 3.5', 'A runtime that older business programs need. Windows downloads it from Windows Update when you tick it, so it fails without internet access.', { real: 'The classic first-day request from Finance: "the accounting tool says it needs .NET 3.5".', cmd: 'DISM /Online /Enable-Feature /FeatureName:NetFx3 /All' });
  cp('cp.feat.hyperv', 'Hyper-V', 'Microsoft\'s virtual machines. On an IT PC it is useful for testing; it needs a restart and a processor with virtualisation switched on in the BIOS.');
  cp('cp.feat.telnet', 'Telnet Client', 'A tiny tool technicians use for one purpose: testing whether a port answers, as in <code>telnet mailserver 25</code>.', { real: 'PowerShell does the same without installing anything.', cmd: 'Test-NetConnection bw-fs01 -Port 445' });
  cp('cp.feat.wsl', 'Windows Subsystem for Linux', 'Runs Linux command-line tools inside Windows. For developers and administrators; needs a restart.', { cmd: 'wsl --install' });
  cp('cp.feat.smb1', 'SMB 1.0/CIFS File Sharing Support', 'The 1980s version of Windows file sharing. Off by default since 2017 because it has no protection against tampering and was the path the WannaCry ransomware used to spread.', { warn: 'Turn it on only for a device that cannot be replaced, with a documented exception and an end date. The right fix is updating or replacing the old scanner or NAS.', cmd: 'Get-WindowsOptionalFeature -Online -FeatureName SMB1Protocol' });
  cp('cp.feat.other', 'Windows feature', 'An optional part of Windows. Tick to install, untick to remove; a filled box means only some of its sub-features are on.');
  cp('cp.feat.restart', 'Restart now', 'Some features load at start-up and need a restart to finish installing. Agree the time with the user.');

  // ---- Devices and Printers --------------------------------------------------------
  cp('cp.pr.bar', 'Command bar', 'Add a device or printer; with a printer selected: its queue, the print server properties, and Remove device.');
  cp('cp.pr.devices', 'Devices', 'The PC itself and what is plugged into it. Right-click the PC for shortcuts to its network, sound, mouse and system settings.');
  cp('cp.pr.pc', 'This PC', 'The computer you are looking at. Double-click for its System Properties.');
  cp('cp.pr.device', 'Connected device', 'A monitor, keyboard, mouse, webcam or headset. Its driver details are in Device Manager.');
  cp('cp.pr.printers', 'Printers', 'The printers this user can print to. The green tick marks the default printer.');
  cp('cp.pr.net', 'Network printer', 'A printer shared from the print server <b>BW-PRINT01</b>. The PC sends the document to the server; the server queues it and passes it to the printer.', { real: 'Because the queue is on the server, a jam there stops printing for everyone, and a problem on one PC only is usually the connection or driver on that PC.' });
  cp('cp.pr.local', 'Local printer', 'A "printer" that is really a program: it turns the print-out into a PDF file or a OneNote page.', { real: 'Printing to PDF is the quick test for "is it the printer or the document?": if the PDF looks right, the program is fine.' });
  cp('cp.pr.spooler', 'No printers shown', 'The <b>Print Spooler</b> service is not running on this PC. Without it Windows cannot list, add or use any printer, so the list is empty and "Add a printer" fails with error 0x000006ba.', { real: 'Start the service again (Services, or the command below). If it stops again within seconds, a corrupt job in <code>C:\\Windows\\System32\\spool\\PRINTERS</code> or a bad driver is crashing it.', cmd: 'Restart-Service Spooler' });
  cp('cp.pr.adddev', 'Add a device', 'Searches for Bluetooth and network devices that announce themselves.');
  cp('cp.pr.add', 'Add a printer', 'Searches the network for shared printers and connects the one you choose: the driver is downloaded from the print server.', { real: 'Standard printers arrive by Group Policy or Intune. Adding by hand is for the exception: a visitor to another floor, a new colleague before the policy has applied.', cmd: 'Add-Printer -ConnectionName \\\\BW-PRINT01\\Floor1-Mono' });
  cp('cp.pr.found', 'Printers found', 'Shared printers the search found that this user does not have yet.');
  cp('cp.pr.notlisted', 'The printer that I want isn\'t listed', 'Add a printer by typing its share name, <code>\\\\server\\printer</code>, or its IP address.');
  cp('cp.pr.byname', 'Select a shared printer by name', 'Type the path of the printer on the print server, for example <code>\\\\BW-PRINT01\\Floor2-Colour</code>. "Access is denied" means the user is not in the group that may use that printer.');
  cp('cp.pr.byip', 'Other ways to add a printer', 'By IP address, Bluetooth or with manual settings. These connect the PC straight to the printer and bypass the print server, which is why a managed office avoids them.');
  cp('cp.pr.queue', 'See what\'s printing', 'The print queue: documents waiting to print, their owner, size and status. From here a document can be paused, restarted or cancelled.', { real: 'A document stuck at "Error" or "Deleting" at the top of the queue blocks everything behind it. Cancel it; if it will not go, restart the Print Spooler.' });
  cp('cp.pr.default', 'Set as default printer', 'The printer programs use when the user simply presses Print.', { real: 'Windows 11 can change the default by itself to the last printer used ("Let Windows manage my default printer"). Turn that off for users who complain their print-outs land on the wrong floor.' });
  cp('cp.pr.prefs', 'Printing preferences', 'This user\'s own defaults for the printer: double-sided, colour, paper size.');
  cp('cp.pr.props', 'Printer properties', 'Everything about the printer connection: name and location, port, driver, sharing and who may print. Also the <b>Print Test Page</b> button.');
  cp('cp.pr.test', 'Print Test Page', 'Sends a standard page straight from Windows. If it prints, the PC, network, print server, driver and printer all work, and the problem is in the program or document the user prints from.');
  cp('cp.pr.sharing', 'Sharing', 'Whether this PC shares the printer onward to others. Company printers are shared from the print server only.');
  cp('cp.pr.ports', 'Ports', 'Where the print-out is sent. For a network printer on the server this is a Standard TCP/IP port with the printer\'s IP address.', { real: '"The printer got a new IP address and nothing prints" is repaired here, on the print server, once for everybody.' });
  cp('cp.pr.advanced', 'Advanced', 'Driver, availability hours and spooling. "Spool print documents" hands the job to Windows so the program is free again at once.');
  cp('cp.pr.security', 'Security', 'Which groups may print, manage documents or manage the printer.');
  cp('cp.pr.remove', 'Remove device', 'Removes the printer from this user\'s profile. Remove-and-add-again clears a damaged connection or an outdated driver.', { cmd: 'Remove-Printer -Name "\\\\BW-PRINT01\\Floor1-Mono"' });
  cp('cp.pr.devremove', 'Remove device', 'Uninstalls the device\'s driver. It is detected and installed again when next plugged in.');
  cp('cp.pr.server', 'Print server properties', 'Settings of the print system of <b>this</b> computer: paper forms, ports, installed drivers and the spool folder.', { cmd: 'printmanagement.msc' });
  cp('cp.pr.drivers', 'Drivers', 'The printer drivers installed on this computer. A faulty one can crash the Print Spooler every time it starts.');
  cp('cp.pr.spoolfolder', 'Spool folder', 'Where waiting print jobs are stored as files. Emptying it (with the spooler stopped) clears a queue that cannot be cleared any other way.');
  cp('cp.q.printer', 'Printer menu', 'Commands for the whole queue: set as default, pause, cancel all documents, properties.');
  cp('cp.q.document', 'Document menu', 'Commands for the selected document: pause, resume, restart, cancel.');
  cp('cp.q.view', 'View menu', 'Refresh the list.');
  cp('cp.q.pause', 'Pause Printing', 'Holds every document in the queue. "Paused" then appears in the title bar.');
  cp('cp.q.cancel', 'Cancel documents', 'Removes waiting documents from the queue. A user can cancel their own; cancelling other people\'s needs the "Manage documents" permission.');

  // ---- Credential Manager and User Accounts ----------------------------------------
  cp('cp.cred.web', 'Web Credentials', 'Passwords the browser engine of Windows has saved for websites.');
  cp('cp.cred.win', 'Windows Credentials', 'User names and passwords for servers and shares (<b>Windows Credentials</b>) and sign-in tokens that programs keep for themselves (<b>Generic Credentials</b>).', { cmd: 'cmdkey /list' });
  cp('cp.cred.entry', 'Saved credential', 'One saved sign-in. Click to open it: address, user name and the date it was last changed. The password is never shown here.');
  cp('cp.cred.stale', 'A stale saved credential', 'This entry belongs to <b>another person\'s account</b> and has not changed for months. Windows offers it to the file server every time this PC reconnects — with a password that is no longer valid. Each attempt counts as a wrong password for that account.', { real: 'The classic cause of an account that locks again an hour after every unlock. The lockout event on the domain controller (ID 4740) names the "caller computer": go to that PC and look here.', warn: 'Do not edit it with a guessed password. Remove it.', cmd: 'cmdkey /delete:BW-FS01' });
  cp('cp.cred.show', 'Show', 'Reveals a saved web password after the user proves who they are with their own PIN or password.', { warn: 'That is for the user to do, never for IT. You do not need a user\'s password for any support task.' });
  cp('cp.cred.edit', 'Edit', 'Replace the saved user name and password for this address.');
  cp('cp.cred.remove', 'Remove', 'Deletes the saved sign-in. Windows or the program will ask again next time.', { real: 'Removing the Office and OneDrive entries is the standard cure for "Office keeps asking me to sign in" after a password change.' });
  cp('cp.cred.add', 'Add a Windows credential', 'Save a user name and password for a server, so Windows sends them automatically.', { warn: 'Every saved password is a future lockout when that password changes.', cmd: 'cmdkey /add:server /user:DOMAIN\\name /pass' });
  cp('cp.cred.cert', 'Certificate-based credentials', 'Sign-in with a certificate or smart card instead of a password.');
  cp('cp.cred.generic', 'Generic credentials', 'Entries programs create for their own use. You remove them far more often than you add them.');
  cp('cp.cred.backup', 'Back up / Restore Credentials', 'Saves the Windows credentials to a protected file, or loads them from one.');
  cp('cp.usr.account', 'The signed-in account', 'Who is signed in on this PC: display name, domain\\user name and whether the account is a <b>standard user</b> or an <b>administrator</b> of this PC.', { real: 'Employees are standard users. That single decision prevents most malware installs.', cmd: 'whoami /groups' });
  cp('cp.usr.pcsettings', 'Make changes to my account in PC settings', 'Opens Settings › Accounts.');
  cp('cp.usr.type', 'Change your account type', 'On a stand-alone PC this switches an account between Standard and Administrator. On a domain PC, admin rights come from membership of the local Administrators group, which the company sets centrally.', { warn: '"Make me admin so I can install it myself" is a request to refuse politely.' });
  cp('cp.usr.manage', 'Manage another account', 'The accounts that exist on this PC.');
  cp('cp.usr.uac', 'User Account Control settings', 'How insistently Windows asks before something changes the system: four levels from "Always notify" to "Never notify". The default is the third.', { warn: '"Never notify" lets programs change the system silently. Company policy keeps UAC on.', cmd: 'UserAccountControlSettings' });
  cp('cp.usr.laps', 'BWAdmin (local administrator)', 'The built-in local administrator account, renamed. <b>Windows LAPS</b> gives it a different random password on every PC and changes it regularly; the current password is stored with the device in Entra ID / Intune.', { real: 'You need it when a PC cannot reach the domain at all (broken trust, no network) and a domain account cannot sign in.', cmd: 'Get-LapsADPassword -Identity BW-LT-001' });
  cp('cp.usr.guest', 'Guest account', 'An account without a password for visitors. Disabled on every company PC.');
  cp('cp.usr.add', 'Add a user account', 'Creates a <b>local</b> account that exists on this PC only. Company PCs use domain accounts instead.');
  cp('cp.usr.netplwiz', 'User Accounts (netplwiz)', 'The older, more direct account dialog: which users and groups have access to this PC and in which local group they are.', { cmd: 'netplwiz' });
  cp('cp.usr.localadmins', 'Local group membership', 'Who is in the PC\'s <b>Administrators</b> group and therefore may change anything on it. Expect: the local admin account, Domain Admins and the IT team — and nobody else.', { real: 'A user\'s name in this list is a finding: remove it and find out who added it.', cmd: 'Get-LocalGroupMember Administrators' });
  cp('cp.usr.lusrmgr', 'Local Users and Groups', 'The management console for accounts and groups that exist on this one PC.', { cmd: 'lusrmgr.msc' });
  cp('cp.usr.cad', 'Require Ctrl+Alt+Delete', 'Makes users press Ctrl+Alt+Delete before the sign-in box appears, so a fake sign-in screen cannot intercept the password.');
  cp('cp.usr.resetdisk', 'Create a password reset disk', 'Works for local accounts only. Domain users reset passwords through the helpdesk or self-service.');
  cp('cp.usr.certs', 'Certificates', 'The user\'s digital certificates: used to prove identity to Wi-Fi, VPN and Microsoft 365, and to encrypt files and email.', { real: 'Look at the expiry dates when Wi-Fi or VPN stops working for one user overnight.', cmd: 'certmgr.msc' });

  // ---- System Properties -----------------------------------------------------------
  cp('cp.sys.window', 'System Properties', 'The classic five-tab dialog: computer name and domain, hardware, performance and profiles, System Restore, and remote access.', { cmd: 'sysdm.cpl' });
  cp('cp.sys.name', 'Computer Name', 'The name this PC has on the network. The full name is the computer name plus the domain: BW-LT-001.brightwave.local.', { cmd: 'hostname' });
  cp('cp.sys.domain', 'Domain', 'The Active Directory domain this PC is a member of. Membership is what lets company accounts sign in and Group Policy apply.', { cmd: '(Get-CimInstance Win32_ComputerSystem).Domain' });
  cp('cp.sys.netid', 'Network ID', 'A wizard version of the Change button.');
  cp('cp.sys.change', 'Change (rename / join a domain)', 'Rename the PC, or move it between a domain and a workgroup. This is also where a PC with a <b>broken trust relationship</b> is rejoined to the domain.', { real: 'Rejoining needs a restart and an account allowed to join computers. The faster repair, without a restart, is the PowerShell command below, run as a local administrator on the PC.', warn: 'Do not "leave to a workgroup and join again" out of habit: it resets the computer account and can orphan the user\'s profile.', cmd: 'Test-ComputerSecureChannel -Repair -Credential BRIGHTWAVE\\amorgan' });
  cp('cp.sys.workgroup', 'Workgroup', 'A PC in a workgroup stands alone: only its own local accounts can sign in. Choosing this takes the PC out of the domain.');
  cp('cp.sys.hardware', 'Hardware', 'Shortcuts to Device Manager and the device installation settings.');
  cp('cp.sys.devinst', 'Device Installation Settings', 'Whether Windows may download drivers and manufacturer apps for new devices automatically.');
  cp('cp.sys.advanced', 'Advanced', 'Performance options, user profiles, start-up and recovery, and environment variables.', { cmd: 'SystemPropertiesAdvanced' });
  cp('cp.sys.perf', 'Performance Options', 'Visual effects (animations, shadows). "Adjust for best performance" switches them all off; it helps a little on very old hardware and over slow remote connections.');
  cp('cp.sys.pagefile', 'Virtual memory', 'The paging file: disk space Windows uses when RAM is full. Leave it on "automatically manage".');
  cp('cp.sys.dep', 'Data Execution Prevention', 'A protection that stops code running from memory areas meant for data. On, and left alone.');
  cp('cp.sys.profiles', 'User Profiles', 'Every user who has signed in on this PC has a profile: a folder under C:\\Users with their desktop, documents, settings and program caches. This list shows them with their size.', { real: 'The correct place to delete a profile (it removes folder and registry entry together) — to free disk space on a shared PC, or to give a user with a corrupt profile a fresh start.' });
  cp('cp.sys.profold', 'Account Unknown', 'A profile whose account no longer exists in Active Directory: someone who has left the company. It still takes up disk space.', { real: 'Before deleting on a real PC, check with the manager whether anything in it is needed. Company data should be in OneDrive or on the file server, but verify.' });
  cp('cp.sys.profdel', 'Delete profile', 'Removes the selected profile from the PC. Not possible for the user who is signed in.', { warn: 'Everything stored only in that profile is gone for good.' });
  cp('cp.sys.startup', 'Start-up and Recovery', 'What Windows does when it crashes (a blue screen): write an event, save a memory dump, restart.');
  cp('cp.sys.autorestart', 'Automatically restart', 'After a blue screen the PC restarts by itself. Untick it to keep the blue screen on display long enough to read the stop code.');
  cp('cp.sys.env', 'Environment Variables', 'Named values every program can read, such as %TEMP%, %USERPROFILE% and %PATH%.', { cmd: 'Get-ChildItem Env:' });
  cp('cp.env.user', 'User variables', 'Apply to this user only. No administrator rights needed.');
  cp('cp.env.system', 'System variables', 'Apply to every user and service on the PC. Changing them needs administrator rights.');
  cp('cp.env.path', 'Path', 'The list of folders Windows searches when you type a command name. A program whose folder is missing from Path "is not recognised as an internal or external command".', { warn: 'Add to it; never replace it. An emptied Path breaks half of Windows.', cmd: '$env:Path -split ";"' });
  cp('cp.env.new', 'New / Edit / Delete', 'Create, change or remove a user variable. Programs see the change the next time they start.', { cmd: 'setx NAME "value"' });
  cp('cp.sys.protection', 'System Protection', 'Controls <b>restore points</b>: snapshots of system files, drivers and the registry that Windows takes before updates and installs.');
  cp('cp.sys.restore', 'System Restore', 'Takes the system files, drivers, installed programs and registry back to an earlier restore point. Personal files are not touched.', { real: 'Useful straight after a bad driver or program install. It needs about 20 minutes and a restart, and it cannot be interrupted.', cmd: 'rstrui' });
  cp('cp.sys.spconfig', 'Configure', 'Turn system protection on or off for the drive and set how much disk space restore points may use.');
  cp('cp.sys.spcreate', 'Create a restore point', 'Take a snapshot now, before a risky change.', { cmd: 'Checkpoint-Computer -Description "Before driver"' });
  cp('cp.sys.remote', 'Remote', 'Whether other computers may connect to this one with Remote Assistance or Remote Desktop.', { cmd: 'SystemPropertiesRemote' });
  cp('cp.sys.ra', 'Remote Assistance', 'The older invitation-based screen sharing. Quick Assist has replaced it.', { cmd: 'msra' });
  cp('cp.sys.rdp', 'Remote Desktop', 'Lets an authorised person sign in to this PC from another computer and work in their own session. The user at the PC is locked out meanwhile.', { real: 'On servers it is always on. On workstations it is off unless there is a reason, such as a PC in a locked room.', cmd: 'mstsc /v:BW-LT-001' });
  cp('cp.sys.nla', 'Network Level Authentication', 'The person connecting must prove who they are <b>before</b> the remote screen is shown. Keep it ticked.');
  cp('cp.sys.rdpusers', 'Select Users', 'Who may connect by Remote Desktop besides administrators: the members of the local group "Remote Desktop Users".');
  cp('cp.sys.msinfo', 'System Information', 'A long read-only report of hardware and Windows: model, BIOS version, memory, boot mode, Secure Boot.', { real: 'File › Export gives a text file you can attach to a ticket for a hardware vendor.', cmd: 'msinfo32' });

  // ---- Power Options ---------------------------------------------------------------
  cp('cp.pw.plan.bal', 'Balanced', 'Full speed when needed, energy saving when idle. The right plan for almost everybody.');
  cp('cp.pw.plan.save', 'Power saver', 'Dims the screen and slows the processor to stretch the battery.', { real: 'Left on by accident it is a cause of "my laptop is slow today".' });
  cp('cp.pw.plan.high', 'High performance', 'Never slows anything down. Costs battery life and makes laptops hot and loud.', { cmd: 'powercfg /setactive SCHEME_MIN' });
  cp('cp.pw.plansettings', 'Change plan settings', 'When the display turns off and when the PC goes to sleep.');
  cp('cp.pw.buttons', 'Choose what the power buttons do', 'What pressing the power button does: shut down, sleep, hibernate or nothing. This page also holds the Fast start-up switch.');
  cp('cp.pw.lid', 'When I close the lid', 'What a laptop does when it is closed. "Sleep" is the safe choice; "Do nothing" is for laptops used closed on a dock with an external screen.');
  cp('cp.pw.unlock', 'Change settings that are currently unavailable', 'Unlocks the shut-down settings below. Needs administrator rights.');
  cp('cp.pw.fast', 'Turn on fast start-up', 'With this on, <b>Shut down</b> does not fully shut Windows down: it saves the system core to disk and reloads it at the next start. Only <b>Restart</b> gives a clean start.', { real: 'The reason "I shut it down every night" PCs show an up time of 40 days in Task Manager, and why "have you restarted?" must mean <b>Restart</b>, not Shut down. Many companies switch it off by policy.', cmd: 'powercfg /h off' });
  cp('cp.pw.menu', 'Power menu entries', 'Which of Sleep, Hibernate and Lock appear in the Start menu\'s power button.');
  cp('cp.pw.save', 'Save changes', 'Applies the choices on this page.');
  cp('cp.pw.display', 'Turn off the display', 'How long the PC waits without input before the screen goes dark.');
  cp('cp.pw.sleep', 'Put the computer to sleep', 'How long before the PC sleeps. A sleeping PC cannot be reached remotely.', { cmd: 'powercfg /change standby-timeout-ac 30' });
  cp('cp.pw.create', 'Create a power plan', 'Make an additional plan with your own values.');
  cp('cp.pw.advanced', 'Advanced power settings', 'Every individual power setting, per plan: disk, USB selective suspend, wireless adapter, processor, lid and buttons.', { real: 'USB selective suspend and the Wi-Fi adapter\'s power saving are the two worth knowing: both can cause devices that "keep disconnecting".', cmd: 'powercfg /batteryreport' });
  cp('cp.pw.defaults', 'Restore default settings for this plan', 'Puts the display and sleep times back to the plan\'s defaults.');

  // ---- Date and Time, Region --------------------------------------------------------
  cp('cp.dt.tab', 'Date and Time', 'The current date and time of this PC, and its time zone.');
  cp('cp.dt.change', 'Change date and time', 'Sets the clock by hand. On a domain PC the clock is corrected automatically from the domain controller, so a hand-set time does not last.', { warn: 'More than five minutes away from the domain controller\'s time and Kerberos sign-in fails.' });
  cp('cp.dt.zone', 'Time zone', 'Changes how the time is displayed, not the time itself. Wrong time zone = every Outlook meeting shifted by whole hours.', { cmd: 'tzutil /g' });
  cp('cp.dt.clocks', 'Additional Clocks', 'Up to two extra clocks for other time zones in the taskbar clock\'s tooltip. Handy for colleagues who work with overseas offices.');
  cp('cp.dt.inet', 'Internet Time', 'Shows which time source the PC follows and when it last synchronised.', { real: 'On a real domain-joined PC this tab is hidden: the PC follows its domain controller automatically, and you check it with the command below.', cmd: 'w32tm /query /status' });
  cp('cp.dt.sync', 'Update now', 'Asks the time source for the time immediately. It fails when the PC cannot reach the domain controller or the domain no longer trusts the PC.', { cmd: 'w32tm /resync' });
  cp('cp.rg.formats', 'Formats', 'The regional format: how dates, times, numbers and currency are written. English (United Kingdom) writes 3 April as 03/04; English (United States) reads that as March 4.', { cmd: 'Get-Culture' });
  cp('cp.rg.examples', 'Examples', 'How today\'s date, the time and numbers look with the chosen format.');
  cp('cp.rg.language', 'Language preferences', 'Opens Settings › Time &amp; language, where display language and keyboard layouts are set.');
  cp('cp.rg.additional', 'Additional settings', 'Fine control: decimal symbol, digit grouping, list separator, measurement system.', { real: 'The list separator decides the column separator Excel uses for CSV files.' });
  cp('cp.rg.admin', 'Administrative', 'Copies the current user\'s language and format settings to the sign-in screen and to new users.');
  cp('cp.rg.locale', 'System locale', 'The language used for old, non-Unicode programs. Changing it needs a restart.');

  // ---- Sound, Mouse, Keyboard --------------------------------------------------------
  cp('cp.snd.playback', 'Playback', 'Every device that can play sound: speakers, headset, monitor. One of them is the <b>Default Device</b>; the green bars beside it move while sound is playing.', { real: 'First check for "no sound": is the default device the one the user is listening to? A docking station or monitor often takes over the default without asking.', cmd: 'mmsys.cpl' });
  cp('cp.snd.recording', 'Recording', 'Every microphone. Speak, and the bars beside the working one move. The default device is what Teams and other programs use unless told otherwise.', { real: '"They cannot hear me": wrong default microphone, a muted headset, or microphone access switched off under Settings › Privacy &amp; security › Microphone.' });
  cp('cp.snd.device', 'Audio device', 'Right-click for Test, Disable, Set as Default Device and Properties. Double-click for Properties.');
  cp('cp.snd.default', 'Default Device', 'The device Windows uses for sound unless a program chooses another.');
  cp('cp.snd.disabled', 'Disable / Enable', 'A disabled device is hidden from every program. It is only listed here because "Show Disabled Devices" is ticked.', { real: 'A microphone that "has vanished" was usually disabled here or in Device Manager.' });
  cp('cp.snd.setdefault', 'Set Default', 'Makes the selected device the one Windows uses.');
  cp('cp.snd.configure', 'Configure', 'Speaker set-up with a test tone for playback devices; the microphone wizard for recording devices.');
  cp('cp.snd.test', 'Test', 'Plays a tone on the left and right speaker in turn, or shows the input level of a microphone. Proves the device works before you look at the program.');
  cp('cp.snd.props', 'Properties', 'The device\'s driver, its volume level and its format settings.');
  cp('cp.snd.levels', 'Levels', 'The volume of this one device, and its mute button. Separate from the volume in the taskbar and from the volume inside each program.');
  cp('cp.snd.exclusive', 'Exclusive Mode', 'Lets one program take the device for itself. Unticking it is a known fix when sound cuts out as soon as a second program plays something.');
  cp('cp.snd.sounds', 'Sounds', 'The sound scheme: which sound plays for which Windows event.');
  cp('cp.snd.comms', 'Communications', 'What Windows does to other sound when a call starts. The default turns everything else down by 80%.', { real: '"My music goes quiet whenever I am in a Teams call and stays quiet" is this setting. "Do nothing" ends it.' });
  cp('cp.ms.buttons', 'Buttons', 'Which button is the primary one, how fast a double-click must be, and ClickLock (drag without holding the button).');
  cp('cp.ms.swap', 'Switch primary and secondary buttons', 'Swaps left and right click, for left-handed use.', { real: 'Ticked by accident, it produces the ticket "my left click opens a menu".' });
  cp('cp.ms.dbl', 'Double-click speed', 'How quickly the second click must follow. Too fast, and some users can no longer open anything by double-clicking. Double-click the folder to test.');
  cp('cp.ms.pointers', 'Pointers', 'The look and size of the mouse pointer. Larger schemes help users who lose the pointer on big screens.');
  cp('cp.ms.speed', 'Pointer speed', 'How far the pointer moves for a given hand movement.');
  cp('cp.ms.precise', 'Enhance pointer precision', 'Mouse acceleration: slow movements are made finer, fast ones longer. Most office users like it on.');
  cp('cp.ms.ctrl', 'Show location of pointer when I press CTRL', 'Draws circles around the pointer when Ctrl is pressed. A kindness for anyone presenting or using several monitors.');
  cp('cp.ms.wheel', 'Wheel', 'How many lines one notch of the wheel scrolls.');
  cp('cp.ms.hardware', 'Hardware', 'The pointing devices Windows has found. Properties leads to Device Manager.');
  cp('cp.kb.speed', 'Character repeat', 'How long a key must be held before it repeats, and how fast it then repeats.');
  cp('cp.kb.blink', 'Cursor blink rate', 'How fast the text cursor blinks.');
  cp('cp.kb.hardware', 'Hardware', 'The keyboards Windows has found.');

  // ---- Internet Options --------------------------------------------------------------
  cp('cp.in.general', 'General', 'Home page, start-up behaviour and browsing history of the Internet Explorer engine.');
  cp('cp.in.home', 'Home page', 'The page that opens first. On company PCs it is set by Group Policy, which is why it is greyed out.');
  cp('cp.in.history', 'Browsing history', 'Temporary files, cookies, history and saved form data of the Internet Explorer engine. Deleting them fixes pages that show old content or loop at sign-in.', { real: 'Edge and Chrome keep their own data: Ctrl+Shift+Delete inside the browser.', cmd: 'RunDll32.exe InetCpl.cpl,ClearMyTracksByProcess 8' });
  cp('cp.in.security', 'Security', 'Websites are sorted into four <b>zones</b>, each with its own security level.');
  cp('cp.in.zones', 'Zones', '<b>Internet</b> = everything else. <b>Local intranet</b> = the company\'s own sites, where Windows signs the user in automatically. <b>Trusted sites</b> = named sites given extra freedom. <b>Restricted sites</b> = named sites given almost none.');
  cp('cp.in.trusted', 'Trusted sites', 'Sites in this list run with fewer warnings and restrictions. Entries must start with https://.', { real: 'Managed by Group Policy in most companies. A vendor\'s instruction to "add our site to Trusted sites" goes to second line, not into one PC.' });
  cp('cp.in.level', 'Security level', 'How strict the zone is. "Custom level" opens the individual switches behind it.');
  cp('cp.in.privacy', 'Privacy', 'Cookie handling and the pop-up blocker for the Internet Explorer engine.');
  cp('cp.in.popup', 'Pop-up Blocker', 'Stops sites opening extra windows. A legitimate site that needs pop-ups is added as an exception rather than switching the blocker off.');
  cp('cp.in.content', 'Content', 'Certificates and AutoComplete.');
  cp('cp.in.ssl', 'Clear SSL state', 'Forgets cached certificates and sign-in decisions. A harmless first step for certificate errors on one site.');
  cp('cp.in.connections', 'Connections', 'VPN connections and, most importantly, the <b>LAN settings</b> button with the proxy server.');
  cp('cp.in.lan', 'LAN settings', 'Whether the browser goes to the internet directly or through a <b>proxy server</b>. These settings are used by Edge, Chrome, Office and most other programs, not only by Internet Explorer.', { real: 'The place to look when "the internet does not work" but <code>ping</code> and Teams do.', cmd: 'netsh winhttp show proxy' });
  cp('cp.in.autodetect', 'Automatically detect settings', 'The browser asks the network whether there is a proxy configuration (WPAD). Normally ticked; on some networks it makes the first page load slowly.');
  cp('cp.in.pac', 'Use automatic configuration script', 'The address of a PAC file: a small script that tells the browser which proxy to use for which address. Companies with a proxy distribute this by policy.');
  cp('cp.in.proxy', 'Proxy server', 'A fixed proxy address and port. If the proxy does not exist, every page fails with ERR_PROXY_CONNECTION_FAILED.', { warn: 'A ticked proxy box that nobody remembers setting, pointing at 127.0.0.1 or an unknown address, is a mark of adware or malware. Untick it and scan the PC.' });
  cp('cp.in.programs', 'Programs', 'Browser add-ons of the Internet Explorer engine and the default programs for mail and HTML editing.');
  cp('cp.in.advanced', 'Advanced', 'A long list of individual switches, the TLS versions among them, and the Reset button.');
  cp('cp.in.tls', 'TLS versions', 'Which versions of the encryption protocol the PC may use. TLS 1.2 and 1.3 are current. TLS 1.0 and 1.1 are obsolete and off.', { real: '"Can\'t connect securely to this page" on one old internal system usually means it still speaks TLS 1.0. The fix is updating that system, not re-enabling TLS 1.0 on the PCs.' });
  cp('cp.in.reset', 'Reset', 'Puts every setting of the Internet Explorer engine back to default and disables its add-ons. Settings delivered by Group Policy stay.', { real: 'Worth trying when an Office sign-in window stays blank or a legacy site in IE mode misbehaves on a single PC.' });

  // ---- BitLocker -----------------------------------------------------------------------
  cp('cp.bl.status', 'BitLocker status', 'Whether the Windows drive is encrypted. <b>On</b>: the disk is unreadable outside this PC. <b>Suspended</b>: encrypted, but the key is temporarily unprotected. <b>Off</b>: anyone with the disk can read it.', { cmd: 'manage-bde -status C:' });
  cp('cp.bl.on', 'Turn on BitLocker', 'Encrypts the drive in the background while the PC is in use. The key is sealed in the TPM chip and the recovery key saved to Entra ID.', { cmd: 'Enable-BitLocker -MountPoint C: -TpmProtector' });
  cp('cp.bl.off', 'Turn off BitLocker', 'Decrypts the whole drive. The device then breaks the company\'s compliance policy.', { warn: 'Almost never the right answer. For firmware or hardware work, <b>suspend</b> instead.' });
  cp('cp.bl.suspend', 'Suspend / Resume protection', 'Leaves the data encrypted but lets the PC start without checking the TPM, until the next restart. Use it before a BIOS/firmware update or a hardware change, so the PC does not ask for the recovery key afterwards.', { cmd: 'Suspend-BitLocker -MountPoint C: -RebootCount 1' });
  cp('cp.bl.backup', 'Back up your recovery key', 'The recovery key is 48 digits that unlock the drive when the normal start-up check fails. On company devices it is escrowed to the device\'s record in Entra ID / Intune.', { real: 'A user on the phone with a blue "Enter the recovery key" screen: confirm who they are, compare the <b>Key ID</b> on their screen with the one in the portal, read out the key, then find out what triggered it.', cmd: 'manage-bde -protectors -get C:' });
  cp('cp.bl.togo', 'BitLocker To Go', 'Encrypts USB sticks with a password, so a lost stick is not a data leak.');
  cp('cp.bl.tpm', 'TPM Administration', 'The Trusted Platform Module: a chip on the mainboard that holds the BitLocker key and releases it only to an unmodified start-up.', { cmd: 'tpm.msc' });
  cp('cp.bl.disk', 'Disk Management', 'The disks and partitions of this PC.', { cmd: 'diskmgmt.msc' });

  // ---- Security and Maintenance, Troubleshooting, Recovery, backups -------------------
  cp('cp.sm.security', 'Security', 'The state of the protections Windows watches: firewall, antivirus, internet security settings, User Account Control.');
  cp('cp.sm.firewall', 'Network firewall', 'On or off for the network profile the PC is using now. Off raises a red message with a button to turn it back on.');
  cp('cp.sm.virus', 'Virus protection', 'Which antivirus is active and whether it is up to date. Here: Microsoft Defender Antivirus, built into Windows and managed from Intune.', { cmd: 'Get-MpComputerStatus' });
  cp('cp.sm.update', 'Windows Update message', 'Updates are waiting, or a restart is needed to finish installing them. The button opens Windows Update in Settings.');
  cp('cp.sm.maintenance', 'Maintenance', 'Housekeeping: problem reports, Automatic Maintenance, drive status, device software.');
  cp('cp.sm.automaint', 'Automatic Maintenance', 'A daily task (02:00 by default, or the next time the PC is idle) that runs updates, security scans and disk optimisation.', { real: '"My PC is slow for ten minutes every morning" can be this catching up after a night switched off.' });
  cp('cp.sm.drive', 'Drive status', 'Windows\' own check of the disk\'s file system. "All drives are working properly" is what you want to read.', { cmd: 'chkdsk C: /scan' });
  cp('cp.sm.reliability', 'Reliability history', 'A day-by-day timeline of program crashes, Windows failures, and software installs and removals, with a stability score from 1 to 10.', { real: 'The fastest way to answer "since when?": find the day the red crosses begin, then look at what was installed just before.', cmd: 'perfmon /rel' });
  cp('cp.sm.settings', 'Change Security and Maintenance settings', 'Which kinds of messages this page shows. Hiding a message does not solve it.');
  cp('cp.ts.all', 'Troubleshooters', 'Small wizards that test for known faults in one area and repair the simple ones. They can restart a service, re-enable an adapter or reset a setting; they cannot repair anything outside the PC.', { real: 'Good first step, especially over the phone: the user can run one alone. Read the result line — "Not fixed" and "couldn\'t identify the problem" both mean: keep looking.' });
  cp('cp.ts.printer', 'Printer troubleshooter', 'Checks the Print Spooler service, the printer connection and the queue. It restarts a stopped spooler.', { cmd: 'msdt.exe /id PrinterDiagnostic' });
  cp('cp.ts.net', 'Network troubleshooter', 'Checks adapter, address, gateway and DNS, and renews the address. It cannot help when the DHCP server itself is down.');
  cp('cp.ts.update', 'Windows Update troubleshooter', 'Resets the Windows Update components when updates fail to download or install. It reports waiting updates but does not install them.');
  cp('cp.ts.audio', 'Audio troubleshooter', 'Checks whether the audio service runs, a device is disabled or the volume is muted.');
  cp('cp.ts.compat', 'Program Compatibility Troubleshooter', 'For an old program that will not run: tries settings that imitate an earlier version of Windows.');
  cp('cp.ts.maint', 'Maintenance and power troubleshooters', 'Remove unused shortcuts and broken links, or check the power plan for settings that waste energy.');
  cp('cp.ts.history', 'View history', 'The troubleshooters that were run on this PC and what they found.');
  cp('cp.ts.friend', 'Get help from a friend', 'Opens Windows Remote Assistance, the predecessor of Quick Assist.');
  cp('cp.rc.drive', 'Create a recovery drive', 'Makes a bootable USB stick that can repair or reinstall Windows on a PC that no longer starts.', { cmd: 'RecoveryDrive' });
  cp('cp.rc.reset', 'Reset this PC', 'Reinstalls Windows from Settings. On company PCs the equivalent is an Autopilot reset from Intune, which also brings back the company apps and policies.', { warn: 'Confirm first that the user\'s files are in OneDrive.' });
  cp('cp.fh.off', 'File History is off', 'File History would copy the user\'s libraries to an external drive every hour. No such drive is connected, and the company does not use it: personal folders are in OneDrive and shared files on the file server.', { real: 'Know where the data lives <b>before</b> a laptop dies. At Brightwave: Desktop, Documents and Pictures → OneDrive; department files → \\\\BW-FS01.' });
  cp('cp.fh.drive', 'Select drive and options', 'Which drive receives the copies, which folders are left out, and how long versions are kept.');
  cp('cp.fh.restore', 'Restore personal files', 'Browse earlier versions of files by date and restore them. For files in OneDrive use <b>Version history</b> instead.');
  cp('cp.bk.setup', 'Windows Backup (Windows 7)', 'The old scheduled backup to an external disk. Present only so that old backups can still be opened.');
  cp('cp.bk.image', 'System image / repair disc', 'A copy of the whole drive, or a boot disc. Deprecated by Microsoft; company PCs are rebuilt from Intune instead of restored from images.');

  // ---- Indexing Options, Mail, Default Programs ---------------------------------------
  cp('cp.ix.window', 'Indexing Options', 'Windows Search builds a catalogue (the <b>index</b>) of file names, file contents and Outlook items so that searching is instant. This window shows how big it is and what it covers.');
  cp('cp.ix.status', 'Indexing status', '"Indexing complete" means the catalogue is up to date. A count that stays far too low, or never finishes, points to a damaged index.');
  cp('cp.ix.locations', 'Included locations', 'What is catalogued: the Start menu, the user folders and <b>Microsoft Outlook</b>.', { real: 'If Outlook is missing from this list, Outlook search returns nothing. Tick it under Modify.' });
  cp('cp.ix.advanced', 'Advanced', 'Index location, file types and the Rebuild button. Needs administrator rights.');
  cp('cp.ix.rebuild', 'Rebuild the index', 'Deletes the catalogue and builds it again from nothing.', { real: 'The standard fix for "Outlook search finds nothing" or "only finds old emails". Tell the user search will be incomplete for an hour or more, and that the PC must stay on.', warn: 'Do it once and wait. Rebuilding again because "it is still not finished" starts the hour from zero.' });
  cp('cp.ix.types', 'File Types', 'Which file extensions are catalogued, and whether their contents are read or only their names.');
  cp('cp.ml.window', 'Mail Setup', 'Outlook\'s configuration, opened from outside Outlook: accounts, data files and profiles. It works even when Outlook itself will not start.', { cmd: 'outlook.exe /profiles' });
  cp('cp.ml.accounts', 'Email Accounts', 'The mail accounts in this profile. Normally one: the user\'s Exchange Online mailbox.');
  cp('cp.ml.data', 'Data Files', 'Where Outlook keeps the mailbox on this PC. An <b>.ost</b> file is a local copy of a mailbox that lives on the server and can be rebuilt at any time. A <b>.pst</b> file is a personal archive that exists only on this disk.', { warn: 'Never delete a .pst without a backup: it is the only copy.' });
  cp('cp.ml.profiles', 'Show Profiles', 'An Outlook <b>profile</b> is the set of accounts, data files and settings Outlook starts with. Here you add, remove and choose profiles.', { real: 'Creating a new profile is the fix for an Outlook that will not start, hangs on "Loading profile" or asks for the password without end. Mail is not lost: it is on the server.' });
  cp('cp.ml.add', 'Add a profile', 'Creates a fresh, empty profile. Outlook finds the mailbox settings by itself from the email address (Autodiscover) and downloads the mailbox again.');
  cp('cp.ml.remove', 'Remove a profile', 'Deletes the profile and its local cache. Keep the old profile until the user confirms the new one works.');
  cp('cp.ml.prompt', 'Prompt for a profile to be used', 'Outlook asks which profile to open at every start. Useful while testing a new profile beside the old one.');
  cp('cp.ml.default', 'Always use this profile', 'The profile Outlook opens without asking.');
  cp('cp.df.set', 'Set your default programs', 'Choose which program opens web links, mail links, PDFs, pictures. On Windows 11 this opens Settings › Apps › Default apps.', { real: '"PDFs suddenly open in the browser" after an update is fixed there.' });
  cp('cp.df.assoc', 'Associate a file type with a program', 'Tie one extension (.pdf, .csv) or protocol (mailto:) to one program.');
  cp('cp.df.access', 'Set program access and computer defaults', 'A leftover from Windows XP with no effect on Windows 11.');

  // ---- File Explorer Options, Fonts, Ease of Access, Taskbar, Mobility Center ---------
  cp('cp.fo.general', 'General', 'What File Explorer opens on, single or double click, and the list of recent files.');
  cp('cp.fo.open', 'Open File Explorer to', '<b>Home</b> shows recent files and pinned folders; <b>This PC</b> shows drives and network locations, which many office users find clearer.');
  cp('cp.fo.click', 'Single-click to open', 'Opens items with one click, like links on a web page. Ticked by accident it makes "everything open by itself".');
  cp('cp.fo.privacy', 'Privacy', 'Whether File Explorer lists recently used files and folders. Clear wipes the list.');
  cp('cp.fo.view', 'View', 'Advanced display settings for every folder window.');
  cp('cp.fo.hidden', 'Show hidden files, folders and drives', 'Makes hidden items visible, shown slightly faded. You need it to reach <code>C:\\Users\\name\\AppData</code>, where programs keep per-user settings and caches.', { real: 'Quicker: type <code>%appdata%</code> or <code>%localappdata%</code> into the address bar and leave the setting alone.' });
  cp('cp.fo.ext', 'Hide extensions for known file types', 'Ticked (the Windows default), <i>report.docx</i> is shown as <i>report</i>.', { real: 'Untick it on your own PC. With extensions visible, <i>invoice.pdf.exe</i> gives itself away as a program.', warn: 'With extensions visible a user can rename a file and delete the extension by mistake, after which it no longer opens.' });
  cp('cp.fo.system', 'Hide protected operating system files', 'Keeps Windows\' own essential files out of sight. Untick only for a specific repair, and tick it again afterwards.');
  cp('cp.fo.search', 'Search', 'How File Explorer searches folders that are not in the index.');
  cp('cp.ft.list', 'Installed fonts', 'Every font on this PC. Double-click one for a preview.');
  cp('cp.ft.font', 'Font', 'A typeface with a sample of its letters at several sizes.', { real: 'A document that looks different on two PCs often uses a font only one of them has installed.' });
  cp('cp.ft.delete', 'Delete / Hide', 'Remove a font from the PC, or keep it installed but out of the font lists. Windows\' own fonts are protected.');
  cp('cp.ft.settings', 'Font settings', 'Hide fonts for languages you do not use, look up special characters, or download more fonts.', { cmd: 'charmap' });
  cp('cp.ft.cleartype', 'Adjust ClearType text', 'A short wizard that tunes how text edges are smoothed on this screen.', { cmd: 'cttune' });
  cp('cp.ea.quick', 'Quick access to common tools', 'The four accessibility tools people ask for most. Each can also be started with a keyboard shortcut — and switched on by accident the same way.');
  cp('cp.ea.magnifier', 'Magnifier', 'Enlarges part of the screen.', { real: '"My screen is suddenly huge and moves about" = Magnifier. Windows key + Esc ends it.', cmd: 'magnify' });
  cp('cp.ea.narrator', 'Narrator', 'Reads aloud what is on the screen, for blind and partially sighted users.', { real: '"My PC is talking to me": Ctrl + Windows key + Enter switches it off.', cmd: 'narrator' });
  cp('cp.ea.osk', 'On-Screen Keyboard', 'A keyboard on the screen that is clicked with the mouse.', { real: 'A real support tool: when a physical keyboard is dead or a key is broken, the user can still type their password.', cmd: 'osk' });
  cp('cp.ea.contrast', 'High Contrast', 'A colour scheme with strong contrast for users with low vision. Left Alt + Left Shift + Print Screen toggles it.');
  cp('cp.ea.explore', 'Explore all settings', 'Accessibility settings grouped by need: seeing, hearing, using mouse and keyboard.');
  cp('cp.ea.keyboard', 'Make the keyboard easier to use', 'Mouse Keys, Sticky Keys, Toggle Keys and Filter Keys.');
  cp('cp.ea.sticky', 'Sticky Keys', 'Lets shortcuts be typed one key at a time: Ctrl, then Alt, then Delete. Switched on by pressing Shift five times.', { real: '"My keyboard types capitals / opens menus by itself" after a pop-up was clicked away without reading: Sticky Keys.' });
  cp('cp.ea.filter', 'Filter Keys', 'Ignores brief or repeated keystrokes, for users with a tremor. Switched on by holding the right Shift key for eight seconds.', { real: '"My keyboard only works if I hold each key down" is Filter Keys, not a broken keyboard.' });
  cp('cp.ea.signin', 'Change sign-in settings', 'Which accessibility tools start by themselves at the sign-in screen and after sign-in.');
  cp('cp.tb.taskbar', 'Taskbar', 'What the taskbar shows and how it behaves. A personal setting.');
  cp('cp.tb.align', 'Taskbar alignment', 'Start button in the centre (the Windows 11 default) or on the left, as in Windows 10. A frequent first-day request.');
  cp('cp.tb.hide', 'Automatically hide the taskbar', 'The taskbar slides away until the pointer touches the bottom edge of the screen.', { real: 'The usual answer to "my taskbar has gone".' });
  cp('cp.mb.window', 'Windows Mobility Center', 'A laptop\'s quick controls in one window: brightness, volume, battery and power plan, external display, presentation mode.', { cmd: 'mblctr' });
  cp('cp.mb.project', 'Connect display', 'Choose what an external screen or projector shows: duplicate, extend, or second screen only.', { cmd: 'Windows key + P' });
  cp('cp.mb.present', 'Presentation settings', 'Keeps the laptop awake and silences notifications while presenting.');

  // ---- Windows Tools and the smaller items ---------------------------------------------
  cp('cp.wt.list', 'Windows Tools', 'Shortcuts to the administration programs of Windows. Double-click to open one; on a user\'s PC it opens for that PC.');
  cp('cp.wt.tool', 'Administration tool', 'A program for inspecting or managing Windows. Each has a short name you can type instead: <code>services.msc</code>, <code>eventvwr.msc</code>, <code>taskmgr</code>, <code>regedit</code>, <code>msinfo32</code>, <code>msconfig</code>.');
  cp('cp.wt.rsat', 'RSAT console', 'A Remote Server Administration Tool: it runs on your PC and manages a server (Active Directory, DNS, DHCP, Group Policy) over the network. Installed on IT workstations only.', { cmd: 'Get-WindowsCapability -Online -Name Rsat*' });
  cp('cp.wt.open', 'Open', 'Starts the selected tool.');
  cp('cp.wt.compmgmt', 'Computer Management', 'One console that bundles Task Scheduler, Event Viewer, Local Users and Groups, Device Manager, Disk Management and Services.', { real: 'Right-click the Start button › Computer Management. Its Action menu can connect to another computer.', cmd: 'compmgmt.msc' });
  cp('cp.ap.on', 'Use AutoPlay for all media and devices', 'Whether Windows reacts at all when a drive or disc is inserted.');
  cp('cp.ap.removable', 'Removable drive / memory card', 'What happens when one is plugged in: open the folder, ask, or take no action.');
  cp('cp.ap.software', 'Software and games', 'What happens with a disc that contains a program. "Ask me every time" keeps the decision with the user.', { warn: 'Nothing from an unknown USB stick should ever start by itself.' });
  cp('cp.cm.devices', 'Devices', 'Which colour profile is tied to which monitor or printer.');
  cp('cp.cm.profiles', 'All Profiles', 'The colour profiles (.icm files) installed on this PC.');
  cp('cp.cm.calibrate', 'Calibrate display', 'A wizard for adjusting gamma, brightness and colour balance by eye.');
  cp('cp.ph.rules', 'Dialling Rules', 'Country and area code, used by fax and telephony programs to dial correctly.');
  cp('cp.ph.modems', 'Modems', 'Installed modems and telephony providers. Empty on current PCs.');
  cp('cp.ra.none', 'No connections', 'This PC is not subscribed to any published desktops or programs.');
  cp('cp.ra.feed', 'Access RemoteApp and desktops', 'Subscribes to a company\'s Remote Desktop feed by web address or email address.', { cmd: 'mstsc' });
  cp('cp.sp.start', 'Speech Recognition', 'Dictation and voice control. Being replaced by Voice access and by dictation with Windows key + H.');
  cp('cp.sp.mic', 'Set up microphone', 'Opens the recording devices so you can check which microphone is the default and that its level moves.');
  cp('cp.sp.tts', 'Text to Speech', 'The voice and speed used when Windows reads text aloud.');
  cp('cp.ss.new', 'Create a new pool and storage space', 'Needs at least one extra disk besides the Windows disk.');
  cp('cp.sy.partnerships', 'Sync partnerships', 'Network folders that are kept available offline and synchronised. None here.');
  cp('cp.sy.offline', 'Offline Files', 'Keeps local copies of files from network shares so they can be used without a connection, and synchronises changes later.', { warn: 'Sync conflicts and stale copies make this a regular source of "my changes have disappeared" tickets. OneDrive is the supported way to work offline.' });
  cp('cp.wf.setup', 'Set up Work Folders', 'Asks for the work email address to find the company\'s Work Folders server.');
})();
