// One shell step for any agent OS: sh on macOS / Linux, bat (cmd.exe) on Windows.
def run(String cmd) { if (isUnix()) { sh cmd } else { bat cmd } }

pipeline {
  // local: an agent with the device attached (iOS → macOS agent). browserstack: any agent with Node.js — the devices are
  // BrowserStack's. Rename the labels to your Jenkins agents.
  agent { label "${params.RUN_ON == 'browserstack' ? 'node' : (params.PLATFORM == 'ios' ? 'macos' : 'mobile')}" }

  parameters {
    choice(name: 'PLATFORM', choices: ['android', 'ios'], description: 'Target platform')
    choice(name: 'SUITE', choices: ['smoke', 'regression', 'e2e', 'sanity'], description: 'Suite tag')
    choice(name: 'ENV', choices: ['Stage'], description: 'Backend environment')
    choice(name: 'RUN_ON', choices: ['local', 'browserstack'], description: 'Local device on the agent, or BrowserStack')
  }

  environment {
    CI = 'true'
    VIDEO = 'retain-on-failure' // failed scenarios keep a video (local runs; BrowserStack records every session itself)
    PLATFORM = "${params.PLATFORM}"
    ENV = "${params.ENV}"
    RUN_ON = "${params.RUN_ON}"
  }

  options { timestamps(); timeout(time: 180, unit: 'MINUTES') }

  stages {
    stage('Host check') {
      steps {
        script {
          // A local iOS device needs a macOS agent (Xcode); BrowserStack runs iOS from any agent.
          if (params.RUN_ON == 'local' && params.PLATFORM == 'ios' && !isUnix()) { error('PLATFORM=ios on a local device needs a macOS agent') }
        }
      }
    }
    stage('Install') {
      steps { dir('07-outputs/Automation-Mobilewright-Run8') { run 'npm ci' } }
    }
    stage('Doctor') {
      when { expression { params.RUN_ON == 'local' } }
      steps { dir('07-outputs/Automation-Mobilewright-Run8') { run "npx mobilewright doctor --category ${params.PLATFORM}" } }
    }
    stage('Device readiness') {
      when { expression { params.RUN_ON == 'local' } }
      steps {
        dir('07-outputs/Automation-Mobilewright-Run8') {
          // Boot the agent's emulator/simulator here (see standards → Device Readiness), then:
          run 'npx mobilewright devices'
        }
      }
    }
    stage('Test') {
      steps {
        dir('07-outputs/Automation-Mobilewright-Run8') {
          script {
            def creds = [file(credentialsId: 'mobilewright-dotenv', variable: 'DOTENV'),
                         file(credentialsId: 'mobilewright-passwords', variable: 'PASSWORDS')]
            if (params.RUN_ON == 'browserstack') {
              // Jenkins credentials: 'browserstack' (username + access key) and 'browserstack-<platform>-app-id'
              // (secret text, the bs:// app ID). As environment variables they win over the values in .env.
              creds << usernamePassword(credentialsId: 'browserstack', usernameVariable: 'BROWSERSTACK_USERNAME',
                                        passwordVariable: 'BROWSERSTACK_ACCESS_KEY')
              creds << string(credentialsId: "browserstack-${params.PLATFORM}-app-id",
                              variable: params.PLATFORM == 'ios' ? 'BROWSERSTACK_IOS_APP_ID' : 'BROWSERSTACK_ANDROID_APP_ID')
            }
            withCredentials(creds) {
              // Node copies the secret files the same way on every agent OS (no cp / copy differences).
              run 'node -e "const fs=require(\'fs\');fs.copyFileSync(process.env.DOTENV,\'.env\');fs.copyFileSync(process.env.PASSWORDS,\'resources/data/.env.passwords\')"'
              if (params.RUN_ON == 'browserstack') { run "npm run bs:check -- ${params.PLATFORM}" }
              run 'npm run bddgen'
              run "npx mobilewright test --config config/mobilewright.config.ts --project=${params.PLATFORM} --grep @${params.SUITE}"
            }
          }
        }
      }
    }
  }

  post {
    always {
      dir('07-outputs/Automation-Mobilewright-Run8') {
        archiveArtifacts artifacts: 'mobilewright-report/**, test-results/**', allowEmptyArchive: true
        // Never leave the secret files in the agent workspace for later jobs.
        run 'node -e "for (const f of [\'.env\',\'resources/data/.env.passwords\']) require(\'fs\').rmSync(f,{force:true})"'
      }
    }
  }
}
