# Tasks

What is done and what is not. The scope comes from [NEMT_PRODUCT_ANALYSIS.md](NEMT_PRODUCT_ANALYSIS.md).

- `[x]` done: the code exists and its tests pass
- `[~]` partly done: the line says what is missing
- `[ ]` not started

**Updated:** 2026-12-17

| Phase | State |
|---|---|
| 1. Foundation | Works. Emails are written but not sent yet |
| 2. Master data | Works. File uploads and nested member data are missing |
| 3. Operations | Trips with stops, runs, dispatch board, units and repeating plans work. The route map is missing |
| 4. Driver app | Login, shift, trip steps, signature, work without internet and GPS recording are built. Not tried on a real phone yet |
| 5. Billing | Payers, rates, authorizations, trip charges, invoices and proof of no-shows work. Miles from a map are missing |
| 6. Claims | The set-up, the rules of each payer and the 837P file work. The paper form and the answers of payers work too. A clearinghouse is missing |
| 7. Insight | The overview, expiring documents, reports and alerts work. Maps and alerts by email are missing |
| 8. Extras | Not started |

## 1. Foundation

- [x] Monorepo, `pnpm run dev`, one `.env`, checks and CI file
- [x] Company data separated twice: in the API and by PostgreSQL row-level security
- [x] The API works as a limited database role inside every transaction
- [x] Separate database login for the API, so it never connects as the owner. `pnpm run db:login` creates it or changes its password, and the API warns in its log while it still uses the owner
- [x] Sign in, sign out, 15-minute access with automatic renewal, stolen-token detection
- [x] Limit of 10 password or invitation attempts per minute per address
- [x] Company registration page
- [x] Company creation from the terminal: `pnpm run company:create`
- [x] One login for several companies
- [x] Two-step login for everybody, with recovery codes. A company can require it from its office
- [x] Help for a person who lost both the phone and the recovery codes: an owner turns off their two-step login. For owners, and for people who work in several companies, only `pnpm run two-step:reset --email ...` on the server can do it
- [~] Password reset by email, with the code of two-step login. Test mode only: the emails become files in `.emails`, until an email service is connected
- [ ] Email verification after registration (needs an email service)
- [x] List of signed-in devices, signing out one or all others
- [x] Changing the own password, which signs other devices out
- [x] Signing out a team member from the office, for example when a driver lost the phone
- [x] Roles and rights per area, ready-made sets, nobody can give more than they have
- [x] People who plan trips choose passengers by name without the right to open member records. They get only the address, service, payer, companions and valid authorizations, and it is written in the change history
- [x] Invitations: valid 24 hours, work once, can be cancelled
- [~] Invitations by email, and a new link for an old invitation. Test mode only, so the link is still copied by hand
- [x] Change history with before and after values, cannot be edited or deleted
- [x] Daily seal and integrity check of the history, password again before opening it
- [x] Pages for errors and wrong addresses. Errors of the server and of the website go to the log and by email to the person who runs the server, without texts that could have names. Not yet from the phone app
- [x] Production mode: the API is closed to the network, and refuses an address without https. `pnpm run server:check` says what a server still needs
- [x] Files and a guide for the first server ([SERVER.md](SERVER.md)): start, https, updates that go back by themselves. Tried on one computer, not on a real server yet
- [ ] The real server, its domain, and a tried restore of the database
- [ ] Keep the server logs with the copies of the seals in a separate place (needs hosting)
- [x] Company settings: timezone, currency, units, states, dispatch rules
- [ ] Settings of later phases: alerts, calls, speed, AI, offices
- [x] Office layout, light and dark theme, phone layout. The look follows DAXTOP NEMT for now, by the wish of the owner: blue buttons, a menu in groups with a page search, a top bar, and forms in a window in the middle
- [x] Profile page: own name, job title and text size, together with two-step login, password and devices
- [ ] Profile page: photo (needs file storage), language, screen PIN, change of the email address (needs an email service)
- [ ] API documentation page (Swagger)
- [ ] Update Prisma when it includes `effect` 3.22.1: the current one has a known high-severity problem. It is used only by the Prisma command-line tool

## 2. Master data

Every list has search, pages, create, edit, delete, rights, history and checks of unlikely values.

- [x] Members, with encrypted medical notes and a record of every opening
- [x] Drivers and their credentials
- [x] Vehicles, configurations, garages, groups
- [x] Facilities
- [x] Payers with no-show rules, rate schedules
- [x] Authorizations, with encrypted diagnosis codes
- [x] Levels of service, no-show reasons, with starting values for new companies
- [x] Maintenance, fuel, incidents, expenses
- [x] Warning 30 days before a document ends
- [x] When two people edit the same record, the second save is refused and the newest version is offered
- [ ] File uploads for documents and photos (needs Cloudflare R2 keys)
- [ ] Address search and map position (needs a maps provider)
- [ ] Claim rules per payer (with phase 6)
- [x] Odometer history of a vehicle, collected from shifts, fuel, maintenance and changes of the vehicle. A reading lower than the one before is marked
- [x] Import from Excel or CSV: members, authorizations, drivers, credentials, vehicles, garages, facilities and payers. Titles are matched, every row is checked before saving, and nothing is saved twice

