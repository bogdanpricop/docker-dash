# SiteWatcher PR #33 qualification

Original contribution: [Nik Kurkov / @NikKurkov](https://github.com/NikKurkov),
[PR #33](https://github.com/bogdanpricop/docker-dash/pull/33), commit
`a5635d4687e3a43b97dfa9009ee688f9f40d8654`. Maintainer corrections are separate
commits; merge must preserve the original commit and author.

## Template and browser checks

- Replace YAML inheritance in the built-in recipe with explicit web/worker
  configuration. Also resolve bounded YAML merges in the API parser.
- Map healthchecks to Docker, validate dependency order before mutations,
  and gate the worker on actual web health with a two-minute maximum wait.
  Invalid graphs, failed probes and timeouts return actionable errors.
- Preserve the loopback bind when editing the host port. Use per-stack
  SiteWatcher data volumes, without renaming legacy template volumes.
- Add setup/access guidance before and after deployment, original-contributor
  attribution, source/documentation links and explicit image-risk acknowledgement.
- Real browser installation through System → Templates → Configure passed on
  Docker2 using a disposable Docker Dash database and a dedicated test stack.
  Custom port 18185 remained bound to 127.0.0.1. Both services started, the
  web healthcheck passed, and the guide used the chosen container name.
- Real interactive TTY owner setup, browser login, mobile guide layout and
  browser JavaScript error checks passed. Both services see the same owner;
  SQLite integrity, volume identity and owner login survive restart.
- Docker2's default Docker address pools are exhausted. The test used a
  pre-created, checked non-overlapping subnet. Existing networks were preserved;
  the API now explains safe remedies instead of only returning Docker's error.

## Security prerequisites and provenance

The initial CI runs were blocked by existing ws and Go findings. The release
updates ws to 8.23.2, glob to 14.0.9, minimatch to 11.0.12 and cross-spawn to
7.1.2. Jest's version and coverage remain intact. Lockfiles were generated with
the pinned npm 12.2.1; production/development npm audits are clean. The first
qualified CI run passed 5,955 tests, one intentionally skipped test, OSV's
production gate and the egress security/race/fuzz checks.

Supported Node 24.24.0 retains ABI 137 and includes OpenSSL 3.5.10. Alpine 3.24
package requirements independently enforce system OpenSSL 3.5.10-r0 or later.
The native smoke checks exercise SQLite, bcrypt, AES-GCM, signatures and real
verified TLS, including rejection of an invalid CA and mismatched hostname.

Go source builds use the pinned 1.27.5 Alpine 3.24 image. The four scanner/CLI
build modules use x/net 0.64.0 and its selected x/crypto 0.60.0 dependency set.
Existing upstream regression checks run before compilation. The reviewed
artifact ledger contains hashes of the actual binaries and provenance from
these builds; no vulnerability exceptions were added or gates relaxed.

Existing installations have newer CLI/scanner versions than the standard
repository build profile. Deployment qualification preserves those functional
versions, rebuilds their pinned upstream sources with the corrected toolchain,
and records their separate artifact evidence. Existing application fixes,
credentials, mounts, security settings and model services must remain intact.

## Third-party image limitations

See the [installation and image review](../features/sitewatcher.md). The newer
first-party SiteWatcher digest removes the original OpenSSL findings but still
has High/Unknown Debian package findings, including available glibc fixes.
The optional template is not labelled security-clean. UI and API require an
explicit risk acknowledgement. No SiteWatcher instance is automatically added
to production by deploying Docker Dash; validation data is disposable.

Production rollout is gated on final CI/image checks, retained consistent
database/image backups, configuration comparison and post-deployment checks.
Final deployment evidence and release results are retained on both hosts.


## Final policy reconciliation

The final public-image scan no longer reported any of the 18 historically
reviewed findings. Removed all obsolete x/crypto and system OpenSSL exceptions;
the policy now contains an empty exception list. The gate accepts that valid
zero-exception policy and still blocks every new High/Critical finding and
Trivy Unknown finding. Existing exact-match, expiry, duplicate and drift checks
remain covered by the policy regression tests. No scanner finding was hidden
or severity threshold relaxed.
