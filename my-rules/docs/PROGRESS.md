# Progress

**Phase:** 3. Operations
**Updated:** 2026-12-16

The full list of done and open tasks is in [TASKS.md](TASKS.md).

## Now

- Trips, runs and the dispatch board work
- Units, standing orders and run schedules work. The migrations up to `20261215100000_invoices` are applied to the development database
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
- Trip charges with the saved rate
- Invoices for a payer and a period: draft, number, payments, void, and PDF through the browser
- Next: approval of a no-show by a second person

## Waiting for

- The decisions at the end of [TASKS.md](TASKS.md)
