ALTER TABLE media_offers ADD COLUMN practice_subscription boolean NOT NULL DEFAULT false CHECK (NOT practice_subscription OR scope='physio');
GRANT UPDATE(practice_subscription) ON media_offers TO clinks_app;
