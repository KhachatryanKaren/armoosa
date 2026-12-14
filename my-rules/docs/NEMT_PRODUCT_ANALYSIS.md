# NEMT product analysis

Functional study of an existing NEMT (non-emergency medical transportation) product, as input for designing our own.

- **Product studied:** DAXTOP Medical Transport, web office app, owner role
- **Date:** 2026-12-14
- **Method:** every page in the main menu was opened, plus most sub-tabs and create forms. Forms were cancelled, nothing was saved.

## 0. Read this first

### Legal and access limits

- The signed-in account belonged to another person, shown as the owner and founder/CEO of the workspace. Confirm that person agreed to this use.
- DAXTOP's Terms of Use limit use to the customer's internal business, and prohibit copying the platform and collecting data from it without written permission.
- Treat this file as a description of **what an NEMT system must do**. Do not copy DAXTOP's code, texts, layout, icons, names or branding. Get legal advice before launch.

### How to read the labels

| Label | Meaning |
|---|---|
| (no label) | Seen directly in the product |
| **Configured** | Value set in that test workspace, not necessarily the product default |
| **Inferred** | My conclusion, not confirmed on screen |
| **Proposed** | My recommendation for our product |

Section 19 lists everything that was not examined.

---

## 1. What the product does

It runs the daily work of a company that drives patients to medical appointments: book the ride, put it on a driver's shift, track it, prove it happened, and bill the payer (Medicaid, broker, facility or private).

Main flow:

```text
Member + payer + authorization
  -> trip (single, or generated from a standing order)
  -> assigned to a run (driver + vehicle + hours)
  -> driver performs it in the driver app
  -> completed / no-show / cancelled
  -> charge calculated from the payer's rate schedule
  -> invoice or insurance claim
  -> payment, reports, audit
```

### Vocabulary

| Term | Meaning |
|---|---|
| Member | The passenger/patient |
| Trip | One passenger, one direction. A return is a second trip |
| Leg | Outbound, Return or Will-call return |
| Will-call | A return with no fixed time; the clinic calls when the patient is ready |
| Run | One driver's shift on one date, with a vehicle and hours |
| Unit | Permanent dispatch number (e.g. "12"), with a usual driver and vehicle |
| Run template | Repeating shift pattern that creates runs |
| Standing order | Repeating ride pattern that creates trips |
| Level of service | Ambulatory, wheelchair, stretcher and so on |
| Payer | Who pays for the trip |
| Authorization | Payer's approval for a number of trips in a period |
| Loaded / deadhead miles | Miles with / without the passenger on board |
| Pull-out / pull-in | Start / end of the vehicle's shift |

---

## 2. Page map

| Group | Page | Path | Sub-tabs |
|---|---|---|---|
| Operations | Overview | `/dashboard` | - |
| | Dispatch board | `/dispatch` | - |
| | Trips | `/trips` | - |
| | Runs | `/runs` | Runs, Units |
| | News | `/news` | 10+ categories |
| Scheduling | Recurring schedules | `/scheduling` | Standing orders, Run templates |
| People | Members | `/members` | - |
| | Drivers | `/drivers` | Drivers, Speeding, Credentials |
| Fleet | Vehicles | `/fleet` | Vehicles, Garages, Groups |
| | Inspections | `/inspections` | Today, Reports, Forms |
| | Running costs | `/costs` | Maintenance, Fuel, Incidents, Expenses |
| Payers & billing | Payers & rates | `/payers` | Payers, Rate schedules |
| | Invoices | `/invoices` | - |
| | Claims | `/claims` | Batches, New claims, Set-up |
| | Authorizations | `/authorizations` | - |
| Reference data | Facilities | `/facilities` | - |
| | Levels of service & reasons | `/reference` | Levels of service, No-show reasons |
| Reports | Reports | `/reports` | Trips, Not performed, Runs, Drivers, Revenue, Vehicles, Members, Adjustments |
| | Analytics | `/analytics` | Pickups & drop-offs, Driven routes |
| Administration | Team | `/team` | - |
| | Access audit | `/compliance` | Changes, Patient-record reads, Calls, Web searches |
| | Settings | `/settings` | General, Alerts, Calls & contacts, Driver app, ORCA & AI, Offices, Appearance |
| (account menu) | Profile | `/profile` | - |

