# EffectStreamer Server

The server guides each pair of participants through the same study: It gives them their tasks, applies the conditions you choose, and saves their answers and recordings. Start it before participants open the desktop app or join through a browser.

## The configuration file

Choose the example that matches how your participants will join:

- **Lab-use:** Refer to [local-use example](est-server.config.local.example.json). Set `server.ipAddress` to the server's address on the lab network so both [desktop clients](../est-gui/README.md#the-configuration-file) can reach it.
- **Remote-use:** Refer to [remote-use example](est-server.config.remote.example.json). Participants join through a browser and thus need no configuration file. Set up the study website and Prolific link as described under [Remote config](#remote-config).

Copy the example to the location below and name it `est-server.config.json`. Use the home folder of the account that will run the server. Keep the whole server distribution together, including its `core` folder.

| Platform | Configuration file                                    |
| -------- | ----------------------------------------------------- |
| Linux    | `~/effectstreamer/est-server.config.json`             |
| Windows  | `%USERPROFILE%\effectstreamer\est-server.config.json` |

### General definitions: Language, audio checks and test types

- **Language:** Set `sessions.general.language` to `en` (English) or `de` (German). It selects the instructions and audio-check sample for both participants.
- **Audio check:** Set `sessions.general.audioSetup` to `true` to have participants check their devices before starting. This is optional for lab-use deployments and required for remote-use deployments.
- **Test types:** Under `sessions.tests`, set `short-conversation-test` and `listening-speaking-test` to `true` or `false`. The first has the participant pair hold a conversation. In the second, they take turns speaking and listening. Each enabled task runs for every condition.

### Condition definitions

Put exactly one condition in `conditions.baseline`. Every pair starts with it. Put the remaining conditions in `conditions.random`; each pair tries them all in random order. Leave that list empty for a baseline-only study.

For example, this excerpt compares two echo delays while keeping the echo level constant:

```json
{
    "conditions": {
        "baseline": [{ "echoDelay": 20, "echoGain": 0.1 }],
        "random": [{ "echoDelay": 100, "echoGain": 0.1 }]
    }
}
```

Delays are in milliseconds. Use `nativeDelay` and `nativeGain` for the direct speech signal, or `echoDelay` and `echoGain` for the echo. For packet loss, use `packetlossType` and `packetlossRatio`; `packetlossSeed`, `packetlossBurstModel`, and `packetlossBurstRatio` let you specify the pattern. Omitted settings use the [core defaults](../est-core/README.md#streaming-with-est-core).

### PreTest questionnaire

Each entry in `pretestForm` is one question participants answer before the tasks. The [local-use example](est-server.config.local.example.json) includes all four question types. Copy a question of the type you want, give it a unique `name`, and edit its `label`. The label is what participants see; the name identifies the answer in your results.

| Answer format          | Field type | What gets saved                  |
| ---------------------- | ---------- | -------------------------------- |
| Text or number         | `input`    | The text or number entered       |
| One choice from a list | `select`   | The selected option’s `value`    |
| Rating on a scale      | `slider`   | The number selected on the scale |
| Yes or no              | `switch`   | `true` (yes) or `false` (no)     |

For an age question, set `inputType` to `number`, `validation.valueType` to `integer`, and `validation.min` to the minimum age. For a choice list, give each option a visible `label` and a `value` to save. For a slider, set `min`, `max`, and `step` under `validation`; use `marks.minLabel` and `marks.maxLabel` to label the endpoints.

Use `required` for questions that need an answer and `description` for a hint. Write labels in English. If you add questions for a German study, follow the [translation instructions](../est-gui/README.md#study-language-and-materials). Custom text without a available translation appears as written.

### Timeout definitions

The examples allow one pair at a time (`server.maxActivePairs`). Run a trial with the intended number of pairs before increasing this limit. Under `sessions.operatingLimits`, you can adjust:

| Setting                 | Default     | What it controls                                      |
| ----------------------- | ----------- | ----------------------------------------------------- |
| `pairingTimeoutSeconds` | 300 seconds | How long a participant can wait for a partner         |
| `reconnectGraceSeconds` | 60 seconds  | How long a disconnected participant has to rejoin     |
| `maxConditionSeconds`   | 600 seconds | How long one condition can run                        |
| `maxRetries`            | 1 retry     | How often a pair can restart an interrupted condition |

For remote-use participants, `pairingTimeoutSeconds` also limits how long they can remain inactive during setup or the pre-test questionnaire.

### Remote-use definitions

If you're running a `remote-use`-based study, prepare two things before inviting participants:

1. **The study website:** Ask the person hosting the study to publish `est-gui/dist/web/` on your HTTPS site and connect it to the `est-server`. They also need to replace the example addresses in `remote.iceServers` and `remote.turnUrls`, set the private `remote.turnSecret`, and open the ports in `remote.icePortRange`. The [networking guide](../deployment/README.md#networking) covers these steps.
2. **The Prolific study:** Set `prolific.studyId` and enter the four completion codes from Prolific under `prolific.completionCodes`: `completed`, `technicalFailure`, `partnerLeft`, and `waitingTimeout`. Use your own hostname in the study link below. If you use Prolific's secure links, also set `secureUrls`, the exact `externalStudyUrl`, `workspaceId`, and if applicable, `organisationId`. Manage payments in Prolific.

```text
https://study.example.org/?PROLIFIC_PID={{%PROLIFIC_PID%}}&STUDY_ID={{%STUDY_ID%}}&SESSION_ID={{%SESSION_ID%}}
```

## Usage

Open a terminal in the server distribution folder and run the command for your platform.

**Linux:**

```bash
chmod +x est-server
EST_SERVER_TYPE=harness ./est-server
```

**Windows:**

```bat
set "EST_SERVER_TYPE=harness"
est-server.exe
```

The server checks the configuration at startup. If it reports an invalid setting or pre-test questionnaire field, correct your copy of `est-server.config.json` and start it again. Once it's running, try a full session with two participants before recruitment. The [trial checklist](../deployment/README.md#verification) covers audio, ratings, and recording collection.

For the next lab-use pair, finish the current session, then close and relaunch both `est-gui` desktop clients. Leave the enrollment and results files in place so an unfinished session can resume and a finished one stays on record.

## Retrieve the results

Open `~/effectstreamer/sessions/` on Linux or `%USERPROFILE%\effectstreamer\sessions\` on Windows. Each pair has its own folder with `session.json`, condition settings, pre-test questionnaire answers, and ratings. To find a participant's recordings, open `attempts/<attemptId>/<participantId>/` and look for `microphone.wav` and `headphones.wav`.

Before backing up the `sessions` folder, check the receipts for each attempt in `session.json`. A WAV file can appear while it is still uploading. A matching receipt with `stored: true` confirms that the server saved the recording.

If a participant disconnects mid-conversation, the same pair can repeat the condition from the beginning if they reconnect in time and have a retry left. If the server restarts mid-conversation, it records `technicalFailure`.

## Compilation

If you have a packaged server, you can directly refer to [Usage](#usage). To build from source, use a Linux build machine with Node 22.22.3 and npm 10.9.8. Follow the [core build guide](../est-core/README.md#compilation) to prepare the compiler and GStreamer 1.28.7 SDK for your target platform.

From the repository root, run `npm --prefix est-server ci` to install the server dependencies. Export `SDK` as the absolute path to the target SDK and `EST_NETSIM_PLUGIN` as the absolute path to the matching custom `estnetsim` plugin. Then run the commands for your target below. Before rebuilding, move the previous target folder aside; the build won't overwrite it.

### Linux

Use the Linux SDK and `.so` plugin. Build the core first, then package the server:

```bash
TARGET_OS=linux bash est-core/build_scripts/build.sh
npm --prefix est-server run build:linux
```

Copy the entire `est-server/dist/linux/` folder to the server machine. It contains `est-server`, the `core/` folder, and both example configuration files.

### Windows

On the Linux build machine, use the MinGW SDK and `.dll` plugin to build the Windows package:

```bash
unset EST_PKG_CONFIG_EXTRA_PATH

TARGET_OS=win bash est-core/build_scripts/build.sh
npm --prefix est-server run build:win
```

Copy the entire `est-server/dist/win/` folder to the Windows machine. Keep `est-server.exe` together with its `core/` folder and the example configuration files.
