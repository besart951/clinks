-- Actual placement may differ from the requested time, including for a one-off exception.
ALTER TABLE appointments ADD COLUMN preferred_times jsonb;
