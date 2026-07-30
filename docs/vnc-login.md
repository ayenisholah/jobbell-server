# Manual browser login through VNC and SSH

The authenticated collectors use one persistent Chrome profile. Interactive login and headless scanning must never use that profile at the same time. Pause the PM2 service before beginning and verify that no JobBell Chrome process remains.

On the VPS, start a temporary virtual X display owned by the JobBell service account. Start the lightweight window manager on that display, then start x11vnc against the same display. Configure x11vnc to listen only on the VPS loopback interface and choose a private local port. Never bind it to all interfaces and never add that port to the VPS firewall.

From the workstation, establish an SSH local-forward connection. The workstation end of the forward must also bind only to loopback. It carries a chosen workstation-local port to the VPS loopback VNC port through the authenticated SSH session. Keep the SSH terminal open for the duration of the login.

Point a trusted VNC client at the workstation loopback address and its local forwarded port. The VNC client must not connect to the VPS's public address. If the client reports a direct internet connection, stop and correct the tunnel before entering credentials.

Within the temporary desktop, run the repository's browser-login operation with the virtual display and persistent profile selected. Sign in manually, complete any permitted two-factor authentication, and configure saved searches in supported boards. Leave each genuine results page open before completing capture. JobBell rejects login, verification, CAPTCHA, and access-denied pages and stores captured sources in a paused state.

Close the browser-login operation, VNC server, window manager, virtual display, and SSH tunnel. Confirm that the profile directory remains readable only by the service account. Enable and scan one captured source at a time through the administration CLI. Restart PM2 only after the interactive browser has fully exited.

Do not automate credentials, CAPTCHA, two-factor authentication, proxy rotation, or access-control bypasses. If a source does not accept the VPS session, leave it disabled and use its public feed, authorized email alerts, or direct company board instead.
