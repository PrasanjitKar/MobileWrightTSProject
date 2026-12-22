import { browserStackConfig } from './browserstack';

/**
 * Config `globalSetup` entry, listed only when RUN_ON=browserstack and BROWSERSTACK_LOCAL=true: opens one BrowserStack
 * Local tunnel for the whole run (so the cloud device reaches a host only this network can see, e.g. an internal STG
 * API) and returns the teardown that closes it after the last scenario. The access key comes from .env and is never
 * printed; the tunnel log goes to local.log (git-ignored).
 */
export default async function startBrowserStackTunnel(): Promise<() => Promise<void>> {
  const { Local } = await import('browserstack-local');
  const tunnel = new Local();
  const localIdentifier = browserStackConfig.local.identifier;
  await new Promise<void>((resolve, reject) => {
    tunnel.start({ key: process.env['BROWSERSTACK_ACCESS_KEY'] || '', localIdentifier }, (error) =>
      error ? reject(new Error(`BrowserStack Local tunnel did not start: ${error.message}`)) : resolve(),
    );
  });
  process.stdout.write(`BrowserStack Local tunnel connected (${localIdentifier})\n`);
  return () =>
    new Promise<void>((resolve) => {
      tunnel.stop(() => resolve());
    });
}
