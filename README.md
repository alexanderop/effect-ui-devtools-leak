# Effect UI DevTools: the page crashes when it updates faster than the DevTools server reads

A minimal reproduction for `effect@4.2.1` (`effect/ui`) and
`@effect/ui-devtools@4.2.1`. Also reproduced on the archived `Effect-TS/ui`
snapshots `9a74c82` and `7bff56b`.

## What happens

An app whose Model is large and updates on every animation frame (a video
editor's playhead, here) crashes the tab when `DevToolsVite.plugin()` is on:
within about 40 seconds with this repro's 3 MB Model, and after one to two
minutes in a real app with a ~300 KB Model. Without the plugin the same app stays flat at
about 30 MB.

The DevTools log socket (`MessageLog.socket`) sends every entry as soon as it
is encoded, without waiting for the socket to drain. When the page produces
frames faster than the DevTools server reads them, the browser queues the rest:
the socket's `bufferedAmount` grows without limit until the renderer runs out of
memory.

## Run it

Needs Node 22+, pnpm and Google Chrome.

```sh
pnpm install
pnpm repro          # plays for 90 s with the plugin off, then on
```

`KB` sets the Model size (default 3000), `SECONDS` the length of each run:
`KB=300 SECONDS=180 pnpm repro`. `ONLY_ON=1` skips the run without the plugin.
`pnpm dev` serves the app to try by hand: press Play and watch the tab's memory.

## Result

`effect@4.2.1`, `@effect/ui-devtools@4.2.1`, Chrome, macOS:

```
DevToolsVite.plugin OFF, 3000 KB Model
10s page 36 MB, /log socket bufferedAmount 0 MB
20s page 32 MB, /log socket bufferedAmount 0 MB
40s page 31 MB, /log socket bufferedAmount 0 MB

DevToolsVite.plugin ON, 3000 KB Model
10s page 1617 MB, /log socket bufferedAmount 303 MB
20s page 2050 MB, /log socket bufferedAmount 612 MB
30s page 3021 MB, /log socket bufferedAmount 921 MB
40s page 3576 MB, /log socket bufferedAmount 1230 MB
(the tab crashes shortly after)
```

`bufferedAmount` is read from the page's `/log` WebSocket (see `repro.mjs`).

## The app

- `src/Player.ts`: while playing, sends `TickedFrame` on every animation
  frame and emits `Advanced` with the new time.
- `src/Editor.ts`: holds `time` and a large `document` in its Model.
  `AdvancedPlayer` changes only `time`; `document` keeps the same reference.
  The Player gets `time` back as a prop.

So each frame is two `Update` entries and one `PropsChanged`, and each `Update`
of the Editor carries the whole encoded Model.

## Where it comes from

`packages/effect/src/ui/MessageLog.ts`, `socket` (Effect-TS/effect main):

```ts
const queue = yield* Queue.unbounded<string>()
outbox = queue
// every entry:
if (outbox !== undefined) Queue.offerUnsafe(outbox, frame)
// writer loop:
Effect.forever(Effect.flatMap(Queue.take(queue), (frame) => writer.write(frame)))
```

`writer.write` comes from `Socket.makeWebSocket`
(`packages/effect/src/socket/Socket.ts`), which calls `ws.send` and returns at
once; it never looks at `bufferedAmount`. Nothing slows the producer down and
nothing is dropped, so the gap between what the page encodes and what the server
reads stays in the renderer.

Things that don't help:

- A smaller `size` (`DevToolsVite.plugin({ size: 50 })`) still crashes; the
  `replay` buffer isn't what grows.
- Stopping recording of the per-frame message tags (`set_recording` /
  `exclude`): excluded updates are still encoded and sent.
- `maxEntryBytes` would cap the entries, but only `DevToolsHeadless.layer`
  takes it; `DevTools.layer` and `DevToolsVite.plugin` don't.

## Expected

The page's memory stays bounded however fast it updates, for example:

- `MessageLog.socket` waits for `bufferedAmount` to drop below a limit before
  it writes, and while it waits drops or coalesces frames from its outbox
  (the server can be told which seqs were skipped, as it already handles gaps);
- or `maxEntryBytes` is accepted by `DevTools.layer` and `DevToolsVite.plugin`
  as a way out for apps with large Models.

## Notes

- The repro runs its DevTools server on port 4775 so that another app's server
  on the default 4774 doesn't take it. When the port is taken the plugin skips
  the server, nothing is sent, and the bug doesn't show.
- Found in a real app (a video editor with a ~300 KB Model and several updates
  per playback frame) where the tab crashed after one to two minutes of playback.
