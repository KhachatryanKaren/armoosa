# Idram — ինտեգրացիայի ձեռնարկ

> Այս փաստաթուղթը նախատեսված է **Idram**-ի միացման համար։ Բոլոր նյուանսները (form, RESULT_URL երկու POST, checksum կարգ, precheck «OK») ներառված են, որպեսզի նոր նախագծում ինտեգրացիան աշխատի առաջին փորձից։
>
> **Պաշտոնական API նկարագրություն:**  
> provider specification Idram Payment System merchant interface description, edition «Idram Merchant API New» (the document has no version number) (request the current document from the provider; not stored in the template)։ Ստորև `spec §N` = այդ փաստաթղթի բաժինը։ Այն, ինչ չկա այնտեղ, նշված է «⚠️ սեփականատերը պետք է հաստատի» (§13)։
>
> **Վճարման հաստատման ընդհանուր կանոններ.** `01-GENERAL-RULES.md` §2.1–§2.4 — պարտադիր։

---

## 1. Ընդհանուր

- **Պրոտոկոլ:** HTML form POST (UTF-8), callback — `application/x-www-form-urlencoded`.
- **Կապ:** Idram-ից ստանում եք SUCCESS_URL, FAIL_URL, RESULT_URL, SECRET_KEY, EMAIL (կարգավորում agreement-ից հետո).
- **Ստատուսի գործողություն չկա.** Spec-ում ստատուսի հարցման API չկա, ուստի `paid`-ի միակ հիմքը (b) Payment confirmation-ն է՝ **վավեր `EDP_CHECKSUM`-ով** (spec §4(b) Payment confirmation; `01-GENERAL-RULES.md` §2.1 կետ 2)։
- **Արտարժույթ.** Միայն **AMD** (Idram wallet). Ոչ AMD պատվերների համար Idram-ը չցուցադրել / չթույլատրել. ⚠️ Spec-ում արժույթ նշված չէ, callback-ում արժույթի դաշտ չկա (spec §4(b)) — AMD-only պայմանը սեփականատերը պետք է հաստատի (§13)։

### 1.1 Form action (մեկ URL test և production)

| Նշանակում | URL |
|-----------|-----|
| **GetPayment** | `https://banking.idram.am/Payment/GetPayment` |

Test/live տարբերակ չկա — միևնույն URL-ն է. Test/live ռեժիմը որոշվում է Idram-ում գրանցված REC_ACCOUNT / SECRET_KEY-ով:

---

## 2. Environment variables

Յուրաքանչյուր նախագծում ավելացրեք.

```env
# --- Idram ---
IDRAM_TEST_MODE=true
# Test
IDRAM_REC_ACCOUNT=
IDRAM_SECRET_KEY=
# Live (production)
IDRAM_LIVE_REC_ACCOUNT=
IDRAM_LIVE_SECRET_KEY=
# App URL for callbacks (no trailing slash)
APP_URL=https://yoursite.com
```

- **Test:** `IDRAM_TEST_MODE=true` → օգտագործվում են `IDRAM_REC_ACCOUNT`, `IDRAM_SECRET_KEY`.
- **Live:** `IDRAM_TEST_MODE` ≠ `true` → `IDRAM_LIVE_REC_ACCOUNT`, `IDRAM_LIVE_SECRET_KEY`.

---

## 3. Callback URL-ներ (production)

Idram merchant panel-ում գրանցել.

| Պարամետր | URL |
|----------|-----|
| **RESULT_URL** | `https://yoursite.com/api/v1/payments/idram/callback` |
| **SUCCESS_URL** | `https://yoursite.com/api/v1/payments/idram/success` |
| **FAIL_URL** | `https://yoursite.com/api/v1/payments/idram/fail` |

Callback path-երը (`/api/v1/payments/idram/...`) — ըստ նախագծի; Idram merchant panel-ում գրանցեք `APP_URL` + path համակցությունը։

---

## 4. Ինտեգրացիայի հոսք (workflow)

