// Phase 0 live capture in ONE process (see standards → "Live UI Hierarchy Verification").
//
//   node scripts/capture-flow.mjs docs/dom-snapshots/<module>.flow.mjs [android|ios] [--from=<step>] [--until=<step>]
//
// ONE APP SESSION for the whole of Phase 0. The first pass launches the app (APP_RESET policy) and usually stops on
// an unknown screen with --until. Every later pass CONTINUES that same session with --from=<the step it stopped on>:
// no reinstall, no relaunch, no new login — it attaches to the app as it is, checks that step's anchor, and goes on.
// Write the next steps from the saved tree, then continue again. The app is installed ONCE, at the start of Phase 0;
// reinstall / relaunch only if it gets stuck (frozen, crashed, stuck on a splash or loading screen, or in an unknown
// state after a failed pass) — never between passes otherwise. Results of every pass are merged into probes.json.
//
// The flow covers the test case END TO END in one pass — the same journey the scenario takes, every screen captured
// by this framework itself (no locator is taken from another framework). Steps whose action creates real data
// (place an order, pay, send, delete) are marked `irreversible: true`: the script runs that action only when
// CAPTURE_SIDE_EFFECTS=yes (set after the user confirmed one real transaction) and never when ENV is PROD unless
// CAPTURE_SIDE_EFFECTS=yes-prod. Without it the capture stops just before that action.
// `--until=<step name>` records that step and stops before its action — for exploring unknown screens without
// creating anything. `--from=<step name>` skips the launch and starts at that step on the screen already shown. Server-side state left over from earlier runs (e.g. a cart) is cleared by a precondition step at
// the start of the flow, never by undoing the flow at the end.
//
// Why: every `npx @mobilewright/cli …` call pays ≈ 6 s of start-up; an in-process tree read costs ≈ 0.3 s
// (measured 2026-10-27). One connection, then per screen: wait for its anchor → save the tree → count every
// planned locator (`probes`) → run the step's action to reach the next screen.
//
// The flow file exports `{ module, appReset?, clearAppData?, steps }`. The first pass (no --from) under `relaunch`
// (Freshly Launch) always clears the app's data before launching, exactly like AppLaunchPage, so the capture starts
// on the first screen, logged out (user rule, 2026-12-12). `keepAppData: true` skips that clear — used ONLY by the
// kept-session reset capture (`session-reset.flow.mjs`), which must see where a relaunch with a kept login lands.
// `clearAppData` is kept for older flow files; each step is
//   { name, anchor: (screen, platform) => Locator, timeout?,
//     probes?:    { key: (screen, platform) => Locator }           — must count exactly 1 (any wrong count of probes /
//                                                                   absent / counts / webProbes stops the pass on that
//                                                                   screen: DECISION NEEDED — ask the user, then --from)
//     absent?:    { key: (screen, platform) => Locator }           — must count exactly 0
//     counts?:    { key: [(screen, platform) => Locator, number] }  — must count exactly <number>; use it for the base
//                                                                   locator of every `.nth(i)` / `.first()` probe
//     strategies?: { key: [(screen, platform) => Locator, …] }   — several locator strategies for ONE element (testId,
//                                                                   role+name, label, text, placeholder, type); each is
//                                                                   counted and the ones counting exactly 1 are listed. Used
//                                                                   for cross-platform resolution: try every strategy for the
//                                                                   same element on the other platform before any alternative
//                                                                   element. When NO strategy counts exactly 1, the pass
//                                                                   stops on that screen (DECISION NEEDED — ask the user).
//     webProbes?: { key: (page, platform) => WebLocator }          — inside the screen's WebView, must count exactly 1
//     irreversible?: true                                           — `then` creates real data (see above)
//     then?:      async (screen, env, platform) => void }
// `platform` is 'android' | 'ios'. ONE flow file serves both platforms: where a screen surfaces differently on iOS
// (e.g. a Flutter app-bar title or a merged "name\nprice" label missing from the iOS tree), branch on `platform`
// exactly as the Page Object's getter branches on `this.isIOS()` — so every iOS branch is verified by an iOS capture.
// WebViews are detected on every screen without being declared: when the tree has a WebView node the script tries
// `screen.getByWebView().page()` and records `_webview: attached | not-attachable` for that screen in probes.json.
// attached → automate the screen with webProbes / a WebView Page Object; not-attachable → use the web content's nodes
// in the native tree (saved .yml) with ordinary probes.
// probes.json keys per screen: `<key>` (=1), `absent:<key>` (=0), `count:<key>` (=expected), `web:<key>` (=1),
// `_webview` (status string), `strategy:<key>` (array: the count of each strategy, in the order given).
// Secrets reach `then` through environment variables (e.g. CAPTURE_PASSWORD) and are never written anywhere; typed
// field values, e-mail addresses and long digit runs are masked in the saved trees.
// Output: docs/dom-snapshots/<module>.<platform>.<NN>-<name>.yml (tree) and <module>.<platform>.probes.json.
import 'dotenv/config';
import fs from 'node:fs';
import net from 'node:net';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { android, ios } from 'mobilewright';

