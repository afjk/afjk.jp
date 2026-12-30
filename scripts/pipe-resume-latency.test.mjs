import { createStreamHash, receiveStreamHash, hashPrefix } from '../html/assets/js/pipe/stream-hash.js';
// Protocol regression tests and repeatable synthetic latency benchmark.
// Runs actual app sender/receiver functions with asynchronous in-memory channels.
// No browser, signaling server, production service, or network is used.
import assert from 'node:assert/strict';
import { readFile, writeFile } from 'node:fs/promises';
import { execFileSync } from 'node:child_process';
import { webcrypto } from 'node:crypto';
import vm from 'node:vm';
import { test } from 'node:test';
import { performance } from 'node:perf_hooks';

const source = await readFile(new URL('../html/assets/js/pipe/app.js', import.meta.url), 'utf8');
const baselineRef = process.env.PIPE_BASELINE_REF || '96ff46795f2e396bd51d8f20e80a93d079d560d4';
const baseline = execFileSync('git', ['show', `${baselineRef}:html/assets/js/pipe/app.js`], {
  cwd: new URL('../', import.meta.url), encoding: 'utf8',
});
function definition(code, name) {
  const start = code.search(new RegExp(`^(?:async )?function ${name}\\(`, 'm'));
  assert.notEqual(start, -1, name);
  const tail = code.slice(start);
  return tail.slice(0, tail.search(/^\}/m) + 1);
}
test('negotiated message limits override the adaptive floor without changing browser caps', () => {
  const constants = source.slice(source.indexOf('const MAX_CHUNK_SZ'), source.indexOf('const CHUNK_PROFILE'));
  for (const [profile, cap] of [['safari', 65536], ['firefox', 131072], ['chromium', 262144]]) {
    const ctx = vm.createContext({ CHUNK_PROFILE: profile });
    vm.runInContext(constants, ctx);
    for (const name of ['flowFromChunk', 'resolveChunking', 'shrinkChunk']) {
      vm.runInContext(definition(source, name), ctx);
    }
    for (const limit of [16384, 32768, 65535, 65536, 98304, 524288, Infinity, 0, undefined]) {
      const session = ctx.resolveChunking({ sctp: { maxMessageSize: limit } });
      assert.equal(session.chunkSize, Math.min(limit || cap, cap));
      assert.ok(session.flowLow < session.flowHigh);
      if (limit < 65536 && limit > 0) {
        assert.equal(ctx.shrinkChunk(session), false);
        assert.equal(session.chunkSize, limit);
      }
    }
    assert.equal(ctx.resolveChunking({}).chunkSize, cap);
  }
});

