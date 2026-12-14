# Ameriabank vPOS 3.1 — ինտեգրացիայի ձեռնարկ

> Այս փաստաթուղթը նախատեսված է **Ameriabank**-ի միացման համար։ Բոլոր նյուանսները (API տիպեր, օրենագրի սխալներ, success-ի ճանաչում) ներառված են, որպեսզի նոր նախագծում ինտեգրացիան աշխատի առաջին փորձից։
>
> **Պաշտոնական API նկարագրություն:**  
> provider specification AmeriaBank vPOS 3.1 API Protocol Description, version 3.1, English and Armenian editions (request the current document from the provider; not stored in the template)։ Այն, ինչ չկա այս տարբերակում, նշված է «⚠️ սեփականատերը պետք է հաստատի»։
>
> **Վճարման հաստատման ընդհանուր կանոններ.** `01-GENERAL-RULES.md` §2.1–§2.4 — պարտադիր։

---

## 1. Ընդհանուր

- **Պրոտոկոլ:** REST, JSON (Content-Type: `application/json; charset=utf-8`).
- **Կապ:** Միացումը ստանում եք Ameriabank-ից (ClientID, Username, Password).
- **Լեզու Pay ֆորմայի:** `lang`: `en`, `am` (հայերեն), `ru`.

### 1.1 Հիմնական URL-ներ (առանց trailing slash)

| Միջավայր | Base URL |
|----------|----------|
| **Test** | `https://servicestest.ameriabank.am/VPOS` |
| **Live** | `https://services.ameriabank.am/VPOS` |

Ընտրությունը՝ env-ով (տես բաժին 2).

---

## 2. Environment variables

Յուրաքանչյուր նախագծում ավելացրեք.

```env
# --- Ameriabank vPOS ---
AMERIA_TEST_MODE=true
# Test
AMERIA_CLIENT_ID=
AMERIA_USERNAME=
AMERIA_PASSWORD=
# Live (production)
AMERIA_LIVE_CLIENT_ID=
AMERIA_LIVE_USERNAME=
AMERIA_LIVE_PASSWORD=
# App URL for callbacks (no trailing slash)
APP_URL=https://yoursite.com
```

- **Test:** `AMERIA_TEST_MODE=true` → օգտագործվում են `AMERIA_CLIENT_ID`, `AMERIA_USERNAME`, `AMERIA_PASSWORD` և test base URL.
- **Live:** `AMERIA_TEST_MODE` ≠ `true` → `AMERIA_LIVE_*` և live base URL.

---

## 3. Դրամի կոդեր (Currency)

vPOS-ը աշխատում է **ISO 4217 numeric** արժեքներով.

| Կոդ | Արժեք | Առք/Վաճառք |
|-----|--------|------------|
| AMD | `051` | default |
| EUR | `978` | |
| USD | `840` | |
| RUB | `643` | |

Պարտադիր չէ Currency ուղարկել; default = AMD (051).

---

## 4. Ինտեգրացիայի հոսք (workflow)

1. Հաճախորդը հաստատում է պատվերը → ստեղծվում է Order + վճարման փորձ (attempt) (provider: `ameriabank`, status: `pending`)՝ **նոր եզակի** `OrderID`-ով, `Opaque`-ով, գումարով և արժույթով։
2. **InitPayment** — պատվերը գրանցվում է vPOS-ում, ստացված `PaymentID`-ն պահպանվում է փորձի մեջ։
3. Redirect օգտատիրոջը bank Pay page:  
   `{baseUrl}/Payments/Pay?id={PaymentID}&lang={lang}`.
4. Օգտատերը վճարում է բանկի ֆորմայում; 3D Secure եթե պահանջվի.
5. Բանկը redirect է անում **BackURL**-ով (GET) + query params.
6. **Չվստահել URL params-ին.** Պարտադիր **GetPaymentDetails**՝ պահպանված փորձի `PaymentID`-ով — ստատուսը որոշվում է միայն API պատասխանով։
7. Հաջողություն ըստ §7-ի + `OrderID`, `Amount`, `Currency` համընկնում փորձի հետ → order `paymentStatus = paid`, payment `status = completed`, cart clear (եթե logged-in)։\
   Վերջնական մերժում (§7.2) → `paymentStatus = failed`; ցանկացած անորոշ արդյունք → `needs_review` (`01-GENERAL-RULES.md` §2.2)։

