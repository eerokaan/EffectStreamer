# est-core

## Introduction

`est-core` is a standalone application for VoIP conversations under different impairment conditions. It supports host audio through ALSA on Linux and WASAPI2 on Windows, plus a raw stdio backend for an external audio host.

The following impairment arguments are supported:

| Impairment          | CLI Option                 | Mode     | Default Value | Valid Values               | Notes                                                              |
| ------------------- | -------------------------- | -------- | ------------- | -------------------------- | ------------------------------------------------------------------ |
| Native (End-to-End) | `--native-delay`           | Sender   | `0`           | `0` to `INT_MAX`           | Exact additional native-branch queue delay in milliseconds         |
| Native (End-to-End) | `--native-gain`            | Receiver | `1.0`         | `0.0` to `1.0`             | `0.0` is 0% gain and `1.0` is 100% gain                            |
| Echo                | `--echo-delay`             | Sender   | `0`           | `0` to `INT_MAX`           | Exact additional echo-branch queue delay in milliseconds           |
| Echo                | `--echo-gain`              | Receiver | `0.0`         | `0.0` to `1.0`             | `0.0` is muted and `1.0` is 100% gain                              |
| Packet Loss         | `--packetloss-type`        | Sender   | `none`        | `none`, `random`, `bursty` | Loss pattern type                                                  |
| Packet Loss         | `--packetloss-ratio`       | Sender   | `0.0`         | `0.0` to `1.0`             | Values above `0.0` require `random` or `bursty` loss               |
| Packet Loss         | `--packetloss-seed`        | Sender   | `0`           | `0` to `G_MAXUINT`         | `0` chooses a random seed per stream                               |
| Packet Loss         | `--packetloss-burst-model` | Sender   | `g107-markov` | `g107-markov`              | ITU-T G.107 two-state Markov model                                 |
| Packet Loss         | `--packetloss-burst-ratio` | Sender   | `1.0`         | `1.0` to `8.0`             | ITU-T G.107 `BurstR` value                                         |

## Usage

The examples use the Linux executable `./est-core`. On Windows, use `.\est-core.exe`. For native audio devices, select `alsa` on Linux or `wasapi2` on Windows. Use `--help` to see all command-line options.

In the command syntax below, `[brackets]` mark optional arguments. Arguments outside brackets are required. Replace `<placeholders>` with your values and omit the brackets when typing a command.

### Streaming with est-core

Each participant has a sender for their microphone and a receiver for their headphones. Participant A's sender sends speech to B's receiver; B's sender sends speech to A's receiver. In a standalone lab-use conversation, start both senders before starting either receiver. In a remote-use experiment, `est-server` starts all four `est-core` instances on its host and connects them to the participants' browsers.

Both commands require an explicit `--api` choice. For a native audio device (`alsa` on Linux or `wasapi2` on Windows), use `none` to run standalone or `ndjson` when a host application controls `est-core`. Use `--api none` with `stdio` because the pipes carry audio. Use `--api ndjson` with `webrtc` so the signaling host can exchange connection messages with `est-core`.

**Sender commands:**

```text
./est-core --mode sender --api <none|ndjson> --device-type <alsa|wasapi2|stdio|webrtc>
           --recording <none|wav> --peer-ip <peer-ip> [--device-id <input-id>]
           [--native-delay <ms>] [--echo-delay <ms>]
           [--packetloss-type <none|random|bursty>] [--packetloss-ratio <0.0–1.0>]
           [--packetloss-seed <seed>] [--packetloss-burst-model <g107-markov>]
           [--packetloss-burst-ratio <1.0–8.0>]
           [--peer-port <port>] [--echo-port <port>] [--record-port <port>]
```

**Receiver commands:**

```text
./est-core --mode receiver --api <none|ndjson> --device-type <alsa|wasapi2|stdio|webrtc>
           --recording <none|wav> [--device-id <output-id>]
           [--native-gain <0.0–1.0>] [--echo-gain <0.0–1.0>]
           [--recording-dir <directory>]
           [--listen-port <port>] [--echo-port <port>] [--record-port <port>]
```

