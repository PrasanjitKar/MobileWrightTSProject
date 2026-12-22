import dotenv from 'dotenv';
import fs from 'fs';
import path from 'path';

export interface AppConfig {
  envName: string;
  platform: 'ios' | 'android';
  defaultTimeout: number;
  baseUrl: string;
  authToken: string;
  apiTimeout: number;
  screenshotPath: string;
}

export class ConfigurationManager {
  private static cached?: AppConfig;

  static config(): AppConfig {
    return (this.cached ??= this.load());
  }

  private static load(): AppConfig {
    const envName = process.env['ENV'] || 'STG';
    const envFile = path.resolve(process.cwd(), `resources/.env.${envName}`);
    if (fs.existsSync(envFile)) dotenv.config({ path: envFile, override: true });

    const raw = JSON.parse(fs.readFileSync(path.resolve(process.cwd(), 'resources/configuration.json'), 'utf8'));
    return {
      envName,
      platform: (process.env['PLATFORM'] || raw.platform || 'android') as 'ios' | 'android',
      defaultTimeout: Number(raw.defaultTimeOut) || 30_000,
      baseUrl: process.env['BASEURL'] || '',
      authToken: process.env['AUTH_TOKEN'] || '',
      apiTimeout: Number(process.env['API_TIMEOUT']) || 30_000,
      screenshotPath: raw['screenshot.path'] || 'test-results/screenshots',
    };
  }
}
