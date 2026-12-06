import { UiSchema } from "effect/ui"
import { Html } from "effect/ui/html"
import { Schema } from "effect"
import { Player } from "./Player.ts"

// An editor whose Model holds a document of about `?kb=` KB (300 by default; `repro.mjs` passes 3000).
// Only `time` changes while playing; `document` is the same reference on
// every update.
const KB = Number(new URLSearchParams(location.search).get("kb") ?? 300)
const DOCUMENT = Array.from({ length: KB * 10 }, (_, i) => ({ id: i, text: "x".repeat(80) }))

export const EditorModel = Schema.Struct({
  playing: Schema.Boolean,
  time: Schema.Number,
  document: Schema.Array(Schema.Struct({ id: Schema.Number, text: Schema.String }))
})

export const EditorMessage = UiSchema.TaggedEnum({
  ToggledPlay: {},
  AdvancedPlayer: { time: Schema.Number }
})

export const Editor = Html.component({
  name: "Editor",
  model: EditorModel,
  message: EditorMessage
}).make({
  init: () => ({ playing: false, time: 0, document: DOCUMENT }),
  update: {
    ToggledPlay: ($) => $.evolve({ playing: (playing) => !playing }),
    AdvancedPlayer: ($, { time }) => $.evolve({ time })
  },
  view: (h, model) =>
    h.main.children(
      Player(h, {
        props: { playing: model.playing, time: model.time },
        onEmit: {
          RequestedToggle: () => EditorMessage.ToggledPlay(),
          Advanced: ({ time }) => EditorMessage.AdvancedPlayer({ time })
        }
      }),
      h.p.children(`document: ${model.document.length} rows`)
    )
})
