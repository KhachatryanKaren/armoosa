# Progress

**Phase:** 6. Claims
**Updated:** 2026-12-17

The full list of done and open tasks is in [TASKS.md](TASKS.md).

## Now

- Trips, runs and the dispatch board work
- Units, standing orders and run schedules work. The migrations up to `20261218050000_trip_log` are applied to the development database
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
- Approval of a no-show without a recorded arrival by a second person
- Reports with Excel export. The Excel file is made in the browser, without a library
- Adjustments of reports: a figure corrected by hand stays next to the calculated one
- Driver app: login, shift, trip steps, signature, work without internet. Checked in a browser preview and bundled for Android and iPhone, but not tried on a real phone
- Vehicle checks before and after the shift, with a page for the office
- The driver screens also work on the website, for drivers without the app and for checking them
- GPS recording during the shift, with the last position on the board. The background part is not proven yet, because it needs a real phone
- Alerts for dispatch, calculated from the trips, shifts and problems of now. Only the answer "I take care of it" is saved
- Two-step login with an authenticator app, on the website and in the driver app. A company can require it from its office in the settings
- A driver login cannot be created without a driver record any more
- Own login page: two-step login, password, signed-in devices
- Password reset and invitations by email, in test mode: no email service is connected, so in development the emails are files in `.emails`
- Import from Excel or CSV for eight kinds of records. The browser reads the file without a library, the API checks every row and saves all good rows together
- Odometer history of a vehicle, and a sound for new alerts
- A lost answer while renewing the login no longer signs a person out
- Profile page: everybody in the office can change their own name and the text size
- The change history asks for the password again, every finished day is sealed, and a change made directly in the database is noticed and reported to the owners
- Pages open faster: fewer trips to the database for each request, and the pages of the menu are loaded early. `pnpm start` runs the fast version, `pnpm run dev` is slower because it prepares each page when it is opened first
- Runs of the run schedules are created every night, 14 days ahead. The number of days is in the settings, and 0 turns it off
- Instant updates: the board, trips, alerts and overview show the changes of other people at once, and drivers see the changes of the office at once, with a notice that stays until they confirm it. The board shows who has not read the change, and after 10 minutes there is an alert when the driver is on shift or a pickup is near
- The API can use its own database login without the rights of the owner. It starts to use it after `pnpm run db:login`
- An owner can turn off two-step login for a person who lost the phone and the recovery codes. `pnpm run two-step:reset` does it for owners and for people who work in several companies
- The import divides a column with the whole name into first, middle and last name, and shows the names that can be divided in more than one way
- New look in white and grey for the office, the driver app, the front page and the emails. Red and amber are only for problems and warnings
- Every person arranges their own overview page: which boxes, in which order, full or half width. A new box shows the next pickups of today
- Ready for a server: error pages and reports, safe production mode, `pnpm run server:check`, and the files and guide for the first server
- Insurance claims: the set-up of the company, the rules of each payer, the 837P file, and the text for the paper form CMS-1500. No payer has checked them yet
- Claims can have the doctor who ordered the transport
- Answers of payers for each claim, and corrected claims that replace the old one
- Answers from the 835 file of the payer: a check first, then all payments and refusals are saved together. No file of a real payer has been read yet
- Claims can be cancelled at the payer with a file. Its trips can be billed again when the file is sent
- Claims for ambulances: the reason and the conditions are on the authorization
- Special prices: a payer can have another rate schedule for one level of service
- Full rehearsal with a made-up company, from registration to invoices and test claims. The problems found are fixed
- Private clients get separate invoices and never see the trips of each other
- People who plan trips find passengers by name and get only the address, the service and the payer. The full member record stays closed for them
- Import of a trip list from a broker, with its new passengers. The app shows what a newer list has changed or cancelled. Tried only with a made-up list: no real list of a broker has been seen yet
- Prices for many finished trips on one page. The miles come from the list of the payer or from the last trip on the same route, and a person checks them before saving
- Runs for many trips on one page. The app suggests a run for each trip by time, places, lift and ZIP codes, and a person checks and saves them together
- Trip log for payers: one sheet for each run with the real times, the odometer at each pickup and drop-off, and the signatures of the passenger and the driver. The page marks what is missing. Made after the California rule for Medi-Cal (22 CCR 51476) and manuals of a broker in other states; no broker in California has checked it yet
- Report of unpaid money by payer and by age, with finished trips that nobody has billed

## Waiting for

- The decisions at the end of [TASKS.md](TASKS.md)