class Channel extends EventTarget {
  readyState = 'open'; bufferedAmount = 0; onmessage = null; onerror = null;
  frames = [];
  constructor(latency = 1, ackDelay = 0) { super(); this.latency = latency; this.ackDelay = ackDelay; }
  send(data) {
    if (this.readyState !== 'open') throw new Error('closed');
    const decoded = typeof data === 'string' ? JSON.parse(data) : null;
    this.frames.push({ at: performance.now(), data: decoded || new Uint8Array(data).slice() });
    const delay = this.latency + (decoded?.t === 'recv-ack' ? this.ackDelay : 0);
    setTimeout(() => {
      if (this.peer.readyState !== 'open') return;
      const e = new Event('message'); e.data = data;
      this.peer.onmessage?.(e); this.peer.dispatchEvent(e);
    }, delay);
  }
  close() { this.readyState = 'closed'; this.dispatchEvent(new Event('close')); }
}
function runtime(code, dc, kind, peerAcks = true) {
  const pc = { connectionState: 'connected', close() { this.connectionState = 'closed'; dc.close(); } };
  const session = { dc, pc, ac: new AbortController(), peerAcks, chunkSize: 1024, flowHigh: 8192, flowLow: 4096 };
  const context = vm.createContext({
    createStreamHash, receiveStreamHash, hashPrefix, Blob, File, Uint8Array, ArrayBuffer, TextEncoder, crypto: webcrypto, performance, console,
    setTimeout, clearTimeout,
    initSendRtcSession: async () => session, initRecvRtcSession: async () => session,
    disposeRtcSession: (_s, opts) => { session.disposed = opts; },
    _recvAC: null, RECV_INACTIVITY: 1000, RECV_FOLD_BYTES: 2048, HASH_MAX_BYTES: 1048576,
    ACK_TIMEOUT: 1000, FLOW_STALL_MS: 200, CHUNK_PROFILE: 'test',
    makeProgressThrottle: () => fn => fn(), shrinkChunk: () => false,
    waitForBufferDrain: async () => {}, reportTransfer: () => {}, fmt: String,
    t: () => (...args) => args.join(' '),
  });
  for (const name of ['hashBlob', 'maybeHashBlob', 'sendDoneFrame', 'waitForAck', 'trySendWebRTCFiles', 'tryRecvWebRTC']) {
    vm.runInContext(definition(code, name), context);
  }
  return { context, session, dc, kind };
}
function pair(senderCode = source, receiverCode = source, options = {}) {
  const sdc = new Channel(options.latency ?? 1), rdc = new Channel(options.latency ?? 1, options.ackDelay ?? 0);
  sdc.peer = rdc; rdc.peer = sdc;
  return { sender: runtime(senderCode, sdc, 'send', options.peerAcks ?? true), receiver: runtime(receiverCode, rdc, 'recv') };
}
const sleep = ms => new Promise(resolve => setTimeout(resolve, ms));
const payloads = sizes => sizes.map((size, i) => Uint8Array.from({length: size}, (_, n) => (n * 31 + i) % 256));
async function transfer(senderCode, receiverCode, sizes, options = {}) {
  const { sender, receiver } = pair(senderCode, receiverCode, options);
  const bytes = payloads(sizes);
  const received = [], done = [];
  const recv = receiver.context.tryRecvWebRTC('synthetic', () => {}, (_m, blob, name) => received.push({blob, name}), () => {});
  let completeAt = null;
  const started = performance.now();
  const send = sender.context.trySendWebRTCFiles(bytes.map((data, i) => ({file: new File([data], `file-${i}.bin`), path: 'synthetic'})),
    () => {}, i => done.push(i), () => {completeAt = performance.now();}, () => {});
  const [sendOk, recvOk] = await Promise.all([send, recv]);
  assert.equal(sendOk, true); assert.equal(recvOk, true);
  assert.equal(received.length, sizes.length); assert.equal(done.length, sizes.length);
  for (let i = 0; i < sizes.length; i++) {
    assert.equal(received[i].name, `file-${i}.bin`);
    assert.deepEqual(new Uint8Array(await received[i].blob.arrayBuffer()), bytes[i]);
  }
  const frames = sender.dc.frames;
  const waits = frames.flatMap((frame, index) => frame.data.t === 'meta'
    ? [frames[index + 1].at - frame.at] : []);
  return { totalMs: completeAt - started, fileWaitMs: waits, bytes: sizes.reduce((a,b) => a+b,0), sender, receiver };
}

