import type { Metadata } from "next"

import { LeadMakerMark } from "@/components/brand/leadmaker-mark"

/**
 * GET /connector — the client help page for the LeadMaker Connector plugin (public, no sign-in).
 * The plugin links here from its settings page, WordPress's "View details" window and its
 * Plugin URI; the onboarding page links here too. Wording matches the plugin's own screens
 * (wordpress-plugin/leadmaker-connector/includes/class-admin.php) and the onboarding steps
 * (features/onboarding/components/wizard/wp-connector-access.tsx): change them together.
 * Clients hired LeadMaker, so this page never says Shockwave. docs/plans/wp-connector/12-rollout.md
 */
export const metadata: Metadata = {
  title: { absolute: "LeadMaker Connector: help" },
  description:
    "Install the LeadMaker Connector WordPress plugin, see what LeadMaker can change, and allow it through a firewall.",
  referrer: "no-referrer",
}

const SCOPES: { name: string; what: string }[] = [
  {
    name: "Read your pages and posts",
    what: "Titles, addresses, text and SEO settings, so we can check them for problems. Nothing is changed.",
  },
  {
    name: "Update SEO titles and meta descriptions",
    what: "Works with Yoast SEO, Rank Math, All in One SEO, SEOPress and The SEO Framework, or on its own.",
  },
  {
    name: "Publish blog articles",
    what: "Create and update blog posts with their images, categories and SEO settings. Pages are never changed.",
  },
  {
    name: "Manage redirects",
    what: "Send visitors from old addresses to new ones, so links keep working. With the Redirection plugin, they show in its “LeadMaker” group.",
  },
  {
    name: "Add business details for search engines",
    what: "Your business name, address and opening hours as structured data (LocalBusiness schema). Switching this off also removes it from your pages.",
  },
]

const ADDRESSES = [
  "/wp-json/lmc/v1/rpc",
  "/?rest_route=/lmc/v1/rpc",
  "/wp-admin/admin-ajax.php?action=lmc_rpc",
]

const CLOUDFLARE_EXPRESSION = `(http.request.uri.path eq "/wp-json/lmc/v1/rpc"
  or any(http.request.uri.args["rest_route"][*] eq "/lmc/v1/rpc")
  or (http.request.uri.path eq "/wp-admin/admin-ajax.php"
      and any(http.request.uri.args["action"][*] eq "lmc_rpc")))
and len(http.request.headers["x-lmc-connection"]) > 0`

function Section({ id, title, children }: { id: string; title: string; children: React.ReactNode }) {
  return (
    <section id={id} className="scroll-mt-6 flex flex-col gap-3">
      <h2 className="font-heading text-lg font-semibold tracking-tight">{title}</h2>
      {children}
    </section>
  )
}

function Sub({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <div className="flex flex-col gap-2 pt-2">
      <h3 className="font-heading text-[15px] font-semibold">{title}</h3>
      {children}
    </div>
  )
}

function B({ children }: { children: React.ReactNode }) {
  return <strong className="font-medium text-foreground">{children}</strong>
}

function Code({ children }: { children: React.ReactNode }) {
  return (
    <code className="rounded-sm bg-muted px-1 py-0.5 font-mono text-[13px] text-foreground">
      {children}
    </code>
  )
}

