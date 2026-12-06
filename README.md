# Effect UI DevTools: the page crashes when it updates faster than the DevTools server reads

A minimal reproduction for `@effect/ui` / `@effect/ui-devtools` at
[`9a74c82`](https://github.com/Effect-TS/ui/commit/9a74c82) (main, 2026-12-06).
Also reproduced at `7bff56b`.

## What happens

An app whose Model is large and updates on every animation frame (a video
editor's playhead, here) crashes the tab within about 30 seconds when
`DevToolsVite.plugin()` is on. Without the plugin the same app stays flat at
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

```
DevToolsVite.plugin OFF, 3000 KB Model
10s page 35 MB, /log socket bufferedAmount 0 MB
30s page 30 MB, /log socket bufferedAmount 0 MB
60s page 31 MB, /log socket bufferedAmount 0 MB

DevToolsVite.plugin ON, 3000 KB Model
10s page 1939 MB, /log socket bufferedAmount 529 MB
20s page 2870 MB, /log socket bufferedAmount 1057 MB
30s page crashed (Target crashed)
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

`packages/ui/src/MessageLog.ts`, `socket`:

```ts
const outbox = yield* Queue.unbounded<string>()          // line 2371
// ...
Queue.offerUnsafe(outbox, frame)                          // every entry
// ...
Effect.forever(
  Effect.flatMap(Queue.take(outbox), (frame) => writer.write(frame))
)
```

`writer.write` comes from `Socket.makeWebSocket` in `effect`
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