## 3. Operations

The items marked done were tested with an in-memory database. They start working in the real app after `pnpm run db:migrate`.

- [x] Trips: list, form, way back, will-calls, encrypted notes, history of every step
- [x] Form fills address, service and payer from the member
- [x] Late cancel and late trip by the company rules, reason for a no-show
- [x] Runs: list and form, also past midnight
- [x] Dispatch board for one day: queues, runs, assignment, next step
- [x] Assignment refused: no lift, no place, other day, inactive driver or vehicle, missing or used-up authorization
- [x] Warnings on a run: documents over, too many people at once, trip outside the hours
- [~] Ride length is assumed to be 60 minutes when there is no appointment (needs a maps provider)
- [x] Changes of other people appear at once on the board, trips, alerts and overview. The positions of drivers come every 15 seconds. It works with one API server. With several, changes made on another server come to the board and the alerts every 15 to 30 seconds, and to other pages when they are opened again
- [x] Extra stops on the way, up to 5, in order. The way back and standing orders have none
- [x] Correcting how a finished trip ended, and its real times, driver, vehicle, places and other details, with a reason. The passenger, the day and the planned times stay
- [x] Recording a finished trip that was done outside the system
- [x] Assigning many trips together, with a suggested run for each. The driving time is guessed from the ZIP codes, so a person has to check it (a maps provider would make it exact)
- [x] Moving trips by dragging onto a run or back to "Not assigned"
- [x] Units: usual driver, vehicle and garage. Choosing a unit fills them in a run
- [x] Standing orders (repeating trips), also with the way back. "Create trips" never creates a day twice
- [x] Run schedules (repeating runs). The runs of the next 14 days are created every night. The settings change the number of days, and the button "Create runs" still works
- [x] Updating created runs when their schedule changes: a person chooses which ones. Changes by hand are marked, started work stays
- [x] Cancelling the created trips of a standing order together, for a period
- [x] Vehicle or driver change during the day, with a reason
- [x] Every finished trip keeps its driver, vehicle and real times
- [x] Import of trips from the Excel or CSV list of a broker, a clinic or another payer: every sender can have its own columns and words, missing passengers are added, doubts about a person are shown, and a newer list tells which saved trips were changed or cancelled. The trip number of the payer is on the trip and on the invoice
- [ ] Try it with the real list of a broker, without sending it by normal email or chat (needs a customer)
- [ ] Trips directly from the system of a broker, without a file (needs a contract with the broker)
- [x] Problem report during the day: creates an incident, shown on the board and the overview until it is resolved
- [x] Responsible dispatchers of drivers and trips, and "Only my work" on the board
- [ ] Route map

## 4. Driver app

- [x] The same driver screens on the website: a driver who signs in there sees them instead of the office
- [x] App start, login, driver connected to a user (required on the Team page, where a new driver can be added too)
- [x] Shift, trip steps, signature
- [x] Odometer at each pickup and drop-off, the reason when nobody signs, and the signature of the driver at the end of the shift. A company can turn the odometer off
- [ ] Try the app on a real Android phone and a real iPhone, most of all GPS with a locked screen. This needs a development build, because Expo Go gives no location in the background
- [x] A connection that breaks exactly while the login is renewed does not sign the driver out, in the app and on the website. The same works for the office
- [x] GPS recording from the start to the end of the shift, at most 16 hours. Works without internet. The board shows the last position as numbers and warns after 10 minutes without one
- [~] No-show evidence: waiting time, location and call attempt are saved and used for the price. A photo needs file storage
- [~] Vehicle checks before and after the shift: 14 points, an unsafe vehicle is a problem on the board, and the office records the repair. Photos need file storage
- [x] Changes of the office appear at once while the app is open. Without this connection, and when the change was made on another API server, they come every 20 seconds. Not tried on a real phone yet
- [x] Notice about changes of today's plan: new, cancelled and lost trips, new times, places and vehicle. It stays until the driver confirms it. Changes of the next days appear in the plan without a notice
- [x] The board shows for today when a driver has not read the plan or its last change
- [ ] Notification on the phone while the app is closed (needs the Apple and Google accounts)
- [x] Work without internet: the plan and the steps are saved encrypted on the phone and sent later with their real time

## 5. Billing

- [x] Payers, rate schedules, authorizations
- [x] Trip charges: miles by hand, the rest from the rate of the payer. The prices are saved with the trip, and a correction asks for a new check
- [x] Miles of the payer on the trip, by hand or from the imported list. One page prices up to 100 finished trips together, with these miles or the miles of the last trip on the same route
- [x] Trip log to print or save as a PDF, by day, payer and driver. Missing details are marked, and trips that are not done yet have empty lines for handwriting
- [x] No-shows are charged by the rules of the payer
- [x] Approval of a no-show without a recorded arrival by a second person, when the payer allows it
- [x] Proof of a no-show: location and call attempt from the driver app
- [ ] Miles from a map (needs a maps provider)
- [x] Trips of an authorization are counted when assigning, and the list shows how many are left
- [x] Invoices: a draft for a payer and a period, a number when it is issued, payments, void. The browser prints it or saves it as a PDF. The trips of an issued invoice cannot be changed
- [x] The trips of an invoice as an Excel file
- [x] A separate invoice for each private client. A private payer with a mailing address, for example a family, still gets one invoice for all
- [ ] Sending an invoice by email (needs an email provider)

