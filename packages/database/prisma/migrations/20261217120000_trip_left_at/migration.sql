-- When a trip left the run last, so a driver has some minutes to read that too.
ALTER TABLE "run_reading" ADD COLUMN "trip_left_at" TIMESTAMPTZ(3);
