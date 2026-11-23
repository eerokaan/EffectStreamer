# EffectStreamer Deployment

## Introduction

EffectStreamer runs as standalone applications on Linux and Windows:

- **Local-use:** One `est-server` and two `est-gui` clients, each with its bundled `est-core`
- **Remote-use:** One `est-server` with adjacent `est-core`s, plus an external HTTPS webserver for the browser frontend

## The configuration files

For local-use experiments, configure the server and both Electron clients. For remote-use experiments, configure only the server; participants join through a browser and do not need a GUI configuration file.

| Mode       | Component    | Example file                            | Runtime filename         |
| ---------- | ------------ | --------------------------------------- | ------------------------ |
| Local-use  | Server       | [est-server.config.local.example.json]  | `est-server.config.json` |
| Remote-use | Server       | [est-server.config.remote.example.json] | `est-server.config.json` |
| Local-use  | Electron GUI | [est-gui.config.example.json]           | `est-gui.config.json`    |

[est-server.config.local.example.json]: ../est-server/est-server.config.local.example.json
[est-server.config.remote.example.json]: ../est-server/est-server.config.remote.example.json
[est-gui.config.example.json]: ../est-gui/est-gui.config.example.json

**Install:** Deploy these files on each machine, copy the appropriate example to the directory below and give it the runtime filename shown in the table:

- Linux: `~/effectstreamer/`
- Windows: `%USERPROFILE%\effectstreamer\`

**Set the study language:** Within `est-server.config.json`, set `sessions.general.language` to `en` (English) or `de` (German). This setting applies to all participants and selects the matching audio-check WAV file.

**Find study results:** The server saves results in the `sessions` folder inside its configuration directory.

For the full list of supported settings, see the [server configuration](../est-server/README.md) and [GUI configuration](../est-gui/README.md) guides.

## Usage

### Operation modes

**Local-use:**

Configure the `est-server` LAN address and give the two Electron clients distinct `client-a`/`client-b` identities and reachable LAN addresses. Start the server before both clients; use the [GUI launch instructions](../est-gui/README.md#usage) for the matching Linux AppImage or Windows installer. Audio setup is optional only when disabled by the local-use server configuration.

**Remote-use:**

Replace the example study IDs, completion codes, DNS names and experiment settings. Keep the server on `127.0.0.1:3000` behind an HTTPS proxy like nginx and configure reachable ICE/TURN services as described below. The bundled core is selected automatically as adjacent `core/est-core` on Linux or `core/est-core.exe` on Windows. Start conservatively with `server.maxActivePairs: 1` and grow larger to get a feel for the servers capacity. Device and P.501 setup (`sessions.general.audioSetup`) is mandatory for remote-use.

### Operating systems

**Linux:**

From the server distribution directory, launch either configured mode with:

```bash
chmod +x est-server
EST_SERVER_TYPE=harness ./est-server
```

**Windows:**

From the server distribution directory in Command Prompt, launch either configured mode with:

```bat
set "EST_SERVER_TYPE=harness"
est-server.exe
```

## Networking

For **remote-use**, copy the contents of `est-gui/dist/web/` to a fresh document root on the HTTPS webserver. For example, on Linux, from the repository root:

```bash
sudo install -d -m 0755 /var/www/effectstreamer
sudo cp -R est-gui/dist/web/. /var/www/effectstreamer/
```

The result must be `/var/www/effectstreamer/index.html`, with `assets/` and `audio/` beside it. Serve that index for `/` and `/experiment`, including entry URLs with query strings, without redirecting away the Prolific parameters. Keep configuration, credentials, certificates and results outside the document root.

On the same HTTPS origin, forward `/api/` (including recording uploads) and `/socket.io/` to `est-server` without stripping either prefix. The [nginx example](nginx.example.conf) uses `127.0.0.1:3000` because both processes run on the same machine. If the web server is on another machine, point its upstream at a private connection or tunnel to `est-server`; participants still use only the public study URL.

Support Socket.IO polling and WebSocket upgrades, and allow 1 MiB upload chunks plus request framing. For nginx, include the example in the `http` context, set the hostname, document root and TLS paths, then run `sudo nginx -t` before reloading. Use valid certificates, HSTS, `X-Content-Type-Options: nosniff` and `Referrer-Policy: no-referrer`; permit same-origin microphone/speaker selection.

Use an existing compatible STUN/TURN service or the optional [coturn example](turnserver.example.conf). For coturn, copy it to private `turnserver.local.conf`, replace public IP/DNS/certificate paths and generate a private random `static-auth-secret`. Put the same value in `remote.turnSecret` in the private `est-server.config.json`, and set `remote.iceServers` and `remote.turnUrls` to the reachable service URLs. The template is not runnable as-is. Start coturn independently, for example `turnserver -c /absolute/path/to/turnserver.local.conf`; it need not run on the same machine or OS as EffectStreamer. Arrange certificate renewal/reload for both HTTPS and TURN hostnames.

| Port(s)         | Access        | Remote-use purpose                                      |
| --------------- | ------------- | ------------------------------------------------------- |
| TCP 443         | Public        | HTTPS for the study site, Socket.IO, and uploads        |
| TCP 80          | Public        | Only if required by the chosen certificate setup        |
| TCP 3000        | Loopback only | `est-server` backend                                    |
| UDP 40000–49999 | Loopback only | Private RTP/L16 traffic                                 |
| UDP 50000–59999 | Public        | Core ICE range in the remote-use server example         |
| UDP + TCP 3478  | Public        | STUN/TURN service                                       |
| TCP 5349        | Public        | TURN over TLS                                           |
| UDP 60000–60999 | Public        | Coturn relay allocation range in the optional template  |

## Compilation

To build from source, you'll need Node 22.22.3, npm 10.9.8, GCC, and two items for the operating system you're building for:

- The **GStreamer 1.28.7 SDK**. Set `SDK` to its absolute path.
- The **custom `estnetsim` plugin**. Set `EST_NETSIM_PLUGIN` to its absolute path. GStreamer's standard `netsim` plugin won't work here.

On a fresh clone, use Git LFS to download the images used by the GUI. You don't need the packaged cores or runtime ZIPs in the repository for a source build.

### Linux

Follow the [server compilation instructions](../est-server/README.md#compilation) to build the Linux core and server. Then install the GUI dependencies from the repository root:

```bash
npm --prefix est-gui ci
```

For a **local-use** study, package the desktop app:

```bash
npm --prefix est-gui run build:linux
```

For a **remote-use** study, build the website:

```bash
npm --prefix est-gui run build:web
```

### Windows

Follow the Windows instructions in the [server compilation guide](../est-server/README.md#compilation) to build the Windows core and server. Then run `npm --prefix est-gui ci` from the repository root. For a local-use study, package the [Windows desktop app](../est-gui/README.md#compilation) with `npm --prefix est-gui run build:win`. For a remote-use study, build the website with `npm --prefix est-gui run build:web`.

## Verification

Before recruiting participants, run a trial conversation on the operating systems, audio devices, and networks you plan to use.

### For a local-use study

Check that the desktop app finds the microphones and outputs through ALSA on Linux or WASAPI2 on Windows. Try both the default devices and another input and output. Listen to the P.501 audio check, then try both participant roles in the SCT and LST tasks.

### For a remote-use study

1. **Open the public site:** Visit `/` and `/experiment?probe=1` over HTTPS. Both should load the page and its scripts, and the second URL should keep its query string. Check that `/api/config` returns `Cache-Control: no-store` and exposes no secrets.
2. **Try a participant's browser:** Use a valid study link in each supported desktop browser: Chrome, Edge, Firefox, and Safari. Grant microphone access, select an audio output, and make sure both participants can hear each other.
3. **Check the connections:** Confirm that the authenticated Socket.IO connection upgrades to WebSocket and that recording chunks upload. Test a direct ICE connection, then force each TURN route separately: UDP, TCP-only, and TLS-only. Check which route the call actually used.

### For either operation mode

- **Check what was saved:** After a trial, look for the ratings and the expected 48 kHz mono PCM WAV files. Try disconnecting and rejoining, reloading after audio has been lost from memory, interrupting an upload, and restarting `est-server`. A missing recording should never be marked complete.
- **Try both study languages:** For English and German, check the server's `sessionLanguage`, listen to the selected setup WAV, and go through setup, the questionnaire, and both task roles. Check the language saved in `session.json`.
- **Test at study scale:** Run full-length conditions with the number of pairs you expect. Test again before raising the pair limit; a trial on localhost can't tell you how many pairs the deployment will support. When you stop the server, check that it shuts down within the expected time, releases its ports, and leaves no processes running.

## Temporary files

You can remove intermediate build files, caches, and generated test fixtures and reports when you're finished using them. Each checkout and test run has its own temporary files. Their location depends on where you run the tools:

- **Linux:** `/tmp/effectstreamer/<user>/<checkout-or-installation>/<component>/`. This also applies when you build for Windows on Linux.
- **Native Windows:** the `effectstreamer` folder inside the system temporary directory.

Use permanent storage for recordings, study results, configuration, and credentials, as well as installed dependencies, SDKs, and finished `dist` packages. After cleanup, the tools recreate their temporary directories. Rebuild any compiled files you need before testing or packaging again.

Your operating system decides what gets cleared at reboot. EffectStreamer doesn't install a cleanup service. On Linux systems that use systemd, an administrator can enable cleanup at boot by installing the [tmpfiles rule](tmpfiles.example.conf) from the repository root:

```bash
sudo install -m 0644 deployment/tmpfiles.example.conf /etc/tmpfiles.d/effectstreamer.conf
```

The rule clears the temporary files only when systemd runs removal in boot mode. Don't run `systemd-tmpfiles --remove --boot` while a build or experiment is running. Windows cleanup is managed separately.