1. Հաճախորդը հաստատում է պատվերը → ստեղծվում է Order + վճարման փորձ (provider: `idram`, status: `pending`), currency = AMD։ Փորձին տրվում է **եզակի** bill id (փորձի id, ոչ թե order.number), պահպանվում է `EDP_AMOUNT`-ը ճիշտ ուղարկվող տեսքով։
2. **Form build** — EDP_LANGUAGE, EDP_REC_ACCOUNT, EDP_DESCRIPTION, EDP_AMOUNT, EDP_BILL_NO (**փորձի եզակի id**); optional EDP_EMAIL.
3. Form **POST** → `https://banking.idram.am/Payment/GetPayment` (UTF-8). Օգտատերը попадает Idram-ի էջ։
4. Idram-ը **երկու POST** ուղարկում է RESULT_URL-ին (նախ precheck, ապա payment confirmation).
5. Precheck (§6.1): փորձը գտնել ճշգրիտ `EDP_BILL_NO`-ով, գումարը համեմատել փորձի պահպանված գումարի հետ **ճշգրիտ**, պատասխան **«OK»** (plain text). Ոչ OK → Idram-ը redirect FAIL_URL. Precheck-ը վիճակը չի փոխում։
6. Payment confirmation (§6.2): նախ **EDP_CHECKSUM**, ապա փորձի և գումարի ճշգրիտ համընկնում → `paid`, պատասխան **«OK»**. Cart clear (logged-in) և EHDM print միայն `paid`-ից հետո (`01-GENERAL-RULES.md` §3, §8)։
7. SUCCESS_URL / FAIL_URL — GET redirect օգտատիրոջ (success / error էջ). Վճարման վիճակը **չեն** փոխում (§8)։

---

## 5. Վճարման սկիզբ — form (GetPayment)

**Action:** `POST https://banking.idram.am/Payment/GetPayment`  
**Encoding:** UTF-8 (EDP_DESCRIPTION և այլ տեքստեր UTF-8).

### 5.1 Form fields (hidden)

| Field | Տիպ | Պարտադիր | Նկարագրություն |
|-------|-----|----------|-----------------|
| EDP_LANGUAGE | string | Yes | **EN**, **AM** (հայերեն), **RU** |
| EDP_REC_ACCOUNT | string | Yes | Merchant IdramID (EDP_REC_ACCOUNT) |
| EDP_DESCRIPTION | string | Yes | Ապրանք/Պատվերի նկարագրություն (UTF-8) |
| EDP_AMOUNT | string | Yes | Գումար, **տասնորդական — dot (.)** (օր. 1900 կամ 19.50), > 0 (spec §2, EDP_AMOUNT). Ճիշտ այն արժեքը, որ պահպանվում է փորձում, առանց կլորացման |
| EDP_BILL_NO | string | Yes | Bill ID ձեր accounting system-ում (spec §2, EDP_BILL_NO) — **վճարման փորձի եզակի id**, ոչ order.number |
| EDP_EMAIL | string | No | Էլ. փոստ; եթե set — overload-ում է Idram-ի EMAIL այդ գործարքի համար |
| (custom, առանց EDP_) | string | No | Idram-ը «after payment completion» վերադարձնում է merchant-ին (օր. order_number success redirect-ում) |

**Կարևոր.**  
- EDP_BILL_NO — վճարման **փորձի** եզակի id. ամեն նոր փորձ ստանում է նոր արժեք (`01-GENERAL-RULES.md` §2.1 կետ 1)։ Callback-ում փորձը գտնել **միայն** պահպանված արժեքի ճշգրիտ համընկնումով. order.number-ով, գումարով կամ «միակ pending order»-ով փնտրելը արգելված է (§2.3)։ ⚠️ Արդյոք Idram-ը ընդունում/մերժում է կրկնվող EDP_BILL_NO — spec-ում նշված չէ (§13)։
- Գումարը միշտ համեմատել **փորձի պահպանված գումարի** հետ (փորձի գումարը = order.total), ոչ request-ից վերցված արժեքի հետ։

### 5.2 Օրինակ (doc)

```html
<form action="https://banking.idram.am/Payment/GetPayment" method="POST">
  <input type="hidden" name="EDP_LANGUAGE" value="EN">
  <input type="hidden" name="EDP_REC_ACCOUNT" value="100000114">
  <input type="hidden" name="EDP_DESCRIPTION" value="Order description">
  <input type="hidden" name="EDP_AMOUNT" value="1900">
  <input type="hidden" name="EDP_BILL_NO" value="1806">
  <input type="submit" value="submit">
</form>
```

Իրականացումում form-ը սովորաբար build է լինում server-ում (orderNumber, amount, description), ապա frontend-ը submit է անում (կամ server-ը վերադարձնում է formAction + formData, frontend-ը POST է ուղարկում Idram-ին):

---

## 6. RESULT_URL — **կրիտիկական նյուանսներ**

