import type { ReactNode } from "react"

import { StatusTag } from "@/components/common/status"
import { Section } from "@/components/layout/page-header"
import { checkView, type CheckedLink } from "../check-view"
import { POST_TYPE_LABELS, type PostType } from "../constants"
import { MEASURE_META, MEASURES } from "../quality"

/** The VA guide. Labels, goals and check texts come from the code that uses them, so they can't drift apart. */

const STEPS: { title: string; text: ReactNode }[] = [
  {
    title: "Open the client's week",
    text: "Go to Weekly links and pick the client. You see what is planned, who does it and how many links are done.",
  },
  {
    title: "Plan the week if it's empty",
    text: "Press “Plan this week”. It suggests posts on the client's approved sites. Change what doesn't fit, then add them.",
  },
  {
    title: "Open a line and read the site's rules",
    text: "Every line shows the site, its rules and the login. If a rule forbids what is planned, skip the line and tell your manager.",
  },
  {
    title: "Get the text right",
    text: "Write it yourself or press “Suggest a text”. Read every word: it has to be true, useful to the reader, and new for this site.",
  },
  {
    title: "Post it yourself on the site",
    text: "The app never posts for you. Link the words that fit the sentence, to the page the line gives you.",
  },
  {
    title: "Paste the live link and press Done",
    text: "Open your post in a private window first. If you can see it without signing in, copy that address. Write down the minutes it took.",
  },
  {
    title: "Look again later",
    text: "The Link report checks the link by itself, soon after you save it and again later. Look at the ones it asks you to open.",
  },
]

const GOOD: { rule: string; yes: string; no: string }[] = [
  { rule: "The subject fits", yes: "Readers of the site care about what the client sells", no: "A site about everything, or about something else" },
  { rule: "The country fits", yes: "The client's country and language, or truly international", no: "Made for a country the client doesn't serve" },
  { rule: "The site allows it", yes: "Its rules let a business post there", no: "“No promotion”, or posts like yours get removed" },
  { rule: "Everyone can open it", yes: "It opens in a private window", no: "It asks people to sign in first" },
  { rule: "The link can be clicked", yes: "Clicking takes you to the client's website", no: "Only the name, or an address you can't click" },
  { rule: "The site is alive", yes: "Recent posts by real people", no: "Only ads and links, or nothing new for months" },
  { rule: "The text is ours", yes: "New words that help the reader", no: "The same text as on another site" },
]

const TYPES: [PostType, string][] = [
  ["blog_submission", "An original article, published on another site."],
  ["blog_sharing", "A short, new post about one of the client's articles."],
  ["image_sharing", "An image with a description and a link."],
  ["qa_submission", "A useful answer to a real question someone asked."],
  ["community_post", "A post in a group or forum about the client's subject."],
  ["profile_creation", "A company profile. It's made once, so it belongs under One-time."],
]

const seen = (l: Partial<CheckedLink>) =>
  checkView({
    gone: false, pageState: "open", linkState: null, indexable: true, checkedAt: "2026-01-01", checkNote: null, confirmedAt: null, checkFails: 0, ...l,
  })
const CHECKS = [
  seen({ linkState: "followed" }),
  seen({ linkState: "nofollow" }),
  seen({ linkState: "ugc" }),
  seen({ linkState: "text_only" }),
  seen({ linkState: "not_found" }),
  seen({ pageState: "blocked" }),
  seen({ pageState: "gone", checkFails: 2 }),
]

const NEVER = [
  "Buy links, or swap links with other sites.",
  "Post as a made-up customer. You write as the business or as a named person from it.",
  "Copy a whole article to another site. Write a short new version that links to the original.",
  "Promise prices, approvals or health results for insurance, finance and health clients.",
  "Put passwords in notes or messages. Logins are saved with the site.",
  "Post more often than the site's rules allow. A banned account loses all its links.",
]

const th = "px-3 py-2 text-left font-medium"

export function VaGuide() {
  return (
    <div className="flex max-w-4xl flex-col gap-10 text-sm">
      <Section title="Your week, step by step">
        <ol className="flex flex-col divide-y rounded-lg border bg-card">
          {STEPS.map((s, i) => (
            <li key={s.title} className="flex gap-3 px-4 py-3 break-inside-avoid">
              <span className="w-4 shrink-0 font-semibold text-brand tabular-nums" aria-hidden>
                {i + 1}
              </span>
              <span>
                <span className="font-medium">{s.title}</span>
                <span className="block text-muted-foreground">{s.text}</span>
              </span>
            </li>
          ))}
        </ol>
      </Section>

      <Section id="good" className="scroll-mt-16" title="When is a link good?" description="One “bad” is enough to leave the site out.">
        <Table head={["Check", "Good", "Bad"]}>
          {GOOD.map((g) => (
            <tr key={g.rule} className="break-inside-avoid">
              <th scope="row" className={th}>{g.rule}</th>
              <td className="px-3 py-2">{g.yes}</td>
              <td className="px-3 py-2 text-muted-foreground">{g.no}</td>
            </tr>
          ))}
        </Table>
      </Section>

      <Section title="What we aim for" description="Each client's Link report shows these numbers under “How good are these links?”.">
        <Table head={["Measure", "Goal", "What it means"]}>
          {MEASURES.map((m) => (
            <tr key={m} className="break-inside-avoid">
              <th scope="row" className={th}>{MEASURE_META[m].label}</th>
              <td className="px-3 py-2 whitespace-nowrap tabular-nums">{Math.round(MEASURE_META[m].goal * 100)}% or more</td>
              <td className="px-3 py-2 text-muted-foreground">{MEASURE_META[m].means}</td>
            </tr>
          ))}
        </Table>
        <p className="text-muted-foreground">
          A weekly link counts once, when it is live and its address isn&apos;t saved for this client yet. Five good links are
          better than twenty weak ones.
        </p>
      </Section>

      <Section title="What the Check column says">
        <Table head={["It says", "It means"]}>
          {CHECKS.map((c) => (
            <tr key={c.label} className="break-inside-avoid">
              <td className="px-3 py-2 whitespace-nowrap">
                <StatusTag tone={c.tone}>{c.label}</StatusTag>
              </td>
              <td className="px-3 py-2 text-muted-foreground">{c.means}</td>
            </tr>
          ))}
        </Table>
      </Section>

      <Section title="Kinds of posts">
        <Table head={["Kind", "What it is"]}>
          {TYPES.map(([t, text]) => (
            <tr key={t} className="break-inside-avoid">
              <th scope="row" className={th}>{POST_TYPE_LABELS[t]}</th>
              <td className="px-3 py-2 text-muted-foreground">{text}</td>
            </tr>
          ))}
        </Table>
      </Section>

      <Section title="Never do this">
        <ul className="flex list-disc flex-col gap-1.5 pl-5 marker:text-muted-foreground">
          {NEVER.map((n) => (
            <li key={n}>{n}</li>
          ))}
        </ul>
      </Section>
    </div>
  )
}

function Table({ head, children }: { head: string[]; children: ReactNode }) {
  return (
    <div className="overflow-x-auto rounded-lg border bg-card">
      <table className="w-full min-w-[30rem]">
        <thead className="border-b bg-muted text-xs text-muted-foreground">
          <tr>
            {head.map((h) => (
              <th key={h} className={th}>{h}</th>
            ))}
          </tr>
        </thead>
        <tbody className="divide-y align-top">{children}</tbody>
      </table>
    </div>
  )
}
