// FileTransfer real-browser benchmark (Issue #574).
//
// Runs the actual pipe app UI in Chromium (two pages, one browser), drives real
// Send/Receive controls and measures end-to-end transfers through either a real
// RTCDataChannel (host ICE only, loopback) or a local streaming HTTP relay that
// mimics piping-server semantics. Every sample is verified on the receiver side:
// the saved download must match the source SHA-256 byte-for-byte.
//
// Two app.js variants are compared under identical conditions, alternating order
// per sample:  BENCH_A (default: origin/main)  vs  BENCH_B (default: WORKTREE).
// A variant is a git ref or the literal WORKTREE.
//
// Env:
//   BENCH_A, BENCH_B        variants (git ref | WORKTREE)
//   BENCH_CASES             comma list of case ids (see CASES below)
//   BENCH_SAMPLES           samples per case and variant (default 5)
//   BENCH_OUTPUT            output dir (default ./pipe-bench-results)
//   BENCH_DATA              dir for generated payload files (default os.tmpdir())
//   CHROMIUM_PATH           optional browser executable
//
// No production relay, TURN, telemetry or external network is used.
import assert from 'node:assert/strict';
import {createServer} from 'node:http';
import {createReadStream, createWriteStream, existsSync} from 'node:fs';
import {readFile, mkdir, writeFile, stat, readdir} from 'node:fs/promises';
import {createHash, randomBytes} from 'node:crypto';
import os from 'node:os';
import path from 'node:path';
import {fileURLToPath} from 'node:url';
import {execFileSync} from 'node:child_process';

const pw = await import(process.env.PIPE_PLAYWRIGHT_MODULE || 'playwright');
const chromium = pw.chromium ?? pw.default.chromium;
const root = fileURLToPath(new URL('../', import.meta.url));
const output = path.resolve(process.env.BENCH_OUTPUT || path.join(root, 'pipe-bench-results'));
const dataDir = path.resolve(process.env.BENCH_DATA || path.join(os.tmpdir(), 'pipe-bench-data'));
await mkdir(output, {recursive: true});
await mkdir(dataDir, {recursive: true});

const git = (...args) => execFileSync('git', args, {cwd: root, encoding: 'utf8'}).trim();
const resolveVariant = async ref => {
  if (ref === 'WORKTREE') {
    const dirty = git('status', '--porcelain', '--', 'html/assets/js/pipe') !== '';
    return {ref, sha: git('rev-parse', 'HEAD') + (dirty ? '+dirty' : ''),
      source: await readFile(path.join(root, 'html/assets/js/pipe/app.js'), 'utf8')};
  }
  return {ref, sha: git('rev-parse', ref), source: git('show', `${ref}:html/assets/js/pipe/app.js`)};
};
const variants = {
  A: await resolveVariant(process.env.BENCH_A || 'origin/main'),
  B: await resolveVariant(process.env.BENCH_B || 'WORKTREE'),
};
const samples = Number(process.env.BENCH_SAMPLES || 5);
assert.ok(Number.isInteger(samples) && samples >= 1);

const MiB = 1024 * 1024;
// transport: 'p2p' (RTCDataChannel) | 'http' (signaling refused → app falls back to relay)
// inject:    receiver-side fault injection on incoming binary DataChannel messages
const CASES = {
  'p2p-32k': {transport: 'p2p', sizes: [8 * MiB], maxMessageSize: 32768},
  'p2p-100m':      {transport: 'p2p', sizes: [100 * MiB]},
  'p2p-1g':        {transport: 'p2p', sizes: [1024 * MiB]},
  'p2p-10g':       {transport: 'p2p', sizes: [10240 * MiB]},
  'p2p-multi':     {transport: 'p2p', sizes: Array(10).fill(1024 * 1024)}, // Chromium caps automatic downloads at 10 without a user prompt
  'p2p-empty':     {transport: 'p2p', sizes: [0]},
  'http-100m':     {transport: 'http', sizes: [100 * MiB]},
  'http-1g':       {transport: 'http', sizes: [1024 * MiB]},
  'p2p-8m-corrupt':{transport: 'p2p', sizes: [8 * MiB], inject: 'flip'},
  'p2p-8m-drop':   {transport: 'p2p', sizes: [8 * MiB], inject: 'drop'},
  'p2p-100m-corrupt':{transport: 'p2p', sizes: [100 * MiB], inject: 'flip'},
};
const caseIds = (process.env.BENCH_CASES || 'p2p-100m,p2p-1g,p2p-multi,p2p-empty,http-100m').split(',');
for (const id of caseIds) assert.ok(CASES[id], `unknown case ${id}`);

