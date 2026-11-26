-- Email outbox for demo mode (spec 05)

CREATE TABLE IF NOT EXISTS email_outbox (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  user_id UUID REFERENCES auth.users ON DELETE SET NULL,
  application_id UUID REFERENCES applications ON DELETE CASCADE,
  template TEXT NOT NULL CHECK (template IN (
    'video_request',
    'interview_invite',
    'chro_interview',
    'rejection'
  )),
  to_email TEXT NOT NULL,
  to_name TEXT NOT NULL,
  subject TEXT NOT NULL,
  html TEXT NOT NULL,
  action_url TEXT,
  status TEXT NOT NULL CHECK (status IN ('captured', 'sent', 'failed')),
  provider TEXT NOT NULL,
  error TEXT
);

CREATE INDEX IF NOT EXISTS email_outbox_user_created_idx
  ON email_outbox (user_id, created_at DESC);

CREATE INDEX IF NOT EXISTS email_outbox_created_at_idx
  ON email_outbox (created_at);

ALTER TABLE email_outbox ENABLE ROW LEVEL SECURITY;

CREATE POLICY "Authenticated users read own outbox or admin reads all"
  ON email_outbox
  FOR SELECT
  TO authenticated
  USING (
    user_id = auth.uid()
    OR EXISTS (
      SELECT 1 FROM profiles
      WHERE id = auth.uid() AND role = 'people_ops_admin'
    )
  );

-- Inserts/updates only via service role (no policies for authenticated writes)