## 6. Claims

How it works and where the rules come from: [CLAIMS.md](CLAIMS.md).

- [x] Billing provider set-up: legal name, NPI, tax ID, address, IDs of the sender and the receiver. The page lists everything that is missing
- [x] Rules of each payer: type of insurance, place of service, one claim for a trip or for a day, addresses, times, letters of origin and destination, night modifier, usual diagnosis
- [x] Rounding of miles, blocks of waiting time, and codes for empty miles, escorts and no-shows in the rate schedule
- [x] New claims for a payer and a period, with the reason why each other trip is not ready
- [x] 837P file, also as a test file. Marking it as sent, cancelling one claim or all of them
- [ ] The first real test file accepted by a clearinghouse or a payer (needs a customer with an NPI)
- [x] Paper form CMS-1500 (02/12): the text for the red form, with a page to align the printer
- [ ] Print it once on a real red form
- [x] Doctor who ordered the transport, on the authorization and on the claim. A payer can require it
- [x] Answers of payers: accepted, refused, paid, with the claim number of the payer. Corrected claims that replace the old one
- [x] Read the answers from the file of the payer (835), so nobody types them
- [ ] Read the first 835 file of a real payer (needs a customer)
- [x] Cancel a claim at the payer with a file (frequency code 8). Medicare does not take corrected or cancelled claims
- [x] Claims for ambulances: weight, reason, distance and conditions of the passenger
- [x] Special prices: another rate schedule, with its own codes, for one level of service of a payer
- [ ] Clearinghouse connection (needs a contract)

## 7. Insight

- [x] First steps on the overview of a new company, until its first trip
- [x] Overview like DAXTOP: counters of today, a place for the route map, all trips of a day, what needs attention (alerts, incidents, trips without a run, repairs, documents), fleet and people. Every person chooses which boxes to see, in which order and in which column
- [x] Reports with Excel export: trips, trips not done, runs, drivers, revenue, vehicle and member lists
- [x] Report of unpaid money: what every payer and every private client owes today, how many days it is late, what nobody has billed yet, and refused claims
- [x] Adjustments: miles and revenue of a trip and hours of a run, corrected by hand with a reason. The calculated figure stays next to it, and invoices do not change
- [ ] Analytics maps
- [x] Alerts for dispatch: late pickup, pickup soon, appointment at risk, long wait for the way back, no location from a driver, reported problem, change of the plan not read, way back still planned after a no-show. Counted in the menu, shown on every page, and somebody can take care of one
- [x] A sound for new alerts, turned on for each computer, also while another tab is in front
- [ ] Alerts by email when nobody takes care of one (needs an email provider)
- [ ] Alert when a driver is far from the address (needs a maps provider)

## 8. Extras

- [x] Groups of office people and drivers, and messages between two colleagues, on the website and in the driver app. Who joins later does not see what was written before
- [x] Messages between the office and drivers, on the website and in the driver app, also one text for several drivers. Each side sees what the other one has read. They need internet, and a closed app tells nothing (see the notification in part 4)
- [ ] Calls from the website (needs a phone provider), and text messages to passengers (needs a provider)
- [ ] AI assistant
- [ ] News
- [x] Speed monitoring: the phone of the driver measures the speed during a shift, and dispatch gets an alert above the limit of the company
- [x] Report of fast driving: every shift above the limit, with the highest speed
- [x] Reports of punctuality: how often pickups and appointments were in time, for each payer, driver, level of service or day, and a list of the late trips
- [ ] The speed limit of each road (needs a maps provider)

## 9. Public site

- [x] Front page with real pictures of the dispatch board, links to sign in and register
- [ ] Name, logo, contact details and prices
- [ ] Terms and privacy policy (needs a lawyer)
- [ ] Before launch: the front page on the main domain and the product on `app.` of the same domain

## Decisions needed

| Question | Blocks |
|---|---|
| Launch country and states. Decided: USA, California first | Claims, privacy rules |
| Who pays. Decided: all ways are needed, Medicaid, brokers and private | Order of billing and claims |
| Maps provider. Google Maps is not possible: its terms forbid health data under HIPAA. Possible: Amazon Location Service (HIPAA eligible), or own servers with OpenStreetMap. Not decided, nothing is built | Addresses, route map, miles |
| Email provider. Decided: Amazon SES, with the AWS agreement for health data (BAA). Needs an AWS account and a domain | Invitations, password reset |
| Cloudflare R2 keys, and a signed BAA for patient files | Uploads |
| Apple and Google developer accounts. Decided: only after the business is registered, as a company account, so the stores show its name | The driver app in the stores. Not needed for development |
| How long to keep the positions of drivers. Now nothing is deleted | Privacy rules, size of the database |
| Product name, logo and domain | Final design, front page, launch |
