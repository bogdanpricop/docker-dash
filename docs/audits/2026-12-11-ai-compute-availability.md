# AI Compute connection availability

## Behavior

An offline device is an expected operational condition, not an internal server
error. AI Compute returns HTTP 503 with code AI_HOST_UNAVAILABLE and a bounded,
safe connection object: state, reason, guidance, check time, last recorded
failure time and last saved sample time. Retryable outages include Retry-After:
15. Authentication and SSH identity failures require attention in Hosts.
Raw exceptions, credentials and stack traces are not returned.

Unknown errors still reach the central error handler and retain its sanitized
500 response. Host selection, administrator access, SSH fingerprint checks and
the existing authentication circuit breaker remain enforced.

The page independently loads inventory, telemetry, catalog, resource history
and operation history. A failed inventory clearly marks the connection as
unavailable, connecting or needing attention. Any retained measurements and
workloads are explicitly described as outdated; live controls are disabled.
Model documentation, history and operation results remain accessible. The
15-second refresh restores controls after successful reconnection without
discarding other control restrictions. A metrics-only failure does not claim
that a successfully inspected Docker host is disconnected. Switching devices
discards the previous device's snapshots.

## Validation

- 112 targeted API, service, telemetry, connection-information and Docker tests.
- Browser scenarios cover initial offline load, an outage after successful
  loading, retained history/catalog, disabled actions, metrics-only failure,
  host changes, operation polling and recovery.
- ESLint and version-consistency checks.
- Production rollout additionally requires full CI, isolated startup checks,
  configuration/volume comparisons and real offline API/UI checks on both
  Docker2 and VPS. Deployment evidence is retained outside the public source
  tree; the offline DGX itself and its models are not changed.
