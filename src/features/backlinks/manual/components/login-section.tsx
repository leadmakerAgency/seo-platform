"use client"

import { Eye, EyeOff, KeyRound } from "@/components/icons"
import { useState, useTransition } from "react"
import { toast } from "sonner"

import { StatusTag } from "@/components/common/status"
import { Button } from "@/components/ui/button"
import { Checkbox } from "@/components/ui/checkbox"
import { Field, FieldLabel } from "@/components/ui/field"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select"
import { revealLogin } from "@/features/onboarding/actions"
import type { ActionResult } from "@/features/tasks/schemas"
import type { LoginInput } from "../login-schema"
import type { LoginOption } from "../queries"

const NONE = "__none"

/**
 * The login for one site, kept in the vault. Shared by the One-time listing panel and the Weekly
 * site and post panels; each says where a chosen or new login is linked.
 */
export function LoginSection({
  current,
  logins,
  canWork,
  siteName,
  siteUrl,
  onLink,
  onAdd,
}: {
  current: Pick<LoginOption, "id" | "siteName" | "username" | "has2fa"> | null
  logins: LoginOption[]
  canWork: boolean
  siteName: string
  siteUrl: string
  onLink: (loginId: string | null) => Promise<ActionResult>
  onAdd: (login: LoginInput) => Promise<ActionResult>
}) {
  const [pending, startTransition] = useTransition()
  const [adding, setAdding] = useState(false)
  const [form, setForm] = useState({ siteName, siteUrl, username: "", password: "", has2fa: false })
  const [shown, setShown] = useState<string | null>(null)

  function link(id: string) {
    startTransition(async () => {
      const r = await onLink(id === NONE ? null : id)
      if (!r.ok) toast.error(r.error)
      else toast.success(id === NONE ? "Login unlinked." : "Login linked.")
    })
  }

  function saveNew() {
    startTransition(async () => {
      const r = await onAdd(form)
      if (!r.ok) {
        toast.error(r.error)
        return
      }
      toast.success("Saved to the vault and linked.")
      setAdding(false)
      setForm({ siteName, siteUrl, username: "", password: "", has2fa: false })
    })
  }

  function reveal() {
    if (!current) return
    if (shown) {
      setShown(null)
      return
    }
    startTransition(async () => {
      const r = await revealLogin(current.id)
      if (!r.ok) {
        toast.error(r.error)
        return
      }
      setShown(r.data.password)
      setTimeout(() => setShown(null), 30_000)
    })
  }

  return (
    <section className="flex flex-col gap-2" aria-label="Login">
      <h3 className="flex items-center gap-1.5 text-sm font-semibold">
        <KeyRound className="size-3.5 text-muted-foreground" aria-hidden /> Login for this site
      </h3>
      {current ? (
        <div className="flex flex-wrap items-center gap-2 rounded-md border px-3 py-2 text-[13px]">
          <span className="font-medium">{current.siteName}</span>
          <span className="text-muted-foreground">{current.username}</span>
          {current.has2fa && <StatusTag tone="info">2FA</StatusTag>}
          {shown && (
            <code className="rounded bg-muted px-1.5 py-0.5 text-xs break-all">{shown}</code>
          )}
          <Button size="sm" variant="ghost" className="ml-auto" onClick={reveal} disabled={pending}>
            {shown ? <EyeOff /> : <Eye />} {shown ? "Hide" : "Show password"}
          </Button>
        </div>
      ) : (
        <p className="text-[13px] text-muted-foreground">
          No login linked. Passwords live only in the vault, never in notes.
        </p>
      )}
      {canWork && (
        <div className="flex flex-wrap items-center gap-2">
          {logins.length > 0 && (
            <Select value={current?.id ?? NONE} onValueChange={link} disabled={pending}>
              <SelectTrigger size="sm" className="w-[240px]" aria-label="Link a saved login">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value={NONE}>No login</SelectItem>
                {logins.map((l) => (
                  <SelectItem key={l.id} value={l.id}>
                    {l.siteName} · {l.username}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          )}
          <Button size="sm" variant="outline" onClick={() => setAdding((v) => !v)}>
            {adding ? "Cancel" : "Save a new login"}
          </Button>
        </div>
      )}
      {adding && (
        <div className="grid gap-3 rounded-md border p-3 sm:grid-cols-2">
          <Field>
            <FieldLabel htmlFor="lg-site">Site</FieldLabel>
            <Input
              id="lg-site"
              value={form.siteName}
              onChange={(e) => setForm({ ...form, siteName: e.target.value })}
              maxLength={120}
            />
          </Field>
          <Field>
            <FieldLabel htmlFor="lg-url">Login page</FieldLabel>
            <Input
              id="lg-url"
              value={form.siteUrl}
              onChange={(e) => setForm({ ...form, siteUrl: e.target.value })}
              placeholder="https://"
            />
          </Field>
          <Field>
            <FieldLabel htmlFor="lg-user">Username or email</FieldLabel>
            <Input
              id="lg-user"
              value={form.username}
              onChange={(e) => setForm({ ...form, username: e.target.value })}
              autoComplete="off"
            />
          </Field>
          <Field>
            <FieldLabel htmlFor="lg-pass">Password</FieldLabel>
            <Input
              id="lg-pass"
              type="password"
              value={form.password}
              onChange={(e) => setForm({ ...form, password: e.target.value })}
              autoComplete="new-password"
            />
          </Field>
          <div className="flex items-center gap-2 sm:col-span-2">
            <Checkbox
              id="lg-2fa"
              checked={form.has2fa}
              onCheckedChange={(v) => setForm({ ...form, has2fa: v === true })}
            />
            <Label htmlFor="lg-2fa" className="font-normal">
              Has two-factor sign-in
            </Label>
            <Button size="sm" className="ml-auto" onClick={saveNew} disabled={pending}>
              Save to the vault
            </Button>
          </div>
        </div>
      )}
    </section>
  )
}
