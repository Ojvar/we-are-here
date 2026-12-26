#!/usr/bin/env node
/**
 * Recapture current admin-console screenshots for the manuals.
 * Requires a running admin app at http://localhost:5173 and API at http://localhost:3000.
 * Does not write passwords into image files; the login shot is taken before typing.
 *
 * Usage:
 *   SEED_ADMIN_PASSWORD=... node scripts/capture-admin-screenshots.mjs
 */
import { spawn } from 'node:child_process';
import { mkdir, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { setTimeout as delay } from 'node:timers/promises';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const outDir = path.join(root, 'docs/manual/images');
const adminUrl = process.env.ADMIN_URL ?? 'http://localhost:5173';
const email = process.env.SEED_ADMIN_EMAIL ?? 'admin@wearehere.local';
const password = process.env.SEED_ADMIN_PASSWORD;

if (!password) {
  process.stderr.write(
    'Set SEED_ADMIN_PASSWORD to the local admin password. The default lives in apps/api/prisma/seed.ts and is not printed here.\n',
  );
  process.exit(1);
}

const chromeBin = process.env.CHROME_BIN ?? 'google-chrome';
const chrome = spawn(
  chromeBin,
  [
    '--headless=new',
    '--disable-gpu',
    '--no-sandbox',
    '--remote-debugging-port=9222',
    '--window-size=1440,980',
    'about:blank',
  ],
  { stdio: 'ignore' },
);

async function waitForCdp() {
  for (let i = 0; i < 40; i += 1) {
    try {
      const response = await fetch('http://127.0.0.1:9222/json/version');
      if (response.ok) {
        return;
      }
    } catch {
      // Chrome is still starting.
    }
    await delay(200);
  }
  throw new Error('Chrome DevTools did not start');
}

await mkdir(outDir, { recursive: true });
await waitForCdp();
const targets = await (await fetch('http://127.0.0.1:9222/json/list')).json();
const page = targets.find((target) => target.type === 'page') ?? targets[0];
const socket = new WebSocket(page.webSocketDebuggerUrl);
await new Promise((resolve, reject) => {
  socket.addEventListener('open', resolve);
  socket.addEventListener('error', reject);
});

let nextId = 0;
const pending = new Map();
socket.addEventListener('message', (event) => {
  const message = JSON.parse(String(event.data));
  if (message.id && pending.has(message.id)) {
    const waiter = pending.get(message.id);
    pending.delete(message.id);
    if (message.error) {
      waiter.reject(new Error(JSON.stringify(message.error)));
    } else {
      waiter.resolve(message.result);
    }
  }
});

function send(method, params = {}) {
  const id = ++nextId;
  socket.send(JSON.stringify({ id, method, params }));
  return new Promise((resolve, reject) => pending.set(id, { resolve, reject }));
}

async function evaluate(expression) {
  const result = await send('Runtime.evaluate', {
    expression,
    awaitPromise: true,
    returnByValue: true,
  });
  if (result.exceptionDetails) {
    throw new Error(result.exceptionDetails.text);
  }
  return result.result?.value;
}

async function screenshot(name) {
  await delay(700);
  const { data } = await send('Page.captureScreenshot', {
    format: 'png',
    captureBeyondViewport: true,
  });
  const file = path.join(outDir, `${name}.png`);
  await writeFile(file, Buffer.from(data, 'base64'));
  process.stdout.write(`wrote ${file}\n`);
}

try {
  await send('Page.enable');
  await send('Runtime.enable');
  await send('Emulation.setDeviceMetricsOverride', {
    width: 1440,
    height: 980,
    deviceScaleFactor: 1,
    mobile: false,
  });

  await send('Page.navigate', { url: `${adminUrl}/login` });
  await delay(1200);
  await screenshot('admin-login');

  await evaluate(`
    (() => {
      const email = document.querySelector('input[type=email]');
      const pass = document.querySelector('input[type=password]');
      email.value = ${JSON.stringify(email)};
      email.dispatchEvent(new Event('input', { bubbles: true }));
      pass.value = ${JSON.stringify(password)};
      pass.dispatchEvent(new Event('input', { bubbles: true }));
      document.querySelector('form').requestSubmit();
    })()
  `);
  await delay(1500);
  await screenshot('admin-dashboard');

  const pages = [
    ['/users', 'admin-users'],
    ['/organizations', 'admin-organizations'],
    ['/tours', 'admin-tours'],
    ['/subscriptions', 'admin-subscriptions'],
    ['/complaints', 'admin-complaints'],
    ['/audit', 'admin-audit'],
  ];
  for (const [route, name] of pages) {
    await send('Page.navigate', { url: `${adminUrl}${route}` });
    await delay(1200);
    await screenshot(name);
  }
} finally {
  socket.close();
  chrome.kill('SIGTERM');
}
