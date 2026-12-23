-- OutboundMessage, the email outbox (domain-model.md §8, ADR-0012 §2, features/notifications.md).
-- event and records are JSON text (§1) with IDs only. Never a text, a link or a token. The address
-- is erased after 30 days (BR-NTF-011). next_attempt_at is set only while the message waits, and a
-- sender moves it forward to hold the row. Its UNIQUE is the index for finding due messages.
CREATE TABLE outbound_messages (
  id uuid PRIMARY KEY,
  event_id uuid NOT NULL,
  notification_id text NOT NULL,
  event text NOT NULL,
  site_url text NOT NULL,
  records text NOT NULL,
  language text NOT NULL,
  channel text NOT NULL,
  recipient_kind text NOT NULL,
  recipient_id uuid NOT NULL,
  recipient_email text,
  status text NOT NULL,
  attempts integer NOT NULL DEFAULT 0,
  next_attempt_at timestamptz,
  finished_at timestamptz,
  provider_message_id text,
  created_at timestamptz NOT NULL,
  updated_at timestamptz NOT NULL,
  CONSTRAINT outbound_messages_one_per_recipient UNIQUE (
    event_id, channel, recipient_kind, recipient_id
  ),
  CONSTRAINT outbound_messages_due UNIQUE (next_attempt_at, id),
  CONSTRAINT outbound_messages_waiting CHECK (
    (status = 'queued') = (next_attempt_at IS NOT NULL)
    AND (status = 'queued') = (finished_at IS NULL)
  )
);