### Always visible in the header

Workspace and office name, weather, local time, messages with unread count, calls, notifications with unread count, Away button (tells colleagues and locks the screen with a PIN), AI assistant, account menu (profile, settings, light/dark/system theme, support, log out). The menu has a page search on `Ctrl K`.

### Patterns shared by all list pages

- Search, status filter, row count, horizontal scroll with a fixed Actions column
- Add and edit in a modal; row menu for further actions
- Every lookup field has an inline "add new" button, so a missing payer or facility can be created without leaving the form
- Address field: search, pick on map, or type coordinates
- Empty pages explain what to do and repeat the Add button
- Bulk selection on trips, runs and drivers

---

## 3. Overview (dashboard)

- **Counters:** trips today, unassigned, will-calls, in progress. Each links to the matching page.
- **Route map:** by day, with search and filters. Marks stops in pickup order, unassigned trips, will-calls and run sequence. Can show vehicles and garages.
- **Needs attention:** for example open critical incidents.
- **Fleet and people:** active members, vehicles, drivers.
- **Weather on the routes:** forecast at the pickup/drop-off area for the time the vehicle is due. Only an approximate area is sent to the weather provider.
- **Trip list** for today and tomorrow.
- **Customize:** widgets can be added, removed, moved and resized, with separate layouts per screen size, undo/redo, and editing through the AI assistant.

---

## 4. Dispatch board

The main working screen, for one chosen day.

- Two queues on top: **Unassigned** and **Will-calls**.
- Below, one card per run: unit/run name, driver, vehicle, hours, number aboard, number of trips, next stop, lateness, then its trips in time order with status.
- Runs that pass midnight are shown on both days and marked as a night run.
- Warning on a run when something is wrong with the vehicle or driver. Seen: expired vehicle inspection, and no rated occupancy configured.

Actions per run:

| Action | Behaviour |
|---|---|
| Call driver | In-app call; shown only for some drivers |
| Change vehicle/driver for today | Unit number stays; unfinished trips move to the new vehicle and driver; a reason is recorded |
| Report a problem | Vehicle breakdown, accident, medical emergency or problem on a run, with an optional note. Alerts dispatch and creates an incident |
| Resume | Shown on a run that had already pulled in |
| Plan a run | Same form as Add run, with the date filled in |

---

## 5. Trips

**Columns:** trip number, date, pickup time, appointment time, member, pickup -> drop-off, level of service, run/driver, payer, status, charge.

**Date filter:** all, today and upcoming, today, tomorrow, this week, custom range.

**Statuses:** Scheduled, Will-call, Assigned, En route, Arrived, On board, Completed, No-show, Cancelled, Late cancel.

### Trip form

| Section | Fields |
|---|---|
| Member & date | Member*, trip date*, leg, "also create return trip" (swaps the addresses) |
| Pickup | Facility, label, address |
| Stops on the way | Extra stops for the same passenger, in order |
| Drop-off | Facility, label, address |
| Times | Pickup window start, window end, appointment time |
| Coverage | Level of service, payer, authorization, escorts, personal care attendants |
| Notes | Dispatch notes |

Rules:

- Place labels must be neutral (Home, Clinic, Hospital, Pharmacy). Patient details belong in the notes, which are stated to be encrypted.
- Personal care attendants take a seat but are not billed. Escorts can be billed.
- Other passengers sharing the vehicle are separate trips.

**Row actions:** assign to driver, edit, update status, record as done, responsible dispatchers, delete. There is also "Record an outside trip" for rides done outside the system.

### Status flow (inferred)

```text
Scheduled -> Assigned -> En route -> Arrived -> On board -> Completed
Will-call --(clinic calls)--> Assigned -> ...
Arrived -> No-show
Any status before On board -> Cancelled, or Late cancel inside the late-cancel window
```

---

## 6. Runs and units

**Runs list:** name, unit, date, hours, driver, vehicle, status. Repeating runs are grouped into one row that expands to its dates.

**Run form:** template, unit, name*, date*, driver, vehicle, attendants on the crew, vehicle group, garage, start, end, breaks, notes.

