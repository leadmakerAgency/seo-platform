"use client"

import {
  CircleAlert,
  Copy,
  Download,
  ExternalLink,
  Plug,
  RefreshCw,
  Unplug,
} from "@/components/icons"
import { useRouter } from "next/navigation"
import { useEffect, useRef, useState, useTransition } from "react"
import { toast } from "sonner"

import { StatusTag, type Tone } from "@/components/common/status"
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog"
import { Button } from "@/components/ui/button"
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { formatRelative } from "@/lib/format"
import { cn } from "@/lib/utils"
import {
  checkWpSite,
  createWpConnectCode,
  removeWpSite,
  syncWpSite,
  type ConnectCode,
} from "../actions"
import { SEO_PLUGIN_LABEL, type WpSite } from "../types"

type Props = {
  clientId: string
  sites: WpSite[]
  canManage: boolean
  nowIso: string
  /** The site address from onboarding, to prefill "Connect a site". */
  defaultSiteUrl: string | null
  /** Pilot: shown to admins only until WP_CONNECTOR_ENABLED=1. */
  pilot: boolean
}

const SCOPE_LABEL: Record<string, string> = {
  "content.read": "read pages",
  "seo.write": "edit SEO",
  "posts.write": "publish posts",
  "redirects.write": "redirects",
  "schema.write": "business schema",
}

const TRANSPORT_LABEL = {
  rest: "REST API",
  rest_route: "REST (plain links)",
  ajax: "admin-ajax",
} as const

