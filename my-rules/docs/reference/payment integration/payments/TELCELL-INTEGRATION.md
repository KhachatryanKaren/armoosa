# Telcell Money — ինտեգրացիայի ձեռնարկ

> Այս փաստաթուղթը նախատեսված է **Telcell Money** (Telcell Wallet) միացման համար. URL, PostInvoice, RESULT checksum, issuer_id, փորձի նույնացում, բացառիկ վիճակներ։
>
> **Աղբյուրներ (պաշտոնական, ռեպոզիտորիայից դուրս).**
> - provider specification Telcell «WEB Магазинный шлюз», version 1.2 (request the current document from the provider; not stored in the template) — WEB form (PostInvoice redirect + callback). **Այս ձեռնարկի հիմնական աղբյուրը։**
> - provider specification Telcell «Магазинный шлюз», versions 2 and 2.6 (v2.6 was received in the provider archive dated 26-02-09; request the current document from the provider; not stored in the template) — API gateway (bill, check_bill, cancel_bill, refund_bill)։ Օգտագործվում են միայն այնտեղ, որտեղ նշված է, և միայն սեփականատիրոջ հաստատումից հետո, որ այդ գործողությունները հասանելի են WEB shop-ի համար։
>
> Այն, ինչ չկա այս տարբերակներում, նշված է «⚠️ սեփականատերը պետք է հաստատի»։
>
> **Վճարման հաստատման ընդհանուր կանոններ.** `01-GENERAL-RULES.md` §2.1–§2.4 — պարտադիր։

---

## 1. Ընդհանուր

- **Պրոտոկոլ.** Վճարումը սկսվում է Telcell invoices URL-ին redirect-ով (PostInvoice params + security_code)։ Արդյունքը — RESULT_URL-ին server-to-server **POST** callback (WEB v1.2)։ REDIRECT_URL — միայն օգտատիրոջ վերադարձ։
- **Կապ.** Telcell-ից ստանում եք shop_id (issuer), shop_key; test և live արժեքներ։
- **Արտարժույթ.** Միայն **AMD**։
- **Ստատուսի գործողություն.** WEB v1.2-ում **ստատուսի գործողություն չկա**. հաստատումը՝ միայն ստորագրությամբ ստուգված callback-ով։ v2.x-ում կա `check_bill` — ⚠️ WEB shop-ի համար դրա հասանելիությունը սեփականատերը պետք է հաստատի։ v1.2-ը զգուշացնում է, որ callback-ը կարող է ընդհանրապես չգալ։

### 1.1 API URL

| URL | Աղբյուր |
|-----|---------|
| `https://telcellmoney.am/invoices` | WEB v1.2 — միակ URL-ը PostInvoice-ի համար |
| `https://telcellmoney.am/proto_test2/invoices` | v2 / v2.6 — API gateway-ի **test** կոնտուր |

⚠️ Test միջավայրում ո՞ր URL-ն է կիրառվում WEB PostInvoice-ի համար — սեփականատերը պետք է հաստատի Telcell-ի հետ և ամրագրի այստեղ։ Մինչ այդ օգտագործել WEB v1.2-ի URL-ը, test/live credentials-ը՝ env-ից։

---

## 2. Environment variables

```env
# --- Telcell ---
TELCELL_TEST_MODE=true
# Test
TELCELL_SHOP_ID=
TELCELL_SHOP_KEY=
# Live
TELCELL_LIVE_SHOP_ID=
TELCELL_LIVE_SHOP_KEY=
APP_URL=https://yoursite.com
```

- **Test.** `TELCELL_TEST_MODE=true` → TELCELL_SHOP_ID, TELCELL_SHOP_KEY։
- **Live.** TELCELL_LIVE_* — live credentials։
- shop_key-ի արժեքը երբեք չպահել ռեպոզիտորիայում և չտպել log-երում։

---

## 3. Callback URL-ներ

Telcell-ում գրանցել.

| Պարամետր | URL |
|----------|-----|
| **RESULT_URL** | `https://yoursite.com/api/v1/payments/telcell/callback` |
| **REDIRECT_URL** | `https://yoursite.com/api/v1/payments/telcell/redirect` |

---

## 4. Ինտեգրացիայի հոսք

