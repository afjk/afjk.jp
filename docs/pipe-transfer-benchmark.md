# FileTransfer real-browser benchmark (Issue #574)

`scripts/pipe-transfer-bench.mjs` measures end-to-end transfers through the real
pipe app UI, comparing two `app.js` variants under identical conditions.

## What it does

- One headless Chromium, two pages (sender / receiver) in one context. Real
  Send/Receive controls, real `RTCDataChannel` (host-only ICE over loopback).
- `http-*` cases refuse the signaling slots so the app itself falls back to the
  HTTP relay. The relay is a local streaming server with piping-server
  semantics (POST waits for GET and is piped through, no storage).
- Payloads are random bytes generated once per case and reused across variants.
- Every downloaded file saved by the receiver is verified (size + SHA-256)
  against the source. Only verified bytes count toward Mbps.
- A and B variants alternate order each sample (A,B / B,A / ...).
- Fault-injection cases (`*-corrupt`, `*-drop`) modify the 3rd binary
  DataChannel message seen by the receiver app (flip one byte / drop it).
- No production relay, TURN, telemetry or external network is used.

## Metrics

| field | meaning |
|---|---|
| success | samples whose saved downloads all match the source |
| sender ok | samples where the sender UI ended in the success state |
| fallback | P2P samples where payload bytes went through the relay |
| Mbps | verified bytes × 8 / (Send click → last download saved) |
| save ms | Send click → last download saved (includes ~3 s ICE gather) |
| handshake ms | sender `session.handshakeMs` |
| peak RSS Δ | peak RSS of the whole browser process tree minus idle, sampled every 250 ms |
| CPU s | utime+stime of the browser process tree during the sample |

## Constrained SCTP case

Use `BENCH_CASES=p2p-32k,p2p-100m,http-100m` to compare an 8 MiB
transfer with a 32 KiB limit against ordinary P2P and forced HTTP controls.
The sender receives an SDP answer with a reduced max-message-size. The harness
checks the native SCTP limit. Inspect `fellBack` alongside `ok` because an HTTP
recovery can still save a valid download. In each raw row, `binary.max` is
the largest attempted binary message, `binary.bytes` counts bytes accepted
by send(), and `relayBytes` excludes signaling. These counters cannot measure
SCTP retransmissions or confirm delivery of queued bytes. macOS uses ps for
process-tree samples. Short samples may miss RSS peaks and exited processes.

## Run

```bash
PIPE_PLAYWRIGHT_MODULE=file:///opt/node-tools/node_modules/playwright/index.js \
BENCH_A=origin/main BENCH_B=WORKTREE BENCH_SAMPLES=5 \
BENCH_CASES=p2p-empty,p2p-multi,p2p-100m,http-100m,p2p-8m-corrupt,p2p-8m-drop,p2p-1g,http-1g \
BENCH_DATA=/path/to/scratch BENCH_OUTPUT=/path/to/out \
node scripts/pipe-transfer-bench.mjs
```

Raw results of each step are kept in `docs/pipe-bench/`.

## Limits of the initial Linux baseline

Single Linux host (4 vCPU, 15.7 GiB), Chromium only, loopback only. Not
measured here: macOS / Windows / iPhone, Safari / Firefox, real LAN / Internet
/ NAT / TURN paths, low-bandwidth or lossy links, reconnects, 10 GB. Chromium
also caps automatic downloads at 10 without a user prompt, so the multi-file
case uses 10 × 1 MiB.
