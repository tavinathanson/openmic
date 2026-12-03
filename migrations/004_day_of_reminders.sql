-- Records when the 10am day-of reminder email went to each signup, so the
-- scheduled job sends each person exactly one reminder even across retries.
ALTER TABLE sign_ups ADD COLUMN reminder_sent_at TIMESTAMPTZ;
