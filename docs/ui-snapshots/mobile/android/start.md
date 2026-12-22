# start

| Field | Value |
|---|---|
| Platform / device | android / mobile |
| Anchor | `` s.getByRole('button', { name: exact('LOGIN') }) `` |
| Last verified | 2026-12-22 |

## Locators

Each row counted as shown on this platform and device type in the capture named under Sources. `unique` = 1,
`count pin` = the base of an `.nth()` / `.first()`, `absent` = 0, `webview` = 1 inside the WebView. `${…}` names are
constants of the source flow file (their live values are visible in the tree below).

| Key | Kind | Expression | Count | Member of same name in src/pages | Verified |
|---|---|---|---|---|---|
| `` loginButton `` | unique | `` s.getByRole('button', { name: exact('LOGIN') }) `` | 1 | — | 2026-12-22 |
| `` signUpButton `` | unique | `` s.getByRole('button', { name: exact('SIGN UP') }) `` | 1 | — | 2026-12-22 |

## Leaves via

(end of flow — no action)

## Sources

- docs/dom-snapshots/app-launch.flow.mjs step `01-start` (app-launch, 2026-12-22)

## Tree

```yaml
- android.widget.FrameLayout [id=android:id/content]
  - android.view.View "QUICK WAY TO RECHARGE"
  - android.view.View "QUICK CARD RECHARGES DETAIL"
  - android.view.View "Have an account?"
  - android.view.View "New to SmartFun?"
  - android.widget.Button "LOGIN"
  - android.widget.Button "SIGN UP"
```