Idram-ը ուղարկում է **երկու** POST (Content-Type: `application/x-www-form-urlencoded`) RESULT_URL-ին. Պատասխանը **plain text** (առանց HTML). Եթե «OK» չստացվի, Idram-ը precheck-ում չի թույլատրի վճարում, confirm-ում — կհամարի ձախողում:

### 6.1 (a) Precheck — order authenticity

**Պարամետրներ:** `EDP_PRECHECK=YES`, `EDP_BILL_NO`, `EDP_REC_ACCOUNT`, `EDP_AMOUNT`.

- Ստուգել `EDP_REC_ACCOUNT` = ձեր config REC_ACCOUNT.
- **EDP_BILL_NO**-ով գտնել վճարման **փորձը** (ճշգրիտ համընկնում պահպանված արժեքի հետ); ստուգել, որ փորձը և order-ը `pending` են։
- `EDP_AMOUNT`-ը **ճշգրիտ** հավասար է փորձի պահպանված գումարին — առանց կլորացման և tolerance-ի (§6.3)։
- Եթե ամեն ինչ ճիշտ է → պատասխան **ճիշտ «OK»** (without any html formatting; spec §4(a)).
- Հակառակ դեպքում → ցանկացած այլ տեքստ (օր. "EDP_BILL_NO not found", "EDP_AMOUNT mismatch") → Idram-ը գումարը չի փոխանցի և օգտատիրոջ կուղարկի **FAIL_URL** (spec §4(a)):
- Precheck-ը վճարման հաստատում **չէ**. փորձը և order-ը մնում են `pending`։

### 6.2 (b) Payment confirmation

**Պարամետրներ:** `EDP_BILL_NO`, `EDP_REC_ACCOUNT`, `EDP_PAYER_ACCOUNT`, `EDP_AMOUNT`, `EDP_TRANS_ID`, `EDP_TRANS_DATE`, `EDP_CHECKSUM`.

- **Checksum — ամենից առաջ.** Doc-ի կարգը (concatenate colon-ով, spec §4(b), EDP_CHECKSUM):\
  **EDP_REC_ACCOUNT : EDP_AMOUNT : SECRET_KEY : EDP_BILL_NO : EDP_PAYER_ACCOUNT : EDP_TRANS_ID : EDP_TRANS_DATE**  
  → MD5 hash → hex. Հաշվել ստացված արժեքներից **ճիշտ այնպես, ինչպես եկել են** (առանց նորմալացման). hex-ը համեմատել **case-insensitive** (Idram-ը կարող է upper/lowercase ուղարկել).
- Եթե checksum-ը չի համապատասխանում → պատասխան `EDP_CHECKSUM not correct` (ոչ «OK»), վիճակը **չփոխել** (ոչ `failed`)։
- Ստուգել `EDP_REC_ACCOUNT` = config REC_ACCOUNT. փորձը գտնել **ճշգրիտ** `EDP_BILL_NO`-ով։ Չգտնվեց → պատասխան առանց մանրամասների, ոչ մի order-ի վիճակ չի փոխվում։
- `EDP_AMOUNT`-ը **ճշգրիտ** հավասար է փորձի պահպանված գումարին — առանց կլորացման և tolerance-ի (§6.3)։
- Արժույթ. callback-ում դաշտ չկա (spec §4(b)) — պահանջվում է, որ փորձի պահպանված արժույթը լինի AMD (init-ում ստուգված) և AMD-only պայմանը հաստատված լինի սեփականատիրոջ կողմից (⚠️ §13; `01-GENERAL-RULES.md` §2.1 կետ 5)։
- Բոլորը համընկնում են, փորձը `pending` է → order (paymentStatus = paid, status = confirmed, paidAt), փորձ (status = completed, providerTransactionId = EDP_TRANS_ID, EDP_PAYER_ACCOUNT, EDP_TRANS_DATE), order event; **cart clear** (եթե order.userId); EHDM print (`01-GENERAL-RULES.md` §8)։ Պատասխան **«OK»**.
- Checksum-ը վավեր է, բայց `EDP_REC_ACCOUNT` կամ գումարը չի համընկնում / բացակայում է, կամ փորձն արդեն `failed` / ժամկետանց է → `needs_review` + alert. **ոչ** `paid`, ավտոմատ վերադարձ չանել (`01-GENERAL-RULES.md` §2.2)։ ⚠️ Idram-ին պատասխանը այս դեպքում spec-ում նկարագրված չէ (առանց «OK»-ի Idram-ը ուղարկում է email-հաստատում, spec §1, EMAIL) — սեփականատերը պետք է հաստատի (§13)։