---

## 5. InitPayment

**Endpoint:** `POST {baseUrl}/api/VPOS/InitPayment`

### 5.1 Request body (JSON)

| Параметр | Տիպ | Պարտադիր | Նկարագրություն |
|---------|-----|----------|-----------------|
| ClientID | string | Yes | Merchant ID |
| Username | string | Yes | Merchant user |
| Password | string | Yes | Merchant password |
| OrderID | **integer** | Yes | **Միայն ամբողջ թիվ**, եզակի յուրաքանչյուր փորձի համար (Unique ID of the transaction)։ Տե՛ս ստորև |
| Amount | number | Yes | Գումար |
| Currency | string | No | 051 / 978 / 840 / 643 |
| Description | string | Yes | Օր. "Order #12345" |
| BackURL | string | No, բայց **խորհուրդ** | URL վերադարձի հետ (success/fail — միևնույն URL-ը, արդյունքը GetPaymentDetails-ով) |
| Opaque | string | No | **Խորհուրդ:** փորձի ներքին id — callback-ում համեմատելու համար պահպանված արժեքի հետ |
| lang | string | No | en / am / ru (Pay page) |
| Timeout | integer | No | Session վայրկյան (max 1200, default 1200) |

**Կարևոր.**  
- `OrderID` — API-ն սպասում է **integer**։ Տրամադրել **եզակի ամբողջ թիվ յուրաքանչյուր փորձի համար** (օր. DB sequence) և պահպանել փորձի մեջ։ **Չօգտագործել hash** (`% N`). collision-ի դեպքում երկու պատվեր կստանան նույն OrderID-ն։ Նույն OrderID-ով կրկնակի InitPayment-ը կարող է վերադարձնել `01` (Order already exists)։ ⚠️ OrderID-ի թույլատրելի միջակայքը սպեցիֆիկացիայում նշված չէ — սեփականատերը պետք է հաստատի բանկի հետ։\
- `Opaque` — չխառնել OrderID-ի հետ։ Opaque = փորձի ներքին id (string)։ Callback-ում `opaque`-ը **միայն համեմատվում է** պահպանված արժեքի հետ, փորձը գտնելու բանալին `paymentID`-ն է (§6.2)։

### 5.2 Response (JSON)

| Параметр | Տիպ | Նկարագրություն |
|---------|-----|-----------------|
| PaymentID | string | Օգտագործել Pay page redirect-ում և GetPaymentDetails-ում |
| ResponseCode | **integer** | **Success = 1** (ոչ "1", այլ number 1) |
| ResponseMessage | string | Սխալի դեպքում նկարագրություն |

Success: `ResponseCode === 1` և `PaymentID` present.

### 5.3 Pay page redirect

Օգտատիրոջը ուղարկել.

```
GET {baseUrl}/Payments/Pay?id={PaymentID}&lang={lang}
```

`lang`: `en` | `am` | `ru`.

---

## 6. BackURL callback — **կրիտիկական նյուանսներ**

Վճարումից հետո բանկը redirect է անում **BackURL**-ով (GET). Query parameters (պաշտոնական doc):

| Parameter | Նկարագրություն |
|-----------|-----------------|
| orderID | Transaction ID (string) |
| **resposneCode** | **Օրենագրի սխալ.** Գրված է **resposneCode** (ոչ responseCode). Success = `00` |
| paymentID | Unique payment ID |
| opaque | Նույնը, ինչ InitPayment-ում ուղարկել եք (order id) |

### 6.1 ⚠️ Ոչ միայն URL-ին չհավ trust

- URL-ի `resposneCode=00`-ը **բավարար չէ** վճարումը հաստատելու համար (հնարավոր է կեղծ/replay)։
- **Միշտ** callback-ում կանչել **GetPaymentDetails** պահպանված `PaymentID`-ով և success/fail որոշել **միայն** GetPaymentDetails-ի պատասխանով։

### 6.2 Callback-ում անել