- Choosing a template or unit fills in the rest, and everything can still be changed for that day.
- Crew attendants each use a passenger seat and count toward occupancy.

**Unit form:** unit number*, description, usual driver, usual vehicle, garage, status, notes.

**Run schedule form:** name*, description, schedule mode, days* (with weekday, Mon/Wed/Fri and Tue/Thu/Sat shortcuts), start*, end*, effective from*, effective to, and the same assignment fields.

| Mode | Behaviour |
|---|---|
| Automatic | Keeps runs created two weeks ahead. Editing the schedule updates runs nobody changed by hand. A deleted run is not created again |
| Manual | Runs are created only when the user presses Generate |

---

## 7. Recurring schedules

**Standing orders:** member*, pickup, drop-off, days*, effective from*/to, pickup window, appointment time, optional return leg, level of service, payer, authorization, escorts, attendants, notes. Trips are created with "Generate trips". Typical use is dialysis three times a week.

**Run templates:** the same schedules as in section 6.

---

## 8. Members

**Columns:** name, date of birth, member ID, phone, level of service, payer, status. Members with an alert show a badge.

| Section | Fields |
|---|---|
| Identity | First name*, middle name, last name*, member ID (Medicaid, plan or broker), date of birth, sex, preferred language |
| Contact | Phone, mobile, home address, mailing address |
| Transport needs | Level of service, weight (checked against stretcher/lift), requires attendant, escorts, personal care attendants, mobility notes |
| Coverage | Home facility, payer, policy number |
| Notes & alerts | Alert shown to dispatchers and drivers |
| Staff only | Private comment (never shown to drivers), medical notes |

The home facility also controls which clinic staff can see the member, when facility-limited access is used.

---

## 9. Drivers

**Columns:** driver, phone, usual vehicle, license expiry, driving status, driver app access.

**Form:** first name*, last name*, employee number, phone, email (receives the app invite), hire date, switch to disable the Urgent button, license number/class/expiry, home base, usual vehicle, notes.

**Row actions:** profile and documents, driver app access, responsible dispatchers, delete.

**Credentials:** driver*, type*, reference, issued by, issued on, expires on*, document link, notes. Types: driver's license, medical examiner certificate, drug screen, defensive driving, CPR/first aid, background check, TB test, HIPAA training, other.

**Speeding:** totals by driver and a list of episodes. Off until the owner enables it.

---

## 10. Vehicles

**Columns:** fleet number, plate, capacity, lift, group, garage, inspection due, status.

| Section | Fields |
|---|---|
| Identity | Fleet number, plate*, make, model, year, VIN |
| Capacity | Configurations, ambulatory seats, wheelchair positions, stretcher positions, lift |
| Assignment | Group, garage, odometer, fuel type |
| Compliance | Insurance expiry, registration expiry, inspection due, notes |

**Configurations** describe each way the vehicle can be set up. A run uses one, and dispatch checks every pickup and drop-off against it. Without one, only seats and positions are used and total occupancy is not checked.

**Garages:** name*, type (garage, parking lot, depot, workshop, other), address, spaces, phone, contact, hours, notes.
**Groups:** name*, color, notes.
Each vehicle also has a history of odometer readings and inspections.

---

## 11. Inspections

- **Today:** each unit with its before-shift and after-shift inspection. Dispatch can let a driver start without one, with a reason.
- **Reports:** date, vehicle, driver, type, result (passed, defects, critical defect), source, status (open, resolved).
- **Forms:** a form builder with versions.

Form settings: name*, when* (before/after shift), mandatory, which vehicles, maximum photo age (**Configured:** 60 minutes), status.

| Question type | Options |
|---|---|
| Pass / fail | Critical, allow N/A, photo when failed, comment when failed |
| Odometer | Lowest, highest, unit, photo |
| Fuel level | Gauge type, lowest level to go out, photo |
| Photo | Which side of the vehicle |
| Number, text, one choice, several choices, signature, section title | - |

Any question can be required or limited to vehicles with a lift. **Failing a critical question takes the vehicle out of service until dispatch clears it.**

