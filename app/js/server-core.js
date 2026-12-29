// =============================================================================
// server-core.js — what the Windows Server tools share.
//
// The company has five servers (see data.js): BW-DC01 and BW-DC02 (domain
// controllers), BW-FS01 (files), BW-PRINT01 (printing, still on Server 2019) and
// BW-WEB01 (the intranet). This file holds the facts about them that more than
// one tool shows, so Server Manager, Disk Management, PowerShell and the rest
// always agree with each other.
//
//   Sim.SRV.CATALOG        every role, role service and feature Windows Server 2022 offers
//   Sim.srv(id)            the saved state of one server (what is installed, disks, shares …)
//   Sim.srvHas(c, name)    is this role or feature installed on computer c?
//   Sim.srvAct.*           the changes a tool can make (extend a volume, add a share …)
//   Sim.srvEvents(c)       the warnings a healthy-looking server is quietly logging
//
// The tools themselves are in apps-srvmgr.js (Remote Desktop, Server Manager) and
// the apps-srv*.js files (the consoles on Server Manager's Tools menu).
// =============================================================================
(function () {
  const S = Sim;
  const DAY = 86400000;
  const ago = d => new Date(Date.now() - d * DAY).toISOString();

  // ---------------------------------------------------------------------------
  // 1. The catalogue: what "Add Roles and Features" lists on Windows Server 2022.
  //    n = the name PowerShell uses (Install-WindowsFeature <n>) · d = display name
  //    k = 'role' | 'svc' (a role service) | 'feat' · kids = what is nested under it
  //    r = installing or removing it needs a restart
  // ---------------------------------------------------------------------------
  const R = (n, d, desc, kids, o) => Object.assign({ n, d, desc, k: 'role', kids: kids || [] }, o);
  const V = (n, d, kids, o) => Object.assign({ n, d, k: 'svc', kids: kids || [] }, o);
  const F = (n, d, desc, kids, o) => Object.assign({ n, d, desc, k: 'feat', kids: kids || [] }, o);
  const ROLES = [
    R('AD-Certificate', 'Active Directory Certificate Services', 'Active Directory Certificate Services (AD CS) is used to create certification authorities and related role services that allow you to issue and manage certificates used in a variety of applications.', [V('ADCS-Cert-Authority', 'Certification Authority'), V('ADCS-Enroll-Web-Pol', 'Certificate Enrollment Policy Web Service'), V('ADCS-Enroll-Web-Svc', 'Certificate Enrollment Web Service'), V('ADCS-Web-Enrollment', 'Certification Authority Web Enrollment'), V('ADCS-Device-Enrollment', 'Network Device Enrollment Service'), V('ADCS-Online-Cert', 'Online Responder')]),
    R('AD-Domain-Services', 'Active Directory Domain Services', 'Active Directory Domain Services (AD DS) stores information about objects on the network and makes this information available to users and network administrators. AD DS uses domain controllers to give network users access to permitted resources anywhere on the network through a single logon process.', [], { locked: 'dc' }),
    R('ADFS-Federation', 'Active Directory Federation Services', 'Active Directory Federation Services (AD FS) provides simplified, secured identity federation and Web single sign-on (SSO) capabilities.'),
    R('ADLDS', 'Active Directory Lightweight Directory Services', 'Active Directory Lightweight Directory Services (AD LDS) provides a store for application-specific data, for directory-enabled applications that do not require the infrastructure of Active Directory Domain Services.'),
    R('ADRMS', 'Active Directory Rights Management Services', 'Active Directory Rights Management Services (AD RMS) helps you protect information from unauthorized use.', [V('ADRMS-Server', 'Active Directory Rights Management Server'), V('ADRMS-Identity', 'Identity Federation Support')]),
    R('DeviceHealthAttestationService', 'Device Health Attestation', 'Device Health Attestation validates the health of devices before they are given access to resources.'),
    R('DHCP', 'DHCP Server', 'Dynamic Host Configuration Protocol (DHCP) Server enables you to centrally configure, manage, and provide temporary IP addresses and related information for client computers.'),
    R('DNS', 'DNS Server', 'Domain Name System (DNS) Server provides name resolution for TCP/IP networks. DNS Server is easier to manage when it is installed on the same server as Active Directory Domain Services.'),
    R('Fax', 'Fax Server', 'Fax Server sends and receives faxes and allows you to manage fax resources such as jobs, settings, reports, and fax devices on this computer or on the network.'),
    R('FileAndStorage-Services', 'File and Storage Services', 'File and Storage Services includes services that are always installed, as well as functionality that you can install to help manage file servers and storage.', [
      V('File-Services', 'File and iSCSI Services', [V('FS-FileServer', 'File Server'), V('FS-BranchCache', 'BranchCache for Network Files'), V('FS-Data-Deduplication', 'Data Deduplication'), V('FS-DFS-Namespace', 'DFS Namespaces'), V('FS-DFS-Replication', 'DFS Replication'), V('FS-Resource-Manager', 'File Server Resource Manager'), V('FS-VSS-Agent', 'File Server VSS Agent Service'), V('FS-iSCSITarget-Server', 'iSCSI Target Server'), V('iSCSITarget-VSS-VDS', 'iSCSI Target Storage Provider (VDS and VSS hardware providers)'), V('FS-NFS-Service', 'Server for NFS'), V('FS-SyncShareService', 'Work Folders')]),
      V('Storage-Services', 'Storage Services', [], { always: 1 })], { always: 1 }),
    R('HostGuardianServiceRole', 'Host Guardian Service', 'The Host Guardian Service (HGS) server role provides attestation and key protection services that enable guarded hosts to run shielded virtual machines.'),
    R('Hyper-V', 'Hyper-V', 'Hyper-V provides the services that you can use to create and manage virtual machines and their resources.', [], { r: 1, novm: 1 }),
    R('NetworkController', 'Network Controller', 'Network Controller provides the point of automation needed for continual configuration, monitoring and diagnostics of virtual networks, physical networks, network services and network topology.'),
    R('NPAS', 'Network Policy and Access Services', 'Network Policy and Access Services provides Network Policy Server (NPS), which helps safeguard the security of your network (RADIUS authentication for Wi-Fi and VPN).'),
    R('Print-Services', 'Print and Document Services', 'Print and Document Services enables you to centralize print server and network printer management tasks.', [V('Print-Server', 'Print Server'), V('Print-Internet', 'Internet Printing'), V('Print-LPD-Service', 'LPD Service')]),
    R('RemoteAccess', 'Remote Access', 'Remote Access provides seamless connectivity through DirectAccess, VPN, and Web Application Proxy.', [V('DirectAccess-VPN', 'DirectAccess and VPN (RAS)'), V('Routing', 'Routing'), V('Web-Application-Proxy', 'Web Application Proxy')]),
    R('Remote-Desktop-Services', 'Remote Desktop Services', 'Remote Desktop Services enables users to access virtual desktops, session-based desktops, and RemoteApp programs.', [V('RDS-Connection-Broker', 'Remote Desktop Connection Broker'), V('RDS-Gateway', 'Remote Desktop Gateway'), V('RDS-Licensing', 'Remote Desktop Licensing'), V('RDS-RD-Server', 'Remote Desktop Session Host'), V('RDS-Virtualization', 'Remote Desktop Virtualization Host'), V('RDS-Web-Access', 'Remote Desktop Web Access')]),
    R('VolumeActivation', 'Volume Activation Services', 'Volume Activation Services enables you to automate and simplify the management of Key Management Service (KMS) host keys and the volume key activation infrastructure for a network.'),
    R('Web-Server', 'Web Server (IIS)', 'Web Server (IIS) provides a reliable, manageable, and scalable Web application infrastructure.', [
      V('Web-WebServer', 'Web Server', [
        V('Web-Common-Http', 'Common HTTP Features', [V('Web-Default-Doc', 'Default Document'), V('Web-Dir-Browsing', 'Directory Browsing'), V('Web-Http-Errors', 'HTTP Errors'), V('Web-Static-Content', 'Static Content'), V('Web-Http-Redirect', 'HTTP Redirection'), V('Web-DAV-Publishing', 'WebDAV Publishing')]),
        V('Web-Health', 'Health and Diagnostics', [V('Web-Http-Logging', 'HTTP Logging'), V('Web-Custom-Logging', 'Custom Logging'), V('Web-Log-Libraries', 'Logging Tools'), V('Web-ODBC-Logging', 'ODBC Logging'), V('Web-Request-Monitor', 'Request Monitor'), V('Web-Http-Tracing', 'Tracing')]),
        V('Web-Performance', 'Performance', [V('Web-Stat-Compression', 'Static Content Compression'), V('Web-Dyn-Compression', 'Dynamic Content Compression')]),
        V('Web-Security', 'Security', [V('Web-Filtering', 'Request Filtering'), V('Web-Basic-Auth', 'Basic Authentication'), V('Web-CertProvider', 'Centralized SSL Certificate Support'), V('Web-Client-Auth', 'Client Certificate Mapping Authentication'), V('Web-Digest-Auth', 'Digest Authentication'), V('Web-IP-Security', 'IP and Domain Restrictions'), V('Web-Url-Auth', 'URL Authorization'), V('Web-Windows-Auth', 'Windows Authentication')]),
        V('Web-App-Dev', 'Application Development', [V('Web-Net-Ext45', '.NET Extensibility 4.8'), V('Web-Asp-Net45', 'ASP.NET 4.8'), V('Web-ISAPI-Ext', 'ISAPI Extensions'), V('Web-ISAPI-Filter', 'ISAPI Filters'), V('Web-CGI', 'CGI'), V('Web-WebSockets', 'WebSocket Protocol')])]),
      V('Web-Ftp-Server', 'FTP Server', [V('Web-Ftp-Service', 'FTP Service'), V('Web-Ftp-Ext', 'FTP Extensibility')]),
      V('Web-Mgmt-Tools', 'Management Tools', [V('Web-Mgmt-Console', 'IIS Management Console'), V('Web-Mgmt-Compat', 'IIS 6 Management Compatibility'), V('Web-Scripting-Tools', 'IIS Management Scripts and Tools'), V('Web-Mgmt-Service', 'Management Service')])]),
    R('WDS', 'Windows Deployment Services', 'Windows Deployment Services provides a simplified, secure means of rapidly and remotely deploying Windows operating systems to computers over the network.', [V('WDS-Deployment', 'Deployment Server'), V('WDS-Transport', 'Transport Server')]),
    R('UpdateServices', 'Windows Server Update Services', 'Windows Server Update Services allows network administrators to specify the Microsoft updates that should be installed, create separate groups of computers for different sets of updates, and get reports on the compliance levels of the computers.', [V('UpdateServices-WidDB', 'WID Connectivity'), V('UpdateServices-Services', 'WSUS Services'), V('UpdateServices-DB', 'SQL Server Connectivity')])
  ];
  const FEATS = [
    F('NET-Framework-Features', '.NET Framework 3.5 Features', '.NET Framework 3.5 combines the power of the .NET Framework 2.0 APIs with new technologies for building applications. Its files are not on the disk: the wizard needs the installation media or Windows Update.', [F('NET-Framework-Core', '.NET Framework 3.5 (includes .NET 2.0 and 3.0)'), F('NET-HTTP-Activation', 'HTTP Activation'), F('NET-Non-HTTP-Activ', 'Non-HTTP Activation')], { src: 1 }),
    F('NET-Framework-45-Features', '.NET Framework 4.8 Features', '.NET Framework 4.8 provides a comprehensive and consistent programming model for quickly and easily building and running applications.', [F('NET-Framework-45-Core', '.NET Framework 4.8', '', [], { always: 1 }), F('NET-Framework-45-ASPNET', 'ASP.NET 4.8'), F('NET-WCF-Services45', 'WCF Services', '', [F('NET-WCF-HTTP-Activation45', 'HTTP Activation'), F('NET-WCF-TCP-PortSharing45', 'TCP Port Sharing')])], { always: 1 }),
    F('BITS', 'Background Intelligent Transfer Service (BITS)', 'Background Intelligent Transfer Service (BITS) asynchronously transfers files in the foreground or background, controls the flow of the transfers to preserve the responsiveness of other network applications.'),
    F('BitLocker', 'BitLocker Drive Encryption', 'BitLocker Drive Encryption helps to protect data on lost, stolen, or inappropriately decommissioned computers by encrypting the entire volume and checking the integrity of early boot components.', [], { r: 1 }),
    F('BitLocker-NetworkUnlock', 'BitLocker Network Unlock', 'BitLocker Network Unlock enables a network-based key protector to be used to automatically unlock BitLocker-protected operating system drives in domain-joined computers when the computer is restarted.'),
    F('BranchCache', 'BranchCache', 'BranchCache installs the services required to configure this computer as either a hosted cache server or a BranchCache-enabled content server.'),
    F('NFS-Client', 'Client for NFS', 'Client for NFS enables this computer to access files on UNIX-based NFS servers.'),
    F('Containers', 'Containers', 'Provides services and tools to create and manage Windows Server Containers and their resources.', [], { r: 1 }),
    F('Data-Center-Bridging', 'Data Center Bridging', 'Data Center Bridging (DCB) is a suite of IEEE standards that are used to enhance Ethernet local area networks.'),
    F('Direct-Play', 'Direct Play', 'Direct Play component.'),
    F('EnhancedStorage', 'Enhanced Storage', 'Enhanced Storage enables support for accessing additional functions made available by Enhanced Storage devices.'),
    F('Failover-Clustering', 'Failover Clustering', 'Failover Clustering allows multiple servers to work together to provide high availability of server roles.'),
    F('GPMC', 'Group Policy Management', 'Group Policy Management is a scriptable Microsoft Management Console (MMC) snap-in, providing a single administrative tool for managing Group Policy across the enterprise.'),
    F('HostGuardian', 'Host Guardian Hyper-V Support', 'Host Guardian Hyper-V Support provides the features necessary on a Hyper-V server to provision Shielded Virtual Machines.'),
    F('DiskIo-QoS', 'I/O Quality of Service', 'I/O Quality of Service (QoS) permits management of storage I/O for applications.'),
    F('Web-WHC', 'IIS Hostable Web Core', 'IIS Hostable Web Core enables you to write custom code that will host core IIS functionality in your own application.'),
    F('Internet-Print-Client', 'Internet Printing Client', 'Internet Printing Client enables clients to use Internet Printing Protocol (IPP) to connect and print to printers on the network or Internet.'),
    F('IPAM', 'IP Address Management (IPAM) Server', 'IP Address Management (IPAM) Server provides a central framework for managing your IP address space and corresponding infrastructure servers such as DHCP and DNS.'),
    F('LPR-Port-Monitor', 'LPR Port Monitor', 'Line Printer Remote (LPR) Port Monitor enables the computer to print to printers that are shared using any Line Printer Daemon (LPD) service.'),
    F('ManagementOdata', 'Management OData IIS Extension', 'Management OData IIS Extension is a framework for easily exposing Windows PowerShell cmdlets through an ODATA-based web service running under IIS.'),
    F('Server-Media-Foundation', 'Media Foundation', 'Media Foundation, which includes Windows Media Foundation, the Windows Media Format SDK, and a server subset of DirectShow.'),
    F('MSMQ', 'Message Queuing', 'Message Queuing provides guaranteed message delivery, efficient routing, security, and priority-based messaging between applications.'),
    F('Windows-Defender', 'Microsoft Defender Antivirus', 'Microsoft Defender Antivirus helps protect your machine from malware.'),
    F('Multipath-IO', 'Multipath I/O', 'Multipath I/O, along with the Microsoft Device Specific Module (DSM) or a third-party DSM, provides support for using multiple data paths to a storage device on Windows.'),
    F('MultiPoint-Connector', 'MultiPoint Connector', 'MultiPoint Connector enables your machine to be monitored and managed by the MultiPoint Manager and Dashboard apps.'),
    F('NLB', 'Network Load Balancing', 'Network Load Balancing (NLB) distributes traffic across several servers, using the TCP/IP networking protocol.'),
    F('NetworkVirtualization', 'Network Virtualization', 'Network Virtualization enables virtual networks to be created on top of the physical network.'),
    F('PNRP', 'Peer Name Resolution Protocol', 'Peer Name Resolution Protocol allows applications to register on and resolve names from your computer.'),
    F('qWave', 'Quality Windows Audio Video Experience', 'Quality Windows Audio Video Experience (qWave) is a networking platform for audio video (AV) streaming applications on IP home networks.'),
    F('CMAK', 'RAS Connection Manager Administration Kit (CMAK)', 'Create profiles for connecting to remote servers and networks.'),
    F('Remote-Assistance', 'Remote Assistance', 'Remote Assistance enables you (or a support person) to offer assistance to users with computer issues or questions.'),
    F('RDC', 'Remote Differential Compression', 'Remote Differential Compression computes and transfers the differences between two objects over a network using minimal bandwidth.'),
    F('RSAT', 'Remote Server Administration Tools', 'Remote Server Administration Tools includes snap-ins and command-line tools for remotely managing roles and features.', [
      F('RSAT-Feature-Tools', 'Feature Administration Tools', '', [F('RSAT-SMTP', 'SMTP Server Tools'), F('RSAT-Feature-Tools-BitLocker', 'BitLocker Drive Encryption Administration Utilities'), F('RSAT-Clustering', 'Failover Clustering Tools'), F('RSAT-SNMP', 'SNMP Tools'), F('RSAT-WINS', 'WINS Server Tools')]),
      F('RSAT-Role-Tools', 'Role Administration Tools', '', [
        F('RSAT-AD-Tools', 'AD DS and AD LDS Tools', '', [F('RSAT-AD-PowerShell', 'Active Directory module for Windows PowerShell'), F('RSAT-ADDS', 'AD DS Tools', '', [F('RSAT-AD-AdminCenter', 'Active Directory Administrative Center'), F('RSAT-ADDS-Tools', 'AD DS Snap-Ins and Command-Line Tools')]), F('RSAT-ADLDS', 'AD LDS Snap-Ins and Command-Line Tools')]),
        F('RSAT-Hyper-V-Tools', 'Hyper-V Management Tools'), F('RSAT-RDS-Tools', 'Remote Desktop Services Tools'), F('UpdateServices-RSAT', 'Windows Server Update Services Tools'),
        F('RSAT-ADCS', 'Active Directory Certificate Services Tools'), F('RSAT-DHCP', 'DHCP Server Tools'), F('RSAT-DNS-Server', 'DNS Server Tools'),
        F('RSAT-File-Services', 'File Services Tools', '', [F('RSAT-DFS-Mgmt-Con', 'DFS Management Tools'), F('RSAT-FSRM-Mgmt', 'File Server Resource Manager Tools'), F('RSAT-NFS-Admin', 'Services for Network File System Management Tools')]),
        F('RSAT-NPAS', 'Network Policy and Access Services Tools'), F('RSAT-Print-Services', 'Print and Document Services Tools'), F('RSAT-RemoteAccess', 'Remote Access Management Tools'), F('RSAT-VA-Tools', 'Volume Activation Tools')])]),
    F('RPC-over-HTTP-Proxy', 'RPC over HTTP Proxy', 'RPC over HTTP Proxy relays RPC traffic from client applications over HTTP to the server as an alternative to clients accessing the server over a VPN connection.'),
    F('Setup-and-Boot-Event-Collection', 'Setup and Boot Event Collection', 'This feature enables the collection and logging of setup and boot events from other computers on this network.'),
    F('Simple-TCPIP', 'Simple TCP/IP Services', 'Simple TCP/IP Services supports the following TCP/IP services: Character Generator, Daytime, Discard, Echo and Quote of the Day.'),
    F('FS-SMB1', 'SMB 1.0/CIFS File Sharing Support', 'Support for the SMB 1.0/CIFS file sharing protocol, and the Computer Browser protocol. SMB 1.0 is old and insecure: leave it off unless a very old device needs it.', [F('FS-SMB1-CLIENT', 'SMB 1.0/CIFS Client'), F('FS-SMB1-SERVER', 'SMB 1.0/CIFS Server')], { r: 1 }),
    F('FS-SMBBW', 'SMB Bandwidth Limit', 'SMB Bandwidth Limit provides a mechanism to track SMB traffic per category and allows you to limit the amount of traffic allowed for a given category.'),
    F('SMTP-Server', 'SMTP Server', 'SMTP Server supports the transfer of e-mail messages between e-mail systems.'),
    F('SNMP-Service', 'SNMP Service', 'Simple Network Management Protocol (SNMP) Service includes agents that monitor the activity in network devices and report to the network console workstation.', [F('SNMP-WMI-Provider', 'SNMP WMI Provider')]),
    F('SoftwareLoadBalancer', 'Software Load Balancer', 'Software Load Balancer (SLB) provides network resources evenly across virtual machines.'),
    F('SMS', 'Storage Migration Service', 'Storage Migration Service makes it easier to migrate storage to Windows Server or to Azure.'),
    F('SMS-Proxy', 'Storage Migration Service Proxy', 'Storage Migration Service Proxy is required to perform migrations with Storage Migration Service.'),
    F('Storage-Replica', 'Storage Replica', 'Allows you to replicate data using the Storage Replica feature.', [], { r: 1 }),
    F('System-DataArchiver', 'System Data Archiver', 'Provides services to collect and archive Windows Server system data.'),
    F('System-Insights', 'System Insights', 'System Insights provides local predictive analytics capabilities that analyze system data to give insight into the functioning of the server.'),
    F('Telnet-Client', 'Telnet Client', 'Telnet Client uses the Telnet protocol to connect to a remote Telnet server and run applications on that server. Handy for testing whether a port answers.'),
    F('TFTP-Client', 'TFTP Client', 'TFTP Client is used to read files from, or write files to, a remote Trivial File Transfer Protocol (TFTP) server.'),
    F('FabricShieldedTools', 'VM Shielding Tools for Fabric Management', 'Provides Shielded VM utilities that are used by Fabric Management solutions.'),
    F('WebDAV-Redirector', 'WebDAV Redirector', 'WebDAV Redirector allows Windows-based programs to create, access and modify Internet-based files.', [], { r: 1 }),
    F('Biometric-Framework', 'Windows Biometric Framework', 'Windows Biometric Framework allows fingerprint devices to be used to identify and verify identities and to sign in to Windows.'),
    F('Windows-Identity-Foundation', 'Windows Identity Foundation 3.5', 'Windows Identity Foundation (WIF) 3.5 is a set of .NET Framework classes that can be used for implementing claims-based identity in your .NET 3.5 and 4.0 applications.'),
    F('Windows-Internal-Database', 'Windows Internal Database', 'Windows Internal Database is a relational data store that can be used only by Windows roles and features, such as WSUS.'),
    F('PowerShellRoot', 'Windows PowerShell', 'Windows PowerShell enables you to automate local and remote Windows administration.', [F('PowerShell', 'Windows PowerShell 5.1', '', [], { always: 1 }), F('PowerShell-V2', 'Windows PowerShell 2.0 Engine'), F('PowerShell-ISE', 'Windows PowerShell ISE')], { always: 1 }),
    F('WAS', 'Windows Process Activation Service', 'Windows Process Activation Service generalizes the IIS process model, removing the dependency on HTTP.', [F('WAS-Process-Model', 'Process Model'), F('WAS-Config-APIs', 'Configuration APIs')]),
    F('Search-Service', 'Windows Search Service', 'Windows Search Service provides fast file searches on a server from clients that are compatible with Windows Search Service.'),
    F('Windows-Server-Backup', 'Windows Server Backup', 'Windows Server Backup allows you to back up and recover your operating system, applications and data. You can schedule backups, and protect the entire server or specific volumes.'),
    F('Migration', 'Windows Server Migration Tools', 'Windows Server Migration Tools includes Windows PowerShell cmdlets that facilitate migration of server roles, operating system settings, files, and shares.'),
    F('WindowsStorageManagementService', 'Windows Standards-Based Storage Management', 'Windows Standards-Based Storage Management enables you to discover, manage, and monitor storage devices using management interfaces that conform to the SMI-S standard.'),
    F('Microsoft-Windows-Subsystem-Linux', 'Windows Subsystem for Linux', 'Windows Subsystem for Linux (WSL) lets you run native Linux user-mode tools and shells on Windows.', [], { r: 1 }),
    F('Windows-TIFF-IFilter', 'Windows TIFF IFilter', 'Windows TIFF IFilter enables indexing and searching of TIFF documents using Optical Character Recognition (OCR).'),
    F('WinRM-IIS-Ext', 'WinRM IIS Extension', 'Windows Remote Management (WinRM) IIS Extension enables a server to receive a request from a client by using WS-Management.'),
    F('WINS', 'WINS Server', 'Windows Internet Name Service (WINS) Server provides a distributed database for registering and querying dynamic mappings of NetBIOS names for computers and groups used on your network.'),
    F('Wireless-Networking', 'Wireless LAN Service', 'Wireless LAN (WLAN) Service configures and starts the WLAN AutoConfig service, regardless of whether the computer has any wireless adapters.', [], { r: 1 }),
    F('WoW64-Support', 'WoW64 Support', 'Includes all of WoW64 to support running 32-bit applications on Server Core installations.', [], { always: 1 }),
    F('XPS-Viewer', 'XPS Viewer', 'The XPS Viewer is used to read, set permissions for, and digitally sign XPS documents.')
  ];
  const FLAT = {};                                   // name -> entry (with .up = its parent's name)
  (function walk(list, up) { list.forEach(e => { e.up = up || null; FLAT[e.n] = e; walk(e.kids, e.n); }); })(ROLES.concat(FEATS));
  // What must be installed with something else — the wizard's "Add features that are required for …?" box.
  const NEEDS = {
    'AD-Domain-Services': ['GPMC', 'RSAT', 'RSAT-Role-Tools', 'RSAT-AD-Tools', 'RSAT-AD-PowerShell', 'RSAT-ADDS', 'RSAT-AD-AdminCenter', 'RSAT-ADDS-Tools'],
    DHCP: ['RSAT', 'RSAT-Role-Tools', 'RSAT-DHCP'], DNS: ['RSAT', 'RSAT-Role-Tools', 'RSAT-DNS-Server'],
    'Print-Services': ['Print-Server', 'RSAT', 'RSAT-Role-Tools', 'RSAT-Print-Services'],
    'Web-Server': ['Web-WebServer', 'Web-Common-Http', 'Web-Default-Doc', 'Web-Dir-Browsing', 'Web-Http-Errors', 'Web-Static-Content', 'Web-Health', 'Web-Http-Logging', 'Web-Performance', 'Web-Stat-Compression', 'Web-Security', 'Web-Filtering', 'Web-Mgmt-Tools', 'Web-Mgmt-Console'],
    'FS-Resource-Manager': ['File-Services', 'FS-FileServer', 'RSAT', 'RSAT-Role-Tools', 'RSAT-File-Services', 'RSAT-FSRM-Mgmt'],
    'FS-DFS-Namespace': ['File-Services', 'FS-FileServer', 'RSAT', 'RSAT-Role-Tools', 'RSAT-File-Services', 'RSAT-DFS-Mgmt-Con'],
    'FS-DFS-Replication': ['File-Services', 'FS-FileServer', 'RSAT', 'RSAT-Role-Tools', 'RSAT-File-Services', 'RSAT-DFS-Mgmt-Con'],
    'FS-Data-Deduplication': ['File-Services', 'FS-FileServer'], 'FS-FileServer': ['File-Services'],
    UpdateServices: ['UpdateServices-WidDB', 'UpdateServices-Services', 'Windows-Internal-Database', 'Web-Server', 'UpdateServices-RSAT'],
    'Remote-Desktop-Services': ['RDS-RD-Server'], NPAS: ['RSAT', 'RSAT-Role-Tools', 'RSAT-NPAS'], 'Hyper-V': ['RSAT', 'RSAT-Role-Tools', 'RSAT-Hyper-V-Tools']
  };

  // ---------------------------------------------------------------------------
  // 2. The five servers as they stand on day one.
  //    Sizes are in GB. Every server is a Hyper-V virtual machine, as in most
  //    small companies — that is why a new disk can simply "appear".
  // ---------------------------------------------------------------------------
  const BASE = ['FileAndStorage-Services', 'Storage-Services', 'NET-Framework-45-Features', 'NET-Framework-45-Core', 'NET-WCF-Services45', 'NET-WCF-TCP-PortSharing45', 'Windows-Defender', 'PowerShellRoot', 'PowerShell', 'PowerShell-ISE', 'WoW64-Support', 'System-DataArchiver', 'XPS-Viewer'];
  const RSATAD = ['GPMC', 'RSAT', 'RSAT-Role-Tools', 'RSAT-AD-Tools', 'RSAT-AD-PowerShell', 'RSAT-ADDS', 'RSAT-AD-AdminCenter', 'RSAT-ADDS-Tools', 'RSAT-DNS-Server'];
  const FSV = ['File-Services', 'FS-FileServer'];
  const sysDisk = used => ({ disks: [{ n: 0, size: 127, online: true, style: 'GPT', parts: [{ kind: 'efi', size: 0.1 }, { kind: 'vol', vol: 'C' }, { kind: 'rec', size: 0.5 }] }], vols: { C: { label: '', fs: 'NTFS', size: 126.4, used, disk: 0, boot: true } } });
  const FACT = {
    'c-dc01': { cpu: 4, ram: 16, installed: 742, upd: 9, boot: 9, inst: BASE.concat('AD-Domain-Services', 'DNS', 'DHCP', FSV, RSATAD, 'RSAT-DHCP', 'Windows-Server-Backup'), sys: 38.2 },
    'c-dc02': { cpu: 4, ram: 16, installed: 735, upd: 9, boot: 9, inst: BASE.concat('AD-Domain-Services', 'DNS', FSV, RSATAD), sys: 34.6 },
    'c-fs01': { cpu: 4, ram: 16, installed: 611, upd: 9, boot: 9, inst: BASE.concat(FSV, 'FS-Resource-Manager', 'FS-DFS-Namespace', 'FS-VSS-Agent', 'RSAT', 'RSAT-Role-Tools', 'RSAT-File-Services', 'RSAT-FSRM-Mgmt', 'RSAT-DFS-Mgmt-Con', 'Windows-Server-Backup'), sys: 41.3 },
    'c-print01': { cpu: 2, ram: 8, installed: 1490, upd: 37, boot: 37, inst: BASE.concat('Print-Services', 'Print-Server', 'RSAT', 'RSAT-Role-Tools', 'RSAT-Print-Services'), sys: 52.8 },
    'c-web01': { cpu: 4, ram: 8, installed: 388, upd: 9, boot: 9, inst: BASE.concat(NEEDS['Web-Server'], 'Web-Server', 'Web-Http-Redirect', 'Web-Windows-Auth', 'Web-App-Dev', 'Web-Net-Ext45', 'Web-Asp-Net45', 'Web-ISAPI-Ext', 'Web-ISAPI-Filter', 'NET-Framework-45-ASPNET', 'WAS', 'WAS-Process-Model', 'WAS-Config-APIs'), sys: 44.1 }
  };
  const EVERYONE = 'S-1-1-0', ADMINS = 'BUILTIN\\Administrators', AUTH = 'Authenticated Users';
  // A share on a server. acl = the NTFS permissions as [AD group id, 'R' | 'M' | 'F'] — the same list File Explorer's Security tab shows.
  // perms = the SHARE permissions (the outer door): the company gives Everyone "Full Control" there and controls access with NTFS, as most do.
  const share = (name, path, desc, o) => Object.assign({ name, path, desc: desc || '', abe: true, cache: 'manual', enc: false, max: 0, perms: [[EVERYONE, 'F']] }, o);
  function seedOne(id) {
    const f = FACT[id], d = sysDisk(f.sys), inst = {};
    f.inst.forEach(n => { inst[n] = 1; });
    const s = {
      inst, disks: d.disks, vols: d.vols, shares: [], pending: [],
      loc: { rmgmt: true, ieAdm: true, ieUsr: true, team: false, wu: 'download', tz: '(UTC+00:00) Dublin, Edinburgh, Lisbon, London', feedback: 'Required', ceip: false, defRT: true, lastUpd: ago(f.upd), lastChk: ago(1), boot: ago(f.boot) },
      bpa: null, notes: []
    };
    if (id === 'c-dc01' || id === 'c-dc02') s.shares.push(share('NETLOGON', 'C:\\Windows\\SYSVOL\\sysvol\\' + S.DOMAIN + '\\SCRIPTS', 'Logon server share', { sys: true, abe: false, perms: [[EVERYONE, 'R'], [ADMINS, 'F']] }), share('SYSVOL', 'C:\\Windows\\SYSVOL\\sysvol', 'Logon server share', { sys: true, abe: false, perms: [[EVERYONE, 'R'], [ADMINS, 'F'], [AUTH, 'F']] }));
    if (id === 'c-dc01') s.bak = { sched: { on: true, time: '21:00', target: '\\\\BW-FS01\\Backup$\\BW-DC01', items: ['System state', 'Bare metal recovery', 'C:'] }, runs: [1, 2, 3, 4, 5].map(n => ({ at: ago(n - 0.6), ok: true, kind: 'Scheduled', gb: 21.4 })) };
    if (id === 'c-fs01') {
      s.disks.push({ n: 1, size: 500, online: true, style: 'GPT', parts: [{ kind: 'vol', vol: 'D' }] },
        { n: 2, size: 1000, online: true, style: 'GPT', parts: [{ kind: 'vol', vol: 'E' }] },
        { n: 3, size: 200, online: false, style: null, parts: [] });                     // a new disk the infrastructure team attached: offline and not initialised yet
      s.vols.D = { label: 'Data', fs: 'NTFS', size: 400, used: 327.6, disk: 1, shadow: { on: true, max: 40, used: 22.8, times: ['07:00', '12:00'] } };   // only 400 of the 500 GB are in use: 100 GB is unallocated
      s.vols.E = { label: 'Backup', fs: 'NTFS', size: 1000, used: 612.4, disk: 2 };
      s.shares.push(share('Finance', 'D:\\Shares\\Finance', 'Finance department', { key: 'Finance' }), share('HR-Confidential', 'D:\\Shares\\HR-Confidential', 'HR records', { key: 'HR-Confidential' }),
        share('Sales', 'D:\\Shares\\Sales', 'Sales team', { key: 'Sales' }), share('Public', 'D:\\Shares\\Public', 'Company-wide documents', { key: 'Public', abe: false }),
        share('IT$', 'D:\\Shares\\IT', 'IT tools (hidden share)', { key: 'IT$' }), share('Home$', 'D:\\Home', 'Home folders (H: drive)', { key: 'Home$' }),
        share('Backup$', 'E:\\Backup', 'Server backups', { perms: [[ADMINS, 'F'], ['g-da', 'F']], acl: [['g-da', 'F']] }));
      s.bak = { sched: { on: true, time: '22:00', target: 'E:', items: ['System state', 'C:', 'D:'] }, runs: [1, 2, 3, 4, 5].map(n => ({ at: ago(n - 0.58), ok: true, kind: 'Scheduled', gb: 318.2 })) };
    }
    if (id === 'c-print01') {
      s.shares.push(share('print$', 'C:\\Windows\\system32\\spool\\drivers', 'Printer Drivers', { sys: true, abe: false, perms: [[EVERYONE, 'R'], [ADMINS, 'F']] }));
      // The two office printers. jobs = what is waiting in the queue on the server.
      s.printers = [
        { name: 'Floor1-Mono', model: 'HP LaserJet M507', driver: 'HP Universal Printing PCL 6', port: 'IP_10.10.30.21', ip: '10.10.30.21', loc: 'Floor 1 print room', shared: true, listed: true, paused: false, jobs: [] },
        { name: 'Floor2-Colour', model: 'Canon iR-ADV C3826', driver: 'Canon Generic Plus UFR II', port: 'IP_10.10.30.22', ip: '10.10.30.22', loc: 'Floor 2', shared: true, listed: true, paused: false, jobs: [] }];
      s.drivers = [['HP Universal Printing PCL 6', 'x64', 'Type 3 - User Mode', '7.1.0.25570'], ['Canon Generic Plus UFR II', 'x64', 'Type 3 - User Mode', '2.90.0.0'], ['Microsoft Print To PDF', 'x64', 'Type 4 - User Mode', '10.0.17763.1'], ['Microsoft XPS Document Writer v4', 'x64', 'Type 4 - User Mode', '10.0.17763.1']];
    }
    if (id === 'c-web01') {
      s.disks.push({ n: 1, size: 100, online: true, style: 'GPT', parts: [{ kind: 'vol', vol: 'D' }] });
      s.vols.D = { label: 'Web', fs: 'NTFS', size: 100, used: 23.4, disk: 1 };
      // Internet Information Services: the intranet site and the worker process ("application pool") that runs it.
      s.iis = {
        sites: [{ id: 1, name: 'Default Web Site', state: 'Stopped', pool: 'DefaultAppPool', path: '%SystemDrive%\\inetpub\\wwwroot', bind: [['http', '*', 80, '']] },
          { id: 2, name: 'Intranet', state: 'Started', pool: 'Intranet', path: 'D:\\Web\\Intranet', bind: [['http', '*', 80, 'intranet.' + S.DOMAIN], ['https', '*', 443, 'intranet.' + S.DOMAIN]] }],
        pools: [{ name: 'DefaultAppPool', state: 'Started', clr: 'v4.0', mode: 'Integrated', identity: 'ApplicationPoolIdentity' }, { name: 'Intranet', state: 'Started', clr: 'v4.0', mode: 'Integrated', identity: 'ApplicationPoolIdentity' }],
        certs: [{ name: 'intranet.' + S.DOMAIN, issuer: 'Brightwave Issuing CA', exp: new Date(Date.now() + 212 * DAY).toISOString() }]
      };
    }
    return s;
  }
  S.extSeed.srv = () => ({});
  S.srv = function (id) {
    if (!FACT[id]) return null;
    const all = S.ext('srv');
    if (!all[id]) {
      all[id] = seedOne(id);
      const cp = S.ext('cpl'); cp[id] = Object.assign({ rdp: true, nla: true }, cp[id]);   // Remote Desktop is switched on for every server (Control Panel › System › Remote)
    }
    return all[id];
  };
  S.srvHas = (c, name) => { const s = c && S.srv(c.id); return !!(s && s.inst[name]); };
  S.srvList = () => S.all('computer').filter(c => S.isServer(c)).sort((a, b) => a.ip.split('.')[3] - b.ip.split('.')[3]);
  // Fixed facts (hardware, age). A 2019 server shows the 2019 names and build.
  S.srvFact = function (c) {
    const f = FACT[c.id] || { cpu: 4, ram: 16, installed: 300 };
    const old = /2019/.test(c.os);
    return { cpu: f.cpu, ram: f.ram, cpuName: 'Intel(R) Xeon(R) Silver 4310 CPU @ 2.10GHz', maker: 'Microsoft Corporation', model: 'Virtual Machine', installed: ago(f.installed), os: 'Microsoft ' + c.os, build: S.osBuild(c), ver: old ? '1809' : '21H2', pid: (old ? '00429-70000-00000-AA' : '00454-60000-00001-AA') + (100 + +c.ip.split('.')[3]) };
  };

  // ---------------------------------------------------------------------------
  // 3. Reading the catalogue and the storage
  // ---------------------------------------------------------------------------
  const round = n => Math.round(n * 10) / 10;
  S.SRV = {
    ROLES, FEATS, FLAT, NEEDS,
    name: n => (FLAT[n] || {}).d || n,
    // The role tiles Server Manager draws for a server: only real roles, in the order the dashboard uses.
    rolesOf: c => ROLES.filter(r => S.srvHas(c, r.n)),
    // Everything that would be added with "name" and is not there yet.
    missing(c, name) { const s = S.srv(c.id), out = []; let e = FLAT[name]; while (e && e.up) { if (!s.inst[e.up]) out.unshift(e.up); e = FLAT[e.up]; } (NEEDS[name] || []).forEach(n => { if (!s.inst[n] && !out.includes(n)) out.push(n); }); return out; },
    // Installed things that could not stay if "name" were removed (its own children, and whatever needs it).
    dependents(c, name) { const s = S.srv(c.id), out = []; (function kids(e) { e.kids.forEach(k => { if (s.inst[k.n]) out.push(k.n); kids(k); }); })(FLAT[name]); Object.keys(NEEDS).forEach(k => { if (s.inst[k] && k !== name && FLAT[k].k !== 'feat' && NEEDS[k].includes(name) && !out.includes(k)) out.push(k); }); return out; },
    free: v => round(v.size - v.used), pct: v => Math.round(v.used / v.size * 100),
    unalloc: (s, d) => round(d.size - d.parts.reduce((t, p) => t + (p.kind === 'vol' ? (s.vols[p.vol] || { size: 0 }).size : p.size), 0)),
    // The hidden administrative shares Windows makes by itself (C$, ADMIN$, IPC$).
    adminShares: c => Object.keys(S.srv(c.id).vols).sort().map(l => ({ name: l + '$', path: l + ':\\', desc: 'Default share', admin: true })).concat({ name: 'ADMIN$', path: 'C:\\Windows', desc: 'Remote Admin', admin: true }, { name: 'IPC$', path: '', desc: 'Remote IPC', admin: true }),
    letters: s => 'DEFGHIJKLMNOPQRSTUVWXYZ'.split('').filter(l => !s.vols[l]),
    gb: n => n >= 1000 ? (n / 1000).toFixed(2).replace(/\.?0+$/, '') + ' TB' : n >= 1 ? (Math.round(n * 100) / 100).toFixed(n >= 100 ? 0 : n >= 10 ? 1 : 2).replace(/\.0+$/, '') + ' GB' : Math.round(n * 1024) + ' MB',
    EVERYONE, ADMINS, AUTH,
    who: p => p === EVERYONE ? 'Everyone' : (S.obj(p) ? S.NETBIOS + '\\' + S.obj(p).name : p)
  };
  // Is the D: volume of the file server about to fill up? (Server Manager, the event log and a ticket all use this.)
  S.srvLow = v => v.size - v.used < Math.max(2, v.size * 0.1);

  // ---------------------------------------------------------------------------
  // 4. Changes. Each returns nothing on success or a string: the error message Windows would show.
  //    They save and re-check the tickets themselves.
  // ---------------------------------------------------------------------------
  const done = (c, title, html) => { if (title) S.did(title, html); syncShares(); S.commit(); };
  const stamp = (c, text) => { const s = S.srv(c.id); s.notes.unshift({ at: new Date().toISOString(), text }); s.notes.length = Math.min(s.notes.length, 12); };
  const A = S.srvAct = {
    // ---- roles and features ----
    // names = everything to add (the caller has already included what S.SRV.missing() listed)
    install(c, names) {
      const s = S.srv(c.id), added = names.filter(n => FLAT[n] && !s.inst[n]);
      if (added.some(n => FLAT[n].novm)) return 'Hyper-V cannot be installed: the processor does not have required virtualization capabilities. (This server is itself a virtual machine.)';
      added.forEach(n => { s.inst[n] = 1; });
      const restart = added.some(n => FLAT[n].r);
      if (restart) S.pcx(c.id).restart = true;
      stamp(c, 'Feature installation: ' + added.map(S.SRV.name).join(', ') + (restart ? ' — restart pending' : ' — succeeded'));
      done(c, `Installed ${added.length} role${added.length === 1 ? '' : 's'}/feature${added.length === 1 ? '' : 's'} on ${c.name}`, `<p>${added.map(n => '<b>' + S.h(S.SRV.name(n)) + '</b>').join(', ')}.</p><p>A <b>role</b> is a main job a server does for the network (file server, DNS, web server). A <b>feature</b> is an extra piece of Windows that supports it. Nothing is installed by default: you add only what the server needs, so there is less to patch and less to attack.</p>${restart ? '<p><gl-i class=warn></gl-i> This one needs a <b>restart</b> before it works. On a production server that means a maintenance window.</p>' : ''}`);
    },
    remove(c, names) {
      const s = S.srv(c.id), gone = names.filter(n => s.inst[n] && !FLAT[n].always);
      if (gone.includes('AD-Domain-Services')) return 'The Active Directory domain controller needs to be demoted before the AD DS role can be removed.';
      gone.forEach(n => { delete s.inst[n]; });
      S.pcx(c.id).restart = true;
      stamp(c, 'Feature removal: ' + gone.map(S.SRV.name).join(', ') + ' — restart pending');
      done(c, `Removed ${gone.map(S.SRV.name).join(', ')} from ${c.name}`, '<p>Removing a role stops that service for everyone who used it, and Windows asks for a restart to finish. On a real network you would check <b>who depends on it</b> first and do it in a maintenance window.</p>');
    },
    // ---- disks and volumes ----
    diskOnline(c, n, on) { const d = S.srv(c.id).disks[n]; if (!d) return 'The disk does not exist.'; if (n === 0 && !on) return 'The disk contains the system volume and cannot be taken offline.'; d.online = !!on; done(c, `Disk ${n} on ${c.name} is ${on ? 'online' : 'offline'}`, on ? '<p>A newly attached disk arrives <b>offline</b>. Bringing it online lets Windows use it — next it needs to be initialised and given a volume.</p>' : '<p>An offline disk and every volume on it are unavailable to Windows and to users until it is brought back online.</p>'); },
    diskInit(c, n, style) { const d = S.srv(c.id).disks[n]; if (!d || !d.online) return 'The disk is offline. Bring it online first.'; if (d.style) return 'The disk is already initialized.'; d.style = style === 'MBR' ? 'MBR' : 'GPT'; done(c, `Initialised disk ${n} on ${c.name} (${d.style})`, '<p>Initialising writes a <b>partition table</b> to the empty disk. <b>GPT</b> is the modern format and the right answer on any current server; <b>MBR</b> is the old one and stops at 2 TB.</p>'); },
    volNew(c, n, size, letter, label, fs) {
      const s = S.srv(c.id), d = s.disks[n]; letter = String(letter || '').toUpperCase();
      if (!d || !d.online || !d.style) return 'The disk must be online and initialized before a volume can be created.';
      if (!/^[D-Z]$/.test(letter) || s.vols[letter]) return 'The drive letter is not available.';
      const max = S.SRV.unalloc(s, d); size = round(+size);
      if (!(size > 0) || size > max + 0.05) return 'There is not enough space available on the disk(s) to complete this operation.';
      s.vols[letter] = { label: label || 'New Volume', fs: fs || 'NTFS', size: Math.min(size, max), used: round(Math.min(size, max) * 0.001 + 0.05), disk: n };
      d.parts.push({ kind: 'vol', vol: letter });
      done(c, `Created volume ${letter}: on ${c.name}`, `<p>A <b>simple volume</b> turns unallocated disk space into a drive Windows can store files on. It was formatted with <b>${S.h(fs || 'NTFS')}</b> and given the letter <b>${letter}:</b>.</p><p>NTFS is what file shares need: it is the file system that carries permissions.</p>`);
    },
    volExtend(c, letter, add) {
      const s = S.srv(c.id), v = s.vols[letter], d = v && s.disks[v.disk];
      if (!v) return 'The volume does not exist.';
      const max = S.SRV.unalloc(s, d); add = round(+add);
      if (!(max > 0)) return 'There is no unallocated space on this disk to extend the volume into.';
      if (!(add > 0) || add > max + 0.05) return 'There is not enough space available on the disk(s) to complete this operation.';
      v.size = round(v.size + Math.min(add, max));
      done(c, `Extended ${letter}: on ${c.name} by ${S.SRV.gb(Math.min(add, max))}`, `<p>Extending adds <b>unallocated space that follows the volume on the same disk</b> to it. It is done live: nobody is disconnected and no data moves.</p><p>${letter}: is now ${S.SRV.gb(v.size)} with ${S.SRV.gb(S.SRV.free(v))} free. On a virtual server the infrastructure team first makes the virtual disk bigger; this is the second half of that job.</p>`);
    },
    volShrink(c, letter, by) { const v = S.srv(c.id).vols[letter]; by = round(+by); if (!v) return 'The volume does not exist.'; if (!(by > 0) || by > v.size - v.used - 0.5) return 'There is not enough space available on the disk(s) to complete this operation. A volume can only be shrunk by its free space.'; v.size = round(v.size - by); done(c, `Shrank ${letter}: on ${c.name} by ${S.SRV.gb(by)}`, '<p>Shrinking gives free space at the end of a volume back to the disk as unallocated space.</p>'); },
    volDelete(c, letter) {
      const s = S.srv(c.id), v = s.vols[letter];
      if (!v) return 'The volume does not exist.';
      if (v.boot) return 'Windows cannot delete the system or boot volume on this disk.';
      if (s.shares.some(x => x.path.toUpperCase().startsWith(letter + ':'))) return `The volume ${letter}: is in use: folders on it are shared. Stop sharing them first.`;
      s.disks[v.disk].parts = s.disks[v.disk].parts.filter(p => p.vol !== letter); delete s.vols[letter];
      done(c, `Deleted volume ${letter}: on ${c.name}`, '<p><gl-i class=warn></gl-i> Deleting a volume destroys everything stored on it. On a real server this is only done after checking the backup — twice.</p>');
    },
    volLabel(c, letter, label) { const v = S.srv(c.id).vols[letter]; if (!v) return 'The volume does not exist.'; v.label = String(label || '').slice(0, 32); done(c); },
    // Free up space the way an administrator really does: clear what is safe to clear. what = 'shadow' | 'temp'
    volClean(c, letter, what) {
      const v = S.srv(c.id).vols[letter]; if (!v) return 'The volume does not exist.';
      const was = v.used;
      if (what === 'shadow' && v.shadow && v.shadow.used > 1) { v.used = round(v.used - v.shadow.used + 0.4); v.shadow.used = 0.4; }
      else if (what === 'temp' && !v.cleaned) { v.used = round(v.used - (v.boot ? 6.2 : v.size * 0.02)); v.cleaned = true; }
      else return 'There is nothing more to clean up.';
      done(c, `Freed ${S.SRV.gb(was - v.used)} on ${letter}: (${c.name})`, what === 'shadow' ? '<p><b>Shadow copies</b> are the snapshots behind "Previous Versions". Deleting the old ones frees space at once — but users lose the ability to restore older versions of their files, so tell them.</p>' : '<p>Disk Cleanup removed temporary files, old update files and memory dumps: space nobody will miss.</p>');
    },
    // ---- shares ----
    shareAdd(c, o) {
      const s = S.srv(c.id), name = String(o.name || '').trim(), path = String(o.path || '').trim();
      if (!/^[^\\/:*?"<>|]{1,80}$/.test(name)) return 'The share name contains invalid characters.';
      if (s.shares.concat(S.SRV.adminShares(c)).some(x => x.name.toLowerCase() === name.toLowerCase())) return 'The name has already been shared.';
      if (!/^[A-Z]:\\/i.test(path) || !s.vols[path[0].toUpperCase()]) return 'The device or directory does not exist.';
      s.shares.push(share(name, path[0].toUpperCase() + path.slice(1), o.desc, { abe: o.abe !== false, perms: o.perms || [[EVERYONE, 'F']], acl: o.acl || [], made: true }));
      done(c, `Shared ${path} as \\\\${c.name}\\${name}`, `<p>A <b>share</b> publishes a folder on the network. Two locks protect it: the <b>share permissions</b> (set once, usually Everyone — Full Control) and the <b>NTFS permissions</b> on the folder, which do the real work.</p><p>Give NTFS access to an <b>AD group</b>, never to a person: then the service desk only has to add people to the group.</p>${name.endsWith('$') ? '<p>The <b>$</b> at the end hides the share from browsing; people must type its full path.</p>' : ''}`);
    },
    shareDel(c, name) { const s = S.srv(c.id), x = s.shares.find(v => v.name === name); if (!x) return 'The share does not exist.'; if (x.sys) return 'This share is required for the domain controller or the print server to work and cannot be removed here.'; s.shares = s.shares.filter(v => v !== x); done(c, `Stopped sharing \\\\${c.name}\\${name}`, '<p>The folder and its files are still on the disk, but nobody can reach them over the network any more. Mapped drives that pointed at it now fail.</p>'); },
    shareSet(c, name, patch) { const x = S.srv(c.id).shares.find(v => v.name === name); if (!x) return 'The share does not exist.'; Object.assign(x, patch); done(c); },
    // ---- backup ----
    backupNow(c) {
      const s = S.srv(c.id); if (!s.inst['Windows-Server-Backup'] || !s.bak) return 'Windows Server Backup is not installed on this computer.';
      const t = s.bak.sched.target, tv = /^[A-Z]:$/.test(t) ? s.vols[t[0]] : (S.srv('c-fs01').vols.E), gb = round(Object.keys(s.vols).filter(l => l !== t[0]).reduce((n, l) => n + s.vols[l].used, 0) * 0.86);
      const ok = !!tv && tv.size - tv.used > gb * 0.05 && !(s.bak.broken);
      if (ok) tv.used = round(tv.used + gb * 0.03);                                    // backups are incremental: only the changes take new space
      s.bak.runs.unshift({ at: new Date().toISOString(), ok, kind: 'Manual', gb: ok ? gb : 0, err: ok ? '' : s.bak.broken || 'There is not enough space on the backup storage location.' });
      done(c, ok ? `Backup of ${c.name} completed` : `Backup of ${c.name} failed`, ok ? '<p>A backup you have not test-restored is only a hope. The rule most companies follow is <b>3-2-1</b>: three copies, on two kinds of storage, one of them off-site.</p>' : '<p>The backup did not complete. Read the error, fix the cause (usually the destination: full, offline or no permission) and run it again — a server with no recent backup is one failure away from data loss.</p>');
      return ok ? undefined : s.bak.runs[0].err;
    },
    // Delete old backups, keeping the newest "keep" — what "wbadmin delete backup -keepVersions:n" does. Frees space on the backup disk.
    backupPrune(c, keep) {
      const s = S.srv(c.id); if (!s.bak) return 'Windows Server Backup is not installed on this computer.';
      const good = s.bak.runs.filter(r => r.ok), t = s.bak.sched.target, tv = /^[A-Z]:$/.test(t) ? s.vols[t[0]] : S.srv('c-fs01').vols.E;
      keep = Math.max(1, +keep || 1);
      if (good.length <= keep && !(tv && tv.bloat)) return 'There are no backups to delete: only ' + good.length + ' version(s) exist.';
      const drop = good.slice(keep), freed = tv ? round((tv.bloat || 0) + drop.length * 3.1) : 0;
      s.bak.runs = s.bak.runs.filter(r => !drop.includes(r));
      if (tv) { tv.used = round(Math.max(1, tv.used - freed)); delete tv.bloat; }
      done(c, `Deleted old backups of ${c.name} (kept the newest ${keep})`, `<p>Backups pile up until the backup disk is full — and then the next backup fails. Deleting the oldest versions frees the space (${S.SRV.gb(freed)} here).</p><p>How many versions to keep is a business decision (the <b>retention policy</b>): ask before deleting anything older than the policy allows.</p>`);
    },
    // ---- print queue on the print server ----
    jobCancel(c, printer, id) { const p = (S.srv(c.id).printers || []).find(x => x.name === printer); if (!p) return 'The printer does not exist.'; p.jobs = id == null ? [] : p.jobs.filter(j => j.id !== id); done(c, id == null ? `Cancelled all documents on ${printer}` : `Cancelled a document on ${printer}`, '<p>One damaged document at the front of a queue blocks every job behind it. Cancelling it (or all of them) lets the queue move again; the users simply print again.</p>'); },
    printerSet(c, printer, patch) { const p = (S.srv(c.id).printers || []).find(x => x.name === printer); if (!p) return 'The printer does not exist.'; Object.assign(p, patch); done(c); },
    // ---- IIS ----
    siteState(c, name, on) { const i = S.srv(c.id).iis, x = i && i.sites.find(v => v.name === name); if (!x) return 'The site does not exist.'; if (on) { const clash = i.sites.find(v => v !== x && v.state === 'Started' && v.bind.some(b => x.bind.some(k => k[2] === b[2] && k[3] === b[3]))); if (clash) return `This Web site cannot be started. Another Web site may be using the same port. (${clash.name})`; } x.state = on ? 'Started' : 'Stopped'; done(c, `${on ? 'Started' : 'Stopped'} the site "${name}" on ${c.name}`, '<p>A stopped site does not answer at all: browsers show "can\'t reach this page". The server and the other sites keep running.</p>'); },
    poolState(c, name, on) { const i = S.srv(c.id).iis, x = i && i.pools.find(v => v.name === name); if (!x) return 'The application pool does not exist.'; x.state = on ? 'Started' : 'Stopped'; done(c, `${on ? 'Started' : 'Stopped'} the application pool "${name}" on ${c.name}`, '<p>An <b>application pool</b> is the worker process that runs a site\'s code. When it is stopped the site still answers — with <b>HTTP 503 Service Unavailable</b>. Pools stop themselves after repeated crashes ("rapid-fail protection"), so after starting it, check the Application event log for the reason.</p>'); },
    // ---- restart ----
    restart(c) { const s = S.srv(c.id), p = S.pcx(c.id); p.restart = false; p.killed = []; if (S.sysOnRestart) S.sysOnRestart(c); s.loc.boot = new Date().toISOString(); stamp(c, 'The server was restarted'); done(c, `Restarted ${c.name}`, `<p>Everything this server does stopped for a few minutes${c.parent === 'dc' ? ' — the other domain controller kept logons and DNS working, which is exactly why there are two' : ''}. On a production server a restart is planned, announced and done outside working hours.</p>`); }
  };

  // ---------------------------------------------------------------------------
  // 5. Shares the learner created (or stopped) show up in File Explorer as well.
  //    File Explorer's own list is Sim.fsShares (apps-pc.js).
  // ---------------------------------------------------------------------------
  function syncShares() {
    const T = S.fsShares, all = (S.state.ext || {}).srv; if (!T) return;
    Object.keys(T).forEach(k => { if (T[k].made) delete T[k]; });
    const fs = all && all['c-fs01']; if (!fs) return;
    fs.shares.filter(x => x.made && !T[x.name]).forEach(x => { T[x.name] = { note: x.desc || 'Shared folder', acl: x.acl || [], tree: {}, made: true }; });
  }
  S.srvSyncShares = syncShares;
  // Is this share of the file server still published? (File Explorer asks before it lists or opens one.)
  S.shareLive = name => { const all = (S.state.ext || {}).srv, fs = all && all['c-fs01']; return !fs || fs.shares.some(x => (x.key || x.name).toLowerCase() === String(name).toLowerCase()); };

  // ---------------------------------------------------------------------------
  // 6. What a server is complaining about right now. Server Manager turns these into
  //    red tiles; the same facts are what a ticket about that server is really about.
  //    Each: { lvl: 'Error' | 'Warning', id, src, log, text, x }
  // ---------------------------------------------------------------------------
  S.srvEvents = function (c) {
    const s = S.srv(c.id), out = []; if (!s) return out;
    const ev = (lvl, id, src, log, text, x) => out.push({ lvl, id, src, log, text, x: x || 'sm.event' });
    Object.keys(s.vols).forEach(l => { if (S.srvLow(s.vols[l])) ev(S.SRV.free(s.vols[l]) < 2 ? 'Error' : 'Warning', 2013, 'srv', 'System', `The ${l}: disk is at or near capacity. You may need to delete some files.`, 'sm.event.disk'); });
    if (S.svc) S.svc.list(c).forEach(v => { if (/^Automatic/.test(v.t) && S.svc.state(c, v.n) === 'Stopped' && !(S.pcx(c.id).svc[v.n] || {}).start) ev('Error', 7031, 'Service Control Manager', 'System', `The ${v.d} service terminated unexpectedly.`, 'sm.event.service'); });
    if (s.bak && s.bak.runs[0] && !s.bak.runs[0].ok) ev('Error', 517, 'Microsoft-Windows-Backup', 'Application', `The backup operation that started at ${S.fmtDate(s.bak.runs[0].at)} has failed. ${s.bak.runs[0].err}`, 'sm.event.backup');
    (s.iis ? s.iis.pools : []).forEach(p => { if (p.state === 'Stopped' && s.iis.sites.some(x => x.pool === p.name && x.state === 'Started')) ev('Error', 5002, 'WAS', 'System', `Application pool '${p.name}' is being automatically disabled due to a series of failures in the process(es) serving that application pool.`, 'sm.event.pool'); });
    (s.printers || []).forEach(p => { if (p.jobs.some(j => j.err)) ev('Error', 372, 'Microsoft-Windows-PrintService', 'Application', `The document ${p.jobs.find(j => j.err).doc}, owned by ${p.jobs.find(j => j.err).owner}, failed to print on printer ${p.name}.`, 'sm.event.print'); });
    if (S.pcx(c.id).restart) ev('Warning', 1074, 'User32', 'System', 'A restart is required to finish installing updates or features.', 'sm.event.restart');
    return out;
  };

  // Is the intranet site answering? 'ok' · '503' (its application pool is stopped) · 'down' (site or web service stopped, or the server is off)
  S.webState = function () {
    const c = S.obj('c-web01'), s = c && S.srv(c.id), site = s && s.iis && s.iis.sites.find(x => x.name === 'Intranet');
    if (!c || !c.online || !site || site.state !== 'Started' || !s.inst['Web-Server'] || (S.svc && S.svc.state(c, 'W3SVC') !== 'Running')) return 'down';
    const pool = s.iis.pools.find(p => p.name === site.pool);
    return pool && pool.state === 'Started' && (!S.svc || S.svc.state(c, 'WAS') === 'Running') ? 'ok' : '503';
  };

  // Open another tool against the same computer, and in the same way, as the tool you are in.
  S.openLike = (app, from) => S.openOn(app, S.host(from).id, S.hostVia(from) || undefined);
  // The consoles on Server Manager's Tools menu that look at ONE computer (apps-srv*.js). Like Sim.PC_TOOLS, they follow Sim.host(app).
  S.SRV_TOOLS = ['srvmgr', 'compmgmt', 'diskmgmt', 'fsrm', 'wbadmin', 'printmgmt', 'secpol', 'wfas', 'lusrmgr', 'certlm', 'taskschd', 'perfmon', 'resmon', 'regedit', 'msconfig', 'msinfo', 'iis'];
  // The consoles that manage the whole domain: the same from your PC (RSAT) or from a domain controller.
  S.DOMAIN_TOOLS = ['ad', 'gpmc', 'dns', 'dhcp', 'dssite', 'domain', 'adac', 'adsi'];

  // The knowledge-base article the server tickets point to (tickets.js holds the others).
  if (S.KB && !S.KB.some(a => a[0] === 'kb-server')) S.KB.push(['kb-server', 'Windows Server: first checks', `<p>Brightwave runs five Windows servers. All are virtual machines; nobody works at their keyboard.</p><ul><li><b>BW-DC01, BW-DC02</b> — domain controllers: logons, Group Policy, DNS. DC01 also hands out IP addresses (DHCP).</li><li><b>BW-FS01</b> — file server: the department shares (D:) and the backups (E:).</li><li><b>BW-PRINT01</b> — print server: the queues of both office printers.</li><li><b>BW-WEB01</b> — web server (IIS): the intranet.</li></ul>
    <h4>1. Look before you touch</h4><p>Open <b>Server Manager</b>. A red tile tells you which server and which area: <b>Manageability</b> (is it reachable?), <b>Events</b>, <b>Services</b>. From PowerShell: <code>Get-WinEvent -ComputerName BW-FS01</code>, <code>Get-Service -ComputerName BW-WEB01</code>, <code>Get-Volume -CimSession BW-FS01</code>.</p>
    <h4>2. Three ways to work on a server</h4><ol><li><b>From your own PC</b> with the admin consoles (Server Manager, Computer Management, Print Management, IIS Manager) — preferred.</li><li><b>PowerShell</b>: add <code>-ComputerName</code>, or <code>Enter-PSSession BW-FS01</code>.</li><li><b>Remote Desktop</b> (<code>mstsc</code>) when it has to be done on the server itself. Sign out when finished: a server has only two admin sessions.</li></ol>
    <h4>3. The usual suspects</h4><ul><li><b>"Not enough space" on a share</b> — the server's volume is full. Volumes › Extend Volume if the disk has unallocated space; otherwise free space (old shadow copies).</li><li><b>Everyone lost the same service</b> — an automatic service stopped. Start that one service; do not restart the server.</li><li><b>Intranet says 503</b> — the site's application pool is stopped. IIS Manager › Application Pools › Start.</li><li><b>One printer prints for nobody</b> — a failed document at the head of the queue on BW-PRINT01. Cancel that one job.</li><li><b>Backup failed</b> — read the reason, fix the destination, then <b>run the backup again</b>.</li></ul>
    <h4>4. Rules on servers</h4><ul><li>Restarts are planned and approved. Read the server name twice.</li><li>Never shut a server down from your desk: you cannot switch it on again.</li><li>No browsing, no email, no "just trying something" on a server.</li><li>Roles and features are installed only on request (change approved).</li><li>Write down what you changed. The next person reads your ticket notes first.</li></ul>`]);

  syncShares();
  const reset = S.reset; S.reset = function () { const r = reset.apply(this, arguments); syncShares(); return r; };
})();
