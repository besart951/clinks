ALTER TABLE auth.booking_holds ADD COLUMN confirmation_ciphertext text;
-- Stable identifiers for the optional Physio starter pack even after a practice renames or archives a type.
ALTER TABLE booking_types ADD COLUMN seed_key text;
CREATE UNIQUE INDEX booking_type_starter ON booking_types(tenant_id,seed_key) WHERE seed_key IS NOT NULL;

-- Keep the verified booking address out of calendar sync and secondary address books.
CREATE TABLE auth.booking_recipients (
 appointment_id uuid PRIMARY KEY, tenant_id uuid NOT NULL REFERENCES tenants ON DELETE CASCADE,
 email text NOT NULL, FOREIGN KEY(tenant_id,appointment_id) REFERENCES appointments(tenant_id,id) ON DELETE CASCADE
);
ALTER TABLE auth.booking_recipients ENABLE ROW LEVEL SECURITY;
ALTER TABLE auth.booking_recipients FORCE ROW LEVEL SECURITY;
CREATE POLICY tenant_isolation ON auth.booking_recipients USING (tenant_id=current_tenant_id()) WITH CHECK (tenant_id=current_tenant_id());
CREATE INDEX booking_recipients_email ON auth.booking_recipients(tenant_id,email);


-- Owner-created calendar visits can overlap each other, but can never take a slot held by a patient.
-- Use the same staff lock as the public API, including for an internal move between therapists.
CREATE FUNCTION check_booking_calendar_conflict() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE member uuid; existing auth.booking_slot_reservations%ROWTYPE; before_pad interval; after_pad interval;
BEGIN
 IF TG_OP='UPDATE' AND (OLD.assignee_id,OLD.starts_at,OLD.ends_at,OLD.status='cancelled') IS NOT DISTINCT FROM
                        (NEW.assignee_id,NEW.starts_at,NEW.ends_at,NEW.status='cancelled') THEN RETURN NEW; END IF;
 -- Booking confirmation converts its already-held reservations after inserting the appointment.
 IF TG_OP='INSERT' AND NEW.booking_source='online' THEN RETURN NEW; END IF;
 FOR member IN SELECT DISTINCT id FROM unnest(ARRAY[NEW.assignee_id, CASE WHEN TG_OP='UPDATE' THEN OLD.assignee_id END]) AS staff(id)
   WHERE id IS NOT NULL ORDER BY id LOOP
  PERFORM pg_advisory_xact_lock(hashtextextended(NEW.tenant_id::text||':staff:'||member::text,0));
 END LOOP;
 UPDATE auth.booking_slot_reservations SET released_at=now()
  WHERE tenant_id=NEW.tenant_id AND assignee_id=NEW.assignee_id AND hold_id IS NOT NULL AND expires_at<=now() AND released_at IS NULL;
 IF NEW.status='cancelled' OR NEW.assignee_id IS NULL THEN
  UPDATE auth.booking_slot_reservations SET released_at=now() WHERE tenant_id=NEW.tenant_id AND appointment_id=NEW.id AND released_at IS NULL;
  RETURN NEW;
 END IF;
 SELECT * INTO existing FROM auth.booking_slot_reservations WHERE tenant_id=NEW.tenant_id AND appointment_id=NEW.id AND released_at IS NULL FOR UPDATE;
 IF NEW.booking_source='online' THEN
  IF existing.id IS NOT NULL THEN
   before_pad:=OLD.starts_at-existing.effective_start;
   after_pad:=existing.effective_end-OLD.ends_at;
  ELSE
   SELECT make_interval(mins=>buffer_before_minutes),make_interval(mins=>buffer_after_minutes)
    INTO before_pad,after_pad FROM booking_types WHERE tenant_id=NEW.tenant_id AND id=NEW.booking_type_id;
  END IF;
  before_pad:=coalesce(before_pad,interval '0'); after_pad:=coalesce(after_pad,interval '0');
  IF EXISTS(SELECT FROM appointments a WHERE a.tenant_id=NEW.tenant_id AND a.assignee_id=NEW.assignee_id AND a.id<>NEW.id
     AND a.status<>'cancelled' AND a.starts_at < NEW.ends_at+after_pad AND NEW.starts_at-before_pad < a.ends_at) THEN
    RAISE EXCEPTION 'staff member is already scheduled' USING ERRCODE='23P01';
  END IF;
  IF existing.id IS NOT NULL THEN
   UPDATE auth.booking_slot_reservations SET assignee_id=NEW.assignee_id,effective_start=NEW.starts_at-before_pad,effective_end=NEW.ends_at+after_pad WHERE id=existing.id;
  ELSE
   INSERT INTO auth.booking_slot_reservations(id,tenant_id,appointment_id,assignee_id,effective_start,effective_end)
   VALUES(uuidv7(),NEW.tenant_id,NEW.id,NEW.assignee_id,NEW.starts_at-before_pad,NEW.ends_at+after_pad);
  END IF;
 ELSIF EXISTS(SELECT FROM auth.booking_slot_reservations
  WHERE tenant_id=NEW.tenant_id AND assignee_id=NEW.assignee_id AND released_at IS NULL
    AND tstzrange(effective_start,effective_end,'[)') && tstzrange(NEW.starts_at,NEW.ends_at,'[)')) THEN
  RAISE EXCEPTION 'staff member is reserved for a booking' USING ERRCODE='23P01';
 END IF;
 RETURN NEW;
END $$;
CREATE TRIGGER booking_calendar_conflict BEFORE INSERT OR UPDATE OF assignee_id,starts_at,ends_at,status ON appointments
 FOR EACH ROW EXECUTE FUNCTION check_booking_calendar_conflict();