The pre-trip form covers: walk-around photos, odometer and fuel, safety checks (brakes, steering, tires, lights, belts, horn, wipers, mirrors, warning lights), passenger equipment (lift, wheelchair securements, belt cutter, extinguisher, first-aid and spill kits, climate, cleanliness), and signature.

---

## 12. Running costs

| Tab | Fields |
|---|---|
| Maintenance | Vehicle*, date*, service, odometer, cost, vendor, next due date, next due odometer, notes |
| Fuel | Vehicle*, driver, date*, gallons, cost, odometer, station, notes |
| Incidents | Date*, vehicle, driver, trip, type, severity, description, action taken, reported to |
| Expenses | Date*, category, amount*, vehicle, driver, vendor, notes |

Incident types: collision, passenger injury, vehicle damage, complaint, equipment failure, other. Severity: low, medium, high, critical.

---

## 13. Payers, rates and authorizations

### Payer

- **Basics:** name*, type (Medicaid, Medicare, managed care, broker, facility, private pay, other), requires authorization, payer identifier, rate schedule, contact, phone, email, billing notes.
- If authorization is required, a trip cannot be assigned without a valid one.

**No-show rules per payer:**

| Rule | Options |
|---|---|
| Pays for no-shows | Yes / no |
| Minimum wait | Minutes; empty uses the company setting |
| Wait counts from | Arrival but not before the window opens / actual arrival |
| Late arrival grace | Minutes after the window; later arrivals cannot be billed |
| Evidence | None / driver's phone at pickup (within 250 m) / attempt to reach passenger / both |
| No recorded arrival | Never billable / billable with an approved exception / always billable |

An exception must be approved by a different person who has permission to correct trips.

**Claim rules per payer:** filing code, place of service, one claim per passenger per day or per trip, mileage rounding (tenth or whole mile, rounded up), origin/destination modifier, send addresses, default diagnosis allowed, mailing address.

### Rate schedule

Base fare, per loaded mile, per deadhead mile, minimum fare, free wait minutes, price per wait minute, no-show fee, late-cancel fee, escort fee, and a HCPCS code for the charge types.

**Worked example** from a paid test invoice:

| Line | Units | Rate | Amount |
|---|---|---|---|
| Base fare (A0130-UJ) | 1 | $50.00 | $50.00 |
| Loaded miles (A0425) | 6.21 | $3.26 | $20.24 |
| Wait minutes | 15 | $0.50 | $7.50 |
| Escort | 1 | $10.00 | $10.00 |
| **Total** | | | **$87.74** |

### Authorization

Member*, payer*, number, level of service, valid from/to, trips authorized (empty = unlimited), diagnosis codes (ICD-10-CM, stated to be encrypted), notes. The list shows trips left and a status such as Active or Exhausted.

---

## 14. Invoices and claims

### Invoices

1. Choose payer, period, payment terms (30 days shown) and a note, then create a **draft**.
2. Issue it. It gets a number such as `INV-2026-0001` and a due date.
3. Export PDF or spreadsheet, or send to the payer.
4. Record payments (date, amount, method, reference) until the balance is zero.
5. **Void** if wrong, then bill again.

List totals: number of invoices, balance due, overdue. A trip on an issued or paid invoice cannot be changed.

### Insurance claims

- Choose payer, period and format; the system shows which finished trips can be claimed.
- Output: **837P** electronic file or printed **CMS-1500** form, grouped in batches.
- Set-up: billing provider (name, NPI, tax ID, taxonomy `343900000X`, address with ZIP+4, signature on file), clearinghouse IDs, test/production switch, and print alignment for the paper form.
- The page lists every missing or invalid set-up field.

---

## 15. Reference data

**Facilities:** name*, type (dialysis, hospital, clinic, imaging, pharmacy, residence, adult day care, rehab, other), address, address confidence (verified, approximate, unverified), phone, contact, hours, typical stop time, origin/destination letter for claims, notes.

**Levels of service:** name*, code, position type (ambulatory, wheelchair, stretcher), capacity units used, requires lift, requires attendant, maximum weight, sort order.

**No-show reasons:** code*, label*, billable, sort order.

