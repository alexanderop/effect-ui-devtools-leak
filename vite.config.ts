import { DevToolsVite } from "@effect/ui-devtools/node"
import { defineConfig } from "vite"

// DEVTOOLS=0 drops the plugin, for the control run. The DevTools server runs
// on its own port so another app's server on the default 4774 can't take it.
export default defineConfig({
  plugins: process.env.DEVTOOLS === "0" ? [] : [DevToolsVite.plugin({ port: 4775 })],
  server: { strictPort: true }
})
