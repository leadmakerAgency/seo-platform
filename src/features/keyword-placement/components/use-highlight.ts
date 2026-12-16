import { useSyncExternalStore } from "react"

const KEY = "lm-highlight-keywords"
const EVENT = "lm-highlight-keywords"

function subscribe(onChange: () => void) {
  window.addEventListener(EVENT, onChange)
  window.addEventListener("storage", onChange)
  return () => {
    window.removeEventListener(EVENT, onChange)
    window.removeEventListener("storage", onChange)
  }
}

function read() {
  try {
    return window.localStorage.getItem(KEY) !== "off"
  } catch {
    return true
  }
}

/** "Highlight keywords" in the article editor: on by default, remembered in this browser. */
export function useHighlight(): [boolean, (on: boolean) => void] {
  const on = useSyncExternalStore(subscribe, read, () => true)
  return [
    on,
    (next) => {
      try {
        window.localStorage.setItem(KEY, next ? "on" : "off")
      } catch {
        // Private windows: the choice just isn't remembered.
      }
      window.dispatchEvent(new Event(EVENT))
    },
  ]
}
