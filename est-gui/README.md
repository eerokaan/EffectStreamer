# est-gui

Participants use `est-gui` to check their audio, read task instructions, and rate each conversation. Choose the version that matches your study:

- **Lab-use:** Both participants use the desktop app. [Configure each lab computer](#configuration-file) before opening the app.
- **Remote-use:** Both participants open the study link in a browser. They don't need to install anything or copy a configuration file. See [Remote-use handling](#remote-use-handling) to prepare the study site.

## Configuration file

On each lab-use computer, copy the [est-gui configuration example](est-gui.config.example.json) to the location below. Use the home folder of the account that will run the app.

| Platform | Configuration file                                 |
| -------- | -------------------------------------------------- |
| Linux    | `~/effectstreamer/est-gui.config.json`             |
| Windows  | `%USERPROFILE%\effectstreamer\est-gui.config.json` |

1. Set `server.url` to the address of `est-server` on the lab network, for example `http://192.168.1.5:3000`. Use the same URL on both computers, without a path or query string. The example address `127.0.0.1` only works when `est-server` is on the same machine.
2. Set `client.identity` to `client-a` on the first computer and `client-b` on the second. Set `client.ipAddress` to that computers own LAN address.
3. For a typical lab-use setup, leave `audio.backend` as `native` and both `audio.devices.source` (microphone) and `audio.devices.sink` (playback) as `default`. To have each participant test their devices before the tasks, set `sessions.general.audioSetup` to `true` in the [est-server configuration](../est-server/README.md#configuration-file).

## Usage

### Local-use handling

Start [est-server](../est-server/README.md#usage) first. Before recruiting participants, run a trial with the microphones and headphones you plan to use and [check the saved recordings](../est-server/README.md#retrieve-the-results).

When the audio check is enabled, select the microphone and playback device, check the input level, and confirm that the speech sample is audible. If you change a device, test it again before starting a condition.

The desktop app keeps recordings in the user's `effectstreamer/recordings/` folder until `est-server` confirms it has saved them. Set `audio.recordingDir` if you need a different folder. Leave pending recordings and enrollment files in place. For the next lab pair, finish the session, then close and relaunch both desktop apps. Keep `est-server` running. Relaunching during an unfinished session resumes it instead.

**Linux:** Open a terminal in the folder containing the AppImage and run:

```bash
chmod +x ./*.AppImage
./*.AppImage
```

**Windows:** Run the `.exe` installer on each participant's computer, then open EffectStreamer from the Start menu.

### Remote-use handling

Ask the person hosting the study to extract `est-gui/dist/EffectStreamer-<version>-Web.zip` into the study's HTTPS document root. Both `/` and `/experiment` must open the study page and preserve the Prolific identifiers in the link. The [networking guide](../meta-deployment/README.md#networking) explains how to connect the website to `est-server` and carry the conversation audio.

Send participants their Prolific study link. Each participant grants microphone access, checks the input level, listens to the full speech sample, and confirms they heard it. If the browser offers only the system default output, select the intended headphones in the computer's sound settings. After the questionnaire, participants wait for a partner.

Ask participants to leave the study tab open until they see their outcome. Closing or refreshing it can lose audio that hasn't finished uploading.

## Compilation

If you have the packaged desktop app or website, you can skip this section. To build from source, use Node 22.22.3 and npm 10.9.8. On a fresh clone, download the study images with Git LFS. From the repository root, run `npm --prefix est-gui ci` to install the `est-gui` dependencies. All three builds write directly to `est-gui/dist/`. The version in each filename comes from `est-gui/package.json`. To rebuild the same target and version, move its existing release file aside; other releases can stay in place.

GUI builds use `est-gui/build/app/` for the compiled Electron app, `cache/` for tool caches, and `runs/` for temporary build files. Keep `est-gui/build/` and `est-gui/dist/` on the same filesystem so a finished release can be published by renaming it.

For desktop builds, follow the [est-core build guide](../est-core/README.md#compilation) to prepare the Linux build machine. Export `SDK` and `EST_NETSIM_PLUGIN` as absolute paths to the GStreamer 1.28.7 SDK and custom `estnetsim` plugin for the target platform. To package a runtime already prepared by `bundle.sh`, set `EST_GUI_CORE_RESOURCES` to the absolute path of `est-gui/build/runtime/`.

### Linux

Use the Linux SDK and `.so` plugin. From the repository root, build `est-core` and package `est-gui`:

```bash
TARGET_OS=linux bash est-core/build_scripts/build.sh
npm --prefix est-gui run build:linux
```

Copy `est-gui/dist/EffectStreamer-<version>-Linux.AppImage` to each lab computer.

### Windows

On the Linux build machine, install Wine and make sure `wine64` is available. Use the MinGW SDK and `.dll` plugin, then run:

```bash
unset EST_PKG_CONFIG_EXTRA_PATH

TARGET_OS=win bash est-core/build_scripts/build.sh
npm --prefix est-gui run build:win
```

Copy `est-gui/dist/EffectStreamer-<version>-Windows.exe` to each lab computer.

### Website

The browser version does not require a local `est-core` build. From the repository root, run:

```bash
npm --prefix est-gui run build:web
```

Extract `est-gui/dist/EffectStreamer-<version>-Web.zip` as described under [Remote-use handling](#remote-use-handling). The archive contains `index.html` at its root, alongside `assets/` and `audio/`.