| Reason seen | Billable |
|---|---|
| Member not at the pickup | Yes |
| Member not ready in time | No |
| Member refused | No |
| Cancelled at the door | No |
| Wrong address | No |
| Facility did not release the member | No |

---

## 16. Reports and analytics

Reports cover at most 92 days and export to Excel.

| Report | Main content |
|---|---|
| Trips | Full trip list with miles, source of miles, charge, corrected flag |
| Not performed | Reason, who recorded arrival, minutes waited, billable, rule applied |
| Runs | Hours, pull-out/in, trips, help given, miles, driven miles, revenue |
| Drivers | Runs, trips, no-shows, cancellations, miles, revenue per mile |
| Revenue | Table or charts, grouped (for example by run), loaded/empty miles |
| Vehicles, Members | Directory exports |
| Adjustments | Manual corrections |

**Adjustments** never overwrite the calculated figure. Both are shown side by side. An adjustment needs a reason, can be reversed but not edited, and is written to the audit log.

**Analytics:**

- *Pickups & drop-offs:* density map by volume or peak hour, filtered by date, hour, weekday, payer, level of service and driver.
- *Driven routes:* recorded drives split into to-pickup, with passengers and free driving.

**News:** industry feed (regulations, bills, enforcement, weather alerts, recalls, health policy), filtered by the states the company serves.

---

## 17. Team, permissions and audit

**Roles:** Owner (everything), Admin, Employee, Driver (driver app only). An invitation is valid for 24 hours.

Permissions are set per area as View / Edit / Delete.

| Preset | Edit access | View only |
|---|---|---|
| Admin | Nearly all areas, with delete on most | News, AI assistant, speeding |
| Dispatcher | Dispatch, trips, runs | Drivers, vehicles, payers, authorizations, facilities, levels of service, news, AI, messenger |
| Scheduler | Trips, runs, recurring schedules | Payers, authorizations, facilities, levels of service, news, messenger |
| Billing | Payers, authorizations, invoices, reports | Trips, runs, news, messenger |
| Fleet manager | Drivers, vehicles, running costs | Reports, news, messenger |

Rules:

- Nobody can grant access they do not have.
- Edit or delete automatically includes view.
- Sensitive rights must be ticked one by one: assign responsible dispatchers, adjust reports, correct finished trips, AI provider settings.
- Members, invoices and the access audit are marked as patient data. The product says patient data is never part of a preset, yet the Billing preset did include invoices.

**Access audit** (asks for the password again): records every change with before/after values, person, time, browser, address and reason; also patient-record reads, calls and web searches. Entries cannot be edited or deleted, even by the owner. Each day is sealed, with an integrity check.

---

## 18. Settings (business rules)

Values are **Configured**, not confirmed defaults.

| Setting | Value | Effect |
|---|---|---|
| Pickup window | 15 min | Used when the trip does not say |
| Stop (dwell) time | 15 min | Space stays occupied until it ends |
| Will-call expiry | 6 h | Alerts dispatch, cancels nothing |
| Late-cancel window | 24 h | Later cancellations are billed as late |
| On-time tolerance | 15 min | Then the run is flagged late |
| Late start of last night's run | 6 h | Afterwards dispatch must allow it |
| No-show before arrival | Allowed, not billable | - |
| Correcting finished trips | Allowed with a reason | Original kept, charge recalculated, trip marked edited |
| Pickup-soon alert | 31 min | Trip has no driver or driver has not left |
| Appointment-at-risk alert | 30 min | Member not on board yet |
| Repeat late alert | 15 min | Once |
| Email if unhandled | 10 min | Goes to owner and dispatch leads |
| Will-call wait alert | 45 min | Released but no driver |
| No-show wait | 5 min | Driver must wait before marking |
| Off-address alert | 820 ft | Alerts only, never blocks the driver |
| Keep recorded drives | 1 year | Older ones deleted daily |

Also: timezone, currency, miles/km, service states.

**Calls:** who rings when a driver calls (everyone or the responsible dispatcher), whether drivers can call dispatchers by name, and driver-to-driver calls during an assist.

**Speed monitoring (off):** speeding = 16 km/h over the limit for 30 s; severe = 32 km/h over for 10 s; any road above 129 km/h; alert after 3 episodes in a shift. Drivers see a notice first.

