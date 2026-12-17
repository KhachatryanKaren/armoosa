# Insurance claims

A claim asks Medicaid, Medicare or a health plan to pay for a trip. It goes out as an 837P file (X12 005010X222A1) that a person uploads to the payer or to a clearinghouse.

## From a trip to a file

1. The trip is finished and has a checked price (`TripCharge`).
2. `prepareClaim` in `packages/domain/src/claims.ts` turns it into a claim, or returns every problem at once.
3. `joinClaims` puts the trips of one passenger and one day together, when the payer wants it.
4. `ClaimService.create` gives numbers and saves the batch. The content is encrypted, because it has diagnoses. It is a copy, so later changes of records do not touch it.
5. `write837P` in `claim-file.ts` writes the file from the saved content at each download, without cancelled claims.
6. `fillClaimForms` in `claim-form.ts` fills in the paper form CMS-1500 (02/12) from the same saved content.

## Paper form

Only the text is printed, on original red forms that the company buys. We do not copy the form itself.

- The form has 10 characters to an inch and 6 lines to an inch. `FormMark` has the line and the column of each text. Line 1 is at the top edge of the paper, column 1 starts 0.25 inches from the left edge.
- Lines and columns are from the [Medicare Claims Processing Manual, chapter 26](https://www.cms.gov/regulations-and-guidance/guidance/manuals/downloads/clm104c26.pdf). Its table is for the form 08/05 and starts 7 lines lower. The places of the new boxes for diagnoses were measured on the picture of the form 02/12 in the [NUCC manual](https://www.nucc.org/images/stories/PDF/1500_claim_form_instruction_manual_2025_07-v13.pdf), which also has the rules for each box.
- A sheet has six services. The services of one trip stay together when they fit. Each sheet has its own total in box 28.
- A name or address may be cut. A number that does not fit is left out and shown on the page, so a person writes it by hand.
- Medicare: boxes 4, 6 and 7 stay empty. Box 11 is written by hand, because it confirms that somebody has checked for other insurance.
- Boxes 10a to 10c always say no. The app does not know about accidents.
- Box 31 is signed by hand.
- A test file has no paper forms.
- The alignment of the printer is saved in the browser, because it belongs to the printer.

## Rules

- A trip is billed once: on an invoice or on a claim. The database also checks it (`trip_charge_billed_once`).
- A trip on a claim cannot be changed. Cancel the claim first.
- A test file bills nothing. A new company starts with test files.
- The doctor who ordered the transport is saved on the authorization. The claim has the doctor only with a last name and a correct NPI. The payer decides whether a trip without a doctor is ready.
- The doctor is always sent as the referring provider (`DN`). The ordering provider (`DK`) is not supported yet. Ask the payer which one it wants.
- Cancelling a claim that the payer does not have, or has refused, happens only here. For all others there is a cancellation file.
- A claim never changes a price. Rounding of miles and blocks of waiting time belong to the rate schedule, so the price of the trip, the invoice and the claim are always the same.
- Codes and prices come from the rate schedule of the payer. A level of service can have another one for the same payer (`LevelRate`), for example `A0428` for ambulances and `A0130` for wheelchairs.
- A code that was empty when the price was saved is taken from the rate schedule of today.

## Ambulances

A trip is an ambulance ride when its level of service says so (`LevelOfService.isAmbulance`). Wheelchair and litter vans are not ambulances, and their claims stay without these details.

- The reason, the conditions of the passenger and the purpose of the stretcher are on the authorization, like the doctor. The weight is on the member. Conditions and purpose are encrypted.
- `CR1` in the file has the weight, the reason (A to E) and the distance. It is required for every ambulance ([X12 RFI 1951](https://x12.org/resources/requests-for-interpretation/rfi-1951-ambulance-transport-tr3-note)). A line has its own `CR1` only when its distance is different ([X12 RFI 2032](https://x12.org/resources/requests-for-interpretation/rfi-2032-5010x222a1-cr1-loop-23002400)).
- `CRC*07` has the conditions. It is left out when there are none ([X12 RFI 1042](https://x12.org/resources/requests-for-interpretation/rfi-1042-2300-crc03-codes)). Partnership HealthPlan wants it on every ambulance claim, so the form has a hint.
- The codes and their meaning are from [Stedi](https://stedi.com/docs/healthcare/claims-code-lists), and the order of the rows from the open source map [pyx12](https://raw.githubusercontent.com/azoner/pyx12/master/pyx12/map/837.5010.X222.A1.xml). The official guide of X12 must be bought and was not read.
- Distance: the billed miles, or the saved ones when miles have no price. Up to the next tenth, and from 100 miles up to the next whole mile, like Medicare wants its units (chapter 26, item 24G).
- The addresses are always in the file, also when the payer does not want them for vans.
- An ambulance and a van are never on the same claim.
- On paper, Medicare wants the ZIP code of the pickup in box 23 (chapter 26, item 23). The authorization number has no room there then. The other details have no box on the form.
- An authorization can have a number of the company (`isOwnNumber`), when the payer gave none but the doctor, the diagnoses or the ambulance must be saved. This number is never on a claim.

Not supported: several passengers in one ambulance (`QTY*PT`), a round trip as one service, the date of admission to a hospital (`DTP*435`, which Partnership HealthPlan wants on ambulance claims), and another taxonomy for ambulances than for vans.

## Answers and corrected claims

- A person enters what the payer says (`ClaimAnswer`): accepted, refused or paid. `claimStanding` in `claim-answers.ts` puts the answers of a claim together, ordered by their date. A refusal after a payment means that the payer took the money back.
- Only a file that is marked as sent can have answers. A wrong entry is taken back with a reason and stays visible.
- `Claim.answer`, `paid` and `payerNumber` are saved results of these answers. Only `ClaimAnswerService` writes them.
- A claim that the payer already has cannot simply be sent again: it would be a duplicate. "Correct claim" frees its trips and marks them with `TripCharge.correctsClaimId`. Their next claim replaces the old one: frequency code 7 and `REF*F8` in the file, box 22 on paper. It needs the claim number of the payer.
- The new claim must have all trips of the old one that can still be billed. Until then the trips are not ready (`correction`).
- When another payer pays the trip now, the new claim is a normal one. The old claim must then be cancelled at the old payer.
- Medicare takes only original claims. Its [837P companion guide](https://www.cms.gov/Regulations-and-Guidance/Guidance/Transmittals/2018Downloads/R2050OTN.pdf) says that every other value of `CLM05-3` is rejected, and box 22 stays empty on paper. So the app does not correct or cancel a Medicare claim (`takesClaimChanges`).
- Every change of a file waits for the lock of its batch (`lockBatch`).

## Cancelling a claim at the payer

- `ClaimVoidService` creates a file (`ClaimBatch.isVoid`) with one new claim for each old one: the same content from the saved file, frequency code 8 and the claim number of the payer in `REF*F8`, on paper in box 22. [VA](https://department.va.gov/vha/community-care/claims-corrections-and-voids/) wants the content to be identical. The way to the receiver is the one of today.
- The old claim counts as cancelled at once. Its trips stay on it until the file is marked as sent. A new claim before that would be refused as a duplicate.
- Then the trips are free, and their next claim is a normal one, because nothing is left to replace.
- When the file is taken back before it was sent, the old claim counts again with its payments. When the payer does not cancel the claim, the claim of the cancellation is taken back. The old claim is then like one that waits for a correction, and can be cancelled or replaced again.
- The answer "accepted" means that the payer has cancelled the old claim. In an 835 file it is the reversal (status 22) of the old claim.
- A refused claim cannot be cancelled at the payer. State programs say so ([Tennessee](https://www.tennessee.gov/content/dam/tn/tenncare/documents/voidsandreplacements.pdf), read only as a search result).

## Answer file of a payer (835)

A person chooses the 835 file (X12 005010X221A1), sees what it would change, and saves it. The file is not kept, because it has health details of patients.

- `read835` in `remittance.ts` reads the file. The first row says which signs divide it. A file without its end is refused. A wrong count of rows is only a warning: two official X12 examples have one.
- `matchRemittances` in `remittance-match.ts` finds our claims by their number and decides for each answer. `ClaimAnswerFileService` runs it twice: for the check, and again behind the locks when it is saved.
- The amount decides, not the status: payers also send refused claims as "processed" (1, 2, 3) with 0 paid ([X12 RFI 1423](https://x12.org/resources/requests-for-interpretation/rfi-1423-835-clp02-claim-status-code-4)). Status 22 takes an earlier payment back. Statuses that we could not confirm go to a person.
- Payments of the claims minus the adjustments of the payer (`PLB`) are the money in the bank ([BCBSIL](https://www.bcbsil.com/docs/provider/il/claims/payment/plb-segment-on-era.pdf)). A positive adjustment makes the payment smaller. Adjustments are shown, not saved.
- The numbers of claims start with 1 in every company, so a payment with another NPI and tax ID is not saved.
- The same answer is never saved twice: same claim, kind, amount and number of the payment. An entry by hand with the same amount and without a number counts as the same.
- When one answer for a claim does not fit, nothing is saved for this claim. The other claims are saved.
- The note of an answer has the codes of the payer, for example `CO-197 60.00`. `CLP-22` is the status of the claim. The page explains the usual codes in our own words (`claims.reasons`). The official texts belong to X12, so we do not copy them.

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
- No payer has cancelled a claim with our file. The guide of Partnership HealthPlan from 2014 lists only the code for original claims, so ask each plan first.
- No 835 file of a real payer has been read. The official X12 examples 1 to 4 and 6 were read correctly.
- The paper form was compared with the picture in the manual, not printed on a real red form. No payer has read one.
- The night modifier looks at the pickup time and is added only to the base code.
- No payer has checked a claim for an ambulance. Nothing that we could read says whether Medi-Cal wants ambulance details for vans too.
