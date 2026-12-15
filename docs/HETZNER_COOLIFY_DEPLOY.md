# Hetzner / Coolify deployment runbook

Target: the shared Coolify server **`hetzner-hermes`** (`135.181.83.101`, SSH
alias `hetzner-hermes`). This is a **separate, new Seriesight instance** — it does
**not** move the existing live production host, its PostgreSQL data, or
`seriesight.aiazimara.com`. The documented OVH/shared-edge deployment
([VPS_DEPLOY.md](VPS_DEPLOY.md)) remains the home of the live judge-facing demo
and its Cloudflare + nginx/SNI + Cloudflare-Origin-CA + Caddy edge.

The Hetzner box already runs Coolify + Traefik and unrelated stacks
(`terrafield-atlas`, `plumbline`, `faultline`, `coolify`). Seriesight deploys as
an isolated Compose project (`seriesight-*` names, internal database, no host
port publishes). **Do not modify the other projects, the shared Traefik/Coolify
proxy, or the host nginx/cloudflared tunnels.**

The Coolify-specific Compose file is
[`../deploy/hetzner/compose.coolify.yaml`](../deploy/hetzner/compose.coolify.yaml):
`db` (Postgres 16, internal), a one-shot profile-gated `migrate`, and `app`
(Next standalone on container port `4180`, non-root / capabilities dropped /
healthcheck / JSON logs). It intentionally omits the OVH-only Caddy +
Origin-CA edge and loopback `8089/8453` front door — on this host Coolify/Traefik
or a dedicated cloudflared tunnel is the edge.

## Inputs only you can provide

I cannot invent these or click Coolify/Cloudflare from the repo. Set them in the
Coolify service environment (or a private server-side `.env`, mode 600) — never
commit values or paste long-lived secrets into chat:

1. **Assigned hostname** (`APP_ORIGIN`), e.g. `https://<your-hostname>`.
   - For **Coolify/Traefik + automatic TLS**: create a public DNS **A/AAAA
     record** for that hostname → `135.181.83.101`. For HTTP-01 Let's Encrypt,
     keep it Cloudflare **DNS-only (grey cloud)**, or use Cloudflare DNS
     challenge. Do **not** repoint the existing proxied `seriesight.aiazimara.com`
     (orange cloud → OVH) here without planning the full live cutover +
     Origin-CA/Full-Strict/TLS migration. Prefer a distinct hostname for this
     separate Hetzner instance.
   - For a **Cloudflare Tunnel** route (no public A record / no host 80/443 / no
     Let's Encrypt): create a **dedicated** tunnel + public hostname for
     Seriesight and route it to the app. Do **not** reuse the existing
     `faultline` / `plumbline` tunnel tokens or credentials. Provide the new
     tunnel token/route (or run the tunnel on the host) — this needs your
     Cloudflare Zero Trust access.
2. **Coolify panel/API access**, or perform the UI steps below yourself.
3. **Secrets**: `POSTGRES_PASSWORD` (required, strong unique), `APP_ORIGIN`
   (required exact origin). Optional: `AUTH_INVITE_CODE`,
   `REQUIRE_EMAIL_VERIFICATION`, `RESEND_API_KEY`, `EMAIL_FROM_ADDRESS`,
   `EMAIL_REPLY_TO`, `ALERT_WEBHOOK_URL`, `ALERT_WEBHOOK_SECRET`, `GRID_API_KEY`.
   `TRUST_AUTH_PROXY=true`, `INTEGRATION_APIS_ENABLED=false`,
   `SERIESIGHT_DISPATCH_INTERVAL_MS=0` are already set safely in the Compose file.

## Coolify UI path (recommended on this host)

1. Coolify → **New Project** → add a **Docker Compose / Compose Stack** resource
   from Git: `https://github.com/BROCKUGANDA/seriesight.git`, branch **`main`**
   (or `staging` for the RC).
2. Set **Base Directory** `/` and **Compose file**
   `deploy/hetzner/compose.coolify.yaml`. Coolify checks out the full repo, so
   the build contexts `../..` and the `../../prisma/migrations` mount resolve to
   the repository root (same relative layout as the proven OVH file).
3. In the service **Environment**, set at minimum `POSTGRES_PASSWORD` and
   `APP_ORIGIN=https://<your-hostname>`, plus any optional secrets above.
4. On the **app** service set the public **Domain(s)** to `<your-hostname>` and
   the container/target port **`4180`**; let Coolify/Traefik manage routing + TLS.
   Do not publish `db` or `app` host ports. (Tunnel alternative: skip the
   Coolify domain/LE and attach a dedicated cloudflared route to
   `http://app:4180` over the Compose network, or to a loopback-published port.)
5. **Deploy**. Coolify builds the image from the Dockerfile and starts `db` +
   `app`; the `migrate` one-shot is profile-gated and is not a long-running
   service.

### Run migrations once (fresh database)

This Hetzner volume is new and empty, so both checked-in migrations apply
cleanly with no baseline. After `db` is healthy, run the `migrate` profile once:

- Coolify: use **Run command** on the migrate image/service, or
- SSH (`hetzner-hermes`) in the Coolify project/checkout directory:

```bash
docker compose --env-file .env -f deploy/hetzner/compose.coolify.yaml --profile migrate run --rm migrate
```

Then ensure `app` is up (`... up -d --no-deps app`, or redeploy via Coolify).

## Verify

- `GET https://<your-hostname>/api/health` → `200`, `checks.database.status=pass`.
- Open `https://<your-hostname>/#/signin` → **Enter fixture demo** (no account,
  email, or GRID key). Data Sources shows the honest `GRID_CREDENTIAL_MISSING`
  state without a key.
- Optional API smoke from a machine with Node:
  `node scripts/judge-smoke.mjs https://<your-hostname> --draft`
  (creates and revokes its own sandbox).
- If `REQUIRE_EMAIL_VERIFICATION=true` but Resend/sender isn't configured for
  this host, coach invite sign-in waits on email; the one-click fixture judge
  access is unaffected. Set `REQUIRE_EMAIL_VERIFICATION=false` for a demo/preview
  instance until Resend + a verified sender/domain are ready.

## CLI/SSH alternative (isolated, no shared-edge changes)

With root Docker on `hetzner-hermes`, the same file runs the isolated
`db`/`migrate`/`app` stack on an internal network without touching host
80/443, Traefik, Coolify, nginx, or other projects:

```bash
# on the server, in a reviewed checkout of the repo
cd <seriesight-checkout>
umask 077
printf 'POSTGRES_PASSWORD=%s\nAPP_ORIGIN=%s\n' "$(openssl rand -hex 24)" "https://<your-hostname>" > .env
# add optional RESEND_*/AUTH_INVITE_CODE/... to .env (mode 600)
docker compose --env-file .env -f deploy/hetzner/compose.coolify.yaml up -d db
docker compose --env-file .env -f deploy/hetzner/compose.coolify.yaml --profile migrate run --rm migrate
docker compose --env-file .env -f deploy/hetzner/compose.coolify.yaml up -d app
```

Public reachability still requires the Coolify/Traefik domain+TLS or a dedicated
cloudflared tunnel/route from the inputs above; the isolated stack alone does not
claim the domain. Never reuse another project's tunnel token, Cloudflare
credentials, or the OVH Origin-CA wildcard key on this host.
