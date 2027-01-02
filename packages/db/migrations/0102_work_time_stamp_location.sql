-- One-shot GPS coordinates captured at clock-in / clock-out (no continuous tracking).
ALTER TABLE work_time_blocks
	ADD COLUMN start_lat double precision CHECK (start_lat IS NULL OR (start_lat >= -90 AND start_lat <= 90)),
	ADD COLUMN start_lng double precision CHECK (start_lng IS NULL OR (start_lng >= -180 AND start_lng <= 180)),
	ADD COLUMN start_accuracy_m integer CHECK (start_accuracy_m IS NULL OR (start_accuracy_m >= 0 AND start_accuracy_m <= 100000)),
	ADD COLUMN end_lat double precision CHECK (end_lat IS NULL OR (end_lat >= -90 AND end_lat <= 90)),
	ADD COLUMN end_lng double precision CHECK (end_lng IS NULL OR (end_lng >= -180 AND end_lng <= 180)),
	ADD COLUMN end_accuracy_m integer CHECK (end_accuracy_m IS NULL OR (end_accuracy_m >= 0 AND end_accuracy_m <= 100000)),
	ADD CONSTRAINT work_time_blocks_start_location_pair CHECK ((start_lat IS NULL) = (start_lng IS NULL)),
	ADD CONSTRAINT work_time_blocks_end_location_pair CHECK ((end_lat IS NULL) = (end_lng IS NULL)),
	ADD CONSTRAINT work_time_blocks_start_accuracy_coords CHECK (start_accuracy_m IS NULL OR start_lat IS NOT NULL),
	ADD CONSTRAINT work_time_blocks_end_accuracy_coords CHECK (end_accuracy_m IS NULL OR end_lat IS NOT NULL);
