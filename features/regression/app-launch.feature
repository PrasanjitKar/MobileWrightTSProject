@app-launch
Feature: App launch
  The app installs from its build, opens in the foreground, and a registered customer logs in and reaches the
  Dashboard.

  # TC_APP_LAUNCH_001 — Install and open the app, log in with email, select store manually, reach the Dashboard.
  # "the app is launched" = uninstall if installed, install from the build, launch, allow any OS permission prompt
  # (APP_RESET=reinstall). "Open in the foreground" is proven by the logged-out start screen being shown.
  # Test data: Email and Store from resources/data/e2edata.csv (row @Key + the run's ENV); the password from the
  # git-ignored resources/data/.env.passwords (CUSTOMER_ROLE) or, in Jenkins, the 'mobilewright-passwords' credential.
  @smoke @regression @android @TC_APP_LAUNCH_001 @DataFile:resources/data/e2edata.csv @Key:customer_login_skmrsitee @timeout:300000
  Scenario: Install and open the app, log in and select a store manually to reach the Dashboard
    Given the app is launched
    Then the app is open in the foreground
    When the customer chooses to log in
    And the customer logs in with email "td.Email" and password "td.password.customer"
    Then the store location access request is displayed
    When the customer chooses the store "td.Store" manually
    Then the Dashboard is displayed
