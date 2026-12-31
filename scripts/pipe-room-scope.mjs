// Run from the repository root with Playwright and presence-server deps installed.
// Only synthetic data, loopback HTTP, host ICE and an isolated presence server.
import assert from 'node:assert/strict';
import { createHash, randomBytes } from 'node:crypto';
import { mkdtemp, readFile, rm } from 'node:fs/promises';
import { createServer } from 'node:http';
import { tmpdir } from 'node:os';
import { extname, join, resolve, sep } from 'node:path';

const { chromium } = await import(process.env.PIPE_PLAYWRIGHT_MODULE || 'playwright');
const scratch = await mkdtemp(join(tmpdir(), 'pipe-isolation-'));
process.env.BLOB_DIR = scratch;
const { createPresenceServer } = await import('../apps/presence-server/src/server.mjs');
const presence = createPresenceServer();
const root = resolve('html');
const mime = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css' };
const site = createServer(async (req, res) => {
  const path = new URL(req.url, 'http://localhost').pathname;
  const file = resolve(root, '.' + (path === '/pipe/' ? '/pipe/index.html' : path));
  if (!file.startsWith(root + sep)) return res.writeHead(403).end();
  try {
    const data = await readFile(file);
    res.writeHead(200, { 'Content-Type': mime[extname(file)] || 'application/octet-stream' }).end(data);
  } catch { res.writeHead(404).end(); }
});
const listen = server => new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
await listen(site);
await listen(presence);
const origin = 'http://127.0.0.1:' + site.address().port;
const ws = 'ws://127.0.0.1:' + presence.address().port + '/ws';
const first = randomBytes(6).toString('hex');
const other = 'b' + first;
const file = { name: 'room-fixture.bin', mimeType: 'application/octet-stream', buffer: randomBytes(1048576) };
const digest = bytes => createHash('sha256').update(bytes).digest('hex');
const browser = await chromium.launch({ headless: true, chromiumSandbox: true });
const errors = [];

async function open(room, { observe = false, signals } = {}) {
  const page = await browser.newPage({ acceptDownloads: true });
  page.setDefaultTimeout(12000);
  page.on('pageerror', e => errors.push(e.message));
  await page.route('**/*', route => new URL(route.request().url()).origin === origin
    ? route.continue() : route.abort());
  await page.routeWebSocket(url => url.origin + url.pathname !== ws, socket => socket.close());
  await page.addInitScript(() => {
    localStorage.setItem('lang', 'en');
    window.QRCode = class { clear() {} };
    window.RTCPeerConnection = class extends RTCPeerConnection {
      constructor(config) { super({ ...config, iceServers: [] }); }
    };
  });
  if (signals) {
    page.on('websocket', socket => {
      for (const event of ['framereceived', 'framesent']) {
        socket.on(event, ({ payload }) => {
          const msg = JSON.parse(payload).payload;
          if (msg?.kind === 'wt-signal') signals.push([event, msg.signal.type]);
          if (msg?.kind?.startsWith('torrent-piping-')) errors.push('Unexpected relay request');
        });
      }
    });
  }
  if (observe) {
    page.on('download', () => errors.push('Unexpected download in other room'));
    page.on('websocket', socket => socket.on('framereceived', ({ payload }) => {
      const message = JSON.parse(payload);
      if (message.type === 'handoff' && message.payload.kind !== 'swarm-request')
        errors.push('Unexpected handoff in other room: ' + message.payload.kind);
    }));
  }
  await page.goto(origin + '/pipe/?room=' + room + '&presence=' + encodeURIComponent(ws));
  await page.locator('#presence-room').filter({ hasText: room }).waitFor({ state: 'attached' });
  return page;
}
async function move(page, room) {
  await page.locator('[data-tab="send"]').click();
  await page.locator('#room-section .danger').click();
  await page.locator('.room-input').fill(room);
  await page.locator('.room-input').press('Enter');
  await page.locator('#presence-room').filter({ hasText: room }).waitFor({ state: 'attached' });
}
async function share(page) {
  await page.locator('#file-input').setInputFiles(file);
  await page.locator('#torrent-btn').click();
  await page.locator('.swarm-item.local-active').waitFor({ state: 'attached' });
}
async function save(page) {
  await page.locator('[data-tab="receive"]').click();
  const [download] = await Promise.all([
    page.waitForEvent('download'),
    page.locator('.swarm-item').getByRole('button', { name: 'Download', exact: true }).click(),
  ]);
  const data = await readFile(await download.path());
  assert.equal(data.length, file.buffer.length);
  assert.equal(digest(data), digest(file.buffer));
}