// ── Payload files (random, generated once, reused across variants) ──────────
async function payloadFile(size, tag) {
  const file = path.join(dataDir, `payload-${tag}-${size}.bin`);
  const meta = file + '.sha256';
  if (existsSync(file) && existsSync(meta) && (await stat(file)).size === size)
    return {file, size, sha256: (await readFile(meta, 'utf8')).trim()};
  const hash = createHash('sha256'), out = createWriteStream(file);
  for (let written = 0; written < size;) {
    const n = Math.min(8 * MiB, size - written), buf = randomBytes(n);
    hash.update(buf);
    if (!out.write(buf)) await new Promise(r => out.once('drain', r));
    written += n;
  }
  await new Promise((resolve, reject) => out.end(err => err ? reject(err) : resolve()));
  const sha256 = hash.digest('hex');
  await writeFile(meta, sha256);
  return {file, size, sha256};
}
const sha256File = file => new Promise((resolve, reject) => {
  const hash = createHash('sha256');
  createReadStream(file).on('data', d => hash.update(d)).on('end', () => resolve(hash.digest('hex'))).on('error', reject);
});

// ── Local server: app pages + streaming relay (piping-server semantics) ─────
let currentTransport = 'p2p';
const waiting = new Map(); // path -> {sender:{req,res}} | {receiver:res}
const relayStats = {bytes: 0};
function pipeRelay(sender, receiverRes, key) {
  const data = !/\.__(offer|answer)$/.test(key);
  const {req, res} = sender;
  const headers = {'content-type': req.headers['content-type'] || 'application/octet-stream'};
  if (req.headers['content-length']) headers['content-length'] = req.headers['content-length'];
  if (req.headers['content-disposition']) headers['content-disposition'] = req.headers['content-disposition'];
  receiverRes.writeHead(200, headers);
  req.on('data', d => { if (data) relayStats.bytes += d.length; });
  req.pipe(receiverRes);
  req.on('end', () => res.end('ok'));
  req.on('error', () => { receiverRes.destroy(); res.destroy(); });
}
const server = createServer(async (req, res) => {
  try {
    const url = new URL(req.url, 'http://localhost');
    if (url.pathname.startsWith('/relay/')) {
      const key = url.pathname;
      if (currentTransport === 'http' && /\.__(offer|answer)$/.test(key)) {
        // Drain the body so the browser does not keep the upload open.
        req.resume(); res.writeHead(503).end(); return;
      }
      const slot = waiting.get(key) || {};
      if (req.method === 'POST' || req.method === 'PUT') {
        if (slot.receiver) { waiting.delete(key); pipeRelay({req, res}, slot.receiver, key); }
        else { slot.sender = {req, res}; waiting.set(key, slot); req.pause(); }
      } else if (req.method === 'GET') {
        if (slot.sender) { waiting.delete(key); slot.sender.req.resume(); pipeRelay(slot.sender, res, key); }
        else { slot.receiver = res; waiting.set(key, slot); }
      } else res.writeHead(405).end();
      return;
    }
    const relative = url.pathname === '/' ? '/pipe/index.html' : url.pathname;
    const file = path.resolve(root, 'html', '.' + relative);
    if (!file.startsWith(path.join(root, 'html') + path.sep)) { res.writeHead(403).end(); return; }
    let data = await readFile(file);
    if (relative === '/assets/js/pipe/app.js') {
      const version = new URL(req.headers.referer).searchParams.get('version');
      data = instrument(variants[version].source);
    }
    if (relative === '/pipe/index.html')
      data = data.toString().replace(/<script src="https:\/\/cdnjs[^>]*><\/script>/g, '');
    const mime = {'.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.svg': 'image/svg+xml', '.json': 'application/json'};
    res.setHeader('content-type', mime[path.extname(file)] || 'application/octet-stream');
    res.end(data);
  } catch { if (!res.headersSent) res.writeHead(404).end(); }
});
function instrument(source) {
  const relay = "const PIPE        = 'https://pipe.afjk.jp';", ice = 'return iceConfigService.fetchServers();';
  assert.ok(source.includes(relay) && source.includes(ice), 'app.js hook points changed');
  // Observation only: the transfer protocol, chunking and UI handlers are untouched.
  return source.replace(relay, "const PIPE = location.origin + '/relay';")
    .replace('session.handshakeMs =', 'window.__handshakeMs = session.handshakeMs =')
    .replace(ice, 'return Promise.resolve([]);') +
    `\nwindow.__pipeTest={getFiles:()=>selFiles,getSession:()=>_activeSendSession};
     window.__downloads=0;window.__completedAt=null;
     {const d=triggerDownload;triggerDownload=(b,n)=>{window.__downloads++;d(b,n);};}
     {const e=_sendEnd;_sendEnd=()=>{window.__completedAt=performance.now();e();};}
     window.__ackWaits=0;{const w=waitForAck;waitForAck=(...a)=>{window.__ackWaits++;return w(...a);};}\n`;
}
await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
const origin = `http://127.0.0.1:${server.address().port}`;

// ── Process metrics (whole browser process tree, Linux /proc) ───────────────
const CLK = Number(execFileSync('getconf', ['CLK_TCK'], {encoding: 'utf8'})) || 100;
async function treePids(rootPid) {
  const children = new Map();
  for (const name of await readdir('/proc')) {
    if (!/^\d+$/.test(name)) continue;
    try {
      const s = await readFile(`/proc/${name}/stat`, 'utf8');
      const ppid = Number(s.slice(s.lastIndexOf(')') + 2).split(' ')[1]);
      if (!children.has(ppid)) children.set(ppid, []);
      children.get(ppid).push(Number(name));
    } catch {}
  }
  const out = [], stack = [rootPid];
  while (stack.length) { const p = stack.pop(); out.push(p); stack.push(...(children.get(p) || [])); }
  return out;
}
async function sampleTree(rootPid) {
  let rss = 0, cpu = 0;
  if (process.platform === 'darwin') {
    const rows = execFileSync('ps', ['-axo', 'pid=,ppid=,rss=,time='], {encoding:'utf8'})
      .trim().split('\n').map(row => row.trim().split(/\s+/));
    const stack = [rootPid];
    while (stack.length) {
      const parent = stack.pop();
      for (const [id, ppid, kb, time] of rows) {
        if (+ppid !== parent || +id === rootPid) continue;
        stack.push(+id);
        rss += +kb * 1024;
        cpu += time.split(':').reduce((t, n) => t * 60 + Number(n), 0);
      }
    }
    return {rss, cpu};
  }
  for (const pid of await treePids(rootPid)) {
    if (pid === rootPid) continue; // exclude the harness itself
    try {
      const s = await readFile(`/proc/${pid}/stat`, 'utf8');
      const f = s.slice(s.lastIndexOf(')') + 2).split(' ');
      cpu += (Number(f[11]) + Number(f[12])) / CLK; // utime + stime
      const status = await readFile(`/proc/${pid}/status`, 'utf8');
      rss += Number(/VmRSS:\s+(\d+)/.exec(status)?.[1] || 0) * 1024;
    } catch {}
  }
  return {rss, cpu};
}

// ── Browser driving ─────────────────────────────────────────────────────────
let browser;
async function openPair(version, inject, limit) {
  const context = await browser.newContext({acceptDownloads: true, viewport: {width: 1100, height: 900}});
  await context.route('**/*', route =>
    new URL(route.request().url()).origin === origin ? route.continue() : route.abort());
  await context.routeWebSocket('**/*', ws => ws.close());
  await context.addInitScript(() => {
    localStorage.setItem('lang', 'en');
    window.__console = [];
    for (const level of ['warn', 'error']) { const o = console[level]; console[level] = (...a) => {
      try { window.__console.push(level + ' ' + a.map(x => typeof x === 'string' ? x : JSON.stringify(x)).join(' ')); } catch {} o(...a); }; }
    window.QRCode = class { clear() {} };
  });
  const sender = await context.newPage(), receiver = await context.newPage();
  const errors = [];
  for (const p of [sender, receiver]) p.on('pageerror', e => errors.push(e.message));
  await sender.addInitScript(limit => {
    const proto = RTCPeerConnection.prototype;
    let peer;
    const remote = proto.setRemoteDescription;
    const stats = window.__binary = {bytes: 0, max: 0, rejected: 0};
    proto.setRemoteDescription = function(desc) {
      peer = this;
      if (limit && desc.type === 'answer') {
        desc = {...desc, sdp: desc.sdp.replace(/a=max-message-size:\d+/, 'a=max-message-size:' + limit)};
      }
      return remote.call(this, desc);
    };
    const send = RTCDataChannel.prototype.send;
    RTCDataChannel.prototype.send = function(data) {
      if (typeof data === 'string') return send.call(this, data);
      stats.limit = peer?.sctp?.maxMessageSize;
      stats.max = Math.max(stats.max, data.byteLength);
      try { send.call(this, data); stats.bytes += data.byteLength; }
      catch (err) { stats.rejected++; stats.error = err.message; throw err; }
    };
  }, limit);
  if (inject) await receiver.addInitScript(mode => {
    // Fault injection: alter the 3rd binary message the app receives.
    const desc = Object.getOwnPropertyDescriptor(RTCDataChannel.prototype, 'onmessage');
    let n = 0;
    Object.defineProperty(RTCDataChannel.prototype, 'onmessage', {
      configurable: true, get() { return desc.get.call(this); },
      set(fn) {
        desc.set.call(this, typeof fn !== 'function' ? fn : e => {
          if (typeof e.data !== 'string' && ++n === 3) {
            window.__injected = mode;
            if (mode === 'drop') return;
            const copy = e.data.slice(0); new Uint8Array(copy)[17] ^= 0xff;
            return fn.call(this, {data: copy});
          }
          return fn.call(this, e);
        });
      }});
  }, inject);
  await sender.goto(`${origin}/?version=${version}`);
  await receiver.goto(`${origin}/?version=${version}`);
  await sender.waitForFunction(() => window.__pipeTest);
  await receiver.waitForFunction(() => window.__pipeTest);
  await receiver.locator('[data-tab="receive"]').click();
  return {context, sender, receiver, errors};
}

const now = () => performance.now();
async function runSample(caseId, version, payloads) {
  const spec = CASES[caseId];
  currentTransport = spec.transport;
  const pair = await openPair(version, spec.inject, spec.maxMessageSize);
  const pid = process.pid; // browser tree = descendants of this Node process
  const result = {caseId, version, sha: variants[version].sha, ok: false};
  const downloads = [];
  const downloadDone = new Promise(resolve => {
    pair.receiver.on('download', async d => {
      const at = now();
      let file = null, error = null;
      try { file = await d.path(); } catch (e) { error = String(e); }
      downloads.push({name: d.suggestedFilename(), file, startedAt: at, doneAt: now(), error, d});
      if (downloads.length === payloads.length) resolve();
    });
  });
  let peakRss = 0, sampling = true;
  const idle = await sampleTree(pid);
  const sampler = (async () => {
    while (sampling) { const s = await sampleTree(pid); peakRss = Math.max(peakRss, s.rss); await new Promise(r => setTimeout(r, 250)); }
  })();
  try {
    await pair.sender.locator('#file-input').setInputFiles(payloads.map(p => p.file));
    const transferPath = await pair.sender.evaluate(() => window.__pipeTest.getFiles()[0].path);
    await pair.receiver.locator('#recv-path').fill(transferPath);
    await pair.receiver.locator('#recv-btn').click();
    const t0 = now();
    await pair.sender.locator('#send-btn').click();
    const totalBytes = payloads.reduce((a, p) => a + p.size, 0);
    const timeout = 60000 + totalBytes / (5 * MiB) * 1000; // generous: ≥5 MiB/s
    await Promise.race([downloadDone, new Promise((_, rej) => setTimeout(() => rej(new Error('download timeout')), timeout).unref())]);
    const tSaved = Math.max(...downloads.map(d => d.doneAt));
    // Sender completion (P2P: after receiver ack when supported; HTTP: upload done).
    await pair.sender.waitForFunction(() => document.querySelector('#send-status').classList.contains('ok') || window.__completedAt,
      undefined, {timeout: 30000}).catch(() => {});
    const senderInfo = await pair.sender.evaluate(() => ({
      status: document.querySelector('#send-status').textContent,
      statusClass: document.querySelector('#send-status').className,
      handshakeMs: window.__handshakeMs ?? null,
      chunkSize: window.__pipeTest.getSession()?.chunkSize ?? null,
      ackWaits: window.__ackWaits,
    }));
    const receiverInfo = await pair.receiver.evaluate(() => ({
      status: document.querySelector('#recv-status').textContent,
      statusClass: document.querySelector('#recv-status').className,
      injected: window.__injected || null,
    }));
    // Receiver-side verification of every saved file against the source.
    let verifiedBytes = 0, mismatches = 0;
    const byName = new Map(payloads.map(p => [path.basename(p.file), p]));
    for (const d of downloads) {
      const src = byName.get(d.name);
      if (!d.file || !src) { mismatches++; continue; }
      const st = await stat(d.file);
      const sha = await sha256File(d.file);
      if (st.size === src.size && sha === src.sha256) verifiedBytes += st.size; else mismatches++;
    }
    const after = await sampleTree(pid);
    Object.assign(result, {
      ok: mismatches === 0 && verifiedBytes === totalBytes,
      totalBytes, verifiedBytes, mismatches, files: payloads.length,
      saveMs: tSaved - t0,
      mbps: verifiedBytes * 8 / ((tSaved - t0) / 1000) / 1e6,
      handshakeMs: senderInfo.handshakeMs, chunkSize: senderInfo.chunkSize,
      // 0 means the sender never waited for the receiver's recv-ack (recv-caps not seen).
      senderAckWaits: senderInfo.ackWaits,
      cpuSec: after.cpu - idle.cpu, idleRss: idle.rss,
      senderStatus: senderInfo.status.trim(), senderOk: /\bok\b/.test(senderInfo.statusClass),
      receiverStatus: receiverInfo.status.trim(), injected: receiverInfo.injected,
      // A P2P case that ended on the relay means the app fell back to HTTP.
      fellBack: spec.transport === 'p2p' && relayStats.bytesAtStart !== relayStats.bytes,
    });
  } catch (e) {
    result.error = String(e?.message || e);
    result.downloads = downloads.length;
    // Diagnostics only (not used in metrics).
    for (const [k, p] of [['sender', pair.sender], ['receiver', pair.receiver]])
      result[k + 'Diag'] = await p.evaluate(() => ({
        send: document.querySelector('#send-status')?.textContent, recv: document.querySelector('#recv-status')?.textContent,
        ackWaits: window.__ackWaits,
        console: window.__console || []})).catch(err => String(err));
    result.relayWaiting = [...waiting.keys()];
  } finally {
    result.binary = await pair.sender.evaluate(() => window.__binary);
    result.relayBytes = relayStats.bytes - relayStats.bytesAtStart;
    sampling = false; await sampler;
    result.peakRssDelta = peakRss - idle.rss;
    result.pageErrors = pair.errors;
    for (const d of downloads) await d.d.delete().catch(() => {});
    await pair.context.close();
    for (const [k, v] of waiting) { try { v.receiver?.destroy(); v.sender?.res.destroy(); } catch {} waiting.delete(k); }
  }
  return result;
}

const stats = xs => {
  const s = [...xs].sort((a, b) => a - b), n = s.length;
  if (!n) return null;
  const median = n % 2 ? s[(n - 1) / 2] : (s[n / 2 - 1] + s[n / 2]) / 2;
  const mean = s.reduce((a, b) => a + b, 0) / n;
  const sd = Math.sqrt(s.reduce((a, b) => a + (b - mean) ** 2, 0) / Math.max(1, n - 1));
  return {n, median, min: s[0], max: s[n - 1], mean, sd};
};

const report = {
  startedAt: new Date().toISOString(),
  env: {host: `${os.type()} ${os.release()} ${os.arch()}`, cpus: os.cpus().length, cpuModel: os.cpus()[0]?.model,
    memGiB: +(os.totalmem() / 2 ** 30).toFixed(1), node: process.version},
  variants: Object.fromEntries(Object.entries(variants).map(([k, v]) => [k, {ref: v.ref, sha: v.sha}])),
  conditions: 'One headless Chromium, two pages (sender/receiver) in one context; actual app UI; host-only ICE over loopback; local streaming relay; payloads are random bytes; receiver-saved downloads verified by SHA-256; A/B order alternates per sample.',
  samples, cases: {}, raw: [],
};
try {
  browser = await chromium.launch({...(process.env.CHROMIUM_PATH ? {executablePath: process.env.CHROMIUM_PATH} : {}), headless: true});
  report.env.browser = `Chromium ${browser.version()}`;
  for (const caseId of caseIds) {
    const spec = CASES[caseId];
    const payloads = [];
    for (const [i, size] of spec.sizes.entries()) payloads.push(await payloadFile(size, `${caseId}-${i}`));
    for (let s = 0; s < samples; s++) {
      for (const version of s % 2 ? ['B', 'A'] : ['A', 'B']) {
        relayStats.bytesAtStart = relayStats.bytes;
        const r = await runSample(caseId, version, payloads);
        if (spec.maxMessageSize) assert.equal(r.binary.limit, spec.maxMessageSize);
        r.sample = s;
        report.raw.push(r);
        console.log('SAMPLE', JSON.stringify({caseId, version, s, ok: r.ok, mbps: r.mbps?.toFixed(1), saveMs: r.saveMs?.toFixed(0),
          peakRssMiB: (r.peakRssDelta / MiB).toFixed(0), cpuSec: r.cpuSec?.toFixed(1), fellBack: r.fellBack,
          sender: r.senderStatus, receiver: r.receiverStatus, error: r.error}));
      }
    }
    report.cases[caseId] = Object.fromEntries(['A', 'B'].map(v => {
      const rows = report.raw.filter(r => r.caseId === caseId && r.version === v);
      const okRows = rows.filter(r => r.ok);
      return [v, {success: `${okRows.length}/${rows.length}`, senderReportedOk: rows.filter(r => r.senderOk).length,
        fellBack: rows.filter(r => r.fellBack).length,
        senderSkippedAck: rows.filter(r => r.senderAckWaits === 0 || r.senderDiag?.ackWaits === 0).length,
        mbps: stats(okRows.map(r => r.mbps)), saveMs: stats(okRows.map(r => r.saveMs)),
        handshakeMs: stats(okRows.map(r => r.handshakeMs).filter(x => x != null)),
        peakRssMiB: stats(rows.map(r => r.peakRssDelta / MiB)), cpuSec: stats(okRows.map(r => r.cpuSec))}];
    }));
    await writeFile(path.join(output, 'results.json'), JSON.stringify(report, null, 2));
  }
  report.ok = true;
} catch (e) {
  report.ok = false; report.failure = e.stack; process.exitCode = 1; console.error(e);
} finally {
  report.finishedAt = new Date().toISOString();
  await writeFile(path.join(output, 'results.json'), JSON.stringify(report, null, 2));
  const f = (x, d = 1) => x == null ? '—' : x.toFixed(d);
  console.log('\n| case | variant | success | sender ok | fallback | Mbps median (min–max) | save ms median | handshake ms | peak RSS Δ MiB | CPU s |');
  console.log('|---|---|---|---|---|---|---|---|---|---|');
  for (const [id, c] of Object.entries(report.cases)) for (const [v, m] of Object.entries(c))
    console.log(`| ${id} | ${v} ${report.variants[v].sha.slice(0, 7)} | ${m.success} | ${m.senderReportedOk} | ${m.fellBack} | ${f(m.mbps?.median)} (${f(m.mbps?.min)}–${f(m.mbps?.max)}) | ${f(m.saveMs?.median, 0)} | ${f(m.handshakeMs?.median, 0)} | ${f(m.peakRssMiB?.median, 0)} | ${f(m.cpuSec?.median)} |`);
  await browser?.close();
  server.closeAllConnections(); await new Promise(r => server.close(r));
}