const args = process.argv.slice(2);
const until = (args.find((a) => a.startsWith('--until=')) ?? '').slice('--until='.length) || null;
const from = (args.find((a) => a.startsWith('--from=')) ?? '').slice('--from='.length) || null;
const [flowArg, platformArg] = args.filter((a) => !a.startsWith('--'));
if (!flowArg) throw new Error('usage: node scripts/capture-flow.mjs <flow file> [android|ios] [--until=<step name>]');
const env = process.env;
const isProd = /^prod/i.test(env.ENV || '');
const sideEffectsAllowed = isProd ? env.CAPTURE_SIDE_EFFECTS === 'yes-prod' : env.CAPTURE_SIDE_EFFECTS === 'yes';
// `||`, not `??`: .env ships `PLATFORM=` (empty = every configured platform), which dotenv sets to ''.
const platform = platformArg || env.PLATFORM || 'android';
if (platform !== 'android' && platform !== 'ios') throw new Error(`platform must be android or ios — got "${platform}"`);
const flow = (await import(pathToFileURL(path.resolve(flowArg)).href)).default;
if (until && !flow.steps.some((st) => st.name === until)) throw new Error(`--until=${until}: no step with that name in the flow`);
const startIndex = from ? flow.steps.findIndex((st) => st.name === from) : 0;
if (startIndex < 0) throw new Error(`--from=${from}: no step with that name in the flow`);
if (until && flow.steps.findIndex((st) => st.name === until) < startIndex) throw new Error('--until is before --from');
const outDir = path.dirname(path.resolve(flowArg));

const isAndroid = platform === 'android';
const bundleId = isAndroid ? env.ANDROID_PACKAGE : env.IOS_BUNDLE_ID;
const appPath = (isAndroid ? env.ANDROID_APP : env.IOS_APP) || '';
if (!bundleId) throw new Error(`No app identity for ${platform} in .env`);

// Launch policy, same as AppLaunchPage: reinstall when an app path is configured, otherwise relaunch.
// relaunch clears the app's data before the cold launch, and installs the app fresh when it is not on the device.
const reset = (flow.appReset || env.APP_RESET) || (appPath ? 'reinstall' : 'relaunch');
if (reset !== 'reinstall' && reset !== 'relaunch') throw new Error(`APP_RESET must be reinstall or relaunch — got "${reset}"`);
// Checked before anything touches the device: uninstalling without a build to reinstall would wipe the app.
if (!from && reset === 'reinstall' && !appPath) {
  throw new Error(`APP_RESET=reinstall needs ${isAndroid ? 'ANDROID_APP' : 'IOS_APP'} — set the app path or use APP_RESET=relaunch`);
}

// Device selection, same as config/mobilewright.config.ts: a real-device serial / UDID is an exact deviceId;
// otherwise the device name (AVD Pixel_9_Pro_XL must match "Pixel 9 Pro XL"); otherwise any emulator / iPhone.
const nameRegExp = (name) => new RegExp(name.replace(/[.*+?^${}()|[\]\\]/g, '\\$&').replace(/_/g, '[_ ]?'), 'i');
function deviceSelector() {
  if (isAndroid) {
    const serial = env.ANDROID_DEVICE || '';
    const name = env.ANDROID_DEVICE_NAME || '';
    if (serial && !serial.startsWith('emulator-')) return { deviceId: serial };
    if (name && !name.startsWith('emulator-')) return { deviceName: nameRegExp(name) };
    return { deviceName: /(emulator|pixel|sdk_gphone)/i };
  }
  return env.IOS_UDID ? { deviceId: env.IOS_UDID } : { deviceName: nameRegExp(env.IOS_DEVICE_NAME || 'iPhone') };
}