**AI assistant:** acts with the user's own permissions; every change needs confirmation; the provider can be chosen; patient data is withheld from a provider without a BAA (HIPAA business associate agreement). A voice version exists for drivers.

**Offices:** staff can be assigned to one office; unassigned staff work with all.

**Profile:** photo, job title, documents, theme, text size and weight, language (English, Spanish), units, screen PIN.

### Driver app (known only from the office side)

Own runs and trips only, step-by-step status recording, turn-by-turn navigation, pre- and post-shift inspections with photos, selfie with a consent notice, calls to dispatch, urgent button, voice assistant, GPS recording on shift.

---

## 19. Not examined

- Driver app itself
- Contents of the access audit (password required)
- Completed-trip detail, trip edit, allowed status changes
- Generate trips / Generate runs (could have created records)
- Assigning a trip, and the live board during a working day
- "Record an outside trip" form: my click showed the normal Add trip form, so its own fields are unconfirmed
- Issuing an invoice, a real claim batch, recording a payment
- Messages, calls and notification panels; personal notification settings
- Plans, pricing and the sign-up flow
- Facility or payer portals, broker integrations, public API: none seen in the menu, not confirmed absent

---

## 20. Weak points we can do better

Seen in the test workspace, which may contain deliberate test data:

1. An authorization past its end date still shows Active.
2. An expired credential still has the status Valid.
3. Phone fields accept any text.
4. No sanity check on fuel: over 2,600 gallons for $12 was accepted.
5. Trips dated 2003 were accepted.
6. A payment dated in the future was accepted.
7. Trip miles looked unrealistic (over 13,000 miles for 82 trips).
8. One report column shows an internal code instead of a name.
9. On a narrow screen, most tables need horizontal scrolling.

---

## 21. Proposed data model

```text
Company 1-n Office, User, Payer, Facility, Vehicle, Driver, Member
Member 1-n Trip, StandingOrder, Authorization
StandingOrder 1-n Trip
RunTemplate 1-n Run            Unit 1-n Run
Run n-1 Driver, Vehicle        Run 1-n Trip
Trip 1-n TripStop, TripEvent   Trip n-1 Payer, Authorization, LevelOfService
Payer n-1 RateSchedule
Trip 1-n ChargeLine            Invoice 1-n ChargeLine, Payment
ClaimBatch 1-n Claim 1-n Trip
Vehicle 1-n Configuration, Inspection, Maintenance, Fuel, Incident
InspectionForm 1-n FormVersion 1-n Question
Driver 1-n Credential, Document
AuditEvent (append-only), ReportAdjustment (append-only)
```

Design decisions to take early:

- Every table belongs to a company, and access is enforced on the server.
- Save the rate used on each charge line, so later price changes do not alter old trips.
- Store trip status changes as events with time, person and GPS position.
- Store times in UTC plus the company timezone; support runs past midnight.
- Audit log is append-only from day one.
- Patient data encrypted, and every read logged.

## 22. Proposed build order

| Phase | Scope |
|---|---|
| 1. Foundation | Companies, login, roles and permissions, audit log, settings |
| 2. Master data | Members, drivers, vehicles, facilities, payers, rates, levels of service |
| 3. Operations | Trips, runs, dispatch board, will-calls, standing orders, run templates |
| 4. Driver app | Shift, trip steps, GPS, no-show evidence, inspections |
| 5. Billing | Charges, authorizations, invoices, payments |
| 6. Claims | 837P, CMS-1500, clearinghouse |
| 7. Insight | Reports, analytics, alerts |
| 8. Extras | Calls, messaging, AI assistant, news, speed monitoring |

**First usable version:** phases 1-5. Claims are needed early if the first customers bill Medicaid directly.

## 23. Questions to answer before building

1. Which country and states do we launch in? This decides privacy law and billing formats.
2. Who pays the first customers: Medicaid, brokers or private?
3. Are broker integrations needed at launch?
4. Driver app: native or web-based?
5. Which maps and routing provider?
6. Which hosting and vendors will sign a BAA, if we handle US patient data?
7. What will we do clearly better than existing products?
