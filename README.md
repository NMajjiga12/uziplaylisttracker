# Uzi Playlist Tracker

[Open the tracker](https://uzi-tracker.nmajjiga.workers.dev/) · [Database report](https://uzi-tracker.nmajjiga.workers.dev/api/database) · [Deployment and CasaOS operations](docs/deployment.md)

The tracker follows a SoundCloud playlist over time. Search by title, uploader or track ID, compare current and removed tracks, and play or save available MP3s. **Downloads enabled on SoundCloud** and **With audio** are independent filters. A track can remain in the catalog after it leaves the playlist.

**[Shared login on CasaOS](docs/local-accounts.md)**. The production site uses one shared username and password with independent browser sessions. Visitors do not need an email address or a Cloudflare account. Only the server operator can change credentials. Cloudflare Access applies to previews only.

Run `npm run check:live` to verify that the public login assets load and signed-out API requests are rejected. For a fresh production checkout generate the configuration with `node worker/configure.mjs NEW_SERVICE_ID uzi-tracker shared`, using the existing shared gateway VPC service ID. Keep the gateway key in Worker secrets.

Use the library navigation to switch views. Filter by **Missing audio** to find tracks without a stored file, or sort by title, newest addition or duration. **Reset** restores playlist order and clears filters. The React client refreshes the catalog every minute while the tab is visible. Opening the site never starts a playlist sync.

## How requests reach the database

1. The Worker serves React through `ASSETS`. In shared mode the login page is public and library data requires a session.
2. The Worker connects to the CasaOS gateway through the private `ACCOUNTS` VPC binding. The gateway verifies the Worker key and each browser session before querying PostgreSQL with a read-only role.
3. The existing Access mode uses `TRACKER` and a signed Access assertion on a separate API. Both modes leave the metadata and audio jobs running independently.

The repository includes the [shared gateway and Compose project](server/auth). The original API, jobs, secrets and database stay on CasaOS. Publishing to GitHub, deploying the Worker and installing the gateway are separate operations.

## HTTP endpoints

Use HTTPS and `GET` unless specified. Paths are relative to the site URL. The Worker does not forward query strings. Shared mode grants both people the same read-only access, including the database report.

| Path | Response | Served by |
| --- | --- | --- |
| `/`, `/App.js`, `/App.css` | HTML, JavaScript and CSS | Worker assets |
| [`/api/session`](https://uzi-tracker.nmajjiga.workers.dev/api/session) | Service identity after an authenticated database check | CasaOS API |
| [`/api/songs`](https://uzi-tracker.nmajjiga.workers.dev/api/songs) | JSON array of current and removed songs, without audio bytes | CasaOS API |
| [`/api/database`](https://uzi-tracker.nmajjiga.workers.dev/api/database) | Counts, missing tracks and the ten most recent additions | Worker summary of one `/api/songs` read |
| `/api/audio/:id` | MP3 playback with single byte-range support | CasaOS API |
| `/api/audio/:id/download` | Stored MP3 as an attachment named `<id>.mp3` | CasaOS API |
| POST `/api/login`, POST `/api/logout` | Start or revoke one browser session | Shared gateway only |
| `/cdn-cgi/access/logout` | Sign out of Cloudflare Access across applications | Access mode only |

Track IDs contain 1 to 18 decimal digits with no leading zero. Keep IDs as strings in JavaScript. The catalog includes `id`, `title`, `uploader`, `permalink`, `duration` in milliseconds, `downloadable`, `available`, `position`, `first_seen`, `checked_at` and `removed_at`. A non-null position indicates current membership. The download route returns the MP3 bytes already stored in PostgreSQL.

### Reading the database report

| Fields | Meaning |
| --- | --- |
| `total_songs`, `unique_ids`, `duplicate_ids` | Catalog rows, distinct IDs and extra rows beyond the first per ID |
| `current_songs`, `removed_songs` | Rows with a position and rows with a removal timestamp, counted independently |
| `stored_audio`, `missing_audio`, `missing_tracks` | Rows with a non-null MP3, rows without one, and IDs and titles of missing tracks across both views |
| `checked_at` | Latest playlist check in the catalog, which can predate the request |
| `latest_additions` | Up to ten rows ordered by descending `first_seen`, breaking ties by ID as text |

**Database report → Check stored sizes** probes two tracks at a time. An intentionally out-of-range request returns HTTP 416 with the stored length in `Content-Range`. This checks for nonempty values and stops after repeated errors. It cannot establish that every recording decodes correctly.

## Build and test

Use Node.js 22.19 or newer and npm. Run these commands from the repository root. In Windows PowerShell use `npm.cmd` and `npx.cmd` if script execution is restricted.

```sh
npm ci
npm test
```

Tests build the site and use simulated API responses. They require no Cloudflare credentials or PostgreSQL connection. See the [deployment guide](docs/deployment.md) to configure Wrangler, publish and check live data.

| Change | Files |
| --- | --- |
| Library, filters and playback | [App.jsx](src/frontend/App.jsx), [App.css](src/frontend/App.css) |
| Storage checks and SoundCloud links | [storage.js](src/frontend/storage.js), [soundcloud.js](src/soundcloud.js) |
| HTML and production build | [index.html](public/index.html), [build.mjs](packaging/build.mjs) |
| Routing and database summary | [Worker](worker/index.js), [tests](test/worker.test.js) |
| Deployment settings and signed-out checks | [configure.mjs](worker/configure.mjs), [check-live.mjs](packaging/check-live.mjs) |
