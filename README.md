# Uzi Playlist Tracker

**[Open Uzi Archive](https://uzi-tracker.nmajjiga.workers.dev/)** · [Source playlist](https://soundcloud.com/luvshrimpie/sets/bufminl3qogq) · [Database report](https://uzi-tracker.nmajjiga.workers.dev/api/database)

Uzi Archive tracks changes to luvshrimpie’s Lil Uzi Vert playlist on SoundCloud. Search by title, uploader or track ID. Switch between **Current playlist**, **Removed** and **All tracks** to find a song even after it leaves the playlist.

Sign in with the shared username and password from the archive owner. Each browser gets its own session lasting up to eight hours. Signing out ends only that session. No Cloudflare account is required.

## Using the library

- **Stored audio** shows which tracks have an MP3 in the archive. Use the play button to listen or the download button to save the stored MP3.
- **Newest added** sorts by the time the archive first saw each track, newest first. Tracks imported together appear in reverse playlist position, then descending numeric ID. SoundCloud upload dates and historical playlist addition dates can differ from the import time.
- **Track title** uses natural alphabetical order with empty titles last. **Longest first** uses duration. **Playlist order** restores the source order. Sorting applies before pagination. The external link opens the track on SoundCloud.
- **Refresh library** reads the latest saved catalog. The page also refreshes every minute while visible. Neither action starts a background job.
- **Database report** shows catalog totals, missing audio and recent additions. Sign in before opening the JSON links below.

## Catalog administration

The shared login is read-only. The optional separate admin login can enable **Admin mode** to add an entry by SoundCloud ID, attach an authorized MP3 to a missing track, remove audio or hide an entire track. **Restore tracks** reverses manual removals. Manual entries appear in **All tracks**. The **Removed** tab continues to reflect SoundCloud playlist changes.

The [admin gateway update](server/auth/ADMIN.md) stores edits in PostgreSQL separately from the automated jobs. The archive merges entries by track ID. An admin removal hides the stored bytes without deleting the original recording.

## Production services

| Service | Responsibility |
| --- | --- |
| [React dashboard](src/frontend/App.jsx) | Displays the catalog, filters and sorts tracks, controls playback and checks stored sizes. |
| [Cloudflare Worker](worker/index.js) | Serves the site through `ASSETS`, validates requests, forwards API calls and builds the database report. |
| Workers VPC and Cloudflare Tunnel | Route requests from the Worker’s private `ACCOUNTS` binding to the CasaOS gateway. |
| [Shared gateway](server/auth) | Verifies the Worker key, limits login attempts, checks credentials and manages browser sessions. Its [catalog reader](server/auth/catalog.mjs) uses a read-only PostgreSQL role. |
| PostgreSQL | Stores track IDs, JSONB metadata and MP3 bytes (`BYTEA`) in `songs`. The `current_songs` and `removed_songs` tables record playlist membership by ID. |
| Metadata job | Reconciles the SoundCloud playlist with saved IDs, updates positions and records removals and returns. |
| Audio job | Associates available MP3s with existing track IDs and skips tracks that already have audio. |

The two scheduled jobs run independently on CasaOS. Their code and the database contents stay outside this repository. The production site uses shared sign-in. Cloudflare Access protects previews. The Worker also retains an alternate Access mode that uses the `TRACKER` binding and Cloudflare’s `/cdn-cgi/access/logout` route.

## HTTP endpoints

Base URL: **https://uzi-tracker.nmajjiga.workers.dev**. Use HTTPS and the paths below without query parameters. POST requests require a matching site origin and JSON bodies up to 2,048 bytes, except for MP3 uploads.

| Method | Path | Result |
| --- | --- | --- |
| GET | [`/`](https://uzi-tracker.nmajjiga.workers.dev/) | Public application shell and sign-in form |
| GET | `/App.js`, `/App.css` | Browser script and stylesheet |
| POST | `/api/login` | Accepts JSON fields `username` and `password`. Returns the username and sets a Secure, HttpOnly, SameSite=Strict session cookie. |
| POST | `/api/logout` | Accepts `{}`, revokes the current session and clears the cookie. |
| GET | [`/api/session`](https://uzi-tracker.nmajjiga.workers.dev/api/session) | Signed-in username |
| GET | [`/api/songs`](https://uzi-tracker.nmajjiga.workers.dev/api/songs) | Current and removed tracks as JSON, excluding audio bytes |
| GET | [`/api/database`](https://uzi-tracker.nmajjiga.workers.dev/api/database) | Worker summary of a single authenticated catalog read |
| GET | `/api/audio/:id` | Stored MP3 for playback (`audio/mpeg`) |
| GET | `/api/audio/:id/download` | Same bytes as an attachment named `<id>.mp3` |

### Optional admin endpoints

The gateway requires a separate admin session. All routes below except the mode switch also require editing to be enabled.

| Method | Path | Action |
| --- | --- | --- |
| POST | `/api/admin/mode` | Set the session’s `editing` boolean |
| GET | `/api/admin/hidden` | List manually removed IDs and titles |
| POST | `/api/admin/:id/add` | Create a manual entry with `title`, `uploader` and `duration` in milliseconds |
| POST | `/api/admin/:id/upload` | Attach an `audio/mpeg` body up to 24 MiB when audio is missing |
| POST | `/api/admin/:id/clear` or `/undo` | Suppress or restore audio |
| POST | `/api/admin/:id/remove` or `/restore` | Hide or restore the track and its audio |

### Responses

API reads require a session. A missing or expired session returns `401`. A rejected POST origin returns `403`. Repeated login attempts can return `429`.

Track IDs contain 1 to 18 decimal digits with no leading zero. Keep IDs as strings in JavaScript. The catalog includes `id`, `title`, `uploader`, `permalink`, `duration` in milliseconds, `downloadable`, `available`, `position`, `first_seen`, `checked_at` and `removed_at`. A non-null position indicates current membership.

Both audio routes support one byte range. A full response returns `200`, a valid range returns `206`, and missing audio returns `404`.

### Reading the database report

| Fields | Meaning |
| --- | --- |
| `total_songs`, `unique_ids`, `duplicate_ids` | Catalog rows, distinct IDs and extra rows beyond the first per ID |
| `current_songs`, `removed_songs` | Rows with a position and rows with a removal timestamp, counted independently |
| `stored_audio`, `missing_audio`, `missing_tracks` | Rows with a non-null MP3, rows without one, and IDs and titles of missing tracks across both views |
| `checked_at` | Latest playlist check in the catalog, which can predate the request |
| `latest_additions` | Up to ten rows ordered by descending `first_seen`, breaking ties by later playlist position and then higher numeric ID |

**Database report → Check stored sizes** probes two tracks at a time. An intentionally out-of-range request returns HTTP 416 with the stored length in `Content-Range`. This checks for nonempty values and stops after repeated errors. It cannot establish that every recording decodes correctly.