/** Masks typed values and personal data before a tree is saved (the .yml files are committed). */
function redact(s) {
  return s
    .replace(/[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}/gi, '«email»')
    .replace(/\+?\d[\d -]{6,}\d/g, '«number»');
}
// Editable nodes only: Android EditText, iOS TextField / SecureTextField / SearchField / TextView (multi-line input).
// Android `android.widget.TextView` is plain, non-editable text and must stay readable.
const isEditable = (type) => /EditText|TextField|SearchField|^(XCUIElementType)?TextView$/i.test(type ?? '');

/** Indented text tree of the visible app nodes — the snapshot evidence that locators are derived from. */
function render(nodes, depth = 0, out = []) {
  for (const n of nodes) {
    const editable = isEditable(n.type);
    // An editable node's text is what was typed into it — never save it; its label (the caption) stays.
    const text = editable && n.text ? `«typed ${n.text.length} chars»` : n.text;
    const name = n.label || text || '';
    const id = n.identifier || n.resourceId || n.key;
    const show = n.isVisible && (name || id || n.placeholder || /button|edit|text|image/i.test(n.type));
    if (show) {
      const parts = [`${'  '.repeat(depth)}- ${n.type}`];
      if (name) parts.push(JSON.stringify(redact(name)));
      if (text && n.label && text !== n.label) parts.push(`text=${JSON.stringify(redact(text))}`);
      if (id) parts.push(`[id=${id}]`);
      if (n.placeholder) parts.push(`[placeholder=${JSON.stringify(n.placeholder)}]`);
      if (!n.isEnabled) parts.push('[disabled]');
      out.push(parts.join(' '));
    }
    render(n.children ?? [], show ? depth + 1 : depth, out);
  }
  return out;
}

/** True when the tree contains a WebView node (Android android.webkit.WebView, iOS WebView / XCUIElementTypeWebView). */
function hasWebView(nodes) {
  return nodes.some((n) => /WebView/i.test(n.type ?? '') || hasWebView(n.children ?? []));
}

/** Attaches to the screen's WebView within `ms`; null when it cannot be attached to (e.g. web debugging disabled). */
async function attachWebView(screen, ms = 15_000) {
  let timer;
  const pending = screen.getByWebView().page().catch(() => null);
  const timeout = new Promise((resolve) => { timer = setTimeout(() => resolve(undefined), ms); });
  const page = await Promise.race([pending, timeout]);
  clearTimeout(timer);
  if (page === undefined) {
    pending.then((late) => late?.close().catch(() => undefined)); // attached after the timeout — do not leak it
    return null;
  }
  return page;
}

/** Connects to the device; one retry — the iOS on-device agent drops a fresh connection now and then (live 2026-11-18:
 *  "WebSocket connection closed (code=1006)" on about every second `--from` pass). */
async function connect() {
  const launch = () => (isAndroid ? android : ios).launch({ ...deviceSelector(), autoAppLaunch: false });
  try {
    return await launch();
  } catch (error) {
    if (!/WebSocket|ECONNRESET|socket hang up/i.test(String(error?.message ?? error))) throw error;
    console.log('device connection dropped — retrying once');
    return launch();
  }
}

/** Same as src/utils/iosViewTreeGuard.ts: the iOS agent sometimes answers a UI dump without `elements` during a
 *  transition, and every locator then throws "reading 'map'" instead of polling (live 2026-11-12). Re-dump ≤ 5 s. */
function guardIosViewTree(dev, retryFor = 5_000) {
  const driver = dev.driver;
  const original = driver.getViewHierarchy.bind(driver);
  driver.getViewHierarchy = async () => {
    const deadline = Date.now() + retryFor;
    for (;;) {
      try {
        return await original();
      } catch (error) {
        if (!(error instanceof TypeError && /reading 'map'/.test(error.message)) || Date.now() >= deadline) throw error;
        await new Promise((resolve) => setTimeout(resolve, 250));
      }
    }
  };
}

/** Real iPhone: `clearAppData` is not supported — empty the developer-signed app's data container through devicectl
 *  (same as AppLaunchPage.wipeIosDataContainer). The iOS Keychain survives it. */
