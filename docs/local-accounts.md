# Local accounts on CasaOS

**Integration status** · The React login and admin controls, Worker routing and PostgreSQL account module are implemented. The private catalog API adapter, credential bootstrap command and server deployment are pending review of the CasaOS source. Do not disable Access or point production at this module yet.

## Export only the existing API project

Run in the Ubuntu host shell. Use a fresh directory under the code-server workspace you control. The Docker label selects the API Compose directory independently of the database and job project.

```sh
api_dir=$(sudo docker inspect --format '{{ index .Config.Labels "com.docker.compose.project.working_dir" }}' uzi-cloudflare-api-1)
printf 'API project %s\n' "$api_dir"
```

Confirm the directory belongs to the API. With this repository checked out on Linux, run the following from the repository root. Otherwise use the pinned download in the setup instructions.

```sh
python3 packaging/export-api.py "$api_dir"
```

The [exporter](../packaging/export-api.py) only reads selected code, Docker and package files. It skips symlinks, hard links, hidden files, dependencies, media, dumps, SQL and data directories. It uses Gitleaks from PATH or downloads a checksum-verified Linux x64 or arm64 binary into a temporary directory. Scanning is local. No source is uploaded. It neither calls Compose config nor reads container environment variables.

Review the listed files locally for secrets, private hostnames and personal information before typing **ZIP**. A clean scan is not a guarantee. Share only `tracker-api-source.zip`. If blocked, review a separate copy of the flagged source, replace sensitive literals with environment references, and retry against that copy. Never edit the running project to make it pass. If the folder only contains Compose configuration, locate the original API build source instead of exporting the container or its volumes.

## Integration contract

The current Worker defaults to Access and the existing `TRACKER` binding. A separate staging Worker will require `AUTH_MODE=local`, an `ACCOUNTS` private VPC binding for the proposed loopback port 17842, and a random 32-byte or longer `GATEWAY_SECRET` stored as a Worker secret and server secret. Do not commit any of them. The Worker rejects missing local settings and never falls back to the old reader. Keep port 17841 and the existing Access verifier intact.

In local mode the Worker serves the public login shell. It requires a same-origin JSON POST for writes, limits request bodies to 2 KiB and forwards only selected headers. The private adapter must enforce the same body bound before buffering, bind only to server loopback and avoid logging cookies, headers or request bodies.

- Provision once using `provision(db, username, password)` with an owner scoped to the separate account schema. Use a protected interactive prompt. Never pass passwords as command arguments. A unique partial index limits the administrator to one.
- Call `createGateway({db, secret, read})` once per process. The returned handler accepts a Web Request and returns a Web Response. Use a restricted PostgreSQL connection for account data. Keep the existing read-only catalog role separate. The adapter's `read(path, range)` must invoke the existing catalog reader after authorization, without opening an unauthenticated HTTP route.
- The account schema stores Argon2id hashes, hashed session tokens and expiry times. Sessions use secure, HTTP-only, same-site cookies for eight hours. Generation changes invalidate earlier sessions. Login and password checks are limited in memory per address and username for one process. Add shared throttling before scaling beyond a single instance.
- Usernames accept 3–40 lowercase letters, digits, underscores or hyphens. Passwords accept 15–128 characters. Use unique passphrases. There is no public registration or default administrator password.

| Local route | Permission and behavior |
| --- | --- |
| POST `/api/login` | Username and password, returns a session cookie |
| GET `/api/session` | Signed-in username and administrator flag, 401 otherwise |
| POST `/api/logout` | Revoke this session and expire its cookie |
| POST `/api/password` | Check current password, replace it and revoke all sessions for the account |
| GET, POST `/api/users` | Administrator lists regular accounts or creates, resets, disables, enables, revokes sessions or deletes them |
| GET `/api/database` | Administrator only, Worker summarizes an authorized catalog read |
| GET `/api/songs` and audio routes | Require an active account and a valid session |

## Test before cutover

```sh
npm ci
npm test
npm --prefix server/auth ci
npm --prefix server/auth test
```

The account tests use disposable embedded PostgreSQL and simulated catalog responses. No production credentials or recordings are required. The existing `check:live` script checks the Access deployment only. Before migration test the private adapter, revoke a session, verify anonymous API requests return 401, verify regular accounts cannot manage users or read the report, and check real catalog counts. Keep the original deployment available for rollback.
