ALTER TABLE vital_signs ADD COLUMN spo2 integer CHECK (spo2 BETWEEN 1 AND 100);
ALTER TABLE vital_signs DROP CONSTRAINT vital_signs_check;
ALTER TABLE vital_signs ADD CONSTRAINT vital_signs_check
    CHECK (num_nonnulls(systolic, diastolic, pulse, weight_grams, temperature_tenths, glucose_tenths, spo2) > 0);
