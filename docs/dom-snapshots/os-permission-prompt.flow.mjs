// Phase 0 probe flow — the Android OS permission prompt raised by a fresh install (AppLaunchPage.systemAllowCandidates,
// review finding F-01). Android only; the iOS candidates are not captured here (iOS not targeted in Run8).
//
// Why not a step of app-launch.flow.mjs: capture-flow.mjs drains the prompts right after its own launch and registers
// a system-dialog handler that accepts any OS prompt during the next anchor poll, so a capture never sees the prompt.
// The prompt is probed instead on the screen as it is, with screen-snapshot.mjs (no tap, no dialog handler):
//   1. fresh install + launch, as APP_RESET=reinstall does (adb uninstall / adb install / am start — or a test run
//      stopped before the prompt is answered), until the prompt is on screen;
//   2. npm run snapshot -- android --probes=docs/dom-snapshots/os-permission-prompt.flow.mjs
//        --out=docs/dom-snapshots --name=os-permission-prompt.android.01-permission-prompt
//      (reads the top-level `probes` / `counts` below = the `permission-prompt` step's own);
//   3. npm run capture -- docs/dom-snapshots/os-permission-prompt.flow.mjs android --from=start
//      (its dialog handler accepts the prompt; proves the app then opens on its start screen).
const exact = (s) => new RegExp(`^${s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}$`);

const allowButton = (s) => s.getByTestId('com.android.permissioncontroller:id/permission_allow_button');
const allowForegroundOnlyButton = (s) =>
  s.getByTestId('com.android.permissioncontroller:id/permission_allow_foreground_only_button');
const allowText = (s) => s.getByText('Allow', { exact: true });

const promptStep = {
  name: 'permission-prompt',
  anchor: allowButton,
  timeout: 60_000, // first launch after a fresh install
  probes: {
    systemAllowButton: allowButton,
    systemAllowText: allowText,
  },
  // The foreground-only button belongs to location prompts ("While using the app"); this app's notification prompt
  // has none — pinned at 0 so the candidate's count on this app is recorded, not assumed.
  counts: {
    systemAllowForegroundOnlyButton: [allowForegroundOnlyButton, 0],
  },
  then: (s) => allowButton(s).tap(),
};

export default {
  module: 'os-permission-prompt',
  steps: [
    promptStep,
    {
      name: 'start',
      anchor: (s) => s.getByRole('button', { name: exact('LOGIN') }),
      timeout: 60_000,
      probes: {
        loginButton: (s) => s.getByRole('button', { name: exact('LOGIN') }),
        signUpButton: (s) => s.getByRole('button', { name: exact('SIGN UP') }),
      },
    },
  ],
  // For screen-snapshot.mjs --probes (step 2 above): the prompt step's own probes and counts.
  probes: promptStep.probes,
  counts: promptStep.counts,
};
