import { UiSchema } from "@effect/ui"
import { Html, HtmlSubscription } from "@effect/ui/html"
import { Schema } from "effect"

// A video player: while `playing`, it reports the playhead on every animation
// frame, and the owner passes the new time back as a prop.
export const PlayerMessage = UiSchema.TaggedEnum({
  ClickedPlay: {},
  TickedFrame: { delta: Schema.Number }
})

export const PlayerEvents = UiSchema.TaggedEnum({
  RequestedToggle: {},
  Advanced: { time: Schema.Number }
})

export const Player = Html.component({
  name: "Player",
  props: Schema.Struct({ playing: Schema.Boolean, time: Schema.Number }),
  model: Schema.Null,
  message: PlayerMessage,
  events: PlayerEvents
}).make({
  init: () => null,
  update: {
    ClickedPlay: ($) => $.emit(PlayerEvents.RequestedToggle()),
    TickedFrame: ($, { delta }) =>
      $.emit(PlayerEvents.Advanced({ time: $.props.time + delta }))
  },
  subscriptions: ({ props }) => [
    props.playing &&
    HtmlSubscription.onAnimationFrame((delta) => PlayerMessage.TickedFrame({ delta }))
  ],
  view: (h) =>
    h.div.children(
      h.button.on("click", PlayerMessage.ClickedPlay()).children(
        h.props.playing ? "Pause" : "Play"
      ),
      h.p.children(`time: ${(h.props.time / 1000).toFixed(1)}s`)
    )
})