// #574 step 1 adds recv-nack handling (receiver rejected data); strip those lines.
const withoutNack = code => code.split('\n').filter(l => !/peerNack|recv-nack/.test(l)).join('\n');
test('transport core and final ACK remain unchanged apart from file-start observer and recv-nack', () => {
  const sender = withoutNack(definition(source, 'trySendWebRTCFiles'))
    .replace('      const streamHash = total > HASH_MAX_BYTES ? await createStreamHash() : null;\n', '')
    .replace(', streamSha256: streamHash ? true : undefined', '')
    .replace('      if (streamHash && resumeOffset) await hashPrefix(streamHash, file, resumeOffset);\n', '')
    .replace('        streamHash?.update(new Uint8Array(buf));\n', '')
    .replace('sendDoneFrame(dc, file, streamHash)', 'sendDoneFrame(dc, file)')
    .replace(', onFileStart)', ')')
    .replace("      if (typeof onFileStart === 'function') onFileStart(i, resumeOffset, total);\n\n", '');
  assert.equal(sender, definition(baseline, 'trySendWebRTCFiles'));
  assert.equal(withoutNack(definition(source, 'waitForAck')), definition(baseline, 'waitForAck'));
  const legacyDone = definition(source, 'sendDoneFrame').split('  const fileHash =')[1];
  assert.equal(legacyDone, definition(baseline, 'sendDoneFrame').split('  const fileHash =')[1]);
});
for (const [name, senderCode, receiverCode] of [
  ['new/new', source, source], ['old/new', baseline, source],
  ['new/old', source, baseline], ['old/old', baseline, baseline],
]) {
  test(`${name}: single and multiple files arrive byte-for-byte, including empty file`, async () => {
    for (const sizes of [[4096], [0], [23, 0, 8193]]) {
      const result = await transfer(senderCode, receiverCode, sizes);
      if (receiverCode === baseline) assert.ok(result.fileWaitMs.every(ms => ms >= 450));
      else assert.ok(result.fileWaitMs.every(ms => ms < 450));
    }
  });
}
test('file-start observers reset meters with actual resumed offsets, including empty files', async () => {
  const {sender,receiver}=pair();const sendStarts=[],recvStarts=[];
  const recv=receiver.context.tryRecvWebRTC('synthetic',()=>{},()=>{},()=>{},(...args)=>recvStarts.push(args));
  const send=sender.context.trySendWebRTCFiles([0,1024].map((size,i)=>({file:new File([new Uint8Array(size)],`file-${i}`),path:'synthetic'})),()=>{},()=>{},()=>{},()=>{},(...args)=>sendStarts.push(args));
  assert.deepEqual(await Promise.all([send,recv]),[true,true]);
  assert.deepEqual(sendStarts,[[0,0,0],[1,0,1024]]);assert.deepEqual(recvStarts,sendStarts);
});
test('completion timing includes delayed final ACK', async () => {
  const r = await transfer(source, source, [4096, 4096], { ackDelay: 40 });
  const last = r.sender.dc.frames.findLast(f => f.data.t === 'all-done');
  const start = r.sender.dc.frames[0].at;
  assert.ok(r.totalMs - (last.at - start) >= 35);
});
test('receiver preserves matching partial bytes and resets different files', async () => {
  for (const same of [true, false]) {
    const {sender, receiver} = pair();
    const received = [], starts = [];
    const recv = receiver.context.tryRecvWebRTC('synthetic', () => {}, (_m,b) => received.push(b), () => {}, (_i,offset) => starts.push(offset));
    await sleep(0);
    const meta = {t:'meta', name:'partial.bin', index:0, count:2, size:4, resumable:true};
    sender.dc.send(JSON.stringify(meta)); sender.dc.send(new Uint8Array([1,2]).buffer);
    // A different file is declared with the size actually sent (2 bytes).
    sender.dc.send(JSON.stringify({...meta, name: same ? meta.name : 'different.bin', size: same ? 4 : 2}));
    await sleep(10);
    assert.deepEqual(receiver.dc.frames.filter(f => f.data.t === 'resume').map(f => f.data.offset), [0, same ? 2 : 0]);
    assert.deepEqual(starts,[0,same ? 2 : 0]);
    sender.dc.send(new Uint8Array([3,4]).buffer);
    sender.dc.send(JSON.stringify({t:'done'})); sender.dc.send(JSON.stringify({t:'all-done'}));
    assert.equal(await recv, true);
    assert.deepEqual(new Uint8Array(await received[0].arrayBuffer()), new Uint8Array(same ? [1,2,3,4] : [3,4]));
  }
});
test('non-resumable legacy metadata does not get unsolicited resume frame', async () => {
  const {sender, receiver} = pair();
  const recv = receiver.context.tryRecvWebRTC('synthetic', () => {}, () => {}, () => {});
  await sleep(0);
  sender.dc.send(JSON.stringify({t:'meta', name:'legacy.bin', size:0, count:1}));
  sender.dc.send(JSON.stringify({t:'done'}));
  assert.equal(await recv, true);
  assert.equal(receiver.dc.frames.some(f => f.data.t === 'resume'), false);
});
test('cancel during resume wait does not report completion (new and silent old receiver)', async () => {
  for (const receiverCode of [source, baseline]) {
    for (const size of [0, 4096]) {
      const {sender,receiver} = pair(source, receiverCode, {latency: 20});
      let completed = false;
      const recv = receiver.context.tryRecvWebRTC('synthetic', () => {}, () => {}, () => {});
      const send = sender.context.trySendWebRTCFiles([{file:new File([new Uint8Array(size)], 'cancel.bin'), path:'synthetic'}],
        () => {}, () => {}, () => {completed=true}, () => {});
      await sleep(5); sender.session.pc.close();
      assert.equal(await send, false); assert.equal(completed, false);
      assert.equal(await recv, false);
    }
  }
});

test('benchmark baseline versus patched receiver (synthetic transport, five samples)', async () => {
  const report = { baselineRef, conditions: 'Node.js actual app functions; 1 ms scheduled one-way in-memory channel; no browser/network/signaling; total includes receiver final ACK; 5 alternating samples; 4 KiB/file', samples: {} };
  for (const count of [1,5]) {
    report.samples[count] = {baseline:[], patched:[]};
    for (let n=0;n<5;n++) {
      for (const [label,code] of [['baseline',baseline], ['patched',source]]) {
        const {totalMs,fileWaitMs,bytes} = await transfer(source, code, Array(count).fill(4096));
        report.samples[count][label].push({totalMs,fileWaitMs,bytes});
      }
    }
    const median = a => [...a].sort((a,b)=>a-b)[Math.floor(a.length/2)];
    const row = report.samples[count];
    row.summary = {baselineMedianMs:median(row.baseline.map(r=>r.totalMs)),patchedMedianMs:median(row.patched.map(r=>r.totalMs))};
    console.log(`${count} files: baseline median ${row.summary.baselineMedianMs.toFixed(1)} ms, patched ${row.summary.patchedMedianMs.toFixed(1)} ms`);
  }
  if (process.env.PIPE_BENCH_OUTPUT) await writeFile(process.env.PIPE_BENCH_OUTPUT, JSON.stringify(report,null,2)+'\n');
});