With `--device-type webrtc`, either command can also take the following browser connection options. Supply both ICE port limits together or omit both:

```text
[--ice-min-port <first> --ice-max-port <last>] [--webrtc-jitter-ms <ms>]
[--stun-server <url>] [--turn-server <url>]
```

**Lab-use example:** Suppose participant B's receiver has the address `192.168.1.20`. These are participant A's commands, each run in a separate terminal:

```bash
# A's sender: Send microphone audio to B's receiver
./est-core --mode sender --api none --device-type alsa --recording wav --peer-ip 192.168.1.20

# A's receiver: Play B's speech and save A's recordings
./est-core --mode receiver --api none --device-type alsa --recording wav
```

For participant B, use A's receiver address as `--peer-ip`.

**Remote-use example:** The following illustrates the arguments `est-server` supplies for participant A. Here B's receiver listens on `40003`, A's receiver listens on `40000`, and both browsers connect over the separate ICE range `50000–59999`. `est-server` assigns the internal ports and handles WebRTC signaling; running these commands alone does not connect a browser.

```bash
# A's sender: Receive A's browser microphone and forward it to B's receiver
./est-core --mode sender --api ndjson --device-type webrtc --recording none \
    --peer-ip 127.0.0.1 --peer-port 40003 --echo-port 40001 --record-port 40002 \
    --ice-min-port 50000 --ice-max-port 59999

# A's receiver: Send A's playback mix to A's browser
./est-core --mode receiver --api ndjson --device-type webrtc --recording none \
    --listen-port 40000 --echo-port 40001 --record-port 40002 \
    --ice-min-port 50000 --ice-max-port 59999
```

**Devices and recording parameters:**

| CLI option        | Mode     | Default               | Notes                                                   |
| ----------------- | -------- | --------------------- | ------------------------------------------------------- |
| `--device-type`   | Both     | Required              | `alsa`, `wasapi2`, `stdio`, or `webrtc`                 |
| `--device-id`     | Both     | First matching device | Native audio only: Sender input or receiver output      |
| `--api`           | Both     | Required              | `none` or `ndjson`, depending on the device type        |
| `--recording`     | Both     | Required              | `wav` or `none`; Use `none` for browser recording       |
| `--recording-dir` | Receiver | `~/effectstreamer`    | Allows using separate directories for each run          |

