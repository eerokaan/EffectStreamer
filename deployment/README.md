# EffectStreamer Deployment

## Introduction

EffectStreamer runs as standalone applications on Linux and Windows:

- **Local-use:** One `est-server` and two `est-gui` clients, each with its bundled `est-core`
- **Remote-use:** One `est-server` with an adjacent `est-core` executable, plus an external HTTPS webserver for the `est-gui` browser frontend

The **deployment machine** is the computer where you install and run `est-server`.

## Configuration files

For local-use experiments, configure `est-server` and both `est-gui` desktop clients. For remote-use experiments, configure only `est-server`; participants join through a browser and do not need an `est-gui` configuration file.

| Mode       | Component    | Example file                            | Runtime filename         |
| ---------- | ------------ | --------------------------------------- | ------------------------ |
| Local-use  | `est-server` | [est-server.config.local.example.json]  | `est-server.config.json` |
| Remote-use | `est-server` | [est-server.config.remote.example.json] | `est-server.config.json` |
| Local-use  | `est-gui`    | [est-gui.config.example.json]           | `est-gui.config.json`    |

**Install:** Copy the `est-server` example for your study to the deployment machine. For local-use studies, also copy the `est-gui` example to each participant computer. Use the directory below and the runtime filename shown in the table:

- Linux: `~/effectstreamer/`
- Windows: `%USERPROFILE%\effectstreamer\`

**Set the study language:** Within `est-server.config.json`, set `sessions.general.language` to `en` (English) or `de` (German). This setting applies to all participants and selects the matching audio-check WAV file.

**Find study results:** `est-server` saves results in the `sessions` folder inside its configuration directory.

## Deployment

In the table below, `$est_core_files` is the directory containing the prepared `est-core` executable, `gst-lib/` and `build-inputs.json`. Create the installation directory on the deployment machine and copy each artifact into place, keeping its name.

| Artifact                     | Linux source                        | Windows source                      | Copy into   |
| ---------------------------- | ----------------------------------- | ----------------------------------- | ----------- |
| `est-server` executable      | `est-server/dist/est-server`        | `est-server/dist/est-server.exe`    | `./`        |
| `est-core` executable        | `$est_core_files/est-core`          | `$est_core_files/est-core.exe`      | `est-core/` |
| `est-core` and plugin hashes | `$est_core_files/build-inputs.json` | `$est_core_files/build-inputs.json` | `est-core/` |
| GStreamer runtime            | `$est_core_files/gst-lib`           | `$est_core_files/gst-lib`           | `est-core/` |

Copy `gst-lib` recursively so that `est-core/gst-lib/` on the deployment machine contains the libraries, plugin scanner and plugins, including `libestnetsim.so` (Linux) or `libestnetsim.dll` (Windows). The SDK stays on the build machine.

Install the matching [configuration files](#configuration-files) under the running account's home directory. For a remote-use study with Ubuntu on the deployment machine, install `rsync` on both the build machine and the deployment machine. From the build checkout root, run the commands below. Replace `study@deployment-machine.com` with the SSH login for the account that will run `est-server` and set `est_core_files` to the location of your Linux `est-core` artifacts:

```bash
deployment_machine=study@deployment-machine.com
est_core_files="$HOME/est-artifacts/linux"

ssh "$deployment_machine" 'mkdir -p "$HOME/est-server/est-core" "$HOME/effectstreamer"'

