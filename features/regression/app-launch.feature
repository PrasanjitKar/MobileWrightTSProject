@app-launch
Feature: App launch
  The app installs from its build and opens in the foreground.

  # TC_APP_LAUNCH_001 — Install and open the app (no source requirement document: launch-only test case).
  # "the app is launched" = uninstall if installed, install from the build, launch, allow any OS permission prompt
  # (APP_RESET=reinstall). "Open in the foreground" is proven by the logged-out start screen being shown — nothing past
  # launch is asserted.
  @smoke @regression @android @TC_APP_LAUNCH_001 @timeout:300000
  Scenario: Install and open the app
    Given the app is launched
    Then the app is open in the foreground
