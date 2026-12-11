# SiteWatcher monitoring template

Original template contributed by [@NikKurkov](https://github.com/NikKurkov),
SiteWatcher's maintainer, in [PR #33](https://github.com/bogdanpricop/docker-dash/pull/33).

SiteWatcher is a separate application for website availability, response times,
TLS/domain expiry and status pages. Docker Dash installs its web and worker
services; configure monitored websites and alert channels inside SiteWatcher.
It does not replace Docker Dash container/security notifications.

## Install and create the owner

1. Select the intended Docker host, then System → App Templates → SiteWatcher.
2. Read **Setup guide**. Use **Configure** to review the pinned image and local
   HTTP port, or **Deploy** for defaults. Choose a unique stack name.
3. Deployment starts web, applies its healthcheck, and waits up to two minutes
   for it to become healthy before starting the worker. A failure identifies
   the dependency and any already-created containers; inspect their logs.
4. Open the web container's terminal in Containers and run `sitewatcher setup`.
   Enter the owner username/password interactively. Do not store them in YAML.
   Alternatively, on the Docker host with the default stack name:

   ```sh
   docker exec -it sitewatcher-web sitewatcher setup
   ```

5. Access `http://127.0.0.1:18080` on that host. For a remote server, create an
   SSH tunnel from your workstation (replace the user and hostname):

   ```sh
   ssh -N -L 18080:127.0.0.1:18080 user@docker-host
   ```

   Then open `http://127.0.0.1:18080` locally. Keep the port bound to loopback.

## HTTPS and daily use

For shared access configure a TLS reverse proxy, an explicit hostname in
`SITEWATCHER_WEB_ALLOWED_HOSTS`, and the HTTPS/trusted proxy options described
in the [upstream guide](https://github.com/NikKurkov/sitewatcher/blob/main/docs/usage.en.md).
Do not expose the HTTP port publicly or use wildcard allowed hosts. Proxy
containers must share a suitable private network; their loopback is not the
Docker host's loopback.

After signing in, add a website, select its checks, and configure its alert
channels. Check an actual successful and failed probe before relying on alerts.
Docker Dash notifications and SiteWatcher notifications are configured separately.

Each Docker Dash SiteWatcher installation uses `<stack>_sitewatcher-data`, shared
only by its own web and worker containers. Keep the same stack/volume names on
upgrades. Back up this SQLite data before replacing images. Standalone Compose
exports use Compose's normal project volume namespace.

If Docker reports exhausted address pools, do not prune networks in use.
Configure the host's available `default-address-pools`, or have its administrator
pre-create `<stack>_default` with a subnet checked against existing Docker
networks, host routes and LAN/VPN networks. Docker Dash reuses this network.
Choosing a subnet without that check can break connectivity.

The recipe pins a first-party multi-architecture image by digest. Pinning makes
the artifact reproducible; it is not a guarantee of zero vulnerabilities. Scan
it against current feeds, review upstream releases and residual findings before
production use. New versions require a reviewed digest update.

## Image review on 11 December 2026

The original PR image (`c66f8916...`) was published on 26 November. The template
now uses the newer first-party multi-architecture digest
`sha256:7457503c0698c212acd3a7c88bfa26c37ef0bad2138bfdcc8434f83c7013362e`,
published on 7 December from upstream commit
`3ec2113e35291b5b9043d07358f559db1de3e632`.
The newer image removes the OpenSSL findings seen in the original image.

This image is **not security-clean**: fresh Trivy reports 49 High and 18 Unknown
package findings; Grype reports 62 High. Neither reports Critical findings.
Counts include multiple packages affected by the same CVE. Available glibc
fixes (`libc6`/`libc-bin` 2.41-12+deb13u6) are not included in this upstream image.
Other Debian findings have no vendor fix or differ between scanner feeds.
The raw reports are retained with the deployment evidence; no findings were
suppressed and no image policy exceptions were added.

Both direct Deploy and Configure require an explicit acknowledgement of this
notice. The API also enforces acknowledgement before resource creation. This
acknowledgement records an informed choice; it does not override an organisation's
image admission policy or establish that production use is safe. Evaluate the
current image and wait for an upstream rebuild where your security requirements
require those fixes. Test installations used disposable data and loopback access.