Use `--device-id default` to select the default audio device explicitly. Omit `--device-id` when using `stdio` with an external audio host or [WebRTC with a signaling host](#webrtc-within-est-core).

With `--recording wav`, each receiver saves two mono, 48 kHz, signed 16-bit PCM WAV files: `microphone.wav` contains the participant's own microphone, and `headphones.wav` contains their playback mix, including any configured echo. In remote experiments, `est-server` passes `--recording none` to both roles because each browser records and uploads those two tracks instead.

**Networking parameters:**

| CLI option       | Mode     | Default   | Notes                                                       |
| ---------------- | -------- | --------- | ----------------------------------------------------------- |
| `--peer-ip`      | Sender   | Required  | IP address of the conversation partner's receiver           |
| `--peer-port`    | Sender   | `9004`    | Match the partner's `--listen-port`                         |
| `--listen-port`  | Receiver | `9004`    | Port for incoming speech from the partner                   |
| `--echo-port`    | Both     | `9005`    | Match this port within each participant's pair for echo     |
| `--record-port`  | Both     | `9006`    | Match this port within the pair for microphone recording    |

For lab-use (`alsa`, `wasapi2`, or `stdio`), the receiver accepts peer speech on all IPv4 interfaces so the partner can connect over the LAN. For remote-use (`webrtc`), all `est-core` instances run on one host and exchange peer speech over loopback (`127.0.0.1`). Echo and microphone recording use loopback in both setups.

### WebRTC within est-core

In a remote experiment, participants open the study in their browser and use their own microphone and headphones. The machine running `est-server` needs no audio devices. For each participant, `est-server` starts `est-core` with `--device-type webrtc --api ndjson` and connects it to the browser. The sender takes speech from the participant’s microphone; the receiver sends the conversation audio back to their headphones.

**WebRTC parameters:**

| CLI option           | Mode     | Default   | Notes                                                     |
| -------------------- | -------- | --------- | --------------------------------------------------------- |
| `--ice-min-port`     | Both     | Automatic | First UDP port available for the browser connection       |
| `--ice-max-port`     | Both     | Automatic | Last UDP port; Must be at least the minimum               |
| `--webrtc-jitter-ms` | Both     | `20` ms   | Buffer for variation in packet arrival times (0–2000ms)   |
| `--stun-server`      | Both     | None      | Discover a reachable address; Use `stun://host:port`      |
| `--turn-server`      | Both     | None      | Relay media when needed; Repeat for up to eight servers   |

For a managed remote experiment, set the browser connection ports and STUN/TURN services in the [est-server remote configuration](../est-server/README.md#remote-use-definitions). The [networking guide](../deployment/README.md#networking) lists which ports browsers need to reach and which should stay private.

### Diagnosing with est-core

List the devices first. Then speak during the microphone check and listen during the playback check. Neither check requires a conversation partner.

```text
List devices:      ./est-core --list-devices --device-type <alsa|wasapi2>
Check microphone:  ./est-core --mode test-input --device-type <alsa|wasapi2> --test-duration <ms> [--device-id <input-id>]
Check playback:    ./est-core --mode test-output --device-type <alsa|wasapi2> --test-file <path.wav> [--device-id <output-id>]
```

**Diagnosing parameters:**

| CLI option        | Default               | Notes                                                 |
| ----------------- | --------------------- | ----------------------------------------------------- |
| `--list-devices`  | n/a                   | Show input and output IDs                             |
| `--mode`          | Required              | Choose `test-input` or `test-output`                  |
| `--device-type`   | Required              | Use `alsa` on Linux or `wasapi2` on Windows           |
| `--device-id`     | First matching device | Choose an ID from `inputs` or `outputs`               |
| `--test-duration` | Required              | Set the test duration (1–10000ms)                     |
| `--test-file`     | Required              | Choose an existing WAV file (Quote paths with spaces) |

The microphone check reports the peak level without recording or playing back your voice. For the playback check, confirm you hear the sample through the intended headphones or speakers.

**Examples:**

```bash
# List microphone and playback device IDs
./est-core --list-devices --device-type alsa

# Check the default microphone for one second
./est-core --mode test-input --device-type alsa --device-id default --test-duration 1000

# Check the default output. Replace sample.wav with a WAV file you can recognize
./est-core --mode test-output --device-type alsa --device-id default --test-file "sample.wav"
```

## Compilation

`est-core` uses GStreamer internally. The following steps show how to compile GStreamer, build `est-core` and run it with the matching runtime.

There are two important factors to consider, before starting:

- Please make sure to use Ubuntu 24.04 (or other Debian-based Linux distros) as your compiler host; We will cross-compile for Linux and Windows
- Please also make sure to work on a local filesystem, as compiling on network shares will most likely cause permission errors

### Step 1) Prepare Ubuntu

```
sudo apt-get update
sudo apt-get install python3 python3-venv git build-essential meson gcc-mingw-w64-x86-64-posix
```

### Step 2) Build GStreamer SDK

```
git clone https://git.tu-berlin.de/qu/speech-quality/effectstreamer.git EffectStreamer
cd EffectStreamer/est-core

git clone https://gitlab.freedesktop.org/gstreamer/cerbero gst-sdk
cd gst-sdk

git checkout 1.28.7
```

#### Linux

```
./cerbero-uninstalled bootstrap
./cerbero-uninstalled build gstreamer-1.0
./cerbero-uninstalled build gst-plugins-base
./cerbero-uninstalled build gst-plugins-good
./cerbero-uninstalled build gst-plugins-bad
```

#### Windows

```
./cerbero-uninstalled -c config/cross-win64.cbc bootstrap
./cerbero-uninstalled -c config/cross-win64.cbc build gstreamer-1.0
./cerbero-uninstalled -c config/cross-win64.cbc build gst-plugins-base
./cerbero-uninstalled -c config/cross-win64.cbc build gst-plugins-good
./cerbero-uninstalled -c config/cross-win64.cbc build gst-plugins-bad
```

### Step 3) Build est-core with GStreamer linking

From `est-core/` on the Linux build machine, select the target and its GStreamer 1.28.7 SDK.

For **Linux**:

```bash
export TARGET_OS=linux
export SDK=/absolute/path/to/gst-sdk/build/dist/linux_x86_64
```

For **Windows**:

```bash
export TARGET_OS=win
export SDK=/absolute/path/to/gst-sdk/build/dist/mingw_x86_64
unset EST_PKG_CONFIG_EXTRA_PATH
```

With the chosen target set, compile `est-core`:

```bash
bash build_scripts/build.sh
```

From `est-core/` on the Linux build host, print the default output path for either target without creating any files:

```bash
bash ../common/transient-paths.sh path est-core build linux est-core
bash ../common/transient-paths.sh path est-core build win est-core.exe
```

Both outputs are under `/tmp/effectstreamer/<user>/<checkout>/est-core/build/`. `EST_CORE_OUTPUT` and the test-home override `EST_TEST_TMP` must remain inside this checkout's managed temporary namespace. Build locks reject concurrent writes to the same target. The standalone C build does not require Node.js, can run from any working directory, and never copies or deletes SDK/runtime inputs.

Prefer the script above to hand-maintained compiler commands: it includes the standalone transient-cache initializer and directs compiler scratch into the managed tree. The executable initializes its own temporary/GStreamer registry paths before GStreamer starts, even without a Node host. WAV destinations remain persistent; native recordings write directly to their WAV filenames and are finalized during normal shutdown, not atomically renamed.

### Step 4) Bundle EffectStreamer NetSim Plugin

GStreamer loads the custom `estnetsim` plugin at runtime. Set `EST_NETSIM_PLUGIN` to the absolute path of `libestnetsim.so` (Linux) or `libestnetsim.dll` (Windows), built for the same SDK and architecture as `est-core`.

From `est-core/`, keep `TARGET_OS` and `SDK` set as in Step 3. Use Node to copy the compiled `est-core` executable and its runtime into a new directory:

```bash
est_core_files="$HOME/est-artifacts/$TARGET_OS"
node build_scripts/stage-runtime.cjs "$est_core_files"
```

The directory contains `est-core` (or `est-core.exe`), the `gst-lib/` runtime including the plugin scanner and `estnetsim`, and `build-inputs.json` with the `est-core` and plugin hashes. The assembler refuses to overwrite an existing directory. For use with `est-server`, follow the [deployment instructions](../deployment/README.md#deployment) to copy these files to the deployment host.

### Step 5) Run est-core

Run the commands below from the directory containing the prepared `est-core` executable and `gst-lib/`. Transfer the complete assembled runtime; its SDK library aliases are dereferenced so they do not point back to the build host. Removing temporary build/cache files does not remove this final distribution or persistent recordings.

#### Linux

```
export LD_LIBRARY_PATH=$(pwd)/gst-lib/x86_64-linux-gnu/lib/${LD_LIBRARY_PATH:+:$LD_LIBRARY_PATH}
export GST_PLUGIN_PATH=$(pwd)/gst-lib/x86_64-linux-gnu/lib/gstreamer-1.0
./est-core
```

#### Windows

```
set "PATH=%CD%\gst-lib\x86_64-windows\bin;%PATH%"
set "GST_PLUGIN_PATH=%CD%\gst-lib\x86_64-windows\lib\gstreamer-1.0"
.\est-core.exe
```