async function wipeIosDataContainer(dev, id) {
  const { execFileSync } = await import('node:child_process');
  const os = await import('node:os');
  const empty = fs.mkdtempSync(path.join(os.tmpdir(), 'mw-empty-'));
  try {
    for (const folder of ['Documents', 'Library', 'tmp']) {
      execFileSync('xcrun', ['devicectl', 'device', 'copy', 'to', '--device', dev.id, '--domain-type', 'appDataContainer',
        '--domain-identifier', id, '--source', empty, '--destination', folder, '--remove-existing-content', 'true', '--quiet']);
    }
  } finally {
    fs.rmSync(empty, { recursive: true, force: true });
  }
}

const started = Date.now();
const device = await connect();
if (!isAndroid) guardIosViewTree(device);
const screen = device.screen;
// Same as AppLaunchPage: accept OS-owned prompts that appear mid-flow (live 2026-11-06: Android "music and audio"
// permission after login); app dialogs stay on screen for the flow's own steps.
// Dialog.accept() takes the first "_allow_" button — on the photos/media prompt that is "Allow limited access", which
// opens the photo picker and backgrounds the app (live 2026-11-06), so full-access captions are preferred.
const FULL_ACCESS = ['Allow all', 'Allow', 'While using the app', 'Allow While Using App', 'OK'];
screen.on('dialog', async (dialog) => {
  if (!dialog.isSystem()) return;
  const caption = FULL_ACCESS.find((c) => dialog.buttons().some((b) => b.toLowerCase() === c.toLowerCase()));
  await (caption ? dialog.tap(caption) : dialog.accept()).catch(() => undefined);
  console.log(`accepted a system dialog mid-flow (${caption ?? 'accept()'}): ${dialog.message().slice(0, 60)}`);
});
// Merge with earlier passes of the same session (--from / --until) so probes.json covers the whole flow.
const reportFile = path.join(outDir, `${flow.module}.${platform}.probes.json`);
const probesReport = from && fs.existsSync(reportFile) ? JSON.parse(fs.readFileSync(reportFile, 'utf8')) : {};
let failed = false;
let freshInstall = false;
let dataCleared = false;