// #574 step 1: the receiver must verify size and SHA-256 before saving or acking.
for (const [label, mutate] of [
  ['truncated (size mismatch)', frames => frames.filter((f, i) => i !== 2)],
  ['corrupted (sha256 mismatch)', frames => frames.map((f, i) => {
    if (i !== 2) return f; const c = new Uint8Array(f).slice(); c[0] ^= 0xff; return c.buffer; })],
]) test(`receiver rejects ${label} data with recv-nack and sender does not report success`, async () => {
  const {sender, receiver} = pair();
  // Intercept binary frames sender→receiver and apply the fault.
  const binary = [];
  const origSend = sender.dc.send.bind(sender.dc);
  let held = null;
  sender.dc.send = data => {
    if (typeof data !== 'string') { binary.push(data instanceof ArrayBuffer ? data : new Uint8Array(data).slice().buffer); return; }
    const m = JSON.parse(data);
    if (m.t === 'done') { for (const b of mutate(binary)) origSend(b); binary.length = 0; }
    return origSend(data);
  };
  const received = [];
  const recv = receiver.context.tryRecvWebRTC('synthetic', () => {}, (_m, b) => received.push(b), () => {});
  const bytes = payloads([8192])[0];
  let allDone = false;
  const send = sender.context.trySendWebRTCFiles([{file: new File([bytes], 'f.bin'), path: 'synthetic'}],
    () => {}, () => {}, () => { allDone = true; }, () => {});
  const [sendOk, recvOk] = await Promise.all([send, recv]);
  assert.equal(recvOk, false); assert.equal(sendOk, false); assert.equal(allDone, false);
  assert.equal(received.length, 0, 'bad data must not be delivered');
  assert.ok(receiver.dc.frames.some(f => f.data.t === 'recv-nack'));
  assert.ok(!receiver.dc.frames.some(f => f.data.t === 'recv-ack'));
});

// Lower the test threshold in runtime() to exercise streaming with small fixtures.
test('large and small frames stay distinct across multi-file and legacy peers', async () => {
  const size = 1048577;
  for (const [send, recv] of [[source, source], [source, baseline], [baseline, source]]) {
    const {sender} = await transfer(send, recv, [size, 256]);
    const frames = sender.dc.frames.map(f => f.data).filter(f => f.t === 'done');
    assert.equal(frames[0].sha256, undefined);
    const expected = await webcrypto.subtle.digest('SHA-256', payloads([size])[0]);
    assert.equal(frames[0].streamSha256, send === source ? Buffer.from(expected).toString('hex') : undefined);
    assert.ok(frames[1].sha256);
    assert.equal(frames[1].streamSha256, undefined);
  }
});

test('streaming digest includes resumed prefix and rejects mismatched or missing digest', async () => {
  const bytes = payloads([1048579])[0];
  const expected = Buffer.from(await webcrypto.subtle.digest('SHA-256', bytes)).toString('hex');
  const h = await createStreamHash();
  await hashPrefix(h, new Blob([bytes]), bytes.length - 1);
  h.update(bytes.subarray(-1));
  assert.equal(h.digest('hex'), expected);
  for (const digest of [expected, undefined, '0'.repeat(64)]) {
    const rx = receiveStreamHash();
    rx.update(bytes.buffer);
    assert.equal(await rx.matches(digest), digest === expected);
  }
  const unavailable = receiveStreamHash(async () => { throw Error('unavailable'); });
  assert.equal(await unavailable.matches(expected), false);
});

// Check the real receiver's save/ACK decision with a fixed in-memory record.
test('an unverified large record cannot be delivered or acknowledged', async () => {
  for (const expected of [undefined, '0'.repeat(64)]) {
    const {receiver, sender} = pair();
    const deliveries = [];
    const result = receiver.context.tryRecvWebRTC('fixture', () => {}, (...v) => deliveries.push(v), () => {});
    const bytes = new Uint8Array(1048577);
    sender.dc.send(JSON.stringify({t:'meta', size:bytes.length, name:'fixture', streamSha256:true}));
    sender.dc.send(bytes.buffer);
    sender.dc.send(JSON.stringify({t:'done', streamSha256:expected}));
    assert.equal(await result, false);
    assert.equal(deliveries.length, 0);
    assert.ok(receiver.dc.frames.some(f => f.data.t === 'recv-nack' && f.data.reason === 'sha256'));
    assert.ok(!receiver.dc.frames.some(f => f.data.t === 'recv-ack'));
  }
});
