# UI library — verified locators per screen (reuse first, capture only what is missing)

Every screen this framework has already captured and verified, one file per screen **state**, kept apart by device
type and platform:

```
docs/ui-snapshots/
  mobile/android/   INDEX.md  <screen>.md …     ← Android phone
  mobile/ios/       INDEX.md  <screen>.md …     ← iPhone
  tablet/android/   INDEX.md  <screen>.md …     ← Android tablet
  tablet/ios/       INDEX.md  <screen>.md …     ← iPad
```

- `<screen>.md`: platform / device type, anchor, **Locators** (key, kind, expression, verified count, the Page Object
  member of the same name, date), **Leaves via** (the action the flow used to move on), **Sources** (flow file + step)
  and **Tree** (the live accessibility tree of that capture, masked like `docs/dom-snapshots/`).
- `INDEX.md`: one line per screen. Read it first, then only the screen files a test needs.
- Written **only** by `scripts/save-screens.mjs` from a capture that exited 0 — never by hand. `docs/dom-snapshots/`
  stays the raw capture output (flow files, numbered `.yml` trees, `probes.json`) that the script reads.

## Use

1. Device type of the connected device: `npm run device-type -- android` (or `ios`) → `mobile` / `tablet`.
2. Before writing a flow file, read `docs/ui-snapshots/<device type>/<platform>/INDEX.md` and map every screen of the
   test case to it. Per screen:
   - every element the test needs is a Locators row → **reuse**, no capture of that screen (a navigation-only step in
     the flow, if the flow has to pass through it);
   - the screen is there but an element is missing → capture **only that screen**, with probes for the missing elements;
   - the screen is not there → capture it.
3. Everything reused → no capture at all; the test run is the live check.
4. After every green capture (`npm run capture` exit 0), save the probed screens:
   `npm run save-screens -- docs/dom-snapshots/<module>.flow.mjs <android|ios> <mobile|tablet> --screens=<step>=<screen-name>,…`

Never reuse an Android row for iOS or a phone row for a tablet, even when the screens look the same. A row that fails in
a run is diffed against its Tree (`npm run snapshot -- <platform> --diff=<file with that Tree>`), fixed, re-captured and
saved again — a stale row never stays.
