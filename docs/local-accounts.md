# One shared login

The site checks a single username and password on CasaOS. Both people have the same library access. For a separate administrator login and editing permissions, follow the [optional gateway upgrade](../server/auth/ADMIN.md). Sign-out affects the current browser. To revoke access for one person, change the shared password and restart the gateway. Restarting invalidates all sessions.

## 1. Install the gateway on the CasaOS host

Use the Ubuntu host terminal with Docker Compose and Python 3. Keep the existing Access application, API, tunnel, PostgreSQL and both jobs running. If you uploaded the gateway ZIP, extract it and enter the folder containing `compose.yaml`. Otherwise clone the repository in a new directory and enter `server/auth`.

```sh
sudo docker compose build shared
test -e credentials.txt || install -m 600 credentials.example.txt credentials.txt
chmod 600 credentials.txt
nano credentials.txt
sudo python3 setup.py --check
sudo python3 setup.py
sudo docker compose up -d shared
sudo docker compose logs --tail 15 shared
```

Complete the private file on CasaOS. Use one value per line with no surrounding quotes. Keep the filename beside setup.py. If upgrading an existing installation, exclude credentials.txt during extraction so your working copy is preserved. Use the same gateway key already configured in the Worker. The alternative interactive command is `sudo python3 setup.py --interactive`.

1. A shared username of 3–40 letters, numbers, underscores, periods or hyphens.
2. A unique shared password of 15–128 characters. Share only the username and password using a password manager.
3. A separate gateway key. Generate 64 random hexadecimal characters in a password manager. Keep the key for the Worker secret in step 2. Neither visitor needs it.
4. Enter the existing raw `tracker_reader` password under `DB_PASSWORD`, leaving `DATABASE_URL` blank. Alternatively leave `DB_PASSWORD` blank and enter your existing read-only PostgreSQL URL for user `tracker_reader`, host `127.0.0.1`, port `55432`, database `tracker`. Use the existing API's reader connection string with its URL-encoded password. Do not supply a database owner login or query parameters.

The check validates the fields and runs a zero-row read of the catalog before any replacement. Only the regular setup command saves settings. The source credentials.txt contains plaintext secrets. Remove it once setup succeeds and you have saved the values in a password manager. Never upload the completed file. Changing this file alone does not change the running service.

The initialized Docker volume holds the username, Argon2id hash, gateway key and database connection string in a private file. Protect access to Docker, the host and backups. The shared password itself is never written to that file. This service uses Linux host networking and listens only on `127.0.0.1:17842`. It reads the existing tables and creates no database objects.

Compare the startup log's catalog and audio counts to the original [database report](https://uzi-tracker.nmajjiga.workers.dev/api/database). Stop here if they differ or the service restarts. The reader assumes the schema in [deployment.md](deployment.md) and SoundCloud duration in milliseconds. Compare representative titles, uploaders, source links and durations before cutover. A local request without the gateway key should return 403.

```sh
curl -s -o /dev/null -w '%{http_code}\n' http://127.0.0.1:17842/api/session
```

## 2. Configure the Cloudflare Worker from Windows

In Workers VPC create a separate HTTP service on the existing CasaOS tunnel pointing to `127.0.0.1`, port `17842`. Keep the original service on 17841 for rollback. Record both service IDs privately. Do not open either port on your router.

Keep Cloudflare Access enabled for all traffic during this step. Update the Windows checkout to the latest main, open PowerShell in the repository root and replace NEW_SERVICE_ID with the new VPC service ID. The generator overwrites the ignored local Wrangler config.

```powershell
npm.cmd ci
node worker/configure.mjs NEW_SERVICE_ID uzi-tracker shared
npm.cmd run check:deploy
npx.cmd wrangler secret put GATEWAY_SECRET --config worker/wrangler.json
npm.cmd run deploy
```

Enter the private gateway key at the Wrangler prompt. The generator sets `AUTH_MODE=local` and binds `ACCOUNTS`. The Worker refuses to serve local mode without the binding and secret. Keep the Worker name consistent with the original deployment.

## 3. Test and switch

1. Pass the existing Access gate in a fresh browser. The site should now show the username/password form. Before signing into that form, open `/api/session`, `/api/songs` and `/api/database` under the same hostname. Expect HTTP 401. A 403 or 502 indicates a gateway configuration problem.
2. Sign into the form. Compare the catalog and report with the old deployment. Test search and sign-out. Confirm a second signed-in browser stays signed in when the first signs out.
3. Only after these checks, remove the extra Access gate for this Worker alone. Keep the tunnel and VPC service private. Leave unrelated applications and any shared identity provider untouched. Open a private browser and confirm only the site's login appears.
4. Run `npm.cmd run check:live`. It expects 200 for public assets and 401 for all protected API checks. If any library data appears anonymously, immediately restore the Access gate. Use `npm.cmd run check:live -- --access` when testing the original Access deployment.

## Operations

- Repeat `sudo python3 setup.py` and `sudo docker compose restart shared` to change the shared login. Reuse the gateway key unless rotating it in Cloudflare too. Sessions use secure HTTP-only cookies, expire after eight hours and are stored in memory. Repeated failed logins are limited by IP. The service is intended for one instance.
- Roll back by restoring the Access gate first, regenerating the original config with `node worker/configure.mjs OLD_SERVICE_ID uzi-tracker access`, then running `npm.cmd run deploy`. Confirm the old session check works before stopping the shared gateway.
- Run `npm test` in the repository root and `npm ci` followed by `npm test` inside `server/auth` to test with a temporary database. No live credentials are required.