1. Order + վճարման փորձ (provider: `telcell`, status: `pending`), currency = AMD։ Փորձին տրվում է **եզակի** `issuer_id` (փորձի id, ոչ թե order id. v2.x-ում կրկնված `issuer_id` → `E0009`)։ Պահպանվում են. decoded արժեքը, ուղարկվող base64 արժեքը, `price`-ը ճիշտ ուղարկվող տեսքով և արժույթը։
2. **PostInvoice redirect** — `{apiUrl}?action=PostInvoice&issuer=...&currency=֏&price=...&product=...&issuer_id=...&valid_days=1&lang=am|en|ru&security_code=...`։
3. Օգտատերը redirect → Telcell, վճարում է։
4. **RESULT_URL** — Telcell-ը POST-ով ուղարկում է. `invoice`, `issuer_id`, `payment_id`, `currency`, `sum`, `time`, `status`, `checksum`։ Մշակում՝ §6։
5. **REDIRECT_URL** — օգտատիրոջ redirect → ցուցադրել order-ի ստատուսը DB-ից (§7)։ REDIRECT_URL-ը **երբեք** order-ը `paid` չի դարձնում։

---

## 5. PostInvoice — redirect URL

**Method:** GET (բոլոր պարամետրերը query string-ում)։ WEB v1.2-ի HTML օրինակում ձևը POST է — ⚠️ մեթոդը սեփականատերը պետք է հաստատի։

| Պարամետր | Նկարագրություն |
|----------|-----------------|
| action | `PostInvoice` |
| issuer | shop_id (v1.2. «Email магазина») |
| currency | `֏` (AMD) — v1.2-ում «Символ драм» |
| price | Գումար՝ ճիշտ այն, ինչ պահպանվում է փորձի մեջ. առանց կլորացման (⚠️ ձևաչափը, այդ թվում տասնորդականները, v1.2-ում նշված չէ) |
| product | base64(նկարագրություն), օր. base64("Order P123") |
| issuer_id | **base64(փորձի եզակի id)** |
| valid_days | 1 (կամ ավելի) |
| lang | am / ru / en |
| security_code | MD5 hex, տե՛ս ստորև |

**security_code.** v1.2-ի աղյուսակում. `md5(shop_key + issuer + currency + price + product + issuer_id)`։ v1.2-ի PHP օրինակում. `shop_key . issuer . currency . price . product . issuer_id . valid_days . [ssn]`։ Product/issuer_id-ն հաշվարկվում են base64 տեսքով։ ⚠️ Աղբյուրը ինքնին հակասական է — ճիշտ բանաձևը սեփականատերը պետք է հաստատի Telcell-ի հետ և ամրագրի մեկ տարբերակ։

---

## 6. RESULT_URL callback

**Method:** POST (WEB v1.2)։ ⚠️ Body-ի ձևաչափը (`application/x-www-form-urlencoded` / JSON) v1.2-ում նշված չէ — սեփականատերը պետք է հաստատի։ GET callback-ը spec-ում չկա — չընդունել որպես հաստատում։

**Պարամետրներ (v1.2).** `invoice`, `issuer_id`, `payment_id`, `currency`, `sum`, `time`, `status`, `checksum`։

**Checksum (WEB v1.2).**\
`MD5(shop_key + invoice + issuer_id + payment_id + currency + sum + time + status)` — concatenation, MD5 hex։ v2.x-ի callback-ի բանաձևը տարբեր է (`buyer` դաշտով)։ Օգտագործել **միայն մեկ** բանաձև՝ պայմանագրված արձանագրության տարբերակի համաձայն. «երկու բանաձևից որևէ մեկը» ընդունելը արգելված է (`01-GENERAL-RULES.md` §2.3)։ Համեմատությունը՝ constant-time, երկու hex արժեքները lowercase-ի բերելուց հետո։

Անվավեր checksum → մերժել հարցումը, վիճակը չփոխել (v1.2. «Запрос с невалидной подписью не может являться основанием для продолжения обработки заказа»)։

