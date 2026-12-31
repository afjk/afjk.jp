// Run from the repo root with Playwright, Chrome, presence-server dependencies
// and a separate local MediaMTX v1.23.0 process using this YAML:
//   rtsp: no
//   rtmp: no
//   hls: no
//   srt: no
//   moq: no
//   webrtcAddress: 127.0.0.1:18889
//   webrtcLocalUDPAddress: 127.0.0.1:18189
//   webrtcIPsFromInterfaces: no
//   webrtcAdditionalHosts: [127.0.0.1]
//   webrtcICEServers2: []
//   paths:
//     all_others: {}
// node scripts/pipe-camera-recovery.mjs
// Optional cases are version:video-delay-ms:duration-s. Negative delays
// repeat the fault on retry. For comparison export PIPE_CAMERA_BASE to
// the baseline html directory and pass base:3400:15 new:3400:15 in pairs.
import assert from 'node:assert/strict';
import { randomBytes } from 'node:crypto';
import { mkdtemp, readFile, rm } from 'node:fs/promises';
import { createServer } from 'node:http';
import { tmpdir } from 'node:os';
import { extname, resolve, sep, join } from 'node:path';
const { chromium } = await import(process.env.PIPE_PLAYWRIGHT_MODULE || 'playwright');
const scratch = await mkdtemp(join(tmpdir(), 'camera-lab-'));
process.env.BLOB_DIR = scratch;
process.env.MEDIAMTX_API_URL = 'http://127.0.0.1:19997';
const { createPresenceServer } = await import('../apps/presence-server/src/server.mjs');
const presence = createPresenceServer();
const mime = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css' };
let root;
const site = createServer(async (req, res) => {
  const path = new URL(req.url, 'http://localhost').pathname;
  const file = resolve(root, '.' + (path === '/pipe/' ? '/pipe/index.html' : path));
  if (!file.startsWith(root + sep)) return res.writeHead(403).end();
  try {
    const data = await readFile(file);
    res.writeHead(200, { 'Content-Type': mime[extname(file)] || 'application/octet-stream' }).end(data);
  } catch {
    res.writeHead(404).end();
  }
});
const listen = (s) => new Promise((r) => s.listen(0, '127.0.0.1', r));
await listen(site);
await listen(presence);
const origin = 'http://127.0.0.1:' + site.address().port;
const ws = 'ws://127.0.0.1:' + presence.address().port + '/ws';
let browser;
async function launch() {
  browser = await chromium.launch({
    channel: 'chrome',
    chromiumSandbox: true,
    args: ['--use-fake-device-for-media-stream', '--use-fake-ui-for-media-stream', '--mute-audio'],
  });
  console.log('Chrome', browser.version());
}
async function open(room, delay, errors) {
  const p = await browser.newPage({ viewport: { width: 1200, height: 1250 }, locale: 'en-US' });
  p.setDefaultTimeout(7000);
  p.on('pageerror', (e) => errors.push(e.message));
  await p.route('**/*', (route) => {
    const url = new URL(route.request().url());
    if (url.origin === origin) return route.continue();
    if (url.origin === 'http://127.0.0.1:8889' && url.pathname.startsWith('/room/' + room + '/')) {
      url.port = '18889';
      return route.continue({ url: url.href });
    }
    return route.abort();
  });
  await p.routeWebSocket(
    (u) => u.origin + u.pathname !== ws,
    (s) => s.close(),
  );
  await p.addInitScript((delay) => {
    window.QRCode = class {
      clear() {}
    };
    window.pcs = [];
    window.gum = 0;
    window.shown = 0;
    window.first = null;
    window.gap = 0;
    const gum = navigator.mediaDevices.getUserMedia.bind(navigator.mediaDevices);
    navigator.mediaDevices.getUserMedia = (opts) => {
      window.gum++;
      return gum(opts);
    };
    window.RTCPeerConnection = class extends RTCPeerConnection {
      constructor(config) {
        super({ ...config, iceServers: [] });
        window.pcs.push(this);
      }
      async createOffer(opts) {
        const sender = this.getSenders().find((s) => s.track?.kind === 'video');
        if (sender && delay && (window.pcs.length === 1 || delay < 0)) {
          // Withhold video RTP only. Audio, ICE, SDP and the local preview stay live.
          const track = sender.track;
          await sender.replaceTrack(null);
          const restore = () => {
            if (this.connectionState !== 'connected') return;
            this.removeEventListener('connectionstatechange', restore);
            setTimeout(async () => {
              if (this.signalingState === 'closed') return;
              await sender.replaceTrack(track);
              window.restored = performance.now();
            }, Math.abs(delay));
          };
          this.addEventListener('connectionstatechange', restore);
        }
        return super.createOffer(opts);
      }
    };
    addEventListener('DOMContentLoaded', () => {
      const video = document.querySelector('#stream-remote-video');
      const tick = () => {
        const now = Date.now();
        window.shown++;
        window.first ??= now;
        if (window.last) window.gap = Math.max(window.gap, now - window.last);
        window.last = now;
        video.requestVideoFrameCallback(tick);
      };
      video.requestVideoFrameCallback(tick);
    });
    window.snapshot = async () => {
      const pc = window.pcs.at(-1);
      const rows = pc ? [...(await pc.getStats())].map((x) => x[1]) : [];
      const v = document.querySelector('#stream-remote-video');
      const s = {
        pcs: window.pcs.length,
        state: pc?.connectionState,
        shown: window.shown,
        gum: window.gum,
        status: document.querySelector('#stream-status').innerText,
        size: [v.videoWidth, v.videoHeight],
        first: window.first,
        gap: window.gap,
        restored: !!window.restored,
      };
      for (const r of rows)
        if (['inbound-rtp', 'outbound-rtp', 'remote-inbound-rtp'].includes(r.type)) {
          s[r.type + '-' + r.kind] = [
            r.bytesReceived ?? r.bytesSent,
            r.framesDecoded ?? r.framesEncoded,
            r.packetsLost,
            r.reportsReceived,
          ];
        }
      return s;
    };
  }, delay);
  await p.goto(origin + '/pipe/?room=' + room + '&presence=' + encodeURIComponent(ws));
  await p.waitForFunction(() =>
    /接続済み|connected/i.test(document.querySelector('#presence-status').innerText),
  );
  await p.click('[data-tab=stream]');
  return p;
}
async function trial(which, delay, seconds) {
  const cancel = which === 'stop' || which === 'leave';
  root = resolve(which === 'base' ? process.env.PIPE_CAMERA_BASE : 'html');
  const room = randomBytes(3).toString('hex'),
    errors = [];
  const pub = await open(room, delay, errors);
  const sub = await open(room, 0, errors);
  // Hold the old session DELETE so Stop/Leave races with recovery, not its timer.
  if (cancel)
    await pub.route('**/whip/*', async (route) => {
      if (route.request().method() === 'DELETE') await new Promise((r) => setTimeout(r, 1300));
      return route.fallback();
    });
  const start = Date.now();
  await pub.click('#stream-start-btn');
  let first = null,
    audioOnly = false,
    last = 0;
  if (cancel) {
    await pub.waitForFunction(
      () => /Reconnecting video|映像を再接続/.test(document.querySelector('#stream-status').innerText),
      null,
      { timeout: 12000 },
    );
    if (which === 'stop') await pub.click('#stream-stop-btn');
    else
      await pub
        .locator('#room-section')
        .getByRole('button', { name: /^(Leave|退場)$/ })
        .click();
    await new Promise((r) => setTimeout(r, 2600));
    const stopped = await pub.evaluate(() => ({
      connections: window.pcs.length,
      closed: window.pcs.every((p) => p.signalingState === 'closed'),
      preview: !!document.querySelector('#stream-local-video').srcObject,
    }));
    console.log(JSON.stringify({ which, stopped, errors }));
    assert.deepEqual(stopped, { connections: 1, closed: true, preview: false });
    assert.deepEqual(errors, []);
    await pub.context().close();
    await sub.context().close();
    return;
  }
  for (let i = 0; i < seconds; i++) {
    await new Promise((r) => setTimeout(r, 1000));
    const [a, b] = await Promise.all([pub, sub].map((p) => p.evaluate(() => window.snapshot())));
    if (b.shown && !first) first = b.first - start;
    if (b['inbound-rtp-audio']?.[0] > 0 && !b['inbound-rtp-video']) audioOnly = true;
    if (process.env.DEBUG_STREAM) console.log(i + 1, JSON.stringify([a, b]));
    if (i === seconds - 1) {
      const stable =
        b.shown > 25 &&
        b.shown - last > 0 &&
        b.gap < 1500 &&
        b.size[0] === 640 &&
        b.size[1] === 480 &&
        b['inbound-rtp-audio']?.[0] > 0 &&
        b['inbound-rtp-video']?.[1] > 0;
      console.log(
        JSON.stringify({
          which,
          delay,
          room,
          first,
          audioOnly,
          stable,
          lastDelta: b.shown - last,
          ms: Date.now() - start,
          a,
          b,
          errors,
        }),
      );
      assert.deepEqual(errors, []);
      assert.equal(a.gum, 1);
      if (delay === 3400) assert.ok(audioOnly && a.restored);
      if (which === 'base' && delay === 3400) assert.ok(!b.shown && !b['inbound-rtp-video']);
      else if (delay < 0) assert.ok(!b.shown && /unconfirmed|確認できません/.test(a.status));
      else assert.ok(stable);
      assert.equal(a.pcs, which !== 'base' && Math.abs(delay) === 3400 ? 2 : 1);
    }
    last = b.shown;
  }
  if (await pub.locator('#stream-stop-btn').isVisible()) await pub.click('#stream-stop-btn');
  await pub.context().close();
  await sub.context().close();
}
try {
  await launch();
  const cases = process.argv.slice(2);
  if (!cases.length) cases.push('new:0:10', 'new:3400:16', 'new:-3400:16', 'stop:3400:10', 'leave:3400:10');
  for (const spec of cases) {
    const [which, delay, seconds] = spec.split(':');
    assert.ok(
      ['base', 'new', 'stop', 'leave'].includes(which) &&
        Number.isInteger(Number(delay)) &&
        Number(seconds) > 0,
    );
    await trial(which, Number(delay), Number(seconds));
  }
} finally {
  site.close();
  site.closeAllConnections();
  await presence.stop();
  await browser?.close();
  await rm(scratch, { recursive: true, force: true });
}
