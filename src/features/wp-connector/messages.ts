/** What the plugin shows the site admin when a code can't be used (from the database's reason). */
export function codeMessage(reason: string | undefined, expected?: string) {
  switch (reason) {
    case "expired":
      return "This code has expired or was tried too many times. Make a new one in LeadMaker (codes last 30 minutes)."
    case "used":
      return "This code was already used. Make a new one in LeadMaker."
    case "link":
      return "Your onboarding link is no longer active. Ask your account manager for a new one."
    case "wrong_site":
      return `This code was made for ${expected || "another website"}. Make a new code for this site's address.`
    case "facts":
      return "The plugin sent incomplete site details. Update the LeadMaker Connector and try again."
    case "unsafe_site":
      return "LeadMaker can only connect to a public https website address."
    case "rate_limited":
      return "Too many tries. Wait 15 minutes and try again."
    default:
      return "That code isn't valid. Copy it again from LeadMaker (it looks like LMC-XXXX-XXXX)."
  }
}