const host = (url: string) => url.replace(/^https?:\/\//, "").replace(/\/+$/, "")

/** Connections → Website → LeadMaker Connector (our WordPress plugin). */
export function WpConnectorSection({
  clientId,
  sites,
  canManage,
  nowIso,
  defaultSiteUrl,
  pilot,
}: Props) {
  const now = new Date(nowIso)
  const summary: { label: string; tone: Tone } = sites.some((s) => s.status === "needs_attention")
    ? { label: "Needs attention", tone: "warning" }
    : sites.length
      ? { label: sites.length === 1 ? "Connected" : `${sites.length} connected`, tone: "success" }
      : { label: "Not connected", tone: "neutral" }

  return (
    <li className="@container flex flex-col gap-3 px-4 py-4">
      <div className="flex flex-col gap-3 @2xl:flex-row @2xl:items-center @2xl:gap-4">
        <div className="flex min-w-0 flex-1 items-start gap-3 @2xl:items-center">
          <span
            className="grid size-10 shrink-0 place-items-center rounded-lg bg-foreground text-background"
            aria-hidden
          >
            <Plug className="size-5" />
          </span>
          <div className="flex min-w-0 flex-1 flex-col gap-0.5">
            <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
              <h3 className="text-sm font-semibold">LeadMaker Connector</h3>
              <StatusTag tone={summary.tone}>{summary.label}</StatusTag>
              {pilot && <StatusTag tone="info">Pilot · admins only</StatusTag>}
            </div>
            <p className="text-sm text-muted-foreground">
              Our WordPress plugin. The client installs it and approves the connection, so nobody
              shares a password. It lets us update SEO titles and meta descriptions and publish
              articles directly.
            </p>
          </div>
        </div>
        {canManage && (
          <div className="flex shrink-0 flex-wrap gap-2 pl-[52px] @2xl:pl-0">
            <ConnectButton clientId={clientId} sites={sites} defaultSiteUrl={defaultSiteUrl} />
          </div>
        )}
      </div>

      {sites.length > 0 && (
        <ul className="flex flex-col divide-y rounded-md border bg-card @2xl:ml-[52px]">
          {sites.map((s) => (
            <SiteRow key={s.id} site={s} now={now} canManage={canManage} />
          ))}
        </ul>
      )}
    </li>
  )
}

const plural = (n: number, one: string, many = `${one}s`) =>
  `${n.toLocaleString()} ${n === 1 ? one : many}`
const titleCase = (s: string) => s.charAt(0).toUpperCase() + s.slice(1).replace(/-/g, " ")

function SiteRow({ site: s, now, canManage }: { site: WpSite; now: Date; canManage: boolean }) {
  const [pending, start] = useTransition()
  const [syncing, startSync] = useTransition()
  const [confirm, setConfirm] = useState(false)
  const off = Object.keys(SCOPE_LABEL).filter((k) => !s.scopes.includes(k))
  const tone: Tone = s.status === "needs_attention" ? "warning" : "success"
  const seo =
    s.site?.seoName && s.seoPlugin !== "none"
      ? `${s.site.seoName}${s.site.seoVersion ? ` ${s.site.seoVersion}` : ""}`
      : SEO_PLUGIN_LABEL[s.seoPlugin]
  const facts = [
    s.pluginVersion
      ? `Plugin ${s.pluginVersion}${s.updateAvailable ? ` (update to ${s.updateAvailable} available in WordPress)` : ""}`
      : null,
    s.wpVersion ? `WordPress ${s.wpVersion}` : null,
    s.phpVersion ? `PHP ${s.phpVersion.split("-")[0]}` : null,
    seo,
    s.pageBuilder ? titleCase(s.pageBuilder) : null,
    s.transport ? `via ${TRANSPORT_LABEL[s.transport]}` : null,
    s.lastCheckedAt ? `checked ${formatRelative(s.lastCheckedAt, now)}` : null,
  ].filter(Boolean)
  const lastSync =
    [s.sync.lastIncrementalAt, s.sync.lastFullAt].filter(Boolean).sort().at(-1) ?? null
  const inventory =
    !lastSync && !s.sync.resumePage
      ? "Pages not read yet"
      : [
          plural(s.inventory.pages, "page"),
          s.inventory.withIssues
            ? `${plural(s.inventory.withIssues, "page")} with SEO issues`
            : "no SEO issues",
          s.inventory.critical ? `${s.inventory.critical} hidden from Google` : null,
          s.sync.resumePage
            ? `reading pages… (${s.sync.total ? `${Math.min(s.inventory.pages, s.sync.total)} of ${s.sync.total}` : "in progress"})`
            : lastSync
              ? `synced ${formatRelative(lastSync, now)}`
              : null,
        ]
          .filter(Boolean)
          .join(" · ")
  const plugins = s.site
    ? [
        s.site.theme ? `Theme ${s.site.theme}` : null,
        s.site.cachePlugins.length
          ? `cache: ${s.site.cachePlugins.map(titleCase).join(", ")}`
          : null,
        s.site.securityPlugins.length
          ? `security: ${s.site.securityPlugins.map(titleCase).join(", ")}`
          : null,
      ].filter(Boolean)
    : []

  return (
    <li className="flex flex-col gap-2 px-3 py-3">
      <div className="flex flex-wrap items-center gap-x-3 gap-y-2">
        <div className="flex min-w-0 flex-1 flex-col gap-0.5">
          <div className="flex flex-wrap items-center gap-2">
            <a
              href={s.homeUrl}
              target="_blank"
              rel="noreferrer"
              className="truncate text-sm font-medium hover:underline"
            >
              {host(s.homeUrl)}
            </a>
            <StatusTag tone={tone}>
              {s.status === "needs_attention" ? "Needs attention" : "Connected"}
            </StatusTag>
          </div>
          <p className="text-xs text-muted-foreground">{facts.join(" · ")}</p>
          {plugins.length > 0 && (
            <p className="text-xs text-muted-foreground">{plugins.join(" · ")}</p>
          )}
          <p className="text-xs font-medium text-foreground/80">{inventory}</p>
          {s.site && !s.site.blogPublic && (
            <p className="flex items-start gap-1.5 rounded-md bg-danger/10 px-2 py-1.5 text-xs font-medium text-danger">
              <CircleAlert className="mt-px size-3.5 shrink-0" aria-hidden />
              The whole site is hidden from Google: in WordPress, Settings → Reading → “Discourage
              search engines from indexing this site” is ticked.
            </p>
          )}
          {s.sync.lastError && (
            <p className="text-xs text-warning">Last sync stopped: {s.sync.lastError}</p>
          )}
          {s.wpUserLogin && (
            <p className="text-xs text-muted-foreground">
              Works as the WordPress user{" "}
              <span className="font-medium text-foreground">{s.wpUserLogin}</span>
              {off.length > 0 && (
                <> · switched off by the client: {off.map((k) => SCOPE_LABEL[k]).join(", ")}</>
              )}
            </p>
          )}
          {s.status === "needs_attention" && s.lastError && (
            <p className="flex items-start gap-1.5 text-xs text-warning">
              <CircleAlert className="mt-px size-3.5 shrink-0" aria-hidden />
              {s.lastError}
            </p>
          )}
        </div>
        {canManage && (
          <div className="flex flex-wrap gap-1.5">
            <Button
              size="sm"
              variant="ghost"
              disabled={pending}
              onClick={() =>
                start(async () => {
                  const r = await checkWpSite(s.id)
                  if (!r.ok) toast.error(r.error)
                  else if (r.data.connected) toast.success("The site connection works")
                  else
                    toast.warning("The site needs attention", {
                      description: r.data.message ?? undefined,
                    })
                })
              }
            >
              <RefreshCw className={cn(pending && "animate-spin")} />
              Check
            </Button>
            <Button
              size="sm"
              variant="ghost"
              disabled={syncing || !s.scopes.includes("content.read")}
              title={
                s.scopes.includes("content.read")
                  ? undefined
                  : "The client switched off reading pages"
              }
              onClick={() =>
                startSync(async () => {
                  const r = await syncWpSite(s.id)
                  if (!r.ok) toast.error("Couldn't read the pages", { description: r.error })
                  else if (r.data.message) toast.info(r.data.message)
                  else if (r.data.done)
                    toast.success(`Pages synced (${plural(r.data.stored, "change")})`)
                  else
                    toast.success("Reading pages", {
                      description:
                        "A large site: the rest is read in the background over the next minutes.",
                    })
                })
              }
            >
              <Download className={cn(syncing && "animate-pulse")} />
              {syncing ? "Syncing…" : "Sync now"}
            </Button>
            <Button
              size="sm"
              variant="ghost"
              className="text-danger hover:text-danger"
              onClick={() => setConfirm(true)}
            >
              <Unplug />
              Disconnect
            </Button>
          </div>
        )}
      </div>
      <AlertDialog open={confirm} onOpenChange={setConfirm}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Disconnect {host(s.homeUrl)}?</AlertDialogTitle>
            <AlertDialogDescription>
              We ask the plugin to forget its key, then stop using the site. Nothing on the site
              changes, and the plugin stays installed: the client can connect again with a new code.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Cancel</AlertDialogCancel>
            <AlertDialogAction
              className="bg-danger text-white hover:bg-danger/90"
              onClick={() =>
                start(async () => {
                  const r = await removeWpSite(s.id)
                  if (!r.ok) toast.error(r.error)
                  else if (r.data.siteForgot) toast.success("Site disconnected")
                  else
                    toast.success("Disconnected here", {
                      description:
                        "The site didn't answer, so the plugin may still show it as connected. The client can click Disconnect in WordPress.",
                    })
                })
              }
            >
              Disconnect
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </li>
  )
}

/** "Connect a site": the site's address → a one-time code and the one-click approve link. */
function ConnectButton({
  clientId,
  sites,
  defaultSiteUrl,
}: {
  clientId: string
  sites: WpSite[]
  defaultSiteUrl: string | null
}) {
  const router = useRouter()
  const [open, setOpen] = useState(false)
  const [siteUrl, setSiteUrl] = useState(defaultSiteUrl ?? "")
  const [code, setCode] = useState<ConnectCode | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [pending, start] = useTransition()
  const known = useRef<Set<string>>(new Set())

  // While a code is showing, refresh every few seconds; a new connected site closes the dialog.
  useEffect(() => {
    if (!open || !code) return
    const fresh = sites.find((s) => s.status === "connected" && !known.current.has(s.id))
    if (fresh) {
      toast.success(`Connected to ${host(fresh.homeUrl)}`)
      setOpen(false)
      setCode(null)
      return
    }
    const timer = window.setInterval(() => router.refresh(), 4000)
    return () => window.clearInterval(timer)
  }, [open, code, sites, router])

  const submit = () =>
    start(async () => {
      setError(null)
      const r = await createWpConnectCode(clientId, siteUrl)
      if (!r.ok) {
        setError(r.error)
        return
      }
      known.current = new Set(sites.filter((s) => s.status === "connected").map((s) => s.id))
      setCode(r.data)
    })

  const copy = async (text: string, what: string) => {
    try {
      await navigator.clipboard.writeText(text)
      toast.success(`${what} copied`)
    } catch {
      toast.error("Couldn't copy. Select it and copy by hand.")
    }
  }

  return (
    <>
      <Button
        size="sm"
        variant={sites.length ? "outline" : "default"}
        onClick={() => setOpen(true)}
      >
        <Plug />
        {sites.length ? "Connect another" : "Connect a site"}
      </Button>
      <Dialog
        open={open}
        onOpenChange={(v) => {
          setOpen(v)
          if (!v) {
            setCode(null)
            setError(null)
          }
        }}
      >
        <DialogContent className="sm:max-w-lg">
          <DialogHeader>
            <DialogTitle>Connect a WordPress site</DialogTitle>
            <DialogDescription>
              The LeadMaker Connector plugin must be installed and active on the site (Plugins → Add
              New Plugin → Upload Plugin). Then an administrator of the site approves this code.
            </DialogDescription>
          </DialogHeader>

          {!code ? (
            <form
              className="flex flex-col gap-4"
              onSubmit={(e) => {
                e.preventDefault()
                submit()
              }}
            >
              <div className="flex flex-col gap-1.5">
                <Label htmlFor="wp-site">Website address</Label>
                <Input
                  id="wp-site"
                  placeholder="https://example.com"
                  value={siteUrl}
                  onChange={(e) => setSiteUrl(e.target.value)}
                  autoComplete="off"
                  inputMode="url"
                  required
                />
                <p className="text-xs text-muted-foreground">
                  The code only works on this site, for 30 minutes.
                </p>
              </div>
              {error && (
                <p role="alert" className="text-sm text-danger">
                  {error}
                </p>
              )}
              <DialogFooter>
                <Button type="button" variant="outline" onClick={() => setOpen(false)}>
                  Cancel
                </Button>
                <Button type="submit" disabled={pending}>
                  {pending ? "Making a code…" : "Make a code"}
                </Button>
              </DialogFooter>
            </form>
          ) : (
            <div className="flex flex-col gap-4">
              <div className="flex flex-col items-center gap-2 rounded-md border bg-muted/40 px-4 py-4">
                <span className="text-xs text-muted-foreground">
                  Connection code for {host(code.siteUrl)}
                </span>
                <span
                  className="font-mono text-2xl font-semibold tracking-[0.15em]"
                  aria-label={`Code ${code.code.split("").join(" ")}`}
                >
                  {code.code}
                </span>
                <span className="text-xs text-muted-foreground">
                  Valid until{" "}
                  {new Date(code.expiresAt).toLocaleTimeString([], {
                    hour: "numeric",
                    minute: "2-digit",
                  })}
                </span>
              </div>
              <div className="flex flex-wrap gap-2">
                <Button asChild size="sm">
                  <a href={code.oneClickUrl} target="_blank" rel="noreferrer">
                    <ExternalLink />
                    Open in WordPress to approve
                  </a>
                </Button>
                <Button size="sm" variant="outline" onClick={() => copy(code.oneClickUrl, "Link")}>
                  <Copy />
                  Copy link for the client
                </Button>
                <Button size="sm" variant="ghost" onClick={() => copy(code.code, "Code")}>
                  <Copy />
                  Copy code
                </Button>
              </div>
              <p className="text-xs text-muted-foreground">
                Or, in WordPress, open{" "}
                <span className="font-medium text-foreground">LeadMaker</span> in the left menu and
                paste the code. This window closes by itself once the site is connected.
              </p>
            </div>
          )}
        </DialogContent>
      </Dialog>
    </>
  )
}