try {
  if (from) {
    console.log(`continuing the running app session at step "${from}" — no reinstall, no relaunch`);
  } else {
    const installed = (await device.listApps()).some((a) => a.bundleId === bundleId);
    // Same as AppLaunchPage under relaunch (Freshly Launch): clear the app's data, then cold launch — the capture
    // starts on the first screen, logged out. Skipped when the app is missing (it is installed fresh below) or about
    // to be reinstalled; a failing clear is an error, as in AppLaunchPage.
    if (installed && reset === 'relaunch' && !flow.keepAppData) {
      await device.terminateApp(bundleId).catch(() => undefined);
      try {
        await device.clearAppData(bundleId);
        console.log('cleared app data (Freshly Launch)');
      } catch (error) {
        if (isAndroid || !/not supported/i.test(String(error))) throw error;
        await wipeIosDataContainer(device, bundleId);
        console.log('wiped the app data container (Freshly Launch, real iOS device)');
      }
      dataCleared = true;
    }
    if (reset === 'reinstall') {
      if (installed) await device.uninstallApp(bundleId);
      await device.installApp(appPath);
      freshInstall = true;
    } else if (!installed) {
      // relaunch on a device without the app: install it fresh instead of failing on a missing app.
      if (!appPath) throw new Error(`${bundleId} is not installed on the device and no ${isAndroid ? 'ANDROID_APP' : 'IOS_APP'} is set to install it from`);
      await device.installApp(appPath);
      freshInstall = true;
      console.log(`${bundleId} was not installed — installed it fresh`);
    } else {
      await device.terminateApp(bundleId).catch(() => undefined);
    }
  }
  if (!from) await device.launchApp(bundleId, { noWaitAfter: true });
  if (!from && !isAndroid) {
    // Right after a cold launch the iOS agent returns an empty tree for a while (live 2026-11-11) — wait it out.
    const deadline = Date.now() + 30_000;
    while ((await screen.viewTree().catch(() => [])).length === 0 && Date.now() < deadline) {
      await new Promise((resolve) => setTimeout(resolve, 500));
    }
  }
  if (!from && (freshInstall || dataCleared)) {
    // A fresh install raises OS permission prompts over the app (live: Android "Allow <app> to send you notifications?").
    // Same exact-match candidates as AppLaunchPage.acceptSystemPrompts().
    // Location prompts offer "While using the app" (foreground_only) instead of "Allow" (live 2026-11-06, Parafait POS).
    const allow = isAndroid
      ? [
          screen.getByTestId('com.android.permissioncontroller:id/permission_allow_button'),
          screen.getByTestId('com.android.permissioncontroller:id/permission_allow_foreground_only_button'),
          screen.getByText('Allow', { exact: true }),
        ]
      : [
          screen.getByLabel('Allow', { exact: true }),
          screen.getByLabel('Allow While Using App', { exact: true }),
          screen.getByLabel('Allow Once', { exact: true }),
        ];
    const anyAllow = allow.reduce((a, b) => a.or(b));
    for (let i = 0; i < 3; i++) {
      const shown = await anyAllow.first().waitFor({ state: 'visible', timeout: i === 0 ? 8_000 : 2_000 }).then(() => true, () => false);
      if (!shown) break;
      await anyAllow.first().tap().catch(() => undefined);
      console.log('accepted an OS permission prompt');
    }
  }
  if (!from) console.log(`launched (${reset}) in ${Date.now() - started} ms`);

  let index = startIndex;
  for (const step of flow.steps.slice(startIndex)) {
    index += 1; // file numbers follow the step's position in the flow, so passes of one session line up
    const label = `${String(index).padStart(2, '0')}-${step.name}`;
    const t = Date.now();
    try {
      await step.anchor(screen, platform).first().waitFor({ state: 'visible', timeout: step.timeout ?? 30_000 });
    } catch {
      console.log(`!! ${label}: anchor not visible — stopping (tree saved for diagnosis)`);
      if (index === 1 && !from) {
        console.log('!! the first screen never appeared — check that the app started and can reach its backend / environment ' +
          '(Android: adb logcat; e.g. HTTP 503 from the server) before suspecting the locators');
      }
      failed = true;
      fs.writeFileSync(path.join(outDir, `${flow.module}.${platform}.${label}.FAILED.yml`), render(await screen.viewTree()).join('\n') + '\n');
      break;
    }
    const tree = await screen.viewTree();
    const lines = render(tree);
    fs.writeFileSync(path.join(outDir, `${flow.module}.${platform}.${label}.yml`), lines.join('\n') + '\n');
    const counts = {};
    const expected = {};
    for (const [key, make] of Object.entries(step.probes ?? {})) {
      counts[key] = await make(screen, platform).count();
      expected[key] = 1;
    }
    // `absent` probes must count 0 — e.g. a dialog that must be gone after its button was tapped.
    for (const [key, make] of Object.entries(step.absent ?? {})) {
      counts[`absent:${key}`] = await make(screen, platform).count();
      expected[`absent:${key}`] = 0;
    }
    // `counts` pins the base of an indexed probe, so `.nth(1)` is known to pick the 2nd of exactly N matches.
    for (const [key, [make, n]] of Object.entries(step.counts ?? {})) {
      counts[`count:${key}`] = await make(screen, platform).count();
      expected[`count:${key}`] = n;
    }
    // `strategies` try every locator strategy for the same element (cross-platform resolution) — informational only:
    // the counts are recorded and the strategies that count exactly 1 are printed, so a working one can become a probe.
    const strategyReport = {};
    for (const [key, makers] of Object.entries(step.strategies ?? {})) {
      strategyReport[`strategy:${key}`] = [];
      for (const make of makers) strategyReport[`strategy:${key}`].push(await make(screen, platform).count().catch(() => -1));
    }
    let webview = '';
    if (hasWebView(tree) || step.webProbes) {
      const page = await attachWebView(screen);
      webview = page ? 'attached' : 'not-attachable';
      for (const [key, make] of Object.entries(step.webProbes ?? {})) {
        counts[`web:${key}`] = page ? await make(page, platform).count() : 0; // not attachable → reported as failed
        expected[`web:${key}`] = 1;
      }
      await page?.close().catch(() => undefined);
    }
    const bad = Object.entries(counts).filter(([k, c]) => c !== expected[k]);
    if (bad.length) failed = true;
    probesReport[label] = { ...counts, ...strategyReport, ...(webview ? { _webview: webview } : {}) };
    for (const [key, list] of Object.entries(strategyReport)) {
      const ok = list.map((c, i) => (c === 1 ? i : -1)).filter((i) => i >= 0);
      console.log(`${label}: ${key} counts [${list.join(', ')}] — ${ok.length ? `unique: strategy #${ok.join(', #')}` : 'NO strategy is unique on ' + platform}`);
    }
    console.log(`${label}: ${lines.length} nodes, ${Object.keys(counts).length} probes${bad.length ? ` — WRONG COUNT: ${bad.map(([k, c]) => `${k}=${c} (expected ${expected[k]})`).join(', ')}` : ' all as expected'}${webview ? ` · WebView ${webview}` : ''} (${Date.now() - t} ms)`);
    // Ask at once (user rule, 2026-12-01): a wrong probe count, or a strategy set where no strategy is unique, needs a
    // decision by the user. Stop the pass on THIS screen — no `then`, no cleanup, no logout — so the question is asked
    // while the app is still here (never after the rest of the flow); after the answer, continue with --from=<this step>.
    const noUnique = Object.entries(strategyReport).filter(([, list]) => !list.includes(1)).map(([k]) => k);
    if (bad.length || noUnique.length) {
      failed = true;
      const why = [...bad.map(([k, c]) => `${k}=${c} (expected ${expected[k]})`), ...noUnique.map((k) => `${k}: no unique strategy`)];
      console.log(`!! ${label}: DECISION NEEDED — ${why.join(', ')}. Stopped on this screen; the app is left here and ` +
        `nothing after it was run. Ask the user now, then resume with --from=${step.name}`);
      break;
    }
    if (until === step.name) {
      console.log(`stopped after ${label} (--until=${until}) — nothing beyond this screen was run`);
      break;
    }
    if (step.irreversible && !sideEffectsAllowed) {
      console.log(`!! ${label}: the next action is irreversible (creates real data${isProd ? ' on PROD' : ''}) — stopped before it. ` +
        `Re-run with CAPTURE_SIDE_EFFECTS=${isProd ? 'yes-prod' : 'yes'} once the user has confirmed one real transaction.`);
      failed = true; // incomplete capture
      break;
    }
    if (step.irreversible) console.log(`${label}: running the irreversible action (one real transaction)`);
    if (step.then) {
      try {
        await step.then(screen, env, platform);
      } catch (error) {
        // A failed action must not crash the run: save the screen it failed on, then shut down cleanly below.
        console.log(`!! ${label}: action to reach the next screen failed — ${String(error?.message ?? error).split('\n')[0]}`);
        fs.writeFileSync(path.join(outDir, `${flow.module}.${platform}.${label}.then-FAILED.yml`), render(await screen.viewTree()).join('\n') + '\n');
        failed = true;
        break;
      }
    }
  }
} catch (error) {
  // Anything unexpected (install failure, a typo in the flow file, a lost device): report it and still clean up.
  console.log(`!! capture aborted — ${String(error?.message ?? error).split('\n')[0]}`);
  failed = true;
} finally {
  fs.writeFileSync(reportFile, JSON.stringify(probesReport, null, 2) + '\n');
  console.log(`capture finished in ${Math.round((Date.now() - started) / 1000)} s`);

  // Shut the device server down cleanly before exiting. Mobilewright reuses any server already answering on
  // :12000, so a test run started while this process's server is still dying attaches to it and fails with
  // "WebSocket connection closed" / ECONNREFUSED :12000 (confirmed live 2026-10-27). device.close() stops the server
  // this process started; then wait until the port is really free, so the next command can start its own.
  await device.close().catch(() => undefined);
  for (let i = 0; i < 20; i++) {
    const stillUp = await new Promise((resolve) => {
      const socket = net.connect(12000, '127.0.0.1');
      socket.once('connect', () => { socket.destroy(); resolve(true); });
      socket.once('error', () => resolve(false));
    });
    if (!stillUp) break;
    if (i === 19) console.log('!! device server on :12000 is still up after 10 s — wait a few seconds before the next Mobilewright command');
    await new Promise((r) => setTimeout(r, 500));
  }
}
process.exit(failed ? 1 : 0); // non-zero when an anchor was missing or a probe count was wrong