rsync -a est-server/dist/est-server "$deployment_machine:est-server/"
rsync -a "$est_core_files/" "$deployment_machine:est-server/est-core/"
rsync -a --ignore-existing est-server/est-server.config.remote.example.json "$deployment_machine:effectstreamer/est-server.config.json"
```

The last command preserves any existing site configuration. On the deployment machine, edit `~/effectstreamer/est-server.config.json` with the study's [remote-use settings](../est-server/README.md#remote-use-definitions), then start `est-server` from `~/est-server` as described under [Usage](#usage). Publish the [browser frontend](#networking) separately on the study's HTTPS webserver.

## Usage

### Operation modes

**Local-use:**

Configure the `est-server` LAN address and give the two Electron clients distinct `client-a`/`client-b` identities and reachable LAN addresses. Start `est-server` before both clients; use the [est-gui launch instructions](../est-gui/README.md#usage) for the matching Linux AppImage or Windows installer. Audio setup is optional only when disabled in the local-use `est-server` configuration.

**Remote-use:**

Replace the example study IDs, completion codes, DNS names and experiment settings. Keep `est-server` on `127.0.0.1:3000` behind an HTTPS proxy like nginx and configure reachable ICE/TURN services as described below. `est-server` finds `est-core` at `est-core/est-core` on Linux or `est-core/est-core.exe` on Windows, relative to its own executable. Start with `server.maxActivePairs: 1` and test the deployment machine's capacity before increasing it. Device and P.501 setup (`sessions.general.audioSetup`) is mandatory for remote-use.

### Operating systems

**Linux:**

From the installation directory, launch `est-server` in either configured mode with:

```bash
chmod +x est-server
EST_SERVER_TYPE=harness ./est-server
```

**Windows:**

From the installation directory, launch `est-server` in either configured mode in Command Prompt with:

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

On the same HTTPS origin, forward `/api/` (including recording uploads) and `/socket.io/` to `est-server` without stripping either prefix. The [nginx example](nginx.example.conf) uses `127.0.0.1:3000` because nginx runs on the deployment machine alongside `est-server`. If nginx runs elsewhere, use a private connection or tunnel to the deployment machine for its upstream; participants still use only the public study URL.

Support Socket.IO polling and WebSocket upgrades, and allow 1 MiB upload chunks plus request framing. For nginx, include the example in the `http` context, set the hostname, document root and TLS paths, then run `sudo nginx -t` before reloading. Use valid certificates, HSTS, `X-Content-Type-Options: nosniff` and `Referrer-Policy: no-referrer`; permit same-origin microphone/speaker selection.

Use an existing compatible STUN/TURN service or the optional [coturn example](turnserver.example.conf). For coturn, copy it to private `turnserver.local.conf`, replace public IP/DNS/certificate paths and generate a private random `static-auth-secret`. Put the same value in `remote.turnSecret` in the private `est-server.config.json`, and set `remote.iceServers` and `remote.turnUrls` to the reachable service URLs. The template is not runnable as-is. Start coturn independently, for example `turnserver -c /absolute/path/to/turnserver.local.conf`; it can run elsewhere and use a different OS from the deployment machine. Arrange certificate renewal/reload for both HTTPS and TURN hostnames.

| Port(s)         | Access        | Remote-use purpose                                      |
| --------------- | ------------- | ------------------------------------------------------- |
| TCP 443         | Public        | HTTPS for the study site, Socket.IO, and uploads        |
| TCP 80          | Public        | Only if required by the chosen certificate setup        |
| TCP 3000        | Loopback only | `est-server` backend                                    |
| UDP 40000–49999 | Loopback only | Private RTP/L16 traffic                                 |
| UDP 50000–59999 | Public        | `est-core` ICE range in the `est-server` example        |
| UDP + TCP 3478  | Public        | STUN/TURN service                                       |
| TCP 5349        | Public        | TURN over TLS                                           |
| UDP 60000–60999 | Public        | Coturn relay allocation range in the optional template  |

## Compilation

- [est-server executable](../est-server/README.md#compilation): Build `est-server` for Linux or `est-server.exe` for Windows
- [est-core with GStreamer](../est-core/README.md#compilation): Compile `est-core` and prepare the directory used as `$est_core_files` in the deployment commands
- [est-gui](../est-gui/README.md#compilation): Use the desktop app ([Linux](../est-gui/README.md#linux) / [Windows](../est-gui/README.md#windows)) for a local-use study or the [website](../est-gui/README.md#website) for a remote-use study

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
- **Try both study languages:** For English and German, check the `sessionLanguage` returned by `est-server`, listen to the selected setup WAV, and go through setup, the questionnaire, and both task roles. Check the language saved in `session.json`.
- **Test at study scale:** Run full-length conditions with the number of pairs you expect. Test again before raising the pair limit; a trial on localhost can't tell you how many pairs the deployment will support. When you stop `est-server`, check that it shuts down within the expected time, releases its ports, and leaves no processes running.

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