**Փորձի նույնացում.**
- Փորձը գտնել **ճշգրիտ** `issuer_id`-ով՝ համեմատելով պահպանված base64 արժեքի հետ (v1.2. «кодируется в base64»)։
- raw → decoded → number(decoded) → number(raw) փոխակերպումների փորձարկումը **արգելված է**։ Եթե Telcell-ը փաստացի վերադարձնում է այլ ձևաչափ, ⚠️ սեփականատերը պետք է այն հաստատի և ամրագրի **մեկ** կանոն։
- «Միակ pending Telcell order նույն sum+currency-ով» fallback-ը **արգելված է**։
- Չգտնվեց → պատասխան առանց մանրամասների, ոչ մի order-ի վիճակ չի փոխվում։
- Եթե փորձի համար արդեն պահպանված է `invoice`, նորը պետք է համընկնի. այլապես → `needs_review`։

**Որոշում (checksum-ը վավեր է, փորձը գտնված է).**

| Պայման | Մեր ստատուսը |
|--------|---------------|
| `status` = `PAID`, `sum` = պահպանված `price`, `currency` = պահպանված արժույթը | `paid` (պահպանել `invoice`, `payment_id`) |
| `status` = `PAID`, բայց `sum` կամ `currency` չի համընկնում / բացակայում է | `needs_review` + alert |
| `status` = `REJECTED` | `failed` |
| v2.x ստատուսներ (`NEW`, `EXPIRED`, `CANCELLED`, `CANCELLED FOR REPEAT`) կամ այլ արժեք | `needs_review` (v1.2-ում սահմանված են միայն `PAID` և `REJECTED`) |
| Նույն փորձի կրկնակի `PAID` callback, նույն `invoice`/`payment_id` | Idempotent OK |

**currency.** v1.2-ում callback-ի `currency`-ի ձևաչափը նշված չէ (մենք ուղարկում ենք `֏`, v2.x-ում AMD = `51`)։ ⚠️ Ձևաչափը սեփականատերը պետք է հաստատի. մինչ այդ անհայտ արժեք → `needs_review`, ոչ թե լուռ քարտեզագրում։

**sum.** ⚠️ Ձևաչափը (`1000` / `1000.0` / `1000.00`) v1.2-ում նշված չէ. համեմատությունը՝ սեփականատիրոջ հաստատած կանոնով, մինչ այդ ցանկացած տարբերություն → `needs_review`։

**Պատասխան Telcell-ին.** ⚠️ Ակնկալվող պատասխանը (HTTP կոդ/body) v1.2-ում նշված չէ — սեփականատերը պետք է հաստատի։

**Callback-ը չեկավ.** Order-ը մնում է `pending`։ Եթե `check_bill`-ը հաստատված է WEB shop-ի համար — reconciliation-ը կանչում է այն (պատասխանի `checksum`/`checksum2`-ի ստուգումը ⚠️ պահանջում է «ключ системы», որը սեփականատերը պետք է ստանա Telcell-ից)։ Այլապես `valid_days`-ի ավարտից հետո → `needs_review` և ձեռքով ստուգում՝ սեփականատիրոջ սահմանած ընթացակարգով։ Ձեռքով `paid` նշել առանց Telcell-ի դրական, ստուգված հաստատման — արգելված է։

---

## 7. REDIRECT_URL

GET։ Query-ում `order` կամ `issuer_id` — միայն էջը ցուցադրելու համար։ Վիճակը կարդալ DB-ից. `paid` → `/checkout/success?order={number}`, `pending`/`needs_review` → «վճարումը ստուգվում է», `failed` → checkout։ REDIRECT_URL-ը չի փոխում վճարման վիճակը։

---

## 8. Cancel / Refund

WEB v1.2-ում cancel/refund գործողություններ չկան։ v2.x-ում կան `cancel_bill` (վճարված հաշվի չեղարկում) և `refund_bill` (մասնակի վերադարձ)։ ⚠️ WEB shop-ի համար դրանց հասանելիությունը և պատասխանի `checksum2`-ի բանալին սեփականատերը պետք է հաստատի։ Եթե օգտագործվում են.
- վերադարձը առանձին գործողություն է (`01-GENERAL-RULES.md` §2.4), refund գրառումը idempotency key-ով ստեղծվում է հարցումից առաջ;
- հաստատված է միայն վավեր ստորագրությամբ պատասխանից հետո, որտեղ `invoice`/`issuer_id`-ն համընկնում են փորձին, `refund_sum`-ը՝ հայցված գումարին, և կա `refund_payment_id`;
- նույն `refund_payment_id`-ով կրկնակի հաստատումը չի ստեղծում երկրորդ վերադարձ;
- անորոշ արդյունք → `needs_review`, առանց կրկնակի `refund_bill`-ի։