1. Վերցնել `paymentID`, `orderID`, `opaque` (եթե բացակայում են → error redirect, վիճակը չի փոխվում)։
2. DB-ում գտնել փորձը **ճշգրիտ** `paymentID`-ով։ Չգտնվեց → error redirect առանց մանրամասների։
3. `orderID` և `opaque` պետք է հավասար լինեն փորձի պահպանված արժեքներին. անհամապատասխանություն → `needs_review`։
4. `GetPaymentDetails` — պահպանված `PaymentID`-ով։
5. Որոշումը՝ ըստ §7-ի։ Success → order paid, payment completed, cart clear; redirect success page։\
   Fail → `failed`, redirect error page։ Անորոշ → `needs_review`, redirect «վճարումը ստուգվում է» էջ։

Փորձ գտնել `opaque`-ով, գումարով կամ «վերջին pending պատվերով» — արգելված է (`01-GENERAL-RULES.md` §2.3)։

---

## 7. GetPaymentDetails — success-ի ճանաչում

**Endpoint:** `POST {baseUrl}/api/VPOS/GetPaymentDetails`

**Request:**  
`{ "PaymentID": "<պահպանված PaymentID>", "Username": "...", "Password": "..." }`

**Response** — շատ դաշտեր։ Որոշման համար կարևորները (vPOS 3.1, PaymentDetailsResponse). `ResponseCode` (string, successful = `00`), `OrderStatus` (integer, Table 2), `PaymentState` (string), `OrderID`, `Opaque`, `Amount`, `DepositedAmount`, `RefundedAmount`, `Currency`։

### 7.1 ResponseCode

- Սպեցիֆիկացիա. success = **`"00"`** (string)։
- Համեմատել **միայն ճշգրիտ** `"00"`-ի հետ։ Չօգտագործել `startsWith("00")`, չնորմալացնել `0` / `"0"` → `"00"`։ Այլ ձևաչափ → `needs_review` (⚠️ եթե բանկը փաստացի այլ ձևաչափ է վերադարձնում, սեփականատերը պետք է այն հաստատի բանկի պաշտոնական փաստաթղթով)։

### 7.2 OrderStatus / PaymentState

**Table 2. Payment State Values (vPOS 3.1):**

| Payment State | Order Status Code | Description (spec) | Մեր ստատուսը |
|---------------|-------------------|--------------------|---------------|
| payment_started | 0 | Order is registered but not paid | `pending` |
| payment_approved | 1 | Amount of the order was preauthorized | `pending` — **ոչ** `paid` (two-stage. պետք է ConfirmPayment և ստատուս 2) |
| **payment_deposited** | **2** | **Amount successfully authorized** | `paid`-ի թեկնածու (տե՛ս ստորև) |
| payment_void | 3 | Authorization cancelled | `cancelled`՝ միայն cancel հոսքում. վճարման հոսքում → `needs_review` |
| payment_refunded | 4 | Amount of the transaction was refunded | **Վերադարձ, ոչ հաջող վճարում**. վճարման հոսքում → `needs_review` |
| payment_autoauthorized | 5 | Authorization via ACS of the issuer bank | `pending` (⚠️ իմաստը սեփականատերը պետք է հաստատի) |
| payment_declined | 6 | Authorization declined | `failed` |
| այլ / բացակայում է | — | — | `needs_review` |

**Success (`paid`)** — բոլոր պայմանները միաժամանակ.
- `ResponseCode === "00"`;
- `OrderStatus === 2` (integer ըստ spec; ⚠️ եթե գալիս է string, սեփականատերը պետք է հաստատի ձևաչափը, մինչ այդ → `needs_review`);
- եթե `PaymentState` առկա է, այն պետք է լինի `payment_deposited` (հակասություն → `needs_review`)։ `"Successful"`, `"Deposited"` և նման արժեքներ սպեցիֆիկացիայում չկան — չընդունել;
- `OrderID` === փորձի պահպանված `OrderID` (⚠️ spec-ում տիպը integer է, sample-ում՝ string. համեմատել որպես տասնորդական ամբողջ թիվ);
- `Opaque` === պահպանված արժեքը (եթե InitPayment-ում ուղարկվել է);
- `Amount` === փորձի պահպանված գումարը (առանց կլորացման);
- `Currency` === փորձի պահպանված ISO 4217 numeric կոդը (⚠️ GetPaymentDetails sample-ում արժեքը «sample string» է, GetTransactionList sample-ում՝ `051`. ձևաչափը սեփականատերը պետք է հաստատի);
- `DepositedAmount` — եթե առկա է, պետք է հավասար լինի պահպանված գումարին. `RefundedAmount` — եթե առկա է, պետք է լինի 0։ (⚠️ single-stage-ում `DepositedAmount`-ի լրացումը սեփականատերը պետք է հաստատի)։

