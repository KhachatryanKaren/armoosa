# Progress

**Phase:** 3. Operations
**Updated:** 2026-12-15

The full list of done and open tasks is in [TASKS.md](TASKS.md).

## Now

- Trips, runs and the dispatch board work
- Units, standing orders and run schedules work. The migrations up to `20261215060000_finished_trips` are applied to the development database
- During the day: change of driver or vehicle, correction of a finished trip's status, moving trips by dragging, cancelling the trips of a standing order together
- New sidebar, and today's trip counters on the overview
- The layout was checked at phone width on every page
- Extra stops on a trip, and the trips left on an authorization
- Recording a trip done outside the system. Finished trips keep their driver, vehicle and times
- Responsible dispatchers of drivers and trips. They need the migration `20261215070000_responsible_dispatchers`
- Created runs can follow their changed schedule
- Next: problem report during the day

## Waiting for

- The decisions at the end of [TASKS.md](TASKS.md)
