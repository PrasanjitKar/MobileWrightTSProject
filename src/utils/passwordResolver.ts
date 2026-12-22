// <ROLE>_ROLE=<password> env vars (CI secrets or git-ignored resources/data/.env.passwords)
import * as dotenv from 'dotenv';
import * as fs from 'fs';
import * as path from 'path';

const FILE = path.resolve(process.cwd(), 'resources/data/.env.passwords');
let loaded = false;

export function loadPasswordsMap(): Record<string, string> {
  if (!loaded) {
    loaded = true;
    if (fs.existsSync(FILE)) dotenv.config({ path: FILE }); // existing env (CI secrets) wins
  }
  const map: Record<string, string> = {};
  for (const [key, value] of Object.entries(process.env)) {
    const match = key.match(/^(.+)_ROLE$/i);
    if (match && value !== undefined) map[match[1].toLowerCase()] = value;
  }
  return map; // td.password.<role>
}