Մնացածը — ըստ աղյուսակի (`failed` միայն 6-ի դեպքում)։

**Ստատուսի գործողությունը հասանելի չէ** (timeout, ցանցային սխալ, HTTP 5xx, պատասխանը չի վերլուծվում, `ResponseCode` ≠ `"00"` առանց 6 ստատուսի) → `needs_review`, կրկնակի ստուգում reconciliation-ով։

GetTransactionList SOAP sample-ում `PaymentState` = 4 — դա **վերադարձի** վիճակ է (Table 2) և հաջող վճարման ապացույց չէ։

### 7.3 Casing

Դաշտերի անունները՝ ըստ spec-ի (PascalCase)։ Եթե փաստացի պատասխանը այլ casing ունի, սեփականատերը պետք է այն հաստատի բանկի հետ և ամրագրի ձեռնարկում. չհաստատված տարբերակները լուռ չընդունել։

---

## 8. CancelPayment

**Պայման:** Միայն **72 ժամ** InitPayment-ից (payment initialization-ից).

**Endpoint:** `POST {baseUrl}/api/VPOS/CancelPayment`

**Request:**  
`{ "PaymentID": "<paymentID>", "Username": "...", "Password": "..." }`

**Response:**  
`ResponseCode` (string) = `"00"` → հարցումը ընդունված է։\
`cancelled`-ը դնել միայն `"00"`-ից **և** GetPaymentDetails-ով կրկնակի ստուգումից հետո (⚠️ cancel-ից հետո սպասվող `OrderStatus`-ը (օր. 3 payment_void) single-stage-ի համար սեփականատերը պետք է հաստատի)։ Անորոշ արդյունք → `needs_review`, առանց ավտոմատ կրկնության։

---

## 9. RefundPayment

**Endpoint:** `POST {baseUrl}/api/VPOS/RefundPayment`

**Request:**  
`{ "PaymentID": "...", "Username": "...", "Password": "...", "Amount": <number> }`  
- **Amount** — վերադարձվող գումար; **չի կարող գերազանցել** transaction amount.  
- Ամբողջ գումարի refund = transaction Amount.

**Response:**  
`ResponseCode` = `"00"` → հարցումը ընդունված է։

**Վերադարձը առանձին գործողություն է** (`01-GENERAL-RULES.md` §2.4).
- Refund գրառումը (գումար, արժույթ, idempotency key) ստեղծվում է RefundPayment կանչից **առաջ**։
- Հաստատված է միայն `"00"`-ից և GetPaymentDetails-ով ստուգումից հետո. `RefundedAmount` = նախկին վերադարձների գումար + այս վերադարձը (⚠️ մասնակի վերադարձից հետո `OrderStatus`-ը սեփականատերը պետք է հաստատի)։
- Նույն հաստատման կրկնությունը (կրկնակի պատասխան, կրկնակի սեղմում, job-ի կրկնություն) չի ստեղծում երկրորդ վերադարձ, չի ավելացնում վերադարձված գումարը և չի ուղարկում կրկնակի RefundPayment։
- Անորոշ արդյունք (timeout) → `needs_review`. նոր RefundPayment չուղարկել, մինչև ստատուսը ստուգվի։
- Հաջող refund-ից հետո order → `refunded`. վերադարձը երբեք order-ը չի դարձնում `paid`։

---

## 10. Table 1 — հիմնական Response codes (համառոտ)

| Code | Նկարագրություն |
|------|-----------------|
| **00** | Approved. Payment successfully completed |
| 01 | Order already exists |
| 05 | Incorrect Parameters |
| 06 | Unregistered OrderId |
| 20 | Incorrect Username and Password |
| 30 | Incorrect Value of Opaque field |
| 500 | Unknown error |
| 510 | Incorrect parameters |
| 513 | Do not have Refund operation permission |
| 514 | Do not have Reverse operation permission |

Մնացած decline/error codes — doc Table 1.

---

## 11. Admin / Order statuses

