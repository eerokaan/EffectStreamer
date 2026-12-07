# EffectStreamer Test

## Introduction

This directory contains the automated tests for EffectStreamer, covering the shared helpers, `est-core`, `est-server` and `est-gui`.

## Preparation

From the repository root, install the application dependencies and the separate test package:

```bash
npm --prefix est-server ci
npm --prefix est-gui ci
npm --prefix meta-test ci
```

`est-core` tests, `est-server` media-worker tests and real browser media tests require a source-built `est-core` executable, the integration-only WebRTC peer and a matching GStreamer runtime including `estnetsim`. Build both native executables using the test builder instead of the application-only build script:

```bash
SDK=/absolute/path/to/gst-sdk/build/dist/linux_x86_64 TARGET_OS=linux npm --prefix meta-test run build:core
SDK=/absolute/path/to/gst-sdk/build/dist/mingw_x86_64 TARGET_OS=win npm --prefix meta-test run build:core
```

These Bash commands share the application build's SDK/compiler setup and output lock. They compile fixtures from `meta-test/est-core/fixtures/`, writing `est-core[.exe]` and `webrtc-peer[.exe]` as siblings under `est-core/build/linux/` or `est-core/build/win/`. They do not modify the distribution binaries.

Native integration tests use `est-core` and its matching `webrtc-peer` from the Linux build. Configure matching GStreamer library/plugin paths as shown below. Native ALSA integration also needs a working `null` device.

For source-built Linux executables, keep the matching SDK runtime and the real custom `estnetsim` plugin available when running tests (building alone does not configure the parent shell):

```bash
export SDK=/absolute/path/to/gst-sdk/build/dist/linux_x86_64
export EST_NETSIM_PLUGIN=/absolute/path/to/libestnetsim.so
export LD_LIBRARY_PATH="$SDK/lib/x86_64-linux-gnu${LD_LIBRARY_PATH:+:$LD_LIBRARY_PATH}"

export GST_PLUGIN_SYSTEM_PATH="$SDK/lib/x86_64-linux-gnu/gstreamer-1.0"
export GST_PLUGIN_PATH="$(dirname -- "$EST_NETSIM_PLUGIN")"
export GST_PLUGIN_SCANNER="$SDK/libexec/gstreamer-1.0/gst-plugin-scanner"

EST_NETSIM_INTEGRATION=1 EST_NATIVE_INTEGRATION=1 npm --prefix meta-test test
```

`EST_NETSIM_INTEGRATION=1` enables the `est-netsim` branch check; `EST_NATIVE_INTEGRATION=1` enables tests of `est-gui` with the native runtime.

These use ALSA's `null` device, instead of physical-devices. `EST_EXPECT_NATIVE_DEVICE` enables the separate check for an explicitly known physical route. Do not substitute GStreamer's standard `netsim` plugin or the packaging tests' text fixtures for the custom `estnetsim`.

If the Linux SDK's pkg-config metadata references host dependencies such as `libdrm.pc`, add their pkg-config directories through `EST_PKG_CONFIG_EXTRA_PATH` when building, for example `/usr/lib/x86_64-linux-gnu/pkgconfig:/usr/share/pkgconfig`. SDK metadata stays first in the search order. Do not carry Linux-only extra paths into a Windows cross-build.

## Usage

Run from the repository root:

```bash
npm --prefix meta-test run test:layout
npm --prefix meta-test run test:meta-common

npm --prefix meta-test run test:est-core
npm --prefix meta-test run test:est-server
npm --prefix meta-test run test:est-gui -- --run

npm --prefix meta-test test
```

The combined command runs layout/launcher checks and the four suites sequentially, passing `--run` to the `est-gui` suite. It requires the native prerequisites; missing executables cause integration failures rather than failing silently. Running the `est-gui` unit tests without `--run` retains Vitest's default interactive/watch behaviour.

### Filters

Filters are forwarded without changing output locations:

```bash
npm --prefix meta-test run test:meta-common -- --test-name-pattern 'shared helpers'
npm --prefix meta-test run test:est-gui -- --run -t 'browser'
npm --prefix meta-test run test:end-to-end -- --list
npm --prefix meta-test run test:audio-browser -- --list
```

### Browser tests

Install Playwright's browsers and required host libraries using its normal platform setup, then run the browser suites explicitly. The production-frontend end-to-end tests extract `est-gui/dist/EffectStreamer-<version>-Web.zip` into a temporary directory and serve that site. Build the ZIP for the current GUI package version first; to rebuild that version, move its existing ZIP aside.

```bash
npm --prefix meta-test exec -- playwright install chromium firefox webkit

npm --prefix est-gui run build:web

npm --prefix meta-test run test:end-to-end -- --project chromium
npm --prefix meta-test run test:audio-browser -- --project firefox
```

The end-to-end tests cover Chromium and Firefox; audio-browser additionally includes WebKit. Discovery with `--list` does not run browser/media acceptance.

Browser media tests independently check functional behavior and spectral integrity. They cover negotiation, recording, uploads, playback continuity, routing and audio integrity. Playwright reports include measurements and WAV recordings.

```bash
npm --prefix meta-test run test:audio-browser -- --grep 'functional browser media:'
npm --prefix meta-test run test:audio-browser -- --grep 'spectral browser media:'
```

Enable `EST_AUDIO_DIAGNOSTICS=1` for additional source-to-WAV captures:

```bash
EST_AUDIO_DIAGNOSTICS=1 npm --prefix meta-test run test:audio-browser -- --grep 'spectral browser media:' --project webkit
```

### Packaged tests

For the optional Linux `est-server` checks, set `EST_PACKAGED_SERVER_EXECUTABLE` to the absolute path of the installed `est-server` executable. The tests use `est-core/est-core` and `est-core/gst-lib/` beside it, as described in [Deployment](../meta-deployment/README.md#deployment). The flat build output alone does not include that runtime.

The optional `est-gui` checks use `EST_PACKAGED_GUI_DIR` for the unpacked `est-gui` directory and `EST_ACCEPTANCE_CORE` for browser production acceptance. To produce an unpacked Linux build, run `npm --prefix est-gui run build:linux -- --dir` with the usual native build inputs. Set `EST_PACKAGED_GUI_DIR` to the `linux-unpacked/` directory inside the temporary output path printed by the command.
