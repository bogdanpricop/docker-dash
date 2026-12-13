# External security audit triage — 2026-12-13 (v8.96.52)

An externally produced audit report (29 findings: 4 Critical, 8 High, 10 Medium,
7 Low/config) was adversarially verified against the code before any fix: every
claim was checked for missed mitigations as well as for validity. This document
records the verdicts, what shipped in response, and what was deliberately left.

## Verdict summary

| Severity | Claimed | Confirmed | Partly true | False |
|---|---|---|---|---|
| Critical | 4 | 4 | — | — |
| High | 8 | 6 | 2 (H7 → Low, H8 narrowed) | sub-claims (see below) |
| Medium | 10 | 7 | 3 | — |
| Low | 7 | 6 | — | 1 (L5 IDOR half) |

**Claims the audit got wrong** (kept here so they are not re-reported):
- `src/services/remote-sync.js` does not exist; `container-webhooks.js` makes no
  outbound HTTP calls — both SSRF claims false.
- The `--upload-pack` exploit for H7 is blocked by simple-git 4.x's argv parser;
  the missing branch validation was real but admin-only → Low.
- The M8/M9 XSS payloads cannot execute: CSP is `script-src 'self'`,
  `script-src-attr 'none'` (the audit claimed the doc said `unsafe-eval`; the
  doc was stale, the code strict). `reset-password.html` was in fact *broken*
  by that CSP — a functional bug, not an exploitable one.
- L5 "IDOR" on groups order is admin/operator-only sort-order mutation.
- M7 is a policy bypass only for non-browser clients that already hold
  credentials (`verifyClient` pins Origin to Host).

## Fixes shipped (4 commits, this release)

1. **Criticals** — remediation plans persisted server-side (`remediation_plans`,
   migration 201; `/apply` takes only `planId`); translations language codes
   validated at the service boundary (path traversal into `new Function`
   closed); template deploy restricted (custom compose admin-only, host-path
   binds admin-only, same-stack check before container replacement); nftables
   removal rewritten as an execFile-only handle flow and the firewall agent's
   `/remove` validates its payload and ignores the client-chosen backend.
2. **H1–H4** — env/label redaction on container inspect/export (always for the
   Docker Dash container itself); audit_log admin-only on `/timeline` +
   `/search`; host visibility + stack filtering on six `misc.js` read routes;
   WebSocket subscribe authorization and role-gated broadcast delivery; 256 KiB
   `maxPayload`; `secureTransport` no longer trusts Origin.
3. **H5–H8** — S3/pCloud backups and stack bundles encrypted with
   `BACKUP_ENCRYPTION_KEY`; versioned backup format (DDBK v2, scrypt KDF;
   legacy files readable, `scripts/decrypt-backup.js`); branch validation; the
   outbound-destination guard (`assertSafeOutboundUrl`); no redirects on
   workflow/procedure webhooks; webhook delivery replay dedup; webhook
   credentials hashed+encrypted at rest (migration 202).
4. **Medium/Low batch** — explicit admin on `misc-ai` + baseUrl guard; stronger
   private-address classifier; global notification deletes admin-only; alert
   acknowledge role + audited; LDAP test can't exfiltrate the stored bind
   password; reset-password page fixed (external script, textContent, 12-char
   minimum); `Utils.safeHref`; MFA routes session-only; cert path realpath;
   constant-time CSRF compare; `writeable` on secretsRotations.

## Deliberately not done (maintainer decisions pending)

- **Blanket private-IP blocking for outbound webhooks** — Docker Dash is a
  self-hosted LAN tool; LAN webhook targets are its normal use. Link-local/IMDS
  is always refused; set `DD_OUTBOUND_BLOCK_PRIVATE=true` for strict
  environments.
- **Non-root app container / cap_drop / Docker socket proxy (L1)** — changes
  the deployment contract; needs its own tested rollout. The `:ro` socket-mount
  comment remains misleading and is tracked here: `:ro` does not restrict the
  Docker API.
- **ENCRYPTION_KEY rotation / key versioning (M10b)** — a migration project of
  its own (ciphertext format carries no key id today).
- **APP_ENV default (M10c)** — mitigated by `.env.example` and entrypoint
  secret generation; changing the default breaks dev ergonomics.
- **Host-scoped alert filtering (M5/H4 residual)** — `alert_events.host_id` is never
  populated by the engine; plumbing hostId through the stats→alert pipeline is
  a feature change, not a patch.
- **DNS-pinned fetch (M2 TOCTOU)** — residual rebinding window on the
  admin-only VM observability HTTP export; UDP path already pins.
- **Per-user read state for global notifications** — mark-read remains shared.