- **Order paymentStatus** արժեքները պետք է ներառեն.  
  `pending`, `paid`, `failed`, **`needs_review`**, `refunded`, **`cancelled`** (`01-GENERAL-RULES.md` §2)։\
  Եթե validation-ում միայն `pending, paid, failed, refunded` է, ավելացնել **cancelled** և **needs_review**։
- Refund/Cancel UI — Refund = paymentStatus `refunded`, Cancel = paymentStatus `cancelled`.  
  (Բանկի CancelPayment/RefundPayment API-ն կանչել համապատասխան գործողությունների համար, ապա DB թարմացնել.)

---

## 12. Callback URL-ներ (օրինակ)

Հաճախ BackURL-ը կարգավորում են `/api/v1/payments/ameriabank/callback` path-ով.

- Success/fail միևնույն BackURL (օր. `https://yoursite.com/api/v1/payments/ameriabank/callback`) — արդյունքը միշտ GetPaymentDetails-ով.
- Fail redirect (եթե առանձին է) — օր. նույն `api/v1/payments/ameriabank/callback`; բանկը կարող է ուղարկել այդ URL, եթե կարգավորված է.

Մեր օրինակում BackURL = `{APP_URL}/api/v1/payments/ameriabank/callback`.  
Callback handler-ը GET-ով ստանում է query params, գտնում է փորձը `paymentID`-ով, կանչում GetPaymentDetails, թարմացնում order/payment ըստ §7-ի, redirect `/checkout/success`, `/checkout/error` կամ «վճարումը ստուգվում է» էջ։

---

## 13. Checklist — նոր նախագծում Ameriabank միացնելիս

- [ ] Env: `AMERIA_TEST_MODE`, test/live credentials, `APP_URL`.
- [ ] OrderID — եզակի integer յուրաքանչյուր փորձի համար (ոչ hash); Opaque — փորձի id, callback-ում միայն համեմատվում է։
- [ ] InitPayment success = `ResponseCode === 1` (number).
- [ ] Redirect Pay page: `{baseUrl}/Payments/Pay?id={PaymentID}&lang={lang}`.
- [ ] BackURL handler: **չվստահել URL-ին.** Փորձը գտնել ճշգրիտ `paymentID`-ով, միշտ **GetPaymentDetails** պահպանված PaymentID-ով։
- [ ] GetPaymentDetails success: `ResponseCode === "00"` (ճշգրիտ) + `OrderStatus === 2` + `OrderID`, `Amount`, `Currency` համընկնում փորձի հետ (§7.2)։ `4` (refunded) — **ոչ** success; `1`, `5` — `pending`; `6` — `failed`; անհայտ — `needs_review`։
- [ ] Admin payment status: ներառել **needs_review**, **cancelled** և **refunded**։
- [ ] CancelPayment — 72 ժամ; RefundPayment — վերադարձների ընդհանուր գումարը ≤ վճարված գումար, idempotent գործողություն։
- [ ] Acceptance-սցենարներ. `03-TESTING-GUIDE.md` §5։
- [ ] BackURL param name: **resposneCode** (typo in official doc).
- [ ] Currency: 051 (AMD), 978 (EUR), 840 (USD), 643 (RUB).

---

## 14. Սեփականատերը պետք է հաստատի

| Հարց | Պատճառ |
|------|--------|
| `ResponseCode`, `OrderStatus`, `PaymentState`, `Currency` դաշտերի փաստացի ձևաչափը GetPaymentDetails-ում | Spec-ի sample-ում արժեքները «sample string» են |
| `OrderID`-ի թույլատրելի միջակայքը | Spec-ում նշված է միայն integer |
| `OrderStatus` 5 (payment_autoauthorized) իմաստը | Կարող է լինել միջանկյալ վիճակ |
| Single-stage կամ two-stage սխեմա | Որոշում է, երբ է `OrderStatus` = 2 |
| `OrderStatus` cancel-ից և մասնակի refund-ից հետո | Անհրաժեշտ է cancel/refund-ի հաստատման համար |
| `DepositedAmount`-ի լրացումը single-stage-ում | Գումարի համընկնման ստուգման համար |

---

**Փաստաթղթի տարբերակ.** 1.2\
**Ամսաթիվ.** 2026-11-23\
**Ծանոթություն.** Idram, Telcell, FastShift — առանձին ձեռնարկներ այս թղթապանակում։
