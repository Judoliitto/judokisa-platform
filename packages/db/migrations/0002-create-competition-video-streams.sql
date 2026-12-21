-- CompetitionVideoStream (domain-model.md §4, features/competition-staff-video.md BR-CMP-026). Module
-- `competitions`. At most one stream per tatami; the backend checks the tatami number (1–4, not
-- above tatami_count) and the URL (https on YouTube or Vimeo) before storing it.
CREATE TABLE competition_video_streams (
  id uuid PRIMARY KEY,
  competition_id uuid NOT NULL,
  tatami_number integer NOT NULL,
  url text NOT NULL,
  created_at timestamptz NOT NULL,
  updated_at timestamptz NOT NULL,
  UNIQUE (competition_id, tatami_number)
);
