# os-permission-prompt

| Field | Value |
|---|---|
| Platform / device | android / mobile |
| Anchor | `` s.getByTestId('com.android.permissioncontroller:id/permission_allow_button') `` |
| Last verified | 2026-12-22 |

## Locators

Each row counted as shown on this platform and device type in the capture named under Sources. `unique` = 1,
`count pin` = the base of an `.nth()` / `.first()`, `absent` = 0, `webview` = 1 inside the WebView. `${…}` names are
constants of the source flow file (their live values are visible in the tree below).

| Key | Kind | Expression | Count | Member of same name in src/pages | Verified |
|---|---|---|---|---|---|
| `` systemAllowButton `` | unique | `` s.getByTestId('com.android.permissioncontroller:id/permission_allow_button') `` | 1 | — | 2026-12-22 |
| `` systemAllowText `` | unique | `` s.getByText('Allow', { exact: true }) `` | 1 | — | 2026-12-22 |
| `` systemAllowForegroundOnlyButton `` | count pin | `` s.getByTestId('com.android.permissioncontroller:id/permission_allow_foreground_only_button') `` | 0 | — | 2026-12-22 |

## Leaves via

```js
(s) => allowButton(s).tap()
```

## Sources

- docs/dom-snapshots/os-permission-prompt.flow.mjs step `01-permission-prompt` (os-permission-prompt, 2026-12-22)

## Tree

```yaml
- android.widget.FrameLayout [id=android:id/content]
  - android.widget.LinearLayout [id=com.android.permissioncontroller:id/grant_singleton]
    - android.widget.LinearLayout [id=com.android.permissioncontroller:id/grant_dialog]
      - android.widget.LinearLayout [id=com.android.permissioncontroller:id/content_container]
        - android.widget.ImageView [id=com.android.permissioncontroller:id/permission_icon]
        - android.widget.TextView "Allow semnox to send you notifications?" [id=com.android.permissioncontroller:id/permission_message]
      - android.widget.Button "Allow" [id=com.android.permissioncontroller:id/permission_allow_button]
      - android.widget.Button "Don’t allow" [id=com.android.permissioncontroller:id/permission_deny_button]
```
