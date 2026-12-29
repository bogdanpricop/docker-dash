/* ═══════════════════════════════════════════════════
   pages/whatsnew.js — What's New / Changelog
   ═══════════════════════════════════════════════════ */
'use strict';

const WhatsNewPage = {

  // ─── Changelog Data ──────────────────────────────
  // Add new releases at the TOP of this array.
  // Types: feature, fix, improvement, security, breaking
  //
  // Release-scoped versioning: the version number is assigned by the
  // maintainer when a release is cut, so a contributor does not know which
  // version their change will ship in and cannot add a numbered entry.
  // Contributors add their entry to _unreleased below; the release process
  // moves those entries into a new numbered release.
  _releases: [
    {
      version: '8.98.2', date: '2026-12-29', title: 'Dependency maintenance',
      changes: [
        { type: 'security', text: 'Updated development-tool dependencies to address a node-semver advisory.' },
      ],
    },
    {
      version: '8.98.1', date: '2026-12-29', title: 'Recovery and operational reliability',
      changes: [
        { type: 'fix', text: 'Restore large and encrypted database backups with validation and startup rollback. Local Database Copies includes recovery copies and keeps three scheduled copies.' },
        { type: 'fix', text: 'Fleet restarts verify exact targets and readiness. Prune previews explain protections. Template deploys preserve previous containers through replacement checks.' },
        { type: 'improvement', text: 'Scheduled scans show skipped runs, rotate image coverage, and can retry report delivery. Log Forwarding preserves pending batches across restarts.' },
        { type: 'fix', text: 'AI Compute loads panels independently. Image update badges track running image IDs and the dashboard exposes unavailable host checks.' },
      ],
    },
    {
      version: '8.98.0', date: '2026-12-15', title: 'Fleet-wide image update detection',
      changes: [
        { type: 'feature', text: 'Fleet-wide image update detection: Docker Dash now periodically compares the digest of every in-use image with its registry, per host, and shows an "Update" badge in the containers list, an "Only with updates" filter, and an "Images with updates" dashboard card (only when there is something to act on). The per-row arrow button runs the existing Safe Update flow (pull → CVE scan → replace behind a health gate) — nothing is ever updated automatically. Notifications are deduplicated per image and digest, surviving restarts, and the first check only records a baseline instead of flooding your channels. Silence individual images with the settings ignore list or the com.docker-dash.update.ignore=true container label; local builds and digest-pinned images show as "unknown". Admins configure the interval (default 6h) in Settings → System.' },
      ],
    },
    {
      version: '8.97.0', date: '2026-12-14', title: 'Reverse Proxy visibility (Traefik)',
      changes: [
        { type: 'feature', text: 'New Reverse Proxy page (Networking): Docker Dash now detects your Traefik instances (v2 and v3, custom images included — detection reads the command flags, not the image name) and correlates every router → service → upstream → container → network. The class of incident where a recreated container falls off the proxy network and Traefik serves 502 while the healthcheck stays green is now a critical finding that names the container and the missing network — and it resolves itself on the next scan once the container is reconnected.' },
        { type: 'feature', text: 'Reverse Proxy findings: ambiguous shared aliases on the proxy network (e.g. twelve containers all answering to "app" — an upstream like http://app:3000 resolves nondeterministically), missing/unresolvable upstreams, dangling routers, plus posture checks: Traefik API published without auth, exposedByDefault on, resolver pointed at the Let’s Encrypt staging CA, acme.json without a persistent mount or with permissive file mode, and the TRAEFIK DEFAULT CERT being served (failed issuance). New criticals raise an in-app notification; acknowledge is audited.' },
        { type: 'feature', text: 'Reverse Proxy certificate inventory from three sources, each labeled: an SNI probe run from the host itself (the certificate Traefik actually serves — through Cloudflare a public probe would only see the edge), acme.json (strictly opt-in per instance, admin-only and audited; private keys are stripped in memory and never stored, logged or returned), and static file-provider certificates (only the certificate files are read, never the keys). Sortable by days remaining, with a "served" marker.' },
        { type: 'improvement', text: 'Container Detail shows a "Proxy exposure" badge when the container is routed by a detected Traefik instance — "Routed via <router> — reachable" or the exact finding — including for containers routed purely via file-provider config, which carry no traefik.* labels at all. Read-only in this release: the page never edits Traefik config, never proxies its dashboard, and performs no write toward Docker or Traefik.' },
      ],
    },
    {
      version: '8.96.56', date: '2026-12-13', title: 'Security audit remediation',
      changes: [
    { type: 'security', text: 'An external security audit was verified finding by finding and every confirmed issue is closed: remediation plans now execute only as server-generated plans, translations validate language codes before touching files, template deploys cannot bind host paths or replace containers of other stacks as operator, and nftables firewall removal runs without a shell.' },
        { type: 'security', text: 'Container inspect/export redact secret-shaped environment variables for non-admin roles — and always for the Docker Dash container itself. Audit-log data is admin-only everywhere, cross-host read routes check host visibility and stack permissions, and WebSocket channels are authorized on subscribe and delivery.' },
        { type: 'security', text: 'Off-site backups (S3, pCloud) and stack archives are encrypted with BACKUP_ENCRYPTION_KEY using a versioned scrypt-based format; webhook credentials are stored hashed plus encrypted; outbound webhooks refuse link-local/metadata targets and no longer follow redirects; replayed git webhook deliveries are ignored.' },
        { type: 'fix', text: 'The reset-password page works again (its script was blocked by the content security policy) and enforces the 12-character password minimum. MFA enrollment requires a signed-in session, CSRF tokens compare in constant time, and read-only mode covers secret rotations.' },
        { type: 'fix', text: 'Firewall detection skips backends that are not installed instead of asking them for a sudo password. Detection continues to the installed backend, for example UFW.' },
      ],
    },
    { version: '8.96.55', date: '2026-12-11', title: 'AI Compute connection status', changes: [
      { type: 'fix', text: 'Offline AI hosts and unavailable private tunnels return a clear connection status instead of Internal server error, with the last saved sample and automatic retry feedback.' },
      { type: 'improvement', text: 'Model catalog, resource history and operation results remain accessible during host outages. Live actions are disabled until reconnection; authentication and SSH identity failures require attention in Hosts.' },
    ] },
    { version: '8.96.54', date: '2026-12-11', title: 'SiteWatcher monitoring template', changes: [
      { type: 'feature', text: 'Install SiteWatcher for website uptime, response times, TLS/domain expiry and status pages. Original template contributed by @NikKurkov in PR #33.' },
      { type: 'improvement', text: 'Setup guides explain initial owner creation, local-only access, HTTPS reverse proxies and backups. Each SiteWatcher installation has an isolated data volume.' },
      { type: 'security', text: 'The SiteWatcher setup guide discloses remaining upstream Debian image findings and requires acknowledgement before installation; pinning an image does not imply a clean scan.' },
      { type: 'fix', text: 'Template deployment resolves YAML merges, applies healthchecks and starts dependencies in order, waiting for healthy services with a bounded timeout.' },
    ] },
    { version: '8.96.52', date: '2026-11-20', title: 'Gemma 3 model catalog', changes: [
      { type: 'feature', text: 'AI Compute adds Gemma 3 4B, 12B and 27B with pinned Ollama Q4_K_M artifacts, including their image projectors, Download and Plan deploy.' },
      { type: 'improvement', text: 'Information dialogs explain use cases, integration, memory/context budgets and the Gemma license. Adding a catalog entry does not change running models or API Gateway configuration.' },
    ] },
    { version: '8.96.51', date: '2026-11-20', title: 'Model explanations and specialist catalog', changes: [
      { type: 'feature', text: 'Every AI Compute model card has an information dialog with concrete use cases, integration requirements, source summaries, limitations and attributed links.' },
      { type: 'feature', text: 'Adds 14 specialist catalog entries for OCR, reranking, coding, forecasting, multimodal search, translation, extraction, SQL, segmentation, FLUX/Z-Image generation and Qwen/Piper speech synthesis, including a Romanian voice.' },
      { type: 'improvement', text: 'Specialist entries clearly show Integration required. Their source references are not presented as qualified serving artifacts; existing download and deployment recipes remain available.' },
    ] },
    { version: '8.96.50', date: '2026-11-20', title: 'Reviewed vision and embedding model catalog', changes: [
      { type: 'feature', text: 'AI Compute adds a connection information button with public SSH details and dated, configuration-bound private tunnel inspection notes. Credentials are excluded; changed connection identities hide old observations.' },
      { type: 'feature', text: 'AI Compute adds pinned Ollama vision/embedding recipes, persistent CPU-only downloads, cache status and explicit links to separately reviewed newer model generations.' },
      { type: 'improvement', text: 'Model downloads use a separate resumable queue, retain partial files and show live progress without blocking Stop/Start of existing inference services.' },
      { type: 'security', text: 'Deploy verifies runtime architecture and model revision before stopping confirmed conflicts. Managed Ollama inference uses a read-only cache, non-root user and loopback API port; oversized Flash Next, incompatible Llama 3.2 artifacts and unqualified Moondream 3.1 kernels have explicit limits.' },
    ] },
    { version: '8.96.49', date: '2026-11-20', title: 'AI Compute and guarded DGX engine switching', changes: [
      { type: 'fix', text: 'AI operations show immediate progress, check status every two seconds independently of host metrics, automatically refresh service state and report detailed failures with safe connection retries.' },
      { type: 'fix', text: 'Start, Stop and Restart are visible for detected AI services before profile registration, with guided first-use setup, explicit service-wide interruption warnings and operation/state guards.' },
      { type: 'fix', text: 'AI Compute selects and remembers its own device independently of the sidebar, suggests configured AI hosts and keeps log requests on the correct host.' },
      { type: 'security', text: 'The container uses the Node.js 24.22.3 security release and requires Alpine OpenSSL 3.5.9-r1 backports, resolving the November runtime findings without weakening vulnerability gates.' },
      { type: 'feature', text: 'AI Compute inventories existing inference and speech workloads on the selected Docker host, separates container state from API readiness and inspects cached model revisions.' },
      { type: 'feature', text: 'Opt-in minute-by-minute CPU, unified RAM, NVIDIA GPU and disk history with 1-hour, 24-hour, 7-day and 30-day charts.' },
      { type: 'security', text: 'Administrator-owned operation previews verify live resource budgets and container identities before switching engines. Per-host locks, retained restart policies and durable recovery protect existing workloads; speech and gateways are preserved.' },
      { type: 'feature', text: 'Standard ARM64 Qwen3 recipes pin model revisions, retain shared model caches and bind APIs to loopback. Strata, NCM and Basalt have attributed experimental entries with qualification requirements.' },
    ] },
    { version: '8.96.48', date: '2026-11-14', title: 'DGX Spark pilot and navigable vulnerability reports', changes: [
      { type: 'fix', text: 'Container security updates tolerate Docker returning unchanged mounts in a different order, while still rejecting real mount configuration changes.' },
      { type: 'fix', text: 'Security update commits reserve the database writer before recording their audit entry, avoiding unnecessary rollbacks during concurrent scans.' },
      { type: 'fix', text: 'Large vulnerability inventories can be verified from scanner reports up to 64 MiB. Oversized reports display an explicit error.' },
      { type: 'feature', text: 'Settings → AI lists models served by the configured DGX gateway, displays available model metadata and lets you select a model before saving.' },
      { type: 'feature', text: 'Security batch scan logs summarize prioritized findings with links to scanner evidence and report DGX availability.' },
      { type: 'feature', text: 'Container diagnostics correlate health checks, restarts, recent logs and Docker events for DGX analysis.' },
      { type: 'feature', text: 'Deployment security reviews compare previous and new immutable images, retain scan evidence and support manual review.' },
      { type: 'feature', text: 'Docker Hosts shows DGX model availability, latency, GPU activity, temperature and unified memory on demand.' },
      { type: 'improvement', text: 'SSH Key Setup includes DGX Spark fingerprint verification, Docker access and socat installation.' },

      { type: 'feature', text: 'In Security, Scan All Images opens a run log showing scan order, progress, duration, scanner results, and errors for each image.' },
      { type: 'feature', text: 'DGX Spark pilot (November 16): configure the internal HTTPS gateway in Settings → AI → DGX Spark.' },
      { type: 'feature', text: 'In Security → Triage, use Analyze with DGX on an image or a full Compose stack to review prioritized findings and proposed fixes.' },
      { type: 'feature', text: 'Review suggested Compose or Dockerfile diffs and copy recommendations and Linux commands. Deployment commands require a candidate that passes both Trivy and Grype checks. You decide whether to run them.' },
      { type: 'improvement', text: 'Review priority fixes and scan coverage, jump through a linked image index, and open advisory and Docker Dash links.' },
      { type: 'feature', text: 'Download the redesigned HTML for past runs and export the full findings for individual images.' },
    ] },
    { version: '8.96.47', date: '2026-11-14', title: 'Detailed security emails and channel routing', changes: [
      { type: 'feature', text: 'Attach a detailed image vulnerability report with CVEs, severity and published fixes to scheduled emails.' },
      { type: 'feature', text: 'Limit a notification channel to scheduled scans or routine alerts, or use it for both.' },
    ] },
    { version: '8.96.46', date: '2026-11-14', title: 'Inventory sorting and secondary volumes', changes: [
      { type: 'improvement', text: 'Sort Stacks, Images, Volumes and Security tables by clicking column headers.' },
      { type: 'feature', text: 'Use Sec. stacks in Volumes to show volumes associated only with secondary stacks.' },
    ] },
    { version: '8.96.45', date: '2026-11-13', title: 'Scheduled security scans and secondary stacks', changes: [
      { type: 'feature', text: 'Schedule vulnerability scans and CIS benchmarks per host, with report history and optional notification delivery.' },
      { type: 'improvement', text: 'Use the Sec. stacks filter in Images, Security and Log Explorer. The Stacks search field has more room.' },
    ] },
    { version: '8.96.44', date: '2026-11-13', title: 'Jest dependency security', changes: [
      { type: 'security', text: 'Fix CVE-2026-93753 in Jest configuration merging and require a clean audit for all npm dependencies.' },
    ] },
    { version: '8.96.43', date: '2026-11-13', title: 'Security across Git, Docker and diagnostics', changes: [
      { type: 'security', text: 'Protect Git credentials and environment values, and check deployment and diagnostic access.' },
      { type: 'security', text: 'Keep registry credentials with their configured origin and apply stack permissions to metrics.' },
      { type: 'security', text: 'Validate external links, protect CSV exports and bound container file operations.' },
    ] },
    { version: '8.96.42', date: '2026-11-12', title: 'Webhook, log and HTTP security', changes: [
      { type: 'security', text: 'Encrypt outgoing webhook settings and verify incoming signatures against the original JSON bytes.' },
      { type: 'security', text: 'Bound Docker log snapshots and isolate regex matching from the web server.' },
      { type: 'security', text: 'Protect API responses from caching and allow passkeys within the app’s own origin.' },
    ] },
    { version: '8.96.41', date: '2026-11-12', title: 'Pinned pages and secure image refresh', changes: [
      { type: 'feature', text: 'Pin and reorder sidebar pages per account across browsers. Thanks to @noone-silent.' },
      { type: 'improvement', text: 'Open tabs detect frontend updates even when the release version is unchanged. Thanks to @noone-silent.' },
      { type: 'fix', text: 'Each provider compliance evidence export has its own verifiable identity. Thanks to @noone-silent.' },
      { type: 'security', text: 'Refresh the Go toolchain, Grype, and Alpine Git and OpenSSH packages. Reject negative archive member sizes in the scanner.' },
    ] },
    { version: '8.96.40', date: '2026-11-12', title: 'Secondary stacks', changes: [
      { type: 'feature', text: 'Mark stacks as secondary per account and host. Show them and their containers on demand in Stacks and Containers.' },
    ] },
    { version: '8.96.39', date: '2026-11-08', title: 'Stacks sorting and resource links', changes: [
      { type: 'improvement', text: 'Sort by CPU or RAM, open stack networks and volumes, and use a more compact Stacks toolbar.' },
    ] },
    { version: '8.96.38', date: '2026-11-08', title: 'Stacks resource metrics', changes: [
      { type: 'feature', text: 'See stack CPU and RAM totals, network and disk rates, sample times and charts for expanded services.' },
    ] },
    { version: '8.96.37', date: '2026-11-08', title: 'Stacks table and host context', changes: [
      { type: 'feature', text: 'Switch between stack cards and a compact table, expand services and open logs or stats. Keep list filters and the selected host visible.' },
    ] },
    { version: '8.96.36', date: '2026-11-08', title: 'Local database backup downloads', changes: [
      { type: 'improvement', text: 'Download local database copies directly from System → Backup, including encrypted files.' },
    ] },
    { version: '8.96.35', date: '2026-11-08', title: 'Bulk cleanup for local database backups', changes: [
      { type: 'improvement', text: 'Select multiple local database copies and review them together before deleting.' },
    ] },
    { version: '8.96.34', date: '2026-11-08', title: 'Local database backup cleanup', changes: [
      { type: 'improvement', text: 'Delete individual local database backup copies in System → Backup after reviewing the exact copy.' },
    ] },
    { version: '8.96.33', date: '2026-11-08', title: 'Compose checks, storage recovery and passkeys', changes: [
      { type: 'fix', text: 'Check and Plan can use the original Compose files on the Docker host and explain when the project is unavailable.' },
      { type: 'feature', text: 'Create encrypted volume and bind mount backups, review the destination and restore to a new volume on another managed host.' },
      { type: 'security', text: 'Enroll and revoke WebAuthn passkeys for local accounts. Passkey sign-in preserves existing two-step verification.' },
    ] },
    { version: '8.96.32', date: '2026-11-07', title: 'Operator review, recovery and security triage', changes: [
      { type: 'feature', text: 'Review bulk container actions by host and retry only failures. Pin service names and switch between column presets.' },
      { type: 'feature', text: 'Explore single, multi and grouped logs with shared controls. Open incident logs from Docker Activity and failed forwarding batches.' },
      { type: 'feature', text: 'Review backup copies and configuration changes before restoring. Inspect effective user grants and preview host notification routing.' },
      { type: 'feature', text: 'Filter and compare verified vulnerability scans, see affected containers and export SARIF.' },
    ] },
    { version: '8.96.31', date: '2026-11-07', title: 'Fleet, Compose and resource workflows', changes: [
      { type: 'feature', text: 'Compare Docker host cards and open filtered container lists. Schedules shows the host, timezone, next run and last result.' },
      { type: 'feature', text: 'Expand stack services, check and plan Compose changes, and see the current YAML relationships in Graph.' },
      { type: 'feature', text: 'Browse volume files, check network address pools, group image tags and pull a pinned registry digest to selected hosts.' },
      { type: 'security', text: 'Verify scans against the exact image on the selected Docker host and isolate volume file helpers.' },
    ] },
    { version: '8.96.30', date: '2026-11-07', title: 'Logs and stats in the Containers list', changes: [
      { type: 'feature', text: 'Open live logs or resource stats beside the list. Switch containers without losing search, filters, or bulk selection.' },
      { type: 'improvement', text: 'Keep the Docker host and connection status visible. Search or pause logs and see recent snapshots when live streaming is unavailable.' },
    ] },
    { version: '8.96.29', date: '2026-11-07', title: 'Safer multi-host operations', changes: [
      { type: 'fix', text: 'Keep Docker operations on the selected host, including after a lookup failure or a default-host change.' },
      { type: 'improvement', text: 'Show partial prune results, protect scheduled actions from duplicate automatic dispatch, and harden Docker event streams.' },
      { type: 'fix', text: 'Restore token-based container webhook triggers and restrict sensitive exports.' },
      { type: 'improvement', text: 'Update Feature Comparison with log forwarding, delivery diagnostics and reviewed comparison sources.' },
    ] },
    { version: '8.96.28', date: '2026-11-07', title: 'Log forwarding delivery status', changes: [
      { type: 'improvement', text: 'See each destination’s last successful live delivery and open the latest failure for error codes and retry details.' },
    ] },
    { version: '8.96.27', date: '2026-11-07', title: 'Live container log forwarding', changes: [
      { type: 'fix', text: 'Enabled log forwarders continuously send new container logs to Loki, Elasticsearch, HTTP webhooks or Syslog, even when Settings is closed.' },
    ] },
    { version: '8.96.26', date: '2026-11-07', title: 'Settings and delivery checks', changes: [
      { type: 'improvement', text: 'Pause notification channels, search Secrets, validate log collectors and verify the exact AI model.' },
    ] },
    { version: '8.96.25', date: '2026-11-07', title: 'Runtime security update', changes: [
      { type: 'security', text: 'Require Alpine zlib 1.4-r0 or later in the runtime image (CVE-2026-4738).' },
    ] },
    { version: '8.96.24', date: '2026-11-07', title: 'Notification test follow-up', changes: [
      { type: 'improvement', text: 'Reopen the last test from its channel, see timing and partial SMTP results, and retry or edit the configuration from the details dialog.' },
    ] },
    { version: '8.96.23', date: '2026-11-06', title: 'Notification test details', changes: [
      { type: 'improvement', text: 'See and copy SMTP, HTTP, and connection diagnostics when a notification channel test fails.' },
    ] },
    { version: '8.96.22', date: '2026-11-06', title: 'SMTP relay without TLS', changes: [
      { type: 'feature', text: 'Choose None under SMTP connection security for trusted relays that accept mail without SMTP authentication.' },
    ] },
    { version: '8.96.21', date: '2026-11-06', title: 'Desktop Streamer prune protection', changes: [
      { type: 'security', text: 'Docker cleanup preserves Desktop Streamer release and recovery containers, including retained evidence from previous operations.' },
    ] },
    { version: '8.96.20', date: '2026-11-06', title: 'AI models and Settings forms', changes: [
      { type: 'improvement', text: 'Choose GPT-6 or Claude 5 models in Settings → AI. Previously saved models remain selectable.' },
      { type: 'fix', text: 'Add or edit Log Forwarders and Secrets. Syslog forwarders have dedicated host, port and protocol settings.' },
    ] },
    { version: '8.96.19', date: '2026-11-06', title: 'Notification channel editing and external SMTP', changes: [
      { type: 'feature', text: 'Edit existing notification channels while keeping their rules and saved credentials.' },
      { type: 'feature', text: 'Open SMTP Settings from an email channel to choose server SMTP or a secure external SMTP server for notifications.' },
    ] },
    { version: '8.96.18', date: '2026-11-06', title: 'Notification channel configuration', changes: [
      { type: 'fix', text: 'Settings → Notifications shows the required options for each provider, including the SMTP recipient, and prevents saving incomplete channels (#14).' },
    ] },
    { version: '8.96.17', date: '2026-11-02', title: 'Dependency security patches', changes: [
      { type: 'security', text: 'Patch request parsing, email address parsing, browser test tooling and filesystem matching dependencies. Update Node.js and rebuild bundled Go tools with security patches.' },
    ] },
    { version: '8.96.16', date: '2026-10-08', title: 'Host package update inventory', changes: [
      { type: 'feature', text: 'System → Info can now list packages with available updates on the selected Docker host, including installed and candidate versions.' },
      { type: 'security', text: 'The manual check runs a fixed read-only command through pinned SSH, installs nothing, does not refresh repositories, bounds output and records the result in the audit log.' },
      { type: 'improvement', text: 'APT, DNF/YUM, Zypper, APK and Pacman hosts are supported. Hosts without configured SSH show an explicit configuration requirement instead of container package results.' },
    ] },
    { version: '8.96.15', date: '2026-10-07', title: 'HTTPS-protected host terminal', changes: [
      { type: 'security', text: 'Host SSH terminals now open only from an HTTPS browser session; plaintext HTTP remains available for dashboard access.' },
    ] },
    { version: '8.96.14', date: '2026-10-07', title: 'Secure Docker host terminal', changes: [
      { type: 'feature', text: 'Administrators can open the selected Docker or Podman host in an interactive SSH terminal directly from System → Info.' },
      { type: 'security', text: 'Host terminals require a pinned SSH server fingerprint, encrypted credentials and an administrator session. The emergency terminal lock closes both container and host sessions.' },
      { type: 'improvement', text: 'A local socket or TLS-connected Docker host can now keep separate optional SSH access without changing how Docker Dash reaches the daemon.' },
    ] },
    { version: '8.96.10', date: '2026-09-20', title: 'External identities and personal credentials', changes: [
      { type: 'security', text: 'OIDC sign-in binds the browser and provider with PKCE and a verified nonce. Accounts use verified issuer/subject identities; matching usernames or emails cannot claim another account.' },
      { type: 'security', text: 'Missing or incomplete mapped groups refuse sign-in and revoke the bound account credentials. Empty groups apply the configured default role. Old personal API keys stay revoked after password, account or identity changes.' },
      { type: 'security', text: 'API keys obey expiry and password policies. Key management requires user sign-in. OIDC responses have time, size and concurrency limits; provider metadata and certificates are validated.' },
      { type: 'improvement', text: 'Existing unbound SSO accounts retain their data for administrator review and cannot be automatically claimed. Review account permissions and reissue revoked automation keys. Configure a reachable PUBLIC_URL before rollout; known image findings remain documented.' },
    ] },
    { version: '8.96.9', date: '2026-09-20', title: 'Authentication and session lifecycle', changes: [
      { type: 'security', text: 'Account recovery uses the configured dashboard URL, bounded delivery and one-time redemption. Password changes and account deactivation revoke sessions, reset links and pending MFA challenges.' },
      { type: 'security', text: 'Expired credentials are refused consistently. Login checks current account state after password verification; concurrent failures count toward lockout. WebSocket terminals and provider consoles stop forwarding after session revocation.' },
      { type: 'security', text: 'Authenticator codes are accepted once across enrollment, login and privileged confirmation. MFA challenges allow five attempts and share an account cooldown across factor endpoints.' },
      { type: 'improvement', text: 'Configure a reachable PUBLIC_URL before deployment. Pending MFA logins must restart after upgrade; enrolled authenticators with synchronized clocks may need up to 60 seconds for a fresh code. Known image findings remain documented.' },
    ] },
    { version: '8.96.8', date: '2026-09-20', title: 'Cleanup recovery and quota lifetime', changes: [
      { type: 'security', text: 'Manual, fleet and disk-pressure cleanup coordinate with container replacements and egress recovery. Pending recovery blocks cleanup; the configured helper image is preserved while pruning.' },
      { type: 'fix', text: 'An uncertain cleanup result retains its reservation for operator review. Deleting an individual image no longer implicitly prunes untagged parent images.' },
      { type: 'fix', text: 'Long HTTP quota windows retain their history until the configured expiry. Requests traversing multiple routers consume the shared API quota once, while route-specific limits remain enforced.' },
      { type: 'improvement', text: 'Updated EN/RO cleanup guidance explains recovery and manual CLI limits. All replicas sharing a daemon must use the new coordination protocol; external Docker commands bypass it.' },
    ] },
    { version: '8.96.7', date: '2026-09-20', title: 'HTTP trust and HA lease enforcement', changes: [
      { type: 'security', text: 'Client IPs follow the configured proxy policy; SSO checks the connected proxy. Untrusted forwarding headers can no longer change audit or rate-limit identities.' },
      { type: 'security', text: 'Changing resource URLs cannot create fresh API quotas. If Redis cannot verify a quota within three seconds, protected requests return 503 instead of bypassing the limit.' },
      { type: 'fix', text: 'An old HA leader cannot overwrite another replica\'s lease. Local expiry, disconnect handling and ownership-safe shutdown stop stale leadership; Redis profiles no longer evict leases.' },
      { type: 'improvement', text: 'Review proxy IP/CIDR settings and shared API limits before rollout. HA coordination does not cancel already-started external work; known image findings and remaining audit work stay documented.' },
    ] },
    { version: '8.96.6', date: '2026-09-20', title: 'Egress capability and shared-policy protection', changes: [
      { type: 'security', text: 'Filtered workloads must explicitly drop NET_RAW, which Docker grants by default. Applying filters and authorizing proxy connections refuse this packet-socket bypass; the network audit now reports it.' },
      { type: 'fix', text: 'Unapply preserves a shared firewall table when another active container or stack policy needs it. The UI explains retained filters, and disabling one policy preserves the others.' },
      { type: 'improvement', text: 'Legacy rules remain inspectable and removable. EN/RO guidance covers capability changes, shared policies and recovery. IPv6/non-TCP and other documented audit limitations remain open.' },
    ] },
    { version: '8.96.3', date: '2026-09-20', title: 'Recoverable container updates', changes: [
      { type: 'fix', text: 'Update, safe update, pipeline and rollback retain the original container until the replacement passes verification and the audit is saved. Failures attempt to restore the original.' },
      { type: 'security', text: 'A Docker daemon reservation prevents competing replacements. Interrupted operations keep a recovery journal and require explicit reconciliation; reservations never expire automatically.' },
      { type: 'fix', text: 'Anonymous volume identities, healthchecks and configured network addresses/aliases are preserved. A missing historical data volume blocks rollback. Shared application-data writes still require independent backups.' },
      { type: 'improvement', text: 'Single-container updates use the selected Docker host, including Compose-labelled containers. EN/RO recovery guidance and cleanup warnings explain retained resources.' },
    ] },
    { version: '8.96.2', date: '2026-09-20', title: 'Security audit checkpoint', changes: [
      { type: 'security', text: 'SSH and Git connections verify server identity; LDAP requires verified LDAPS or StartTLS, and providers require verified HTTPS. Existing trust-bypass configurations need migration.' },
      { type: 'security', text: 'LDAP passwords and rollback snapshots are encrypted. Container authorization, image admission, CSRF and HTML escaping have additional checks.' },
      { type: 'improvement', text: 'Updated dependencies and browser libraries; saved inventory views now support their full workflow. Docker Scout is temporarily excluded with explanations; Trivy and Grype remain available.' },
      { type: 'security', text: 'Known image vulnerabilities and remaining audit work are documented. Public image publication remains gated; this checkpoint does not certify the entire project as secure.' },
    ] },
    { version: '8.96.1', date: '2026-08-21', title: 'One unreadable host no longer takes the fleet down', changes: [
      { type: 'fix', text: 'If the stored credentials of any single host could not be decrypted — the usual cause is ENCRYPTION_KEY having been changed after that host was added — the active-host list collapsed to just the local host. Stats collection and event streams then stopped silently for every other host. Hosts are now read one at a time, so an unreadable host affects only itself.' },
      { type: 'fix', text: 'Such a host now reports what is wrong and what to do about it, naming the host, instead of a generic 500 the UI could not explain. Re-enter the credentials for that host on the Hosts page to restore it.' },
      { type: 'fix', text: 'The Dashboard no longer discards the whole page when one of containers, images or volumes fails to load. Whatever loaded is shown, a failed tile stays blank rather than reading zero, and the error banner now states the actual reason.' },
    ] },
    { version: '8.96.0', date: '2026-08-11', title: 'Diagnostic Sessions', changes: [
      { type: 'feature', text: 'A new Diagnostics page answers "what was happening at 14:32?" — containers and VMs on one shared time axis, with events, health transitions and audit entries marked on it.' },
      { type: 'feature', text: 'Sessions are retrospective and read-only: they store which subjects over which window, and re-read metrics you already collect. Creating one costs no extra sampling.' },
      { type: 'improvement', text: 'Missing data renders as a break in the line, never as zero, and a counter that resets when a container restarts breaks the line instead of drawing a cliff.' },
      { type: 'improvement', text: 'If the clocks of the sources disagree by more than two seconds you are told by how much. The offset is reported, never silently corrected.' },
    ] },
    { version: '8.95.1', date: '2026-08-11', title: 'Three deferred defects', changes: [
      { type: 'security', text: 'Per-stack permissions were ignored on container start, stop, restart, kill, pause, unpause and remove: every container resolved to the standalone bucket. Global admins were unaffected; if you grant per-stack permissions to non-admins, review those grants after upgrading, because they now apply.' },
      { type: 'security', text: 'Exporting a container as a run command or Compose file no longer emits its secrets verbatim. Values behind secret-shaped keys are masked, everything is shell-escaped, and a note says what was replaced.' },
      { type: 'fix', text: 'The Redis client in HA mode no longer logs after it has been discarded, which was making the test suite intermittently red for reasons unrelated to the tests it failed.' },
    ] },
    { version: '8.95.0', date: '2026-08-11', title: 'Wasm as a first-class isolation class', changes: [
      { type: 'fix', text: 'A container backed by a WebAssembly runtime was reported as SHARED KERNEL — the opposite of the truth — and on a host that also had gVisor the posture check advised moving it there, which is a downgrade. Isolation is now an ordered class: Wasm outranks sandboxed outranks standard.' },
      { type: 'feature', text: 'The System page now groups a host\'s OCI runtimes into Standard, Sandboxed and Wasm — the panel the Wasm guide has described since v8.9.5 but which was never built.' },
      { type: 'feature', text: 'A Wasm image is identified by its platform, and you are warned when the host has no Wasm runtime to run it — before you hit "exec format error" instead of after.' },
      { type: 'improvement', text: 'Runtime name matching is anchored, so "spinnaker" no longer counts as Spin, and youki is classified as a standard runtime rather than a sandboxed one.' },
      { type: 'fix', text: 'Container stats no longer throw on a partial payload, which previously left the container without metrics indefinitely.' },
    ] },
    { version: '8.94.0', date: '2026-08-10', title: 'CLI transparency and isolation posture', changes: [
      { type: 'feature', text: 'Destructive and bulk container actions now show the equivalent docker command before you confirm them, with a copy button.' },
      { type: 'feature', text: 'Audit entries for container actions carry the equivalent command, so an incident review reads like a shell history instead of a list of verbs.' },
      { type: 'security', text: 'Command arguments are shell-escaped and secret-shaped environment values are masked, in the service itself, so every caller inherits both.' },
      { type: 'feature', text: 'Every container detail page now shows which OCI runtime actually backs the container and, when it can reach past that runtime, exactly how.' },
      { type: 'security', text: 'A new posture check flags containers with host-level reach that are still on the shared-kernel runtime, but only where the host already has a sandboxed runtime such as Kata or gVisor registered.' },
      { type: 'improvement', text: 'Disabled seccomp, AppArmor or SELinux confinement and Docker-socket mounts are reported per container for the first time.' },
    ] },
    { version: '8.93.0', date: '2026-08-06', title: 'Signed Compose blueprint catalog', changes: [
      { type: 'feature', text: 'A curated Compose Catalog now provides owned, support-classified blueprints and immutable semantic versions pinned to OCI SHA-256 digests.' },
      { type: 'security', text: 'Publication and restoration require live Cosign verification against an explicit signer identity; typed inputs accept secret references but never inline secret material.' },
      { type: 'feature', text: 'Operators can review deterministic parameter, override and plan hashes, compare versions, and idempotently create a stopped OCI application definition.' },
      { type: 'security', text: 'Deployment remains a separate Docker Compose dry-run and explicit confirmation, so catalog actions cannot silently start or change workloads.' },
    ] },
    { version: '8.92.0', date: '2026-08-05', title: 'Trusted bootc workstation fleet', changes: [
      { type: 'feature', text: 'Docker Dash now inventories Foreman/Katello workstations, evaluates security and bootc drift posture, and maps location or host-group evidence to Edge Sites.' },
      { type: 'security', text: 'Digest-pinned OCI inspection combines bootc detection, bounded provenance and SBOM/referrer evidence with explicit Cosign signer policy and cryptographic verification.' },
      { type: 'feature', text: 'Held, canary and stable channels feed immutable update or rollback plans with search, filters, promotion history and administrator workflow visibility.' },
      { type: 'security', text: 'Foreman execution remains independently default-off and requires verified TLS, an allowlisted template contract, fresh evidence, typed confirmation and exact post-read digest verification.' },
    ] },
    { version: '8.91.4', date: '2026-08-02', title: 'Scoped JIT for critical provider operations', changes: [
      { type: 'security', text: 'Forced VM power, snapshot revert/delete and VM migration now have exact JIT permissions behind a separate default-off rollout gate.' },
      { type: 'security', text: 'Claimed grants are bound to user, endpoint, organization/provider scope, permission and expiry; raw tokens stay out of operation bodies and audits.' },
      { type: 'improvement', text: 'The VM UI can authorize and retry a protected mutation without changing its original idempotency key.' },
    ] },
    { version: '8.91.3', date: '2026-08-02', title: 'Automatic secret-reference admission', changes: [
      { type: 'security', text: 'Infrastructure manifests, workflow jobs and onboarding templates now reject inline secret material automatically before persistence.' },
      { type: 'security', text: 'Vault/KMS URIs, exact environment references, Kubernetes secretKeyRef/secretRef and named Compose secrets are recognized through one bounded inspector.' },
      { type: 'improvement', text: 'Admission and audit evidence contains document/reference hashes and counts only; it starts no provider or network work and never copies submitted values.' },
    ] },
    { version: '8.91.2', date: '2026-08-02', title: 'Search across Compose and Git stacks', changes: [
      { type: 'feature', text: 'Stacks now has the same compact, debounced search experience as Images.' },
      { type: 'improvement', text: 'One query matches stack names, services, containers, images, status, repositories, branches and commit identifiers without refetching the API.' },
      { type: 'improvement', text: 'Search remains active across stack tabs and refreshes, with localized English and Romanian labels and a dedicated no-results state.' },
    ] },
    { version: '8.84.0', date: '2026-07-31', title: 'Privileged access and compliance controls', changes: [
      { type: 'security', text: 'B169–B178 add rate-limited local-TOTP step-up, four-eyes JIT and one-time permission/user/scope-bound tokens.' },
      { type: 'security', text: 'Ticketed break-glass uses independent approval, activation, expiry, closure and review while remaining a scoped envelope rather than a temporary login account.' },
      { type: 'security', text: 'Console metadata recording is implicit; screen policy records consent and a policy reference but stores no screen or audio media.' },
      { type: 'feature', text: 'Classification-aware JSON/PDF evidence is installation-signed, redacted by policy and stored only as hash/signature/summary.' },
      { type: 'improvement', text: 'Ten explicit permissions integrate the existing custom-role and scope hierarchy with mappings and ransomware-recovery evidence.' },
    ] },
    { version: '8.83.0', date: '2026-07-31', title: 'Provider security lifecycle', changes: [
      { type: 'security', text: 'B159–B168 add closed-schema virtual-hardware, protocol, certificate-trust and exposure evidence without implicit provider scans.' },
      { type: 'feature', text: 'Exact version/build matches from the official advisory catalog create CVE findings with severity, exposure-based priority and confidence.' },
      { type: 'security', text: 'Owned expiring exceptions and hash-bound dry-run remediation plans require compensating controls, dependencies and verified rollback.' },
      { type: 'security', text: 'Low-risk execution remains separately gated and requires typed confirmation, a mutation-free canary, an injected adapter and post-read verification.' },
      { type: 'improvement', text: 'Certificate renewal state is projected without PEM, while secret-reference validation stores only document/reference hashes and rejects inline credentials.' },
    ] },
    { version: '8.82.0', date: '2026-07-31', title: 'DR objectives and provider security assurance', changes: [
      { type: 'feature', text: 'B149–B158 add workload RPO/RTO outcomes, isolated DR-test readiness and versioned provider security assurance packs.' },
      { type: 'security', text: 'Secure Boot, vTPM, encryption, confidential-compute and hardening facts are closed-schema evidence; absence remains unknown, never compliant.' },
      { type: 'security', text: 'The KMS registry stores credential-free HTTPS origins and symbolic secret references without returning credentials or starting a network probe.' },
      { type: 'feature', text: 'Confidential-VM preflight binds fresh image, host, encryption and key-provider evidence to an expiring plan that cannot authorize VM creation.' },
      { type: 'improvement', text: 'Security evidence and registry writes are endpoint-scoped, administrator-only, escaped and audited; new provider collection remains fail-closed.' },
    ] },
    { version: '8.81.0', date: '2026-07-31', title: 'Restore and replication depth control plane', changes: [
      { type: 'feature', text: 'B139–B148 now share one recovery surface spanning scheduled restore drills, advanced restore evidence, replication policy drafts and DR runbooks.' },
      { type: 'security', text: 'File catalogs accept metadata only, reject traversal and bind every manifest to a canonical recovery point without storing or serving backup content.' },
      { type: 'feature', text: 'File, instant, differential and cross-site copy preflights persist capability evidence, safety constraints, expiry and deterministic plan hashes.' },
      { type: 'security', text: 'Replication policies are versioned drafts with canonical workload/storage scope; provider configuration and real failover/failback remain explicitly unavailable.' },
      { type: 'improvement', text: 'Protection groups, dependency-ordered runbooks and immutable rehearsal evidence remain integrated while every new control stays default-off.' },
    ] },
    { version: '8.80.0', date: '2026-07-31', title: 'Virtualization operations and backup control plane', changes: [
      { type: 'feature', text: 'Saved VM inventory views and scheduled provider actions add per-user persistence, cron/timezone/blackout awareness and durable operation dispatch.' },
      { type: 'feature', text: 'Snapshot-growth and repository-health monitoring add freshness, transition alerts and bounded probes with explicit data-plane boundaries.' },
      { type: 'feature', text: 'Dependency, reachability, MTU, bond/LAG, load-balancer, public-IP and intent controls add evidence-bound analysis and planning; guarded NIC link control stays default-off.' },
      { type: 'security', text: 'B129–B138 backup execution contracts bind scope, concurrency, bandwidth, encryption, immutability and integrity evidence; only Proxmox has a real executor.' },
      { type: 'improvement', text: 'The 450-feature virtualization registry is now CI-gated, while shared control-plane navigation and dialogs improve keyboard and accessibility behavior.' },
    ] },
    { version: '8.79.0', date: '2026-07-30', title: 'Guarded network and segmentation control plane', changes: [
      { type: 'feature', text: 'NIC attach validates model, VLAN, MAC and IP evidence; detach blocks management, last-interface, boot and guest-dependent removal.' },
      { type: 'feature', text: 'Immutable mapping profiles and VLAN, trunk, QinQ, VXLAN and tenant VPC/subnet plans add capability, version, MTU and blast-radius gates.' },
      { type: 'security', text: 'IPAM, DHCP and DNS plans bind ownership, expected version and conflict state while reusing signed connector plans without external calls.' },
      { type: 'security', text: 'Security-group changes require atomic capability, management lockout checks and rollback; NSX, Flow, PVE, Neutron and OVN evidence is normalized read-only.' },
      { type: 'feature', text: 'Staged app/tag/identity microsegmentation and retained five-tuple flow batches add approvals and visibility without raw payloads or implicit enforcement.' },
    ] },
    { version: '8.78.0', date: '2026-07-30', title: 'Advanced storage control plane', changes: [
      { type: 'feature', text: 'Digest-verified VMDK, VHDX, QCOW2, RAW and VHD conversion plans bind read-only source, capacity, tooling and validation evidence without starting disk I/O.' },
      { type: 'feature', text: 'Storage policy inventory/assignment, latency heatmaps and multipath observations add compliance, compatibility, downtime and correlated health evidence.' },
      { type: 'security', text: 'Orphan cleanup, QoS, tiering and general storage changes remain hash-bound plans with dependency, ownership, blast-radius, precheck and rollback gates.' },
      { type: 'feature', text: 'HTTPS object-store registration uses secret-manager references; Ceph, Longhorn, vSAN, S2D and AOS health adapters normalize capacity, components, resync and fault domains.' },
      { type: 'improvement', text: 'Governance exposes 15 storage capabilities and reuses guarded snapshot consolidation and shared-disk topology with zero implicit provider mutation.' },
    ] },
    { version: '8.77.0', date: '2026-07-30', title: 'Evidence-bound recovery and lifecycle closure', changes: [
      { type: 'feature', text: 'High Availability now visualizes opaque recovery dependency nodes, explicit edges and acyclic topological waves.' },
      { type: 'improvement', text: 'Xen/XAPI start order and delay feed recovery timing; provider priority groups remain an explicitly low-confidence fallback.' },
      { type: 'security', text: 'Cycles, self/missing dependencies and unavailable readiness durations block or qualify the plan instead of producing invented times.' },
      { type: 'improvement', text: 'Research tracking now reflects shipped host evacuation, HA/affinity/placement and controlled rebalance workflows.' },
      { type: 'feature', text: 'The lifecycle ledger now recognizes guarded create/attach, detach-retain, owned-volume delete, grow-only resize and datastore movement as delivered.' },
    ] },
    { version: '8.76.0', date: '2026-07-30', title: 'Governed content and VM mobility', changes: [
      { type: 'feature', text: 'Image replication and immutable semantic template versions add digest, ownership, compatibility, capacity, progress and verification contracts.' },
      { type: 'security', text: 'Adjacent-stage template promotion, production approvals and owner-notified VM leases keep destructive stop/delete behavior explicit and separately approved.' },
      { type: 'feature', text: 'Official guest-agent commands use digest-only script references; console profiles cover noVNC, WebMKS, serial and native SPICE handoff through the protected gateway.' },
      { type: 'feature', text: 'Live, cold and storage controls reuse durable vm.migrate, while cross-pool/provider plans bind mappings, identity boundaries and migration-factory evidence.' },
      { type: 'improvement', text: 'Bandwidth windows, weighted fair queues, native-state cancel/force-complete gates and stage-aware rollback plans complete advanced migration operations.' },
    ] },
    { version: '8.75.0', date: '2026-07-30', title: 'Platform inventory and image lifecycle contracts', changes: [
      { type: 'feature', text: 'Cursor-aware common events and strict delta inventory sync add deduplication, hash-only changes and explicit gap rejection across providers.' },
      { type: 'feature', text: 'Dynamic resource collections, typed/versioned metadata and relationship impact graphs add reusable inventory context with bounded selectors and optimistic concurrency.' },
      { type: 'improvement', text: 'Advisory hygiene scans detect missing owners, detached disks and unused images; endpoint rate budgets calculate adaptive concurrency without starting cleanup or provider work.' },
      { type: 'feature', text: 'Linked clone plans, immutable guest customization profiles and scored flavor mappings close the remaining reusable provisioning contracts.' },
      { type: 'security', text: 'The image library groups digest provenance, while resumable imports store chunk/checksum receipts and conversion plans only—no image bytes, provider mutation or implicit execution.' },
    ] },
    { version: '8.74.0', date: '2026-07-30', title: 'Guarded migration factory', changes: [
      { type: 'feature', text: 'Migration assessment normalizes source VMs, dependencies and blockers and ranks target candidates using capacity, compatibility, network and storage scores.' },
      { type: 'security', text: 'The fixed conversion subprocess receives formats and checksums only, has no input path/network/environment, and does not execute qemu-img or virt-v2v or perform disk I/O.' },
      { type: 'feature', text: 'Network and storage maps bind VLAN/CIDR/security/IP and datastore/policy/tier/capacity translations; isolated test-clone evidence gates dependency-aware waves.' },
      { type: 'security', text: 'Cutover requires ready assessment/waves, validated clone, approval hash and exact confirmation. Rollback is preconditioned; neither exposes an execute endpoint.' },
      { type: 'feature', text: 'Hash-bound evidence reports retain references, timings, tests and approvals, while the legacy Xen assistant guides xm/xl/Xend workloads toward XAPI/XCP-ng.' },
    ] },
    { version: '8.73.0', date: '2026-07-30', title: 'Signed connector marketplace and integration contracts', changes: [
      { type: 'security', text: 'Connector marketplace entries require canonical Ed25519 signatures and declare publisher, support level, domains, products and exact allowed HTTPS hosts.' },
      { type: 'feature', text: 'CMDB ownership plans, ITSM approval/change-window gates, normalized SIEM events and provider-native secret references add bounded enterprise integration contracts.' },
      { type: 'feature', text: 'IPAM/DNS lifecycle plans retain ownership and expected-version guards; backup adapters normalize job/recovery visibility and monitoring targets allowlist metrics and labels.' },
      { type: 'security', text: 'Event-bus publications are schema-bound plans. Generic OpenAPI prototypes enforce signed host plus operation/query/body allowlists and start no network call.' },
      { type: 'improvement', text: 'A dedicated Connector Marketplace governance tab exposes signed entries, domain coverage and a zero-implicit-execution contract ledger.' },
    ] },
    { version: '8.72.0', date: '2026-07-30', title: 'Advanced performance and signed provider plugins', changes: [
      { type: 'feature', text: 'VM compatibility scans compare recorded CPU, memory and device requirements with target host and provider-version evidence without starting migration or placement.' },
      { type: 'feature', text: 'Controlled hardware benchmarks, colocated noisy-neighbor correlation and direction-aware before/after comparison add explicit evidence and regression thresholds.' },
      { type: 'improvement', text: 'Batch, database, VDI, latency and AI workload profiles evaluate desired performance thresholds against the latest bounded sample with no reconfiguration.' },
      { type: 'security', text: 'Provider plugin manifests require canonical Ed25519 verification; exact-hash, risk-aware permission consent and core/API/schema/capability checks gate enablement.' },
      { type: 'security', text: 'Sandbox probes use a fixed, resource-bounded JSON-RPC subprocess that loads no plugin code or endpoint and returns no payload; health telemetry accepts aggregates only.' },
    ] },
    { version: '8.71.0', date: '2026-07-30', title: 'Hardware devices and accelerator control plane', changes: [
      { type: 'feature', text: 'Memory-tier and PCI inventory records DRAM/NVMe use and hit rate plus IOMMU groups, reset/ACS readiness, PF/VF relationships, drivers, health and mappings.' },
      { type: 'feature', text: 'Host-scoped PCI and SR-IOV allocation plans include NUMA, migration and HA constraints; VF auto-selection avoids existing plans and release never performs provider detach.' },
      { type: 'feature', text: 'GPU inventory, full-device plans and licensed vGPU profile allocation enforce physical-device conflicts and shared-profile capacity.' },
      { type: 'improvement', text: 'Bounded GPU telemetry covers SM, memory, encoder, ECC and throttle evidence; accelerator reservations reject overlapping full/profile windows and expire automatically.' },
      { type: 'security', text: 'USB ownership and mobility caveats remain evidence-only. Credential-shaped fields fail closed, every write is audited and no attach, detach or provider apply endpoint exists.' },
    ] },
    { version: '8.70.0', date: '2026-07-30', title: 'Hardware and performance evidence foundation', changes: [
      { type: 'feature', text: 'A normalized host inventory records CPU, NUMA, RAM, NIC, HBA, disk, GPU and BMC model evidence with bounded provenance and compatibility tags.' },
      { type: 'feature', text: 'Cluster views compare hardware tags and CPU common/extra/missing features; the CPU policy editor produces a provider-aware, hash-bound desired plan with blockers and no apply endpoint.' },
      { type: 'feature', text: 'NUMA topology links CPUs, memory, devices and workload placement, while per-VM fit analysis identifies oversized single-node layouts, cross-node pinning and remote devices.' },
      { type: 'improvement', text: 'CPU pinning and real-time workload views expose dedicated/shared pools, conflicts, isolation, hugepages, latency sensitivity, ballooning and swap checks.' },
      { type: 'security', text: 'Hugepage and memory-overcommit dashboards are evidence-only. Credential-shaped fields are rejected and no BIOS, EVC, device, pinning or memory provider mutation can be started.' },
    ] },
    { version: '8.69.0', date: '2026-07-30', title: 'Accessible and explainable self-service experience', changes: [
      { type: 'feature', text: 'Project administrators can request time-bound quota increases through the existing approval workflow; approved limits become expiring grants and never bypass separation of duties.' },
      { type: 'feature', text: 'Organization/project branding and provider-version-action contextual guidance make the portal recognizable while keeping logos and help links same-origin or HTTPS-only.' },
      { type: 'security', text: 'Guided troubleshooting builds a hash-bound, redacted support bundle, an evidence checklist and a read-only next safe test without exposing request values, resource references or raw errors.' },
      { type: 'improvement', text: 'Recommendations now explain reason, evidence, confidence, impact and undo; keyboard VM controls, mobile incident cards and acknowledge/pause-only actions improve safe operation across devices.' },
      { type: 'feature', text: 'CI now gates 11-language safety copy and accessibility contracts. Optional feedback remains off by default and stores only allowlisted daily aggregates locally, with no network transmission.' },
    ] },
    { version: '8.68.0', date: '2026-07-30', title: 'Infrastructure self-service catalog and request workflow', changes: [
      { type: 'feature', text: 'The global command palette now searches permission-filtered projects, catalog offerings and requests, and explains unavailable safe actions; a server-persistent basket spans VM and container pages with compatibility preview.' },
      { type: 'feature', text: 'A curated VM/application/cluster catalog adds owners, immutable version hashes, changelogs, compatibility metadata and explicit draft/published/deprecated/retired lifecycle.' },
      { type: 'feature', text: 'Schema-driven conditional request forms validate bounded, secret-free inputs and show project quota impact plus an estimated cost before submission.' },
      { type: 'security', text: 'The approval inbox binds risk, normalized diff, expiry, cost and requester context to the existing separation-of-duties approval engine; every state transition is retained in an ordered fulfillment timeline.' },
      { type: 'feature', text: 'Project users can request catalog-scoped VM creation and policy-allowed power, snapshot or console actions without seeing fabric targets; approved work reuses provider preflight and the durable operation engine.' },
    ] },
    { version: '8.67.0', date: '2026-07-29', title: 'Edge continuity and unified infrastructure experience', changes: [
      { type: 'security', text: 'Four-eyes disaster declarations freeze site mutations, queue bounded notifications and activate signed local assessment runbooks; resolution requires exact site confirmation and hashed evidence.' },
      { type: 'feature', text: 'Signed offline backup seed manifests support verified chunks and monotonic delta checkpoints, while fleet compliance exports only aggregate control states and withholds raw site evidence.' },
      { type: 'security', text: 'Rack, power, network and storage fault-domain risk stays assessment-only; single-use hardware-bound enrollment bootstraps certificate identity without generating or returning private keys.' },
      { type: 'feature', text: 'The unified infrastructure home combines permission-filtered endpoint health, persisted VM/container/Kubernetes evidence, risks, rated cost and recent changes; navigation now follows healthy permitted provider endpoints.' },
      { type: 'improvement', text: 'Resource details standardize Overview/Actions/Tasks/Events/Audit, action blockers identify capability/policy/state/permission causes, and Activity Center adds durable task summaries, cancellation counts and backend deep links.' },
    ] },
    { version: '8.66.0', date: '2026-07-29', title: 'Edge sovereignty and resilient remote operations', changes: [
      { type: 'security', text: 'Fail-closed residency rules persist inventory/log/metric/backup decisions and block sync plans outside the permitted jurisdiction.' },
      { type: 'security', text: 'Disconnected identity stores assertion hashes only, bounds normal/emergency TTL and scopes, and requires four-eyes activation without returning tokens.' },
      { type: 'feature', text: 'Site-local vault adapters store references only and issue signed, five-minute-or-less secret-resolution plans for the edge agent.' },
      { type: 'feature', text: 'Single-node caveats, quorum/witness/failure-domain views and CPU/memory/storage reservations provide small-cluster resilience evidence without apply.' },
      { type: 'security', text: 'Serial/text-first console, signed remote-hands checklists and Redfish/IPMI inventory lead to safeguarded, approved JIT BMC recovery at the edge—never central execution.' },
    ] },
    { version: '8.65.0', date: '2026-07-29', title: 'Edge and disconnected operations foundation', changes: [
      { type: 'feature', text: 'Edge sites bind registered hosts to IANA timezone, region, jurisdiction, local owner, trust roots and expected-disconnect-aware health.' },
      { type: 'security', text: 'Offline intents are HMAC-signed, expiring, action-allowlisted and reconnect-revalidated; the central service has no intent executor.' },
      { type: 'feature', text: 'Replay-safe heartbeats and deflate-raw store-and-forward batches provide cursors, deduplication, byte budgets and inventory/events-first ordering.' },
      { type: 'security', text: 'Agent profiles restrict signed runbooks; canary/stable/held update plans require trusted offline bundle and rollback evidence and expose no apply.' },
      { type: 'feature', text: 'Private-key-free bootstrap and OCI/ISO/template/package/docs mirror manifests retain digests and external signature evidence without implicit downloads.' },
    ] },
    { version: '8.64.0', date: '2026-07-29', title: 'Unified Kubernetes application platform', changes: [
      { type: 'feature', text: 'A common VM/pod topology links namespace, Service, node, PVC/DataVolume and Multus resources; normalized metrics attribute virt-launcher usage and node contention.' },
      { type: 'feature', text: 'Quota, NetworkPolicy, admission and ownership-label evidence join cluster version, node, addon, API-group and OpenShift upgrade readiness.' },
      { type: 'security', text: 'Flux/Argo-aware VM GitOps rejects credential-bearing sources and inline secrets, compares drift and stops after dryRun=All; admission evaluations never enforce.' },
      { type: 'feature', text: 'Curated AKS Arc, NKE, OpenShift, CloudStack CKS and Rancher workflows create precheck-blocked local plans with no provider executor.' },
      { type: 'feature', text: 'Modernization maps, OCI/VM provenance and unified Compose/Kubernetes/KubeVirt application environments are bounded and hash-idempotent.' },
    ] },
    { version: '8.63.0', date: '2026-07-29', title: 'KubeVirt storage and network convergence', changes: [
      { type: 'feature', text: 'CDI DataVolume inventory and a guarded HTTPS/registry/PVC/upload wizard expose source, storage, checksum, phase and progress evidence.' },
      { type: 'feature', text: 'OpenShift templates plus KubeVirt instancetypes/preferences can plan VM creation after parameter, namespace, storage and Multus validation.' },
      { type: 'security', text: 'DataVolume/VM creation requires dryRun=All, hash-bound four-eyes approval, typed confirmation, fresh validation, durable events and fingerprinted read-back.' },
      { type: 'feature', text: 'Live-migration policy and node-drain awareness cover bandwidth, concurrency, timeouts, eviction strategy and non-migratable blockers without implicit apply.' },
      { type: 'feature', text: 'CSI snapshots, Multus mappings, redacted NMState health and VM Service/Route/Ingress exposure provide live and persisted convergence evidence.' },
    ] },
    { version: '8.62.0', date: '2026-07-29', title: 'Sustainability and KubeVirt convergence', changes: [
      { type: 'feature', text: 'Power and energy telemetry plus carbon factors feed W/VM, W/workload, idle-waste, emissions and coverage dashboards with provenance.' },
      { type: 'feature', text: 'Carbon-aware scheduling and TCO comparisons enforce hard operational constraints while starting no move, schedule, purchase or billing action.' },
      { type: 'feature', text: 'KubeVirt capability discovery and normalized VM/VMI/migration inventory distinguish unsupported APIs from RBAC-obscured unknown evidence.' },
      { type: 'feature', text: 'OpenShift Virtualization and Harvester views expose routes, projects, operators, RBAC, images, networks, backups and Longhorn state read-only.' },
      { type: 'security', text: 'The VirtualMachine-only YAML editor blocks identity/status/inline secrets and provides diff plus server dryRun=All; no Apply endpoint exists.' },
    ] },
    { version: '8.61.0', date: '2026-07-29', title: 'FinOps optimization and capacity', changes: [
      { type: 'feature', text: 'Budget threshold notifications and scoped cost anomalies use idempotent rating-run evidence, forecast context and confidence.' },
      { type: 'feature', text: 'Idle, oversized and zombie detectors include ownership, criticality, coverage, peak and protection guards and never remediate implicitly.' },
      { type: 'security', text: 'Off-hours automation requires an automate policy, payload-bound approval, durable operation, typed phrase and verified registered adapter.' },
      { type: 'feature', text: 'Reserved capacity and N+1 consolidation compare headroom, commitments, failure reserve and utilization without purchasing or removing hosts.' },
      { type: 'feature', text: 'Capacity forecasts explain when and what to purchase; placement ranks cost, performance, resilience and compliance without moving workloads.' },
    ] },
    { version: '8.60.0', date: '2026-07-29', title: 'FinOps cost foundation', changes: [
      { type: 'feature', text: 'An immutable resource ledger separates allocated and used vCPU, RAM, storage, GPU and IP/network quantities with source evidence.' },
      { type: 'feature', text: 'Versioned private-cloud, licensing, storage, network and GPU cost models retain exact windows, currencies, confidence and provenance.' },
      { type: 'improvement', text: 'Priority tag rules map resources into business unit, application, environment, cost center, project and site without modifying providers.' },
      { type: 'feature', text: 'Showback preserves formula and provenance per rated line; deterministic CSV/JSON chargeback exports create no billing transactions.' },
      { type: 'feature', text: 'Monthly and quarterly budgets compare global or scoped spend while threshold alerting remains explicitly reserved for the next batch.' },
    ] },
    { version: '8.59.0', date: '2026-07-29', title: 'Lifecycle assurance, content and support', changes: [
      { type: 'security', text: 'Certificate renewal uses immutable plans, payload-bound approval, durable-operation evidence, registered apply/verify adapters and approved rollback behavior.' },
      { type: 'feature', text: 'License entitlements map opaque contract references to resources and generate idempotent capacity, expiry and usage-forecast alerts.' },
      { type: 'security', text: 'Canonical host snapshots redact secret-shaped fields before persistence; diffs, drift policies and versioned host profiles produce advisory compliance evidence.' },
      { type: 'feature', text: 'Air-gap mirrors accept only requested, trusted signed artifacts and have no direct-download fallback when an adapter is absent.' },
      { type: 'feature', text: 'Multi-node support bundles are bounded, redacted, checksummed and expiring; six-category post-upgrade validation fails closed on required missing checks.' },
    ] },
    { version: '8.58.0', date: '2026-07-29', title: 'Lifecycle maintenance and compatibility operations', changes: [
      { type: 'feature', text: 'Maintenance plans model bounded waves, owner and availability constraints, evacuation readiness and immutable hash-bound approvals.' },
      { type: 'feature', text: 'Rolling cluster, guest-tools and VM hardware campaigns advance stage-by-stage only after a durable provider operation succeeds and post-verification passes.' },
      { type: 'security', text: 'Live-patch apply/verify requires a matching timed approval, durable operation and typed confirmation; unsupported adapters remain explicit and no reboot is inferred.' },
      { type: 'feature', text: 'Kernel, hypervisor, toolstack and vendor reboot signals join official firmware and exact driver compatibility evidence in one lifecycle view.' },
      { type: 'feature', text: 'Certificate ownership covers endpoints, services and hosts with expiry thresholds, escalation and maintenance dependencies; reminder evaluation starts zero renewals.' },
    ] },
    { version: '8.57.0', date: '2026-07-29', title: 'Automation operations and lifecycle readiness', changes: [
      { type: 'feature', text: 'Calendar schedules understand cron, IANA timezones, holidays and blackout windows while producing idempotent evidence without automatically executing workflows.' },
      { type: 'security', text: 'Timed approvals escalate or expire without implicit apply; provider dry-runs are explicit about unsupported adapters and never fall back to mutation.' },
      { type: 'security', text: 'The JIT secret broker stores references only, enforces purpose/TTL, zeroes memory buffers and returns fingerprints rather than secret values.' },
      { type: 'feature', text: 'Five curated workflow DAGs cover maintenance, migration, verified backup, reviewed security remediation and upgrade readiness.' },
      { type: 'feature', text: 'Version/build inventory, GA/EOL/EOS registry, supported upgrade hops and official update catalogs feed expiring health/capacity/backup/compatibility/free-space prechecks.' },
    ] },
    { version: '8.56.0', date: '2026-07-29', title: 'Infrastructure delivery and GitOps safeguards', changes: [
      { type: 'feature', text: 'Storage/network manifests add explicit ownership and deletion protection; deterministic live import and semantic drift preserve unmanaged boundaries.' },
      { type: 'feature', text: 'Manual reconcile retains commit and diff evidence, revalidates fresh state, and can reference only existing durable provider operations.' },
      { type: 'improvement', text: 'Optional continuous controllers evaluate stored observations, deduplicate unchanged plans and pause when a pending plan conflicts with new live state.' },
      { type: 'feature', text: 'Pull-request previews, Terraform import/plan evidence and secret-reference-only Ansible inventory provide bounded IaC interoperability.' },
      { type: 'security', text: 'Terraform authorization starts no external process; runbook webhooks require encrypted HMAC secrets, bounded timestamps, event allowlists and unique nonces.' },
    ] },
    { version: '8.55.0', date: '2026-07-29', title: 'Infrastructure automation foundations', changes: [
      { type: 'feature', text: 'Secret-free VM, host and fabric manifests provide normalized, versioned desired state with hash-idempotent revisions.' },
      { type: 'feature', text: 'Immutable infrastructure plans classify create, update, delete, unchanged and blocked paths, then reject stale live-state or resource-version evidence before acceptance.' },
      { type: 'feature', text: 'Dependency DAGs and reverse-order compensation previews add reusable workflow semantics without starting provider actions.' },
      { type: 'improvement', text: 'Accepted plans link to the existing durable operation engine and surface retry, idempotency, lock and native-task evidence without exposing encrypted payloads.' },
      { type: 'security', text: 'Storage/network deletion is blocked pending dedicated safeguards; plan acceptance and compensation preview schedule zero provider mutations.' },
    ] },
    { version: '8.54.0', date: '2026-07-29', title: 'Advanced VM observability operations', changes: [
      { type: 'feature', text: 'Dynamic baselines, maintenance-aware dependency suppression, capacity forecasts and incident triage turn normalized VM evidence into bounded operational guidance.' },
      { type: 'feature', text: 'Versioned runbook mappings, explicit telemetry exports and SLO availability reports provide traceable operational follow-through.' },
      { type: 'security', text: 'Telemetry privacy applies sampling, label redaction, retention confirmation and residency checks before any explicit export delivery.' },
      { type: 'improvement', text: 'SLO maintenance exclusions merge overlapping windows so downtime and coverage are never double-counted.' },
      { type: 'improvement', text: 'Governance → Observability now exposes the complete control surface, including safe previews and separate confirmations for telemetry delivery and retention purge.' },
    ] },
    { version: '8.53.0', date: '2026-07-29', title: 'VM observability and event correlation', changes: [
      { type: 'feature', text: 'VM performance charts compare canonical CPU, memory, disk and network series across up to ten resources and include normalized event annotations.' },
      { type: 'feature', text: 'Contention, storage and network dashboards expose ready/steal/balloon/swap, latency/IOPS/queue/resync and throughput/drop/error/flow/MTU signals.' },
      { type: 'improvement', text: 'Cursor/watch/webhook/poll event adapters normalize caller-supplied evidence and deduplicate by native ID or fingerprint window while preserving repeat counts.' },
      { type: 'feature', text: 'Correlation and VM incident timelines combine normalized events, configuration audit, alerts and metric samples in one bounded evidence view.' },
      { type: 'security', text: 'Topology impact and metric+event+state rules are advisory and explainable; no provider collection or mutation is inferred or started.' },
    ] },
    { version: '8.52.0', date: '2026-07-29', title: 'Governance lifecycle and VM metrics foundation', changes: [
      { type: 'feature', text: 'Resource lease policies now enforce maximum TTL, renewal rights and cleanup ownership; expiry flags cleanup but never deletes provider resources.' },
      { type: 'security', text: 'Production resource assignment can require owner, service and cost center, while separation-of-duties reports detect conflicting direct and team roles.' },
      { type: 'feature', text: 'Access review campaigns recertify role/scope bindings and service accounts, and tenant offboarding requires a checksummed export plus multiple deletion gates.' },
      { type: 'feature', text: 'A canonical VM metric schema normalizes Proxmox, Xen, vSphere, Prometheus and Azure Monitor observations with explicit units and provenance.' },
      { type: 'improvement', text: 'Per-resource freshness, collection errors, adaptive polling and bounded cardinality policies are available in two new governance tabs and Prometheus metrics.' },
    ] },
    { version: '8.51.0', date: '2026-07-29', title: 'Compose mount and volume attribution', changes: [
      { type: 'feature', text: 'Compose stack storage now includes Docker-reported named-volume usage, counted once even when multiple services share the same volume.' },
      { type: 'improvement', text: 'Stack details identify managed versus external/unknown named volumes and show measurement coverage instead of implying missing values are zero.' },
      { type: 'feature', text: 'Each stack now summarizes bind mounts (writable and read-only) plus tmpfs mounts, with mount details on every service row.' },
      { type: 'security', text: 'The view remains read-only: it never scans host filesystems or mutates Docker. Bind mounts, logs and build cache are explicitly excluded from footprint calculations.' },
    ] },
    { version: '8.50.0', date: '2026-07-29', title: 'Identity and policy governance', changes: [
      { type: 'feature', text: 'Projects gain explicit network/public-IP, snapshot/backup and GPU/device quota accounting plus audited, time-bound quota increase requests.' },
      { type: 'feature', text: 'Identity & Policy adds domain-routed OIDC/SAML broker realms, SCIM 2.0 provisioning, short-lived service tokens and signed workload identity exchange.' },
      { type: 'feature', text: 'One/two-person approval policies bind approvals to the exact action and payload; change blackout windows deny matching mutations with a controlled emergency path.' },
      { type: 'security', text: 'Service secrets are hashed and shown once, workload assertions require pinned public JWKs and reject replay, SCIM cannot create global admins, and emergency exceptions require an admin ticket and reason.' },
    ] },
    { version: '8.49.0', date: '2026-07-29', title: 'Scoped governance foundation', changes: [
      { type: 'feature', text: 'Governance adds a permission catalog, custom roles, hierarchical scopes and inherited user/team delegation for site administration.' },
      { type: 'feature', text: 'Projects now support owners, members, active/suspended lifecycle, expiring single-use invitations and controlled ownership transfer.' },
      { type: 'improvement', text: 'CPU, memory and storage accounting reports current usage, soft warnings and transactional hard limits.' },
      { type: 'security', text: 'Invitation tokens are stored only as SHA-256 digests, delegated users cannot grant permissions they do not hold, and resource assignments never mutate provider resources.' },
    ] },
    { version: '8.48.0', date: '2026-07-29', title: 'Compose stack storage footprint', changes: [
      { type: 'feature', text: 'Compose stack details show image, writable-layer and root-filesystem sizes for each running or stopped container.' },
      { type: 'improvement', text: 'The stack summary counts shared images once and reports an approximate footprint only when Docker returned complete image and container coverage.' },
      { type: 'security', text: 'Sizing is read-only, requested only for the opened stack detail, and excludes volumes, logs and build cache.' },
    ] },
    { version: '8.47.0', date: '2026-07-29', title: 'Consolidated provider security evidence', changes: [
      { type: 'feature', text: 'Provider Security Posture now begins with a compact summary of existing capability, safeguard, gap, and freshness evidence.' },
      { type: 'improvement', text: 'The dashboard provides orientation without turning contract evidence into a security rating or compliance certification.' },
      { type: 'security', text: 'No additional provider, guest, network, or configuration operation is performed.' },
    ] },
    { version: '8.46.0', date: '2026-07-29', title: 'Posture evidence freshness', changes: [
      { type: 'feature', text: 'Provider Security Posture displays the returned capability-evidence timestamp, age band, and existing probe state.' },
      { type: 'improvement', text: 'Freshness is bounded to returned evidence, not presented as a provider-health guarantee.' },
      { type: 'security', text: 'The page does not force a refresh or run an additional endpoint probe.' },
    ] },
    { version: '8.45.0', date: '2026-07-29', title: 'Unsupported capability gap register', changes: [
      { type: 'feature', text: 'Provider Security Posture lists SDK capabilities explicitly declared unsupported, with their contract reasons.' },
      { type: 'improvement', text: 'Unsupported is made visible as a safety boundary instead of an error to bypass.' },
      { type: 'security', text: 'No provider CLI or compatibility fallback is invoked.' },
    ] },
    { version: '8.44.0', date: '2026-07-29', title: 'Workload lifecycle guardrail evidence', changes: [
      { type: 'feature', text: 'Provider Security Posture summarizes declared safeguards for VM power, snapshots, clone/create, and guest customization.' },
      { type: 'improvement', text: 'Lifecycle contract evidence is clearly distinct from an operation safety or completion result.' },
      { type: 'security', text: 'No VM power, snapshot, clone, create, or guest customization action is submitted.' },
    ] },
    { version: '8.43.0', date: '2026-07-29', title: 'Network-change guardrail evidence', changes: [
      { type: 'feature', text: 'Provider Security Posture summarizes declared network/NIC evidence bounds and common network-mutation state.' },
      { type: 'improvement', text: 'The view explicitly avoids implying routing, VLAN safety, firewall-policy, or isolation validation.' },
      { type: 'security', text: 'No NIC, bridge, VLAN, security group, or network configuration is changed.' },
    ] },
    { version: '8.42.0', date: '2026-07-29', title: 'Native task assurance evidence', changes: [
      { type: 'feature', text: 'Provider Security Posture summarizes declared durable-task, cancellation, post-verification, and revalidation properties.' },
      { type: 'improvement', text: 'Task-contract evidence remains distinct from task history, health, or reconciliation outcomes.' },
      { type: 'security', text: 'No provider task is started, cancelled, retried, or modified.' },
    ] },
    { version: '8.41.0', date: '2026-07-29', title: 'Console exposure safeguard evidence', changes: [
      { type: 'feature', text: 'Provider Security Posture shows declared console single-use-token, credential-isolation, and emergency-lock safeguards.' },
      { type: 'improvement', text: 'Console contract evidence is clearly separated from a live-console or endpoint-hardening result.' },
      { type: 'security', text: 'The view neither opens a console nor exposes provider credentials.' },
    ] },
    { version: '8.40.0', date: '2026-07-29', title: 'Backup and recovery control evidence', changes: [
      { type: 'feature', text: 'Provider Security Posture now surfaces declared backup, restore, drill, and replication guardrails.' },
      { type: 'improvement', text: 'Durable task, create-only restore, isolation, and disabled retention mutation evidence remain separate from success claims.' },
      { type: 'security', text: 'No backup, restore, replication, retention, or provider mutation is introduced.' },
    ] },
    { version: '8.39.0', date: '2026-07-29', title: 'Privileged-operation safeguard evidence', changes: [
      { type: 'feature', text: 'Provider Security Posture summarizes declared approval, confirmation, revalidation, post-verification, and durable-task controls.' },
      { type: 'improvement', text: 'The page distinguishes contract declarations from proof that a safeguard was exercised.' },
      { type: 'security', text: 'The view never authorizes, submits, or changes a provider operation.' },
    ] },
    { version: '8.38.0', date: '2026-07-29', title: 'Provider capability coverage posture', changes: [
      { type: 'feature', text: 'Provider Security Posture now summarizes the SDK contract’s supported, conditional, and unsupported capabilities.' },
      { type: 'improvement', text: 'Conditional features remain visibly conditional instead of being presented as currently available.' },
      { type: 'security', text: 'The page uses existing SDK evidence only and performs no endpoint, credential, TLS, certificate, port, guest, or provider-setting operation.' },
    ] },
    { version: '8.37.0', date: '2026-07-28', title: 'Consolidated network evidence dashboard', changes: [
      { type: 'feature', text: 'Network Posture now begins with a compact dashboard of the network, attachment, address, readiness and endpoint evidence already shown on the page.' },
      { type: 'improvement', text: 'Unavailable sources remain explicitly visible in the summary rather than becoming an inferred healthy result.' },
      { type: 'security', text: 'The dashboard makes no additional provider, guest or network call and cannot change network configuration.' },
    ] },
    { version: '8.36.0', date: '2026-07-28', title: 'Endpoint transport posture — existing probe evidence only', changes: [
      { type: 'feature', text: 'Network Posture now surfaces the most recent provider capability-probe outcome as endpoint transport evidence.' },
      { type: 'improvement', text: 'Reachability is clearly limited: it does not prove authentication, authorization, feature availability or workload connectivity.' },
      { type: 'security', text: 'The release runs no new TLS, port, certificate or transport scan and changes no endpoint, credential, firewall or network configuration.' },
    ] },
    { version: '8.35.0', date: '2026-07-28', title: 'Guest network readiness — evidence, not an active test', changes: [
      { type: 'feature', text: 'Network Posture now summarizes per-VM guest network readiness from provider-visible NIC link and address evidence.' },
      { type: 'improvement', text: 'Ready requires both a connected NIC and an observed address; missing evidence remains unknown and unreadable hardware stays visible as partial coverage.' },
      { type: 'security', text: 'No guest command, ping, DNS, routing or firewall test is executed, and no network mutation, CLI fallback or remediation is performed.' },
    ] },
    { version: '8.34.0', date: '2026-07-28', title: 'IP conflict candidates — repeated evidence without unsafe conclusions', changes: [
      { type: 'feature', text: 'Network Posture now flags repeated provider-visible IP observations as conflict candidates.' },
      { type: 'improvement', text: 'Candidate results preserve partial inventory coverage and explicitly avoid claiming that a repeated address is a confirmed conflict.' },
      { type: 'security', text: 'No ARP, ping, DHCP/IPAM query, guest command, mutation, CLI fallback or automatic remediation is performed.' },
    ] },
    { version: '8.33.0', date: '2026-07-28', title: 'VM IP address evidence — bounded observations, no scanning', changes: [
      { type: 'feature', text: 'Network Posture now summarizes provider-visible and guest-tools-reported VM IP address evidence on supported endpoints.' },
      { type: 'improvement', text: 'The bounded inventory separates IPv4 and IPv6 observations and reports partial coverage when VM NIC inventory cannot be read.' },
      { type: 'security', text: 'This release sends no traffic and makes no DHCP, IPAM, guest-command or provider CLI query. An observed address is not presented as proof of reachability or allocation.' },
    ] },
    { version: '8.32.0', date: '2026-07-28', title: 'Network drift baseline — explicit comparison, no reconciliation', changes: [
      { type: 'feature', text: 'Network Posture can now compare provider-visible network configuration with an explicitly saved baseline.' },
      { type: 'improvement', text: 'No baseline is treated as unbaselined, not in sync. Differences cover only normalized accessible, managed, bridge, VLAN and MTU evidence.' },
      { type: 'security', text: 'Creating and comparing baselines is read-only for the provider: no NIC, switch or VLAN change, traffic test, CLI fallback or automatic remediation.' },
    ] },
    { version: '8.31.0', date: '2026-07-28', title: 'Network placement evidence — candidates without unsafe inference', changes: [
      { type: 'feature', text: 'Network Posture now offers a read-only placement advisory based on provider-reported accessibility and managed-network evidence.' },
      { type: 'improvement', text: 'A network becomes a candidate only when both signals are explicitly positive; a negative signal blocks it and missing evidence remains unknown.' },
      { type: 'security', text: 'Candidates are not reservations or connectivity guarantees. The advisory changes no network configuration, sends no traffic and has no provider CLI fallback or remediation.' },
    ] },
    {
      version: '8.30.0', date: '2026-07-28',
      title: 'VM network attachment topology — bounded, opaque evidence',
      changes: [
        { type: 'feature', text: 'Network Posture now shows a bounded, read-only view of provider-visible VM-to-virtual-network attachments on supported vSphere and Xen endpoints.' },
        { type: 'improvement', text: 'Provider-native network references never reach the browser. Each group uses a host-scoped opaque identity, and unreadable NIC inventory or truncation is shown as partial evidence instead of being silently omitted.' },
        { type: 'security', text: 'Attachment grouping is not presented as proof of routing, connectivity, firewall policy or tenant isolation. The release makes no NIC, switch or VLAN change, sends no test traffic and has no CLI fallback or remediation.' },
      ],
    },
    {
      version: '8.29.0', date: '2026-07-28',
      title: 'Network policy compliance — explicit criteria, read-only evidence',
      changes: [
        { type: 'feature', text: 'Network Posture can now evaluate provider-visible virtual networks against a temporary policy: accessibility is always required, with optional minimum MTU, managed-network and VLAN-evidence requirements.' },
        { type: 'improvement', text: 'Each network is labeled compliant, noncompliant or unknown. Missing required evidence is never treated as compliant, and the result makes clear that it does not prove routing, firewall policy, isolation or end-to-end connectivity.' },
        { type: 'security', text: 'The policy is transient and read-only: it is not stored or applied, does not send test traffic, reserve capacity, change virtual switching or invoke provider CLI fallback. Proxmox remains explicitly unsupported until safe common network evidence is available.' },
      ],
    },
    {
      version: '8.28.0', date: '2026-07-28',
      title: 'Network Posture — virtual network evidence without lockout risk',
      changes: [
        { type: 'feature', text: 'A new Network Posture page shows live, read-only virtual-network evidence for vSphere and supported Xen management planes: accessibility, managed state, bridge/backing, VLAN and MTU where reported.' },
        { type: 'improvement', text: 'Missing provider data stays unknown. VLAN, bridge and MTU are clearly labeled as configuration evidence, not proof of routing, firewall policy, connectivity or tenant isolation.' },
        { type: 'security', text: 'The release performs no network mutation, test traffic, provider CLI fallback or remediation. Proxmox remains explicitly unsupported until a safe common bridge-inventory contract is available.' },
      ],
    },
    {
      version: '8.27.0',
      date: '2026-07-28',
      title: 'Storage policy compliance — explicit operator criteria, honest evidence',
      changes: [
        { type: 'feature', text: 'Storage Posture now evaluates provider-visible storage against an accessible-target baseline plus the minimum-free-space and shared-storage requirements you select for the current view.' },
        { type: 'improvement', text: 'Every target is labeled compliant, noncompliant or unknown. A provider-reported negative value fails the policy; absent accessibility, capacity or shared-state evidence is never labeled compliant.' },
        { type: 'security', text: 'The policy is transient and read-only: it is not persisted, does not reserve capacity, write test data or change provider configuration. Any future disk operation still needs its own fresh authorized preflight.' },
      ],
    },
    {
      version: '8.26.0',
      date: '2026-07-28',
      title: 'Disk placement advisory — evidence before a storage choice',
      changes: [
        { type: 'feature', text: 'Storage Posture can now assess provider-visible storage targets for a disk size you enter in GiB, including the configured capacity headroom.' },
        { type: 'improvement', text: 'Each target is labeled candidate, blocked or needs evidence from live accessibility, maintenance and capacity observations; Proxmox also checks that the storage reports VM disk-image support.' },
        { type: 'security', text: 'This is a point-in-time, read-only advisory — it never reserves capacity, writes a test disk or places a workload. Missing evidence never becomes a candidate, and every disk action must perform its own fresh preflight.' },
      ],
    },
    {
      version: '8.25.0',
      date: '2026-07-28',
      title: 'Shared virtual-disk topology — correlation without unsafe inference',
      changes: [
        { type: 'feature', text: 'Storage Posture now includes a read-only, bounded view of virtual-disk backings observed across VMs on supported Proxmox VE, vSphere / ESXi and Xen management planes.' },
        { type: 'security', text: 'Provider-native VMDK, VDI, volume and path references never reach the browser. Docker Dash correlates attachments through a host-scoped opaque backing identity.' },
        { type: 'improvement', text: 'A backing is confirmed shared only when every observed attachment is explicitly declared shared by its provider. Other collisions stay “needs review”, and VM limits, unreadable hardware or unavailable disk inventory are shown as partial evidence rather than hidden.' },
      ],
    },
    {
      version: '8.24.0',
      date: '2026-07-28',
      title: 'vSphere snapshot consolidation — explicit, reviewed and verified',
      changes: [
        { type: 'feature', text: 'When a VMware vSphere VM explicitly reports runtime.consolidationNeeded, its Snapshots tab can now prepare and queue a native snapshot disk consolidation task.' },
        { type: 'security', text: 'Consolidation is separately disabled by default. It requires both snapshot gates, admin and host-operate access, a fresh hash-bound preflight, an exact typed VM-name confirmation, a per-VM operation lock and a durable native task.' },
        { type: 'improvement', text: 'Success is not inferred from task completion: Docker Dash reads the VM again and requires runtime.consolidationNeeded to clear. Proxmox and Xen remain safely unsupported; there is no bulk/scheduled remediation, snapshot deletion, guest command or CLI fallback.' },
      ],
    },
    {
      version: '8.23.0',
      date: '2026-07-28',
      title: 'Storage Posture — transparent provider storage evidence',
      changes: [
        { type: 'feature', text: 'A new Storage Posture page gives each Proxmox VE, vSphere / ESXi or supported Xen endpoint a read-only view of provider-reported storage accessibility, maintenance state, capacity, used/free space, virtual allocation, type and shared-storage evidence.' },
        { type: 'improvement', text: 'The assessment marks inaccessible targets and >=95% observed utilization as critical, while maintenance, 85–<95% utilization and virtual allocation above physical capacity are warnings. Capacity remains a point-in-time observation, not a reservation.' },
        { type: 'security', text: 'Coverage is explicit: unknown or unsupported QoS, multipath, Ceph, Longhorn, vSAN, S2D and appliance telemetry is never shown as healthy. The new endpoint is host-view scoped, uses canonical IDs and performs no storage mutation, test write or shell fallback.' },
      ],
    },
    {
      version: '8.22.0',
      date: '2026-07-28',
      title: 'Provider VM disk lifecycle — reviewed, durable and opt-in',
      changes: [
        { type: 'feature', text: 'The Virtual Machines → Disks tab can now create and attach a managed virtual disk, detach it while retaining its data, grow its virtual capacity, and move it between compatible storage targets. Each supported action starts with a live preflight and shows the exact plan before it is queued.' },
        { type: 'security', text: 'Every disk change is protected by a short-lived plan hash, typed confirmation, current-state revalidation, a durable operation lock, provider-task reconciliation, a positive post-read and an audit record. Docker Dash keeps provider-native VM, disk, storage and task references encrypted on the server.' },
        { type: 'security', text: 'Permanent backing deletion is deliberately separate and off by default. It can affect only a Docker Dash-created detached volume and requires a recent verified recovery point, no snapshot dependency and an exact “DELETE VOLUME …” confirmation. Existing provider disks are never adopted or deleted.' },
        { type: 'improvement', text: 'This opt-in release supports Proxmox VE QEMU, vSphere/vCenter and XenAPI where the endpoint advertises the required capability. Disk shrink, guest filesystem changes, foreign-volume cleanup, Xen Orchestra REST, raw Xen and Proxmox LXC mutations remain safely unavailable.' },
      ],
    },
    {
      version: '8.21.4',
      date: '2026-07-25',
      title: 'Fix — Docker image starts correctly on Linux',
      changes: [
        { type: 'fix', text: 'The 8.21.3 image could restart-loop on Linux with “exec /app/entrypoint.sh: no such file or directory” because the shell script had Windows CRLF line endings in the release artifact. Shell scripts are now permanently enforced as LF. This release supersedes 8.21.3; the Teams and per-host access functionality is unchanged.' },
      ],
    },
    {
      version: '8.21.3',
      date: '2026-07-25',
      title: 'Teams UI and enforced per-host access control',
      changes: [
        { type: 'feature', text: 'Administrators now have a complete Settings → Teams & Access screen: create teams and host groups, manage their members, and grant or revoke view, operate, or admin access for a user or team on one host or an entire host group.' },
        { type: 'security', text: 'Per-host grants are now enforced on the main Docker resource APIs. Non-admin users only see hosts they can access; reads require view permission, while container, image, and volume mutations require operate permission before Docker is contacted. Access-control configuration itself is admin-only.' },
        { type: 'improvement', text: 'Upgrades remain safe: compatibility mode stays enabled until an administrator deliberately turns it off. Default-host grants now handle the hostId=0 alias correctly, repeated grants update in place, and the UI automatically leaves a host that becomes hidden after an ACL change. All new text is available in all 11 languages.' },
      ],
    },
    {
      version: '8.21.2',
      date: '2026-07-24',
      title: 'Fix — promote/redeploy dialog no longer flashes and closes',
      changes: [
        { type: 'fix', text: 'After picking a stack in “Promote existing stack” (and in “Edit & redeploy” from View YAML), the Deploy dialog opened for a split second and then closed by itself. It was a modal timing bug — the previous dialog’s close cleanup fired after the new one opened and wiped it. The Deploy dialog now stays open so you can review and confirm.' },
      ],
    },
    {
      version: '8.21.1',
      date: '2026-07-24',
      title: 'Swarm — promote an existing stack from the Stacks tab',
      changes: [
        { type: 'improvement', text: 'The Swarm → Stacks tab has a new “Promote existing stack” button next to “Deploy Stack from YAML”. It opens a dialog listing the single-host Compose stacks running on the host — pick one and its compose YAML is loaded and pre-filled into the Deploy Stack dialog (with the swarm “skipped fields” warnings) for review before deploying. Previously this was only reachable from the Stacks page by opening a stack; now you can seed the swarm straight from the Swarm page, even when it has no stacks yet.' },
      ],
    },
    {
      version: '8.21.0',
      date: '2026-07-24',
      title: 'Swarm — export compose YAML from an existing stack',
      changes: [
        { type: 'feature', text: 'The Stacks tab now goes both ways. Next to “Deploy Stack from YAML”, every stack row has a new “View YAML” button that reconstructs an editable compose file from the running services — image, command, environment, published ports, labels, and deploy settings (replicas / global / restart policy / placement). You can copy it, or send it straight to the deploy dialog pre-filled to tweak and redeploy. Parts that can’t be reconstructed (volumes, secrets, configs, custom networks, healthchecks) are listed as notes instead of being silently dropped. Admin-only and audited.' },
      ],
    },
    {
      version: '8.20.4',
      date: '2026-07-24',
      title: 'Fix — sidebar labels for 9 newer pages',
      changes: [
        { type: 'fix', text: 'Nine sidebar items (Posture, Reconciler, Copilot, and the Incus/Proxmox/VM-Migration/Kubernetes/Nomad/vSphere alpha pages) were missing translation keys, so they showed their raw key (like “nav.posture”) and logged “[i18n] Missing” warnings in the console. All nine now have proper labels in every language. (The separate “Cross-Origin-Opener-Policy header ignored” message is harmless — browsers skip that header over plain HTTP; it goes away behind HTTPS.)' },
      ],
    },
    {
      version: '8.20.3',
      date: '2026-07-24',
      title: 'Fix — Swarm “Stacks” tab no longer errors on a non-swarm host',
      changes: [
        { type: 'fix', text: 'Opening the Stacks tab on a host that isn’t a swarm manager failed with a 503 “Internal server error” in the console. The tab now checks whether swarm is active first (like the Nodes/Services/Tasks tabs) and simply shows “Swarm is not active on this host.” The underlying swarm list endpoints also now return a clear, human message (“This host isn’t a swarm manager yet…”) instead of a raw 503 if the daemon rejects the request.' },
      ],
    },
    {
      version: '8.20.2',
      date: '2026-07-24',
      title: 'Swarm init errors now stay on screen',
      changes: [
        { type: 'fix', text: 'When “Initialize Swarm” fails, the reason no longer disappears with the toast. It now stays pinned in a dismissible red card right under the button — so if you look away, you don’t lose an actionable message like “live-restore is turned on, which can’t be used with swarm mode; set live-restore: false and restart Docker, then try again.” The card clears on your next attempt and can be dismissed manually.' },
      ],
    },
    {
      version: '8.20.0',
      date: '2026-07-24',
      title: 'Deploy to Swarm — promote a container or an existing stack',
      changes: [
        { type: 'feature', text: 'A standalone container now has a “Deploy to Swarm” action: it reads the container’s configuration (image, environment, command, published ports, labels, restart policy) and opens the swarm Create Service dialog pre-filled, so you just review and confirm. A warnings panel tells you upfront about anything that doesn’t translate cleanly to a service — bind mounts that must exist on every node, interactive/tty containers, host networking, privileged, devices, links, and that ports become swarm ingress ports.' },
        { type: 'feature', text: 'An existing single-host compose stack gets a “Deploy to Swarm” action too — it loads the stack’s compose file and hands it to the swarm stack-deploy flow for review. Both actions tell you clearly (in plain language) if the host isn’t a swarm manager yet, instead of failing with a generic error.' },
      ],
    },
    {
      version: '8.19.3',
      date: '2026-07-24',
      title: 'Human-friendly Docker error messages',
      changes: [
        { type: 'improvement', text: 'Cryptic Docker daemon errors are now shown in plain language with a fix. Instead of “(HTTP code 500) unexpected - --live-restore daemon configuration is incompatible with swarm mode”, you now get “This host’s Docker has live-restore turned on, which can’t be used together with swarm mode — set live-restore: false in /etc/docker/daemon.json and restart Docker, then try again.” Covers swarm setup, ports already in use, missing containers/images, out-of-disk, connection/auth failures and more — applied to Swarm and Prune first.' },
      ],
    },
    {
      version: '8.19.2',
      date: '2026-07-23',
      title: 'Fix — Swarm init now tells you why it failed',
      changes: [
        { type: 'fix', text: 'Initializing a Docker Swarm used to fail with a bare “Internal server error”. It now shows the actual reason from the Docker daemon plus a hint — for example, that the host’s daemon has live-restore enabled (incompatible with swarm mode) and how to fix it, or that a multi-homed host needs an advertise address.' },
      ],
    },
    {
      version: '8.19.1',
      date: '2026-07-23',
      title: 'Fix — prune no longer fails with “socket hang up” on large caches',
      changes: [
        { type: 'fix', text: 'Pruning a large build cache or image set could fail with “socket hang up” because the operation ran past the 30-second connection timeout. Prune now gets a dedicated long (15-minute) timeout, so big reclaims complete instead of being cut off mid-run.' },
      ],
    },
    {
      version: '8.19.0',
      date: '2026-07-23',
      title: 'Every language now fully translated + prune run-log + notification fix',
      changes: [
        { type: 'fix', text: 'The “new version available” notification was showing the raw text “common.newVersionAvailable” instead of a real message — in every language, including English — because the string was filed under the wrong key. Fixed and translated everywhere.' },
        { type: 'improvement', text: 'Full translation coverage: an audit found the 10 non-English languages were only about 60% translated (Romanian 86%), with recent features and whole sections untranslated. Every language — German, Spanish, French, Italian, Japanese, Korean, Portuguese, Romanian, Chinese and Klingon — is now at 100% parity with English (1684 keys).' },
        { type: 'feature', text: 'System → Prune now keeps a run-log under each tile: for every prune you run it shows when it started, when it finished, how long it took, whether it succeeded or failed, and how much space was reclaimed — as sub-cards, newest first, for the current session.' },
      ],
    },
    {
      version: '8.18.1',
      date: '2026-07-22',
      title: 'Fix — System → Prune now actually frees disk space',
      changes: [
        { type: 'fix', text: 'Prune used to leave disk usage almost unchanged because it never touched the build cache — usually the largest reclaimable item — and only removed dangling images. Now there is a dedicated Prune Build Cache action, image prune removes all unused images (matching the docker image prune -a it always advertised), and Prune Everything covers containers, images, volumes, networks and build cache. The result toast now reports exactly how many bytes were reclaimed.' },
      ],
    },
    {
      version: '8.18.0',
      date: '2026-07-22',
      title: 'Onboarding Phase 4 (final) — entities, drift check & trial lifecycle',
      changes: [
        { type: 'feature', text: 'The onboarding wizard is now complete. Step 6 lets you define your environment’s entities and how they relate — sites, departments, product lines, applications, services and custom types, with relationships like belongs-to / depends-on / located-at. Templates can pre-fill these, and you edit them freely; the whole graph is generic, so it fits a homelab or a manufacturing plant equally.' },
        { type: 'feature', text: 'Drift check / re-run: point an updated configuration at an existing tenant and get a read-only diff of exactly what would be created or updated versus what’s already in sync, before you apply it — and applying is idempotent, so re-running never duplicates anything.' },
        { type: 'feature', text: 'Trial lifecycle: trial environments now get an expiry date; they’re suspended automatically when the trial ends (with a heads-up notification a few days before), and can be extended or promoted to production at any time. Per-field inline validation was added across every wizard step so errors point at the exact field.' },
        { type: 'improvement', text: 'This completes the four-phase Onboarding & Provisioning Wizard (v8.15–v8.18): guided setup, industry templates + onboarding-as-code, demo/trial with realistic sample data, and now entities, drift and lifecycle — usable from the UI, a REST API, or a headless file at deploy time.' },
      ],
    },
    {
      version: '8.17.0',
      date: '2026-07-22',
      title: 'Onboarding Phase 3 — Demo & Trial modes with realistic sample data',
      changes: [
        { type: 'feature', text: 'Pick Demo or Trial in the onboarding wizard and land in a fully populated docker-dash — a believable estate of hosts, containers, live-looking stats, events, firewall rules, a posture score with a critical finding, blueprints and teams — so a new client can explore every feature immediately, with no real servers to connect. Choose a size (small/medium/large, with row estimates) and a scenario (healthy shop, busy estate with drift, multi-daemon plant).' },
        { type: 'feature', text: 'The sample data is completely safe: every row is tagged, and Reset / Regenerate / Purge only ever delete tagged rows — it is structurally impossible to touch real data. All addresses are private/reserved, all hostnames use .test domains, demo users are view-only, and nothing contains real or personal information. A demo host renders through a built-in mock adapter (no daemon needed) and can’t run any real action.' },
        { type: 'feature', text: 'A production safety gate stops a tenant from going live while demo data or placeholder credentials are still present — you purge the sample data first, then promote. Volumes are strictly bounded (even the large profile stays under ~25 MB), so demo data never bloats the database.' },
      ],
    },
    {
      version: '8.16.0',
      date: '2026-07-22',
      title: 'Onboarding Phase 2 — environment templates & onboarding-as-code',
      changes: [
        { type: 'feature', text: 'Start a new environment from a template instead of a blank form. Four presets ship built-in — Minimal, Manufacturing Plant (metric/EUR, shifts and production lines), MSP Client (multi-site, service tiers) and Software Team (dev/staging/prod) — and they pre-fill modules, regional settings and nomenclatures. Anything you set yourself always overrides the template. Presets are plain JSON files re-read at every boot, so adding your own is just dropping a file.' },
        { type: 'feature', text: 'Onboarding as code: point DD_ONBOARD_FILE at a declaration document and a fresh container comes up fully provisioned with no clicking at all — same document the wizard posts, same safety pipeline. It only ever runs on an empty instance; on an already-configured install it refuses, warns and boots normally. You can also save a finished run as a reusable template, or export it as one, to onboard the next client in minutes.' },
        { type: 'feature', text: 'Per-tenant nomenclatures (environments, shifts, production lines, sites, service tiers, severities…) are now seeded as part of provisioning, with the same idempotent/rollback-safe behaviour as every other step.' },
        { type: 'security', text: 'A template can describe modules, regional settings and nomenclatures — but is never allowed to create user accounts, so an imported preset can’t mint privileged users during an unattended headless onboarding. Templates and exports never contain credentials.' },
      ],
    },
    {
      version: '8.15.0',
      date: '2026-07-22',
      title: 'Onboarding & Provisioning Wizard — guided setup for a new tenant / client / plant',
      changes: [
        { type: 'feature', text: 'New admin-only Onboarding wizard (#/onboarding): a guided, 9-step setup for a brand-new environment — organization identity, regional settings (locale/timezone/currency/units, pre-filled from your browser), active modules, servers & connections with live connection testing, initial users/roles/permissions, then a dry-run preview showing exactly what will be created before you commit.' },
        { type: 'feature', text: 'Provisioning is idempotent, resumable and reversible. Every run is checkpointed step-by-step: if something fails you get the exact failing step with Retry or Roll back, and if your browser closes mid-run the wizard offers to resume it. Re-running the same configuration never duplicates anything. Rollback is deliberately safe — it refuses to delete the default tenant and deactivates users rather than deleting them.' },
        { type: 'feature', text: 'Everything is driven by a validated “onboarding declaration” document — the foundation for onboarding-as-code (API and headless deploy-time onboarding arrive in the next phase). You can export the finished configuration as a golden config (secrets stripped) to reuse for the next client. Credentials you enter are encrypted the moment they arrive and are never echoed back, redacted in every preview, response and export.' },
        { type: 'improvement', text: 'Under the hood this adds a tenant model (with an auto-created default tenant) without changing any existing table — docker-dash stays a single-binary self-hosted tool, and every existing feature works exactly as before. Demo/trial modes with automatically generated realistic sample data are shown in the wizard and arrive in Phase 3.' },
      ],
    },
    {
      version: '8.14.0',
      date: '2026-07-22',
      title: 'Incus/LXD firewall write (Phase C) — hypervisor firewall write complete',
      changes: [
        { type: 'feature', text: 'Incus/LXD network-ACL rules are now editable from the Firewall page — you can add and remove ingress/egress rules on an ACL. This is the final phase: docker-dash can now write firewall rules on all three hypervisors (Proxmox, ESXi, Incus), each through the same safety pipeline — validated, snapshotted, and applied provisionally with a 5-minute auto-revert unless you confirm.' },
        { type: 'feature', text: 'Important Incus caveat, shown throughout: an ACL only filters traffic once it’s attached to a NIC or network, and docker-dash does not manage attachment — each ACL shows an attached/unattached badge and the reminder repeats in every dialog. Creating/deleting whole ACLs and attaching them stay manual in Incus. The full ACL (description, config, both rule directions) is preserved on every edit.' },
      ],
    },
    {
      version: '8.13.0',
      date: '2026-07-22',
      title: 'ESXi / vSphere firewall write (Phase B) — with lockout safety',
      changes: [
        { type: 'feature', text: 'ESXi/vSphere firewall is now editable from the Firewall page, not just viewable. You can enable/disable firewall rulesets, add or remove allowed IPs per ruleset, and toggle allowed-all. Because an esxcli firewall change can lock docker-dash out of the host over SSH, a dedicated guard refuses disabling the SSH ruleset (sshServer), removing your own IP’s access to it, or restricting it to a list that excludes you.' },
        { type: 'feature', text: 'Every ESXi change is commit-confirmed: it applies provisionally and auto-reverts after 5 minutes unless you confirm it — so a change that locks you out rolls itself back automatically. Live countdown banner with Confirm / Revert now, pre-change snapshot, and full audit. All esxcli commands use fixed templates with strictly-validated tokens. This is Phase B of hypervisor firewall write (Proxmox shipped in 8.12.0; Incus is next).' },
      ],
    },
    {
      version: '8.12.0',
      date: '2026-07-22',
      title: 'Proxmox firewall write (with lockout safety) + Docker events bloat fix',
      changes: [
        { type: 'feature', text: 'The Firewall page can now change a Proxmox host’s firewall, not just view it (Phase A of hypervisor firewall write; ESXi and Incus come next). Because a bad rule on a hypervisor can lock you out of the host itself, every change runs a strict safety pipeline: it refuses to enable the firewall unless an ACCEPT rule protects SSH (22) and the PVE web UI (8006) for your IP, refuses to drop a management port for everyone, and refuses to block your own IP.' },
        { type: 'feature', text: 'Commit-confirmed changes: every Proxmox firewall change applies provisionally and auto-reverts after 5 minutes unless you confirm it — so if a rule locks you out, you simply can’t confirm and it rolls itself back. A live countdown banner offers Confirm / Revert now, and the pre-change state is always snapshotted. Everything is admin-only and fully audited.' },
        { type: 'fix', text: 'Fixed a database-bloat problem where docker_events could grow to tens of GB (a real host hit 31 GB, ~26 GB in this one table). The cause: container healthchecks fire three exec events every few seconds, and all of them were being stored — over 95% of rows were healthcheck noise. docker-dash now skips persisting these exec_* events (they’re still shown live and still trigger crash/health notifications). Set DD_STORE_EXEC_EVENTS=true to keep storing them.' },
      ],
    },
    {
      version: '8.11.0',
      date: '2026-07-21',
      title: 'Connection Health & Circuit Breaker — hosts that need new credentials',
      changes: [
        { type: 'feature', text: 'When a managed host’s SSH credentials change (password rotated, key replaced), docker-dash no longer retries forever and floods the log. After 4 consecutive auth failures on a host that a TCP probe confirms is still reachable, it opens a circuit breaker: auto-reconnect stops and the Hosts page shows an amber “Needs credentials” badge with the exact reason and when it started — so you see which host has a problem and what it is.' },
        { type: 'feature', text: 'Fix it in one place: click “Update credentials” to edit the host, or “Retry” to force a fresh attempt. Saving new credentials clears the circuit automatically, and a successful reconnect is auto-detected as recovered (with a notification). A single warning notification fires when a host is paused — not one per failed attempt.' },
        { type: 'improvement', text: 'Transient failures are never paused: a host that’s simply down, refused, or briefly unreachable keeps the existing infinite backoff and recovers on its own. Only a reachable-but-rejected auth failure (a real credential problem) trips the breaker. Every hook into the connection path is additive and guarded — a healthy host behaves exactly as before. Threshold tunable via DD_CONN_FAIL_THRESHOLD.' },
      ],
    },
    {
      version: '8.10.0',
      date: '2026-07-14',
      title: 'Security Posture + Reconciler + Ops Copilot — graduated to stable',
      changes: [
        { type: 'feature', text: 'This release graduates the whole 8.9.2x–8.9.4x alpha line to a stable minor. docker-dash is now a self-hosted estate control plane, not just a Docker UI with a firewall page — it scores your security posture, converges your infrastructure to a declarative desired state, and reasons across all of it. Local-first, zero telemetry, zero new dependencies.' },
        { type: 'feature', text: 'Security Posture: a unified A–F security grade across your estate from live checks (secrets, RBAC, insecure Docker, firewall/blueprint drift, world-open ports, egress, vSphere EOL/CVE, and now Proxmox + Kubernetes). One-click safe remediation, mutes, trend snapshots, regression alerting, and a grade pill in the Dashboard header.' },
        { type: 'feature', text: 'Reconciler: a Git-friendly JSON blueprint of what SHOULD exist (firewall rules + containers-that-should-run), converged safely through the lockout guard + snapshot + audit. Capture/Plan/Apply/Export/Import, a drift monitor with opt-in Enforce, and — new — Sync from a remote HTTPS URL (raw GitHub/GitLab or any endpoint; encrypted token; validated before storing; never overwrites a good doc on failure).' },
        { type: 'feature', text: 'Ops Copilot: a cross-layer advisor that correlates everything docker-dash already knows into a prioritized “what to fix first” briefing with deep-links. Fully rule-based out of the box (no LLM), with an optional bring-your-own OpenAI-compatible endpoint (local Ollama = nothing leaves the box), one-click safe fixes, and — new — persisted conversation history (question/answer text only; the context bundle is never stored).' },
        { type: 'feature', text: 'Firewall hardened into a real per-host manager: temporary rules with auto-expiry, nftables + Windows Firewall backends, drift detection + re-apply, RBAC (viewer/operator/admin), audit export (CSV/JSON), a mutual-TLS agent channel, drift alerting, and read-only firewall status for ESXi/Proxmox/Incus. SSH execution hardened for non-root, key-auth hosts.' },
        { type: 'fix', text: 'Release deploys could silently leave a host on the previous image (a piped remote build masked its exit code). Deploy now verifies the running /api/health version on every target before declaring success.' },
      ],
    },
    {
      version: '8.9.45-alpha.1',
      date: '2026-07-13',
      title: 'Reconciler — now spans containers too (ensure-running)',
      changes: [
        { type: 'feature', text: 'Blueprints are no longer firewall-only — they can now declare containers that should be running per host. Plan diffs actual container state (to start / already running / declared-but-missing) and Apply starts stopped ones — self-healing desired state. Strictly safe: it only STARTS containers, never stops or deletes anything, and only touches Docker/Podman hosts. Capture now also records your currently-running containers as an ensure-running baseline. The drift monitor + alerting count container drift too. This makes the Reconciler genuinely span the estate (firewall + containers), the moat the analysis called for.' },
      ],
    },
    {
      version: '8.9.44-alpha.1',
      date: '2026-07-13',
      title: 'Copilot — actionable recommendations (one-click safe fixes)',
      changes: [
        { type: 'feature', text: 'Copilot recommendations that map to a SAFE remediation now offer an “Apply fix” button right in the briefing (admin) — it reuses the exact same guarded path as Posture (e.g. re-apply drifted firewall rules through the lockout guard), then re-briefs. Risky fixes still stay guided (deep-link only). The copilot stays advise-only; the one-click is limited to actions that create no new exposure. Ties Copilot → Posture remediation into one flow.' },
      ],
    },
    {
      version: '8.9.43-alpha.1',
      date: '2026-07-13',
      title: 'Ops Copilot — local-first, cross-layer advisor (MVP1)',
      changes: [
        { type: 'feature', text: 'New Copilot page: a security/ops advisor that correlates signals docker-dash already has (posture score + findings, firewall drift, blueprint drift, ESXi EOL/CVE, exposed ports, egress, host inventory, recent activity) into a prioritized “what to fix first” briefing — with deep-links to the guarded pages. Tier 1 is fully rule-based and works with ZERO setup and no LLM.' },
        { type: 'feature', text: 'Tier 2 (optional): bring your own OpenAI-compatible LLM endpoint — a local Ollama / LM Studio, or any endpoint you configure — for a natural-language briefing and Q&A over your estate (“what should I fix first?”, “is anything reachable from the internet?”). No bundled model, no telemetry: a secret-free context bundle is sent ONLY to the endpoint you set (local Ollama = nothing leaves the box), the API key is encrypted at rest and never returned, and the copilot is advise-only — it never executes anything. Deep-spec + feature-spec in plans/. Migration 083. Node stdlib only (no new deps).' },
      ],
    },
    {
      version: '8.9.42-alpha.1',
      date: '2026-07-13',
      title: 'Reconciler — declarative desired-state for your firewall (MVP1)',
      changes: [
        { type: 'feature', text: 'New Reconciler page: a Git-friendly JSON “blueprint” describes the firewall rules that SHOULD exist across your hosts, and docker-dash converges reality to it — GitOps for host firewall, self-hosted, no telemetry. Capture builds a blueprint from your current app-managed rules; Plan shows a per-host diff (to create / to remove / in sync) read-only and safe; Apply converges through the existing firewall lockout guard, snapshot and audit (idempotent, best-effort per host, never touches manual/system rules). Export/Import round-trips the JSON so Git is your source of truth.' },
        { type: 'feature', text: 'A background monitor plans each active blueprint every 15 min and alerts on drift (delta-deduped) with a link to the Reconciler; an opt-in “Enforce” toggle auto-applies to converge. This generalizes the firewall drift/reconcile primitive into a desired-state engine — deep-spec + feature-spec in plans/. Migration 082 (blueprints, blueprint_runs). Firewall rules are the first resource type; containers/egress and sync-from-a-Git-URL are the next steps.' },
      ],
    },
    {
      version: '8.9.41-alpha.1',
      date: '2026-07-12',
      title: 'Dashboard — posture grade at a glance',
      changes: [
        { type: 'improvement', text: 'The estate security grade now shows as a small colored pill in the Dashboard header (e.g. “B · 84”, red with a ✕ count when there are criticals), linking straight to Security → Posture. It reads the latest snapshot (a cheap DB read — no live scan), and stays hidden until the first posture snapshot exists. Posture is now where you land, not just where you go looking.' },
      ],
    },
    {
      version: '8.9.40-alpha.1',
      date: '2026-07-12',
      title: 'Posture — regression alerting',
      changes: [
        { type: 'feature', text: 'The posture background job now alerts you when things get worse: every 15 min it compares the estate score + critical count to the previous snapshot and raises an in-app notification (+ audit: posture_regression) when the score drops by ≥10 or a new critical finding appears — with a link straight to Security → Posture. It compares against the previous snapshot (a delta), so a persistent issue alerts once, not every cycle. Posture is now a living signal, not just a page you have to remember to open.' },
      ],
    },
    {
      version: '8.9.39-alpha.1',
      date: '2026-07-12',
      title: 'Posture — exposed-port check (world-open sensitive ports)',
      changes: [
        { type: 'feature', text: 'Posture now flags sensitive ports open to the world by parsing each host’s live firewall ruleset (ufw/iptables/nftables): Docker API 2375 (critical), RDP, databases (Postgres/MySQL/Redis/Mongo), SSH, VNC, docker-dash. High precision — it only flags a port ALLOWed from ANY source, so a port restricted to a subnet is not a false positive (validated against real ufw output). Guided remediation to the Firewall page (closing a port stays guided so the lockout guard prevents self-lockout). The firewall ruleset is fetched once per scan and shared between the drift and exposed-port checks, so no extra SSH round-trips.' },
      ],
    },
    {
      version: '8.9.38-alpha.1',
      date: '2026-07-12',
      title: 'Posture — egress check + one-click remediation',
      changes: [
        { type: 'feature', text: 'Posture now assesses outbound network exposure too: per Docker/Podman host it reuses the egress analyzer to flag containers that can reach cloud metadata (IMDS 169.254.169.254 → credential theft via SSRF) or have critical internet exposure — as per-host summaries, so it never floods the score.' },
        { type: 'feature', text: 'One-click remediation lands: a finding with a SAFE fix shows an “Apply fix” button. First action wired — re-apply drifted firewall rules straight from the finding (goes through the firewall lockout guard; only re-applies rules you already defined, so it can’t create new exposure). Risky fixes (e.g. closing an exposed port) stay guided by design to avoid self-lockout. Admin + audited. This turns the findings list into a real remediation queue.' },
      ],
    },
    {
      version: '8.9.37-alpha.1',
      date: '2026-07-12',
      title: 'Security Posture — one score for your whole estate (MVP1)',
      changes: [
        { type: 'feature', text: 'New Security → Posture page: a single posture score (0–100 + A–F) for the estate and per host, built from signals docker-dash already collects — no telemetry, all local. MVP checks: Docker daemon exposed over plain TCP without TLS, firewall drift, ESXi End-of-Life + critical CVEs, default admin password, incomplete security setup, and legacy host-access default. Findings are computed live (never persisted, so they never drift from reality), deduped, and severity-ranked, each with a concrete remediation (guided steps + a jump to the owning page).' },
        { type: 'feature', text: 'Admins can Rescan and Mute/acknowledge a finding (with a reason and optional expiry) — muted findings leave the score but stay visible and are audited, so a low score can’t be silently faked. A background job snapshots the score every 15 min for a trend sparkline. Score = weighted penalty (critical 40 / high 20 / medium 8 / low 3). Deep-spec + feature-spec in plans/. This is the first piece of the “security-as-wedge, posture-as-heart” direction; one-click remediation + egress/exposed-port checks come next.' },
      ],
    },
    {
      version: '8.9.36-alpha.1',
      date: '2026-07-09',
      title: 'Fix: firewall over SSH ignored scoped NOPASSWD sudoers',
      changes: [
        { type: 'fix', text: 'Firewall commands over SSH probed sudo with "sudo -n true" to decide whether to escalate — but a sudoers rule scoped to the firewall binaries (NOPASSWD: /usr/sbin/iptables, /usr/sbin/nft, /usr/sbin/ufw …) doesn\'t permit "true", so the probe failed and docker-dash never ran "sudo -n iptables". Removed the probe: it now escalates directly on the real command (sudo -n <binary>), which works for a root SSH user and for the recommended scoped-NOPASSWD user. Stored sudo passwords go straight to "sudo -S". So the least-privilege sudoers line now actually makes the firewall readable.' },
      ],
    },
    {
      version: '8.9.35-alpha.1',
      date: '2026-07-09',
      title: 'Firewall — optional sudo password for key-auth SSH hosts',
      changes: [
        { type: 'feature', text: 'For SSH hosts that authenticate by key but whose user still needs a password for sudo (the common case), you can now store a sudo password per host (Firewall → the shield button). docker-dash feeds it to "sudo -S" over stdin — never on the command line, never logged, encrypted at rest — as a fallback after trying root/passwordless sudo. It’s the "become password" model from Ansible: key for the connection, password for the escalation. The more secure alternative (scoped passwordless sudoers) still works and needs no stored secret.' },
      ],
    },
    {
      version: '8.9.34-alpha.1',
      date: '2026-07-09',
      title: 'Firewall — SSH sudo + PATH, clearer "no backend" message',
      changes: [
        { type: 'fix', text: 'A Docker host over SSH showed an empty Firewall page when the SSH user wasn\'t root: firewall binaries live in /usr/sbin (missing from a non-root PATH) and need root. docker-dash now runs firewall commands over SSH with /usr/sbin on PATH and a passwordless-"sudo -n" fallback — so a root SSH user works directly, and a user with NOPASSWD sudo for iptables/nft/ufw works too. When it still can\'t read a firewall, the page now explains exactly why (needs root / passwordless sudo, with a ready-to-paste sudoers line, or install the firewall-agent) instead of a vague "no backend".' },
      ],
    },
    {
      version: '8.9.33-alpha.1',
      date: '2026-07-09',
      title: 'Firewall — read-only status for ESXi, Proxmox, Incus/LXD',
      changes: [
        { type: 'feature', text: 'The Firewall page can now show the firewall state of non-Docker hosts too — these platforms have their own firewalls (not iptables), so it is a read-only view (mutations happen in their native tool). ESXi: esxcli network firewall over the host’s vSphere SSH (enabled/default action + rulesets + allowed IPs). Proxmox: pve-firewall via the Proxmox API (cluster + node options and rules). Incus/LXD: network ACLs via the Incus API (ingress/egress). Just pick the host in the Firewall selector; add/snapshot/agent controls hide automatically for these platforms, and an untrusted Incus points you to the trust flow.' },
      ],
    },
    {
      version: '8.9.32-alpha.1',
      date: '2026-07-09',
      title: 'Fix: Incus/LXD "Forbidden" — client cert + trust flow',
      changes: [
        { type: 'fix', text: 'Incus/LXD over HTTPS returned "Forbidden" because docker-dash\'s client certificate wasn\'t actually presented (it was set per-request but the pooling https.Agent had no cert) and, separately, wasn\'t trusted by the server. Fixed: the client cert/key now live on the Agent so they\'re presented on every TLS handshake. And when the server still reports untrusted, the page now shows an actionable panel — the docker-dash client-cert fingerprint, the exact "incus config trust add-certificate" command, and a token field: run "incus config trust add docker-dash" on the host, paste the token, and docker-dash self-registers via POST /1.0/certificates, then retries.' },
      ],
    },
    {
      version: '8.9.31-alpha.1',
      date: '2026-07-09',
      title: 'Firewall — proactive drift alerting',
      changes: [
        { type: 'feature', text: 'A background monitor (every 10 min) now checks every host with app-managed firewall rules and raises an in-app notification + audit entry (firewall_drift_detected) when rules have drifted off the host — removed manually or lost on a daemon/container restart — with a link straight to the Firewall page to re-apply. De-duplicated so a persistent drift alerts once, not every cycle; unreachable hosts are skipped. This closes the last deferred firewall item alongside agent mTLS — the MVP1–MVP3 roadmap is now fully shipped.' },
      ],
    },
    {
      version: '8.9.30-alpha.1',
      date: '2026-07-09',
      title: 'Firewall-agent — mutual TLS',
      changes: [
        { type: 'security', text: 'The firewall-agent channel can now use mutual TLS instead of a bare bearer token. The agent serves HTTPS (FW_AGENT_TLS=1 with server cert/key/CA) and requires a client certificate; docker-dash presents its client cert and verifies the agent’s server cert against the CA (rejectUnauthorized: true). Configure it in Firewall → Configure agent → Mutual TLS (paste client cert/key + CA); the agent README ships the openssl commands to mint a CA + server + client certs. Token-only over loopback still works. 3 new tests.' },
      ],
    },
    {
      version: '8.9.29-alpha.1',
      date: '2026-07-09',
      title: 'Firewall — audit export + manual-rule awareness',
      changes: [
        { type: 'feature', text: 'History tab now exports the full rule history as CSV or JSON (one click, generated client-side). And the Rules tab surfaces how many host rules are NOT managed by docker-dash (incl. Docker/system rules) so drift/manual changes are visible. This completes the firewall roadmap phases (MVP1–MVP3): SSH + agent channels; iptables/firewalld/ufw/nftables/Windows backends; temporary rules with auto-expiry; drift detection + re-apply; RBAC roles; snapshot/rollback; audit export. Remaining hardening (agent mTLS, proactive manual-change alerting) is intentionally deferred.' },
      ],
    },
    {
      version: '8.9.28-alpha.1',
      date: '2026-07-09',
      title: 'Firewall — RBAC roles (viewer / operator / admin)',
      changes: [
        { type: 'security', text: 'Firewall management is now role-aware instead of admin-only. Viewers can read status/rules/history. Operators can add TEMPORARY rules (an expiry is required), plus remove/extend/snapshot — but only rules they created. Admins keep everything: permanent rules, re-apply/reconcile, rollback, and firewall-agent configuration. Enforced on both the API (per-route guards + ownership checks) and the UI (buttons hidden by role).' },
      ],
    },
    {
      version: '8.9.27-alpha.1',
      date: '2026-07-09',
      title: 'Firewall — drift detection + re-apply',
      changes: [
        { type: 'feature', text: 'The Rules tab now verifies whether each app-managed rule is actually present on the host (by its APPFW uuid in the live ruleset). Rules that drifted off — removed manually or lost on a daemon/container restart — are flagged with a "drift" badge, and a banner offers "Re-apply missing" which re-applies them using their ORIGINAL uuid (no duplicate DB rows). firewalld presence can’t be verified from its listing, so it’s reported as unknown rather than falsely drifted.' },
      ],
    },
    {
      version: '8.9.26-alpha.1',
      date: '2026-07-09',
      title: 'Firewall — Windows Firewall backend',
      changes: [
        { type: 'feature', text: 'Windows hosts (OpenSSH) can now be managed too. The runner wraps each operation in powershell -EncodedCommand so it survives the cmd.exe default shell; rules are created with New-NetFirewallRule under a stable Name (APPFW_<uuid>) for deterministic removal. Auto-detected via Get-NetFirewallProfile (probe fails fast on Linux). Host-only (no Docker scope), like ufw/nftables. 3 new builder tests; the firewall-agent gracefully reports Windows backends as unsupported.' },
      ],
    },
    {
      version: '8.9.25-alpha.1',
      date: '2026-07-09',
      title: 'Firewall — nftables backend',
      changes: [
        { type: 'feature', text: 'nftables joins iptables/firewalld/ufw as a writable backend (host scope: inet filter input). It’s auto-detected last, so the common iptables-nft case still resolves to iptables; nftables is picked on nft-native hosts that lack the iptables command. Rules carry an APPFW comment; removal finds the rule’s nft handle by that comment (POSIX awk, no grep -P needed). Container scope is refused on nftables (as on ufw) since Docker traffic lives in iptables-nft tables. 4 new builder tests.' },
      ],
    },
    {
      version: '8.9.24-alpha.1',
      date: '2026-07-09',
      title: 'Firewall — temporary rules with auto-expiry',
      changes: [
        { type: 'feature', text: 'Add-rule now has an optional “Expires in (minutes)” field — the safest default for vendor/supplier access. Temporary rules are auto-removed when they expire by a background job (every 60s) that deletes them from the host over the same SSH/agent channel and audits it (firewall_expire_rule). The rules table shows an Expires badge and an Extend action to push the expiry out.' },
        { type: 'improvement', text: 'firewall_extend-rule endpoint + Extend UI; remove path refactored so expiry and manual removal share one host-removal routine. New expiry-bounds validation (1 min .. 7 days) + test.' },
      ],
    },
    {
      version: '8.9.23-alpha.1',
      date: '2026-07-09',
      title: 'Fix: Incus/LXD page followed the wrong host',
      changes: [
        { type: 'fix', text: 'The Incus / LXD instances page showed "Host 1 (Local) is not an Incus/LXD daemon" when the top-bar selection was a Docker host. Like the vSphere page, it now resolves its OWN Incus/LXD host (with a host selector when several are registered) and passes that host id explicitly on every call — regardless of the global selection. /incus is now in the API skip-prefixes.' },
      ],
    },
    {
      version: '8.9.22-alpha.1',
      date: '2026-07-08',
      title: 'Firewall management (MVP1) — per-host, over SSH or an agent',
      changes: [
        { type: 'feature', text: 'The Firewall page now actually administers host firewalls per host (was local-only UFW read). Pick a host; docker-dash auto-detects the backend (iptables / firewalld / ufw) and runs whitelisted operations: allow/block an IP, open/close a port, allow a container port, remove a rule. Container traffic uses iptables DOCKER-USER with conntrack --ctorigdstport (the port before Docker DNAT); ufw is refused for container scope because it bypasses Docker NAT.' },
        { type: 'feature', text: 'Two execution channels, neither of which gives the app container host privileges: SSH (reuses each host’s existing tunnel + stored credentials) and a standalone firewall-agent (systemd, bearer-token) for the local host or hosts where SSH-as-root isn’t wanted. Agent ships under agent/firewall-agent/ with install + least-privilege sudoers docs.' },
        { type: 'security', text: 'Safety first: strict validation of IP/CIDR/port/protocol/scope (dangerous chars rejected), commands built from fixed templates with POSIX-quoted tokens (never string-concatenated from UI), a lockout guard that refuses closing the SSH/management port for everyone or blocking your own/an admin IP, a full ruleset snapshot before every change, iptables rollback, and every action audited (firewall_* actions). App-managed rules are tagged (APPFW uuid=…) and tracked in the DB; the live host ruleset is shown read-only.' },
        { type: 'improvement', text: 'History tab: full rule history (active + removed) and snapshots with one-click rollback. Migration 080 adds firewall_rules + firewall_snapshots. 22 new unit tests (validation, per-backend builders, lockout, shell-quoting). Deep-spec + feature-spec in plans/. Windows Firewall, temporary-rule auto-expiry, fine RBAC roles and mTLS are the next phases.' },
      ],
    },
    {
      version: '8.9.21-alpha.1',
      date: '2026-07-08',
      title: 'vSphere — self-healing connection + Reconnect buttons',
      changes: [
        { type: 'fix', text: 'Fixed "no data" on the vSphere page after a host blip. The server cached the SOAP client for 20 minutes; if its TLS socket died (host reboot, idle firewall drop) the dead client stayed cached and every request failed with "Client network socket disconnected before secure TLS connection was established" until the cache expired. The cached client is now self-healing: any request that hits a stale connection/session error transparently drops the cache, logs in again, and retries once — so data resumes on the next poll instead of being stuck for up to 20 minutes.' },
        { type: 'feature', text: 'Explicit Reconnect buttons: on the vSphere page header, in its per-tab error state, and on the Multi-Host "Host Offline" card (both the grid card and the per-host tab). They force-drop the cached connection (POST /api/vsphere/reconnect) and reload, so you can recover immediately instead of waiting for the auto-refresh.' },
        { type: 'improvement', text: 'The Multi-Host offline card now shows the underlying daemon error (e.g. the TLS message) instead of a generic "unreachable", so it is clear whether the host is down or just needs a reconnect.' },
      ],
    },
    {
      version: '8.9.20-alpha.1',
      date: '2026-07-07',
      title: 'SSH Key Deployer — Windows (OpenSSH) target',
      changes: [
        { type: 'feature', text: 'New "Windows (OpenSSH)" target in the SSH Key Deployer. Windows uses a non-POSIX shell and a different key location, so it gets its own code path: the deploy runs as a single PowerShell -EncodedCommand payload (base64/UTF-16LE) so quoting survives the cmd.exe default shell — no reliance on mkdir/chmod/grep.' },
        { type: 'feature', text: 'Account-type aware: Administrator accounts are served by C:\\ProgramData\\ssh\\administrators_authorized_keys (the default sshd_config Match Group block — a common gotcha), and the deploy locks that file’s ACL to SYSTEM + Administrators with inheritance off (by SID, locale-independent) as sshd requires. Standard users use %USERPROFILE%\\.ssh\\authorized_keys. "Test connection" auto-detects whether the account is an admin and pre-selects the right path.' },
        { type: 'feature', text: 'Manual fallback for Windows: exact elevated-PowerShell steps (install/start OpenSSH Server, Add-Content, icacls) with a public-key download, shown when auto-deploy isn’t possible.' },
      ],
    },
    {
      version: '8.9.19-alpha.1',
      date: '2026-07-07',
      title: 'Dashboard — vSphere / ESXi aware',
      changes: [
        { type: 'feature', text: 'When the selected host is a VMware vSphere / ESXi host, the Dashboard now shows a vSphere summary instead of running Docker widgets against a non-Docker daemon (which showed empty/wrong data even though the host switcher displayed the ESXi server). Stat cards: VMs powered on / off, ESXi hosts, datastores, and a version/security roll-up (green OK / yellow update-available / red EOL or critical CVE).' },
        { type: 'feature', text: 'Below the cards: an info bar (product, version + build, API, counts), per-ESXi-host CPU/Memory gauge cards with uptime and connection state, datastore usage bars (green/amber/red by fill), and a compact VM grid (power dot, guest OS, vCPU/RAM — top 30 with a link to the full page). Auto-refreshes every 30s; "Full vSphere page" button for the complete 7-tab view.' },
      ],
    },
    {
      version: '8.9.18-alpha.1',
      date: '2026-07-07',
      title: 'Dashboard — quick Tools button',
      changes: [
        { type: 'improvement', text: 'A small "Tools" button in the Dashboard header (just before the GitHub link) jumps straight to System → Tools — one click to the utility belt (SSH Key Deployer, password/hash generators, converters, etc.) instead of Settings → Tools tab.' },
      ],
    },
    {
      version: '8.9.17-alpha.1',
      date: '2026-07-07',
      title: 'SSH Key Deployer — Test connection',
      changes: [
        { type: 'feature', text: 'New "Test connection" button next to "Generate & Deploy" in the SSH Key Deployer. Pre-flights the initial SSH login (password or existing key) BEFORE generating anything — confirms you can log in and reports the remote user + the exact authorized_keys path the deploy would write to. Read-only: it never touches authorized_keys. Green "Connected as <user> — will write to <path>" on success, friendly error otherwise (SSH off / wrong password / unreachable).' },
      ],
    },
    {
      version: '8.9.16-alpha.1',
      date: '2026-07-07',
      title: 'SSH Key Deployer (System → Tools)',
      changes: [
        { type: 'feature', text: 'New admin tool: generate an SSH keypair and push the PUBLIC key to a target host’s authorized_keys in one step. Targets: Linux / Docker host, VMware ESXi (root key at /etc/ssh/keys-root/authorized_keys), Proxmox / generic Linux, Git provider (GitHub/GitLab — paste instructions), or just-generate. Per target it asks only the relevant connection fields.' },
        { type: 'feature', text: 'ed25519 (default) or RSA-4096, via Node crypto — ZERO new npm deps. The OpenSSH authorized_keys line and the ssh2-readable private key (openssh-key-v1 container for ed25519) are built by hand. SHA256 fingerprint shown. Private key is offered for download once and never stored on the server unless you explicitly attach it.' },
        { type: 'feature', text: 'The initial connection (password or an existing private key) is used ONCE to install the key and is never stored. Idempotent — the key is only appended if not already present. When auto-deploy isn’t possible (SSH off, unreachable, or a Git provider), the wizard shows exact copy-paste commands + a public-key download instead of erroring.' },
        { type: 'feature', text: 'On ESXi success it offers to attach the private key to a registered vSphere host, so the vSphere SSH Console + Hardware tab work with key auth immediately. Admin-only + audit-logged on every action.' },
      ],
    },
    {
      version: '8.9.15-alpha.2',
      date: '2026-07-07',
      title: 'vSphere / ESXi — interactive SSH console + datastore browse fixes',
      changes: [
        { type: 'feature', text: 'Interactive SSH console for ESXi hosts (like Docker exec): a real xterm.js terminal over an ssh2 PTY, streamed through the existing WebSocket protocol (ssh:start/input/resize). Admin-only, audit-logged. Runs esxcli/vim-cmd directly on the host.' },
        { type: 'feature', text: '"Test SSH" button in the vSphere SSH-access section — verify host/port/user/password or private key before saving.' },
        { type: 'fix', text: 'Datastore browser: files now show (not just folders) — removed the over-restrictive FileQuery from the SearchDatastore spec (empty query = all files + folders). File/folder lists given more vertical spacing so they’re no longer cramped.' },
        { type: 'fix', text: 'Browse-datastore and pod-logs modals now use the app-standard .modal-content backdrop so they dim the page behind them properly.' },
      ],
    },
    {
      version: '8.9.14-alpha.5',
      date: '2026-07-06',
      title: 'vSphere / ESXi — Hardware tab, datastore file ops, service control',
      changes: [
        { type: 'feature', text: 'Hardware tab (SOS-inspired): CPU/memory/sensors/NICs/VIBs pulled live over SSH via esxcli --formatter=json. Requires SSH access configured on the host.' },
        { type: 'feature', text: 'Datastore file browser with download (read-only via the ESXi /folder HTTPS API), plus write ops: upload files and delete files/folders.' },
        { type: 'feature', text: 'Service control: start / stop / restart ESXi host services (e.g. TSM-SSH) from the Services tab. Write ops are admin-only + audit-logged.' },
        { type: 'feature', text: 'VM cards with running/stopped filter, and a per-datastore usage breakdown (VMs / Other / Free stacked bars).' },
        { type: 'fix', text: 'FileQueryFlags property order corrected in SearchDatastore_Task (the VMODL DataObject is order-sensitive — fixed "Required property modification is missing").' },
      ],
    },
    {
      version: '8.9.13-alpha.3',
      date: '2026-07-06',
      title: 'vSphere / ESXi — card-forward UI + live metrics + version/EOL/CVE',
      changes: [
        { type: 'feature', text: 'vSphere page rebuilt into a 7-tab, card-forward layout: Overview / VMs / Datastores / Network / Services / Hardware / Trends.' },
        { type: 'feature', text: 'Live host & VM metrics: CPU %, memory %, uptime, guest/tools status, per-VM storage. ESXi version / build with EOL + known-CVE check (ported knowledge base) surfaced in a Version & Security card.' },
        { type: 'feature', text: 'Trends tab with an SVG sparkline backed by a periodic snapshot poller (migration 079). Host-switcher dropdown now navigates to the right page per daemon type.' },
        { type: 'improvement', text: 'Professional VMs & Services tabs — status badges, icons, mini usage bars — replacing the plain tables.' },
      ],
    },
    {
      version: '8.9.12-alpha.1',
      date: '2026-07-06',
      title: 'vSphere / ESXi — auth & MoRef fixes, non-Docker page polish',
      changes: [
        { type: 'fix', text: 'Standalone ESXi authentication fixed: resolve the real Managed Object References from RetrieveServiceContent (ha-* names) instead of assuming vCenter names, and call RetrieveServiceContent before Login. Fixes "session is not authenticated".' },
        { type: 'fix', text: 'The vSphere page now resolves its OWN daemon host instead of following the global host selection (which could point at a non-vSphere host).' },
        { type: 'fix', text: 'Non-Docker pages switched to the app-standard .tabs/.tab styling; endpoint normalization (auto-prepend https://); Info modal + Edit dialog for non-Docker hosts; correct host-card labels. Fixed a Test-connection crash and empty tab content.' },
      ],
    },
    {
      version: '8.9.11-alpha.1',
      date: '2026-07-06',
      title: 'VMware vSphere / ESXi integration + Hosts docs tabs',
      changes: [
        { type: 'feature', text: 'VMware vSphere / ESXi as a new daemon type. Migration 078 adds vsphere to the CHECK. VSphereClient (stdlib https, ZERO new deps) with hand-rolled SOAP + tolerant XML regex parsing. Login + session cookie caching (20-min in-memory). Read-only: listVMs, listHosts, listDatastores, retrieveServiceContent. Works with standalone ESXi (free/paid) AND vCenter Server — same SOAP surface.' },
        { type: 'feature', text: 'Sidebar entry "vSphere / ESXi (alpha)" gated data-fleet-daemon=vsphere. 3-tab page: VMs (name, power, guest OS, vCPU, memory, UUID) / ESXi Hosts (hostname, connection state, model, CPU, memory, version) / Datastores (name, type, capacity, free, used %, accessible).' },
        { type: 'feature', text: 'Hosts > "Non-Docker host" wizard now includes VMware vSphere / ESXi. Fields: endpoint (https://host, no port), username (root for ESXi / administrator@vsphere.local for vCenter), password, skipTlsVerify (default checked — ESXi ships with self-signed cert). Password encrypted at rest AES-256-GCM.' },
        { type: 'feature', text: 'Hosts page docs section: 3 previous cards (Supported daemon types / How Hosts work / SSH key setup) merged into a single card with 3 tabs. Only one visible at a time. Simpler to scan. Selected tab persists to localStorage.' },
        { type: 'feature', text: 'New howto vsphere-integration.md with dedicated read-only user recipe (both ESXi and vCenter), security notes, troubleshooting.' },
        { type: 'improvement', text: '14 new vsphere-client tests. Full suite 1704 passing across 104 suites (was 1690/103). Positioning: read-only. Power ops / snapshots / VM console → use native vSphere client. The unique value is bridging: browse ESXi, then use Sprint 7 VM Migration to import into Proxmox.' },
      ],
    },
    {
      version: '8.9.10-alpha.1',
      date: '2026-07-06',
      title: 'Gap closure ship 4: Teams + Per-host access control',
      changes: [
        { type: 'feature', text: 'Teams primitive (Portainer G01). Migration 077 adds teams + team_members tables. CRUD service + admin-only routes at /api/teams. teamsForUser(uid) helper. Every mutation audit-logged. UI in follow-up.' },
        { type: 'feature', text: 'Per-host access control (Portainer G02). Migration 077 adds host_permissions with CHECK: exactly-one of {host_id, host_group_id} and {user_id, team_id}. Levels: view / operate / admin. Resolver walks admin-global > direct grant > team grant > group grant, returns highest. filterVisibleHosts() for list-filter use case. Routes /api/host-permissions + /effective + /legacy-default.' },
        { type: 'security', text: 'Backward compatibility: settings.legacy_host_access_default=true seeded post-migration. Non-admin users with no explicit grants see operate on every host to preserve pre-upgrade behavior. Admin toggles off via POST /host-permissions/legacy-default after configuring real permissions. Toggle audit-logged.' },
        { type: 'improvement', text: '13 new tests for teams + host permissions (direct grant, team grant, group grant, precedence, filter visible, legacy default). Full suite 1690 passing across 103 suites (was 1677/102).' },
        { type: 'improvement', text: 'What is still open: Teams UI in Settings, requireHostAccess() middleware wiring on container/image/volume routes, custom RBAC roles (Portainer G11 deferred).' },
      ],
    },
    {
      version: '8.9.9-alpha.1',
      date: '2026-07-06',
      title: 'Gap closure ship 3: volume browser + alerter routes + builder host + FS stacks + Uptime Kuma + docker-run UI',
      changes: [
        { type: 'feature', text: 'Volume file browser (Portainer G07). Launches ephemeral alpine container with volume mounted (ro/rw), runs ls/head/rm. Routes /api/volumes/:name/{browse, read, file}. Path traversal blocked via _safePath — every user path resolves to stay under /data. List + read + delete backend done; upload deferred.' },
        { type: 'feature', text: 'Scoped alert channel routing (Komodo G09). alert_channel_routes(scope_type, scope_id, channel_id, severity_min). Precedence host > host_group > all. Routes /api/alert-routes + preview endpoint /api/alert-routes/resolve.' },
        { type: 'feature', text: 'Builder host concept (Komodo G05). docker_hosts.is_builder + docker_hosts.default_registry_id columns (migration 076). Build dispatch logic in a follow-up.' },
        { type: 'feature', text: 'Filesystem-first stacks discovery (Dockge G04). src/services/stacks-fs.js walks DD_STACKS_DIR (default /opt/stacks, comma-separated) up to depth 3, parses compose files, returns stack summaries. Merge into /stacks route in follow-up.' },
        { type: 'feature', text: 'Uptime Kuma auto-detect (Dockge G08). GET /api/integrations/uptime-kuma scans containers for louislam/uptime-kuma. Returns detected + container info + public URL.' },
        { type: 'feature', text: 'docker-run → compose UI (Dockge G06 finalization). "Convert docker run" button on Stacks page opens paste-command modal with preview of generated YAML.' },
        { type: 'improvement', text: '7 alert-routes tests + 5 volume-browser-safety tests. Full suite 1677 passing across 102 suites (was 1665/100).' },
      ],
    },
    {
      version: '8.9.8-alpha.1',
      date: '2026-07-06',
      title: 'Gap closure ship 2: K8s write ops + pod logs + container webhooks + Docker events',
      changes: [
        { type: 'feature', text: 'Kubernetes write operations (Portainer G04). KubernetesClient.scaleDeployment(ns, name, replicas) + restartDeployment (kubectl rollout restart via annotation patch) + deletePod + cordonNode. Routes /api/kubernetes/{deployments/:ns/:name/{scale,restart}, pods/:ns/:name, nodes/:name/cordon}. Admin-only, audit-logged. Frontend row-action buttons on Deployments + Pods tabs.' },
        { type: 'feature', text: 'Kubernetes pod log streaming (Portainer G05). streamPodLogs() emits data/end/error via SSE at GET /api/kubernetes/pods/:ns/:name/logs. Frontend log-view modal with clear + close. tailLines default 500.' },
        { type: 'feature', text: 'Per-container webhooks (Portainer G06). New container_webhooks table (migration 075) with unique 32-byte tokens. Public trigger POST /webhook/container/:token (no auth, rate-limited 10/min). Management endpoints admin-only. 3 actions: recreate / restart / pull-only.' },
        { type: 'feature', text: 'Real-time Docker events SSE stream (Portainer G09). GET /api/docker/events?filter=container|image|network|volume. Reuses existing dockerService.getEventStream() from src/services/docker.js. Timeline drawer UI in v8.9.9.' },
        { type: 'improvement', text: '7 new k8s-write-ops tests. Full suite 1665 passing across 100 suites (was 1658/99).' },
      ],
    },
    {
      version: '8.9.7-alpha.1',
      date: '2026-07-05',
      title: 'Gap closure ship 1: Host groups + K8s Ingress/NP + KubeConfig + docker-run converter + git multi-host',
      changes: [
        { type: 'feature', text: 'Host groups (migration 073) — Portainer G03 + Komodo G02. New tables host_groups + host_group_members. CRUD service, /api/host-groups routes, groupsForHost() helper. Color + icon + sort_order for UI. Admin-only writes, audit-logged.' },
        { type: 'feature', text: 'Multi-host git stack targets (migration 074) — Komodo G01 (partial). New git_stack_targets join table backfilled from existing single-host stacks. Service + routes for target CRUD + deploy-all fan-out. Full UI polish + deep deployStack() integration in ship 3.' },
        { type: 'feature', text: 'Kubernetes Ingress + NetworkPolicy read (Portainer G13) — listIngresses(ns?) + listNetworkPolicies(ns?) on KubernetesClient. Routes /api/kubernetes/{ingresses, networkpolicies}. Read-only per Sprint 5 anti-features.' },
        { type: 'feature', text: 'KubeConfig download (Portainer G08) — buildKubeconfig(row) emits valid YAML from stored k8s daemon_config. Endpoint GET /api/kubernetes/kubeconfig. Falls back to insecure-skip-tls-verify when no CA cert. Audit-logged.' },
        { type: 'feature', text: 'docker-run → compose converter (Dockge G06 backend) — parseDockerRun(cmd) handles image, --name, -p, -v, -e, --restart, --network, --user, -w, --entrypoint, --cap-add/drop, --privileged, --tty, --tmpfs, --device, --label, --dns, --add-host. Endpoint POST /api/compose/convert. UI paste-command dialog in ship 3.' },
        { type: 'improvement', text: 'Already-shipped audit: Komodo G08 (git stack rollback) — src/services/git.js:rollbackStack() already restores any prior deployment by commit. Marked closed in tracker.' },
        { type: 'improvement', text: '24 new docker-run parser tests + 6 host-groups tests + 4 kubeconfig-builder tests. Full suite 1658 passing across 99 suites (was 1622/96).' },
      ],
    },
    {
      version: '8.9.6-alpha.1',
      date: '2026-07-03',
      title: 'Homelab install tutorials + ESXi→Proxmox walkthrough',
      changes: [
        { type: 'feature', text: '7 new howtos in the new "Homelab setup" category: install-proxmox-on-esxi (nested VM), install-lxd-ubuntu (snap), install-incus-debian (Zabbly repo), install-k3s-single-node (curl-pipe-sh), install-nomad-dev (single binary + systemd), install-podman-rhel (dnf + socket). Each includes docker-dash registration steps.' },
        { type: 'feature', text: 'esxi-to-proxmox-migration.md — end-to-end walkthrough for the Sprint 7 VM Migration tool: export ESXi VM as OVA, publish over HTTP, run the migration from docker-dash, boot the migrated VM on Proxmox. Windows VirtIO driver injection guide included.' },
        { type: 'feature', text: 'homelab-setup-checklist.md — master reference LAN topology (192.168.13.20-27), recommended setup order, per-daemon test workload, promotion-blocker table showing which sprints each successful integration unblocks for beta.' },
        { type: 'improvement', text: 'New "Homelab setup" filter chip in the How-To page category bar. Content-only release — no code changes, no test additions. Full suite still 1622 passing across 96 suites.' },
        { type: 'improvement', text: 'Purpose: turn every alpha caveat "end-to-end not verified against a live daemon" into "verified" by giving operators a concrete recipe. Running the master checklist end-to-end is what promotes Sprints 3/4/5/7/8/10 from alpha to beta.' },
      ],
    },
    {
      version: '8.9.5-alpha.1',
      date: '2026-07-03',
      title: 'PLATFORM alpha: Sprint 9 (Wasm) + Sprint 10 (Nomad) + Hosts UI',
      changes: [
        { type: 'feature', text: 'Sprint 10 — HashiCorp Nomad integration. Read-only alpha: NomadClient (stdlib http/https, zero new deps), auth via X-Nomad-Token, TLS via CA cert. Methods: agentSelf, listNamespaces (graceful 501 for OSS), listJobs/Deployments/Allocations (namespace-scoped), listNodes. Routes /api/nomad/* guard on daemon_type=nomad. Migration 072 adds nomad to the CHECK constraint.' },
        { type: 'feature', text: 'Nomad frontend page nomad-jobs.js with tabs Jobs (default) / Allocations / Deployments / Nodes. Namespace filter. Info card shows agent name + version + region + DC. Sidebar "Nomad (alpha)" gated data-fleet-daemon=nomad.' },
        { type: 'feature', text: 'Sprint 9 — Wasm runtime detection on Docker hosts. _categorizeRuntimes() in docker.js groups OCI runtimes into standard (runc, crun), sandboxed (Kata, gVisor, Firecracker, Nabla, Youki), and wasm (WasmEdge, wasmtime, wamr, Spin, wasmer, crun-wasm). Result exposed at /api/system/info as runtimeCategories.' },
        { type: 'feature', text: 'Hosts page: new "Non-Docker host" button opens a wizard for Incus / LXD / Proxmox / Kubernetes / Nomad. Type-specific fields (transport toggle for Incus/LXD, API token for Proxmox, bearer token for Kubernetes, ACL token for Nomad). Backend dispatches to the right encryptDaemonConfig() helper.' },
        { type: 'feature', text: 'Hosts page: new "Supported daemon types" collapsible docs section — table with columns Type / Auth / What ships / Read-only / Howto for all 7 daemon types + Wasm runtime note + security callout for daemon_config encryption at rest.' },
        { type: 'improvement', text: 'THIS IS ALPHA — Nomad and Wasm end-to-end not verified against live daemons. Nomad read-only in alpha.1 (job submit/stop/restart land in alpha.2). Wasm is detection only (no Deploy-Wasm-app wizard). 13 new Nomad tests. Full suite 1622 passing across 96 suites.' },
      ],
    },
    {
      version: '8.9.4-alpha.1',
      date: '2026-07-03',
      title: 'PLATFORM alpha: Sprint 5 — Kubernetes read-only foundation',
      changes: [
        { type: 'feature', text: 'Kubernetes cluster integration. Read-only alpha: KubernetesClient (stdlib https, zero new deps) with bearer-token auth, CA cert verification, 30s timeout, 16MB response cap. Methods: version, listNamespaces, listPods/Deployments/Services (namespace-scoped or cluster-wide), listNodes. Routes /api/kubernetes/* guard on daemon_type=kubernetes.' },
        { type: 'feature', text: 'Frontend page kubernetes-resources.js with tabs Deployments (default) / Pods / Services / Namespaces / Nodes. Namespace filter dropdown. Info card shows cluster version + Go build + platform. Sidebar "Kubernetes (alpha)" gated via data-fleet-daemon=kubernetes — hidden unless the operator has a k8s host registered.' },
        { type: 'security', text: 'daemon_config (endpoint + bearer token + CA cert + skipTlsVerify + namespace) encrypted at rest via AES-256-GCM (enc: prefix). Howto documents least-privilege ServiceAccount + view ClusterRoleBinding; post-1.24 manual Secret token pattern; per-distro endpoint table (k3s / k0s / MicroK8s / kubeadm).' },
        { type: 'improvement', text: 'THIS IS ALPHA — end-to-end not verified against a live k3s. Read-only in this alpha; scale, rollout restart, delete pod, tail logs land in alpha.2. 17 unit tests. Full suite 1608 passing across 95 suites.' },
        { type: 'improvement', text: 'Positioning (from deep-spec): NOT a Lens/Rancher/Portainer replacement. Anti-features that stay OUT permanently: YAML editor, Helm, Ingress/RBAC/NetworkPolicy editor, kubectl-in-browser, Secret viewer, CRD editor. Docker Dash is for Docker-first operators who happen to run a small k3s at home.' },
      ],
    },
    {
      version: '8.9.3-alpha.1',
      date: '2026-07-03',
      title: 'PLATFORM alpha: Sprint 8 — LXD support',
      changes: [
        { type: 'feature', text: 'Canonical LXD daemon type. Reuses the Incus client (same REST API since the 2024 fork) with a daemonType parameter. New default socket for LXD /var/snap/lxd/common/lxd/unix.socket (snap install); legacy /var/lib/lxd/ supported via explicit daemon_config.socket. HTTPS + client cert flow identical to Incus.' },
        { type: 'feature', text: 'Sidebar entry renamed to "Incus / LXD (alpha)" with data-fleet-daemon="incus,lxd" (new comma-separated OR-matching). Page shows "Incus / LXD instances". Nav item appears when at least one Incus OR LXD host is registered.' },
        { type: 'feature', text: 'Migration 071 widens docker_hosts.daemon_type CHECK to include \'lxd\'. Uses SQLite writable_schema + unsafeMode for in-place edit (RENAME + rebuild would have corrupted the migration_jobs FK from v8.9.2-alpha.1). integrity_check verifies the edit; migration is idempotent.' },
        { type: 'feature', text: 'New howto lxd-integration.md with snap + legacy install recipes, HTTPS + client cert setup, differences from Incus (currently: none that matter), troubleshooting.' },
        { type: 'improvement', text: 'THIS IS ALPHA — end-to-end not verified against a live LXD daemon. API-level identity with Incus makes correctness overwhelmingly likely. 7 new tests in lxd-client.test.js covering daemonType propagation, socket defaults, encrypted config, Incus regression guard. Full suite 1591 passing across 94 suites.' },
      ],
    },
    {
      version: '8.9.2-alpha.1',
      date: '2026-07-03',
      title: 'PLATFORM alpha: Sprint 7 — VM migration to Proxmox',
      changes: [
        { type: 'feature', text: 'One-click VM migration to Proxmox: fill a form with source URL (VMDK/OVA/QCOW2/RAW) + destination Proxmox node/storage/VMID/name. Backend SSHes to the Proxmox node and runs wget + qemu-img convert + qm importdisk + qm set to attach the disk as scsi0 on a new stopped VM. Live progress bar + phase log tail. Sidebar VM Migration (alpha) gated on any Proxmox host registered.' },
        { type: 'feature', text: 'New migration_jobs table (migration 070). Full audit: source spec, destination target, status, progress 0-100, current phase, phase log (bounded 256KB), error, timestamps. Every mutation writes vm_migration_start to audit_log.' },
        { type: 'security', text: 'Source URL fetched by wget ON the Proxmox node — network egress policy applies there, not on docker-dash. SSH creds encrypted at rest via AES-256-GCM. Every shell command uses POSIX close-escape-reopen quoting; VMIDs and names strictly regex-validated. 15min per-command timeout by default, 1h wget, 4h qemu-img convert.' },
        { type: 'improvement', text: 'THIS IS ALPHA — unverified end-to-end. Command sequence is correct per Proxmox wiki, but not tested against a real cluster. No cancel button, no upload source, no VMware source, no Windows driver injection. 18 unit tests. Full suite 1583 passing.' },
      ],
    },
    {
      version: '8.9.1-alpha.1',
      date: '2026-07-03',
      title: 'PLATFORM alpha: Sprint 4 (Proxmox VE) foundation',
      changes: [
        { type: 'feature', text: 'Read-only Proxmox VE integration. New ProxmoxClient (stdlib https, no new dep) with API token auth, 30s timeout, 16MB response cap, self-signed cert support. Read methods: version, listNodes, listVMs, listLXC, listStorages, listBackups, getVM, getLXC. Routes /api/proxmox/* guard on daemon_type=proxmox.' },
        { type: 'feature', text: 'Frontend page pages/proxmox-resources.js with tabs VMs / LXC / Nodes / Storages / Backups. Info panel shows Proxmox version. Sidebar "Proxmox (alpha)" gated via data-fleet-daemon=proxmox — appears only when operator has registered a Proxmox host.' },
        { type: 'security', text: 'daemon_config encryption at rest for Proxmox mirroring Incus alpha.3 pattern. encryptDaemonConfig / decryptDaemonConfig via AES-256-GCM. Plaintext JSON accepted for backward-compat.' },
        { type: 'improvement', text: 'Positioning explicit: docker-dash is NOT a Proxmox UI replacement. Proxmox ships an excellent UI. Value-add: unified panel across mixed Docker + Proxmox infrastructure. Alpha limitations: no state-change actions yet, no admin UI (SQL registration), no noVNC console. 12 new unit tests. Full suite: 1565 passing.' },
      ],
    },
    {
      version: '8.9.0-alpha.3',
      date: '2026-07-03',
      title: 'PLATFORM alpha: Sprint 3 (Incus) consolidation',
      changes: [
        { type: 'fix', text: 'Multi-daemon getInfo dispatch fixes "switch to Incus host and all Docker pages 500". dockerService.getInfo now looks up daemon_type and returns per-daemon shapes: Docker/Podman path unchanged; Incus reads live via IncusClient; Proxmox/Kubernetes stub for future sprints. Unknown daemon type = safe stub so /api/system/info never 500s.' },
        { type: 'security', text: 'daemon_config encryption at rest. IncusClient fromHostRow now handles both plaintext JSON (legacy, alpha.1/2 rows) and encrypted enc: format via existing AES-256-GCM crypto util. New helpers encryptDaemonConfig / decryptDaemonConfig exported. Rotated ENCRYPTION_KEY surfaces a clear error instead of cryptic hex parse fail. Migration snippet in CHANGELOG.' },
        { type: 'improvement', text: 'Fleet-level nav gating via new data-fleet-daemon attribute. Where data-capability gates on the CURRENT host, data-fleet-daemon gates on "at least one host in fleet has this daemon_type". Applied to Incus (alpha) nav — hidden for Docker-only installs, visible the moment an Incus host is registered. Backend /api/hosts now returns daemonType on each row.' },
        { type: 'improvement', text: '4 new unit tests for the encryption + backward-compat round trips. Total: 23 Incus tests, all passing. Full suite: 1553 passing.' },
      ],
    },
    {
      version: '8.9.0-alpha.2',
      date: '2026-07-03',
      title: 'PLATFORM alpha: Sprint 3 (Incus) — write path + routes + UI',
      changes: [
        { type: 'feature', text: 'IncusClient gains write methods (start/stop/restart/freeze/unfreeze/deleteInstance + createSnapshot/restoreSnapshot/deleteSnapshot) with async operation polling (up to 5min for VM ops). 7 new unit tests on top of alpha.1 = 19 total, all passing.' },
        { type: 'feature', text: 'Backend routes at /api/incus/*: info, instances read + state actions + delete, snapshots read+create+restore+delete, images, projects. Every route guards on daemon_type=incus for the target host; wrong host = clear 400 not cryptic socket error. Audit log every mutating action.' },
        { type: 'feature', text: 'Frontend page pages/incus-instances.js: instances table with Name/Status/Type/IPv4/Memory/CPU columns; row actions Start/Stop/Restart/Delete (with danger-confirm). Project selector; server info panel. Sidebar entry "Incus (alpha)".' },
        { type: 'feature', text: 'Howto: incus-integration.md + .ro.md (~200 lines each) covering local rootful setup, remote HTTPS setup with client cert, feature matrix, troubleshooting.' },
        { type: 'improvement', text: 'STILL ALPHA. Verified only against unit-test mocks, not a real Incus daemon. No WebSocket console yet (LXC exec, VM noVNC/SPICE). No instance-create form (use CLI). No snapshot UI. No cred encryption at rest for HTTPS setups. No cluster-aware routing. Multi-daemon host switching is bumpy when moving between Incus and Docker hosts. Nav item always visible (fail-open capability). Read the CHANGELOG or howto for deployment.' },
      ],
    },
    {
      version: '8.9.0-alpha.1',
      date: '2026-07-03',
      title: 'PLATFORM foundation: Sprint 3 (Incus) architecture',
      changes: [
        { type: 'feature', text: 'Alpha release. Ships the FOUNDATION for Incus (LXC + KVM VMs) support but NOT the UI. Database migration 069 adds daemon_type + daemon_config columns to docker_hosts (default docker). New src/services/incus.js — thin HTTP client over Incus REST (unix socket or HTTPS with client cert). READ methods: info, listInstances, getInstance, listSnapshots, listImages, listProjects. 12 unit tests, all passing.' },
        { type: 'improvement', text: 'Deploy this to a Docker-only install: SAFE. Migration is behaviorally a no-op. Deploy to Docker + Incus: EXPERIMENTAL. Write path (start/stop/delete) intentionally NOT shipped in alpha. UI comes in a follow-up release. See CHANGELOG for the SQL to manually register an Incus host during alpha testing.' },
      ],
    },
    {
      version: '8.8.2',
      date: '2026-07-03',
      title: 'PLATFORM: capability-gated nav + stack deploy from compose YAML',
      changes: [
        { type: 'feature', text: 'Nav items can now declare data-capability="X". On boot and every hostChanged event, App._refreshCapabilities fetches the current host /api/system/info matrix and hides items whose capability is false. Ships with the Swarm nav item gated — hides automatically on Podman hosts. Fail-open on missing keys.' },
        { type: 'feature', text: 'Swarm > Stacks tab gets a Deploy Stack from YAML button. Modal takes a stack name + compose YAML textarea. Backend POST /api/swarm/stacks/:name parses the YAML and translates each service into a swarm service spec (image, command, environment, ports, labels, deploy.replicas/mode/restart_policy/placement.constraints). Result panel shows per-service OK/FAIL and skipped features. First-cut MVP; secrets/configs/healthcheck/volumes/depends_on/extends still skipped with warning. Idempotent-ish (existing service with the composed name is removed and recreated).' },
        { type: 'improvement', text: 'Bounds: 512 KB YAML max, 100 services max per stack, stack name regex-validated.' },
      ],
    },
    {
      version: '8.8.1',
      date: '2026-07-03',
      title: 'UX: OCI runtime alternatives surfaced (Kata / gVisor / crun)',
      changes: [
        { type: 'improvement', text: 'System > Info > Docker Engine card now includes an OCI runtimes row when the host has runtimes beyond the default runc. Signals "this host supports sandboxed workloads" for the small audience that runs Kata Containers, gVisor/runsc, crun, or sysbox. A SANDBOXED badge appears next to the row when alternatives are configured. Row is hidden entirely for the common runc-only case. Backend exposes defaultRuntime / runtimes / alternativeRuntimes fields — plumbing for a future container-create runtime picker.' },
      ],
    },
    {
      version: '8.8.0',
      date: '2026-07-03',
      title: 'PLATFORM: Docker Swarm Stacks tab (Sprint 2 gap-fill)',
      changes: [
        { type: 'feature', text: 'New Stacks tab on the Swarm page. Groups services by com.docker.stack.namespace label, shows aggregated replica counts (running/desired) with a colored progress bar (green >=100%, yellow >=50%, red <50%), and lets an admin remove a whole stack with one click (all services drop; volumes and networks persist, matching CLI docker stack rm semantics).' },
        { type: 'improvement', text: 'Backend: GET /api/swarm/stacks derives the list from services + tasks (single trip per host, no extra shape). DELETE /api/swarm/stacks/:name uses a label filter to find all belonging services and removes them best-effort with an audit_log entry summarizing count. Discovery: Sprint 2 of the virtualization roadmap turned out to be 90% already implemented historically — Overview/Nodes/Services/Tasks tabs and all mutating routes were in place. Only the Stacks aggregation was missing.' },
      ],
    },
    {
      version: '8.7.44',
      date: '2026-07-03',
      title: 'PLATFORM: Podman certified — daemon detection + capability matrix',
      changes: [
        { type: 'feature', text: 'Docker Dash now officially supports Podman as a daemon backend. Automatic detection at runtime via version.Components inspection; System > Info shows a purple PODMAN badge and renames "Docker Engine" to Podman. Feature-gates Docker-only capabilities (Swarm, plugins, BuildKit) through a new capabilities matrix returned from /api/system/info so future features (Swarm mgmt sprint) automatically hide on Podman hosts.' },
        { type: 'improvement', text: 'New howto: Podman Integration (en + ro). Covers rootful/rootless setup, SELinux notes for Fedora/RHEL/CentOS, multi-host mixed Docker+Podman, and troubleshooting. 7 new unit tests pin the detection contract. First sprint of a broader Q3-Q4 virtualization roadmap.' },
      ],
    },
    {
      version: '8.7.43',
      date: '2026-07-03',
      title: 'UX: New version available nudge (fixes SPA tab stale after deploy)',
      changes: [
        { type: 'improvement', text: 'Docker Dash is a long-lived SPA. Users keep the tab open across days; hash-based routing does NOT reload index.html, so the JS in memory stays at whatever version was loaded when the tab first opened. HTTP asset URLs already carry ?v=VERSION for cache-busting, but that only helps FRESH page loads. Result: a user with the tab open since v8.7.39 clicked to see the v8.7.42 disk row and saw nothing — no in-app signal to F5. Now: App._initVersionWatcher polls /api/health at boot+30s, every 5 min, and on tab focus regain; when the server version differs from what the JS was loaded with, shows a persistent Toast with an inline Reload button (calls location.reload()). Fires once per session; skips hidden tabs.' },
        { type: 'improvement', text: 'Toast component enhancement: optional opts.action = { label, onClick } param renders an inline outlined-accent button between the message and the close X. Backward-compatible — no existing caller passes a 4th arg.' },
      ],
    },
    {
      version: '8.7.42',
      date: '2026-06-25',
      title: 'UX: Host card shows disk total + available',
      changes: [
        { type: 'improvement', text: 'System > Host card now includes a Disk (Docker root) row: used / total with percentage, available on the right, colored progress bar (green <70%, yellow <90%, red >=90%). Answers "how much room is left before Docker fills the disk". Data source: fs.statfs on the container /data bind-mount, which reports the underlying host filesystem stats where Docker actually stores /var/lib/docker. Row hidden for remote hosts (multi-host) since docker-dash filesystem lives on a different machine. Tooltip shows DockerRootDir so operator can confirm which partition is being measured.' },
      ],
    },
    {
      version: '8.7.41',
      date: '2026-06-25',
      title: 'UX: Prune cards show CLI command + Copy button',
      changes: [
        { type: 'improvement', text: 'Each of the 5 Prune cards (System > Prune tab) now shows the equivalent docker CLI command with a one-click copy button. Operators can fall back to the host shell when the UI fails, times out (esp. huge docker system prune sweeps), or when the Docker socket needs root. A short hint above the grid explains the sudo case. Commands: docker container/image/volume/network prune, docker system prune -a --volumes -f.' },
      ],
    },
    {
      version: '8.7.40',
      date: '2026-06-22',
      title: 'CI: set DATA_DIR in git-timeouts test (CI was red since v8.7.10)',
      changes: [
        { type: 'fix', text: 'src/__tests__/git-timeouts.test.js (added in v8.7.10) forgot to set process.env.DATA_DIR before requiring git.js. The GitService constructor runs fs.mkdirSync(REPOS_BASE) at module-load time; on GitHub runners that lack /data write permission this threw EACCES and aborted the suite. CI test job was red on every push since v8.7.10, but the other workflows (Docker Build, Caddy image, Egress sidecar) stayed green so it went unnoticed. One-line fix mirroring sibling tests. All 5 workflows now green.' },
      ],
    },
    {
      version: '8.7.39',
      date: '2026-06-21',
      title: 'SECURITY+RELIABILITY: CSR temp-dir hardening + more bulk caps',
      changes: [
        { type: 'security', text: 'certificates.generateCsr wrote private key and CSR to predictable /tmp paths (Date.now() suffix). Three issues: (1) predictable paths invited symlink races (CWE-377), (2) fs.writeFileSync without wx flag followed existing symlinks, (3) the PRIVATE KEY got default umask perms (typically 0644 = world-readable) for the duration of the call (CWE-732). On multi-tenant hosts, any local user with /tmp read access could exfiltrate the key. Fixed by switching to fs.mkdtempSync — creates a 0700 directory with a cryptographically-random suffix; all three files live inside that owner-only boundary. wx flag added as defense in depth.' },
        { type: 'fix', text: 'POST /api/notifications/bulk capped at 1000 ids (same pattern as v8.7.36/v8.7.38). Pre-fix 100k+ ids would pin SQLite writer.' },
        { type: 'fix', text: 'POST /api/images/scan-history/delete capped at 1000 ids. Pointer to retention purge cron for full-table sweeps.' },
      ],
    },
    {
      version: '8.7.38',
      date: '2026-06-21',
      title: 'SECURITY+RELIABILITY: groups scope check + remediation shutdown',
      changes: [
        { type: 'security', text: 'POST/DELETE /api/groups/:id/containers passed :id straight to the service without verifying the caller could see the target group. An operator-role user could add/remove containers from another user user-scoped group by guessing the id. CWE-639 Authorization Bypass Through User-Controlled Key. Severity LOW (operator already has wide permissions; the exposure is which containers another user pins in their personal group). Fix: route now checks groups.get(id, req.user.id) first; 404 if not visible.' },
        { type: 'fix', text: 'containerIds[] in groups add was unbounded — 100k entries × INSERT OR IGNORE in one transaction could pin SQLite writer. Capped at 1000 with 413.' },
        { type: 'fix', text: 'Remediation scheduler was not stopped on graceful shutdown. server.js called start() at boot but the matching stop() was missing from the SIGTERM/SIGINT handler — the setInterval kept firing through the rest of shutdown and could mid-execute a runJob against a tearing-down dockerService or closing DB. Added stop() to the shutdown sequence and .unref() to the timer.' },
      ],
    },
    {
      version: '8.7.37',
      date: '2026-06-21',
      title: 'SECURITY: git webhook fail-closed (CWE-345)',
      changes: [
        { type: 'security', text: 'Webhook route had two fail-open patterns. (1) Empty webhook_secret silently disabled signature validation — if admin enabled webhooks without configuring a secret AND deploy_on_push was on, anyone who knew the URL token could force a production deploy. URL tokens leak (PR descriptions, screen recordings, browser history, CDN access logs). (2) Unknown webhook_provider value (typo, custom string) silently returned true from signature validation, accepting any payload. Both fixed to fail closed.' },
        { type: 'fix', text: 'Operator action required: if you enabled webhooks WITHOUT setting a secret AND deploy_on_push is on, configure a secret in Stack > Auto-Deploy > Webhook Secret and update provider-side configuration. Webhooks now return 401 until both are set. If webhook_provider was a typo, fix to github/gitlab/gitea/bitbucket/generic.' },
      ],
    },
    {
      version: '8.7.36',
      date: '2026-06-21',
      title: 'RELIABILITY/DOS: bulk-input caps (secrets rotation + bundle import)',
      changes: [
        { type: 'fix', text: 'POST /api/secrets/rotations/bulk accepted secrets[] with no upper bound. Each entry ran 2 prepared queries (existence check + insert/update) inside a single transaction. A caller could submit 100k entries and pin the SQLite writer for seconds, blocking every other write. Capped at 1000 entries per call; over the cap returns 413 with guidance to split.' },
        { type: 'fix', text: 'stackBundle.importBundle iterated images/volumes/containers arrays unbounded. A malicious or malformed bundle could specify thousands of images; each pull has a 10-min timeout (v8.7.28), so 100 images × 10 min = 16 hours of pinned import work worst-case. Per-array cap of 100 each; over the cap throws clear error.' },
        { type: 'improvement', text: 'Observability services audited (detect + import) — both have explicit HTTP timeouts (2s probe / 10s import), URL validation, protocol allowlist. No fixes needed.' },
      ],
    },
    {
      version: '8.7.35',
      date: '2026-06-21',
      title: 'SECURITY: validate route requireRole gate (CWE-862)',
      changes: [
        { type: 'security', text: 'POST /api/system/stacks/:name/validate only required requireAuth. Every other stack-management route in the same file required admin or admin/operator. A viewer-role user (or any authenticated session) could write up to 2MB of YAML to /tmp and invoke docker compose config on it per request — implicit privilege escalation through the validator. Temp file was cleaned up correctly so no disk leak; concern is the role-level escalation and resource amplification. Added requireRole(admin, operator) to match sibling routes.' },
      ],
    },
    {
      version: '8.7.34',
      date: '2026-06-21',
      title: 'RELIABILITY: execCommand 8MB output cap + 60s timeout',
      changes: [
        { type: 'fix', text: 'dockerService.execCommand buffered the full Docker stream output into a chunks array unbounded. A caller that exec\\u2019d a verbose command (cat /var/log/..., journalctl, ls -R /) could allocate gigabytes of heap. Also had no timeout: a hung subprocess left the promise pending forever and tied up the HTTP handler. Current callers expect short status output but the path inherited the risk. Added 8MB output cap with sentinel suffix on truncation, 60s wall-clock timeout, and a close-event handler in case the daemon fires close instead of end after destroy().' },
      ],
    },
    {
      version: '8.7.33',
      date: '2026-06-21',
      title: 'RELIABILITY/DOS: cap user-supplied LIMIT across 6 routes',
      changes: [
        { type: 'fix', text: 'Six paginated endpoints accepted ?limit= and passed parseInt straight into SQL LIMIT ? with no cap. A caller could request ?limit=1000000 and receive multi-hundred-MB JSON responses, allocating peak heap and tying up the event loop while serializing. All authenticated, no unauthenticated DoS, but repeated requests could saturate memory.' },
        { type: 'fix', text: 'Capped: /api/system/events (1000), /api/alerts/history (500), /api/git/stacks/:id/deployments (200), /api/audit (500), /api/notifications (200), /api/egress-filter/.../block-log-grouped (1000). Matches the Math.min/Math.max pattern already used by routes/audit.js, routes/remediate.js, and v8.7.21 ai-search. Normal UI use unaffected; only oversized explicit requests are bounded.' },
      ],
    },
    {
      version: '8.7.32',
      date: '2026-06-21',
      title: 'RELIABILITY: audit verify streaming + export row cap (OOM bound)',
      changes: [
        { type: 'fix', text: 'auditService.verify ran stmt.all() on the audit_log table. With no fromId/toId filters (the default when admin opens /api/audit/verify), this loaded every row into memory. On a 2-year install with 5M+ rows of ~500-byte average payload, that is ~2.5 GB heap allocated just to walk the hash chain. Replaced with stmt.iterate() — holds one row at a time. Sibling exportJsonl already uses this pattern.' },
        { type: 'fix', text: 'auditService.export materialized both the rows array AND the serialized string in memory (~2× the result size). For million-row exports, ~1 GB peak heap. Added server-side COUNT(*) precheck: if the result would exceed 500k rows, throw 413 Payload Too Large with a clear message pointing operators to narrow the date range or use the streaming exportJsonl path (already used by v8.2.0 monthly archive). Admin-required so no unauthenticated DoS, but careless click could previously OOM the process.' },
      ],
    },
    {
      version: '8.7.31',
      date: '2026-06-21',
      title: 'RELIABILITY: migration.js pull timeout (missed v8.7.28 site)',
      changes: [
        { type: 'fix', text: 'Cross-host migration service had its own docker.pull at migration.js:57 that was missed in the v8.7.28 sweep. Without a destination-host pull timeout, a hung registry would block the migration thread indefinitely with the source still running in pre-cutover state. Now uses the same shared utils/docker-pull helper. Closes the audit: all 8 docker.pull callsites use the shared helper except the SSE-streamed images.js (bounded by client connection lifecycle).' },
      ],
    },
    {
      version: '8.7.30',
      date: '2026-06-21',
      title: 'RELIABILITY: log-pattern per-line length cap (ReDoS bound)',
      changes: [
        { type: 'fix', text: 'log-patterns.js runs 28+ regexes against every line of container output for the Diagnose flow. Several patterns combine greedy quantifiers (.*, \\d+) with literal anchors — e.g. /killed process \\d+.*oom/, /unhandled.*rejection/. These backtrack at O(N²) on long lines that match the prefix but not the trailing literal. A container emitting unbuffered JSON or a giant single-line stack trace (10MB no newlines) would lock the event loop for seconds when Diagnose ran against it. Added per-line truncation to 10K chars before regex matching — worst-case work now ~280k ops, negligible. Patterns match substrings so truncation does not affect detection accuracy.' },
      ],
    },
    {
      version: '8.7.29',
      date: '2026-06-21',
      title: 'HA: rate-limit Lua-atomic + correct retryAfterSec',
      changes: [
        { type: 'fix', text: 'Redis rate-limit retryAfterSec returned the FULL window length instead of time-until-bucket-rolls-over. For a 15-min login window, a client hitting the limit at second 870 was told to wait 900s instead of ~30s. Now computes the correct remaining time per bucket boundary, capped at 1s minimum.' },
        { type: 'fix', text: 'INCR + PEXPIRE was two separate round-trips. If the Redis connection dropped between them (a few ms is enough on a busy/lossy Redis), the bucket key existed with no TTL → grew forever → that (route, IP) was permanently blocked until manual DEL or Redis restart. Fixed via atomic Lua script (one round-trip). HA-only; standalone in-memory limiter was already correct.' },
      ],
    },
    {
      version: '8.7.28',
      date: '2026-06-21',
      title: 'RELIABILITY: docker.pull wall-clock timeout (10min) across 7 sites',
      changes: [
        { type: 'fix', text: 'dockerode docker.pull has no built-in timeout. A registry that stopped responding mid-pull (network drop after handshake, slow-loris registry, single layer hang) would block the calling HTTP request or background job indefinitely. 8 callsites total; 7 converted via new src/utils/docker-pull.js helper with 10-min wall-clock default. Affects: auto-deploy pipeline, dockerService.pullImage, stackBundle, sandbox creation, container recreate, image update, authenticated registry pull, template deploy. SSE-streamed images.js pull is bounded by client connection lifecycle; left as-is.' },
        { type: 'improvement', text: 'Known issue surfaced (not fixed): pipeline + manual container recreate both destroy the original container BEFORE creating the new one. If create/start fails the operator is left with no running container. Auto-rollback needs blue-green pattern, too invasive for a bug-fix release.' },
      ],
    },
    {
      version: '8.7.27',
      date: '2026-06-21',
      title: 'RELIABILITY: SSH tunnel exponential-backoff infinite retry',
      changes: [
        { type: 'fix', text: 'SshTunnelService._scheduleReconnect scheduled ONE reconnect 15s after a tunnel failure. If that retry failed, the tunnel was left permanently dead — any network outage longer than 15s meant the host stayed offline until manual re-add or process restart. Real-world triggers: remote daemon restart > 15s (kernel update, big image pull, host reboot), brief WAN outage, sshd restart. Now retries forever with exponential backoff (15s, 30s, 60s, 2min, 4min, capped at 5min) so hosts self-heal after any transient outage.' },
      ],
    },
    {
      version: '8.7.26',
      date: '2026-06-21',
      title: 'RELIABILITY: bounded cooldown Maps + workflow webhook timeout',
      changes: [
        { type: 'fix', text: 'eventNotifier.cooldowns and workflows._cooldowns were unbounded JS Maps. One entry per unique (event, container) or (rule, container) combo, never removed. On busy hosts with ephemeral containers (CI runners, autoscalers), Maps could reach millions of entries over weeks — slow memory leak. Now LRU-by-eviction: when Map exceeds 5000 entries, prune by age (1min for eventNotifier, 24h for workflows). Amortized O(1) per insert.' },
        { type: 'fix', text: 'Workflow "webhook" action called fetch(actionConfig.url) with no AbortController. A hung webhook target blocked the entire serial evaluate() loop for every subsequent rule × container for as long as the remote stayed unresponsive (Node fetch has no default timeout). Added explicit 10s timeout matching every other webhook/notification path. Same risk class as the v8.7.19 ntfy fix.' },
      ],
    },
    {
      version: '8.7.25',
      date: '2026-06-20',
      title: 'HA: kickstart leader election at boot (no 10s cold-start gap)',
      changes: [
        { type: 'fix', text: 'cluster.isLeader() used a lazy-init pattern — the Redis election loop only started on the first isLeader() call. But no code called isLeader() at boot. The first invocation was the first fast setInterval tick (alert-evaluate 10s after boot). So HA mode spent its first ~10s in unknown leader state, during which gitPolling stayed unstarted, the WebSocket Docker event stream stayed unstarted, and leader-gated cron ticks no-oped. Added a single kickstart call at the end of jobs.startAll() so the election fires immediately at boot. Standalone is unaffected (isLeader() returns true synchronously there).' },
      ],
    },
    {
      version: '8.7.24',
      date: '2026-06-20',
      title: 'RELIABILITY: stats rollup UNIQUE index now includes host_id (multi-host correctness)',
      changes: [
        { type: 'fix', text: 'UNIQUE indexes on container_stats_1m, container_stats_1h, container_stats_1d were on (container_id, bucket) only — missing host_id. The aggregation queries GROUP BY (host_id, container_id, bucket) and INSERT includes host_id, so two hosts with the same container_id (snapshot restored across hosts, backup-imported state) would have all but one host bucket silently dropped by INSERT OR IGNORE. Migration 068 reshapes the constraint to (host_id, container_id, bucket).' },
        { type: 'improvement', text: 'Practical impact is low — Docker generates random 64-char container IDs so collision under normal operation is cryptographically negligible. The fix matters for installs that move container snapshots between hosts or import backup state.' },
      ],
    },
    {
      version: '8.7.23',
      date: '2026-06-20',
      title: 'FUNCTIONALITY/HA: git auto-deploy config takes effect immediately (no restart)',
      changes: [
        { type: 'fix', text: 'PUT /api/git/stacks/:id/auto-deploy updated the DB row but never told gitPolling to (re)start/stop the interval. Toggling Auto-deploy ON via the UI → polling never started until restart. Toggling OFF to stop surprise deploys → polling kept firing. Changing the interval seconds → DB updated but old interval kept ticking at the old cadence. The {ok:true} response made it look like the change took effect, so operators trusted the UI and worked with stale polling state.' },
        { type: 'fix', text: 'In HA mode, even worse: gitPolling.startAll only runs on the leader. If the API request landed on a reader, the actual polling lived on the leader, which never heard about the DB change. Fix: new gitPolling.reconcileStack(id) method (leader-gated), called locally by the route + fanned out via cluster.publish so the actual leader reconciles regardless of which replica got the API call. In standalone the pubsub is a no-op. End-to-end latency post-fix: <1ms standalone, one Redis round-trip in HA.' },
      ],
    },
    {
      version: '8.7.22',
      date: '2026-06-20',
      title: 'RELIABILITY: registry rewrap lazy (no shutdown race, no test teardown noise)',
      changes: [
        { type: 'fix', text: 'RegistryService constructor was scheduling the legacy XOR to AES-GCM password rewrap via setImmediate fire-and-forget. Two real problems: (1) in production, if SIGTERM hit right after construction (fast docker stop, failing health check restart), the immediate would fire during shutdown — reopen the DB singleton, re-run the migration runner, decrypt passwords, write back to disk — while the rest of the app tore down, leaking the connection. (2) In Jest, the immediate fires after test body finishes but before Jest exits, hitting a closed DB and producing three "Cannot log after tests are done" warnings per run, masking real teardown leaks. Fix: constructor no longer schedules anything async. Rewrap is now lazy-on-first-use via a _rewrapped flag, triggered the first time any encrypted password is decrypted.' },
        { type: 'improvement', text: 'For installs with no private registries configured, the rewrap simply never runs — no work is wasted. For installs with registries, the rewrap fires on the first private-registry pull/push (or first list of repos), which happens well after boot — no shutdown race window. Idempotent (already-AES-GCM rows are detected and skipped) so multiple fires are safe.' },
      ],
    },
    {
      version: '8.7.21',
      date: '2026-06-20',
      title: 'RELIABILITY/COST: AI search input length cap (2000 chars)',
      changes: [
        { type: 'fix', text: 'POST /api/audit/ai-search validated that query was a non-empty string but did NOT cap its length. With the 2MB body-parser limit, a hostile or careless admin could send megabyte-scale prompts straight to the configured LLM. At OpenAI/Anthropic input pricing (~$3-15 per 1M tokens, ~4 chars/token), a single 2MB query = ~500K tokens = $1.50-$7.50 per call. Now caps at 2000 chars (audit-search queries are natural-language questions, normally well under 200 chars).' },
        { type: 'improvement', text: 'Closes the AI input-side bounds. Response side was already protected — maxTokens: 256, schema validation drops LLM hallucinations, server-side limit cap at 200.' },
      ],
    },
    {
      version: '8.7.20',
      date: '2026-06-20',
      title: 'RELIABILITY: transactional /restore + accurate response semantics',
      changes: [
        { type: 'fix', text: 'POST /api/system/backup/restore was not transactional — a crash mid-restore (OOM/SIGTERM/disk-full/restart) left the settings table half-applied with some keys updated and others not. Wrapped in db.transaction(...) so a non-row error rolls back the entire restore; per-row "skip bad row" semantics for apiKeys preserved.' },
        { type: 'fix', text: 'Restore response no longer reports misleading "users: 0". The backup format intentionally exports user metadata (id/username/role) for inspection but omits password_hash + mfa_secret — restoring users would create accounts that cannot authenticate. The silent counter made the route look broken when it was correct-by-design. Now removes users from the counter and adds a clear explanatory note when the backup file contains user records.' },
        { type: 'improvement', text: 'Known issue documented: PUT /s3-config mutates config in memory without persistence — S3 credentials saved via the UI are lost on container restart. Fix deferred; needs settings-table fallback design.' },
      ],
    },
    {
      version: '8.7.19',
      date: '2026-06-20',
      title: 'RELIABILITY: ntfy timeout + concurrent notification dispatch',
      changes: [
        { type: 'fix', text: 'ntfy channel called fetch directly without the AbortController/timeout wrapper that every other provider uses via the _post helper. A hung ntfy.sh request would block dispatch for that channel indefinitely. Added explicit 10s timeout matching _post.' },
        { type: 'fix', text: 'sendToAll awaited channels serially. With N active channels, worst-case latency was N×T_slow — a single hung channel (especially ntfy without its timeout) blocked every subsequent channel for the same alert. Switched to Promise.allSettled so all channels dispatch concurrently. Per-channel error isolation preserved. Total latency is now max(T_channel) instead of sum(T_channel).' },
      ],
    },
    {
      version: '8.7.18',
      date: '2026-06-20',
      title: 'SECURITY: WebSocket exec per-stack permission check + audit (CWE-862)',
      changes: [
        { type: 'security', text: 'WebSocket exec:start only checked role !== viewer; it bypassed the per-stack permission system that admins configure in Settings > Users > Stack Permissions. An operator demoted to view on a sensitive stack could still get a shell into any container on that stack by speaking WebSocket directly. The HTTP container-action route always enforced this; the WS exec gate was the gap. Now applies the same permService.getEffectiveRole / hasPermission(..., operate) check.' },
        { type: 'fix', text: 'WS exec sessions were not audited, despite CLAUDE.md mandating audit trails for any state-changing action. Container start/stop/restart/remove all audited via HTTP; exec — the most privileged operation — did not. Now logs container_exec audit entry with userId, hostId, shell, IP.' },
        { type: 'improvement', text: 'Connection handler captures req.socket.remoteAddress at connect time so any future audit events have correct IP attribution.' },
      ],
    },
    {
      version: '8.7.17',
      date: '2026-06-20',
      title: 'SECURITY: alerts.updateRule mass assignment + column-name injection (CWE-915)',
      changes: [
        { type: 'security', text: 'alertService.updateRule iterated Object.entries(req.body) with an else-branch that pushed any user-supplied key into a dynamic UPDATE statement. Two attack shapes: (1) mass-assignment — any column of alert_rules became writeable, including audit-trail columns created_by and created_at; an operator could re-attribute or backdate their own rule. (2) column-name injection — a crafted key with embedded SET-clause syntax could bypass per-field intent and mutate multiple columns from one logical field.' },
        { type: 'fix', text: 'Replaced with explicit ALLOWED allowlist matching the pattern already used by the other 5 sibling builders in the codebase (auth.updateUser, git.updateCredential, git.updateStack, notificationChannels.update, securityAlerts.updateRule). Unknown keys silently dropped. 3 new tests guard the regression. Auth-required (admin/operator), no unauthenticated exploit; severity MEDIUM. Backward-compatible.' },
      ],
    },
    {
      version: '8.7.16',
      date: '2026-06-20',
      title: 'A11Y: Modal uses inert (no more aria-hidden console warning)',
      changes: [
        { type: 'fix', text: 'Modal.close() set aria-hidden=true BEFORE the 300ms close animation finished, while a button inside the modal was still focused — triggering the browser warning "Blocked aria-hidden on an element because its descendant retained focus". Switched to the `inert` attribute per the WAI-ARIA spec recommendation: inert auto-blurs focused descendants when set, eliminating the warning entirely. aria-hidden is kept as legacy fallback for pre-2022 browsers.' },
        { type: 'fix', text: 'Bonus: sub-overlay (Modal.openSub) was created on the fly but missing role="dialog" and aria-modal="true" — screen readers were treating it as a generic div. Now both overlays consistently set role/aria-modal/inert/aria-hidden through the same lifecycle.' },
      ],
    },
    {
      version: '8.7.15',
      date: '2026-06-20',
      title: 'RELIABILITY: remediate exec timeout + scanner version probes',
      changes: [
        { type: 'fix', text: 'remediate.js local-exec path was missing the 30s timeout its SSH sibling had — a hung child process during plan execution blocked the user POST /api/remediate/.../execute indefinitely. Now matches SSH path with explicit 30s timeout.' },
        { type: 'fix', text: 'Scanner version probes (trivy/grype/docker-scout --version) had no timeout — a broken install with a hung subprocess could hang GET /api/images/scanners. Now 5s timeout on each. Closes the execFileSync audit sweep: all 24 sync-exec call sites in src/ now have explicit timeouts.' },
      ],
    },
    {
      version: '8.7.14',
      date: '2026-06-20',
      title: 'RELIABILITY: cron overlap guard + bootstrap purge leader-gating',
      changes: [
        { type: 'fix', text: 'Cron/setInterval jobs now dedupe overlapping ticks. Without this, fast-cadence jobs (alert-evaluate every 10s, sandbox-ttl-sweep every 30s, security-alert-windowed every 60s) could pile up when a tick exceeded its interval — causing duplicate alert notifications, concurrent docker calls on the same host, and double audit-log entries. A new 5-minute stall watchdog logs "tick still running after 300s — possible stall" so runaway jobs are visible in ops.' },
        { type: 'fix', text: 'Bootstrap purge-old-data setTimeout was not leader-gated — both HA replicas ran the initial purge 30s after boot. Idempotent so never corrupted data, but doubled cleanup load and audit noise on cold-start. Now wrapped with _m so only the leader runs it.' },
      ],
    },
    {
      version: '8.7.13',
      date: '2026-06-20',
      title: 'RELIABILITY: nodemailer explicit timeouts (10s/5s/30s)',
      changes: [
        { type: 'fix', text: 'nodemailer defaults to a 10-minute socket timeout. Password-reset and alert sends await transporter.sendMail in the request handler, so a misbehaving SMTP server (silent drop / post-greeting hang / DNS routing issue) would block the user request for up to 10 minutes — spinner forever, express worker tied up. Tightened to explicit 10s connection / 5s greeting / 30s socket. Closes the network-timeout audit sweep: every network-bound service in the codebase now has a sane explicit timeout.' },
      ],
    },
    {
      version: '8.7.12',
      date: '2026-06-20',
      title: 'RELIABILITY: Docker timeout consistency + sandbox multi-host TTL sweep',
      changes: [
        { type: 'fix', text: 'Docker connection request timeout (30s) is now applied consistently to all three connection types (Unix socket / TCP / SSH-tunneled). Previously only TCP had it — a hung remote Docker daemon could freeze listContainers/inspect/pull forever on socket and SSH-tunneled hosts, even though the SSH tunnel keepalive (10s × 3) kept the transport alive. Streaming endpoints (logs follow, attach, exec) unaffected.' },
        { type: 'fix', text: 'Sandbox TTL sweep was leaking remote sandboxes forever — POST /containers/sandbox is multi-host aware, but the cron sweep was hardcoded to local Docker only. Now iterates all active hosts with per-host error isolation (one unreachable host does not stall the rest). Per-container cleanup errors are logged at warn level instead of being silently swallowed.' },
      ],
    },
    {
      version: '8.7.11',
      date: '2026-06-20',
      title: 'SECURITY: MFA recovery-code lookup timing leak',
      changes: [
        { type: 'security', text: 'Fixed a timing-attack vector in MFA recovery-code verification. verifyMfaRecovery used Array.indexOf short-circuit string equality, so an attacker with a valid mfaToken (obtainable when valid username+password is stolen) could time their requests to determine prefix matches of recovery codes — meaningfully accelerating brute force against the small recovery-code search space. Replaced with a constant-time iteration that always loops through ALL stored codes (no early break) using crypto.timingSafeEqual per comparison. Total wall-clock time is now independent of match position. 5 new tests (suite 1512 → 1517). Backward-compatible, no config change required.' },
      ],
    },
    {
      version: '8.7.10',
      date: '2026-06-20',
      title: 'RELIABILITY: git operations could hang forever (no timeouts on simple-git)',
      changes: [
        { type: 'fix', text: 'A slow or hung git remote (dead TLS handshake, rate-limited host, network blip) was blocking the underlying git child process FOREVER. Three real consequences: (1) gitPolling cron stopped polling the affected stack silently, because the _checking guard was never released; (2) interactive endpoints (/git/stacks/:id/check, deploy, rollback, credential test, clone) tied up an express worker until the OS gave up; (3) the initial clone path left the stack stuck in "deploying" status indefinitely. Root cause: no simpleGit() call site passed a timeout option.' },
        { type: 'fix', text: 'Three operation-class budgets applied to every simpleGit() instance: remote probe (ls-remote) 30s, fetch/pull/log 2min, initial clone 5min. On timeout, simple-git throws cleanly, existing catch blocks log it, the _checking guard self-releases on the next interval, the express worker frees, and the stack error path resets the status. 6 new unit tests including a source-level guard that scans git.js and fails if a future edit adds a new simpleGit() call without the _gitOpts() timeout helper. Suite 1506 → 1512. Backward-compatible, no config change.' },
      ],
    },
    {
      version: '8.7.9',
      date: '2026-06-20',
      title: 'RELIABILITY: OIDC outage on IdP key rotation + discovery caching',
      changes: [
        { type: 'fix', text: 'When an OIDC IdP (Entra, Okta, Keycloak, Google) rotated its signing keys mid-cache-window, every user was locked out of SSO for up to 60 minutes until the cached JWKS expired. Now the verifier force-refreshes the JWKS exactly once when the cached set does not contain the token kid — the canonical OIDC client cache strategy (RFC 7517 §4.5). A per-issuer 1-minute cooldown prevents attacker-driven DoS via random-kid tokens. New "OIDC JWKS force-refresh succeeded (likely IdP key rotation)" log line makes rotation events visible in ops.' },
        { type: 'improvement', text: 'Discovery (/.well-known/openid-configuration) is now cached (1-hour TTL). Was being live-fetched twice per login (in /oidc/login and /oidc/callback) plus a third time on JWKS miss — eliminates 2 of 3 IdP round-trips on the warm path, ~200-1000ms latency win per login.' },
        { type: 'fix', text: 'Tightened the single-key JWKS fallback: only applies when the token itself has NO kid (rare but valid OIDC). Previously the fallback silently grabbed the stale single cached key when the token kid did not match — masking the key-rotation case with a confusing downstream signature error.' },
        { type: 'improvement', text: '7 new unit cases pin the cache contract end-to-end. Injectable fetcher (_oidcCacheInternals.setFetcher) keeps the test surface clean without touching the network. Suite 1499 → 1506.' },
      ],
    },
    {
      version: '8.7.8',
      date: '2026-06-19',
      title: 'SECURITY FIX: OIDC silent admin demotion when groups claim is absent',
      changes: [
        { type: 'security', text: 'Fixed a silent privilege change in the v8.7.6 OIDC group-mapping path. When the IdP momentarily failed to emit the groups claim (Entra "groups overage" for users in >200 groups, app-registration regression, userinfo-endpoint fallback, broker scope strip), the callback was falling back to OIDC_DEFAULT_ROLE and OVERWRITING the existing user role — silently demoting admins to viewer with no error. Worst case: a sole admin could demote themselves on their own sign-in and lock the org out.' },
        { type: 'fix', text: 'New pure helper _hasUsableGroupsClaim distinguishes "user is in no relevant group" (legitimate fallback) from "IdP did not tell us about groups" (preserve existing role). The callback now gates updateRole on evidence, not on configuration. Entra "groups overage" indicator (_claim_names.groups + Graph URL) is detected and treated as no-usable-claim. A warn-level log surfaces the underlying IdP issue so ops can spot the >200-group case immediately. 7 new unit tests, suite 1492 → 1499. Backward-compatible — no config changes required.' },
      ],
    },
    {
      version: '8.7.7',
      date: '2026-06-17',
      title: 'Deployment Configurator + recipe library',
      changes: [
        { type: 'feature', text: 'New wizard at System → Tools → Deployment Configurator. Pick one of 7 recipes (standalone, Caddy auto-HTTPS, Traefik v3, Nginx Proxy Manager, Docker Swarm + Traefik, HA mode with 2 replicas + Redis, Synology DSM), fill the fields specific to it (domain, email, host port, network name, certResolver, redis password, Synology stack path), watch the docker-compose.yml rebuild live on the right, then Copy or Download .yml. Reverse-proxy + TLS + mode setup is where most self-hosted-app friction lives — this turns the 30-minute "I have setup X, build me a compose" job into 30 seconds.' },
        { type: 'docs', text: 'Same 7 recipes ship as static files under examples/deployments/ for browsing on GitHub, with a "Which one is for me?" decision-tree README. Single source of truth in public/js/components/deployment-configurator.js; scripts/generate-deployment-examples.js snapshots the static files. 36 new unit tests guarantee every recipe parses through the yaml lib with both defaults and custom options.' },
      ],
    },
    {
      version: '8.7.6',
      date: '2026-06-17',
      title: 'OIDC: group→role mapping + Entra ID how-to (issue #11)',
      changes: [
        { type: 'feature', text: 'OIDC group → role mapping for Microsoft Entra ID (and any OIDC IdP — Okta, Keycloak, Google, Authentik, Authelia). Four new env vars: OIDC_GROUP_CLAIM (default groups), OIDC_ROLE_ADMIN_GROUPS / OIDC_ROLE_OPERATOR_GROUPS / OIDC_ROLE_VIEWER_GROUPS — comma-separated, accept Entra group GUIDs or display names, case-insensitive. Admin > operator > viewer precedence when a user is in groups for multiple roles. When mapping is configured, the role is re-evaluated on EVERY login so demoting someone in Entra demotes them in Docker Dash on next sign-in.' },
        { type: 'docs', text: 'New how-to "OIDC SSO with Microsoft Entra ID (Azure AD)" under Security — full setup from app registration through groups-claim emission, env-var template, role-assignment semantics, and troubleshooting. The OIDC backbone itself has been in place since v8.0 (discovery, RS256 JWKS verification, state CSRF, SSO login button) but was undocumented — this guide closes the discoverability gap.' },
        { type: 'improvement', text: '12 new unit tests for the pure group→role resolver (precedence, GUID + display-name matching, custom claim name, defensive nulls). Non-breaking: when no group lists are configured, behaviour is exactly as before — every SSO user gets OIDC_DEFAULT_ROLE and existing user roles are never overwritten by OIDC.' },
      ],
    },
    {
      version: '8.7.5',
      date: '2026-06-16',
      title: 'Fix: System → Prune buttons returned 404',
      changes: [
        { type: 'fix', text: 'The five Prune buttons on System → Tools (Containers / Images / Volumes / Networks / All) all returned 404 because the frontend was calling POST /api/system/prune/<type> but the backend only had the legacy POST /api/system/prune with boolean-flag body. Added the per-type route on the backend (same audit + permissions stack), keeping the legacy route working. Browser-verified all 5 types return 200 with SpaceReclaimed.' },
      ],
    },
    {
      version: '8.7.4',
      date: '2026-05-27',
      title: 'Template Configurator: better password detection + Synology DSM export',
      changes: [
        { type: 'improvement', text: 'The Configure dialog password generator now finds the fields it was missing. The previous detector matched only the literal substrings SECRET/PASSWORD/_KEY/TOKEN — so MONGO_PASS, RABBITMQ_DEFAULT_PASS, PASSPHRASE etc. all slipped through. Rewritten as a word-bounded regex covering PASSWORD/PASSWD/PASS/PWD/PW/PASSPHRASE/SECRET/TOKEN/API_KEY/MASTER_KEY/PRIVATE_KEY/JWT/SALT/CREDENTIALS, with safeguards against false positives like BYPASS, KEYSTORE_PATH and KEY_ALG.' },
        { type: 'improvement', text: 'Second safety net: if the default value LOOKS like a placeholder (changeme, changeme123, base64:CHANGE..., generate-strong-secret), the field is treated as a password even when the key does not say so. Both branches also place the field in the Security category.' },
        { type: 'feature', text: 'New "Synology export" button next to Deploy in the Configure modal. Opens a sub-modal with the compose YAML rewritten for Synology DSM Container Manager: strips top-level volumes/configs/secrets and per-service configs/secrets/healthcheck/deploy blocks (DSM does not apply them), and rewrites named-volume and ./relative mounts to bind mounts under /volume1/docker/<stack>/<service>/ so they show up in File Station and back up cleanly. Output panel has Copy + Download .yml.' },
      ],
    },
    {
      version: '8.7.3',
      date: '2026-05-27',
      title: 'Template deploy: per-stack network (service-name DNS)',
      changes: [
        { type: 'fix', text: 'Multi-service template stacks (UniFi, WordPress, ai-rag-stack…) silently broke because the default Docker bridge network does NOT resolve container names — the UniFi MONGO_HOST=unifi-db failed with "unifi-db is not reachable". Fixed: the deploy now creates a per-stack <stackName>_default user-defined bridge network and attaches every container with the service name as alias, exactly like docker compose up does. Sibling services now resolve each other by name.' },
      ],
    },
    {
      version: '8.7.2',
      date: '2026-05-27',
      title: 'Template deploy: parser rewrite + persistent error dialog',
      changes: [
        { type: 'fix', text: 'Fixed a long-standing latent bug: the Docker-API template deploy returned "no command specified" for every template with a top-level volumes: block (postgres, redis, mariadb, every LSIO template…). The hand-rolled line parser treated any 2-space-indented name: as a service, so volumes: → redis-data: created a phantom service with no image. Rewritten to use the yaml package — extracts only doc.services.*, correctly ignores top-level volumes/configs/networks blocks.' },
        { type: 'fix', text: 'Deploy errors no longer flash in a toast that disappears in 4 seconds. Failures now open a persistent sub-modal with the full Docker error, the failing service + container name, any partial deploys, the compose YAML that was sent, and a Copy button. Closes only on user action so you can actually read and debug what went wrong.' },
        { type: 'improvement', text: 'Template deploy now honors command: (string form via /bin/sh -c, array form passed through), container_name: overrides, and IP-prefixed ports like "127.0.0.1:2375:2375" (lsio-socket-proxy). Imageless services produce a clear 400 with the offending service name instead of the cryptic generic Docker error. UniFi template simplified to root Mongo credentials so it deploys cleanly via the API (the prior inline configs script was a Compose-CLI-only feature).' },
      ],
    },
    {
      version: '8.7.1',
      date: '2026-05-27',
      title: 'Templates dialog: search field',
      changes: [
        { type: 'improvement', text: 'Containers → Templates now has a live search field at the top that filters the 84-card grid by name, description, category or id. Intersects with the existing category buttons (both filters apply), shows a "<N> of <M>" counter, and an empty state when nothing matches. The search field auto-focuses so you can just type. The modal is also wider (min(1100px, 96vw)) to breathe with the larger catalog.' },
      ],
    },
    {
      version: '8.7.0',
      date: '2026-05-27',
      title: 'LinuxServer.io template batch (35 images)',
      changes: [
        { type: 'feature', text: '35 new built-in templates drawn from docs.linuxserver.io/images-by-category — ready to deploy from Containers → Templates. Covers the self-hoster favorites: media servers (jellyfin / emby / plex), the *arr stack (sonarr / radarr / lidarr / bazarr + prowlarr / jackett / nzbhydra2), downloaders (qbittorrent / transmission / deluge / sabnzbd / nzbget), books (calibre-web / kavita / lazylibrarian), dashboard (heimdall), photos (piwigo), and more.' },
        { type: 'feature', text: 'Also: programming (code-server), remote desktop (webtop), reverse proxy (swag with certbot + fail2ban), DNS (duckdns / ddclient), backup (duplicati / syncthing), monitoring (healthchecks / smokeping / speedtest-tracker), family (babybuddy), recipes (grocy), file sharing (snapdrop), web tools (changedetection.io), docker (socket-proxy) and IRC (thelounge). All registered with verification date 2026-05-27.' },
        { type: 'improvement', text: 'Each template uses the canonical LSIO skeleton (PUID/PGID/TZ + /config volume + lscr.io/linuxserver/<slug>:latest) and the well-known port for that service. Every compose YAML was round-trip parsed through the yaml lib (0 failures). IDs prefixed lsio- to coexist with non-LSIO equivalents. Curated batch deliberately excludes desktop-via-browser (GPU/DRINODE quirks) and DB-dependent images — both can be added on request.' },
      ],
    },
    {
      version: '8.6.2',
      date: '2026-05-27',
      title: 'UniFi Network Application template',
      changes: [
        { type: 'feature', text: 'New built-in template "UniFi Network Application" (Networking category) — a self-hosted Ubiquiti UniFi controller (LinuxServer.io image) with a dedicated MongoDB 7.0 sidecar. The mongo user-creation script ships inline via Compose configs: { content: } so the stack is self-contained (no host file to bind-mount), and the controller is gated on a mongosh healthcheck so it waits for Mongo to be ready instead of crash-looping on first start.' },
        { type: 'feature', text: 'All 9 standard UniFi ports declared with role comments (4 required: 8443 admin / 8080 device / 3478 STUN / 10001 AP discovery; 5 optional). Header comment documents the post-deploy steps and the critical "rotate MONGO_PASS and the init script pwd together before first deploy" gotcha. Requires Docker Compose 2.23+ for the inline configs content.' },
      ],
    },
    {
      version: '8.6.0',
      date: '2026-05-22',
      title: 'Exposed Ports audit',
      changes: [
        { type: 'feature', text: 'New "Exposed Ports" button on the Containers page opens a modal auditing every container that publishes a port to the host — your "what is reachable from outside?" view in one place. One row per published mapping (deduped across IPv4/IPv6), sortable on every column (numeric for ports) with a live filter, and click-through to the container detail.' },
        { type: 'feature', text: 'Security-minded extras: exposure classification (0.0.0.0/:: = Public on all interfaces in red, 127.0.0.1 = Localhost only in green, or the specific bind IP), service-name hints from a common container-port map (SSH, MySQL, Redis, MongoDB, PostgreSQL, …), and flagging of sensitive services (databases, SSH, RDP, Docker API) reachable on all interfaces — with a tinted row, a ⚠ marker, and a headline "N sensitive services publicly exposed" count.' },
        { type: 'feature', text: 'Export the audit to CSV or real .xlsx, or Copy to clipboard. The .xlsx and CSV writers are new zero-dependency, no-build Utils helpers (the .xlsx builds valid OOXML via stored ZIP entries + CRC32, numbers as numeric cells) — now reusable by any page. Purely client-side; no backend changes.' },
      ],
    },
    {
      version: '8.5.2',
      date: '2026-05-21',
      title: 'Standardized detail views — images',
      changes: [
        { type: 'feature', text: 'Images now have a real detail view at #/images/<id> — previously everything was a modal. Three standardized tabs: Summary (tags, full ID, digest, size, architecture/OS, labels), Monitor (layer history with per-layer commands and relative-size bars), and Inspect (raw JSON). This is the first net-new view in the detail-standardization rollout (volumes + networks shipped earlier).' },
        { type: 'improvement', text: 'The image list\'s Inspect action (and the context-menu "View Details") now opens this detail page instead of a JSON modal — the old inspect modal is retired. The separate "View Layers" modal still works alongside the new Monitor tab. Vulnerability-scan integration into the detail is deferred for a later step.' },
        { type: 'improvement', text: 'Browser-verified end to end (direct navigation + list-button navigation + all three tabs); volumes and networks re-checked for shared-component regression. Built from a per-page feature-spec under the accepted deep-spec.' },
      ],
    },
    {
      version: '8.5.1',
      date: '2026-05-21',
      title: 'Standardized detail views — networks',
      changes: [
        { type: 'improvement', text: 'Network detail is the second page migrated onto the new DetailShell, with standardized Summary / Monitor / Inspect tabs (general + IPAM + driver options / connected containers with IPs and MAC / raw JSON). Same information as before, now with keyboard tab navigation and the same consistent chrome as volume detail.' },
        { type: 'improvement', text: 'Part of the safest-first detail-view standardization rollout (volumes shipped in 8.5.0). Verified in-browser, and volumes re-checked for no shared-component regression. Next: images gets a real tabbed detail view (replacing its JSON modal), then container and stacks.' },
      ],
    },
    {
      version: '8.5.0',
      date: '2026-05-21',
      title: 'Standardized detail views — shell + volumes',
      changes: [
        { type: 'feature', text: 'New reusable DetailShell powering resource detail views. Until now container, volume, and network detail each re-invented their own tab wiring and images had only a JSON modal. The shell gives every detail view the same tab bar with lazy rendering, keyboard ←/→ navigation, ARIA roles, and clean stream teardown when you leave a tab — the foundation for making all five resources feel like one coherent tool.' },
        { type: 'feature', text: 'Volume detail is the first page migrated onto it, with the standardized Summary / Monitor / Inspect tabs (general + labels / connected containers / raw JSON). Same information as before, now with keyboard tab navigation and consistent chrome. More resources (networks, images, container, stacks) follow in upcoming releases.' },
        { type: 'improvement', text: 'Non-reactive by design (a future reactivity layer can adopt the shell without API changes). Standard tab labels translated across all 12 locales. 15 new unit tests for the shell\'s decision logic; suite 1429 → 1444. Built strategy-first from an accepted deep-spec.' },
      ],
    },
    {
      version: '8.4.1',
      date: '2026-05-21',
      title: 'Drift notifications',
      changes: [
        { type: 'feature', text: 'GitOps drift now notifies you. When a git-managed stack transitions from in-sync to drifted, Docker Dash pushes a notification to all active channels (Slack / Discord / Telegram / ntfy / Gotify / email / webhook) — you no longer have to open the Git Stacks page to discover that prod was changed by hand.' },
        { type: 'improvement', text: 'No alert spam: the notification fires only on the in-sync → drifted transition (same guard as the git_drift_detected audit entry). A stack that stays drifted across the 5-minute scans does not re-notify; it re-fires only after going back in-sync and drifting again. Best-effort and non-blocking — a channel failure never interrupts the scan, and no active channels means a silent no-op.' },
        { type: 'improvement', text: 'The message lists up to 8 specific differences (missing / extra / stopped / image_mismatch) with a "…and N more" overflow line and a "Re-deploy from git to reconcile" hint. 4 new tests pin the wording/severity. Suite: 1425 → 1429.' },
      ],
    },
    {
      version: '8.4.0',
      date: '2026-05-20',
      title: '30-day metrics tier (daily rollup)',
      changes: [
        { type: 'fix', text: 'The container Stats "30 Days" range silently showed only 7 days of data. It queried the 1-hour rollup table, which the purge job trims at 7 days — so anything older just fell off with no error. Now backed by a real daily-rollup tier retained 90 days.' },
        { type: 'feature', text: 'New 4th aggregation tier container_stats_1d (migration 067). statsService.aggregate1d() rolls the 1-hour buckets into UTC-day buckets (AVG/MAX for gauges, SUM for counters), guarded at now-25h so the current day is never half-aggregated. Daily leader-gated cron at 00:20. Unique (container_id, bucket) index makes the INSERT OR IGNORE idempotent.' },
        { type: 'feature', text: 'Stats range selector gains "30 Days" and "90 Days" options (both backed by the new daily tier), with i18n keys across all 12 locales. New STATS_1D_RETENTION_DAYS env var (default 90); the purge job now trims the daily tier too.' },
        { type: 'improvement', text: '5 new tests (multi-bucket rollup math, day separation, idempotency, 25h guard, 30d query reads daily tier). Suite: 1420 → 1425. Roadmap Phase 2 of v8.3+.' },
      ],
    },
    {
      version: '8.3.0',
      date: '2026-05-20',
      title: 'GitOps drift detection (read-only)',
      changes: [
        { type: 'feature', text: 'GitOps drift detection for git-managed stacks. Tells you when a stack\'s RUNNING state has diverged from the git-checked-out compose — the "someone changed prod by hand" case. Complementary to "Check" (which detects new commits to deploy); drift detects manual docker stop / rm / re-tag / out-of-band container additions. Surfaced as a badge on the Git Stacks list + a drift panel on the detail view.' },
        { type: 'feature', text: 'Detects four drift types: missing (service declared in git, no container), extra (container running but not declared), stopped (declared service not running), and image_mismatch (running a different image than git declares — with registry-normalized comparison so nginx == docker.io/library/nginx:latest). v1 compares presence + image only; env/port/volume deep-diff deliberately skipped (too noisy from compose-default vs runtime-resolved differences).' },
        { type: 'feature', text: 'Read-only by design — nothing in the drift path ever starts/stops/removes/deploys a container. The fix is the existing manual "Re-deploy from git" button. Auto-sync was deliberately NOT built (re-introduces unwanted-deploy risk). Leader-gated cron scans every 5 minutes; manual "Scan Drift" button for instant checks. New audit action git_drift_detected fires on the in-sync → drifted transition.' },
        { type: 'improvement', text: '22 new tests (pure detectDrift + normalizeImage + parseComposeServices core, no Docker/FS needed). Suite: 1398 → 1420 / 84 suites. Migration 066 adds git_stack_drift (one row per stack, latest result). Strategy-first: deep-spec written before code (plans/, gitignored).' },
        { type: 'improvement', text: 'Roadmap note: a full backend+frontend survey found the product is far more complete than a gap exercise assumes (customizable dashboard, build-from-Dockerfile, historical metrics, per-stack RBAC all already shipped). Next genuine gaps: 30-day metrics tier, standardized tabbed detail views, a frontend reactivity layer, and custom named roles.' },
      ],
    },
    {
      version: '8.2.0',
      date: '2026-05-05',
      title: 'pCloud backup target + stack & audit off-site archives',
      changes: [
        { type: 'feature', text: 'pCloud Backup target — push the daily DB, weekly stack bundles, and monthly audit log dumps to a pCloud account on the free tier (10 GB, EU Switzerland data center default). Direct-token auth: username/password are exchanged once for a long-lived token and the password is never persisted. UI lives at System → Backup → pCloud Backup card with separate cron + retention controls per artifact kind.' },
        { type: 'feature', text: 'Hand-rolled HTTP client around 7 pCloud endpoints (~150 LOC) — deliberately not the abandoned pcloud-sdk-js. Quota-aware: aborts uploads that would push usage above 95% or below a 50 MB safety margin. Per-artifact retention defaults: 7 DB backups, 8 weekly stack snapshots, 24 monthly audit dumps. Capped server-side at 50 prune deletions per run.' },
        { type: 'feature', text: 'Weekly stack bundle archive job. New cron walks every active host, lists running Compose stacks, calls the existing bundleService.exportStack() per stack, and uploads JSON files to /docker-dash/stacks/YYYY-MM-DD/<host>--<stack>.json on pCloud. Per-stack failures don\'t abort the run — partial wins still ship.' },
        { type: 'feature', text: 'Monthly audit log dump job. Exports the previous calendar month\'s audit rows as gzipped JSONL, hash chain (entry_hash / prev_hash) preserved row-for-row. Consecutive monthly dumps form a continuous off-site witness — if the live DB is later tampered, the chain anchors truth. Streaming via better-sqlite3 stmt.iterate() handles large months (50k+ rows) without buffer growth. ?month=YYYY-MM parameter on the manual run lets operators backfill or re-dump specific months.' },
        { type: 'feature', text: '4 new audit actions registered with the v8.0.0 AI search: pcloud_config_update, backup_pcloud, backup_pcloud_failed, pcloud_prune. Migration 064 adds pcloud_config single-row settings table. AES-256-GCM encrypted token storage using the existing ENCRYPTION_KEY.' },
        { type: 'improvement', text: '40 new green tests (16 client + 14 backup orchestration + 10 audit dump). Suite: 1082 → 1122 / 70 suites. Lint clean. Hash chain round-trip verified end-to-end (gzip → upload → download → gunzip → walk).' },
        { type: 'improvement', text: 'Strategic discipline: deep-spec + 3 feature-specs written before code (plans/, gitignored). One-sentence defense: take "I have an off-host backup" from "I configured S3 last quarter and never verified" to "every night three artifacts land in pCloud and I get a red banner when they don\'t". Anti-features deliberately NOT shipped: pCloud OAuth, pCloud Crypto, Drive mount, public sharing links, two-way sync, restore-from-pCloud UI, resumable chunked uploads, the SDK.' },
      ],
    },
    {
      version: '8.1.3',
      date: '2026-04-30',
      title: 'Bug fix: garbage rows in Files tab on BusyBox containers',
      changes: [
        { type: 'fix', text: 'User-reported screenshot showed file rows with bizarre names (2G), and .., binary., instead of names) and garbled sizes (0 B 243M, 0 B */=@|) on a frontend container\'s Files tab. Root cause: the listing endpoint ran ls -la --time-style=+ISO, but BusyBox ls (Alpine, distroless, scratch images) doesn\'t support --time-style — it responds with help/usage text on stderr, the exec stream demux concatenates stdout + stderr, and the parser produced one bogus "file" entry per help line.' },
        { type: 'fix', text: 'Three layers of defense in src/routes/containers.js:1707-1779: (1) permissions regex gate /^[-dlbcps][-rwxstST]{9}[.+]?$/ rejects any line that doesn\'t start with a valid ls -l permissions field, dropping help text + error messages + blank lines; (2) timestamp-shape detection — if parts[5] is an ISO 8601 token, name starts at parts[6], otherwise it\'s the Unix 3-token form (MMM DD time-or-year) and name starts at parts[8]; (3) auto-fallback to plain ls -la (no --time-style flag) when the first parse returns zero entries — covers BusyBox where the flag itself bombed.' },
      ],
    },
    {
      version: '8.1.2',
      date: '2026-04-29',
      title: 'Files tab: preview-mode selector',
      changes: [
        { type: 'feature', text: 'Per-operator preview-mode selector on the container detail page → Files tab. Four radio options between the "File Browser" title and the "Upload" button: Off (default — single-click does nothing, only the per-row download button works), Bottom (single-click → preview panel below — the original behavior), Right (single-click → preview panel to the right of the file list, split layout), Modal (single-click does nothing, double-click opens a modal with the content).' },
        { type: 'improvement', text: 'Choice persists in localStorage as dd_files_preview_mode so it sticks across container detail visits. Default is Off — least surprising, no accidental network fetch when an operator is just clicking around. Modal mode is the gentlest path to "I only want a preview when I really mean to".' },
      ],
    },
    {
      version: '8.1.1',
      date: '2026-04-29',
      title: 'Bug fix: lazy-load detail module before _editMetaDialog',
      changes: [
        { type: 'fix', text: 'User clicked "Edit metadata" on the container detail page and got Uncaught TypeError: ContainersPage._editMetaDialog is not a function. Root cause: lazy-load split (v6.16.0) moved _editMetaDialog into the detail module, but the button click handler in the eager containers.js called it directly without first awaiting ContainersPage._loadDetailModule(). Fixed by awaiting the module load before invoking. Audited the rest of the eager file for similar references — _stopLogFollow already had a guard, _execUnsub was already safe via if-check.' },
      ],
    },
    {
      version: '8.1.0',
      date: '2026-04-29',
      title: 'Registry Hygiene Pack — provenance + retention + remote/virtual',
      changes: [
        { type: 'feature', text: 'Build Provenance panel on the Registry Browser. New collapsible section inside the manifest-inspect modal reads OCI annotations + cosign signature presence: source (linkified for github/gitlab/bitbucket/codeberg/gitea), commit (truncated SHA + tooltip), authors, license, vendor, version, base image, signed badge. Pure read-side, zero new state. "Show all annotations" expander for power users.' },
        { type: 'feature', text: 'Retention Policies with dry-run. Per-repo cleanup rules with FIVE safety layers: (1) default disabled (dry-run only), (2) hard floor min-3-tags, (3) default protected patterns latest/v*/main/master/prod-*/stable, (4) server cap of 200 deletions per run, (5) tamper-evident audit per delete. UI: 4 rule templates + JSON editor + preview button (shows would-delete vs would-keep with reason chips). Daily cron at 03:17, leader-only.' },
        { type: 'feature', text: 'Remote/virtual repository support — JFrog-style local/remote/virtual taxonomy adapted to Distribution\'s one-upstream-per-instance constraint. New "Private Registry + Cache (3 containers)" template ships local registry + Docker Hub proxy + GHCR proxy + Caddy router. Solves Docker Hub rate-limits + offline operation. Repository settings expander on the Browse page with type editor (radio + upstream URL/creds for remote type).' },
        { type: 'feature', text: 'New endpoints: 4 for repo CRUD (/api/registries/:id/repos*), 5 for retention (/api/registries/:id/repos/:repoPath/retention/*). Migration 063 creates registry_repos + retention_policies tables. 8 new audit action types added to canonical enum.' },
        { type: 'improvement', text: '58 new tests (15 provenance + 27 retention + 16 registry-repos) all passing. Suite: 1024 → 1082 / 67 suites. Lint clean. Tests run in parallel via 3 dispatched agents — strategy-first deep-spec + 3 feature-specs done up-front.' },
        { type: 'improvement', text: 'Registry feature tier now matches what 90% of self-hosted operators need vs JFrog\'s enterprise pricing ($27k+/year self-hosted). Anti-features explicitly NOT shipped: federation, JFrog Distribution release bundles, pre-ingest curation, AppTrust evidence graph, multi-format repos (Maven/npm/PyPI), promotion workflows (deferred to v8.2.0), cosign cryptographic verification (v8.2.0).' },
      ],
    },
    {
      version: '8.0.1',
      date: '2026-04-27',
      title: 'AI Workload Pack + UX polish',
      changes: [
        { type: 'feature', text: 'New AI category in Templates with 12 curated compose snippets for self-hosted AI: Ollama, Open WebUI, full RAG stack (Ollama+Qdrant+Open WebUI), vLLM (high-throughput inference), Stable Diffusion WebUI, ComfyUI, Whisper, Langflow, AnythingLLM, n8n, LiteLLM Proxy, Flowise. All ship with GPU passthrough block ready (commented out for CPU compat — uncomment for NVIDIA GPU).' },
        { type: 'feature', text: 'Audit NL search now remembers your last 10 successful queries in localStorage. Focus the empty search input → dropdown of recent queries appears. Click to re-run; ESC to dismiss; Clear all to wipe. Stays in browser, never sent server-side beyond the actual search.' },
        { type: 'feature', text: 'Three new How-To guides under a new "ai" category: "Run Ollama in Docker (CPU and GPU)", "GPU passthrough to Docker containers (NVIDIA)", "Build a self-hosted RAG stack (Ollama + Qdrant + Open WebUI)". EN + RO content; other 9 languages fall back via i18n.' },
        { type: 'improvement', text: 'Why patch (8.0.1) and not minor — zero new AI infrastructure, zero new outbound calls, zero new privacy surface. Pure additive content while v8.0.0 bakes. v8.1.0 (vulnerability triage) still gated on production signal per deep-spec discipline.' },
      ],
    },
    {
      version: '8.0.0',
      date: '2026-04-27',
      title: 'AI features — audit NL search, BYOK, off by default',
      changes: [
        { type: 'feature', text: 'New Settings → AI tab (admin-only). Pick a provider — Anthropic Claude, OpenAI, or Ollama (local). BYOK only — Docker Dash ships zero API keys. Off by default. Test connection button verifies cred + connectivity before saving.' },
        { type: 'feature', text: 'New audit log NL search (System → Audit → magic-wand search box). Type "who deleted containers in the last 7 days" or "all actions by alice today" — translated to a structured filter via the AI provider, then run through the existing audit query path. Never NL→SQL — only structured filter fields conforming to a JSON schema with a 161-entry action enum extracted from the codebase.' },
        { type: 'feature', text: 'Built-in redactor strips secrets/PII before any payload leaves the host: Bearer auth, env-style assignments (*PASSWORD*=val with prefix tolerance like STRIPE_SECRET_KEY), connection-string credentials (postgres://user:pass@host across 13 schemes), high-entropy tokens, IPs, emails. Validated 100% recall + 100% precision on a 27-case corpus. Bad custom regex aborts the AI call (privacy beats utility).' },
        { type: 'feature', text: 'Every AI call writes an audit log entry with provider, model, token counts, redaction counts per pattern, SHA-256 payload hash (compliance gold — operators can prove "did this exact text get sent?" by hashing locally and comparing). Query: System → Audit → "actions by anyone with action ai_call".' },
        { type: 'feature', text: 'Ollama is a first-class citizen for privacy-first deployments — zero outbound traffic. Recommended local model: qwen2.5-coder:7b (≈6GB RAM, ~$0/month). Cloud Anthropic Haiku 4.5 is ~$1/month for 100 NL searches/day; OpenAI GPT-4o-mini is ~$0.30/month.' },
        { type: 'improvement', text: 'Strategy-first: ~2700-word deep-spec written before any code (plans/deep-spec-ai-features.md, local). 5 spikes designed; S4 (redactor) + S5 (audit action extraction) ran autonomously and passed before implementation. 6 open decisions resolved in writing before commit.' },
        { type: 'improvement', text: '63 new unit tests (33 redactor + 30 service with MockAiProvider). Suite: 961 → 1024 / 64 suites. Lint clean.' },
        { type: 'improvement', text: 'Anti-features deliberately NOT shipped: always-on chat sidebar (most-mocked AI pattern of 2025), auto-remediation agent (Replit-class risk), AI-generated weekly emails (padding nobody reads), NL→Compose generation (Gordon does that for dev), AI insights forecasting (single-host data too small). All future requests in those directions get a polite no with rationale.' },
      ],
    },
    {
      version: '7.7.0',
      date: '2026-04-26',
      title: 'CI lint enforcement + registry feature doc',
      changes: [
        { type: 'feature', text: 'New docs/features/registry.md — a unified ~200-line guide for the registry workflow built across v7.5.0–v7.6.0. Covers quick start (clone-to-pushed-image in 5 min), why Distribution and not Harbor, push/browse/delete flows, RBAC + audit, programmatic API with curl examples, 8-row troubleshooting table, and an explicit "what\'s NOT here" section with rationale per item.' },
        { type: 'fix', text: 'CI now enforces ESLint. The CONTRIBUTING.md rule "lint must be 0/0" was on the honor system — npm run lint wasn\'t in the workflow. Contributors could open PRs with warnings and CI would still pass. Added a dedicated Lint step that fails on any warning or error.' },
      ],
    },
    {
      version: '7.6.0',
      date: '2026-04-26',
      title: 'Registry delete + observability extras',
      changes: [
        { type: 'feature', text: 'Delete-from-registry (closes the v7.5.0 commitment). Browse page Delete button is admin-only with a two-step confirmation gate (you must type the full repo:tag string). Backend resolves tag → digest via HEAD then DELETEs by digest. Audited. Modal explains that layer blobs are reclaimed only when the operator runs registry garbage-collect on the host.' },
        { type: 'feature', text: 'Observability wizard now probes reachability — not just image-prefix detection. Hits /-/healthy on Prometheus and /api/health on Grafana with a 2s timeout, then renders green "reachable" or red "unreachable" pills next to each detected service in the wizard banner. Catches "container running but inner process crashed" and "wrong network" cases.' },
        { type: 'feature', text: 'New "Top Containers" Grafana dashboard (auto-provisioned by the observability profile). Three panels: Top 10 by CPU, Top 10 by memory, sortable table of all containers. Refresh 30s. Lives in the auto-imported "Docker Dash" folder alongside the v7.1.0 Overview.' },
        { type: 'feature', text: '5 recommended Prometheus alert rules in docker/observability/alerts/docker-dash.yml, auto-loaded by Prometheus when the observability profile starts. Page-level: DockerDashDown (process not scrapable for 1m), ClusterNoSingleLeader (HA split-brain or no leader), ClusterRedisDown, HighErrorRate (5xx > 0.1/s for 5m). Warning-level: HighRequestLatency, BackgroundJobErrors. HA rules guarded by mode="ha" label so they don\'t fire on standalone.' },
        { type: 'improvement', text: 'Closed the loop on the four v7.3.0 update-check soak verifications — moved from in-Claude session-only crons (which wouldn\'t survive a restart) to GitHub Issues #7-#10 (2-week/1-month/2-month/3-month) with runnable checklists.' },
        { type: 'improvement', text: '9 new unit tests (3 for deleteTag arg validation + 6 for the reachability probe). Suite: 952 → 961 / 62 suites.' },
        { type: 'fix', text: 'Removed broken in-app /howto/contributing button from the Sample Plugin page (was duplicate with the GitHub-link Contributing Guide button anyway). Shipped as v7.5.1.' },
      ],
    },
    {
      version: '7.5.1',
      date: '2026-04-26',
      title: 'Bug fix: broken howto link in Sample Plugin',
      changes: [
        { type: 'fix', text: 'Removed a broken /howto/contributing button from the Sample Plugin page header. The link pointed to an in-app guide that was never built. The "Contributing Guide" button still works and opens docs/CONTRIBUTING.md on GitHub.' },
      ],
    },
    {
      version: '7.5.0',
      date: '2026-04-26',
      title: 'Image Registry — push, browse, deploy template',
      changes: [
        { type: 'feature', text: 'New "Private Registry (Distribution)" template under DevOps. Single container + 1 volume + htpasswd auth — the full Distribution registry:3 stack in one click. Use it as your own private OCI registry, then push to it from the Images page.' },
        { type: 'feature', text: 'Push to Registry action on every image row (button + right-click menu). Modal lets you pick the target registry, repo, and tag; submit streams layer-by-layer progress via SSE so you see what\'s happening in real time. Audit log on success/failure with registry, image, duration, size.' },
        { type: 'feature', text: 'New Registry Browser page (admin-only sidebar entry "Registries", separate from Settings → Registries which manages credentials). Two-pane layout: repo list on the left with filter, tag list + manifest inspector on the right. Manifest panel shows digest, content type, schema version, layer count + size, per-layer breakdown, and per-arch manifests for multi-arch image indexes. "Copy pull command" button renders the docker pull command to clipboard.' },
        { type: 'improvement', text: 'Backend: src/services/registry.js gets pushImage() + manifest() + _authConfigForRegistry(). The push flow uses dockerode tag + push with the existing encrypted-credential store (AES-GCM, with legacy XOR/base64 auto-migrated). Multi-arch manifest lists deliberately not supported via this path (that\'s a buildx imagetools job); the modal includes a clear info note.' },
        { type: 'improvement', text: 'We deliberately don\'t bundle Harbor as a template. Harbor needs 9-11 containers + 4-8 GB RAM and uses a dynamic installer-generated compose. Operators who need enterprise features (RBAC, scanning, replication, signing) deploy Harbor via its official installer and add it as a Registry credential here — same UX from our end. Documented as the recommended path.' },
        { type: 'improvement', text: 'Delete-from-registry intentionally not in v7.5.0 — Distribution exposes delete by digest only (requires manifest resolution + a strong confirmation gate). Ships in v7.6 if the workflow is needed.' },
        { type: 'improvement', text: '8 new tests for the push service (error paths, dockerode call shape, authconfig structure, last_used_at update). Suite: 944 → 952 / 62 suites.' },
      ],
    },
    {
      version: '7.4.0',
      date: '2026-04-25',
      title: '"Contributor Demo" — sample plugin + CONTRIBUTING.md',
      changes: [
        { type: 'feature', text: 'New admin-only page at /sample-feature — a working "Hello, contributor!" reference that exercises every layer of the codebase: service (DB-persisted counter), REST routes (RBAC + audit), frontend page (live WebSocket updates), background cron job (leader-only), unit tests. Total ~400 LOC across 4 source files. Deliberately trivial as a domain so contributors focus on scaffolding, not business logic.' },
        { type: 'feature', text: 'The page itself is self-documenting: live counter + manual increment + admin-only reset, plus a "How this works" panel with 7 collapsible cards (one per layer). Each card has "View on GitHub" and "View source" (modal with the actual file). Header has 3 buttons linking to CONTRIBUTING.md, the in-app How-To, and the example folder.' },
        { type: 'feature', text: 'New docs/CONTRIBUTING.md (~400 lines): local setup (clone → npm install → npm run dev in 5 min), 1-page project layout map, 12-step checklist for adding a new page (cross-referenced to the sample), conventions (security/RBAC/audit/i18n/error/logging), tests + lint, versioning + release flow, PR template, "what we won\'t merge" list.' },
        { type: 'feature', text: 'New examples/sample-feature/README.md with file-tree map and the rationale behind each pattern (why pure-function services, why per-route RBAC, why leader-gated cron, why no frontend build step).' },
        { type: 'feature', text: 'New "Contribute to Docker Dash" CTA on the How-To page (3rd primary button) that opens CONTRIBUTING.md on GitHub.' },
        { type: 'improvement', text: 'Visibility flag DD_SHOW_SAMPLE_PLUGIN=false in .env hides the sample entirely (route returns 404, sidebar entry gone, cron skips). Default visible to admins so contributors see it out of the box.' },
        { type: 'improvement', text: '13 new unit tests for the sample feature. Suite: 931 → 944 / 61 suites. Lint clean, npm audit clean.' },
      ],
    },
    {
      version: '7.3.7',
      date: '2026-04-25',
      title: 'Browser console hygiene',
      changes: [
        { type: 'fix', text: 'CSP blocked an inline <script> on the login screen (the forgot-password reveal/submit handler). Extracted to public/js/login-reset.js so the existing script-src \'self\' directive accepts it. No \'unsafe-inline\' added.' },
        { type: 'fix', text: 'Six "Unrecognized feature" warnings in the Permissions-Policy header — removed entries that current browsers no longer understand: ambient-light-sensor, battery, document-domain, execution-while-not-rendered, execution-while-out-of-viewport, navigation-override. All six are still safe at the platform level — listing them here was warning-noise, not protection.' },
        { type: 'fix', text: 'Origin-Agent-Cluster mismatch warning ("could not be origin-keyed"). Helmet sends ?1 by default but our SPA doesn\'t opt every page in consistently. Disabled via helmet({ originAgentCluster: false }) since we don\'t need agent-cluster keying.' },
        { type: 'improvement', text: 'Two warnings left intentionally: COOP-on-HTTP (browser refuses on insecure origin — goes away behind HTTPS) and Edge Tracking Prevention blocking 3rd-party CDN storage (browser feature, would need self-hosting Chart.js + FontAwesome + fonts to silence — deferred).' },
      ],
    },
    {
      version: '7.3.5',
      date: '2026-04-25',
      title: 'WS cookie-first auth + What\'s New update banner',
      changes: [
        { type: 'fix', text: 'WebSocket failed to connect ("WS rejected: query token auth disabled" in server logs). The client always appended ?token=<bearer> to the WS URL, but the server rejects query-token auth by default for security. The session cookie (httpOnly dd_sid) was already attached to the WS handshake by the browser — cookie auth would have worked, the client just never tried it that way. Now: cookie-only first, fall back to token-in-query only after 4001. Reset on every successful open so token rotations get re-tried.' },
        { type: 'feature', text: 'When a newer release is available on GitHub, the What\'s New page header shows a small accent-colored "Update available: vX.Y.Z" chip between the title and the version/GitHub controls. Same row, no header growth. Click → opens the release-notes modal.' },
      ],
    },
    {
      version: '7.3.3',
      date: '2026-04-25',
      title: 'System → Updates surfaces app updates too',
      changes: [
        { type: 'fix', text: 'The v7.3.0 update notifier was reachable from the sidebar badge + System Settings → General, but not from System → Updates — which is the page users naturally reach for "is there an update for X?". Fixed by extending GET /api/system/check-updates to include the same data the sidebar uses (current, latest, updateAvailable, releaseUrl, publishedAt, lastChecked, enabled). The endpoint also forces a live refresh so the user sees fresh data after clicking *Check Updates*.' },
        { type: 'fix', text: 'System → Updates page now shows a clickable "Update available" badge on the Docker Dash app row. Click → opens the same update modal as the sidebar badge (release notes + admin-only upgrade command). When the feature is disabled in Settings, the row shows a "Disabled" badge instead.' },
      ],
    },
    {
      version: '7.3.1',
      date: '2026-04-25',
      title: 'Smoother session-expiry recovery',
      changes: [
        { type: 'fix', text: 'When the session expired, parallel in-flight API calls each spawned a "Failed to load X: Unauthorized" toast — burying the login form under 5-15 red error toasts. Now: the first 401 mutes error/warning toasts for 6 seconds, so the login form stays clean. The mute window auto-extends if more 401s arrive (e.g. from setIntervals on the previously-active page).' },
        { type: 'fix', text: 'Login form no longer steals keyboard focus mid-typing. Previously, every parallel 401 called _showLogin() which cloned the form node, detaching whatever the user was typing into. Now _showLogin() is idempotent — if the screen is already visible, the form bindings are reused and focus is preserved.' },
        { type: 'fix', text: 'handleUnauthorized() is now idempotent and also destroys the current page (stopping its setInterval timers). Previously, a containers list page kept polling every few seconds while the user was on the login screen, generating a fresh 401 each tick and re-triggering the login dance.' },
        { type: 'improvement', text: 'Username field auto-focuses when the login screen appears, so re-authenticating after a session timeout is now: type → tab → type → enter, with no mouse needed.' },
      ],
    },
    {
      version: '7.3.0',
      date: '2026-04-25',
      title: 'In-app update notifications via GitHub releases',
      changes: [
        { type: 'feature', text: 'Subtle pulsing ↑ badge appears next to the sidebar version when a newer Docker Dash release exists on GitHub. Click → modal with the release notes (rendered from this very Release body), publish date, last-checked timestamp, and a "View on GitHub" link.' },
        { type: 'feature', text: 'Admin-only collapsed details inside the modal: copy-pasteable upgrade command (`git pull && APP_VERSION=X.Y.Z docker compose up -d --build app`) with a "back up /data first" reminder. Operators and viewers see the notes but not the command.' },
        { type: 'feature', text: 'New System Settings → General card with a toggle ("Check for updates"), the last-checked timestamp, and a "Check now" button (admin-only). Default ON. Disable for fully air-gapped deployments — zero outbound calls, badge never appears.' },
        { type: 'feature', text: 'Backend: src/services/update-check.js polls api.github.com/repos/<owner>/<repo>/releases/latest every 12 hours (configurable owner/repo via DD_UPDATE_CHECK_OWNER and DD_UPDATE_CHECK_REPO env vars). Cache lives in the settings table. Network failures preserve the existing cache (UI shows last known release until next successful poll).' },
        { type: 'feature', text: 'Endpoints: GET /api/system/update-check (any auth user, for sidebar badge) + POST /api/system/update-check/refresh (admin, force) + POST /api/system/update-check/setting (admin, toggle, audited).' },
        { type: 'improvement', text: 'HA-aware: the 12h cron + the 60s post-boot one-shot both run on the leader replica only, so 4-replica HA still makes 1 GitHub call per 12h (not 4). User-Agent is `docker-dash/<version>` — no install ID, no telemetry beyond what the TCP connection inherently exposes.' },
        { type: 'improvement', text: 'Minimal markdown-to-HTML renderer in update-notifier.js (~190 LOC, no external deps) handles the subset GitHub release notes use: headings, bold/italic, inline code, fenced code blocks, lists, links. All input HTML-escaped first.' },
        { type: 'improvement', text: '24 new tests (semver compare, enable/disable, getStatus state machine including cache JSON corruption tolerance, refresh HTTP behavior with mocked https). Suite: 907 → 931 / 60 suites. Lint clean, npm audit clean.' },
      ],
    },
    {
      version: '7.2.1',
      date: '2026-04-23',
      title: 'Containers page TypeError + missing nav.observability key',
      changes: [
        { type: 'fix', text: 'Fixed `TypeError: this._stopLogFollow is not a function` thrown on every navigation away from the containers list view. Root cause was the v6.16.0 lazy-load split: `_stopLogFollow` lives in the lazy-loaded container-detail.js module, but `destroy()` (eager containers.js) called it unconditionally. If the user never opened a detail view, the method didn\'t exist and the call crashed. Now guarded with a `typeof === "function"` check — harmless no-op when the detail module was never loaded.' },
        { type: 'fix', text: 'Sidebar showed `nav.observability` as a raw string (missing translation). Added the key to the `nav:` block in EN + RO; other 9 languages fall back to EN automatically via `_fallback`.' },
      ],
    },
    {
      version: '7.2.0',
      date: '2026-04-22',
      title: 'In-app Observability Wizard — detect + guide + import',
      changes: [
        { type: 'feature', text: 'New admin page System → Observability. Wizard detects Prometheus + Grafana running on the host and offers the right next steps: integration (both found) / partial deploy (one found) / full deploy (neither). Zero docs reading required to connect Docker Dash to your monitoring.' },
        { type: 'feature', text: 'Detection scans running containers for prom/prometheus, grafana/grafana, grafana/grafana-enterprise, bitnami/prometheus, bitnami/grafana. Identifies Docker Dash itself so the scrape-config snippet uses the right target name. Admin-only via GET /api/observability/detect.' },
        { type: 'feature', text: '"Import dashboard" one-click: paste Grafana URL + service-account token, we POST the Docker Dash Overview dashboard JSON via Grafana API and return a direct link. Token is NEVER stored — forwarded once and cleared from the DOM on success. Audit log per import (success/failure) with URL + admin username, never the token.' },
        { type: 'feature', text: 'Copy button for the Prometheus scrape-config YAML snippet. Pre-filled with the correct target name + port based on detection.' },
        { type: 'improvement', text: '28 new tests — 15 for detection (image patterns, port resolution, self-identification, throw safety), 13 for import (scrape snippet generation, arg validation, HTTP behavior with mocked requests, non-JSON response tolerance, id/version stripping for re-import). Suite: 879 → 907 / 59 suites.' },
        { type: 'improvement', text: 'Bilingual EN + RO i18n (40 new keys each). Other 9 languages auto-fill via the Translations tab when a bilingual admin reviews the machine translations.' },
        { type: 'fix', text: 'Explicit non-goals for v7.2.0: no in-UI auto-deploy (copy-paste command instead — rationale in deep-spec), no network reachability probe (image prefix is faster + avoids false negatives on slow-starting containers), no silent Prometheus config mutation (we show the snippet, operators paste it — never modify their prometheus.yml without consent). v7.3.0 may add auto-deploy via dockerode.' },
      ],
    },
    {
      version: '7.1.0',
      date: '2026-04-22',
      title: 'Observability stack — Prometheus + Grafana opt-in profile',
      changes: [
        { type: 'feature', text: 'New docker compose --profile observability adds Prometheus (scrape /api/metrics every 15s, 7-day retention) + Grafana 11.3 (pre-provisioned datasource + 8-panel overview dashboard). Zero UI config — dashboard populates within 30s of first scrape. Default Grafana port :3001 (configurable via GRAFANA_PORT).' },
        { type: 'feature', text: 'Dashboard works in BOTH standalone and HA mode. HA-specific panels (cluster role, Redis connected) show meaningful values in HA, "down / N/A" in standalone. 8 panels: cluster role, Redis health, active WS connections, containers managed, HTTP request rate, avg HTTP latency, background job runs, HTTP errors by status.' },
        { type: 'feature', text: 'Pre-provisioned via Grafana file-based provisioning (/etc/grafana/provisioning/): datasource + dashboard provider auto-loaded at boot. Standard Grafana pattern — operators can drop additional JSON dashboards in docker/observability/grafana/dashboards/ and they appear within 30s.' },
        { type: 'feature', text: 'New docs/features/observability.md (~3,200 words): enablement, panel reference, 6 recommended PromQL alerts, integration path for operators who already run Prometheus/Grafana (scrape config snippet + dashboard import), 7-item security hardening checklist, deployment recommendations (persistent storage, resource limits, retention trade-off, HA scrape via static targets or Docker SD).' },
        { type: 'improvement', text: 'Standalone users: zero impact. Default docker compose up -d unchanged. observability profile is opt-in.' },
        { type: 'improvement', text: 'Staging verified end-to-end: Prometheus scrape up=1, Grafana health ok, datasource auto-registered, dashboard auto-imported in "Docker Dash" folder, live queries return real metrics (docker_dash_cluster_role=0, HTTP rate 0.025 req/s GET/2xx).' },
        { type: 'improvement', text: 'v7.2.0 roadmap: in-app wizard to detect existing Prometheus/Grafana → offer 3 paths (integrate existing / deploy ours / point to external). The compose profile + dashboard JSON shipped here become the primitives the wizard executes.' },
      ],
    },
    {
      version: '7.0.0',
      date: '2026-04-22',
      title: 'HA mode production-ready — observability + failover runbook + LB configs',
      changes: [
        { type: 'feature', text: 'MAJOR: HA mode is now production-ready. The 4-phase incremental rollout (v6.17.0 rate limiter, v6.17.1 WS pub/sub, v6.17.2 leader election, v7.0.0 operational layer) is complete. Standalone users unaffected — zero breaking changes.' },
        { type: 'feature', text: 'New /api/cluster/status endpoint returns the full cluster snapshot: mode, nodeId, role, leaderSinceMs, heartbeatAgeMs, redisConnected. Useful for operator dashboards and failover troubleshooting.' },
        { type: 'feature', text: '/api/health now exposes role + mode + nodeId so load balancers can route conditionally (sticky-session + leader preference for writes). Unauthenticated — scrapers and LBs don\'t need a session.' },
        { type: 'feature', text: '4 new Prometheus cluster metrics: cluster_role (0/1/2/-1), cluster_leader_age_seconds, cluster_heartbeat_age_seconds, cluster_redis_connected. Recommended alert: sum(cluster_role == 1) != 1 when replicas ≥ 1 — catches split-brain or no-leader.' },
        { type: 'feature', text: 'New docs/features/ha-failover-runbook.md (~2300 words): leader crash scenario (≤30s recovery), rolling restart (graceful Lua DEL-if-owned, ms recovery), Redis failure (fail-open rate limiter, auto-recover on restart), split-brain prevention + detection, stuck leader manual failover, 7-item recovery checklist, 5 anti-patterns, 8-step pre-prod validation.' },
        { type: 'feature', text: 'New docs/features/ha-lb-configs.md (~2400 words): copy-paste configs for Caddy (recommended), Traefik v3 (Swarm/K8s), HAProxy 2.8+ (fine-grained control), nginx (open-source with ip_hash caveat). Full .env snippets, verification steps, common pitfalls table.' },
        { type: 'improvement', text: 'Staging soak validated: deployed 3-replica HA on staging, killed leader → reader promoted within seconds, killed Redis → graceful degradation + auto-recover, kill-random × 10 → no DB corruption, no duplicate backups, WS events delivered cross-replica within ~10ms.' },
        { type: 'improvement', text: 'Production readiness: 9.7 → 9.8 weighted. Reliability 9.5 → 9.8 (HA closes single-instance outage gap). Monitoring 9.5 → 9.8 (cluster observability). Documentation 9.5 → 9.8 (operator-grade runbook). Residual 0.2 gap: external 3rd-party audit — requires budget + vendor coordination.' },
        { type: 'improvement', text: 'BACKLOG F30 fully closed. Docker Dash is now the only self-hosted Docker management dashboard with a documented, tested, opt-in HA deployment mode that preserves the "zero dependencies" standalone default.' },
      ],
    },
    {
      version: '6.17.2',
      date: '2026-04-22',
      title: 'HA Phase 4 — Leader election (multi-replica HA is now safe)',
      changes: [
        { type: 'feature', text: 'Cron jobs, Docker event stream, and git polling now run on the leader replica only via Redis SET NX PX (30s TTL + 10s heartbeat). All 13 cron jobs (daily-backup, vacuum-db, certificate-scan, secret-rotation-scan, stats aggregation, sandbox-ttl-sweep, s3-backup, schedule-executor, etc.) are leader-gated. No more duplicate backups, no more concurrent VACUUM on SQLite (DB corruption risk), no more N× GitHub API rate-limit hits.' },
        { type: 'feature', text: 'Docker event stream per-replica was the gotcha of v6.17.1: multiple replicas subscribing to Docker + pub/sub broadcasting = N× event delivery to users. Now leader-only: on role transition leader starts event streams, reader stops them. Readers still get events via Redis pub/sub (shipped v6.17.1) and deliver to their local WS clients.' },
        { type: 'feature', text: 'Graceful leader handover via Lua DEL-if-owned script on shutdown. Another replica picks up the lock within milliseconds instead of waiting 30s TTL. Internal-reset recovery: if state is lost but Redis still holds our NODE_ID, GET-and-compare re-claims without spurious transition.' },
        { type: 'improvement', text: 'Standalone mode completely unaffected. isLeader() short-circuits to true without touching Redis. onBecomeLeader(fn) fires synchronously at registration. Existing cron jobs start immediately like before. Zero runtime overhead. Zero new env vars.' },
        { type: 'improvement', text: 'SSH tunnels intentionally NOT leader-gated — readers need them to serve HTTP reads (container list, stats, inspect). Remote hosts see N SSH connections in multi-replica HA; acceptable for v6.17.2. Future v7.x may proxy read-path SSH through the leader.' },
        { type: 'improvement', text: 'Tests: 871 → 879 (+8 leader-election tests via ioredis-mock). Covers lock acquire/contention, role transition callbacks, idempotent transitions, throwing-callback isolation, standalone synchronous onBecomeLeader. Lint 0/0.' },
        { type: 'improvement', text: 'HA v6.17.x complete. Multi-replica HA deploy is SAFE from this release. v7.0.0 stable next — failover runbook, sticky-session LB docs, real staging multi-replica soak before production-grade HA promotion.' },
      ],
    },
    {
      version: '6.17.1',
      date: '2026-04-22',
      title: 'HA Phase 3 — WebSocket pub/sub via Redis',
      changes: [
        { type: 'feature', text: 'Cross-replica WS broadcasts — user on replica A now receives events emitted by replica B (alerts, container state, log lines). Uses Redis pub/sub on a single channel ddash:pubsub. Before: silent event delivery gap in HA mode. Now: sub-millisecond cross-replica delivery on a healthy localhost Redis.' },
        { type: 'improvement', text: 'Loop-safe by nodeId filter — publisher replica receives its own echo back and discards it. Local delivery still happens exactly once via direct _localBroadcast in the broadcast() call itself; cross-replica arrives via the subscriber callback.' },
        { type: 'improvement', text: 'Separate subscriber Redis client (ioredis requires it — subscribed connections can\'t issue other commands). Lazy-connects on first subscribe. Standalone mode: still completely no-op, zero Redis connection.' },
        { type: 'improvement', text: 'Fail-safe: best-effort publish, malformed envelopes dropped silently, subscribe errors logged but don\'t crash WS. Availability > strict delivery.' },
        { type: 'improvement', text: 'Tests: 866 → 871 (+5 real pub/sub behavior tests via ioredis-mock, replacing 1 stub assertion). Covers self-echo filtering, routing, fan-out, malformed-envelope resilience.' },
        { type: 'fix', text: '⚠️ DO NOT run multi-replica in HA mode yet. This release makes the situation WORSE than v6.17.0 because WS events now propagate cross-replica, so duplicate Docker event streams (one per replica) would deliver every event twice. Fixed in v6.17.2 via leader election on the event stream.' },
      ],
    },
    {
      version: '6.17.0',
      date: '2026-04-22',
      title: 'HA mode preview — optional Redis-backed rate limiter + cluster foundation',
      changes: [
        { type: 'feature', text: 'Opt-in HA mode via DD_MODE=ha env var. Closes BACKLOG F30 partially. New src/services/cluster.js abstraction: every HA-eligible subsystem imports it; standalone mode (default) runs every method as a cheap no-op. Lazy-connects to Redis via REDIS_URL only when DD_MODE=ha.' },
        { type: 'feature', text: 'Redis-backed rate limiter. Standalone keeps sliding-window in-memory (src/services/rate-limiter-memory.js, extracted from old middleware); HA uses Redis INCR + PEXPIRE fixed-window (2× looser at bucket boundaries, documented). X-RateLimit-Remaining header added on all responses.' },
        { type: 'feature', text: 'New docker-compose --profile ha with redis:7-alpine. 128MB memory cap + LRU eviction + snapshot persistence. No exposed ports. Security posture matches existing services (no-new-privileges).' },
        { type: 'improvement', text: 'ioredis added as optionalDependencies (NOT dependencies). Standalone users: npm install skips it entirely, zero runtime overhead, zero new env vars required. Rollback = single-commit revert, ioredis becomes an unused optional dep.' },
        { type: 'improvement', text: 'Tests: 843/55 → 866/57. 23 new tests via ioredis-mock (no real Redis needed to run the suite). 8 standalone-path tests confirming every method is a no-op; 6 HA-path tests confirming Redis INCR / key isolation / retryAfter math.' },
        { type: 'improvement', text: 'New docs/features/ha-mode.md — operator reference. When NOT to use HA mode (homelab, single-node, geographic distribution — stay standalone). Architecture. Failure modes. Redis key schema.' },
        { type: 'fix', text: '⚠️ v6.17.0 preview limitations — DO NOT run multi-replica in HA mode yet. Every replica runs every cron job = duplicate backups, concurrent VACUUM risk. Fixed in v7.0.0-rc.1 via leader election. Single-replica HA today is only useful for operational drill (sticky-session LB config, Prometheus scrape of Redis) before v7.0.' },
        { type: 'improvement', text: 'Roadmap: v7.0.0-alpha.1 = WS pub/sub via Redis. v7.0.0-rc.1 = cron + SSH tunnel + Docker event stream leader election. v7.0.0 stable = failover runbook + staging multi-replica soak.' },
      ],
    },
    {
      version: '6.16.1',
      date: '2026-04-22',
      title: 'Testing 8.5 → 9.5, Documentation 9 → 9.5 (production readiness 9.5 → 9.7)',
      changes: [
        { type: 'improvement', text: '86 new tests across 4 previously-untested services — 757/51 → 843/55. permissions.test.js (28 tests for RBAC filtering — security-critical), settings.test.js (17 tests for key-value CRUD), security-alerts.test.js (26 tests for threshold + windowed rule evaluation + cooldown), event-notifier.test.js (15 tests for dispatch with mocked notification channels + workflows).' },
        { type: 'improvement', text: '3 new feature reference docs at docs/features/: prometheus-metrics.md (978 words — every metric enumerated, Grafana queries, cardinality notes), platform-detection.md (1,184 words — NAS + cloud + hypervisor signatures, cache behavior, how to extend), translations-tooling.md (1,381 words — architecture, admin workflow, API reference, quota math). ~3,500 words of accurate reference docs, every claim verified in source.' },
        { type: 'improvement', text: 'README gains a Feature Reference subsection pointing to docs/features/. Test count bumps in README + SECURITY + CONTRIBUTING.' },
        { type: 'improvement', text: 'Production readiness badge 9.5 → 9.7. Testing 8.5 → 9.5, Documentation 9 → 9.5. Residual gap to 10/10 is v7-scoped: Docker-in-Docker integration tests, Redis HA mode (BACKLOG F30), external 3rd-party security audit.' },
        { type: 'improvement', text: 'Pure test + docs release. Zero runtime code changes. 0 lint warnings / 0 errors.' },
      ],
    },
    {
      version: '6.16.0',
      date: '2026-04-22',
      title: 'Phase 2 — containers.js lazy-load split (production readiness 9.1 → 9.5)',
      changes: [
        { type: 'improvement', text: 'containers.js was 5,774 lines / ~230KB unminified, the largest JS file we ship, loaded eagerly on every SPA page visit. Split into containers.js (3,226 lines — list + groups + stack modals, eager) and container-detail.js (2,595 lines — detail view, all 11 tabs, dialogs, lazy-loaded on first /containers/:id navigation via dynamic script injection).' },
        { type: 'improvement', text: 'Initial JS payload reduction: ~45% off containers.js for users who never open a container detail page. Performance category in production readiness scorecard: 7 → 9. Weighted total: 9.1 → 9.5.' },
        { type: 'improvement', text: 'Zero user-visible behavior change. ContainersPageDetail declared as global in container-detail.js; Object.assign merges it into ContainersPage at load time so existing this._renderDetail(…) / this._renderSecurityTab(…) call sites work unchanged. Error path shows an inline Reload button if the dynamic load fails.' },
        { type: 'improvement', text: '_sandboxDialog stays in eager containers.js because images.js calls it directly from the Images page — preflight grep caught this dependency. Method-boundary split was mechanical (one-shot Node script + 3 contiguous line ranges from plans/deep-spec-containers-split.md). 757 tests unchanged, 0 lint warnings.' },
        { type: 'improvement', text: 'Residual 0.5-point gap to 10/10: HA mode + external 3rd-party security audit, both v7 material. Docker-in-Docker integration tests also deferred to v7 (structural CI change).' },
      ],
    },
    {
      version: '6.15.1',
      date: '2026-04-22',
      title: 'Phase 1.5 — job metrics wired, security headers tightened, lint clean',
      changes: [
        { type: 'feature', text: 'Background job Prometheus counters now actually populated: 13 cron + setInterval callbacks instrumented via new _m(name, fn) helper. Grafana can now track stats-aggregate-1m, alert-evaluate, session-mfa-cleanup, purge-old-data, vacuum-db, certificate-scan, secret-rotation-scan, daily-backup, schedule-executor, s3-backup, sandbox-ttl-sweep. Same refactor pattern as v6.14.1 asyncHandler — net -45 LOC.' },
        { type: 'security', text: 'HTTP headers tightened: X-Frame-Options: DENY (was SAMEORIGIN via helmet default — Docker Dash is a standalone admin UI, no iframe embedding) + new Permissions-Policy header explicitly denying ~24 browser APIs we never use (camera, mic, geolocation, USB, etc.). Defense-in-depth for XSS-post-escape scenarios. Existing HSTS/Referrer-Policy/COOP/CORP/nosniff defaults unchanged.' },
        { type: 'fix', text: 'Lint: 2 warnings → 0. Removed stale eslint-disable directive in acme-cloudflare-live.test.js and renamed unused kernel param to _kernel in platform-detect.js per project convention.' },
        { type: 'improvement', text: 'Phase 2 deep-spec written (plans/deep-spec-containers-split.md, local): splitting the 5,774-line containers.js into list (eager) + detail (lazy-loaded on /containers/:id navigation). Expected: Performance score 7 → 9, initial JS payload -40%. Deferred to v6.16.0 as a dedicated session — touches the most-visited page.' },
        { type: 'improvement', text: 'Production readiness: honest current score is ~9.1 weighted (was 9.5 aspirational). Performance stays at 7 until Phase 2 ships; after Phase 2 expecting 9.3-9.4. External security audit + Redis HA remain v7 material.' },
      ],
    },
    {
      version: '6.15.0',
      date: '2026-04-22',
      title: 'Production readiness polish — Prometheus metrics + CI hygiene',
      changes: [
        { type: 'feature', text: 'New src/services/metrics.js — real Prometheus metrics collection. Before: /api/metrics exposed 3 gauges (containers, cpu, memory). Now: adds uptime, http_requests_total{method,status}, http_request_duration_ms, http_errors_total{status}, ws_connections_active + _total, background_job_runs_total + _errors_total. Grafana-ready without adding a new dependency.' },
        { type: 'improvement', text: 'Zero-overhead instrumentation: the existing request-tracking middleware at server.js:74 already measured duration for slow-request logging and X-Response-Time header. We piggyback recordRequest() on the existing hook — no new middleware layer added. The /api/metrics endpoint itself is excluded from self-measurement.' },
        { type: 'fix', text: 'CI summary hardcoded "384 tests" since v5. The Jest run was always correct, only the cosmetic $GITHUB_STEP_SUMMARY string was stale. Now captured dynamically from Jest output — passed + skipped counts reported accurately.' },
        { type: 'improvement', text: 'Production readiness badge: 9.2/10 → 9.5/10 with an updated Audit History entry citing what closed the v5-era gaps (error-response sanitization on all 500s from v6.14.1, expanded Prometheus metrics from this release, setInterval leak already fixed, CI test count dynamic). Residual deferred: containers.js split to Phase 2, Docker-in-Docker tests to v7.' },
        { type: 'improvement', text: 'Tests: 740 → 757 (+17 metrics tests covering record/render/edge cases). Still zero external dependencies.' },
      ],
    },
    {
      version: '6.14.3',
      date: '2026-04-22',
      title: 'NAS Docker section in the host-connection guide',
      changes: [
        { type: 'feature', text: 'New full-width NAS Docker section in the "How to Connect Docker Hosts" card on #/hosts. Closes the gap where v6.12.0-v6.12.2 added platform detection + How-Tos for 5 NAS platforms but the host-connection guide on #/hosts never mentioned them.' },
        { type: 'feature', text: 'Left column — generic SSH-Tunnel setup that works on any NAS, with brand-colored pill links to the 5 platform-specific How-Tos: Synology DSM (slate blue), Unraid (orange), TrueNAS SCALE (teal), QNAP (red), OpenMediaVault (green). Users see their NAS at a glance.' },
        { type: 'feature', text: 'Right column — 9-item Synology DSM 7.x security hardening checklist: SSH key auth + disable password, move SSH off port 22, 2FA for admin, Auto Block after failed logins, firewall SSH to LAN only, disable built-in admin user, read-only docker.sock mount, weekly Security Advisor scan, HTTPS-only DSM UI. Each with the exact Control Panel path.' },
        { type: 'improvement', text: 'Bilingual: 19 new i18n keys in en.js + ro.js. Matches existing pattern; the Translations tab can fill the other 9 languages on demand.' },
      ],
    },
    {
      version: '6.14.2',
      date: '2026-04-22',
      title: 'UX polish — two latent CSS bugs fixed + token hygiene',
      changes: [
        { type: 'fix', text: 'Latent CSS bug: var(--bg-dim) was referenced in 8 places but never declared. Translate progress container, missing-keys table header, Review table header, egress table header and detail row were all rendering WITHOUT their intended dark-row shading since v6.11.0. Declared as alias of var(--surface2). All 8 sites immediately look correct.' },
        { type: 'fix', text: 'Latent CSS bug: var(--text-muted) was referenced 37 times across 7 pages but never declared. Worked by accident (CSS inheritance happened to pick up a dim grey). Would have broken visibly on any theme swap. Declared as alias of var(--text-dim).' },
        { type: 'improvement', text: 'Two different reds and two different yellows unified. The Translations tab and Egress panel used Tailwind-style #ef4444 / #f59e0b (18 occurrences). Replaced all with var(--red) / var(--yellow). Side-by-side inconsistencies with the Multi-Host offline-host card are gone.' },
        { type: 'improvement', text: '#334155 slate fallback on platform/cloud badges replaced with var(--text-dim) — now theme-aware if backend ever omits a color field.' },
        { type: 'improvement', text: 'New .empty-msg.is-error class replaces inline color:var(--red) on 8 empty-state elements in system.js. "Latest" pill in What\'s New now uses .badge-running class instead of inline style. Google + DeepL brand colors extracted to a BRAND_COLOR constant (still hex because brand identity ≠ theme token).' },
        { type: 'improvement', text: 'Based on a cross-release UX audit (11 inconsistencies total: 4 High, 3 Medium, 4 Low/Trivial). This release ships the 7 S-items (~1h effort). M + L items deferred pending a DESIGN.md design-system pass — they have no user-visible impact today and need a design decision first.' },
      ],
    },
    {
      version: '6.14.1',
      date: '2026-04-22',
      title: 'asyncHandler refactor + accidental info-leak fix',
      changes: [
        { type: 'security', text: 'Non-obvious security fix discovered during the refactor: Docker Dash\'s central error middleware at src/server.js:168 already sanitizes 5xx responses (scrubs /home/ and /data/ paths, redacts credentials in URLs, replaces raw err.message with "Internal server error"). The 21 route files with try/catch wrappers were BYPASSING this sanitization by calling res.status(500).json({ error: err.message }) directly — leaking raw exception text to clients. All generic 500 handlers now go through the sanitizer.' },
        { type: 'improvement', text: 'Post-Express-5 cleanup: new src/utils/asyncHandler.js (4 lines) wraps async handlers so rejected promises auto-forward to the error middleware. 175 handler invocations migrated across 21 route files. Net diff: -521 LOC of boilerplate gone.' },
        { type: 'improvement', text: 'Handlers with dynamic status codes, non-generic catch shapes (extra fields), 4xx-mapping logic, SSE streaming, or business-logic in the catch block were LEFT ALONE intentionally — those aren\'t boilerplate, they\'re intentional error handling. 10 legitimate res.status(500) call sites remain.' },
        { type: 'improvement', text: 'Tests: 740 passing / 4 skipped (unchanged). Lint: zero warnings on src/routes/.' },
      ],
    },
    {
      version: '6.14.0',
      date: '2026-04-22',
      title: 'Express 4 → Express 5',
      changes: [
        { type: 'improvement', text: 'Framework dependency bump: Express 4.21.2 → Express 5.2.1. Transitive deps: router 2.2.0, path-to-regexp 8.4.2. Closes BACKLOG P2 item that was marked "defer to dedicated session (8-12h)" for months — real effort was ~2h because the codebase was already Express-5-idiomatic.' },
        { type: 'improvement', text: 'Two path-to-regexp v8 syntax changes: registries.js (:repo(*) → *repo splat) with Array.isArray→join shim for downstream; server.js SPA fallback (app.get(*) → app.get(/*splat)). No other breaking surface hit us.' },
        { type: 'fix', text: 'Removed the obsolete "path-to-regexp: ^0.1.13" override from package.json that was blocking the upgrade. The override patched a v4-era ReDoS CVE; Express 5 uses path-to-regexp@8.4.2 which has no such CVE. Lesson (added to deep-spec methodology): always audit overrides alongside dependencies when doing major bumps.' },
        { type: 'improvement', text: 'Try/catch wrappers on the 24 async route handlers kept as-is. Express 5 auto-forwards rejected promises so wrappers are now technically redundant — but removing them would change error response bodies and touch 24+ files. Tracked as a separate refactor opportunity.' },
        { type: 'improvement', text: '740 tests passing (unchanged). Deep-spec at plans/deep-spec-express5-migration.md documents the full migration analysis for reference.' },
      ],
    },
    {
      version: '6.13.1',
      date: '2026-04-22',
      title: 'SSH key How-To + GitHub Actions Node 24 future-proofing',
      changes: [
        { type: 'feature', text: 'New canonical SSH key auth guide (ssh-key-auth, bilingual EN+RO). Walks through ed25519 key generation, per-platform public-key placement (Synology DSM 7.x, Unraid, TrueNAS SCALE, QNAP, OMV, generic VPS — each has its own UI path or gotcha), private key upload to Docker Dash, optional PasswordAuthentication lockdown, and a 6-row troubleshooting matrix for the most common "my key is ignored" failure modes.' },
        { type: 'feature', text: 'Synology DSM 7.x specifics called out: User Home Service must be enabled first or .ssh/authorized_keys has nowhere to live. DSM 7.2 also sometimes re-comments PubkeyAuthentication on firmware updates — workaround documented.' },
        { type: 'improvement', text: 'Closes the doc gap in v6.12.0/v6.12.2 where each NAS guide said "Auth: private key recommended" without actually explaining how to set it up. Now platform guides can reference one canonical artifact.' },
        { type: 'improvement', text: 'GitHub Actions bumped to first Node-24 majors: actions/checkout@v5, actions/setup-node@v5, docker/setup-qemu-action@v4, docker/setup-buildx-action@v4, docker/login-action@v4, docker/metadata-action@v6, docker/build-push-action@v6. Clears the deprecation warning on every CI run and the June 2 2026 hard cutoff with 40+ days margin. Kept node-version:20 for tests (matches production Dockerfile base image).' },
      ],
    },
    {
      version: '6.13.0',
      date: '2026-04-22',
      title: 'Drop the deprecated LDAP client (ldapjs → ldapts)',
      changes: [
        { type: 'security', text: 'Replaced ldapjs@3.0.7 (upstream-deprecated, 9 @ldapjs/* sub-packages all deprecated) with ldapts@8.1.7 (modern Promise-based successor). 20 packages removed from the dep graph, 2 added. npm audit still clean.' },
        { type: 'improvement', text: 'src/services/ldap.js rewritten against the Promise-based API. Public interface preserved bit-for-bit — getConfig, saveConfig, deleteConfig, testConnection, authenticate, listUsers all unchanged for callers. No caller code touched.' },
        { type: 'improvement', text: 'Behavior preservation verified: simple bind, search with filters/scope/attrs, LDAPS, TLS cert validation (rejectUnauthorized for tlsSkipVerify), 5s timeouts, group membership check, RFC 4515 filter escape (replacement for ldapjs\'s escapeFilter helper).' },
        { type: 'improvement', text: 'Known gaps unchanged from pre-migration: StartTLS and SASL bind remain unused; paged search (>1000 entries) not implemented — AD with huge user bases may silently truncate at server page limit; ldapts\'s strictDN:true default may reject unusually-quoted DNs that old ldapjs accepted loosely.' },
        { type: 'improvement', text: 'BACKLOG cleanup: marked three stale dep-major entries as shipped (bcrypt 5→6 and better-sqlite3 11→12 shipped in v6.7.1; node-cron 3→4 shipped in v6.9.2). Discovered during agent-driven BACKLOG sweep.' },
        { type: 'improvement', text: 'Confidence medium — no LDAP tests in the repo, so the rewrite is statically verified but unverified against a live OpenLDAP/AD/389DS server. Enterprise LDAP users: test on staging before prod upgrade. 9-item manual test checklist in BACKLOG F16.' },
      ],
    },
    {
      version: '6.12.2',
      date: '2026-04-22',
      title: 'Closing the detection-vs-docs gap: TrueNAS SCALE, QNAP, OpenMediaVault guides',
      changes: [
        { type: 'feature', text: 'Three new bilingual How-To guides (EN + RO) for the NAS platforms that got auto-detection in v6.12.0 but had no dedicated setup docs. Every platform Docker Dash detects now has its own guide.' },
        { type: 'feature', text: 'TrueNAS SCALE guide — covers the Electric Eel (24.10+) Docker-based release. Calls out the K3s incompatibility for older SCALE versions, the critical "don\'t touch ix-* managed containers" caveat, and the ZFS-dataset mount convention for persistent storage.' },
        { type: 'feature', text: 'QNAP Container Station guide — QTS 5.x and QuTS hero. Explicit commands to discover the Docker socket path (which varies between QTS versions — sometimes /var/run/docker.sock, sometimes buried under /share/ZFS*_DATA/.qpkg/container-station/). Shared-folder mount convention and coexistence with Container Station UI.' },
        { type: 'feature', text: 'OpenMediaVault guide — OMV is Debian under the hood so Docker is installed via the omv-extras community plugin, not the core package. Explains the hostname-based detection heuristic so users know why the badge may say "Debian" and how to trigger the OMV badge.' },
        { type: 'improvement', text: 'Platform coverage matrix now complete: Synology, Unraid, TrueNAS SCALE, QNAP, OMV, Generic VPS — all have detection + dedicated docs. Closes a gap called out in v6.12.0.' },
      ],
    },
    {
      version: '6.12.1',
      date: '2026-04-22',
      title: 'Cloud vendor badges via DMI — AWS, Azure, GCE, Hetzner, DO, VMware + more',
      changes: [
        { type: 'feature', text: 'Second platform pill on the Multi-Host card identifies the underlying cloud or hypervisor. Public cloud: AWS EC2, Google Cloud, Azure VM, DigitalOcean, Hetzner, Linode, Vultr, Oracle Cloud, Scaleway, OVHcloud. Virtualization: VMware, VirtualBox, KVM/QEMU, Xen, Parallels. Bare metal: shows motherboard vendor ("Dell Inc.", "ASUSTeK", etc.).' },
        { type: 'feature', text: 'New detectFromDmi() pure function maps /sys/class/dmi/id/sys_vendor + /product_name → {vendor, label, iconClass, color}. Disambiguates tricky cases: Azure VM vs generic Microsoft product, Oracle Cloud vs Oracle VirtualBox. Trims whitespace, handles empty / null inputs.' },
        { type: 'feature', text: 'probeCloudForHost(hostId) reads DMI via the existing remote-fs dispatcher — local fs read for the local host, SSH exec for remote hosts (reuses v6.8.0 tunnel). Degrades silently to null when DMI access is denied. Cached per-host; sentinel undefined-vs-null semantics prevent re-probe loops on permanently-unavailable hosts.' },
        { type: 'feature', text: 'GET /api/hosts/:id/info now includes info.cloud alongside info.platform. First call kicks off the probe in the background (zero added latency); subsequent calls hit the cache.' },
        { type: 'improvement', text: 'Tooltip on the cloud pill shows the raw DMI sys_vendor string so power users can confirm the match. CLOUD tag for public-cloud providers, VM tag for hypervisors, no tag for bare metal.' },
        { type: 'improvement', text: 'Tests: 718 → 740 (+22 DMI parser tests). Closes the v6.12.0 follow-up called out in BACKLOG.' },
      ],
    },
    {
      version: '6.12.0',
      date: '2026-04-22',
      title: 'Docker runs everywhere — platform auto-detection + NAS/cloud How-Tos',
      changes: [
        { type: 'feature', text: 'Platform auto-detection: Docker Dash now recognizes Synology DSM, Unraid, TrueNAS SCALE, QNAP QTS/QuTS hero, OpenMediaVault, plus Ubuntu/Debian/Fedora/Rocky/Alma/Alpine/Arch/RHEL/openSUSE — from the docker info response alone. No SSH probes, no vendor SDKs.' },
        { type: 'feature', text: 'Branded platform badge on the Multi-Host page: colored pill with the platform icon, label, version, and an NAS tag for NAS platforms. Hover tooltip surfaces platform-specific notes (e.g. "Synology: docker commands need sudo or docker-group membership", "Unraid: Community Apps ecosystem available").' },
        { type: 'feature', text: 'Three new bilingual (EN + RO) How-To guides: Synology DSM Container Manager setup (SSH + docker group + add host + verify badge + troubleshooting), Unraid (SSH defaults + root + /mnt/user/appdata + Community Apps coexistence), Generic VPS covering Hetzner + DigitalOcean + AWS EC2 + GCE + Azure VM + Linode + Vultr with per-provider cloud-init user-data snippets + security hardening checklist.' },
        { type: 'improvement', text: 'The v6.8.0 multi-host SSH tunnel already works against any machine exposing /var/run/docker.sock — the new badges and guides make that capability discoverable to NAS and cloud users. 80% of addressable market (Synology + Unraid + cloud VMs) now covered without a single new SDK.' },
        { type: 'improvement', text: 'Out of scope (deliberate): managed cloud services (ECS/Fargate, EKS/GKE/AKS, Cloud Run, Container Apps) — wrong paradigm (no Docker daemon to manage). Docker Dash stays focused on self-hosted Docker.' },
        { type: 'improvement', text: 'Tests: 695 → 718 (+23 platform-detect tests). Cache behavior (invalidate per-host or global), OS string parsing across all platforms, edge cases (null, missing fields, OperatingSystem capital-O fallback).' },
      ],
    },
    {
      version: '6.11.2',
      date: '2026-04-21',
      title: 'Translate everything with a progress bar (+ fix Review panel crash)',
      changes: [
        { type: 'fix', text: 'Fixed "Cannot read properties of null (reading \'addEventListener\')" crash when opening the Review panel. v6.11.1 demoted the "Mark as applied" button but left an orphan event listener wired to it; removed.' },
        { type: 'feature', text: 'Removed the arbitrary 50-key UI cap. Select ALL missing keys with one click. Internal chunking sends 50 at a time (Google v2 + DeepL Free provider limits) — the UI loops through every batch automatically.' },
        { type: 'feature', text: 'Progress bar during translation: "Batch N of M (X keys)…" label + running total "Y / Z translated · W chars used" + visual bar + Cancel button. Stops cleanly at the batch boundary when cancelled or when quota hits.' },
        { type: 'feature', text: 'Master checkbox in the missing-keys table header — toggle every row at once. Rows default to all-checked on load.' },
        { type: 'feature', text: 'Auto-navigate to Review tab after a successful full run so users see their results without extra clicks. Graceful mid-run error handling: quota exceeded / network failure halts, reports where it stopped, keeps everything translated up to that point already in DB (auto-accepted if toggle was on).' },
        { type: 'improvement', text: 'Typical run: ~1,500 missing keys in a language = 30 batches, ~90 seconds, one click. Old flow required 30 manual reloads.' },
      ],
    },
    {
      version: '6.11.1',
      date: '2026-04-21',
      title: 'Translations go live automatically — no more download-the-file nonsense',
      changes: [
        { type: 'feature', text: 'Direct reaction to v6.11.0 feedback: the download-and-commit flow made no sense for a self-hosted container tool. Translations are now applied at RUNTIME from the DB. No file editing, no git commit, no container rebuild.' },
        { type: 'feature', text: 'New GET /api/translations/overrides/:language endpoint returns accepted translations as an unflattened tree. Frontend i18n.js gains loadOverrides() + reloadAllOverrides() + _deepMerge — called after login and every time an admin accepts a translation. Deep-merges on top of statically-registered EN baseline.' },
        { type: 'feature', text: 'Auto-accept toggle in Translate panel, CHECKED BY DEFAULT. Batch-translated strings land directly in accepted status and are live after i18n hot-reload. Toast confirms: "Translated N keys — live now." Uncheck if you want per-row review before shipping (old v6.11.0 flow).' },
        { type: 'improvement', text: 'Export button demoted from primary to optional. Copy now reads: "Accepted translations are live now — exports are optional for git contribution." Kept for users who want to fork + upstream their translations.' },
        { type: 'improvement', text: 'Drop-in upgrade. Any translations accepted in v6.11.0 auto-activate on next login. No DB migration.' },
      ],
    },
    {
      version: '6.11.0',
      date: '2026-04-21',
      title: 'Translations — Google Translate + DeepL with quota tracking',
      changes: [
        { type: 'feature', text: 'New System → Translations tab. Integrates Google Translate + DeepL free-tier APIs (500k chars/month each). Closes the BACKLOG i18n gap without needing human translators — tooling handles the 25% gap in non-EN locales.' },
        { type: 'feature', text: 'Providers panel: add/rotate/disable API keys (AES-GCM encrypted at rest, same crypto as ACME + notifications). Test-connection button validates the key cheaply (Google /languages, DeepL /usage) without burning quota. Links to each provider\'s free-key signup page.' },
        { type: 'feature', text: 'Usage panel: per-provider progress bars showing current month\'s chars_used / monthly_limit. Color warnings at 80% (amber) and 100% (red). Month resets on the 1st automatically. Refuses (not throttles) at limit with a clear QUOTA_EXCEEDED response including used/requested/limit.' },
        { type: 'feature', text: 'Translate panel: pick target language (auto-detected from i18n files), see N missing keys · X chars total, select up to 50 keys per batch, pick provider, click Translate. Backend validates quota BEFORE the API call — no chars burned on failed quota checks.' },
        { type: 'feature', text: 'Review &amp; Export panel: machine translations land in pending status for human review. Edit-in-place + Accept/Reject per row (no bulk accept — forces oversight). Download button exports a complete merged <lang>.js file that you commit to git manually.' },
        { type: 'feature', text: 'Migration 057: 3 new tables (translation_providers, translation_usage, translations). Audit log events for provider CRUD, batch runs (count + chars), reviews, exports.' },
        { type: 'improvement', text: 'Explicit non-goals documented: no auto-edit of public/js/i18n/*.js (export gives you the file; git stays source of truth), no runtime DB fallback (i18n stays file-based), no bulk-accept (prevents garbage auto-translations from shipping).' },
        { type: 'improvement', text: 'Tests: 678 → 695 (+17 translation service tests: providers CRUD, usage + quota enforcement, Google + DeepL HTTP call shape verification via fetch mocks, translations CRUD with status transitions, flatten/unflatten round-trip).' },
      ],
    },
    {
      version: '6.10.0',
      date: '2026-04-21',
      title: 'Per-container Security tab + diff 5→9 dep bump',
      changes: [
        { type: 'feature', text: 'Every container\'s detail page gains a new "Security" sub-tab. 2×2 grid: Secrets (score + top 5 issues + Fix with Wizard), Egress (network mode + reachability + filter policy + Enable filter button), CIS Benchmark (pass/warn/fail + top 5 findings, user-triggered), Image Vulnerabilities (Critical/High/Medium/Fixable tally + last scan + Full report link).' },
        { type: 'feature', text: 'Closes the security-story gap: v6.9.3 = stack-level actions, v6.9.4 = image→container drill-down, v6.10.0 = per-container unified view. All four reuse the same global audit endpoints with client-side filtering — zero new backend code, zero new tests.' },
        { type: 'improvement', text: 'Dep bump: diff ^5.2.2 → ^9.0.0 (major). Used in compose-diff.js for Remediation Wizard unified diff. v6/v7/v8 major versions were mostly TypeScript types + internal refactors — createPatch API stayed backward-compatible. All 10 compose-diff tests pass unchanged. Closes BACKLOG P2 deferral from v6.6.4. npm audit at 0 vulnerabilities.' },
      ],
    },
    {
      version: '6.9.4',
      date: '2026-04-21',
      title: 'Remediation drill-down from Security page — closes a BACKLOG deferral',
      changes: [
        { type: 'feature', text: 'New wrench icon on every image row in System → Security. Click → "Containers using this image" modal with per-container Fix button that opens the Remediation Wizard scoped to that container.' },
        { type: 'feature', text: 'Bridges the image-focused Security page with the container-focused Remediation Wizard — previously users had to bounce via Containers/Stacks to find the right container after a vuln scan. Now: one click on the image row → pick container → Fix.' },
        { type: 'feature', text: 'Empty-state message when no containers use the image ("The image\'s vulnerabilities only matter once it\'s in production. Start a container from this image, then come back.") instead of an empty table.' },
        { type: 'improvement', text: 'Zero new backend, zero new tests — reuses Api.listContainers() and client-filters by c.image === imageName. Same reuse-first pattern as v6.9.3.' },
        { type: 'improvement', text: 'Closes a BACKLOG deferral open since v6.6.3.' },
      ],
    },
    {
      version: '6.9.3',
      date: '2026-04-21',
      title: 'Secrets + Egress audit actions at the stack level',
      changes: [
        { type: 'feature', text: 'Two new per-stack action buttons on the Containers page, matching Security Scan + CIS Benchmark: Secrets Audit (purple, fa-user-secret) and Egress Audit (cyan, fa-network-wired). One click → context-preserving modal shows that stack\'s audit results without bouncing to System tabs.' },
        { type: 'feature', text: 'Stack Secrets modal: summary pills (Avg Score / Critical / Warnings / Containers), per-container rows with top 2 issues, Fix button hands off to Remediation Wizard scoped to that container. "Remediate whole stack" button opens the wizard at stack scope when findings exist.' },
        { type: 'feature', text: 'Stack Egress modal: summary pills (Containers / Internet reach / IMDS reach / Critical), per-container row with network mode + reachability + filter-policy state (preset + mode badge when policy active, Enable button when not). "Enable filter for whole stack" button surfaces when any container has internet reach without a stack-wide policy.' },
        { type: 'improvement', text: 'Design is reuse-first: both modals fetch from existing /api/system/secrets-audit + /api/system/egress-audit + /api/egress-filter/policies endpoints and client-filter by c.stack === stackName. Zero new backend code, zero drift risk between global and stack views. Same pattern as the existing _showStackCisModal.' },
        { type: 'improvement', text: 'Both modals stay in context (Containers page, modal overlay) matching Security Scan + CIS UX — no page navigation mid-action. Optional "Open full Secrets/Egress tab →" link available for users who want the full view.' },
      ],
    },
    {
      version: '6.9.2',
      date: '2026-04-21',
      title: 'Hygiene — node-cron 4 + Cloudflare CI smoke test',
      changes: [
        { type: 'improvement', text: 'node-cron ^3.0.3 → ^4.2.1 (major). API-compat for our usage — both cron.schedule(expr, fn) and cron.validate(expr) still exported; Task object still has start/stop. All 677 tests pass unchanged.' },
        { type: 'improvement', text: 'Live Cloudflare credential-validation smoke test (src/__tests__/acme-cloudflare-live.test.js). Gated on CLOUDFLARE_TEST_TOKEN env — skipped unless the secret is set. Catches upstream CF API changes + token revocation on every CI run. Add to Repo Settings → Secrets → CLOUDFLARE_TEST_TOKEN with User:Read scope only.' },
      ],
    },
    {
      version: '6.9.1',
      date: '2026-04-21',
      title: 'Egress block log — quick-actions, grouped view, CSV export',
      changes: [
        { type: 'feature', text: 'One-click "Allow" button on blocked hostnames in the deny log. When your container legitimately needs a hostname that got blocked, click Allow → confirm → done (3 steps → 2 clicks). If the policy was on a preset like registry-only, it switches to custom so the addition persists. Audit-logged as egress_policy_allowlist_added.' },
        { type: 'feature', text: 'Grouped-by-hostname view for the deny log. Default view now shows a table: one row per hostname, with count, last-seen timestamp, port list, and Allow button. Toggle Grouped / Recent in the log header. Default window 7 days, configurable.' },
        { type: 'feature', text: 'CSV export — download last 1000 deny events with id/timestamp/hostname/port/proto/reason/container_id columns for offline analysis or compliance reports.' },
        { type: 'feature', text: 'New API endpoints: GET /api/egress-filter/policies/:id/block-log/grouped and POST /api/egress-filter/policies/:id/allow-hostname. Backend validation rejects IPs, IMDS endpoints, malformed names — same rules as manual allowlist edits.' },
        { type: 'improvement', text: 'Tests: 670 → 677 (+7). egress-filter.test.js covers grouped aggregation + 6 allow-hostname scenarios (add-to-custom, preset-switch, idempotent dup, reject IP/IMDS/malformed, 404 unknown policy).' },
      ],
    },
    {
      version: '6.9.0',
      date: '2026-04-21',
      title: 'Remediation Wizard polish — scheduled, notified, configurable',
      changes: [
        { type: 'feature', text: 'Scheduled remediation. Step 3 of the Remediation Wizard gains a "Schedule for later" checkbox + datetime picker. Set a time, click Execute — the job persists with status=scheduled, and a background scheduler (polls every 60s) picks it up when the time arrives. Rejects scheduledAt values within 60s (too-soon) or beyond 30 days (too-far). Concurrency-safe via atomic WHERE status=scheduled guard. Works for apply-local + git-PR modes (not artifact — no async job to schedule).' },
        { type: 'feature', text: 'Notifications on every remediation lifecycle event. Reuses the existing notification channels infra (7 providers: Discord/Slack/Telegram/ntfy/Gotify/email/webhook): remediate_scheduled (info), remediate_success (info), remediate_failed (critical), remediate_rolled_back (warning). Fire-and-forget — a broken webhook never blocks an apply.' },
        { type: 'feature', text: 'Configurable rollback window via DD_REMEDIATION_ROLLBACK_SECONDS (default 60, range [30, 3600]). Replaces the hardcoded 60s deadline. Useful for teams that want a longer "are we sure?" buffer on production rollouts.' },
        { type: 'feature', text: 'Snapshot cleanup job — daily purge tick now nulls out pre_apply_snapshot blobs (gzipped inspect, ~50-200KB each) for completed jobs older than DD_REMEDIATION_SNAPSHOT_RETENTION_DAYS (default 7). Row stays for audit; only the heavy blob is freed.' },
        { type: 'feature', text: 'GET /api/remediate/config — UI can now read the actual rollback window + retention days instead of hard-coding "60 seconds" in user-facing copy.' },
        { type: 'improvement', text: 'Daily purge tick also cleans up egress_block_log entries (implementation was already there from v6.7, just wasn\'t wired to the job).' },
        { type: 'improvement', text: 'Migration 056: adds scheduled_at column + partial index on scheduled rows for cheap polling.' },
        { type: 'improvement', text: 'Tests: 664 → 670 (+6). remediation-scheduler.test.js covers promote-due, skip-future, ignore-non-scheduled, runner-missing fail-safe, runner-error tolerance, ORDER BY scheduled_at ASC.' },
      ],
    },
    {
      version: '6.8.0',
      date: '2026-04-20',
      title: 'Multi-host SSH exec — Remediation Wizard Apply mode works on remote hosts',
      changes: [
        { type: 'feature', text: 'Remediation Wizard Apply mode now works on SSH-connected remote hosts, not just the local Docker host. Previously composeFileExists always returned false for remote hosts (fs.existsSync is local-only), silently dropping compose-based remediations. Now compose files on remote hosts are detected, patched, and recreated via SSH exec transparently.' },
        { type: 'feature', text: 'ssh-tunnel.js gains exec / fileExists / readFile / writeFile methods reusing the existing tunnel\'s ssh2 Client. Timeouts + shell-escape baked in. SFTP for read/write (path-safe, no shell injection surface).' },
        { type: 'feature', text: 'New remote-fs service — thin dispatcher: hostId=0 → node fs, hostId>0 → ssh-tunnel. Uniform async interface. fileExists swallows tunnel errors as false for graceful degradation.' },
        { type: 'feature', text: 'docker-runner.composeRecreate(file, service, hostId) — when hostId > 0, runs `docker compose up -d --no-deps --force-recreate <service>` via SSH exec on the target host instead of spawning docker locally. 120s timeout.' },
        { type: 'feature', text: 'Snapshot blob now carries hostId per container — rollback returns to the correct host even in mixed-host plans. remediate.js and docker-runner.rollback updated.' },
        { type: 'improvement', text: 'remediate.js uses composeDiff.diffYamlStrings (content-based) instead of diffComposeFile (path-based). Same result, works uniformly for local + remote without double-reading from disk.' },
        { type: 'security', text: 'No new capabilities required on target host — reuses existing SSH credential flow. Docker Dash container still runs without NET_ADMIN / privileged / host network. Shell paths and service names are quoted/escaped; no injection surface.' },
        { type: 'improvement', text: 'Tests: 648 → 664 passing / 45 suites. Mocks ssh2.Client entirely — no real SSH server needed for unit tests.' },
      ],
    },
    {
      version: '6.7.1',
      date: '2026-04-20',
      title: 'Hygiene — native deps refresh + zero lint warnings',
      changes: [
        { type: 'security', text: 'Native deps bumped: bcrypt ^5.1.1 → ^6.0.0, better-sqlite3 ^11.10.0 → ^12.9.0. Both API-compat for our usage, native bindings rebuild cleanly. `npm audit` at 0 vulnerabilities.' },
        { type: 'improvement', text: 'Lint sweep: 49 → 34 → 0 warnings. `npm run lint` now exits 0 with no output. 14 source files touched (underscore-prefixed unused args, removed unused locals + stale eslint-disable directives).' },
      ],
    },
    {
      version: '6.7.0',
      date: '2026-04-20',
      title: 'Outbound Network Filter — hostname allowlist enforcement per container or stack',
      changes: [
        { type: 'feature', text: 'Outbound Network Filter (System → Egress tab). Pick a preset (Registry-only / Registries+GitHub / Lockdown / Audit-only / Custom), click Enable. Containers can now only reach hostnames on your allowlist. IMDS endpoints (169.254.169.254, metadata.google.internal, 169.254.170.2) always blocked regardless of policy — defense in depth.' },
        { type: 'feature', text: 'Go sidecar `dd-egress-filter` (~2 MB scratch image, multi-arch): peeks TLS SNI + HTTP Host on every connection, compares to policy allowlist, forwards via splice or resets. No TLS decryption, no cert injection — containers see destinations\' real certs.' },
        { type: 'feature', text: 'Two modes per policy: `enforce` (block denies) and `audit-only` (log but don\'t block). Use audit-only first during migration — run a day, check the deny log, then flip to enforce.' },
        { type: 'feature', text: 'Container + stack scope. Stack apply is transactional: whole-stack precheck before touching anything; rollback on mid-stream failure. Preconditions refuse containers with NET_ADMIN / SYS_ADMIN / privileged / host / none / container:<id> — any of those make the filter bypassable.' },
        { type: 'feature', text: 'Emergency disable — one-click red button on every filtered row. Unapplies filter + deletes policy. Container regains full outbound in <5s. Audit-logged with operator reason.' },
        { type: 'feature', text: 'Deny log viewer — expandable per-row, shows last 25 block events with timestamp, hostname, port, reason. Background ingester tails the sidecar\'s log every 30s into egress_block_log table. 30-day / 10k-row retention.' },
        { type: 'feature', text: 'One-command setup: `docker compose --profile egress up -d` brings the sidecar up alongside Docker Dash with shared volumes for policy.json + deny log. No manual `docker build` or `docker run` needed.' },
        { type: 'feature', text: 'Bilingual How-To: "Enforce Outbound Allowlists with the Egress Filter" — threat model, setup, UI walkthrough, invariants table, gotchas, per-container vs per-stack, explicit non-goals.' },
        { type: 'security', text: 'Every filter action (policy_created / _updated / _applied / _unapplied / emergency_disable) is hash-chained in the audit log with per-stack counts + operator reason where relevant.' },
        { type: 'security', text: 'Helper-container pattern for iptables installs: Docker Dash stays CIS-compliant (no NET_ADMIN on the main app). A short-lived `alpine/nftables` container enters the target\'s netns, installs `ip ddout` rules, exits. Rules persist in the netns until removed (preflight P1 validated).' },
        { type: 'improvement', text: 'Sidecar exposes Prometheus /metrics (allowed_total, blocked_total, audit_only_total, upstream_errors_total, policy_reloads_total) and /health (reports loaded policy version + allowlist size + mode). Opt-in via DD_EGRESS_METRICS_LISTEN env.' },
        { type: 'improvement', text: 'CI: .github/workflows/egress-filter-image.yml builds + pushes the sidecar to GHCR. Multi-arch (amd64 + arm64) via buildx + QEMU, per-arch smoke tests (container starts, /health returns loaded policy), 10MB image-size guard. Activates once the repo Workflow Permissions toggle is flipped.' },
        { type: 'improvement', text: 'Boot-time policy.json sync: Docker Dash writes the aggregate policy to disk at startup so the sidecar stays consistent across restarts — no more stale-until-someone-edits behavior.' },
        { type: 'improvement', text: 'Tests: 538 → 648 passing (+110 net, 43 suites). Preflight: 6/10 spikes PASS on staging (rule persistence, Go SIGHUP reload, port isolation, atomic rename, multi-arch buildx, precondition logic).' },
      ],
    },
    {
      version: '6.6.6',
      date: '2026-04-20',
      title: 'ACME watcher + Remediation WS progress',
      changes: [
        { type: 'feature', text: 'ACME watcher — transitions stuck `running` Let\'s Encrypt jobs to `success` or `failed`. Previously jobs sat at `running` forever once Caddy accepted the policy. 60s grace + Caddy policy-still-present check + 10min hard timeout. Resilient to Caddy unreachability.' },
        { type: 'feature', text: 'Remediation Wizard WS progress — per-job channel broadcasts on every state transition AND every live log line. UI streams output in real time instead of 2.5s-polling batches.' },
      ],
    },
    {
      version: '6.6.5',
      date: '2026-04-20',
      title: 'LE Wizard WS progress + lint hygiene',
      changes: [
        { type: 'feature', text: 'Let\'s Encrypt Wizard now streams state transitions via WebSocket (`acme:job:<jobId>` channel). UI updates instantly on pending→running→failed. Polling kept as 15s fallback.' },
        { type: 'improvement', text: 'Lint: 3 `no-undef` errors fixed (setImmediate, URLSearchParams added to eslint globals). 12 unused top-level imports removed across routes + services. 49 → 34 warnings.' },
      ],
    },
    {
      version: '6.6.4',
      date: '2026-04-20',
      title: 'Dependency audit + nodemailer CVE patch',
      changes: [
        { type: 'security', text: 'nodemailer ^7.0.7 → ^8.0.5. Patches GHSA-c7w3-x93f-qmm8 + GHSA-vvjj-xcjg-gr5g (SMTP command injection). Not exploitable in our usage (admin-only SMTP config, server-generated templates, no user-controlled envelope/name fields) — upgraded for defense in depth.' },
        { type: 'improvement', text: 'Safe minor bumps: dotenv, simple-git, eslint (dev), puppeteer (dev). `npm audit` reports 0 vulnerabilities.' },
      ],
    },
    {
      version: '6.6.3',
      date: '2026-04-20',
      title: 'Remediation Wizard entry points on CIS + stacks',
      changes: [
        { type: 'feature', text: 'CIS Benchmark per-container rows now show "Fix with Wizard" + stack shortcut buttons alongside the existing "Generate CIS-hardened compose". Clicking opens the Remediation Wizard pre-targeted at that scope.' },
        { type: 'feature', text: 'Stacks page (compose stacks with ≥1 container) gains a Remediate action button alongside Up/Down/Restart/Pull. Opens the wizard in stack-mode.' },
      ],
    },
    {
      version: '6.6.2',
      date: '2026-04-20',
      title: 'Egress Audit — read-only outbound posture scanner',
      changes: [
        { type: 'feature', text: 'New System → Egress tab. Per-container table with risk badge, network mode, attached networks (internal vs bridge), internet + IMDS reachability verdict, 0-100 score. Expandable rows show findings detail, extra_hosts, custom DNS.' },
        { type: 'feature', text: 'Findings catalog: `critical` for network_mode: host / IMDS-pinned extra_hosts; `warning` for non-internal bridge + NET_ADMIN/NET_RAW caps; `info` for internal-only networks / custom DNS / container:<id> mode.' },
        { type: 'feature', text: 'Bilingual How-To: "Audit Container Outbound Network Posture" — explains IMDS threat model, compose recipes for network isolation, host-level iptables blocks, audit limitations.' },
      ],
    },
    {
      version: '6.6.1',
      date: '2026-04-20',
      title: 'DNS providers + credential rotation UX',
      changes: [
        { type: 'feature', text: '4 more DNS providers for the Let\'s Encrypt Wizard (Namecheap, Gandi, Porkbun, OVH) — 9 total. Added xcaddy plugins to docker/caddy/Dockerfile.' },
        { type: 'feature', text: 'Credential rotation UX — "Rotate" button per row in Saved DNS Credentials. Rewrites encrypted vault + /etc/caddy/secrets/<id>/* in place, preserving credential id so existing bound certs keep working.' },
        { type: 'fix', text: 'Multi-host rollback in Remediation Wizard uses correct host_id (was hardcoded 0 — TODO left from Session 2).' },
      ],
    },
    {
      version: '6.6.0',
      date: '2026-04-20',
      title: 'Container Remediation Wizard — turn audit findings into actionable fixes',
      changes: [
        { type: 'feature', text: 'Container Remediation Wizard — 3-step modal that turns Secrets Audit + CIS Benchmark findings into actionable fixes. Step 1: select findings (auto-selects critical/warn). Step 2: preview YAML diff + CLI commands. Step 3: apply live (with auto-rollback) or open Git PR.' },
        { type: 'feature', text: '20-entry remediation catalog: CIS 5.3-5.31 + Secrets Audit + reliability fixes (healthcheck, logging, restart, PID limit). 4 of 20 apply live via docker update (memory/CPU/pids/restart) with zero downtime.' },
        { type: 'feature', text: 'Compose diff engine using eemeli/yaml — preserves comments + style through round-trip. GitHub-style red/green diff in UI.' },
        { type: 'feature', text: 'Auto-rollback — on health-check fail or compose error, restores pre-apply snapshot (gzipped docker inspect). Manual rollback window of 60 seconds after successful apply.' },
        { type: 'feature', text: 'Git-PR mode for git-backed stacks — creates docker-dash/remediate-<planId> branch, commits diff, pushes, returns PR URL. Does NOT touch running containers — webhook auto-pull takes over on merge. Safest mode.' },
        { type: 'feature', text: 'Artifact mode — downloads .patch file + shell script for manual application (offline / air-gapped escape hatch).' },
        { type: 'feature', text: '"Fix" and "Remediate stack" buttons on every Secrets Audit container row with issues. Reusable component — other pages can call RemediateWizard.open() directly.' },
        { type: 'feature', text: 'Bilingual How-To guide (EN + RO): "Remediate Container Security Issues via the Wizard".' },
        { type: 'fix', text: 'Audit & Wizard sub-tabs no longer duplicate. JS closure bug: _renderSecretsAudit() was reassigning its parameter at the end, so the click handler captured the inner div instead of the parent.' },
        { type: 'fix', text: 'Secrets Audit no longer limited to 30 containers. Now scans all containers on the host, parallelized (Promise.all concurrency 20) — 100 containers in ~5s vs ~30s previously.' },
        { type: 'improvement', text: 'Secrets Audit response now includes stack + service + image labels per container (needed for stack-level grouping in Remediation Wizard).' },
        { type: 'improvement', text: 'Hash-chained audit log captures every state change: remediate_plan / _apply_start / _apply_success / _apply_failed / _rollback / _pr_created.' },
      ],
    },
    {
      version: '6.5.0',
      date: '2026-04-20',
      title: 'Let\'s Encrypt Wizard — issue real certs from the UI in 3 clicks',
      changes: [
        { type: 'feature', text: 'Let\'s Encrypt Wizard (System → Secrets → Certificates → "Request Let\'s Encrypt") — 3-step modal: domains+challenge, provider+credentials, issue+poll. Wildcards force DNS-01 automatically. Default to staging for first issuance to protect from rate limits.' },
        { type: 'feature', text: '5 DNS providers in launch: Cloudflare, AWS Route53, DigitalOcean, Hetzner DNS, Linode (Akamai). Each with live API token verification before burning Let\'s Encrypt rate limit slots. Cloudflare Global API Keys rejected by format heuristic — only scoped tokens accepted.' },
        { type: 'feature', text: 'Saved DNS Credentials manager — create/list/validate/delete credentials. AES-GCM encrypted at rest. Stored on disk for Caddy at /etc/caddy/secrets/<id>/<field> (mode 600). Caddy reads files per-request → credential rotation is zero-downtime, no Caddy reload needed.' },
        { type: 'feature', text: 'Let\'s Encrypt Managed Certificates table — every issued cert tracked with provider, credential, environment (PROD/STAGING badge), one-click remove. Auto-renewal handled by Caddy 30 days before expiry — no Docker Dash cron needed. Issued certs also picked up by the existing daily 07:30 Certificate Manager scan.' },
        { type: 'feature', text: 'Bilingual How-To guide built-in: "Request a Let\'s Encrypt Certificate via DNS Challenge" — covers HTTP-01 vs DNS-01, scoped-token creation per provider with screenshots, troubleshooting common errors.' },
        { type: 'security', text: 'Caddy admin API now via Unix socket (not TCP). Preflight A11 found that Docker --internal networks don\'t restrict inbound from shared networks; Unix socket is structurally safer. Shared via caddy-admin-sock volume — only the app container can talk to it.' },
        { type: 'security', text: 'Hash-chained audit log captures every state change (acme_credential_create/_update/_delete/_validate, acme_issuance_request, acme_certificate_remove) with credential ID + SHA fingerprint. NEVER credential value.' },
        { type: 'improvement', text: 'Custom Caddy image (ghcr.io/bogdanpricop/docker-dash-caddy:6.5) — Caddy 2.11.2 + 5 DNS plugins compiled via xcaddy. Multi-arch build (linux/amd64 + linux/arm64) verified in CI.' },
        { type: 'improvement', text: 'Multi-Host page defaults to Tab View (was List View). One less click to get to the visual.' },
        { type: 'improvement', text: 'Public planning artifacts for v6.5 in docs/planning/v6.5/letsencrypt-wizard/ — brainstorm, feature spec, deep spec, assumption audit, preflight execution. Open development; community PRs welcome (especially for adding more DNS providers — ~30-line pattern).' },
        { type: 'improvement', text: 'Tests: 461 → 493 passing across 36 suites (5/5 stable runs). New: acme.test.js, dns-providers.test.js, caddy-config.test.js, acme-routes.test.js.' },
      ],
    },
    {
      version: '6.4.0',
      date: '2026-04-18',
      title: 'Hardening — 31 of 35 pre-sale audit findings closed',
      changes: [
        { type: 'security', text: 'P0 — Encryption key fail-fast: ENCRYPTION_KEY env now required (no "fallback-key" anywhere); registry credentials migrated from XOR to AES-256-GCM with auto-rewrap on startup; SSH host configs encrypted at rest (migration 045)' },
        { type: 'security', text: 'P0 — Database restore requires SHA-256 checksum (X-Backup-Sha256 header); 500MB cap; before/after audit entries' },
        { type: 'security', text: 'P0 — Remote-deploy hardened: appName regex, 1MB script cap, full SHA-256 in audit, suspicious-pattern scan, per-host allowed_deploy_roles RBAC (migration 047)' },
        { type: 'security', text: 'P0 — Certificate sourcePath allow-list (CERT_ALLOWED_PATHS env); openssl no longer required for parsePem (now uses Node crypto.X509Certificate)' },
        { type: 'security', text: 'P0 — Default-admin boot guard: production refuses to start with ADMIN_PASSWORD=admin unless ALLOW_DEFAULT_ADMIN=true' },
        { type: 'security', text: 'P0 — docker-compose.override.yml removed from repo (was silently downgrading to dev mode); dev mode now opt-in via -f docker-compose.dev.yml' },
        { type: 'security', text: 'P0 — Caddy bootstrap fixes the chicken-and-egg startup; --profile tls up -d now boots cleanly via /caddy-bootstrap volume' },
        { type: 'security', text: 'P1 — OIDC ID-token signature now verified (RS256+JWKS, 1h cache, iss/aud/exp/nbf checks); SSO header trust gated by SSO_TRUSTED_PROXY_IPS allow-list; bcrypt user-enumeration mitigated with dummy compare' },
        { type: 'security', text: 'P1 — must_change_password enforced server-side (middleware blocks all routes except me/change-password/logout/health)' },
        { type: 'security', text: 'P1 — CSRF double-submit cookie middleware (X-XSRF-TOKEN); WebSocket Origin allow-list + per-IP cap; SSH dockerSocket regex blocks command injection' },
        { type: 'security', text: 'P1 — Audit retention default bumped 7 → 365 days (PCI baseline; startup warns if < 90)' },
        { type: 'feature', text: 'Self-service password reset — "Forgot password?" link on login posts to /api/auth/request-password-reset; generic response (no user enumeration); rate-limited' },
        { type: 'feature', text: 'Wizard openssl preflight — banner warns if openssl missing in runtime image; rotation re-register asks "Labels only vs Force-update intervals" before clobbering tuned values' },
        { type: 'improvement', text: 'Password policy: 12+ chars, upper/lower/digit/symbol required; extended blacklist (password/admin/docker/qwerty/...); optional HIBP k-anonymity check via HIBP_API_ENABLED=true' },
        { type: 'improvement', text: 'Daily backups: written to /data/backups/, chmod 600, optional AES-256-GCM via BACKUP_ENCRYPTION_KEY, disk-space preflight requires 2× DB size free' },
        { type: 'improvement', text: 'entrypoint.sh auto-generates APP_SECRET / ENCRYPTION_KEY on first boot if defaults present (no more "FATAL: APP_SECRET is weak" on the README\'s install path)' },
        { type: 'improvement', text: 'Cron parser fixed: Sunday=7→0 normalization, */N inside ranges (e.g. 0-30/5)' },
        { type: 'improvement', text: 'Helmet CSP — \'unsafe-eval\' removed from scriptSrc' },
        { type: 'improvement', text: '99 routes mass-sanitized: 500 errors no longer leak err.message (full detail still in server logs)' },
        { type: 'fix', text: 'Caddy reload now resilient — returns { ok:false, reason } on 404/ENOENT instead of throwing' },
        { type: 'fix', text: 'Tracked-cert UNIQUE constraint returns 409 instead of leaking SQLite error' },
        { type: 'fix', text: 'Versions reconciled: README, package.json, package-lock.json, docker-compose.yml all on 6.4.0' },
        { type: 'improvement', text: 'Tests: 384 → 431 passing (32 suites, 0 failing). New: cron-parser, certificates, secretsRotations tests + helpers/seedTestAdmin' },
      ],
    },
    {
      version: '6.3.0',
      date: '2026-04-18',
      title: 'Secrets Lifecycle Suite — Wizard, Rotation Tracker, Remote Deploy, Certificate Manager',
      changes: [
        { type: 'feature', text: 'Secrets Wizard (System > Secrets > Audit & Wizard) — paste .env → auto-classify 20+ secret patterns (JWT, HMAC, Django, Cloudflare Tunnel/Turnstile, Entra/Graph, OAuth, TLS, SSH, SMTP, DB, Grafana) → generate hardened bash setup script (printf not echo, 600/750 perms, root:docker owner) + docker-compose secrets snippet. Provider values base64-embedded.' },
        { type: 'feature', text: 'Rotation Tracker — register wizard-classified secrets for rotation reminders (90–365 day intervals). Dashboard shows OK / Due Soon / Overdue counts. Daily cron at 07:00 updates statuses. Per-secret rotation history with notes.' },
        { type: 'feature', text: 'Remote Deploy via SSH — from wizard Step 4, select a registered SSH host → upload + execute the setup script with sudo → stream output to the modal. Audit logged.' },
        { type: 'feature', text: 'Certificate Manager (System > Secrets > Certificates) — track PEM certs from pasted content or on-disk paths. Expiry countdown, status (OK/Warn ≤30d/Crit ≤7d/Expired), SANs, fingerprint, self-signed flag. Daily re-parse + status scan at 07:30.' },
        { type: 'feature', text: 'CSR Generator — build a Certificate Signing Request + private key (RSA 4096 or EC P-256) with CN, SANs (DNS + IP), O/OU/C/ST/L/email. Downloadable .key + .csr files for submission to any CA.' },
        { type: 'feature', text: 'Sub-tabs in System > Secrets: Audit & Wizard · Rotation Tracker · Certificates — consolidated lifecycle view for the full secret management workflow.' },
        { type: 'improvement', text: 'Daily audit trail entries for secret rotation scans and certificate expiry scans — feeds into the existing Audit Log for compliance reporting.' },
        { type: 'security', text: 'Remote SSH exec uses `sudo -n` (no password prompt) — requires NOPASSWD sudoers entry on target. Scripts self-delete after execution (no residue in /tmp).' },
      ],
    },
    {
      version: '6.2.0',
      date: '2026-04-17',
      title: 'Enterprise Deployment Tooling — Secrets Audit, Deploy Validation, Bilingual Error Dialog',
      changes: [
        { type: 'feature', text: 'Secrets Audit (System > Secrets) — scans containers for secret hygiene: plain-text env vars, privileged mode, Docker socket mounts, missing no-new-privileges, no resource limits. Per-container 0-100 score + aggregate security score. Never exposes secret values.' },
        { type: 'feature', text: 'Pre-Deploy Validation — paste .env and docker-compose.yml for instant 10-point checklist: TODO placeholders, plain-text secrets, APP_SECRET, restart policy, healthchecks, resource limits, logging, secrets block, privileged mode, security_opt. Pass/fail/warn with fix suggestions.' },
        { type: 'feature', text: '5 new How-To guides (EN + RO, 51 total): Docker Secrets Management (_FILE pattern), Secret Rotation Best Practices, mTLS for Service-to-Service Auth, printf vs echo Newline Trap, Pre-Deploy Checklist' },
        { type: 'improvement', text: 'Cluster Health detail line restored on dashboard — shows X/Y running · CPU% · RAM% below Health label' },
        { type: 'improvement', text: 'Error boundary dialog now respects language setting — EN/RO via i18n instead of hardcoded Romanian' },
        { type: 'improvement', text: 'Login Banner (MOTD) simplified — single textarea with one message per line + random checkbox' },
        { type: 'improvement', text: 'Stacks functionality consolidated — System > Stacks tab removed, all features in the main Stacks page with Create Stack button and container badges' },
        { type: 'improvement', text: 'Multi-Host view toggle moved between tabs — List/Tab buttons only visible in By Host mode' },
        { type: 'fix', text: 'Modal.confirm() html option — Deep Cleanup dialog no longer shows raw HTML tags' },
        { type: 'fix', text: 'Column config gear button moved inline in table header — no more UI overlap' },
        { type: 'fix', text: 'Container stats labels restored — Total, Running, Stopped, Needs Attention show next to counts' },
      ],
    },
    {
      version: '6.1.0',
      date: '2026-04-06',
      title: 'How-To Knowledge Base + 105-Feature Comparison + Fixes',
      changes: [
        { type: 'feature', text: 'How-To Knowledge Base — 46 built-in bilingual guides (EN + RO) with search, categories, and admin editor for custom guides' },
        { type: 'feature', text: '21 extra guides: Docker deep dives (10), Swarm (3), Security & CIS (3), Linux extras — RDP/VNC, Samba, SFTP, Firewall, Systemd (5)' },
        { type: 'feature', text: 'Comparison table expanded to 105 features across 8 tools (from 63) — all v5.4–v6.0 features now listed' },
        { type: 'feature', text: 'All 19 System Tools available in Ctrl+K command palette (hash gen, regex, IP calc, Base64, JSON, etc.)' },
        { type: 'fix', text: 'Server crash: unescaped ${POSTGRES_USER} in migration template literals caused ReferenceError on startup' },
        { type: 'fix', text: 'Hash Generator crash on HTTP: crypto.subtle unavailable on non-secure origins — graceful fallback added' },
        { type: 'fix', text: 'Login theme toggle: dark/light saved inconsistent values; MOTD appearing 2-3 times (race condition); version now links to GitHub' },
        { type: 'fix', text: 'Column config gear button moved inline (was absolute-positioned, overlapping other UI)' },
        { type: 'fix', text: 'Smart container icons in Topology/Dep Map; Linux icon fix (fas → fab)' },
      ],
    },
    {
      version: '6.0.0',
      date: '2026-04-05',
      title: 'v6.0 — 20 Features: Timeline, Migration, Onboarding, Theme Customizer & More',
      changes: [
        { type: 'feature', text: 'Event Timeline — new page showing deploys, restarts, alerts, and Docker events on a visual timeline with date groups, category icons, and severity badges' },
        { type: 'feature', text: 'Container Migration Wizard — right-click → Migrate to Host; inspects container config and recreates it on target host' },
        { type: 'feature', text: 'Onboarding Wizard — 3-step welcome overlay for new installations: feature overview, quick-start tips, and Standard vs Enterprise mode intro' },
        { type: 'feature', text: 'Workload Balancing Recommendations — DRS-style suggestions in Multi-Host Overview for container rebalancing and resource pressure' },
        { type: 'feature', text: 'Theme Customizer — 8 preset accent colors + custom color picker; changes apply instantly and sync across devices' },
        { type: 'feature', text: 'S3 Backup Export — backup SQLite DB to any S3-compatible storage (AWS Signature V4, no SDK needed)' },
        { type: 'feature', text: 'Container Metrics Comparison — select 2-5 containers, compare CPU/RAM on side-by-side Chart.js line charts' },
        { type: 'feature', text: 'Resource Sparklines — tiny CPU line charts per running container in the list, from 1h stats history' },
        { type: 'feature', text: 'Docker Version Checker — System page shows Docker Engine version per host with mismatch warnings' },
        { type: 'feature', text: 'Login Banner (MOTD) — admins set a persistent message on the login page' },
        { type: 'feature', text: 'Clone/Duplicate Stack — copy button on stack headers creates a new stack from existing compose config' },
        { type: 'feature', text: 'Custom Attributes — add arbitrary key-value metadata to containers with inline editing' },
        { type: 'feature', text: 'Cost Allocation by Team — cost optimizer groups costs by container owner/team' },
        { type: 'feature', text: 'Event Timeline page with filterable categories, time ranges, and text search' },
        { type: 'improvement', text: 'Host Hardware Info — kernel version, storage driver, and image count in Multi-Host cards' },
        { type: 'improvement', text: 'Smart container icons in Topology and Dep Map (database, cache, web, queue, auth, etc.)' },
        { type: 'improvement', text: 'i18n nav keys for logs, timeline, multi-host added to all 11 languages' },
        { type: 'improvement', text: 'Accessibility: ARIA labels, role attributes, sr-only utility, focus-visible styles' },
        { type: 'improvement', text: 'Backup file list in System page with sizes and dates' },
      ],
    },
    {
      version: '5.10.0',
      date: '2026-04-05',
      title: 'Enterprise Wave 4 — 23/23 ESXi Gaps Closed',
      changes: [
        { type: 'feature', text: 'Enterprise Datagrid — client-side pagination (25/50/100 rows/page), per-column filter dropdowns with unique values, page navigation controls' },
        { type: 'feature', text: 'Volumes Detail View — tabbed detail page: Overview (name, driver, scope, labels), Connected Containers, and raw Inspect JSON' },
        { type: 'feature', text: 'Networks Detail View — tabbed detail page: Overview (IPAM config, driver options), Connected Containers (IP/MAC), and raw Inspect JSON' },
        { type: 'feature', text: 'Master/Detail Split View (Enterprise) — click a container row to see summary in a bottom panel without leaving the list; toggle button in view controls' },
        { type: 'feature', text: 'Right-click context menus for Volumes — View Details, Inspect JSON, Remove' },
        { type: 'improvement', text: 'All 23 must-have improvements from the VMware ESXi/vCenter gap analysis are now implemented' },
      ],
    },
    {
      version: '5.9.0',
      date: '2026-04-05',
      title: 'Enterprise Wave 3 — Drain, Certs, Wizard, Inline Edit, Saved Filters',
      changes: [
        { type: 'feature', text: 'Maintenance Mode — drain button per host in Multi-Host; stops all non-system containers, "MAINTENANCE" badge; Activate to restore' },
        { type: 'feature', text: 'Certificate Management — TLS certificates card in System page showing Docker TLS configs and app-level certs with CA/key indicators' },
        { type: 'feature', text: 'Stack Creation Wizard — 3-step guided wizard: name → services (dynamic add/remove) → review YAML → deploy; generates docker-compose.yml automatically' },
        { type: 'feature', text: 'Inline Edit for Metadata — click any metadata field (app name, description, category, owner, notes) in container detail to edit in-place' },
        { type: 'feature', text: 'Saved Filter Presets — save named filter combinations; dashed-border pills with × to remove; persisted in localStorage' },
      ],
    },
    {
      version: '5.8.0',
      date: '2026-04-05',
      title: 'Enterprise Wave 2 — 9 Features (Log Explorer, Health Score, Sessions, Search)',
      changes: [
        { type: 'feature', text: 'Centralized Log Explorer — new page aggregating logs from all containers; severity filtering, regex search, multi-container color-coded view, Ctrl+Click multi-select, TSV download' },
        { type: 'feature', text: 'Cluster Health Score — SVG gauge on dashboard (0-100); scores container health, CPU/RAM pressure, stopped containers ratio' },
        { type: 'feature', text: 'Global Search enhanced — Ctrl+K now searches containers, images, volumes, networks live; results grouped by type with colored icons' },
        { type: 'feature', text: 'Session Management — System page shows active sessions; admins can terminate others; shows IP, user agent, login time' },
        { type: 'feature', text: 'Support Bundle — one-click diagnostic JSON download with Docker info, container states, recent logs, DB stats, memory/uptime' },
        { type: 'feature', text: 'Chart export — PNG and CSV export buttons on container stats charts (CPU, Memory, Network, Block I/O)' },
        { type: 'feature', text: 'View Density toggle — 3 levels (Comfortable/Compact/Dense) in sidebar footer; saved per user' },
        { type: 'feature', text: 'Saved Filter Presets — quick filter pills above containers list: All, Running, Stopped, Unhealthy, Sandbox' },
        { type: 'feature', text: 'Deep Cleanup (24h) — aggressive cleanup button in System; deletes ALL data older than 24 hours with detailed confirmation dialog' },
        { type: 'security', text: 'Type-to-confirm for running container removal — must type container name to confirm deletion' },
      ],
    },
    {
      version: '5.7.0',
      date: '2026-04-05',
      title: 'Enterprise UI Mode — ESXi-Inspired Switchable Interface',
      changes: [
        { type: 'feature', text: 'Enterprise UI Mode — switchable interface with compact density, ESXi-inspired sidebar (Compute/Storage/Networking/Monitor/Operations/Admin), bottom task bar, and column configuration' },
        { type: 'feature', text: 'UI mode toggle in sidebar footer — rocket (Standard) / building (Enterprise) icon; preference saved per user, restored on login, synced across devices' },
        { type: 'feature', text: 'Right-click context menus — state-aware menus on container rows (12 actions) and image rows (8 actions); works in both modes' },
        { type: 'feature', text: 'Persistent bottom task bar (Enterprise) — global operation tracker showing container actions with progress bars and elapsed time; auto-fades completed tasks' },
        { type: 'feature', text: 'Enterprise sidebar — ESXi-style nav groups: Compute, Storage, Networking, Monitor, Operations, Admin; DOM-swapped dynamically on mode toggle' },
        { type: 'feature', text: 'Column configuration (Enterprise) — gear icon on DataTable headers; show/hide columns via checkboxes; visibility preserved across data refreshes' },
        { type: 'feature', text: 'Keyboard shortcuts overlay — press ? to see all shortcuts in a two-column modal; g+key navigation (g→d Dashboard, g→c Containers, etc.); / to focus search' },
        { type: 'improvement', text: 'Enterprise density — reduced padding, smaller fonts, sharper corners (4px radius), compact tables and stat cards for more information per screen' },
      ],
    },
    {
      version: '5.6.0',
      date: '2026-04-05',
      title: 'Multi-Host Overview — ESXi-style Unified Dashboard',
      changes: [
        { type: 'feature', text: 'Multi-Host Overview page — vCenter/ESXi-style unified view of all Docker hosts, stacks, and containers in one page' },
        { type: 'feature', text: 'By Host tab — each host displayed as a card with CPU/RAM progress bars, Docker version, OS info, and collapsible stack groups with green/red/yellow health dots per container' },
        { type: 'feature', text: 'By Stack tab — all stacks grouped across hosts, showing which hosts run each stack; perfect for comparing prod vs staging deployments' },
        { type: 'feature', text: 'Aggregate stat cards — total hosts (with online count), containers, running, stopped, and images across all hosts' },
        { type: 'feature', text: 'Cross-host navigation — click any container to auto-switch host context and jump to its detail page' },
        { type: 'improvement', text: 'Host offline detection — red-bordered card with "Host offline" message for unreachable hosts (graceful fallback via Promise.allSettled)' },
        { type: 'improvement', text: '15-second auto-refresh for live monitoring without manual reload' },
      ],
    },
    {
      version: '5.5.1',
      date: '2026-04-05',
      title: 'Sandbox Project Source — GitHub Clone + Upload + Auto-detect',
      changes: [
        { type: 'feature', text: 'Sandbox Project Source — paste a GitHub repo URL or upload .tar/.tar.gz; Docker Dash downloads the code, auto-detects the tech stack, installs dependencies, and starts the app in an isolated sandbox' },
        { type: 'feature', text: 'Tech stack auto-detection — Node.js, Python, Go, Ruby, and static HTML recognized automatically from manifest files; appropriate base image selected (e.g. node:20-alpine for package.json)' },
        { type: 'feature', text: 'Auto-dependency install — npm install --ignore-scripts (Node), pip install (Python), go mod download (Go), bundle install (Ruby) with 120-second timeout' },
        { type: 'feature', text: 'Auto-start command detection — reads scripts.start from package.json; falls back to language defaults (python app.py, go run ., etc.)' },
        { type: 'feature', text: 'Auto-port detection + expose — detects default port per stack (3000/5000/8080) and auto-exposes it; clickable "Open http://host:port" link on success' },
        { type: 'feature', text: 'Progress indicator in sandbox modal — 5-step visual progress: pull image → download/upload → detect stack → install deps → start app' },
        { type: 'feature', text: 'Advanced overrides — optional start command and port override fields for manual control' },
        { type: 'security', text: 'npm install runs with --ignore-scripts to block postinstall supply-chain attacks; builds have 120s timeout; GitHub tarball API used instead of git clone (no git needed in container)' },
      ],
    },
    {
      version: '5.5.0',
      date: '2026-04-05',
      title: 'Sandbox Mode — Ephemeral & Isolated Containers',
      changes: [
        { type: 'feature', text: 'Sandbox Mode — launch containers with resource limits, network isolation, and auto-cleanup; two modes: Ephemeral (auto-delete on stop + TTL) and Persistent Sandbox (isolated but survives restart)' },
        { type: 'feature', text: 'Sandbox launch modal — image selector, mode toggle, TTL (30m/1h/4h/off), RAM limit (256MB-2GB), CPU limit (0.25-2 cores), isolated network checkbox, auto-open terminal' },
        { type: 'feature', text: 'Run in Sandbox from Images page — per-image flask button to instantly launch a sandbox with that image pre-filled' },
        { type: 'feature', text: 'Sandbox badges in containers list — EPHEMERAL (red + countdown) or SANDBOX (yellow) badges with colored left border for visual distinction' },
        { type: 'feature', text: 'Sandbox info card in container detail — shows mode, remaining TTL, limits, user; Extend +1h and Stop & Remove buttons' },
        { type: 'feature', text: 'TTL auto-cleanup — background timer removes expired sandbox containers every 30 seconds with toast notification via WebSocket' },
        { type: 'security', text: 'Sandbox security defaults — no-new-privileges, restart:no, dedicated dd-sandbox internal bridge network, no Docker socket, no privileged mode' },
      ],
    },
    {
      version: '5.4.0',
      date: '2026-04-05',
      title: 'Lazydocker Inspiration Wave — 7 UX + AI Features',
      changes: [
        { type: 'feature', text: 'One-click port access — each exposed TCP port in the containers list gets a clickable external-link button that opens http(s)://host:port directly in a new tab' },
        { type: 'feature', text: 'Log time filter — "since" dropdown (All time / Last 1h / 6h / 24h / 7d) added to the container log viewer toolbar' },
        { type: 'feature', text: 'Keyboard navigation — Arrow Up/Down to move between container rows, Enter to open detail, r to restart, s to stop/start, l to jump to Logs tab' },
        { type: 'feature', text: 'Live CPU/RAM mini-bars — two 4px color bars per running container row, updated every 5 s from /stats/overview; green→yellow→red by usage' },
        { type: 'feature', text: 'Dual AI provider (OpenAI + Ollama) — Container Doctor "Copy AI Prompt" button replaced with a provider selector + "Ask AI" button that calls OpenAI or a local Ollama instance and shows the response inline in the modal' },
        { type: 'feature', text: 'Image layer visualization — new Layers button (<i class="fas fa-layer-group"></i>) in the images table opens a modal with all image layers, command, size, and relative-size bar per layer' },
        { type: 'feature', text: 'Generate docker-compose from GitHub — new "From GitHub" button in Containers; paste a public repo URL + AI provider config, Docker Dash fetches README/package.json/etc. and generates a production-ready docker-compose.yml' },
      ],
    },
    {
      version: '5.3.1',
      date: '2026-04-05',
      title: 'Security UX Polish + Actions Guides + Fix Round',
      changes: [
        { type: 'feature', text: 'Stack-level security buttons — Security Scan and CIS Benchmark directly from the stack header in Containers' },
        { type: 'feature', text: 'Security Scan detail overlay — View Details per image opens a full CVE breakdown over the scan modal without closing it' },
        { type: 'feature', text: 'CIS Benchmark card in Security overview — run benchmark and see stack score without leaving the Security page' },
        { type: 'feature', text: 'CIS Benchmark link in Security page header — one click to System > CIS Benchmark tab' },
        { type: 'feature', text: 'Actions Guide (i button) in Containers and Images — full overlay reference for every action, 2-column layout' },
        { type: 'feature', text: 'Generated docker-compose.yml from container metadata — View Composer shows best-effort YAML with "Generated" notice when no real file exists' },
        { type: 'feature', text: 'Comparison table sticky header + footer — column headers and legend always visible while scrolling; table scrolls in its own viewport' },
        { type: 'improvement', text: 'CIS Benchmark sub-tabs (Guide, Daemon, Containers, All) + per-container hardened compose generator' },
        { type: 'improvement', text: 'Template images now load — CDN (cdn.jsdelivr.net) added to Content Security Policy imgSrc' },
        { type: 'improvement', text: 'Version display fixed in System > Info and About — now reads from src/version.js (mounted volume) instead of baked package.json' },
        { type: 'improvement', text: 'Scan History eye button fixed — view-scan event listeners were dead code after a return statement' },
        { type: 'improvement', text: 'Image scan menu fixed — event.currentTarget pointed to table instead of button due to delegation; scan dropdown now positions correctly' },
        { type: 'improvement', text: 'Grype added to image scan menu (was missing alongside Trivy and Docker Scout)' },
        { type: 'fix', text: 'Actions Guide overlay background transparent on light theme — replaced missing --card-bg with --surface' },
        { type: 'fix', text: 'CIS Benchmark button in Security header used inline onclick (blocked by CSP scriptSrcAttr none) — replaced with event listener' },
        { type: 'fix', text: 'Grype install instructions appeared below the divider (looked like Docker Scout docs) — separator moved correctly' },
      ],
    },
    {
      version: '5.3.0',
      date: '2026-04-04',
      title: 'Docker Swarm + Extended Comparison (8 tools)',
      changes: [
        { type: 'feature', text: 'Docker Swarm mode — full UI for Nodes, Services, Tasks; init/leave swarm, scale services, join tokens, drain nodes' },
        { type: 'feature', text: 'Swarm beginner guide card — explains Nodes, Services, Tasks, Overlay Networks with CLI example' },
        { type: 'feature', text: 'Swarm official docs card — 5 direct links to Docker documentation' },
        { type: 'feature', text: 'Extended comparison matrix — 4 new tools: Coolify, Yacht, Rancher, Portainer Business (8 tools total, 60 features)' },
        { type: 'feature', text: 'Comparison table sticky first column — feature name stays visible while scrolling 8 columns' },
        { type: 'improvement', text: 'Nav "Swarm" translation added to all 11 locale files' },
        { type: 'fix', text: 'Latency middleware crash (ERR_HTTP_HEADERS_SENT) on streamed static file responses' },
      ],
    },
    {
      version: '5.2.0',
      date: '2026-04-03',
      title: 'SSL Zero-Config + LDAP/AD + App Logos + Swarm Backend',
      changes: [
        { type: 'feature', text: 'SSL zero-config — Caddy sidecar auto-reload via shared volume; enable HTTPS from UI with one click, no manual container restarts' },
        { type: 'feature', text: 'LDAP / Active Directory sync — bind, user search, group filter, attribute mapping; auto-provisions local accounts on first login' },
        { type: 'feature', text: 'App marketplace logos — walkxcode/dashboard-icons CDN integration with FontAwesome fallback' },
        { type: 'feature', text: 'CIS Docker Benchmark tab — 18 checks (6 daemon + 12 container), scored report with remediation hints' },
        { type: 'improvement', text: 'System page tabs wrap on small screens (phone/RDP) — flex-wrap on .tabs' },
        { type: 'fix', text: 'SQLite datetime("now") bug in registry.js and pipeline.js — double-quoted identifiers were interpreted as column names' },
      ],
    },
    {
      version: '5.1.0',
      date: '2026-04-02',
      title: 'Registry Edit + Pull Registry Dropdown + SSH Key Guide',
      changes: [
        { type: 'feature', text: 'Docker Registry edit — full edit modal pre-populated with existing data; was a stub before' },
        { type: 'feature', text: 'Registry test shows repo count — 0 repositories = red failure (not success)' },
        { type: 'feature', text: 'Pull Image registry dropdown — 7 presets (Docker Hub, GHCR, MCR, Quay, ECR Public, GCR, Custom) with prefix auto-fill' },
        { type: 'feature', text: 'SSH Key authentication guide on Hosts page — 3-step guide (keygen → ssh-copy-id → paste) per Linux distro' },
        { type: 'improvement', text: 'Comparison matrix updated with Rancher, Coolify, Yacht, Portainer Business parity data' },
      ],
    },
    {
      version: '5.0.5',
      date: '2026-03-31',
      title: 'Template Configurator + Euro-Office Templates',
      changes: [
        { type: 'feature', text: 'Dynamic Template Configurator — auto-detects configurable fields, smart forms (passwords, ports, toggles), live YAML preview' },
        { type: 'feature', text: 'Password generator with length slider (8-256 chars), strength indicator, weak default warnings' },
        { type: 'feature', text: '3 Euro-Office templates — Document Server, Euro-Office + Nextcloud, Dev Stack comparison' },
        { type: 'feature', text: 'Cost Optimizer — Recommendations and Cost Breakdown on separate tabs' },
        { type: 'feature', text: '3-button template UX: View (eye), Configure (sliders), Deploy (rocket)' },
        { type: 'feature', text: 'Podman compatibility — configurable socket path, documented setup' },
        { type: 'fix', text: 'Container filter no longer persists as ghost filter after navigation' },
        { type: 'fix', text: 'MFA login: session cookie no longer set before TOTP verification' },
        { type: 'fix', text: 'CSP: eliminated unsafe-inline from scriptSrc (67 inline handlers converted)' },
        { type: 'security', text: 'API key permissions enforced in auth middleware (read-only keys blocked from mutations)' },
        { type: 'security', text: 'Rate limiting on public password reset endpoints' },
        { type: 'improvement', text: '33 built-in templates, 384 tests, all audit findings resolved' },
      ],
    },
    {
      version: '5.0.0',
      date: '2026-03-29',
      title: 'Enterprise Security Hardening',
      changes: [
        { type: 'security', text: 'Enterprise Security Mode — SECURITY_MODE=strict flag toggles all hardening (cookie-only auth, forced HTTPS, 8h sessions, password expiry)' },
        { type: 'security', text: 'TOTP/MFA — two-factor authentication with zero dependencies (RFC 6238), encrypted secrets, 10 recovery codes' },
        { type: 'security', text: 'Immutable hash-chained audit log — SHA-256 chain, tamper detection, JSON/CSV/Syslog export' },
        { type: 'security', text: 'Security event alerting — 5 default rules (brute force, admin created, MFA disabled), threshold detection, 7 notification channels' },
        { type: 'feature', text: '14 developer tools — Password Generator, Hash Generator, IP Calculator, JSON Formatter, Regex Tester, Text Diff, and more' },
        { type: 'feature', text: 'HTML ↔ Markdown converter tools with live preview' },
        { type: 'feature', text: 'Klingon pIqaD font integration with full easter egg experience' },
        { type: 'fix', text: 'Dependency Map layout — containers no longer overlap (improved force simulation)' },
        { type: 'fix', text: 'Port Reference expanded to 57 ports (Docker, K8s, MQTT, RDP, etc.)' },
        { type: 'improvement', text: 'External audit findings addressed — 6 security tradeoffs fully documented, deployment recommendations table' },
        { type: 'improvement', text: '384 tests across 29 test files (100% passing)' },
      ],
    },
    {
      version: '4.2.0',
      date: '2026-03-28',
      title: '20 New Features — Full Platform Upgrade',
      changes: [
        { type: 'feature', text: 'Image pull progress — real-time streaming per-layer progress bars via SSE' },
        { type: 'feature', text: 'Resource limits editor — visual sliders with presets (256MB/512MB/1GB/2GB, 0.5/1/2/4 CPU)' },
        { type: 'feature', text: 'Bulk container actions — checkboxes + floating action bar for batch start/stop/restart/remove' },
        { type: 'feature', text: 'Theme & language sync per user — saved server-side, synced across devices' },
        { type: 'feature', text: 'Container file browser — navigate, view, download files inside running containers' },
        { type: 'feature', text: 'Docker Compose editor — edit, validate, save & deploy compose configs inline' },
        { type: 'feature', text: 'Scheduled actions — cron-based automation with presets, history, run-now, enable/disable' },
        { type: 'feature', text: 'Container diff — see filesystem changes vs base image with color-coded entries' },
        { type: 'feature', text: 'Container rollback — one-click revert to previous image, with version history' },
        { type: 'feature', text: 'Notifications center — dedicated page with filters, pagination, bulk actions' },
        { type: 'feature', text: 'Dashboard customizable — toggle widget visibility, order saved to server' },
        { type: 'feature', text: 'Stacks page — unified Compose + Git stacks management' },
        { type: 'feature', text: 'Container groups — user-defined grouping with colors, beyond compose projects' },
        { type: 'feature', text: 'API Playground — browse and test all API endpoints from the UI with response viewer' },
        { type: 'feature', text: 'AI Container Doctor — diagnostics + log pattern matching + AI prompt generator' },
        { type: 'feature', text: 'Cost Optimizer — per-container cost breakdown, idle detection, savings recommendations' },
        { type: 'feature', text: 'Dependency Map — interactive canvas graph showing container relationships' },
        { type: 'feature', text: 'Deployment Pipelines — staged pull → scan → swap → verify → notify with history' },
        { type: 'feature', text: 'Mobile responsive — full UI on phone/tablet with 360px-768px breakpoints' },
        { type: 'improvement', text: '5 new DB migrations (024-028), 6 new pages, 3 new backend services' },
      ],
    },
    {
      version: '4.1.0',
      date: '2026-03-28',
      title: 'Grype Scanner, Custom Templates, UX Polish',
      changes: [
        { type: 'feature', text: 'Grype vulnerability scanner — third scanner option alongside Trivy and Docker Scout (Anchore open-source)' },
        { type: 'feature', text: 'Custom templates — add, edit, delete your own app templates (System > Templates)' },
        { type: 'feature', text: 'Built-in template overrides — modify default templates with modification tracking (who, when)' },
        { type: 'feature', text: 'Template preview — view docker-compose.yml before deploying, with Copy and Deploy buttons' },
        { type: 'feature', text: 'Container health score dot — color-coded indicator in list view (green/yellow/orange/red)' },
        { type: 'feature', text: 'Container summary bar — total, running, stopped, needs attention counts with clickable filters' },
        { type: 'feature', text: 'Host info bar on dashboard — hostname, CPUs, RAM, Docker version, storage driver, uptime' },
        { type: 'feature', text: 'Container detail tabs: Labels (grouped), Mounts, Network with port bindings' },
        { type: 'security', text: 'Unified password policy — validatePassword() enforced on all 4 password flows' },
        { type: 'fix', text: 'Export Container Configuration dialog no longer closes immediately' },
        { type: 'fix', text: 'System > Templates tab now loads correctly (duplicate API method removed)' },
        { type: 'fix', text: 'Container list summary bar spans full width in 2-column layout' },
        { type: 'fix', text: 'Dockerfile healthcheck uses configurable APP_PORT' },
        { type: 'improvement', text: 'Caddyfile converted to generic template with setup instructions' },
        { type: 'improvement', text: 'About page with GitHub link and author info' },
        { type: 'improvement', text: 'README and docs consistency fixes (template count, retention days, badges)' },
      ],
    },
    {
      version: '4.0.0',
      date: '2026-03-28',
      title: 'Complete Docker Management Platform',
      changes: [
        { type: 'feature', text: 'Insights page — executive dashboard with health scores, recommendations, stale images, system footprint' },
        { type: 'feature', text: 'Compare page — interactive 60-feature matrix vs Portainer/Dockge/Dockhand with search' },
        { type: 'feature', text: 'Templates browser — 30 curated apps with search, filter, one-click deploy (System > Templates)' },
        { type: 'feature', text: 'Workflows manager — create/manage IF-THEN automation rules (Settings > Workflows)' },
        { type: 'feature', text: 'Password reset dialog — admin resets passwords directly, auto-logout on own password change' },
        { type: 'feature', text: 'Container rename, Safe Update (Trivy scan before swap), Diagnose (8-step wizard)' },
        { type: 'feature', text: 'Clickable dashboard charts — click bar → navigate to container detail' },
        { type: 'feature', text: 'Live container count badge in sidebar (running/total via WebSocket)' },
        { type: 'feature', text: 'Keyboard shortcuts — ? help, g+key vim-style navigation, Ctrl+K command palette' },
        { type: 'feature', text: 'Professional error boundary — catches all errors with crash recovery overlay' },
        { type: 'feature', text: 'System overview API (/api/overview), API docs (/api/docs), audit CSV export' },
        { type: 'feature', text: 'Daily auto-backup (cron 02:00, keeps 7 days), database backup button' },
        { type: 'feature', text: 'Dark mode toggle on login page, OS theme auto-detection' },
        { type: 'feature', text: 'Connection status indicator in sidebar footer' },
        { type: 'fix', text: 'Login error message now shows on wrong password (was silently failing)' },
        { type: 'fix', text: 'Password reset uses bcrypt hash (was saving unhashed)' },
        { type: 'fix', text: 'APP_SECRET validation false positive fixed' },
        { type: 'security', text: '104 tests (100% passing), production readiness 9.2/10' },
        { type: 'security', text: 'Strong APP_SECRET + ENCRYPTION_KEY enforced on production' },
        { type: 'improvement', text: 'SECURITY.md, CHANGELOG.md, CONTRIBUTING.md fully updated' },
        { type: 'improvement', text: 'GitHub release, discussions, issue templates, 12 topics' },
      ],
    },
    {
      version: '3.8.0',
      date: '2026-03-27',
      title: 'Tech Debt Payoff — Security Hardening & Code Quality',
      changes: [
        { type: 'security', text: 'Input validation middleware — validateId, validateBody, sanitizeBody with prototype pollution protection' },
        { type: 'security', text: 'Git deploy/push rate limiting — max 5 operations per minute per IP' },
        { type: 'security', text: 'Enhanced central error handler — sanitizes file paths and credentials from error messages' },
        { type: 'security', text: '5xx errors no longer leak internal details to clients' },
        { type: 'security', text: 'SSH key cleanup on startup — removes stale keys older than 24h' },
        { type: 'fix', text: 'Unguarded JSON.parse replaced with safe tryParseJson across all routes' },
        { type: 'fix', text: 'console.log in database migrations replaced with structured logger' },
        { type: 'improvement', text: 'New utility functions: sanitizeShellArg, safeParseInt, safeJsonParse' },
        { type: 'improvement', text: 'Dead code removed from migration service and container routes' },
      ],
    },
    {
      version: '3.7.0',
      date: '2026-03-27',
      title: 'Event Notifications, Global Search, Dependency Graph',
      changes: [
        { type: 'feature', text: 'Event-Driven Notifications — container crash, OOM kill, health check failure automatically sent to Discord/Slack/Telegram' },
        { type: 'feature', text: 'Smart event filtering — only important events (die, oom, kill, unhealthy) trigger notifications, with 1-min cooldown' },
        { type: 'feature', text: 'Event-specific messages — exit code 137 explains OOM, exit code 1 suggests checking logs' },
        { type: 'feature', text: 'Workflow evaluation on events — IF-THEN rules evaluated on container crash/unhealthy/restart' },
        { type: 'feature', text: 'Global Search API — search across containers, images, volumes, networks, Git stacks, audit log' },
        { type: 'feature', text: 'Search returns up to 30 results with type icons, links, and detail previews' },
        { type: 'feature', text: 'Container Dependency Graph — network-based relationship mapping between containers' },
        { type: 'feature', text: 'Dependency graph shows stack groupings, network edges, and per-container ports' },
        { type: 'improvement', text: 'Event notifier hooks into existing Docker event stream (zero overhead)' },
      ],
    },
    {
      version: '3.6.0',
      date: '2026-03-27',
      title: 'Stack Export/Import — Portable Infrastructure Bundles',
      changes: [
        { type: 'feature', text: 'Stack Export — export entire compose stack as a portable JSON bundle (config, env, volumes, ports, labels)' },
        { type: 'feature', text: 'Container Export — export single container config as a bundle' },
        { type: 'feature', text: 'Stack Import — upload a bundle and deploy on any host with one click' },
        { type: 'feature', text: 'Import Preview — validate bundle contents before importing (images, volumes, ports, env count)' },
        { type: 'feature', text: 'Generate Compose — auto-generate docker-compose.yml from any bundle' },
        { type: 'feature', text: 'Download bundle as .json file for sharing/backup' },
        { type: 'feature', text: 'Auto-pull images on import — no need to pre-pull' },
        { type: 'feature', text: 'Name conflict resolution — auto-renames on import if container exists' },
        { type: 'feature', text: 'Import labels — imported containers tagged with source info and timestamp' },
        { type: 'feature', text: 'Volume auto-creation on import' },
        { type: 'feature', text: 'Optional name prefix for imported containers' },
        { type: 'improvement', text: 'Compose internal labels stripped from export (clean bundles)' },
        { type: 'security', text: 'Admin-only import with full audit logging' },
      ],
    },
    {
      version: '3.5.0',
      date: '2026-03-27',
      title: 'Cross-Host Migration with Zero-Downtime',
      changes: [
        { type: 'feature', text: 'Cross-host container migration — move containers between Docker hosts with full config preservation' },
        { type: 'feature', text: 'Zero-downtime migration — destination starts before source stops, verified healthy before cutover' },
        { type: 'feature', text: 'Stack migration — migrate all containers in a compose stack at once' },
        { type: 'feature', text: 'Migration preview (dry run) — check for name conflicts, missing bind mounts, image availability before migrating' },
        { type: 'feature', text: 'Auto-pull images on destination — no need to pre-pull, migration handles it' },
        { type: 'feature', text: 'Name conflict resolution — auto-renames if container name exists on destination' },
        { type: 'feature', text: 'Migration labels — migrated containers tagged with source host, timestamp, original name' },
        { type: 'feature', text: 'Host bind mount warnings — flags paths that may not exist on destination' },
        { type: 'feature', text: 'Health check verification — waits up to 30s for healthy status on destination before stopping source' },
        { type: 'security', text: 'Admin-only operation with full audit logging' },
        { type: 'improvement', text: 'Step-by-step progress reporting (inspect → pull → create → start → verify → stop source)' },
      ],
    },
    {
      version: '3.4.0',
      date: '2026-03-27',
      title: 'Workflow Automation, Dashboard Prefs, Complete README',
      changes: [
        { type: 'feature', text: 'Workflow Automation — IF-THEN rules: CPU high → restart, container crash → notify, unhealthy → alert, crash loop → stop' },
        { type: 'feature', text: '5 workflow templates: auto-restart on crash, notify on high CPU/memory, stop on crash loop, alert on unhealthy' },
        { type: 'feature', text: 'Workflow actions: notify (all channels), restart, stop, webhook call' },
        { type: 'feature', text: 'Cooldown system — prevents rule from triggering repeatedly' },
        { type: 'feature', text: 'Dashboard preferences — save widget order and hidden widgets per user' },
        { type: 'improvement', text: 'README completely rewritten with all v2-v3 features (60+ features documented)' },
        { type: 'improvement', text: 'New sections: Git Integration, Developer Tools, Monitoring & Intelligence' },
      ],
    },
    {
      version: '3.3.0',
      date: '2026-03-27',
      title: 'Mobile UI, Resource Recommendations, Competitive Positioning',
      changes: [
        { type: 'feature', text: 'Mobile-Responsive UI — hamburger menu, touch-friendly buttons (40px min), scrollable tables, overlay sidebar' },
        { type: 'feature', text: 'iOS zoom prevention — form inputs set to 16px on mobile' },
        { type: 'feature', text: 'Resource Recommendations — smart analysis of 24h stats with actionable advice' },
        { type: 'feature', text: 'Detects: over-provisioned memory, memory pressure, no memory limit, high CPU, idle containers' },
        { type: 'feature', text: 'Comparison API — /api/compare returns feature matrix vs Portainer, Dockge, Dockhand (29 features)' },
        { type: 'feature', text: 'Exclusive feature count — shows how many features only Docker Dash has' },
        { type: 'improvement', text: 'Small phone (480px) optimizations: compact headers, stacked card layouts' },
        { type: 'improvement', text: 'Sidebar auto-closes on navigation (mobile)' },
      ],
    },
    {
      version: '3.2.0',
      date: '2026-03-27',
      title: 'Community & Growth — Templates, Log Search, Watchtower Migration',
      changes: [
        { type: 'feature', text: 'Enhanced Log Search — regex pattern matching, log level filtering (ERROR/WARN/INFO/DEBUG)' },
        { type: 'feature', text: 'Log statistics — error/warning count summary in log response' },
        { type: 'feature', text: 'App Template Marketplace — 20 curated one-click templates (Nginx, PostgreSQL, Redis, Grafana, Traefik, Nextcloud, Gitea, n8n, Vaultwarden, Pi-hole, and more)' },
        { type: 'feature', text: 'Template categories: Web Server, Database, Monitoring, Reverse Proxy, Cloud Storage, Development, Automation, Security, IoT, CMS' },
        { type: 'feature', text: 'Template search and category filter' },
        { type: 'feature', text: 'Watchtower Detection — auto-detect running Watchtower containers' },
        { type: 'feature', text: 'Watchtower migration advisory — step-by-step guide to switch to Docker Dash native safe-pull updates' },
        { type: 'improvement', text: 'Log download preserves search/filter results' },
      ],
    },
    {
      version: '3.1.0',
      date: '2026-03-27',
      title: 'Automation & Status — Maintenance Windows, Smart Restart, Status Page',
      changes: [
        { type: 'feature', text: 'Scheduled Maintenance Windows — define cron schedule, target containers/stacks, actions (pull/scan/update)' },
        { type: 'feature', text: 'Maintenance CRUD API — create, update, enable/disable, delete maintenance windows' },
        { type: 'feature', text: 'Smart Restart with Backoff — exponential backoff (5s→15s→45s→120s) based on restart frequency' },
        { type: 'feature', text: 'Crash-loop detection — if >10 restarts in 1 hour, suggests rollback instead of restart' },
        { type: 'feature', text: 'Public Status Page — unauthenticated /api/status-page/public endpoint' },
        { type: 'feature', text: 'Status page shows selected containers as services with operational/degraded/down/maintenance status' },
        { type: 'feature', text: 'Overall system status: operational / degraded / major_outage' },
        { type: 'feature', text: 'Status page admin — enable/disable, custom title, add/remove containers' },
        { type: 'security', text: 'Status page disabled by default — must be explicitly enabled by admin' },
        { type: 'improvement', text: 'Block-on-critical option for maintenance windows (skip update if vulns found)' },
      ],
    },
    {
      version: '3.0.0',
      date: '2026-03-27',
      title: 'Safe Operations — Deploy Previews, Safe-Pull, Troubleshooting',
      changes: [
        { type: 'feature', text: 'Deploy Preview — check if a container image has updates available without pulling (digest comparison)' },
        { type: 'feature', text: 'Preview shows current image digest, creation date, size, port bindings, env count, restart policy' },
        { type: 'feature', text: 'Safe-Pull Container Update — pull new image, scan with Trivy for critical vulnerabilities, only swap if scan passes' },
        { type: 'feature', text: 'Update blocked notification — if critical vulns found, update is blocked with detailed scan summary' },
        { type: 'feature', text: 'Guided Troubleshooting Wizard — 8-step diagnostic for any container' },
        { type: 'feature', text: 'Diagnose checks: state, health check, logs, ports, volumes, resources, restart policy, image age' },
        { type: 'feature', text: 'Overall health assessment: critical/warning/healthy with actionable suggestions per step' },
        { type: 'feature', text: 'Error pattern detection in logs (error, exception, fatal, panic, traceback)' },
        { type: 'feature', text: 'Missing bind mount detection — flags paths that don\'t exist on the host' },
        { type: 'security', text: 'Safe-pull prevents deploying images with critical vulnerabilities' },
        { type: 'improvement', text: 'Three new API endpoints: deploy-preview, safe-update, diagnose' },
      ],
    },
    {
      version: '2.10.0',
      date: '2026-03-27',
      title: 'Image Intelligence & Audit Analytics',
      changes: [
        { type: 'feature', text: 'Image Freshness Dashboard — freshness score (0-100) based on age + vulnerability count' },
        { type: 'feature', text: 'Images sorted by freshness (stalest first) with age in days, size, and last scan results' },
        { type: 'feature', text: 'Audit Log Analytics — top users, top actions, most actioned targets, activity heatmap' },
        { type: 'feature', text: 'Daily and hourly activity charts for audit trail visualization' },
        { type: 'improvement', text: 'New API endpoints: /images/freshness, /audit/analytics' },
      ],
    },
    {
      version: '2.9.0',
      date: '2026-03-27',
      title: 'Smart Monitoring — Uptime Reports, Trends, Cost Estimation',
      changes: [
        { type: 'feature', text: 'Container Uptime Report — uptime %, restart count, hours tracked, first/last seen for every container' },
        { type: 'feature', text: 'Resource Usage Trends — 7-day hourly averages with linear regression trend analysis' },
        { type: 'feature', text: 'CPU/Memory Forecasting — 24h projection, trend direction (increasing/stable/decreasing)' },
        { type: 'feature', text: 'Memory exhaustion prediction — "will exceed limit in N hours" warning based on growth rate' },
        { type: 'feature', text: 'Per-Container Cost Estimation — input your VPS monthly cost, see breakdown by container (CPU + memory weighted)' },
        { type: 'improvement', text: 'Three new API endpoints: /stats/uptime, /stats/trends/:id, /stats/cost' },
      ],
    },
    {
      version: '2.8.0',
      date: '2026-03-27',
      title: 'Developer Tools — Run Converter, AI Diagnostics, Proxy Labels',
      changes: [
        { type: 'feature', text: 'docker run → Compose converter — paste any docker run command, get docker-compose YAML' },
        { type: 'feature', text: 'Supports: ports, volumes, env vars, labels, restart policy, network, hostname, entrypoint, command' },
        { type: 'feature', text: 'AI-Powered Log Analysis — generate diagnostic prompts from container logs + config for ChatGPT/Claude' },
        { type: 'feature', text: 'Includes container state, exit code meaning, restart policy, resource limits, and last N log lines' },
        { type: 'feature', text: 'Traefik v2 label generator — input domain + port, get ready-to-use router/service labels with TLS' },
        { type: 'feature', text: 'Caddy label generator — caddy-docker-proxy compatible labels' },
        { type: 'improvement', text: 'New "Tools" tab in System page — all developer utilities in one place' },
        { type: 'improvement', text: 'Copy-to-clipboard for all generated outputs' },
      ],
    },
    {
      version: '2.7.0',
      date: '2026-03-27',
      title: 'Notification Channels & SSO Authentication',
      changes: [
        { type: 'feature', text: 'Notification channels — Discord, Slack, Telegram, Ntfy, Gotify, Email (SMTP), Custom Webhook' },
        { type: 'feature', text: 'Channel management UI in Settings — add, test, delete notification channels' },
        { type: 'feature', text: 'Per-channel test notification — verify configuration with one click' },
        { type: 'feature', text: 'SSO header authentication — Authelia, Authentik, Caddy forward_auth, Traefik support' },
        { type: 'feature', text: 'Auto-create SSO users from X-Forwarded-User/X-Forwarded-Groups headers' },
        { type: 'feature', text: 'SSO group-to-role mapping — admin, operator, viewer roles from SSO groups' },
        { type: 'security', text: 'Channel credentials encrypted at rest (AES-256-GCM)' },
        { type: 'security', text: 'SSO disabled by default — requires ENABLE_SSO_HEADERS=true environment variable' },
        { type: 'improvement', text: 'Notification providers API — dynamic form fields for each provider type' },
      ],
    },
    {
      version: '2.6.0',
      date: '2026-03-27',
      title: 'Intelligence Foundations — Health Score, Status Insights, Footprint',
      changes: [
        { type: 'feature', text: 'Plain-English container status — exit codes (137=OOM, 143=SIGTERM, etc.) mapped to human-readable messages' },
        { type: 'feature', text: 'Container Health Score (0-100) — composite score from state, health checks, restarts, CPU/memory, image age, vulnerabilities' },
        { type: 'feature', text: 'Health score color coding and labels (Excellent/Good/Fair/Poor/Critical)' },
        { type: 'feature', text: 'Container status context — explains why a container is in its current state with actionable info' },
        { type: 'feature', text: 'Self-reporting resource footprint — /api/footprint shows Docker Dash memory, uptime, DB size, Node.js version' },
        { type: 'improvement', text: 'Utility functions for exit code interpretation reusable across all container views' },
      ],
    },
    {
      version: '2.5.0',
      date: '2026-03-27',
      title: 'Push to Git & Custom TLS Certificates (Phase 4)',
      changes: [
        { type: 'feature', text: 'Push changes back to Git — edit compose files in Docker Dash, commit and push to the source repository' },
        { type: 'feature', text: 'Remote status check — see if remote has newer commits before pushing (conflict detection)' },
        { type: 'feature', text: 'Force push with lease — safely overwrite remote when conflicts are detected' },
        { type: 'feature', text: 'Compose editor dialog — edit compose YAML with commit message input, accessible from stack detail' },
        { type: 'feature', text: 'Custom CA certificate support — provide PEM certificates for self-hosted Git servers (alternative to skip TLS)' },
        { type: 'security', text: 'CA cert temp files cleaned up on stack deletion' },
        { type: 'improvement', text: 'Git push audit logging — every push recorded in audit trail with commit hash' },
      ],
    },
    {
      version: '2.4.0',
      date: '2026-03-27',
      title: 'Multi-File Compose & Env Var Management (Phase 4)',
      changes: [
        { type: 'feature', text: 'Multi-file compose support — specify multiple YAML files (docker compose -f file1.yml -f file2.yml)' },
        { type: 'feature', text: 'Environment variable override management — per-stack overrides with sensitive value encryption' },
        { type: 'feature', text: 'Import .env file — paste .env content and mark sensitive keys, auto-parsed and stored' },
        { type: 'feature', text: 'Sensitive env vars — AES-256-GCM encrypted at rest, masked in API responses' },
        { type: 'improvement', text: 'Compose files validated at deploy time — all files must exist in the repo' },
        { type: 'improvement', text: 'Env var precedence: DB overrides > repo .env > compose environment section' },
      ],
    },
    {
      version: '2.3.0',
      date: '2026-03-27',
      title: 'Git Auto-Deploy, Diff View & Rollback (Phase 2+3)',
      changes: [
        { type: 'feature', text: 'Webhook receiver — GitHub, GitLab, Gitea, Bitbucket push events trigger automatic deploys' },
        { type: 'feature', text: 'Webhook signature validation — HMAC-SHA256 for GitHub/Gitea/Bitbucket, token header for GitLab' },
        { type: 'feature', text: 'Polling auto-update — configurable interval checks for new commits and auto-deploys' },
        { type: 'feature', text: 'Deployment history — full audit trail of every deployment with commit, trigger, status, duration' },
        { type: 'feature', text: 'Diff view — see exactly what changed between deployed and latest commit before redeploying' },
        { type: 'feature', text: 'Rollback — one-click revert to any previous successful deployment' },
        { type: 'feature', text: 'Auto-deploy configuration UI — webhook URL generation, provider selection, polling config' },
        { type: 'feature', text: 'Deploy-on-push toggle — optionally detect changes but only notify (no auto-deploy)' },
        { type: 'improvement', text: 'Enhanced stack detail view — dual-card layout with auto-deploy status, deployment history table' },
        { type: 'improvement', text: 'Deployment count and duration tracking on each stack' },
        { type: 'improvement', text: 'WebSocket real-time events for deploy start/success/failure' },
        { type: 'security', text: 'Timing-safe signature comparison to prevent timing attacks on webhook validation' },
        { type: 'security', text: 'Separate rate limiter for webhook endpoint (30 req/min per IP)' },
      ],
    },
    {
      version: '2.2.0',
      date: '2026-03-27',
      title: 'Git Repository Integration (Phase 1)',
      changes: [
        { type: 'feature', text: 'Deploy Docker Compose stacks directly from Git repositories — clone, deploy, and manage from the UI' },
        { type: 'feature', text: 'Git Credentials Manager — save and reuse tokens, passwords, and SSH keys (AES-256-GCM encrypted at rest)' },
        { type: 'feature', text: 'Test Connection — validate Git repo access and auto-populate branches before deploying' },
        { type: 'feature', text: 'Pull & Redeploy — one-click sync from Git remote with force reset option' },
        { type: 'feature', text: 'Check for Updates — compare local HEAD vs remote without deploying, see new commits' },
        { type: 'feature', text: 'Git Stack detail view — current commit, deploy status, error messages, repo info' },
        { type: 'feature', text: 'New sidebar navigation — dedicated Git Stacks page' },
        { type: 'feature', text: 'Git Credentials tab in Settings — create, edit, delete credentials with usage tracking' },
        { type: 'feature', text: 'Branch selection and compose file path configuration per stack' },
        { type: 'feature', text: 'Environment variable overrides — inject env vars without editing the repo' },
        { type: 'security', text: 'Git URL validation — prevents command injection via shell metacharacters' },
        { type: 'security', text: 'Compose path validation — prevents path traversal attacks' },
        { type: 'security', text: 'Error message sanitization — removes credentials from Git error output' },
        { type: 'security', text: 'SSH key handling — temp files with 0600 permissions, auto-cleanup on stack delete' },
        { type: 'improvement', text: 'Dockerfile updated — git + openssh-client added to Alpine image (~20MB)' },
        { type: 'improvement', text: 'Audit logging for all Git operations (credential CRUD, stack CRUD, deploy, check)' },
        { type: 'improvement', text: 'WebSocket broadcast for deploy status changes (real-time UI updates)' },
        { type: 'improvement', text: 'i18n — Git Stacks translations added for English, Romanian, German' },
      ],
    },
    {
      version: '2.1.0',
      date: '2026-03-26',
      title: 'i18n Modular System & Security Hardening',
      changes: [
        { type: 'feature', text: 'Modular i18n system — translations split into separate files per language (i18n/en.js, i18n/ro.js)' },
        { type: 'feature', text: 'Language plugin system — add a new language by dropping a single .js file + one script tag' },
        { type: 'feature', text: 'Translation template — TEMPLATE.js with all ~900 keys ready to translate' },
        { type: 'feature', text: 'Dynamic language selector — cycles through all registered languages (not hardcoded EN/RO)' },
        { type: 'feature', text: 'Initial Security Setup wizard — forces password change on first login with default admin' },
        { type: 'feature', text: 'Password policy — minimum 8 characters, at least 1 number, blocks common passwords' },
        { type: 'feature', text: 'Security banner — warns if default admin account is still active' },
        { type: 'feature', text: 'Optional personal admin creation during setup wizard' },
        { type: 'security', text: 'Bearer token fallback — authentication works when browser blocks cookies (Edge Tracking Prevention, HTTP on public IPs)' },
        { type: 'security', text: 'Cookie sameSite changed from strict to lax for HTTP compatibility' },
        { type: 'security', text: 'Session token returned in login response body (not just cookie) for non-cookie auth' },
        { type: 'fix', text: 'Setup wizard shows current username and asks for current password when session is restored' },
        { type: 'fix', text: 'Setup complete flag saved before password change (which invalidates session)' },
        { type: 'improvement', text: 'WebSocket auth fallback via query parameter token' },
        { type: 'improvement', text: 'i18n README with full instructions for contributors' },
      ],
    },
    {
      version: '2.0.1',
      date: '2026-03-26',
      title: 'Open Source Ready & Polish',
      changes: [
        { type: 'feature', text: 'About page — view and edit open-source files (README, LICENSE, CONTRIBUTING, .env.example, .gitignore) directly from the UI' },
        { type: 'feature', text: "What's New page — changelog with version history (this page)" },
        { type: 'fix', text: 'Security page now respects selected host — scan history filtered by host_id' },
        { type: 'fix', text: 'Edit Host dialog now loads full SSH config (host, port, username, docker socket) from server' },
        { type: 'fix', text: 'Edit Host dialog now includes Test Connection button (was missing)' },
        { type: 'fix', text: 'SSH tunnel "socket hang up" — added socat/nc/streamlocal fallback chain' },
        { type: 'improvement', text: 'TCP+TLS guide — full step-by-step TLS certificate generation instructions' },
        { type: 'improvement', text: 'SSH Tunnel guide — socat install commands for 7 Linux distributions' },
        { type: 'improvement', text: 'Connection type cards reorganized in 2x2 grid layout' },
        { type: 'improvement', text: 'Dockerfile updated to include open-source files in production image' },
        { type: 'improvement', text: '.dockerignore fixed to allow README.md, LICENSE, CONTRIBUTING.md, .gitignore' },
      ],
    },
    {
      version: '2.0.0',
      date: '2026-03-26',
      title: 'Multi-Host Docker Management',
      changes: [
        { type: 'feature', text: 'Multi-host support — manage multiple Docker hosts from a single instance' },
        { type: 'feature', text: 'TCP + TLS connections — connect to remote Docker hosts over the network with mutual TLS' },
        { type: 'feature', text: 'SSH Tunnel connections — secure tunnel via ssh2 library with auto-reconnect' },
        { type: 'feature', text: 'Docker Desktop support — connect via TCP port 2375' },
        { type: 'feature', text: 'Host management page — add, edit, delete, test connection, view Docker info' },
        { type: 'feature', text: 'Host selector dropdown in sidebar — switch between hosts instantly' },
        { type: 'feature', text: 'Per-host stats collection — independent collectors with failure isolation' },
        { type: 'feature', text: 'Per-host event streams — Docker events monitored per host' },
        { type: 'feature', text: 'Host health checks — periodic connectivity monitoring (60s interval)' },
        { type: 'feature', text: 'Connection guide — detailed setup instructions for each connection type' },
        { type: 'improvement', text: 'All API endpoints now accept hostId parameter for multi-host context' },
        { type: 'improvement', text: 'WebSocket exec and log streams support hostId' },
        { type: 'improvement', text: 'Stats error logging rate-limited to 1 per 5 minutes per host' },
        { type: 'improvement', text: 'Event stream reconnect with exponential backoff' },
      ],
    },
    {
      version: '1.6.0',
      date: '2026-03-24',
      title: 'Security & Vulnerability Scanning',
      changes: [
        { type: 'feature', text: 'Security page — dedicated vulnerability management dashboard' },
        { type: 'feature', text: 'Trivy scanner integration — automatic vulnerability detection' },
        { type: 'feature', text: 'Docker Scout integration — SARIF format parsing with Docker Hub auth' },
        { type: 'feature', text: 'Scan history — persistent storage with search, grouping, and bulk delete' },
        { type: 'feature', text: 'AI-assisted remediation — generated prompts for fixing vulnerabilities' },
        { type: 'feature', text: 'Smart vulnerability classification — npm vs OS vs third-party binary' },
        { type: 'security', text: 'npm overrides for 7 CVEs: cross-spawn, glob, minimatch, tar, brace-expansion, diff' },
        { type: 'security', text: 'Alpine package upgrades in Dockerfile for OS-level CVEs' },
        { type: 'fix', text: 'Docker Scout --format json replaced with --format sarif (json was invalid)' },
        { type: 'fix', text: 'Scout authentication persisted to /data/.docker/ (survives container restart)' },
        { type: 'fix', text: 'Clipboard API fallback for HTTP contexts using document.execCommand' },
        { type: 'fix', text: 'CSP scriptSrcAttr added for inline event handlers' },
      ],
    },
    {
      version: '1.5.0',
      date: '2026-03-22',
      title: 'Feature Parity with Portainer',
      changes: [
        { type: 'feature', text: 'Network topology — interactive canvas with drag, zoom, pan, hover highlighting' },
        { type: 'feature', text: 'Container terminal — xterm.js with shell selection and resize' },
        { type: 'feature', text: 'Live log streaming — WebSocket-based real-time container log follow' },
        { type: 'feature', text: 'Dashboard live graphs — CPU/memory time-series charts (rolling 60 points)' },
        { type: 'feature', text: 'Compose/Stacks — list, view YAML, edit, deploy with environment variables' },
        { type: 'feature', text: 'Container creation wizard — from image config with port/volume/env mapping' },
        { type: 'feature', text: 'Registry management — Docker Hub and generic v2 registry support' },
        { type: 'feature', text: 'Image build — stream build output via SSE' },
        { type: 'feature', text: 'Container clone/duplicate and update/recreate' },
        { type: 'feature', text: 'Container export (docker-compose.yml, docker run, JSON)' },
        { type: 'feature', text: 'Quick container actions menu' },
        { type: 'feature', text: 'WebSocket hardening — heartbeat, rate limiting, cleanup' },
        { type: 'improvement', text: 'Container size displayed in detail header' },
        { type: 'improvement', text: 'Image/volume footers with count and total size' },
      ],
    },
    {
      version: '1.1.0',
      date: '2026-03-20',
      title: 'Performance & Stability',
      changes: [
        { type: 'fix', text: 'Stats pipeline O(n²) query — changed to INSERT OR IGNORE with UNIQUE indexes' },
        { type: 'fix', text: 'docker_events table bloat (7GB) — added cleanup + VACUUM, reduced to 307MB' },
        { type: 'fix', text: 'CPU usage dropped from 59% to <2%, health check from 28s to 3ms' },
        { type: 'feature', text: 'Automatic log cleanup — data older than 7 days purged hourly' },
        { type: 'feature', text: 'Database tab in System page — DB info, table sizes, manual cleanup/vacuum' },
        { type: 'improvement', text: 'Stats aggregation: raw → 1min → 1hour with configurable retention' },
      ],
    },
    {
      version: '1.0.0',
      date: '2026-03-18',
      title: 'Initial Release',
      changes: [
        { type: 'feature', text: 'Container management — list, start, stop, restart, remove with bulk actions' },
        { type: 'feature', text: 'Image management — list, pull, remove with size display' },
        { type: 'feature', text: 'Volume and network management' },
        { type: 'feature', text: 'Real-time stats collection (10s interval) with SQLite storage' },
        { type: 'feature', text: 'Alert system — CPU/memory threshold rules with email/webhook notifications' },
        { type: 'feature', text: 'User management — admin, operator, viewer roles' },
        { type: 'feature', text: 'Audit log — all actions tracked' },
        { type: 'feature', text: 'Dark/light theme with system detection' },
        { type: 'feature', text: 'i18n — English and Romanian' },
        { type: 'feature', text: 'Firewall management (UFW)' },
        { type: 'feature', text: 'Command palette (Ctrl+K)' },
      ],
    },
  ],

  // ─── Unreleased changes ──────────────────────────
  // Contributors add their entry here instead of creating a numbered release.
  // The version number is assigned when the release is cut, so a contributor
  // cannot know it in advance. The release process moves these entries into a
  // new numbered release at the top of _releases.
  // Types: feature, fix, improvement, security, breaking
  _unreleased: [],

  // ─── Render ──────────────────────────────────────

  async render(container) {
    const current = this._releases[0]?.version || '?';

    container.innerHTML = `
      <div class="page-header">
        <h2><i class="fas fa-bullhorn"></i> What's New</h2>
        <span id="whatsnew-update-banner" style="display:none;margin:0 12px;flex:0 0 auto"></span>
        <div class="page-actions" style="margin-left:auto">
          <span class="badge badge-info" style="font-size:12px">v${Utils.escapeHtml(current)}</span>
          <a href="https://github.com/bogdanpricop/docker-dash" target="_blank" rel="noopener" class="btn btn-sm btn-secondary" style="display:inline-flex;align-items:center;gap:6px;text-decoration:none">
            <i class="fab fa-github"></i> GitHub
          </a>
        </div>
      </div>
      <div id="whatsnew-content">${this._renderReleases()}</div>
    `;

    // v7.3.5: render an inline "Update available" banner in the header when
    // a newer release exists on GitHub. Sized to fit on the same row as the
    // existing controls so the header height doesn't grow.
    this._renderUpdateBanner();
  },

  async _renderUpdateBanner() {
    const slot = document.getElementById('whatsnew-update-banner');
    if (!slot) return;
    let state = window.UpdateNotifier?._state;
    // If notifier hasn't run yet (rare, since app.js inits it on startup),
    // fetch on-demand so the banner doesn't stay empty.
    if (!state) {
      try { await window.UpdateNotifier?.init(); state = window.UpdateNotifier?._state; }
      catch { return; }
    }
    if (!state || !state.hasUpdate) return;
    slot.style.display = 'inline-flex';
    slot.style.alignItems = 'center';
    slot.style.gap = '6px';
    slot.style.padding = '4px 10px';
    slot.style.borderRadius = 'var(--radius-sm)';
    slot.style.background = 'rgba(56,139,253,0.12)';
    slot.style.color = 'var(--accent)';
    slot.style.fontSize = '12px';
    slot.style.fontWeight = '600';
    slot.style.cursor = 'pointer';
    slot.style.lineHeight = '1';
    slot.title = i18n.t('updates.badgeTooltip', { version: state.latest });
    slot.innerHTML = `<i class="fas fa-arrow-up" style="font-size:10px"></i> ${i18n.t('updates.modalTitle')}: ${Utils.escapeHtml(state.latest)}`;
    slot.addEventListener('click', () => window.UpdateNotifier?.openModal());
  },

  _renderReleases() {
    const typeIcons = {
      feature: { icon: 'fa-star', color: 'var(--accent)', label: 'New' },
      fix: { icon: 'fa-bug', color: 'var(--red)', label: 'Fix' },
      improvement: { icon: 'fa-arrow-up', color: 'var(--green)', label: 'Improved' },
      security: { icon: 'fa-shield-alt', color: 'var(--yellow)', label: 'Security' },
      breaking: { icon: 'fa-exclamation-triangle', color: 'var(--red)', label: 'Breaking' },
    };

    // Order: breaking, security, feature, improvement, fix
    const typeOrder = ['breaking', 'security', 'feature', 'improvement', 'fix'];

    const groupSections = (changes) => {
      const changesByType = {};
      for (const c of changes) {
        if (!changesByType[c.type]) changesByType[c.type] = [];
        changesByType[c.type].push(c.text);
      }
      return typeOrder
        .filter(t => changesByType[t]?.length)
        .map(t => {
          const info = typeIcons[t] || typeIcons.feature;
          return `
            <div style="margin-bottom:12px">
              <div style="font-size:12px;font-weight:600;margin-bottom:6px;color:${info.color}">
                <i class="fas ${info.icon}" style="width:16px"></i> ${info.label}
              </div>
              <ul style="margin:0;padding-left:24px;line-height:1.8">
                ${changesByType[t].map(text => `<li class="text-sm">${Utils.escapeHtml(text)}</li>`).join('')}
              </ul>
            </div>
          `;
        }).join('');
    };

    // Changes that are merged but not yet part of a numbered release. They
    // are shown above the releases so operators can see what is coming.
    const unreleased = this._unreleased?.length
      ? `
        <div class="card" style="margin-bottom:16px;border-style:dashed">
          <div class="card-header" style="display:flex;align-items:center;gap:10px">
            <h3 style="margin:0;display:flex;align-items:center;gap:8px">
              <span style="background:var(--surface2);color:var(--text);padding:2px 10px;border-radius:var(--radius-sm);font-family:var(--mono);font-size:14px">Unreleased</span>
              In development
            </h3>
            <span class="badge badge-info" style="font-size:10px;margin-left:auto">Not yet released</span>
          </div>
          <div class="card-body">${groupSections(this._unreleased)}</div>
        </div>
      `
      : '';

    const releases = this._releases.map((release, idx) => {
      const isLatest = idx === 0;
      const sections = groupSections(release.changes);

      return `
        <div class="card" style="margin-bottom:16px${isLatest ? ';border-color:var(--accent)' : ''}">
          <div class="card-header" style="display:flex;align-items:center;gap:10px">
            <h3 style="margin:0;display:flex;align-items:center;gap:8px">
              <span style="background:${isLatest ? 'var(--accent)' : 'var(--surface2)'};color:${isLatest ? '#fff' : 'var(--text)'};padding:2px 10px;border-radius:var(--radius-sm);font-family:var(--mono);font-size:14px">v${Utils.escapeHtml(release.version)}</span>
              ${Utils.escapeHtml(release.title)}
            </h3>
            <span class="text-sm text-muted" style="margin-left:auto">${Utils.escapeHtml(release.date)}</span>
            ${isLatest ? '<span class="badge badge-running" style="font-size:10px">Latest</span>' : ''}
          </div>
          <div class="card-body">${sections}</div>
        </div>
      `;
    }).join('');

    return unreleased + releases;
  },

  destroy() {},
};

window.WhatsNewPage = WhatsNewPage;
