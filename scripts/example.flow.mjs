// Example Phase 0 flow — copy to docs/dom-snapshots/<module>.flow.mjs and edit.
//   read -rs CAPTURE_PASSWORD && export CAPTURE_PASSWORD && npm run capture -- docs/dom-snapshots/<module>.flow.mjs android
//   (secrets via a silent prompt or the git-ignored resources/data/.env.passwords — never typed inline, which lands
//   in the shell history)
// One step per screen, in the test case's own order, END TO END — the same journey as the scenario, so every Page
// Object locator comes from this capture. `anchor` proves the screen is shown, `probes` are the locators the Page
// Object will use (each must count exactly 1), `then` moves to the next screen.
// - Start with a precondition step that clears server-side state left by earlier runs (e.g. empty the cart).
// - Mark the step whose action creates real data `irreversible: true` (place order, pay, send, delete). It runs only
//   with CAPTURE_SIDE_EFFECTS=yes after the user confirmed one real transaction; never undo the flow afterwards.
// - Explore unknown screens with `--until=<step name>` (stops before that step's action — nothing is created), then
//   CONTINUE THE SAME RUNNING APP with `--from=<step name>` once the next steps are written — no reinstall, no relaunch,
//   no new login per pass (results merge into probes.json). Install once at the start; reinstall only if the app gets
//   stuck (frozen, crashed, stuck on a splash / loading screen, or unknown state after a failed pass).
// - ONE flow file for both platforms: run it with `android` and again with `ios`. Every function also receives the
//   platform — `(s, p)`, `then: (s, env, p)` — so a locator that surfaces differently on iOS branches on `p` exactly as
//   the Page Object's getter branches on `this.isIOS()` (see the commented `cart` step).
const exact = (s) => new RegExp(`^${s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}$`);

export default {
  module: 'login',
  steps: [
    {
      name: 'start',
      anchor: (s) => s.getByRole('button', { name: exact('LOGIN') }),
      timeout: 60_000, // first screen after a cold install
      probes: { loginButton: (s) => s.getByRole('button', { name: exact('LOGIN') }) },
      then: (s) => s.getByRole('button', { name: exact('LOGIN') }).tap(),
    },
    {
      name: 'login-form',
      anchor: (s) => s.getByLabel('Password', { exact: true }),
      probes: {
        passwordCaption: (s) => s.getByLabel('Password', { exact: true }),
        passwordField: (s) => s.getByRole('textfield').nth(1),
      },
      // `.nth(1)` always counts 1 when there are ≥ 2 matches — pin the base count so the index is known to be right.
      counts: { textfields: [(s) => s.getByRole('textfield'), 2] },
      then: (s, env) => s.getByRole('textfield').nth(1).fill(env.CAPTURE_PASSWORD), // never logged
    },
    // A platform-divergent screen, e.g. a Flutter cart whose title iOS leaves out of the accessibility tree:
    // { name: 'cart',
    //   anchor: (s, p) => (p === 'ios' ? s.getByRole('button', { name: exact('PROCEED TO PAY') }) : s.getByLabel('Cart', { exact: true })),
    //   probes: { product: (s, p) => (p === 'ios' ? s.getByLabel('Tea', { exact: true }) : s.getByLabel('Tea\nUSD 3.00', { exact: true })) } },
    // Cross-platform resolution: when a probe that passed on one platform fails on the other, try EVERY locator
    // strategy for the SAME element before considering another element. Each entry is counted on this platform;
    // probes.json gets `strategy:<key>` = [count per strategy] and the console names the ones that are unique. Prefer
    // one that is unique on BOTH platforms (one shared getter); otherwise branch on `p` for this element only.
    // { name: 'cart-total',
    //   anchor: (s) => s.getByRole('button', { name: exact('PROCEED TO PAY') }),
    //   strategies: { totalLabel: [
    //     (s) => s.getByTestId('cartTotal'),
    //     (s) => s.getByRole('text', { name: /^Total/ }),
    //     (s) => s.getByLabel('Total', { exact: false }),
    //     (s) => s.getByText(/^Total/),
    //   ] } },
    // The irreversible step, e.g.:
    // { name: 'confirm-order', anchor: (s) => s.getByRole('button', { name: exact('PLACE ORDER') }), irreversible: true,
    //   probes: { placeOrder: (s) => s.getByRole('button', { name: exact('PLACE ORDER') }) },
    //   then: (s) => s.getByRole('button', { name: exact('PLACE ORDER') }).tap() },   // tapped exactly once
    // A step can also prove something is gone: `absent` probes must count 0.
    // { name: 'after-ok', anchor: (s) => s.getByLabel('Password', { exact: true }),
    //   absent: { errorMessage: (s) => s.getByLabel('Invalid Username or Password', { exact: true }) } },
  ],
};
