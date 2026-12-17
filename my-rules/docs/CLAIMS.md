# Insurance claims

A claim asks Medicaid, Medicare or a health plan to pay for a trip. It goes out as an 837P file (X12 005010X222A1) that a person uploads to the payer or to a clearinghouse.

## From a trip to a file

1. The trip is finished and has a checked price (`TripCharge`).
2. `prepareClaim` in `packages/domain/src/claims.ts` turns it into a claim, or returns every problem at once.
3. `joinClaims` puts the trips of one passenger and one day together, when the payer wants it.
4. `ClaimService.create` gives numbers and saves the batch. The content is encrypted, because it has diagnoses. It is a copy, so later changes of records do not touch it.
5. `write837P` in `claim-file.ts` writes the file from the saved content at each download, without cancelled claims.

## Rules

- A trip is billed once: on an invoice or on a claim. The database also checks it (`trip_charge_billed_once`).
- A trip on a claim cannot be changed. Cancel the claim first.
- A test file bills nothing. A new company starts with test files.
- Cancelling a claim here does not cancel it at the payer.
- A claim never changes a price. Rounding of miles and blocks of waiting time belong to the rate schedule, so the price of the trip, the invoice and the claim are always the same.
- A code that was empty when the price was saved is taken from the rate schedule of today.

## Plans have different rules

Nothing about one plan is fixed in the code. These are settings of the payer or of the rate schedule. Check them with the plan before the first real file.

| Source | What it says |
|---|---|
| [Health Plan of San Joaquin](https://www.hpsj.com/ground-emergency-transportation-and-non-emergency-transportation-billing-and-documentation-requirements/) | A0130 and A0380 for wheelchair vans, place of service 41, UJ from 7 p.m. to 7 a.m., several trips of a day need times and addresses |
| [IEHP](https://www.iehp.org/content/dam/iehp-org/en/documents/medi-cal/nemt-billing-guidelines/NEMT-Billing-Guidelines_EN.pdf) | Read only as a search result: A0130-TP for a no-show, A0420 for waiting, A0424 for attendants |
| Partnership HealthPlan of California, 837P companion guide 1.1 (2014) | Order of the file, pickup and drop-off addresses for NEMT, test files with `TEST` in the name |

## Not proven yet

- No payer or clearinghouse has checked a file. The tests compare it with a file written by hand from the guides.
- The Medi-Cal provider manual could not be opened, so its rules are not checked.
- The night modifier looks at the pickup time and is added only to the base code.
- The file has no referring provider and no ambulance details.
