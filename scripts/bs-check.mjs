// BrowserStack pre-check — no device, no test: credentials, the platform's bs:// app, the target device, free sessions.
//   npm run bs:check -- <android|ios>        (reads .env; never prints a credential)
// Exit code 0 = ready to run on BrowserStack, 1 = something to fix (each problem is printed), 2 = usage.
import dotenv from 'dotenv';

dotenv.config({ quiet: true });

const platform = process.argv[2] || process.env.PLATFORM;
if (platform !== 'android' && platform !== 'ios') {
  console.error('Usage: npm run bs:check -- <android|ios>');
  process.exit(2);
}
const P = platform.toUpperCase();
const env = (name) => process.env[name] || '';
const appVar = `BROWSERSTACK_${P}_APP_ID`;
// No default device: the device and OS version are chosen by the user and written to .env.
const missing = [
  'BROWSERSTACK_USERNAME',
  'BROWSERSTACK_ACCESS_KEY',
  appVar,
  `BROWSERSTACK_${P}_DEVICE`,
  `BROWSERSTACK_${P}_OS_VERSION`,
].filter((name) => !env(name));
if (missing.length) {
  console.log(`✗ Empty in .env: ${missing.join(', ')}`);
  process.exit(1);
}

const appId = env(appVar);
const deviceName = env(`BROWSERSTACK_${P}_DEVICE`);
const osVersion = env(`BROWSERSTACK_${P}_OS_VERSION`);
const auth = 'Basic ' + Buffer.from(`${env('BROWSERSTACK_USERNAME')}:${env('BROWSERSTACK_ACCESS_KEY')}`).toString('base64');
const api = async (path) => {
  const res = await fetch(`https://api-cloud.browserstack.com/app-automate${path}`, { headers: { Authorization: auth } });
  return { status: res.status, body: await res.json().catch(() => null) };
};

let ready = true;
const ok = (msg) => console.log(`✓ ${msg}`);
const bad = (msg) => {
  ready = false;
  console.log(`✗ ${msg}`);
};
const warn = (msg) => console.log(`! ${msg}`);

try {
  // 1. Credentials (the plan call needs them; 401 = rejected)
  const plan = await api('/plan.json');
  if (plan.status === 401) {
    bad('Credentials rejected — check BROWSERSTACK_USERNAME and BROWSERSTACK_ACCESS_KEY');
    process.exit(1);
  }
  if (plan.status !== 200) {
    bad(`BrowserStack API answered HTTP ${plan.status} — try again later`);
    process.exit(1);
  }
  ok('Credentials accepted');

  // 2. The platform's app: uploaded to this account, the right kind of file, not about to be deleted
  if (!appId.startsWith('bs://')) {
    bad(`${appVar} must be the bs://… ID from the BrowserStack app upload`);
  } else {
    const apps = await api('/recent_apps');
    const list = Array.isArray(apps.body) ? apps.body : [];
    const app = list.find((a) => a.app_url === appId);
    if (!app) {
      bad(`${appVar} is not among this account's uploaded apps (expired, deleted or another account) — upload the build again`);
    } else {
      const ext = String(app.app_name || '').toLowerCase();
      const kindOk = platform === 'ios' ? /\.(ipa|zip)$/.test(ext) : /\.(apk|aab)$/.test(ext);
      if (!kindOk) bad(`${appVar} points to ${app.app_name}, which is not an ${platform === 'ios' ? '.ipa' : '.apk'} build`);
      // BrowserStack keeps an uploaded app for about 30 days.
      const uploaded = new Date(String(app.uploaded_at).replace(' UTC', 'Z').replace(' ', 'T'));
      const daysLeft = Number.isNaN(uploaded.getTime()) ? undefined : 30 - Math.floor((Date.now() - uploaded.getTime()) / 86_400_000);
      ok(`App found: ${app.app_name} ${app.app_version ? `v${app.app_version}` : ''} (uploaded ${app.uploaded_at})`);
      if (daysLeft !== undefined && daysLeft <= 3) warn(`The upload is removed by BrowserStack in about ${Math.max(daysLeft, 0)} day(s) — upload it again soon`);
    }
  }

  // 3. The target device and OS version
  const devices = await api('/devices.json');
  const sameName = (Array.isArray(devices.body) ? devices.body : []).filter(
    (d) => String(d.device).toLowerCase() === deviceName.toLowerCase(),
  );
  const simpleVersion = /^\d+(\.\d+)?$/.test(osVersion);
  const match = sameName.filter((d) => !simpleVersion || String(d.os_version) === osVersion || String(d.os_version).startsWith(`${osVersion}.`));
  if (!sameName.length) bad(`Device "${deviceName}" is not offered by BrowserStack — change BROWSERSTACK_${P}_DEVICE`);
  else if (!match.length) {
    bad(`"${deviceName}" has no OS ${osVersion} — available: ${sameName.map((d) => d.os_version).join(', ')}`);
  } else ok(`Device available: ${deviceName} (${platform === 'ios' ? 'iOS' : 'Android'} ${match.map((d) => d.os_version).join(', ')})`);

  // 4. Parallel sessions
  const max = Number(plan.body?.parallel_sessions_max_allowed);
  const running = Number(plan.body?.parallel_sessions_running);
  const wanted = Number(env('BROWSERSTACK_PARALLELS') || 1);
  if (Number.isFinite(max)) {
    ok(`Parallel sessions: ${running} of ${max} in use`);
    if (running >= max) warn('All parallel sessions are busy — the run will wait in the BrowserStack queue');
    if (wanted > max) warn(`BROWSERSTACK_PARALLELS=${wanted} is more than the plan allows (${max})`);
  }
} catch (error) {
  bad(`BrowserStack API not reachable: ${error.message}`);
}

console.log(ready ? `Ready to run on BrowserStack (${platform}).` : 'Not ready — fix the items marked ✗.');
process.exit(ready ? 0 : 1);
