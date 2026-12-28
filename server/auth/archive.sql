BEGIN;
DO $role$
BEGIN
  IF NOT EXISTS (SELECT FROM pg_roles WHERE rolname = 'tracker_editor') THEN
    CREATE ROLE tracker_editor LOGIN NOSUPERUSER NOCREATEDB NOCREATEROLE NOINHERIT;
  END IF;
END
$role$;
GRANT CONNECT ON DATABASE tracker TO tracker_editor;
CREATE TABLE IF NOT EXISTS public.archive_edits (
  id bigint PRIMARY KEY CHECK (id > 0),
  title text, uploader text, duration integer, added_at timestamptz DEFAULT now(),
  hidden boolean NOT NULL DEFAULT false,
  muted boolean NOT NULL DEFAULT false,
  audio bytea
);

-- One visible identity even when a manually entered ID later joins the playlist.
CREATE OR REPLACE VIEW public.archive_catalog AS
SELECT COALESCE(s.id,e.id) AS id, COALESCE(s.metadata,jsonb_build_object(
    'title',e.title,'uploader',e.uploader,'duration',e.duration)) AS metadata,
  LEAST(s.first_seen,CASE WHEN e.title IS NOT NULL THEN e.added_at END) AS first_seen,
  CASE WHEN NOT COALESCE(e.muted,false) THEN COALESCE(e.audio,s.mp3) END AS mp3,
  COALESCE(e.hidden,false) AS hidden, s.id IS NULL AS manual,
  COALESCE(e.muted,false) AS muted
FROM public.songs s FULL JOIN public.archive_edits e ON e.id=s.id
WHERE s.id IS NOT NULL OR e.title IS NOT NULL;

GRANT SELECT ON public.archive_catalog TO tracker_reader;
GRANT USAGE ON SCHEMA public TO tracker_editor;
GRANT SELECT, INSERT, UPDATE ON public.archive_edits TO tracker_editor;
GRANT SELECT (id,hidden,mp3,metadata,muted) ON public.archive_catalog TO tracker_editor;
COMMIT;
