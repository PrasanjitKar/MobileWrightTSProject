# semnox Mobile Automation — Mobilewright + playwright-bdd (TypeScript)

## Overview

BDD mobile automation for **semnox** (Flutter app) on **Android** and **iOS**, built on
[Mobilewright](https://mobilewright.dev/docs) (no Appium server — devices are driven through the bundled `mobilecli`),
`playwright-bdd` (Gherkin) and the Page Object Model (`BasePage` + lazy `ScenarioContext` getters).

Scope, results and open gaps: `AutomationSummary.md`.

## Prerequisites

Works from macOS, Windows and Linux. Every `npm` / `npx` command below is the same in bash, zsh and PowerShell.

- Node.js >= 22.12
- Android (any host): JDK 11+, Android SDK (`ANDROID_HOME`, `adb` on `PATH`), a booted emulator or USB device
- iOS (**macOS only** for local devices): Xcode + Command Line Tools, a booted simulator. On Windows / Linux the local
  iOS project is skipped automatically, even when `IOS_BUNDLE_ID` is set in `.env`; iOS still runs there on BrowserStack
  (see "BrowserStack")
- `npx mobilewright doctor --category android|ios` must report "Ready for mobile development"

macOS (bash / zsh):

```bash
export ANDROID_HOME=$HOME/Library/Android/sdk
export JAVA_HOME=$(/usr/libexec/java_home)
```

Windows (PowerShell; once per user, then open a new terminal):

```powershell
[Environment]::SetEnvironmentVariable('ANDROID_HOME', "$env:LOCALAPPDATA\Android\Sdk", 'User')   # or your SDK folder
[Environment]::SetEnvironmentVariable('Path', [Environment]::GetEnvironmentVariable('Path','User') + ";$env:LOCALAPPDATA\Android\Sdk\platform-tools;$env:LOCALAPPDATA\Android\Sdk\emulator", 'User')
```

## Setup

```bash
npm ci                                                    # or npm install on first checkout (and on a new host OS)
node -e "require('fs').copyFileSync('.env.example','.env')"                                              # device + app identity (git-ignored)
node -e "require('fs').copyFileSync('resources/data/.env.passwords.example','resources/data/.env.passwords')"   # credential roles (git-ignored)
npm run verify                                            # typecheck + lint + format check + bddgen
```

## App launch policy (`APP_RESET`)

| Value | What every scenario does | Default when |
|---|---|---|
| `reinstall` | Uninstall → install from `ANDROID_APP` / `IOS_APP` → launch → accept OS permission prompts | An app path is set |
| `relaunch` | Terminate → clear the app's data → cold launch (no reinstall): every scenario starts on the first screen, logged out. Installs the app fresh first when it is not on the device | No app path is set (Freshly Launch: the installed build is kept, only its data is cleared) |

## Platforms

`PLATFORM` empty runs every platform whose app identity is set in `.env`. Android needs `ANDROID_PACKAGE`; iOS switches
on by itself once `IOS_BUNDLE_ID` (and `IOS_APP` for `reinstall`) is set — no code change — on a macOS host only (on
Windows / Linux the iOS values are kept but ignored, and `PLATFORM=ios` stops with a clear message). Before trusting the first
iOS run, re-verify the iOS locators (see "Locator verification").

## Device readiness

Mobilewright does not boot devices.

```bash
adb devices                                  # Android: already booted?
emulator -list-avds && emulator -avd <AVD> -no-snapshot-load &
xcrun simctl list devices booted             # iOS (macOS only)
xcrun simctl boot <UDID> && xcrun simctl bootstatus <UDID> -b
npm run devices                              # must list the device (retry once if empty)
```

```powershell
adb devices                                  # Windows: already booted?
& "$env:ANDROID_HOME\emulator\emulator.exe" -list-avds
Start-Process "$env:ANDROID_HOME\emulator\emulator.exe" -ArgumentList '-avd','<AVD>','-no-snapshot-load'
npm run devices
```

Emulators are matched by AVD name (`ANDROID_DEVICE_NAME`, e.g. `Pixel_9_Pro_XL`); a real-device serial in
`ANDROID_DEVICE` is used as an exact `deviceId`.

## Running

```bash
npm run test:android:smoke          # @smoke on Android
npm run test:android:regression     # @regression on Android
npm run test:android                # everything routed to Android
npm run test:ios:smoke              # iOS (macOS only) — needs IOS_BUNDLE_ID + a booted simulator
npx cross-env PLATFORM=android npm run test:tag -- '@<module>'
npx cross-env WORKERS=2 npm run test:android      # only with 2 devices attached
```

`npx cross-env NAME=value <command>` sets a variable for one command in bash, zsh and PowerShell alike. Keep the tag in
single quotes (`'@TC_…'`): in PowerShell a bare `@name` is read as a variable and the tag is lost.

## BrowserStack (real devices in the cloud)

The framework is wired to [BrowserStack App Automate](https://mobilewright.dev/docs/cloud-providers/browserstack)
through `@browserstack/mobilewright`. Local runs are unchanged; the `test:bs:*` scripts set `RUN_ON=browserstack`.

1. Upload each app build to BrowserStack App Automate and note its `bs://…` app ID (Android `.apk` and iOS `.ipa`
   are separate builds, so each platform has its own ID).
2. Fill in the empty values of the BrowserStack block in `.env` (git-ignored — never commit them) for the platform
   you run: `BROWSERSTACK_USERNAME`, `BROWSERSTACK_ACCESS_KEY`, the platform's app ID
   (`BROWSERSTACK_ANDROID_APP_ID` / `BROWSERSTACK_IOS_APP_ID`) and its target device + OS version
   (`BROWSERSTACK_<ANDROID|IOS>_DEVICE` / `_OS_VERSION` — no default device; e.g. `Samsung Galaxy S23` / `13`,
   `iPhone 15` / `17`). `BROWSERSTACK_PROJECT` (the product name) is pre-filled.
3. Check the setup without a device or a test (credentials, app upload, device, free sessions):
   `npm run bs:check -- android` (or `ios`). It never prints a credential.
4. Run one platform per command (one app per session), or both with one command:

```bash
npm run test:bs:android                                   # every Android scenario on the .env Android device
npm run test:bs:ios                                       # every iOS scenario on the .env iOS device — from any host
npx cross-env PLATFORM=android npm run test:bs:tag -- '@<TC ID>'
npm run test:bs:both                                      # Android, then iOS (needs both app IDs)
npm run test:bs:both -- '@<TC ID>'                        # one TC on both platforms
```

`test:bs:both` checks both setups first (nothing starts when either is incomplete), runs iOS even when Android
failed, keeps each platform's reports in `browserstack-results/<platform>/` and exits non-zero when either platform
failed. Scenarios tagged `@notTestedInIOS` / `@notTestedInAndroid` are skipped on that platform, as in every run.

The same command can pick the target with `RUN_ON` (`local` is the default when it is not set):

```bash
npx cross-env RUN_ON=local PLATFORM=android npm run test:tag -- '@<TC ID>'          # local device
npx cross-env RUN_ON=browserstack PLATFORM=android npm run test:tag -- '@<TC ID>'   # BrowserStack
```

- iOS runs on BrowserStack from Windows and Linux too (no local Xcode needed). Creating or capturing iOS scripts still
  needs a Mac with a local device.
- Build name: `<project>-<ENV>-<platform>-<yyyyMMddHHmm>` (local time). Session names, pass / fail status, video and
  device logs are set by BrowserStack; each session's dashboard link is printed at the end of the run. The printed link
  carries `?auth_token=…`, which opens the session for anyone who has it — share or store the link without that part.
- CI: Jenkins parameter `RUN_ON` / GitHub input `run_on` = `browserstack` runs the same suite there (see "CI").
- Each session starts from a fresh install of the uploaded build; scenarios run in the same session share app data
  (`APP_RESET` applies to local runs only).
- `BROWSERSTACK_PARALLELS` = parallel sessions (your plan's limit).
- **BrowserStack Local tunnel (opt-in):** only when the app calls a host the internet cannot reach (an internal STG
  API, a VPN-only service). Set `BROWSERSTACK_LOCAL=true` in `.env`: the run opens one tunnel from this machine before
  the first scenario and closes it after the last (log: `local.log`, git-ignored). `BROWSERSTACK_LOCAL_IDENTIFIER`
  empty = a new identifier per run. Leave it `false` for apps whose backend is public — the tunnel adds start-up time.

## Tags & suites

Feature line: only `@<module>`. Every other tag goes on the **scenario** line (tags are inherited, so a platform or
suite tag on the feature line would apply to every scenario in it). One scenario per test case — suite membership is a
tag, never a second copy of the scenario. Folders: `features/e2e/` for end-to-end flows, `features/regression/` for the
rest.

| Tag | Meaning |
|---|---|
| `@smoke` / `@regression` / `@e2e` / `@sanity` | Suite membership |
| `@android` / `@ios` / `@both` | Exactly one per scenario — routes to the platform project |
| `@notTestedInIOS` / `@notTestedInAndroid` | The scenario was never validated on that platform (e.g. `@both` written on Windows, or "Later" at the end of a run). Skipped there by normal runs; a later run on a host that can run that platform offers to validate and fix it (`VALIDATE_PENDING=1`), then removes the tag |
| `@<module>` | Module (feature line) |
| `@<TC ID>` | The source test case ID verbatim, e.g. `@TC-LOGIN-001` or `@TC_LOGIN_001` |
| `@side-effect` + `@retries:0` | Creates real data (order, payment, message) — never retried; excluded on PROD unless confirmed |
| `@DataFile:` / `@Key:` | CSV row for the scenario (filtered by `ENV`, default `STG`) |
| `@partial` | Partially automatable TC — excluded from smoke/regression |
| `@timeout:<ms>` | Per-scenario timeout |

## Test data

Pipe-delimited CSV in `resources/data/` (`Key|Env|<columns>`). Features pass `"td.<Column>"`; steps resolve it with
`resolveTestDataToken`. Passwords never go in CSV — they come from `<ROLE>_ROLE` env vars / `resources/data/.env.passwords`
as `td.password.<role>`.

## Locator verification

Every locator was probed on the live app by this framework's own single-process capture
(`docs/dom-snapshots/<module>.flow.mjs` → per-screen `.yml` trees + `<module>.<platform>.probes.json`). The flow walks the
test case end to end in one pass; the step that creates real data (order, payment) is marked `irreversible: true` and
runs only with `CAPTURE_SIDE_EFFECTS=yes` (one real transaction, confirmed beforehand). `--until=<step>` explores without
creating anything; `--from=<step>` continues the same running app (no reinstall / relaunch between passes):

```bash
read -rs CAPTURE_PASSWORD && export CAPTURE_PASSWORD   # silent prompt — never type a secret inline (or use resources/data/.env.passwords)
# PowerShell: $env:CAPTURE_PASSWORD = [Runtime.InteropServices.Marshal]::PtrToStringAuto([Runtime.InteropServices.Marshal]::SecureStringToBSTR((Read-Host -AsSecureString)))
npm run capture -- docs/dom-snapshots/<module>.flow.mjs android   # ≈ 5 s per screen
npm run capture -- docs/dom-snapshots/<module>.flow.mjs ios       # same flow file — every targeted platform is captured (macOS only)
npx -y @mobilewright/cli@<version> snapshot  # only to explore an unknown screen (≈ 6 s per call)
npm run inspect                              # browser Inspector (port 4621)
```

**UI library — reuse first, capture only what is missing.** Every green capture is saved per screen into
`docs/ui-snapshots/<mobile|tablet>/<android|ios>/` (`INDEX.md` + one `<screen>.md` with its verified locators and tree).
Later test cases read the library first and capture only the screens or elements it doesn't have:

```bash
npm run device-type -- android                                   # mobile | tablet → which library folder
npm run save-screens -- docs/dom-snapshots/<module>.flow.mjs android mobile --screens=<step>=<screen-name>,…
npm run snapshot -- android                                      # tree of the screen shown now (no launch, no tap)
npm run snapshot -- android --where=docs/dom-snapshots/<module>.flow.mjs   # which flow step the open app is on
npm run snapshot -- android --diff=<saved tree .yml>             # what changed on this screen
```

**Continue the open app.** When only a few screens need capturing and the app is already open on an earlier screen of
the flow (for example, already logged in), the capture can continue from that screen with `--from=<step>` instead of
relaunching and walking from the start. You are asked first: continue from that screen, or start from the beginning.

## Quick re-run (no regeneration)

```bash
npm run test:android                         # everything on Android
npx cross-env PLATFORM=android npm run test:tag -- '@TC-…'   # one test case
npx cross-env APP_RESET=relaunch npm run test:android      # faster local loop: clear data instead of uninstall/install (keep reinstall for CI)
```

If a run fails at once with `WebSocket connection closed` / `ECONNREFUSED :12000`, a previous Mobilewright command's
device server was still shutting down — wait a few seconds and run again.

## Reports

- Console: `list` reporter
- HTML: `npm run report` (`mobilewright-report/`) — on failure: screenshot and accessibility tree, plus a video when
  `VIDEO=retain-on-failure` (CI sets it; off locally for speed — `VIDEO=retain-on-failure npm run test:android` to record)
- Email summary: `test-results/execution-report.html` (all workers of the run, merged)
- Allure: `npm run allure:generate && npm run allure:open`, or `npm run allure:serve` (needs a JRE). Results: `test-results/allure-results/` (cleared at the start of every run); report: `test-results/allure-report/`. Every Gherkin step and the actions inside it are recorded; a failed step carries its screenshot (`failure-screenshot — <step>`), and a failed scenario its log (`scenario-log`), view tree and final screenshot.
- Per-scenario logs: `test-results/logs/<scenario>/log.log`

## CI

- `Jenkinsfile` — parameters `PLATFORM`, `SUITE`, `ENV`; needs Jenkins file credentials `mobilewright-dotenv` and
  `mobilewright-passwords`.
- `.github/workflows/mobilewright.yml` — must live at the **repository root** `.github/workflows/` to run; needs secrets
  `MOBILEWRIGHT_DOTENV`, `MOBILEWRIGHT_PASSWORDS` and `MOBILEWRIGHT_APP_URL`, and a ready device (emulator step or a
  self-hosted runner).
- Both pipelines delete `.env` and `.env.passwords` after the run.
- **BrowserStack in CI:** Jenkins parameter `RUN_ON=browserstack` (credentials `browserstack` — username + access key —
  and `browserstack-<android|ios>-app-id`, secret text) or the workflow's `run_on: browserstack` input (secrets
  `BROWSERSTACK_USERNAME`, `BROWSERSTACK_ACCESS_KEY`, `BROWSERSTACK_ANDROID_APP_ID`, `BROWSERSTACK_IOS_APP_ID`). No
  device is needed on the agent; `npm run bs:check` runs first and stops the job with a clear message when the setup is
  wrong.

## Troubleshooting

```bash
DEBUG=mw:* npx mobilewright test --config config/mobilewright.config.ts --project=android
npx mobilewright doctor --json
```

- `HTTP 503 … no device matches criteria … No devices found.` → mobilecli briefly listed no devices; run
  `npm run devices` until the device shows, then re-run.
- `device server did not start within 5s` → the emulator is overloaded (check `adb shell cat /proc/loadavg`; values well above
  the CPU count mean it is still busy, e.g. after a long idle). Wait until the load drops and run again.
- `snapshot` times out → the screen is animating; wait for a stable screen and retry once.
- The first screen never appears (capture: "the first screen never appeared") → check the app can reach its backend
  (`adb logcat`; e.g. HTTP 503) before suspecting locators.
