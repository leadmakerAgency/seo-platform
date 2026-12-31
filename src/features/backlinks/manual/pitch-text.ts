/** Tidies an AI email draft and builds the mail link. Pure. */
export type Pitch = { subject: string; body: string }

const plain = (s: string) =>
  s
    // A placeholder that slipped through would be sent as it is.
    .replace(/\[[^\]\n]{1,40}\]/g, "")
    .replace(/[ \t]+\n/g, "\n")
    .replace(/[ \t]{2,}/g, " ")
    .replace(/ +([,.])/g, "$1")
    .trim()

export function cleanPitch(p: Pitch): Pitch {
  return {
    subject: plain(p.subject.replace(/\s+/g, " ").replace(/^subject:\s*/i, "")).slice(0, 200),
    body: plain(p.body.replace(/\r\n/g, "\n")).replace(/\n{3,}/g, "\n\n").slice(0, 4000),
  }
}

/** Opens the draft in the person's own mail program. They read it there and press Send themselves. */
export const mailLink = (email: string, p: Pitch) =>
  `mailto:${encodeURIComponent(email).replace(/%40/g, "@")}?subject=${encodeURIComponent(p.subject)}&body=${encodeURIComponent(p.body)}`
