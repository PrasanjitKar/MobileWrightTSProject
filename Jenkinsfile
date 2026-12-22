// One shell step for any agent OS: sh on macOS / Linux, bat (cmd.exe) on Windows.
// Not named `run`: a plugin step of that name would shadow it. Call it inside script { } blocks.
def runCmd(String cmd) { if (isUnix()) { sh cmd } else { bat cmd } }

pipeline {
  // Default 'built-in' = the Jenkins controller itself (a local Jenkins with the emulator / device on the same machine).
  // Point AGENT_LABEL at another agent's label to run elsewhere (local iOS needs a macOS agent).
  // `?:` covers the very first build, before Jenkins has read the parameters below.
  agent { label "${params.AGENT_LABEL ?: 'built-in'}" }

  parameters {
    choice(name: 'PLATFORM', choices: ['android', 'ios'], description: 'Target platform')
    choice(name: 'SUITE', choices: ['smoke', 'regression', 'e2e', 'sanity'], description: 'Suite tag (@<suite> in the features)')
    choice(name: 'ENV', choices: ['Stage'], description: 'Backend environment')
    choice(name: 'RUN_ON', choices: ['browserstack', 'local'], description: 'BrowserStack cloud devices, or a local device on the agent')
    string(name: 'BS_APP_ID', defaultValue: '', description: "BrowserStack only: bs:// app ID for this build (empty = the 'browserstack-<platform>-app-id' credential)")
    string(name: 'BS_DEVICE', defaultValue: '', description: 'BrowserStack only: device name, e.g. Samsung Galaxy S24 (empty = value in the .env credential)')
    string(name: 'BS_OS_VERSION', defaultValue: '', description: 'BrowserStack only: OS major version, e.g. 14 (empty = value in the .env credential)')
    string(name: 'AGENT_LABEL', defaultValue: 'built-in', description: 'Jenkins node label to run on')
    booleanParam(name: 'USE_PASSWORDS', defaultValue: true,
                 description: "Copy the 'mobilewright-passwords' file credential to resources/data/.env.passwords (needed by scenarios that use td.password.*, e.g. TC_APP_LAUNCH_001)")
  }

  environment {
    CI = 'true'
    VIDEO = 'retain-on-failure' // failed scenarios keep a video (local runs; BrowserStack records every session itself)
    PLATFORM = "${params.PLATFORM}"
    ENV = "${params.ENV}"
    RUN_ON = "${params.RUN_ON}"
  }

  options { timestamps(); timeout(time: 180, unit: 'MINUTES'); buildDiscarder(logRotator(numToKeepStr: '20')) }

  stages {
    stage('Host check') {
      steps {
        script {
          // A local iOS device needs a macOS agent (Xcode); BrowserStack runs iOS from any agent.
          if (params.RUN_ON == 'local' && params.PLATFORM == 'ios' && !isUnix()) { error('PLATFORM=ios on a local device needs a macOS agent') }
          runCmd 'node -v && npm -v'
        }
      }
    }
    stage('Install') {
      steps { script { runCmd 'npm ci' } }
    }
    stage('Doctor') {
      when { expression { params.RUN_ON == 'local' } }
      steps { script { runCmd "npx mobilewright doctor --category ${params.PLATFORM}" } }
    }
    stage('Device readiness') {
      when { expression { params.RUN_ON == 'local' } }
      steps {
        // The emulator / device must already be running and visible to adb on this machine.
        script { runCmd 'npx mobilewright devices' }
      }
    }
    stage('Test') {
      steps {
        script {
          def creds = [file(credentialsId: 'mobilewright-dotenv', variable: 'DOTENV')]
          if (params.USE_PASSWORDS) {
            creds << file(credentialsId: 'mobilewright-passwords', variable: 'PASSWORDS')
          }
          def P = params.PLATFORM.toUpperCase()
          def overrides = []
          def appId = params.BS_APP_ID?.trim()
          if (params.RUN_ON == 'browserstack') {
            // Jenkins credentials: 'browserstack' (username + access key) and 'browserstack-<platform>-app-id'
            // (secret text, the bs:// app ID). As environment variables they win over the values in .env.
            creds << usernamePassword(credentialsId: 'browserstack', usernameVariable: 'BROWSERSTACK_USERNAME',
                                      passwordVariable: 'BROWSERSTACK_ACCESS_KEY')
            if (appId) {
              // The BS_APP_ID parameter replaces the app-ID credential for this build.
              if (!appId.startsWith('bs://')) { error("BS_APP_ID must start with bs:// (got: ${appId})") }
              overrides << "BROWSERSTACK_${P}_APP_ID=${appId}"
            } else {
              creds << string(credentialsId: "browserstack-${params.PLATFORM}-app-id", variable: "BROWSERSTACK_${P}_APP_ID")
            }
          }
          // Optional per-build device override. Set only when filled: an empty variable would still hide the .env value.
          if (params.BS_DEVICE?.trim()) { overrides << "BROWSERSTACK_${P}_DEVICE=${params.BS_DEVICE.trim()}" }
          if (params.BS_OS_VERSION?.trim()) { overrides << "BROWSERSTACK_${P}_OS_VERSION=${params.BS_OS_VERSION.trim()}" }
          withEnv(overrides) { withCredentials(creds) {
            // Node copies the secret files the same way on every agent OS (no cp / copy differences).
            runCmd 'node -e "const fs=require(\'fs\');fs.copyFileSync(process.env.DOTENV,\'.env\');if(process.env.PASSWORDS)fs.copyFileSync(process.env.PASSWORDS,\'resources/data/.env.passwords\')"'
            if (params.RUN_ON == 'browserstack') { runCmd "npm run bs:check -- ${params.PLATFORM}" }
            runCmd 'npm run bddgen'
            runCmd "npx mobilewright test --config config/mobilewright.config.ts --project=${params.PLATFORM} --grep @${params.SUITE}"
          } }
        }
      }
    }
  }

  post {
    always {
      archiveArtifacts artifacts: 'mobilewright-report/**, test-results/**, browserstack-results/**', allowEmptyArchive: true
      // Never leave the secret files in the agent workspace for later jobs.
      script { runCmd 'node -e "for (const f of [\'.env\',\'resources/data/.env.passwords\']) require(\'fs\').rmSync(f,{force:true})"' }
    }
  }
}
