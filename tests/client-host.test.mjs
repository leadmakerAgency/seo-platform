import assert from "node:assert/strict"
import { randomBytes } from "node:crypto"
import { test } from "node:test"

import { clientHostPage } from "@/lib/client-host"

const T = "AbCdEfGhIjKlMnOpQrStUv"

test("every link we send to clients opens on the client address", () => {
  for (const path of [
    `/report/${T}`, `/report/${T}/pdf`,
    `/report/week/${T}`, `/report/week/${T}/pdf`, `/report/week/${T}/xlsx`,
    `/r/${T}`, `/r/${T}/go`, `/r/${T}/stop`,
    "/connector", "/bot", "/downloads/leadmaker-connector.zip",
  ]) assert.equal(clientHostPage(path), path, path)
  // The client's own page uses a longer token that can hold "-" and "_".
  for (let i = 0; i < 200; i++) {
    const path = `/c/${randomBytes(32).toString("base64url")}`
    assert.equal(clientHostPage(path), path, path)
  }
})

test("onboarding links open the wizard", () => {
  assert.equal(clientHostPage("/"), "/onboard")
  assert.equal(clientHostPage("/done"), "/onboard/done")
  assert.equal(clientHostPage(`/red-desert-insurance-${T}`), `/onboard/red-desert-insurance-${T}`)
  assert.equal(clientHostPage(`/${T}`), `/onboard/${T}`)
})

test("nothing from the team's app answers there", () => {
  for (const path of [
    "/login", "/setup", "/dashboard", "/clients/philippine-leads", "/weekly-links", "/team", "/api/cron/reports",
    "/c", "/c/", "/c/short", `/c/${T}/edit`, `/c/../login`, "/report", "/report/week", `/report/${T}/xlsx`, `/r/${T}/other`, `/onboard/${T}`,
  ]) assert.equal(clientHostPage(path), null, path)
})
