// Plays the Editor for 90 s with and without DevToolsVite.plugin and prints the
// page's JS heap and the DevTools log socket's bufferedAmount every 10 s,
// without forcing a GC. Needs Google Chrome installed.
import { chromium } from "playwright-core"
import { createServer } from "vite"

const SECONDS = Number(process.env.SECONDS ?? 90)
const KB = Number(process.env.KB ?? 3000)

const run = async (devtools) => {
  process.env.DEVTOOLS = devtools ? "1" : "0"
  const port = devtools ? 5312 : 5311
  const server = await createServer({ logLevel: "error", server: { port } })
  await server.listen()
  const browser = await chromium.launch({
    channel: "chrome",
    args: ["--enable-precise-memory-info"]
  })
  const page = await browser.newPage()
  let crashed = false
  page.on("crash", () => { crashed = true })
  // Track the DevTools log socket, to read how much the page has queued on it.
  await page.addInitScript(() => {
    const send = WebSocket.prototype.send
    WebSocket.prototype.send = function (data) {
      if (this.url.endsWith("/log")) globalThis.__logSocket = this
      return send.call(this, data)
    }
  })
  await page.goto(`http://localhost:${port}/?kb=${KB}`)
  await page.getByRole("button", { name: "Play" }).click()
  const heap = () =>
    crashed ? Promise.resolve("page crashed") : Promise.race([
      page.evaluate(() => {
        const heap = Math.round(performance.memory.usedJSHeapSize / 1e6)
        const queued = Math.round((globalThis.__logSocket?.bufferedAmount ?? 0) / 1e6)
        return `${heap} MB, /log socket bufferedAmount ${queued} MB`
      }),
      new Promise((resolve) => setTimeout(() => resolve("page not responding"), 5_000))
    ]).catch((error) => `page crashed (${error.message.split("\n")[0]})`)
  const rows = [`0s ${await heap()}`]
  for (let t = 10; t <= SECONDS; t += 10) {
    await new Promise((resolve) => setTimeout(resolve, 10_000))
    const row = `${t}s page ${await heap()}, server ${Math.round(process.memoryUsage().rss / 1e6)} MB`
    rows.push(row)
    console.log(`  ${devtools ? "ON " : "OFF"} ${row}`)
    if (row.includes("not responding") || row.includes("crashed")) break
  }
  await browser.close().catch(() => {})
  await server.close()
  console.log(`\nDevToolsVite.plugin ${devtools ? "ON" : "OFF"}, ${KB} KB Model `)
  console.log(rows.join("\n"))
}

if (process.env.ONLY_ON !== "1") await run(false)
await run(true)
process.exit(0)
