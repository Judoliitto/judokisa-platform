-- BR-CMP-015. Resolve every historical address directly to the current competition.
CREATE TABLE competition_slug_redirects (
  slug text PRIMARY KEY,
  competition_id uuid NOT NULL
);
