// Lets Node's own test runner load the app's TypeScript modules: "@/..." paths, imports without
// an extension, and "server-only" (which only matters in the Next build).
import { existsSync } from "node:fs"
import { registerHooks } from "node:module"
import { fileURLToPath, pathToFileURL } from "node:url"

const src = new URL("../src/", import.meta.url)

registerHooks({
  resolve(specifier, context, next) {
    if (specifier === "server-only") return { url: "data:text/javascript,", shortCircuit: true }
    // The editor's core without React (the React package re-exports it).
    if (specifier === "@tiptap/react") return next("@tiptap/core", context)
    let base = null
    if (specifier.startsWith("@/")) base = new URL(specifier.slice(2), src)
    else if (specifier.startsWith(".") && context.parentURL?.startsWith(src.href)) base = new URL(specifier, context.parentURL)
    if (base && !/\.[cm]?[jt]sx?$|\.json$/.test(base.pathname)) {
      for (const tail of [".ts", "/index.ts"]) {
        const path = fileURLToPath(base) + tail
        if (existsSync(path)) return next(pathToFileURL(path).href, context)
      }
    }
    return next(base ? base.href : specifier, context)
  },
})
