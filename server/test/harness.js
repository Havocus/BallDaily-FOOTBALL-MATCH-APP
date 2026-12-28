/**
 * Spawns the real server as its own process, on the mock feed by default, so a
 * test suite exercises the whole stack - Express, the headers, the rate limiter,
 * the static handler - rather than a hand-built app object.
 *
 * `server/.env` is still loaded inside the child, so the real API key sits in
 * its config exactly as in production. dotenv does not override variables that
 * are already set, so everything passed here wins.
 */
import { spawn } from 'node:child_process';
import { once } from 'node:events';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const ENTRY = resolve(dirname(fileURLToPath(import.meta.url)), '../src/index.js');

export const startServer = async ({ port, ...env }) => {
  const child = spawn(process.execPath, [ENTRY], {
    env: {
      ...process.env,
      PORT: String(port),
      HOST: '127.0.0.1',
      DATA_PROVIDER: 'mock',
      LEAGUE_IDS: '',
      ...env,
    },
    stdio: ['ignore', 'pipe', 'pipe'],
  });

  // The listen callback logs, so the first line of output means it is up.
  await Promise.race([
    once(child.stdout, 'data'),
    new Promise((_, reject) =>
      setTimeout(() => reject(new Error('server did not start')), 15_000),
    ),
  ]);

  return {
    origin: `http://127.0.0.1:${port}`,
    base: `http://127.0.0.1:${port}/api`,
    stop: () => child.kill(),
  };
};

/** The live API key, to prove no response ever contains it. */
export const configuredKey = async () => {
  const { readFile } = await import('node:fs/promises');
  const path = resolve(dirname(fileURLToPath(import.meta.url)), '../.env');
  try {
    const match = (await readFile(path, 'utf8')).match(/^API_FOOTBALL_KEY=(.+)$/m);
    const key = match?.[1].trim();
    return key && key.length >= 8 ? key : null;
  } catch {
    return null;
  }
};
