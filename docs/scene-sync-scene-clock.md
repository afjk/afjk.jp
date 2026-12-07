# Scene Sync Scene Clock

Scene time for Loomlet behaviors and playback.

## Overview

Scene Clock complements the per-object runtime clock. In Player UI, choose the
mode based on who should see the same timeline:

| Clock mode | Use it for | What gets shared |
| --- | --- | --- |
| Local Preview | Scrubbing or pausing while editing | Nothing about playback time; scene edits still synchronize. |
| Shared Playback | Watching the same timed scene on multiple devices | The controller's transport operations. Followers calculate time from the room clock. |
| Room Time | A live scene driven by the current room time | The room time reference; pause and seek are not available. |

For a timed cue, preview and seek locally first. Then have the participating
browsers select Shared Playback, let one person take control, and use that
browser to seek, play, or pause. Sharing or restoring the scene does not by
itself turn Local Preview into synchronized playback. See
[Player UI Time Control](./player-ui-time-control.md) and the
[Time Model](./time-model.md) for controller behavior and ObjectAge.

Loomlet graphs can read time state, but cannot modify the transport.

## Time Models

Scene Sync uses **two independent time coordinates**:

### 1. Object Runtime Time (per-object, selection-aware)

Each object has its own `runtime time` based on selection state:

```text
selected/edited object:
  t = 0 (frozen for editing)

normal object:
  t = elapsed time since deselection (or Scene Clock time)
```

Controlled by: `getObjectRuntimeTime(objectId)` in scene.js

Used for: GLB animations, per-object Loomlet behavior evaluation

### 2. Scene Clock (global, host-controllable)

A global time coordinate independent of selection state:

```text
local-preview:
  t = time derived from the current client's local clock

shared-playback:
  t = room time × rate + shared offset (or the paused time)

room-time:
  t = time derived from the room clock; no player pause/seek
```

Used for global behavior control, authoring previews and shared playback.

## API Reference

### Querying Time

```js
getSceneClockTime(now = performance.now())
  → returns current scene time as number (seconds)

getSceneClockDelta(now = performance.now())
  → returns frame delta in seconds
  → 0 when paused

getSceneClockStateForLoomlet(now = performance.now())
  → returns {
      t: number,
      delta: number,
      isPaused: boolean,
      mode: 'local-preview' | 'shared-playback' | 'room-time',
      rate: number,
      hostNow: number (room-time reference),
    }
```

### Controlling Time

```js
resetSceneClock(now = performance.now())
  → resets to t = 0 where transport controls are available

seekSceneClock(t, now = performance.now())
  → jumps to time t (seconds)
  → stays in the current clock mode; Shared Playback can broadcast the seek

pauseSceneClock(now = performance.now())
  → freezes time.t
  → delta becomes 0

resumeSceneClock(now = performance.now())
  → resumes from paused time

setSceneClockMode(mode, now = performance.now())
  → switches mode: 'local-preview' | 'shared-playback' | 'room-time'

followHostClock(now = performance.now())
  → legacy helper that selects 'room-time'
```

## Loomlet Host Inputs

Behaviors can read time state via these read-only host inputs:

```js
inputs['time.t']         // object graph evaluation time
                         // selected object: always 0
                         // normal object: Scene Clock time
inputs['time.delta']     // frame delta for object evaluation
inputs['time.sceneT']    // Scene Clock global time (same as time.t for normal objects)
inputs['time.sceneDelta'] // Scene Clock global delta
inputs['time.isPaused']  // whether Scene Clock is paused
inputs['time.mode']      // 'local-preview' | 'shared-playback' | 'room-time'
inputs['time.rate']      // playback rate multiplier (1.0 = normal)
inputs['time.hostNow'] // room-time reference
```

Inputs are read-only. Behavior graphs cannot modify time controls.

### Note on Delta

- Delta follows the active clock and is zero while paused.

## Example Loomlet Behavior

```json
{
  "nodes": [
    {
      "id": "time-input",
      "type": "hostInput",
      "params": { "key": "time.t" }
    },
    {
      "id": "sine-wave",
      "type": "math.sin",
      "params": { "input": "time-input" }
    },
    {
      "id": "scale-output",
      "type": "math.multiply",
      "params": { "a": "sine-wave", "b": 2 }
    },
    {
      "id": "set-scale",
      "type": "scene.setScale",
      "params": {
        "scale": ["scale-output", 1, 1],
        "target": "my-object"
      }
    }
  ]
}
```

This graph animates `my-object` with a sine wave using `time.t`.

When `my-object` is selected:
- `time.t = 0` → animation freezes at origin
- User can edit the object

When `my-object` is deselected:
- `time.t` advances with Scene Clock
- Animation runs normally

When user pauses Scene Clock:
- `time.t` freezes for all objects
- All time-dependent behaviors pause

## Transport Scope

In Local Preview, play, pause, seek, reset and rate affect only the current
browser. Shared Playback publishes these operations from the controller.
It does not stream the controller's local time frame by frame. Room Time
follows the room reference and disables player transport operations.

### Why read-only for Loomlet?

- Time control belongs to Scene Sync host layer
- Prevents conflicts between Loomlet graphs and host controls
- Preserves deterministic behavior (given fixed host time, same graph produces same output)
- Simplifies replay/undo later

## Debug UI

Scene Clock debug panel (`#scene-clock-panel`) provides manual time control:

- **Time display**: current `t` in seconds
- **Mode badge**: active clock mode
- **Status badge**: 'running' | 'paused'
- **Reset**: jump to t=0
- **Pause/Resume**: toggle pause
- **Follow Host**: switch to Room Time
- **Seek input**: jump to arbitrary time
- **Rate input**: playback speed multiplier

To enable debug panel in developer console:

```js
document.getElementById('scene-clock-panel').removeAttribute('hidden')
```

## Player Shell

Player Shell exposes Local Preview, Shared Playback and Room Time.

- URL: `/scenesync/?shell=player`
- Controls: Play / Pause / Stop / Seek / Rate
- Calls `core.commands.playSceneClock()` / `pauseSceneClock()` / `stopSceneClock()` / `seekSceneClock(t)` / `setSceneClockRate(r)`
- Reads state via `core.getSceneClockState()` (side-effect-free, safe to call every frame)
- GLB animations and Loomlet behaviors follow Scene Clock
- AudioSource full transport sync is future work

## Related Docs

- [Scene Sync Runtime Time Model](./scene-sync-runtime-time-model.md) - per-object time and selection behavior
- [Scene Sync Spec](./scene-sync-spec.md) - overall Scene Sync architecture
- [Loomlet Graph Protocol](./scene-sync-loom-protocol.md) - Loomlet behavior graph format