// In this test's fresh, isolated browser only the fixture's OPFS chunks
// are disposable. Leave the room-scoped IndexedDB archive untouched.
async function expireFixtureChunks(page, name) {
  return page.evaluate(async name => {
    const root = await navigator.storage.getDirectory();
    const dirs = [];
    for await (const entry of root.values()) {
      if (entry.kind === 'directory' && entry.name.startsWith(name + ' - ')) dirs.push(entry);
    }
    if (dirs.length !== 1) throw new Error('Missing unique fixture directory');
    const chunks = [];
    for await (const entry of dirs[0].values()) {
      if (entry.kind !== 'file' || !/^\d+$/.test(entry.name)) throw new Error('Unexpected fixture data');
      chunks.push(entry.name);
    }
    if (!chunks.length) throw new Error('Expected persisted chunks');
    for (const key of chunks) await dirs[0].removeEntry(key);
    return chunks.length;
  }, name);
}
async function checkArchive(page) {
  const hash = await page.evaluate(async () => {
    const db = await new Promise((resolve, reject) => {
      const req = indexedDB.open('pipe-swarm-rooms');
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => reject(req.error);
    });
    const req = db.transaction('entries').objectStore('entries').getAll();
    db.close();
    const rows = await new Promise((resolve, reject) => {
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => reject(req.error);
    });
    if (rows.length !== 1) return null;
    const bytes = await rows[0].files[0].blob.arrayBuffer();
    const sum = await crypto.subtle.digest('SHA-256', bytes);
    return Array.from(new Uint8Array(sum), b => b.toString(16).padStart(2, '0')).join('');
  });
  assert.equal(hash, digest(file.buffer));
}

// Each new browser context starts with empty storage. There is just one
// holder in the room and external requests are blocked.
async function checkLateDownload() {
  const signals = [];
  const newcomer = await open(first, { signals });
  try {
    await newcomer.locator('.swarm-item-name').filter({ hasText: file.name }).waitFor({ state: 'attached' });
    await save(newcomer);
    assert.deepEqual(signals, [['framereceived', 'offer'], ['framesent', 'answer']]);
  } finally {
    await newcomer.context().close();
  }
}

try {
  const sender = await open(first);
  const holder = await open(first);
  const observer = await open(other, { observe: true });
  await sender.locator('.peer-card').first().waitFor({ state: 'attached' });
  await share(sender);
  await holder.locator('.swarm-item.local-active').waitFor({ state: 'attached' });
  await holder.waitForFunction(async () => {
    const db = await new Promise(resolve => {
      const req = indexedDB.open('pipe-swarm-rooms');
      req.onsuccess = () => resolve(req.result);
    });
    const req = db.transaction('entries').objectStore('entries').count();
    db.close();
    return new Promise(resolve => { req.onsuccess = () => resolve(req.result === 1); });
  });
  await sender.context().close();
  await holder.locator('.peer-card').first().waitFor({ state: 'detached' });
  await checkLateDownload();
  await holder.locator('.peer-card').first().waitFor({ state: 'detached' });

  // A second newcomer must get the same bytes from the live holder even
  // when its OPFS handles are stale. Do not reload the holder to fix it.
  await expireFixtureChunks(holder, file.name);
  await checkArchive(holder);
  await checkLateDownload();
  await checkArchive(holder);
  await holder.locator('.peer-card').first().waitFor({ state: 'detached' });
  await move(holder, other);
  await observer.locator('.peer-card').first().waitFor({ state: 'attached' });
  await holder.reload();
  await holder.locator('.peer-card').first().waitFor({ state: 'attached' });
  await observer.waitForTimeout(1500);
  assert.equal(await observer.locator('.swarm-item').count(), 0);
  assert.equal(await holder.locator('.swarm-item').count(), 0);
  assert.deepEqual(errors, []);
  await observer.context().close();
  await holder.locator('.peer-card').first().waitFor({ state: 'detached' });

  // Deliberately share the same bytes in room two, delete only that copy.
  await share(holder);
  await holder.reload();
  await holder.locator('[data-tab="receive"]').click();
  await holder.getByRole('button', { name: 'Remove local copy' }).click();
  await holder.locator('.swarm-item').waitFor({ state: 'detached' });
  await holder.reload();
  await holder.locator('#presence-room').filter({ hasText: other }).waitFor({ state: 'attached' });
  await holder.waitForTimeout(500);
  assert.equal(await holder.locator('.swarm-item').count(), 0);

  const peer = await open(first);
  await move(holder, first);
  await peer.locator('.swarm-item-name').filter({ hasText: file.name }).waitFor({ state: 'attached' });
  await holder.reload();
  await holder.locator('.swarm-item.local-catalog').waitFor({ state: 'attached' });
  await save(holder);
  await peer.context().close();
  await holder.locator('.peer-card').first().waitFor({ state: 'detached' });
  await checkLateDownload();
  assert.deepEqual(errors, []);
  console.log('PASS: room isolation, scoped deletion, catalog restoration, single offer/answer and verified late downloads after OPFS loss');
} finally {
  await browser.close();
  await presence.stop();
  site.close();
  await rm(scratch, { recursive: true, force: true });
}