Idempotency: եթե փորձն արդեն `paid` է **նույն** `EDP_TRANS_ID`-ով — պատասխան «OK» առանց կրկնակի update-ի և կողմնակի ազդեցությունների (cart, EHDM), որպեսզի Idram-ը չկրկնի request։ Այլ `EDP_TRANS_ID` կամ այլ փորձ արդեն `paid` order-ի համար → նոր հաստատումը `needs_review` (հնարավոր կրկնակի վճարում), սկզբնական `paid`-ը չփոխել։

**Payment confirmation-ը չեկավ.** Փորձը մնում է `pending`։ Spec-ում ստատուսի գործողություն չկա, ուստի սեփականատիրոջ համաձայնեցրած ժամկետից հետո → `needs_review` և ձեռքով ստուգում՝ սեփականատիրոջ սահմանած ընթացակարգով (`01-GENERAL-RULES.md` §9)։ Ձեռքով `paid` նշել առանց Idram-ի դրական, ստուգված հաստատման — արգելված է։

### 6.3 Գումարի համեմատություն

- Form-ում `EDP_AMOUNT` — տասնորդական մասը կետով (spec §2, EDP_AMOUNT). Payment confirmation-ում ձևաչափը `0.00` է (spec §4(b), EDP_AMOUNT). Այսինքն ուղարկված `1900`-ը կարող է վերադառնալ որպես `1900.00`։
- Համեմատել որպես **ճշգրիտ տասնորդական արժեք**. երկու արժեքն էլ խիստ parse անել (`^\d+(\.\d{1,2})?$`) ամբողջ թվի հարյուրերորդականներով (առանց float-ի), ապա համեմատել `===`-ով։ Tolerance (`0.01` և այլն), կլորացում, `parseFloat` — **արգելված են** (`01-GENERAL-RULES.md` §2.1 կետ 4)։
- Այլ ձևաչափ (ստորակետ, ավելի քան 2 տասնորդական, դատարկ) → precheck-ում ոչ «OK», confirmation-ում → `needs_review`։
- ⚠️ Precheck-ում `EDP_AMOUNT`-ի ձևաչափը spec-ում նշված չէ (միայն «period», spec §4(a), EDP_AMOUNT) — սեփականատերը պետք է հաստատի (§13)։

---

## 7. Checksum — բանաձև

```
str = EDP_REC_ACCOUNT + ":" + EDP_AMOUNT + ":" + SECRET_KEY + ":" + EDP_BILL_NO + ":" + EDP_PAYER_ACCOUNT + ":" + EDP_TRANS_ID + ":" + EDP_TRANS_DATE
EDP_CHECKSUM = MD5(str), hex, optionally toUpperCase for comparison
```

Ստուգում: `(receivedChecksum || "").toUpperCase() === computedChecksum.toUpperCase()` (նախընտրելի է constant-time համեմատություն)։ `str`-ի մեջ `EDP_AMOUNT`-ը և մյուս դաշտերը՝ ճիշտ ստացված տեսքով, ոչ թե ԲԴ-ի արժեքով կամ նորմալացված։

---

## 8. SUCCESS_URL / FAIL_URL

GET redirect — օգտատերը Idram-ից վերադառնում է այդ URL-ներով: Idram-ը կարող է ավելացնել query params (օր. custom դաշտեր form-ից): `order_number` / `order` query-ն — միայն էջը ցուցադրելու համար։ Վիճակը կարդալ DB-ից. `paid` → `/checkout/success?order=...`, `pending` / `needs_review` → «վճարումը ստուգվում է», `failed` → `/checkout/error?order=...`։ SUCCESS_URL / FAIL_URL-ը **երբեք** չեն փոխում վճարման վիճակը (`01-GENERAL-RULES.md` §3, §5):

---

## 9. Init API (ձեր նախագիծ)

Օրինակ flow: checkout-ում Idram ընտրելիս → order creation → **POST /api/v1/payments/idram/init** body `{ orderNumber, lang? }` → response `{ formAction, formData }` → frontend-ը build form և submit → Idram GetPayment:  

- Init-ում ստուգել order, currency === AMD, paymentStatus pending; ստեղծել **նոր** վճարման փորձ եզակի bill id-ով; build form (EDP_BILL_NO = փորձի id, EDP_AMOUNT = order.total ճիշտ պահպանված տեսքով — եթե հնարավոր չէ ուղարկել առանց կլորացման, init-ը մերժել, EDP_DESCRIPTION, EDP_REC_ACCOUNT from config, EDP_LANGUAGE from lang map EN/AM/RU).

