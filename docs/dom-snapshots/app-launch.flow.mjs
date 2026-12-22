// Phase 0 flow — TC_APP_LAUNCH_001 "Install and open the app" (Android).
//   npm run capture -- docs/dom-snapshots/app-launch.flow.mjs android
// APP_RESET=reinstall: the first pass uninstalls, installs from ANDROID_APP, launches and drains the OS prompts
// (live 2026-12-22: "Allow semnox to send you notifications?"). The test case ends with the app open on its first
// screen, so the flow has one step and no action: the logged-out start screen (app-launch.android.01-start.explore.yml
// is the exploration pass that found it). Probes = StartPage getters.
const exact = (s) => new RegExp(`^${s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}$`);

export default {
  module: 'app-launch',
  steps: [
    {
      name: 'start',
      anchor: (s) => s.getByRole('button', { name: exact('LOGIN') }),
      timeout: 60_000, // first screen after a cold install
      probes: {
        loginButton: (s) => s.getByRole('button', { name: exact('LOGIN') }),
        signUpButton: (s) => s.getByRole('button', { name: exact('SIGN UP') }),
      },
    },
  ],
};
