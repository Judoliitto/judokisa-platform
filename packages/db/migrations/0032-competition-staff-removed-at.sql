-- BR-CMP-024. A removed role keeps its row; adding the role again clears removed_at.
ALTER TABLE competition_staff ADD COLUMN removed_at timestamptz;
