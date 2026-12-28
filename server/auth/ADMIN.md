# Optional catalog administration on CasaOS

The updated dashboard works with the existing shared gateway. To enable editing, upload the gateway ZIP to the existing tracker-shared directory on the Ubuntu host. Run the following from that directory. Keep your current Docker project name and settings volume. The gateway restart ends web sessions. PostgreSQL and both scheduled jobs stay running.

## Upgrade

1. Save a copy of the current gateway source and check that your database backup is current. Extract the update over the existing files. The archive contains no credentials or databases.

```sh
unzip -o tracker-shared-admin.zip
sudo docker compose build shared
sudo docker exec -i uzi-tracker-postgres-1 psql -X -U postgres -d tracker -v ON_ERROR_STOP=1 < archive.sql
```

2. On first setup, set a unique random database password of at least 15 characters for the new role. Store it in your password manager. Use the interactive prompt to keep it out of command history.

```sh
sudo docker exec -it uzi-tracker-postgres-1 psql -X -U postgres -d tracker
```

Inside psql run the following two commands, entering the new database password twice when prompted.

```text
\password tracker_editor
\q
```

3. Create your separate website admin. Choose a different username (3 to 40 letters, digits, underscores, dots or hyphens), a unique website password (15 to 128 characters), then enter the tracker_editor database password from step 2. The existing shared account and gateway key remain in the settings volume.

```sh
sudo python3 admin.py
sudo docker compose up -d --no-deps --force-recreate shared
sudo docker compose logs --tail 15 shared
```

Only restart after admin.py confirms success. To change just the admin credentials later, repeat admin.py with the existing editor database password and restart shared. Keep admin and viewer credentials distinct. Avoid removing the settings volume.

## Verify

Sign in as the shared user and check that the edit controls are absent. Sign out and use the new admin credentials. Enable **Admin mode**. **Manage** appears in the actions column. Toggle off to return to playback controls. Toggle state is checked on the server per session.

**Add track** accepts a positive numeric SoundCloud ID, title, optional uploader and duration. It opens the entry in **All tracks**. Use **Manage** to attach an authorized MP3 up to 24 MiB to a missing track. The gateway checks for MPEG Layer III frame headers. Confirm the recording and ID yourself before attaching it.

**Remove MP3** suppresses playback and file access until restored or replaced. Uploading a replacement overwrites the previous manual file. **Remove track** hides the entry and its audio from the visible archive. Use **Restore tracks** to bring it back. The **Removed** tab tracks departures from the SoundCloud playlist independently.

## Data model

The migration adds the archive_edits table, archive_catalog view and tracker_editor role. The editor can write only to archive_edits. The existing reader can read the combined view. The view joins by ID, uses synced metadata when present, and prefers manually supplied MP3 bytes. Manual-only entries have no playlist position. The sync jobs continue managing their original tables. Rolling back to the previous gateway bypasses manual edits and makes hidden synced entries visible again.
