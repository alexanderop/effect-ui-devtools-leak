import { BrowserHost } from "@effect/ui/html"
import { Effect, Layer } from "effect"
import { Editor } from "./Editor.ts"

const Main = BrowserHost.mount(Editor, {}, document.getElementById("root")!)

Layer.launch(Main).pipe(Effect.runFork)
