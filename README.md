# EffectStreamer

## Introduction

Welcome to the EffectStreamer repository.

EffectStreamer (abbreviated to `est`) is a research toolkit to systematically test VoIP conversations under varying impairment conditions, where two peers converse with each other across a series of these conditions and rate their experience after each one, enabling structured and reproducible data collection from real-world conversations.

Researchers can use EffectStreamer in the lab for latency-sensitive experiments, such as studying how echo affects conversation (`lab-use`), or remotely to run crowdsourced experiments over the internet (`remote-use`).

The test procedure implemented in EffectStreamer follows the ITU-T Recommendation P.804, providing structured conversation tests for evaluating transmitted speech quality under repeatable impairment conditions.

## Architecture

**EffectStreamer consists of three main parts, which are explained in detail in these README files:** The [**est-core**](./est-core/README.md), [**est-gui**](./est-gui/README.md) and [**est-server**](./est-server/README.md).

`est-core` owns RTP streaming, impairment injection, mixing and native PCM/WAV recording. Local participants use ALSA on Linux or WASAPI2 on Windows directly; raw PCM stdio remains an optional external-host backend. Standalone WebRTC runs require a signaling host; `est-server` supplies this for managed experiments.

`est-gui` provides one shared React participant frontend. Electron supplies local native resources like devices, processes and files; the browser supplies remote WebRTC and WAV recording. Both use the same SCT/LST views, questionnaires, ratings and server-owned session flow. Local-use experiments use a Electron-based version of `est-gui`; Remote-use experiments use a web-server hosted version of `est-gui`.

`est-server` is the orchestrating backbone of EffectStreamer - a central server application that drives the experiment flow and enforces consistent test behaviour across all connected participants. It acts as the authoritative state manager, commanding each participant's `est-gui` to display the appropriate view at any given time, as well as instructing the given `est-core` instances to start streaming with the correct impairment attribute values. The server also collects participants' ratings and [recordings after each condition](est-server/README.md#retrieve-the-results). The exact conditions to be tested are defined in a central configuration file on the server side, making `est-server` the single source of truth for the entire experiment.

## Running experiments

**Local-use:** Each participant uses the desktop app on Linux or Windows.

1. Configure the server using the [local-use server example](est-server/est-server.config.local.example.json) and the desktop clients using the [Electron GUI example](est-gui/est-gui.config.example.json).
2. Set the LAN addresses for `client-a` and `client-b`.
3. Start `est-server` first, then launch `est-gui` on both participant computers.

For details, see the [server setup instructions](est-server/README.md) and [GUI setup instructions](est-gui/README.md).

**Remote-use:** Each participant joins the study through a web browser.

1. Configure the server using the [remote-use server example](est-server/est-server.config.remote.example.json).
2. Copy the contents of `est-gui/dist/web/` to the study site's webserver HTTPS document root.
3. Follow the [deployment guide](deployment/README.md#networking) to set up the study's entry routes, WebSocket upgrades, DNS, TLS, and TURN.

Runtime configuration belongs to the account running the application, not its installation directory:

| Component (mode)                 | OS      | Configuration file                                    |
| -------------------------------- | ------- | ----------------------------------------------------- |
| Server (local-use or remote-use) | Linux   | `~/effectstreamer/est-server.config.json`             |
| Electron GUI (local-use)         | Linux   | `~/effectstreamer/est-gui.config.json`                |
| Server (local-use or remote-use) | Windows | `%USERPROFILE%\effectstreamer\est-server.config.json` |
| Electron GUI (local-use)         | Windows | `%USERPROFILE%\effectstreamer\est-gui.config.json`    |

Copy the chosen example to its runtime filename; both server examples explicitly set `server.mode` and share the same supported settings. Remote-use browser participants need no GUI JSON file.

Both modes save `microphone.wav` and `headphones.wav` as 48 kHz mono S16LE PCM. Local-use taps are the `est-core` microphone and playback mix (Recorded by `est-core`). Remote-use taps are the original microphone stream before Opus encoding and the received decoded playback stream (Recorded in-browser by `est-gui`). They do not represent physical sound at the ears, system output-volume changes, or hardware processing.

Remote-use transport uses Opus/SRTP; experimental packet loss is applied to the internal RTP stream between the `est-core` instances, not the encrypted Internet packets. Internet delay and WebRTC concealment are additional effects, so equal impairment settings do not translate to equal local- and remote perceptual results or calibrated boundaries.

## Automated tests

Automated suites, fixtures, test dependencies and runner configurations live in [`test/`](test/README.md), separate from the application components. See its README for setup, native build prerequisites and per-component commands.

## Contact Info

For any further assistance and inquiries, please do not hesitate to contact Eero Kaan at [eerokaan@qu.tu-berlin.de](mailto:eerokaan@qu.tu-berlin.de).

EffectStreamer was developed at the Quality and Usability Lab at TU Berlin.