---

## 9. Init API (նախագիծ)

POST `/api/v1/payments/telcell/init` body `{ orderNumber, lang? }` → `{ redirectUrl }`։ Frontend `window.location.href = redirectUrl`։

---

## 10. Checklist

- [ ] Env: TELCELL_TEST_MODE, TELCELL_SHOP_ID, TELCELL_SHOP_KEY (test) / TELCELL_LIVE_* (live)։
- [ ] RESULT_URL, REDIRECT_URL գրանցել Telcell-ում։
- [ ] PostInvoice. `issuer_id` = base64(փորձի եզակի id); `price` առանց կլորացման; security_code-ի բանաձևը հաստատված (§5)։
- [ ] RESULT. POST; checksum = MD5(shop_key+invoice+issuer_id+payment_id+currency+sum+time+status) — մեկ բանաձև; փորձը՝ ճշգրիտ `issuer_id`-ով, առանց decode-փորձերի և sum+currency fallback-ի։
- [ ] `PAID` + `sum` և `currency` համընկնում → paid/completed; `REJECTED` → failed; մնացածը → `needs_review`; cart clear միայն paid-ից հետո։
- [ ] REDIRECT_URL-ը վիճակ չի փոխում։
- [ ] Միայն AMD orders։
- [ ] Checkout-ում Telcell ընտրելիս redirect to Telcell (ոչ card modal)։
- [ ] Acceptance-սցենարներ. `03-TESTING-GUIDE.md` §5։

---

## 11. Troubleshooting

Եթե **redirect/PostInvoice-ը** աշխատում է, բայց order-ը paid չի դառնում կամ օգտատերը wrong page է տեսնում.

| Խնդիր | Ուր նայել |
|--------|------------|
| Order-ը չի դառնում paid | RESULT_URL (գրանցված է՞, հասնում է՞), checksum-ի բանաձևը, test vs live; localhost — Telcell RESULT_URL-ը չի հասնում |
| Order-ը `needs_review` է | Log-ում համեմատության արդյունքը (`issuer_id`, `sum`, `currency`, `status`)։ Ձևաչափի տարբերությունը չշտկել fallback-ով — հաստատել սեփականատիրոջ հետ (§12) |
| Օգտատերը չի վերադառնում / wrong page | REDIRECT_URL, APP_URL |
| Սխալ Telcell-ի էջում | Support + նրանց logs |

**RESULT_URL.** Endpoint `https://<դոմեն>/api/v1/payments/telcell/callback`։ Telcell-ից հաստատել, որ test/live-ում RESULT_URL-ը ձեր դոմենի վրա է; localhost-ում callback-ը չի աշխատի։

**REDIRECT_URL.** Մենք ակնկալում ենք redirect `.../api/v1/payments/telcell/redirect?issuer_id=...` (կամ `order=...`)։ Support-ից հաստատել գրանցված URL-ը։

---

## 12. Սեփականատերը պետք է հաստատի

| Հարց | Պատճառ |
|------|--------|
| PostInvoice-ի test URL-ը (`/invoices` թե `/proto_test2/invoices`) | v1.2 և v2.x տարբերվում են |
| security_code-ի բանաձևը (`valid_days`, `ssn`) | v1.2-ի աղյուսակը և PHP օրինակը հակասում են |
| PostInvoice-ի մեթոդը (GET / POST) | v1.2-ի օրինակը POST form է |
| Callback-ի body-ի ձևաչափը և ակնկալվող պատասխանը | v1.2-ում նշված չէ |
| `issuer_id`-ի ձևաչափը callback-ում | Spec. base64. այլ ձևաչափի դեպքում մեկ կանոն |
| `currency` և `sum` ձևաչափը callback-ում | v1.2-ում նշված չէ |
| `check_bill`, `cancel_bill`, `refund_bill`-ի հասանելիությունը WEB shop-ի համար և «ключ системы» `checksum2`-ի համար | Նկարագրված են միայն v2.x-ում |
| Ձեռքով ստուգման ընթացակարգը, եթե callback-ը չի գալիս | WEB v1.2-ում ստատուսի գործողություն չկա |

---

**Փաստաթղթի տարբերակ.** 2.2\
**Ամսաթիվ.** 2026-11-23
