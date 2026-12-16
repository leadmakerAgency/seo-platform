import type { Metadata } from "next"

import { LeadMakerMark } from "@/components/brand/leadmaker-mark"

/**
 * GET /bot — who LeadMakerBot is (public, no sign-in; also served on the onboarding host). The
 * reader names this page in its user agent (features/keyword-placement/fetch.ts). Read by clients'
 * developers, so it says LeadMaker, never Shockwave.
 */
export const metadata: Metadata = {
  title: { absolute: "LeadMakerBot" },
  description: "What LeadMakerBot reads, how often, and how to allow or block it.",
  referrer: "no-referrer",
}

const FACTS: { title: string; text: string }[] = [
  {
    title: "What it does",
    text: "LeadMakerBot reads the public pages of our clients' own websites, to check which search keywords each page covers. It only visits websites of businesses that work with LeadMaker.",
  },
  {
    title: "How it behaves",
    text: "It asks for one page a second at most, about once a week, and skips pages that haven't changed. It never signs in, fills in forms or changes anything, and it doesn't follow links to other websites.",
  },
  {
    title: "What it keeps",
    text: "The page's title, description, headings and text. It is used only for the SEO work on that website.",
  },
]

export default function BotPage() {
  return (
    <div className="min-h-svh bg-background">
      <header className="border-b bg-card">
        <div className="mx-auto flex h-14 w-full max-w-[720px] items-center px-4">
          <LeadMakerMark />
        </div>
      </header>
      <main className="mx-auto flex w-full max-w-[720px] flex-col gap-8 px-4 pt-8 pb-20 text-[15px] leading-6 text-muted-foreground sm:pt-10">
        <div className="flex flex-col gap-3">
          <h1 className="font-heading text-2xl font-semibold tracking-tight text-foreground">LeadMakerBot</h1>
          <p>You probably found this page through your website&apos;s visitor log. Here is who we are.</p>
        </div>
        {FACTS.map((f) => (
          <section key={f.title} className="flex flex-col gap-2">
            <h2 className="font-heading text-lg font-semibold tracking-tight text-foreground">{f.title}</h2>
            <p>{f.text}</p>
          </section>
        ))}
        <section className="flex flex-col gap-2">
          <h2 className="font-heading text-lg font-semibold tracking-tight text-foreground">Allow or block it</h2>
          <p>
            If a firewall stops it, allow visitors whose user agent contains <Code>LeadMakerBot</Code>. To keep it out of
            part of a website, add this to <Code>robots.txt</Code>; it follows those rules:
          </p>
          <pre className="overflow-x-auto rounded-md border bg-card p-3 font-mono text-[13px] text-foreground">
            {"User-agent: LeadMakerBot\nDisallow: /private/"}
          </pre>
        </section>
      </main>
    </div>
  )
}

function Code({ children }: { children: React.ReactNode }) {
  return <code className="rounded-sm bg-muted px-1 py-0.5 font-mono text-[13px] text-foreground">{children}</code>
}
