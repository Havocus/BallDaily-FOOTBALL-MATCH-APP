'use strict';

/**
 * The desktop wrapper.
 *
 * There is no second copy of the app here: the Express server already serves
 * web/dist on one port when it is built, so this process starts that server
 * in-process and points a window at it. Everything the board does, it does
 * exactly as it does in a browser.
 */

const { existsSync, copyFileSync, writeFileSync } = require('node:fs');
const { createServer } = require('node:net');
const path = require('node:path');
const { pathToFileURL } = require('node:url');

const { app, BrowserWindow, Menu, dialog, shell } = require('electron');

/**
 * The key lives with the user's data, not inside the installed app: Program
 * Files is not writable, and an upgrade would wipe anything kept there.
 */
const CONFIG = path.join(app.getPath('userData'), 'config.env');
const SERVER = path.join(__dirname, '..', 'server', 'src', 'index.js');

/** Let the OS name a free port, so a second app on 4000 cannot block us. */
const freePort = () =>
  new Promise((resolve, reject) => {
    const probe = createServer();
    probe.on('error', reject);
    probe.listen(0, '127.0.0.1', () => {
      const { port } = probe.address();
      probe.close(() => resolve(port));
    });
  });

/** Returns true the first time, when there was no settings file yet. */
const ensureConfig = () => {
  if (existsSync(CONFIG)) return false;
  copyFileSync(path.join(__dirname, 'config.template.env'), CONFIG);
  return true;
};

const waitForServer = async (port, timeoutMs = 20_000) => {
  const deadline = Date.now() + timeoutMs;
  while (Date.now() < deadline) {
    try {
      if ((await fetch(`http://127.0.0.1:${port}/api/health`)).ok) return true;
    } catch {
      // Not listening yet.
    }
    await new Promise((resolve) => setTimeout(resolve, 150));
  }
  return false;
};

const buildMenu = () =>
  Menu.setApplicationMenu(
    Menu.buildFromTemplate([
      {
        label: 'BallDaily',
        submenu: [
          { label: 'API key and settings\u2026', click: () => shell.openPath(CONFIG) },
          { label: 'Reload the board', role: 'reload' },
          { type: 'separator' },
          { role: 'quit' },
        ],
      },
    ]),
  );

const createWindow = (port) => {
  const window = new BrowserWindow({
    width: 1340,
    height: 900,
    minWidth: 380,
    // The board's own background, so opening the app does not flash white.
    backgroundColor: '#05080a',
    icon: path.join(__dirname, '..', 'assets', 'icon.png'),
    webPreferences: { contextIsolation: true, nodeIntegration: false },
  });

  window.loadURL(`http://127.0.0.1:${port}`);
  return window;
};

/** Said once, the first time the app runs, because the board will be simulated. */
const offerTheSettingsFile = async (window) => {
  const { response } = await dialog.showMessageBox(window, {
    type: 'info',
    title: 'Showing simulated matches',
    message: 'BallDaily is running on its simulated feed.',
    detail:
      'For real live football, paste a free API-Football key into the settings ' +
      `file and restart the app:\n\n${CONFIG}\n\n` +
      'You can reopen it any time from the BallDaily menu.',
    buttons: ['Open the settings file', 'Later'],
    defaultId: 0,
    cancelId: 1,
  });

  if (response === 0) shell.openPath(CONFIG);
};

const start = async () => {
  const firstRun = ensureConfig();
  // dotenv never overrides a variable that is already set, so the three below
  // still win over anything in the settings file.
  require('dotenv').config({ path: CONFIG });

  const port = await freePort();
  process.env.PORT = String(port);
  process.env.HOST = '127.0.0.1';
  // The window's lifetime is the app's; the web build's idle watchdog would
  // shut the server down underneath it.
  process.env.EXIT_WHEN_IDLE_MS = '0';

  await import(pathToFileURL(SERVER).href);

  if (!(await waitForServer(port))) {
    dialog.showErrorBox(
      'BallDaily could not start',
      'The board did not come up. Close any other copy of BallDaily and try again.',
    );
    app.quit();
    return;
  }

  // Only visible when the app is started from a terminal, which is the one
  // time anybody needs it.
  console.log(`BallDaily ready on http://127.0.0.1:${port}`);

  buildMenu();
  const window = createWindow(port);
  if (firstRun) await offerTheSettingsFile(window);
};

// One instance only: a second would start a second server and a second poller,
// which on a 100-a-day plan is a real cost.
if (!app.requestSingleInstanceLock()) {
  app.quit();
} else {
  app.on('second-instance', () => {
    const [window] = BrowserWindow.getAllWindows();
    if (window) {
      if (window.isMinimized()) window.restore();
      window.focus();
    }
  });

  // A packaged app has no console, so a failure to start has to leave a trail
  // somewhere the user can actually be pointed at.
  app.whenReady()
    .then(start)
    .catch((error) => {
      const crashLog = path.join(app.getPath('userData'), 'startup-error.log');
      try {
        writeFileSync(crashLog, `${new Date().toISOString()}\n${error?.stack ?? error}\n`);
      } catch {
        // Nothing left to do if even the log cannot be written.
      }
      dialog.showErrorBox(
        'BallDaily could not start',
        `${error?.message ?? error}\n\nDetails were written to:\n${crashLog}`,
      );
      app.quit();
    });

  app.on('window-all-closed', () => app.quit());
}