---

## 10. Checkout UI — Idram vs քարտի մոդալ

Idram-ի դեպքում **քարտի տվյալների մոդալ** (card number, expiry, CVV) **չի** պետք: Վճարումը Idram-ի էջում է: Ձևը submit → Idram → RESULT_URL callbacks → SUCCESS/FAIL redirect:  
Այսինքն checkout-ում Idram ընտրելիս «Place order» → միայն order create + form submit to Idram, **ոչ** card modal:

---

## 11. Թեստ (Cloudflare Tunnel) և production URL

- **Թեստ.** Cloudflare Tunnel (`dev.neetrino.com`) — մշտական domain, URL-ները չեն փոխվում վերագործարկման ժամանակ. RESULT_URL = `https://dev.neetrino.com/api/v1/payments/idram/callback`, SUCCESS_URL = `https://dev.neetrino.com/api/v1/payments/idram/success`, FAIL_URL = `https://dev.neetrino.com/api/v1/payments/idram/fail`. Մանրամասները՝ `03-TESTING-GUIDE.md`:
- **Production.** Միայն `/api/v1/payments/idram/...` path-եր; Idram panel-ում URL-ները պետք է համապատասխանեն app-ի route-երին:

---

## 12. Checklist — նոր նախագծում Idram միացնելիս

- [ ] Env: `IDRAM_TEST_MODE`, `IDRAM_REC_ACCOUNT`, `IDRAM_SECRET_KEY` (test/live), `APP_URL`.
- [ ] Idram panel: SUCCESS_URL, FAIL_URL, RESULT_URL — ձեր domain + path (օր. `/api/v1/payments/idram/callback`, success, fail).
- [ ] Form POST to `https://banking.idram.am/Payment/GetPayment`, UTF-8; EDP_BILL_NO = **փորձի եզակի id** (ոչ order.number).
- [ ] RESULT_URL handler: (a) precheck — փորձը ճշգրիտ EDP_BILL_NO-ով, գումարը **ճշգրիտ** (առանց tolerance), respond exactly **«OK»**; (b) confirm — նախ **checksum** (doc order), ապա փորձ + գումար ճշգրիտ, then «OK».
- [ ] Order-ը գումարով, order.number-ով կամ «միակ pending»-ով չփնտրել (`01-GENERAL-RULES.md` §2.3).
- [ ] Response **plain text**, no HTML.
- [ ] Միայն AMD orders (init-ում reject non-AMD).
- [ ] Cart clear և EHDM print միայն `paid`-ից հետո (logged-in user); SUCCESS_URL / FAIL_URL վիճակ չեն փոխում.
- [ ] Անհամապատասխանություն վավեր checksum-ով → `needs_review` + alert; ձեռքով `paid` — արգելված.
- [ ] Checkout: Idram-ի դեպքում **ոչ** card modal — direct form submit to Idram.
- [ ] Acceptance-սցենարներ. `03-TESTING-GUIDE.md` §5։

---

## 13. Սեփականատերը պետք է հաստատի

| Հարց | Պատճառ |
|------|--------|
| AMD-only պայմանը և արժույթի ստուգումը | Spec-ում արժույթ չկա, callback-ում արժույթի դաշտ չկա |
| `EDP_AMOUNT`-ի ձևաչափը precheck-ում և AMD-ի տասնորդականների թույլատրելի քանակը | Spec-ում confirmation-ի համար `0.00`, precheck-ի համար միայն «period» |
| Կրկնվող `EDP_BILL_NO`-ի վարքագիծը Idram-ում | Spec-ում նշված չէ |
| Պատասխանը Idram-ին, երբ checksum-ը վավեր է, բայց փորձը/գումարը չի համընկնում | Spec-ում նկարագրված է միայն «OK» |
| Ժամկետը և ձեռքով ստուգման ընթացակարգը, եթե payment confirmation-ը չի գալիս | Spec-ում ստատուսի գործողություն չկա |

---

**Փաստաթղթի տարբերակ.** 1.3\
**Ամսաթիվ.** 2026-11-23\
**Ծանոթություն.** Telcell, FastShift — առանձին ձեռնարկներ (`TELCELL-INTEGRATION.md`, `FASTSHIFT-INTEGRATION.md`).
