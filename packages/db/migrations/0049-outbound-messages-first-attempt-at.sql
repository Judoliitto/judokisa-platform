-- When a sender first took the message. It is given up 24 hours after this (BR-NTF-008), so a
-- message that waited because no sender was running still gets its attempts.
ALTER TABLE outbound_messages ADD COLUMN first_attempt_at timestamptz;
