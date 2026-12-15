# Progress

**Phase:** 3. Operations
**Updated:** 2026-12-15

The full list of done and open tasks is in [TASKS.md](TASKS.md).

## Now

- Trips, runs and the dispatch board work
- Units, standing orders and run schedules work. The migrations up to `20261215080000_run_problems` are applied to the development database
- During the day: change of driver or vehicle, correction of how a finished trip ended, moving trips by dragging, cancelling the trips of a standing order together
- New sidebar, and today's trip counters on the overview
- The layout was checked at phone width on every page
- Extra stops on a trip, and the trips left on an authorization
- Recording a trip done outside the system. Finished trips keep their driver, vehicle and times
- Responsible dispatchers of drivers and trips
- Created runs can follow their changed schedule
- Problem reports on runs
- Correcting the real times, crew and other details of finished trips, marked as corrected
- Public front page at `/` with links to sign in and register. The choice between companies moved to `/companies`
- Next: trip charges with the saved rate. The miles are entered by hand until a maps provider is chosen

## Waiting for

- The decisions at the end of [TASKS.md](TASKS.md)
