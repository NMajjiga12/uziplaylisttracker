# Deploy the website and check CasaOS

These instructions cover the original Cloudflare Access installation and rollback. For the shared username and password use [Shared login](local-accounts.md). The standard configuration generator keeps Access mode unless given the shared option.

Use this guide for the existing installation. A fresh clone can build and test the website. Rebuilding the server also requires the private CasaOS project, its configuration and a database backup.

## Windows development machine

Run `npm.cmd ci` after cloning. If `worker/wrangler.json` already targets the correct Worker and VPC service, keep it. Otherwise copy the **Service ID** for the existing `tracker-api` VPC service from Cloudflare. Replace `YOUR_VPC_SERVICE_ID` below before running the generator. It overwrites the local configuration.

```powershell
node worker/configure.mjs YOUR_VPC_SERVICE_ID uzi-tracker
```

The generator binds `ASSETS` to `dist/site`, runs the Worker before assets, binds `TRACKER` to the private HTTP service and disables preview URLs. Keep the generated file out of Git. No database URL, tunnel token or server environment file belongs in this checkout.

1. Run `npm.cmd run check:deploy`. This builds the site, runs tests and performs a Wrangler dry run without publishing.
2. Run `npx.cmd wrangler whoami`. If needed, run `npx.cmd wrangler login` and check the account again. GitHub sign-in is separate.
3. Confirm the Worker name is `uzi-tracker`, the service ID matches `tracker-api`, and Cloudflare Access protects **all traffic** on the workers.dev hostname. The Worker checks for a single assertion header. The API checks its signature, issuer, audience, expiration and identity. Keep both layers enabled.
4. Run `npm.cmd run deploy` to replace the website and Worker. Check the Wrangler output for the expected URL and both bindings. This command leaves the server containers and database untouched.
5. After restoring Access, run `npm.cmd run check:live -- --access` to test anonymous requests to the production homepage, both assets, session, songs, database report and both audio paths. Each should redirect to Cloudflare Access. The hostname is configured in [check-live.mjs](../packaging/check-live.mjs).
6. Sign in at the [site](https://uzi-tracker.nmajjiga.workers.dev/). Open the [session check](https://uzi-tracker.nmajjiga.workers.dev/api/session) in the same browser. Expect a service identifier such as `{"service":"uzi-tracker-1.0.3"}`. Check the filters, then compare the [database report](https://uzi-tracker.nmajjiga.workers.dev/api/database) with the server counts below. Anonymous checks alone cannot verify the database.

For a website regression, roll back the Worker to the previous working version in Cloudflare deployment history. Leave the database and jobs running. A Worker rollback does not change identity providers or Access policies.

## CasaOS service inventory

| Component | Role in this installation |
| --- | --- |
| `cloudflared` on the host | The `uzi-casaos` tunnel connects the private VPC service to HTTP on `127.0.0.1:17841` on the server. |
| `uzi-cloudflare-api-1` | Validates Access assertions and reads the catalog and audio as `tracker_reader`. Implements the [API routes](../README.md#http-endpoints) except the Worker-generated report. |
| `uzi-tracker-postgres-1` | PostgreSQL 17, database `tracker`, container port 5432 mapped to host loopback port 55432. |
| `uzi-tracker-metadata-1` | Periodically reconciles playlist metadata and membership by song ID, including removals. |
| `uzi-tracker-audio-1` | Maintains stored MP3 data for matching song IDs. A pass with zero stored and zero failed indicates no writes or reported failures in that pass. |

The API and tracker jobs are separate Compose projects. Use the Ubuntu host shell for the following read-only checks. These commands work outside the Compose directories. If using `docker compose ps` instead, run it from the directory containing the relevant Compose file.

```sh
sudo systemctl is-active cloudflared
sudo docker ps -a --filter name=uzi-
sudo docker logs --tail 30 uzi-cloudflare-api-1
sudo docker logs --tail 30 uzi-tracker-metadata-1
sudo docker logs --tail 30 uzi-tracker-audio-1
curl -sS -o /dev/null -w '%{http_code}\n' http://127.0.0.1:17841/api/session
```

Expect an active tunnel service, running containers and a healthy PostgreSQL container. The local HTTP request has no assertion and should be rejected with 403. Check recent job timestamps for recurring runs. Keep the API and PostgreSQL ports on loopback.

### Compare PostgreSQL with the website

`songs` holds the stable ID, JSONB metadata, first-seen time and optional MP3 as BYTEA. `current_songs` tracks position and check time. `removed_songs` records removals. The following checks return schema names and counts without printing audio or credentials.

```sh
sudo docker exec uzi-tracker-postgres-1 psql -U postgres -d tracker -c '\dt'
sudo docker exec uzi-tracker-postgres-1 psql -U postgres -d tracker -c "
SELECT count(*) AS total_songs, count(DISTINCT id) AS unique_ids,
       count(mp3) AS stored_audio,
       count(*) FILTER (WHERE octet_length(mp3) > 0) AS nonempty_audio,
       (SELECT count(*) FROM current_songs) AS current_songs,
       (SELECT count(*) FROM removed_songs) AS removed_songs
FROM songs;"
```

Compare counts from the same sync cycle. Expect zero duplicate IDs. A gap between stored and nonempty counts indicates empty values. A gap between total and stored counts means some catalog entries have no audio. Use the report's `missing_tracks` list to identify them.

## Troubleshooting

| Result | Next check |
| --- | --- |
| Login redirects repeatedly or 403 after sign-in | Check the Access policy, login method, team domain and application audience on the API. |
| 404 or 405 | Compare the exact path and GET method with the [endpoint table](../README.md#http-endpoints). Check availability for a missing MP3. |
| 200, 206 or 416 on audio | Full response, partial content or unsatisfiable range. The size probe expects 416 with `Content-Range: bytes */N`. |
| 502 | Check the VPC binding, tunnel, API port and unexpected redirects. For the report, also check that the catalog returns a valid array. |
| 503 | Inspect API logs, PostgreSQL health and the reader connection. |
| Stale catalog | Compare `checked_at` with the latest metadata job log. Refresh the visible tab and check the deployed Worker version. |
