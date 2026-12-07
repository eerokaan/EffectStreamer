# est-server

`est-server` guides each pair of participants through the same study: it gives them their tasks, applies the conditions you choose, and saves their answers and recordings. Start it before participants open the desktop app or join through a browser.

## Configuration file

Choose the example that matches how your participants will join:

- **Lab-use:** Refer to [local-use example](est-server.config.local.example.json). Set `server.ipAddress` to the LAN address of the machine running `est-server` so both [est-gui desktop clients](../est-gui/README.md#configuration-file) can reach it.
- **Remote-use:** Refer to [remote-use example](est-server.config.remote.example.json). Participants join through a browser and thus need no configuration file. Set up the study website and Prolific link as described under [Remote-use definitions](#remote-use-definitions).

Copy the chosen example to the location below, name it `est-server.config.json`, and edit it for your study. Use the home folder of the account that will run `est-server`.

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

Delays are in milliseconds. Use `nativeDelay` and `nativeGain` for the direct speech signal, or `echoDelay` and `echoGain` for the echo. For packet loss, use `packetlossType` and `packetlossRatio`; `packetlossSeed`, `packetlossBurstModel`, and `packetlossBurstRatio` let you specify the pattern. Omitted settings use the [est-core defaults](../est-core/README.md#streaming-with-est-core).

### PreTest questionnaire

Each entry in `pretestForm` is one question participants answer before the tasks. The [local-use example](est-server.config.local.example.json) includes all four question types. Copy a question of the type you want, give it a unique `name`, and edit its `label`. The label is what participants see; the name identifies the answer in your results.

| Answer format          | Field type | What gets saved                  |
| ---------------------- | ---------- | -------------------------------- |
| Text or number         | `input`    | The text or number entered       |
| One choice from a list | `select`   | The selected option’s `value`    |
| Rating on a scale      | `slider`   | The number selected on the scale |
| Yes or no              | `switch`   | `true` (yes) or `false` (no)     |

For an age question, set `inputType` to `number`, `validation.valueType` to `integer`, and `validation.min` to the minimum age. For a choice list, give each option a visible `label` and a `value` to save. For a slider, set `min`, `max`, and `step` under `validation`; use `marks.minLabel` and `marks.maxLabel` to label the endpoints.

Use `required` for questions that need an answer and `description` for a hint. Write labels in English. To translate a new label for a German study, use the exact English label as the `source` in both [en.csv](../est-gui/src/renderer/windowMain/assets/languages/en.csv) and [de.csv](../est-gui/src/renderer/windowMain/assets/languages/de.csv). Put the English and German text in their respective `translation` columns, then rebuild the client. Untranslated labels appear as written.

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

1. **The study website:** Ask the person hosting the study to extract `est-gui/dist/EffectStreamer-<version>-Web.zip` into your HTTPS site's document root and connect it to `est-server`. They also need to replace the example addresses in `remote.iceServers` and `remote.turnUrls`, set the private `remote.turnSecret`, and open the ports in `remote.icePortRange`. The [networking guide](../meta-deployment/README.md#networking) covers these steps.
2. **The Prolific study:** Set `prolific.studyId` and enter the four completion codes from Prolific under `prolific.completionCodes`: `completed`, `technicalFailure`, `partnerLeft`, and `waitingTimeout`. Use your own hostname in the study link below. If you use Prolific's secure links, also set `secureUrls`, the exact `externalStudyUrl`, `workspaceId`, and if applicable, `organisationId`. Manage payments in Prolific.

```text
https://study.example.org/?PROLIFIC_PID={{%PROLIFIC_PID%}}&STUDY_ID={{%STUDY_ID%}}&SESSION_ID={{%SESSION_ID%}}
```

## Usage

For a new installation, follow the [deployment guide](../meta-deployment/README.md#deployment) to copy `est-server`, `est-core` and the GStreamer runtime into place. Then open a terminal in the installation directory and run the command for your platform.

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

`est-server` checks the configuration at startup. If it reports an invalid setting or pre-test questionnaire field, correct your copy of `est-server.config.json` and start it again. Once it's running, try a full session with two participants before recruitment. The [trial checklist](../meta-deployment/README.md#verification) covers audio, ratings, and recording collection.

For the next lab-use pair, finish the current session, then close and relaunch both `est-gui` desktop clients. Leave the enrollment and results files in place so an unfinished session can resume and a finished one stays on record.

## Retrieve the results

Open `~/effectstreamer/sessions/` on Linux or `%USERPROFILE%\effectstreamer\sessions\` on Windows. Each pair has its own folder with `session.json`, condition settings, pre-test questionnaire answers, and ratings. To find a participant's recordings, open `attempts/<attemptId>/<participantId>/` and look for `microphone.wav` and `headphones.wav`.

Before backing up the `sessions` folder, check the receipts for each attempt in `session.json`. A WAV file can appear while it is still uploading. A matching receipt with `stored: true` confirms that `est-server` saved the recording.

If a participant disconnects mid-conversation, the same pair can repeat the condition from the beginning if they reconnect in time and have a retry left. If `est-server` restarts mid-conversation, it records `technicalFailure`.

## Compilation

Build `est-server` on Linux with Node 22.22.3 and npm 10.9.8. Intermediate files go under `est-server/build/` and the finished executable goes in `est-server/dist/`. From the checkout root, run `npm --prefix est-server ci`, then run the command for your target:

| Target  | Command                                   | Output                           |
| ------- | ----------------------------------------- | -------------------------------- |
| Linux   | `npm --prefix est-server run build:linux` | `est-server/dist/est-server`     |
| Windows | `npm --prefix est-server run build:win`   | `est-server/dist/est-server.exe` |