export default function ConnectorHelpPage() {
  return (
    <div className="min-h-svh bg-background">
      <header className="border-b bg-card">
        <div className="mx-auto flex h-14 w-full max-w-[720px] items-center px-4">
          <LeadMakerMark />
        </div>
      </header>

      <main className="mx-auto flex w-full max-w-[720px] flex-col gap-10 px-4 pt-8 pb-20 text-[15px] leading-6 text-muted-foreground sm:pt-10">
        <div className="flex flex-col gap-3">
          <h1 className="font-heading text-2xl font-semibold tracking-tight text-foreground">
            The LeadMaker Connector
          </h1>
          <p>
            The LeadMaker Connector is a small WordPress plugin that lets LeadMaker work on your
            website&apos;s SEO and publish your blog articles, without you sharing a password or
            adding us as a user.
          </p>
          <ul className="flex list-disc flex-col gap-1 pl-5">
            <li>
              <B>Two minutes to install.</B> Upload, activate, approve.
            </li>
            <li>
              <B>You stay in control.</B> Choose what LeadMaker can do, see every change, and
              disconnect in one click.
            </li>
            <li>
              <B>Safe.</B> Every request from LeadMaker is signed and checked by the plugin.
              Updates are signed too, and your site refuses any update we didn&apos;t sign.
            </li>
          </ul>
          <nav aria-label="On this page" className="rounded-lg border bg-card p-4">
            <p className="text-[13px] font-medium text-foreground">On this page</p>
            <ul className="mt-1 flex flex-col gap-0.5 text-[14px]">
              <li>
                <a className="text-brand hover:underline" href="#install">
                  Install the LeadMaker Connector
                </a>
              </li>
              <li>
                <a className="text-brand hover:underline" href="#what-we-can-change">
                  What can LeadMaker change?
                </a>
              </li>
              <li>
                <a className="text-brand hover:underline" href="#firewall">
                  My firewall blocks LeadMaker
                </a>
              </li>
            </ul>
          </nav>
        </div>

        <Section id="install" title="Install the LeadMaker Connector">
          <p>
            <B>You need</B> a WordPress administrator login, WordPress 6.0 or newer and PHP 7.4
            or newer (almost every host today).
          </p>
          <ol className="flex list-decimal flex-col gap-3 pl-5">
            <li>
              <B>Download the plugin.</B> Use the <B>Download</B> button on your LeadMaker
              onboarding page, or the link your account manager sent you. You get{" "}
              <Code>leadmaker-connector.zip</Code>. Keep it as a .zip: you don&apos;t need to
              open it.
            </li>
            <li>
              <B>Install it.</B> In your WordPress dashboard go to{" "}
              <B>Plugins → Add New Plugin → Upload Plugin</B>, choose the file, click{" "}
              <B>Install Now</B>, then <B>Activate Plugin</B>.
            </li>
            <li>
              <B>Connect your site.</B> On your onboarding page, enter your website address and
              click <B>Connect my WordPress</B>. Your WordPress opens (log in if it asks) and asks
              “Connect this site to LeadMaker for <em>your business</em>?”. Check the code matches
              the one on your onboarding page, then click <B>Approve</B>.
              <p className="mt-2">
                No onboarding page? In WordPress, open <B>LeadMaker</B> in the left menu and paste
                the connection code your account manager gave you (it looks like{" "}
                <Code>LMC-XXXX-XXXX</Code>). Codes work for 30 minutes; ask for a new one if yours
                has expired.
              </p>
            </li>
          </ol>
          <p>
            That&apos;s it. The <B>LeadMaker</B> page in your dashboard now says “This site is
            connected to LeadMaker”.
          </p>
          <Sub title="Good to know">
            <ul className="flex list-disc flex-col gap-2 pl-5">
              <li>
                <B>Updates</B> show up in <B>Dashboard → Updates</B> like any other plugin&apos;s.
                You can switch on automatic updates for it on the Plugins page.
              </li>
              <li>
                <B>WordPress.com:</B> the Personal and Premium plans don&apos;t allow uploading
                plugins. On those plans, invite us as a user instead (your account manager will
                explain), or move to a plan that allows plugins.
              </li>
              <li>
                <B>Multisite networks:</B> the plugin can be activated for the whole network, but
                each site is connected on its own. Repeat step 3 on every site you want us to work
                on.
              </li>
              <li>
                <B>Page builders</B> (Elementor, Divi, Beaver Builder, WPBakery, Bricks…): the
                Connector works with them. We change SEO settings and blog posts only; your
                designed pages are never edited.
              </li>
            </ul>
          </Sub>
        </Section>

        <Section id="what-we-can-change" title="What can LeadMaker change?">
          <p>
            Open <B>LeadMaker</B> in your WordPress menu. Under <B>What LeadMaker can do</B> you
            can switch off anything you don&apos;t want:
          </p>
          <div className="overflow-hidden rounded-lg border bg-card">
            <dl className="divide-y">
              {SCOPES.map((s) => (
                <div key={s.name} className="flex flex-col gap-0.5 px-4 py-3 sm:flex-row sm:gap-4">
                  <dt className="shrink-0 font-medium text-foreground sm:w-56">{s.name}</dt>
                  <dd className="text-[14px] leading-5">{s.what}</dd>
                </div>
              ))}
            </dl>
          </div>
          <p>
            When something is switched off, the plugin refuses it and LeadMaker sees that
            it&apos;s off. Switch it back on whenever you like.
          </p>
          <Sub title="What LeadMaker never does">
            <ul className="flex list-disc flex-col gap-1 pl-5">
              <li>
                See or change passwords, user accounts, other plugins, your theme, or your
                site&apos;s settings.
              </li>
              <li>Edit your pages&apos; design or text (pages built with a page builder included).</li>
              <li>Read anything about your visitors or customers.</li>
              <li>Run code on your site. The plugin only does the jobs listed above.</li>
            </ul>
          </Sub>
          <Sub title="The activity log">
            <p>
              Every change LeadMaker makes is listed at the bottom of the LeadMaker page: when,
              which WordPress user it ran as, and what changed, with the value before and after.
              Changes run as the administrator who approved the connection, so WordPress keeps its
              usual revisions of your posts.
            </p>
          </Sub>
          <Sub title="Disconnecting">
            <p>
              Click <B>Disconnect</B> on the LeadMaker page. From that moment LeadMaker can&apos;t
              read or change anything, and we&apos;re told the site was disconnected. Deactivating
              the plugin stops everything too; deleting it removes all its settings and its log.
            </p>
          </Sub>
          <Sub title="Privacy">
            <p>
              Nothing about your site is sent until you connect (before that, the plugin only asks
              LeadMaker whether there&apos;s a new version of itself). Once connected, it shares
              your pages, posts, SEO settings and basic facts (WordPress, PHP and plugin versions,
              the SEO plugin you use). It never shares visitor data, user email addresses or
              passwords.
            </p>
          </Sub>
        </Section>

        <Section id="firewall" title="My firewall blocks LeadMaker">
          <p>
            Some security plugins and firewalls block requests they don&apos;t recognise. If your
            account manager says LeadMaker can&apos;t reach your site, allow LeadMaker&apos;s
            requests as below. They are always signed and always go to one of these three
            addresses on your site:
          </p>
          <ul className="flex flex-col gap-1 pl-5">
            {ADDRESSES.map((a) => (
              <li key={a}>
                <Code>{a}</Code>
              </li>
            ))}
          </ul>
          <p>
            Every request carries an <Code>X-LMC-Connection</Code> header. LeadMaker tries the
            three addresses in that order, so allowing one of them is enough; the first is best. If
            WordPress lives in a folder (for example <Code>example.com/blog/</Code>), put the
            folder in front: <Code>/blog/wp-json/lmc/v1/rpc</Code>.
          </p>

          <Sub title="Wordfence">
            <p>With its standard settings Wordfence lets LeadMaker through. If it blocked us:</p>
            <ol className="flex list-decimal flex-col gap-1 pl-5">
              <li>
                Go to <B>Wordfence → Tools → Live Traffic</B> and filter on{" "}
                <B>Blocked by Firewall</B>.
              </li>
              <li>
                Open the blocked request to <Code>lmc/v1/rpc</Code> or <Code>action=lmc_rpc</Code>{" "}
                and click <B>Add Param to Firewall Allowlist</B>.
              </li>
            </ol>
            <p>
              If that button isn&apos;t there: in <B>Wordfence → Firewall → All Firewall Options</B>,
              set the <B>Web Application Firewall Status</B> to <B>Learning Mode</B>, ask your
              account manager to check the connection again, then set it back to{" "}
              <B>Enabled and Protecting</B>. Wordfence remembers our requests as safe. Don&apos;t
              leave Learning Mode on.
            </p>
          </Sub>

          <Sub title="Cloudflare">
            <p>Add a custom rule that lets LeadMaker&apos;s requests skip the firewall:</p>
            <ol className="flex list-decimal flex-col gap-2 pl-5">
              <li>
                In Cloudflare, open your site, then <B>Security → Security rules</B> (older
                dashboards: <B>Security → WAF → Custom rules</B>) and create a <B>custom rule</B>.
              </li>
              <li>
                Name it “LeadMaker Connector”, click <B>Edit expression</B>, and paste:
                <pre className="mt-2 overflow-x-auto rounded-lg border bg-card p-3 font-mono text-[12.5px] leading-5 text-foreground">
                  {CLOUDFLARE_EXPRESSION}
                </pre>
              </li>
              <li>
                Under <B>Then take action</B> choose <B>Skip</B> and tick{" "}
                <B>All remaining custom rules</B>. Under <B>More components to skip</B>, also tick{" "}
                <B>All managed rules</B>, <B>All Super Bot Fight Mode rules</B> and{" "}
                <B>All rate limiting rules</B> (the ones your plan shows).
              </li>
              <li>
                Click <B>Deploy</B>, then move the rule to the top of the list.
              </li>
            </ol>
            <p>
              The free plan&apos;s <B>Bot Fight Mode</B> can&apos;t be skipped by a rule. If
              it&apos;s on and LeadMaker is still blocked, turn it off under{" "}
              <B>Security → Bots</B>.
            </p>
          </Sub>

          <Sub title="Sucuri Firewall">
            <p>
              In the Sucuri dashboard, open your site, then <B>Settings → Access Control</B>. Under{" "}
              <B>Allow URL Paths</B> (older dashboards: <B>Whitelist URL Paths</B>), add{" "}
              <Code>/wp-json/lmc/v1/rpc</Code> with <B>Equals</B>, and save. If LeadMaker is still
              blocked, ask Sucuri support to let requests with the <Code>X-LMC-Connection</Code>{" "}
              header through.
            </p>
          </Sub>

          <Sub title="Other security plugins">
            <p>
              Solid Security, All-In-One Security, “Disable REST API” and similar plugins can limit
              the WordPress REST API to logged-in users. LeadMaker then uses the admin-ajax address
              automatically, so usually nothing is needed. If your plugin has a list of allowed
              REST routes, add <Code>lmc/v1</Code>.
            </p>
          </Sub>

          <Sub title="Allowing by IP address">
            <p>
              LeadMaker doesn&apos;t send from fixed IP addresses, so an IP allowlist can&apos;t be
              used. Use one of the rules above.
            </p>
          </Sub>

          <p className="pt-2">
            Still stuck? Reply to your account manager with a screenshot of the block, and
            we&apos;ll help.
          </p>
        </Section>
      </main>
    </div>
  )
}
