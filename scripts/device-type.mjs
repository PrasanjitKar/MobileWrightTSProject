// Prints the connected device's type — `tablet` or `mobile` — so the agent picks the right UI library folder
// (docs/ui-snapshots/<tablet|mobile>/<platform>/). Never reuse one device type's library for the other.
//
//   node scripts/device-type.mjs android [serial]     (default: ANDROID_DEVICE from .env, else the only online device)
//   node scripts/device-type.mjs ios [udid]           (default: IOS_UDID from .env, else the only booted simulator)
//
// Android: smallest width in dp = min(width, height) px / (density / 160); ≥ 600 dp = tablet (Android's own rule).
// iOS: a simulator or real device whose name / model says iPad = tablet. Output line: `<type> (<evidence>)`.
// Exit 1 = no single device found · 2 = the type cannot be detected (the agent asks the user: tablet or mobile).
import 'dotenv/config';
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

const [platform, idArg] = process.argv.slice(2);
const run = (cmd, a) => execFileSync(cmd, a, { encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] });
const fail = (m, code = 1) => {
  console.error(`device-type: ${m}`);
  process.exit(code);
};

if (platform === 'android') {
  const online = run('adb', ['devices']).split(/\r?\n/).slice(1).map((l) => l.split('\t')).filter((p) => p[1] === 'device').map((p) => p[0]);
  const serial = idArg || process.env.ANDROID_DEVICE || (online.length === 1 ? online[0] : '');
  if (!serial) fail(`${online.length} adb devices online — pass the serial`);
  if (!online.includes(serial)) fail(`${serial} is not online in adb devices`);
  const adb = (...a) => run('adb', ['-s', serial, 'shell', ...a]);
  const size = adb('wm', 'size').match(/(?:Override|Physical) size: (\d+)x(\d+)/g)?.pop()?.match(/(\d+)x(\d+)/);
  const dens = adb('wm', 'density').match(/(?:Override|Physical) density: (\d+)/g)?.pop()?.match(/(\d+)$/);
  if (!size || !dens) fail(`could not read wm size / density from ${serial}`, 2);
  const sw = Math.round(Math.min(+size[1], +size[2]) / (+dens[1] / 160));
  console.log(`${sw >= 600 ? 'tablet' : 'mobile'} (${serial}: ${size[1]}x${size[2]} px, ${dens[1]} dpi, smallest width ${sw} dp)`);
} else if (platform === 'ios') {
  const udid = idArg || process.env.IOS_UDID || '';
  const booted = Object.values(JSON.parse(run('xcrun', ['simctl', 'list', 'devices', 'booted', '-j'])).devices).flat();
  const sims = booted.filter((d) => !udid || d.udid === udid);
  if (sims.length === 1) {
    console.log(`${/ipad/i.test(sims[0].name) ? 'tablet' : 'mobile'} (simulator "${sims[0].name}", ${sims[0].udid})`);
  } else if (udid) {
    // Not a booted simulator: a real device. devicectl reports its model (iPhone / iPad).
    const out = path.join(fs.mkdtempSync(path.join(os.tmpdir(), 'mw-devtype-')), 'devices.json');
    try {
      run('xcrun', ['devicectl', 'list', 'devices', '--json-output', out]);
      const list = JSON.parse(fs.readFileSync(out, 'utf8')).result?.devices ?? [];
      const dev = list.find((d) => d.hardwareProperties?.udid === udid || d.identifier === udid);
      const model = `${dev?.hardwareProperties?.deviceType ?? ''} ${dev?.hardwareProperties?.marketingName ?? ''}`.trim();
      if (!model) fail(`real device ${udid}: model not reported — ask the user (tablet or mobile)`, 2);
      console.log(`${/ipad/i.test(model) ? 'tablet' : 'mobile'} (real device "${model}")`);
    } catch {
      fail(`real device ${udid}: devicectl could not list it — ask the user (tablet or mobile)`, 2);
    } finally {
      fs.rmSync(path.dirname(out), { recursive: true, force: true });
    }
  } else {
    fail(`${sims.length} booted simulators — pass the udid`);
  }
} else {
  fail('usage: device-type.mjs <android|ios> [serial|udid]');
}
