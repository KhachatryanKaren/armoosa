# FastShift — ինտեգրացիայի ձեռնարկ

> Այս փաստաթուղթը նախատեսված է **FastShift** (e-wallet / vPOS) միացման համար։ Register order → redirect_url → callback/webhook → Check status API։
>
> **Պաշտոնական API.** provider specification Pay by FastShift, version 1.0 (vers25.02.25) (request the current document from the provider; not stored in the template)։ Ձեռնարկը հիմնված է միայն այդ փաստաթղթի վրա (Register order API, Check status API, callback params `status` + `order_number`)։ Այն, ինչ չկա այնտեղ, նշված է «⚠️ սեփականատերը պետք է հաստատի»։
>
> **Վճարման հաստատման ընդհանուր կանոններ.** `01-GENERAL-RULES.md` §2.1–§2.4 — պարտադիր։

---

## 0. Համապատասխանություն պաշտոնական Pay by FastShift v1.0 (vers25.02.25) spec-ին

| Փաստաթղթի պահանջ | Ձեռնարկի պահանջ |
|--------------------|------------------|
| URL `https://merchants.fastshift.am/api/en/vpos/order/register` | `FASTSHIFT_REGISTER_URL` |
| Method POST, Header `Authorization: Bearer {Token}`, `Content-Type: application/json` | registerOrder |
| `order_number` — **guid**, required, unique | Նոր UUID v4 **յուրաքանչյուր փորձի** համար, պահպանվում է փորձի մեջ |
| `amount` — unsigned int, required | Ամբողջ թիվ՝ ճիշտ այն արժեքը, որը պահպանվում է փորձի մեջ. եթե պատվերի գումարը ամբողջ չէ — init-ը մերժել (առանց `Math.round`-ի) |
| `description` — string, required | `Order ${order.number}` |
| `callback_url` — string, required; callback-ում փոխանցվում են `status` և `order_number` | URL (կարող է պարունակել `?order=...` միայն UI-ի համար) |
| `webhook_url` — optional; params `status`, `order_number` | Նույն URL, POST handler |
| `external_order_id` — optional, merchant order id | `order.id` |
| Success response `data.redirect_url`, `data.order.order_number`, `data.order.order_guid` | redirectUrl; `order_guid`-ը պահպանվում է փորձի մեջ |
| Check status API `GET /vpos/order/status/{order_number}` | **Միակ աղբյուրը** վճարման ստատուսի համար |
| Order status `completed` = successfully paid; `rejected`, `expired` = ձախողում; `pending` = սպասում | Ստատուսների քարտեզ՝ §6 |

**Անվտանգություն.** Callback-ը և webhook-ը (spec-ում ստորագրություն չկա) — միայն ազդանշան «ստուգել ստատուսը»։ Ստատուսը **միշտ** ստուգվում է Check status API-ով՝ պահպանված `order_number`-ով։ **Եթե API-ն հասանելի չէ — callback params-ը չի օգտագործվում**. փորձը անցնում է `needs_review` և ստուգվում է reconciliation-ով։ Idempotency. եթե order-ը արդեն paid է նույն փորձով — կրկնակի callback-ը չի փոխում state։ `order_number` (GUID) վալիդացվում է UUID ֆորմատով։ Webhook/GET սխալի դեպքում պատասխանում ենք 400/redirect առանց ներքին սխալի տեքստի։

---

## 1. Ընդհանուր

- **Պրոտոկոլ.** Վճարումը սկսվում է **POST register** order FastShift API-ում (Bearer token), պատասխանից `redirect_url` — օգտատիրոջ redirect։ Callback — **callback_url** (user redirect, GET) և/կամ **webhook_url** (server POST)։ Ստատուս — **Check status API** (GET)։
- **Կապ.** FastShift-ից ստանում եք Bearer **Token** (test և live); IP whitelist — server-ի ելքային IP (⚠️ պահանջը spec-ում չկա, սեփականատերը պետք է հաստատի)։
- **Արտարժույթ.** AMD (ըստ պլանի)։ ⚠️ Spec-ում արժույթի դաշտ չկա ո՛չ request-ում, ո՛չ response-ում. սեփականատերը պետք է FastShift-ից հաստատի, որ merchant account-ը աշխատում է միայն AMD-ով։ Մինչ հաստատումը live-ի չանցնել։

### 1.1 API

| Էնդպոյնտ | URL |
|----------|-----|
| **Register order** | `https://merchants.fastshift.am/api/en/vpos/order/register` |
| **Check status** | `https://merchants.fastshift.am/api/en/vpos/order/status/{order_number}` |

Test/live — նույն host (ըստ FastShift-ի ուղեկցող նամակի. provider handover note for Pay by FastShift v1.0; request the current document from the provider; not stored in the template); տարբերությունը **token**-ի արժեքն է (FASTSHIFT_TOKEN / FASTSHIFT_LIVE_TOKEN)։ ⚠️ Spec-ում domain-ը նշված է `{domain}` — live host-ը սեփականատերը պետք է հաստատի։

---

## 2. Environment variables

```env
# --- FastShift ---
FASTSHIFT_TEST_MODE=true
FASTSHIFT_TOKEN=
FASTSHIFT_LIVE_TOKEN=
APP_URL=https://yoursite.com
```

- **Test.** `FASTSHIFT_TEST_MODE=true` → FASTSHIFT_TOKEN։
- **Live.** FASTSHIFT_LIVE_TOKEN։
- Token-ի արժեքը երբեք չպահել ռեպոզիտորիայում և չտպել log-երում։

---

## 3. Callback URL

FastShift-ում (register request-ում) փոխանցվում են.

| Պարամետր | URL |
|----------|-----|
| **callback_url** | `https://yoursite.com/api/v1/payments/fastshift/callback` |
| **webhook_url** (optional) | `https://yoursite.com/api/v1/payments/fastshift/callback` |

Երկուսն էլ ուղարկվում են նույն URL-ին (GET — user redirect, POST — webhook)։

---

## 4. Ինտեգրացիայի հոսք

1. Order + վճարման փորձ (provider: `fastshift`, status: `pending`), currency = AMD, նոր `order_number` (UUID v4), գումար (ամբողջ թիվ)։
2. **Register order** — POST `/api/en/vpos/order/register`, header `Authorization: Bearer {Token}`, body: `order_number`, `amount`, `description`, `callback_url`, `webhook_url`, `external_order_id`։
3. Պատասխան. HTTP 200 և `status` = `OK` → պահպանել `data.order.order_guid`, ստուգել `data.order.order_number` = ուղարկվածը և `data.order.amount` = ուղարկվածը → redirect `data.redirect_url`։ Այլ պատասխան (`INVALID_DATA`, `ERROR` և այլն) → init-ը ձախողված է, redirect չանել։
4. **callback_url** — FastShift redirects user GET with `status`, `order_number`։ Handler-ը կանչում է Check status API (§6) → redirect `/checkout/success?order=...` (`paid`), `/checkout?order=...` (`failed`) կամ «վճարումը ստուգվում է» էջ (`pending` / `needs_review`)։
5. **webhook_url** — FastShift POST with `status`, `order_number`։ Նույն handler, նույն ստուգումը, պատասխան 200։

---

## 5. Register request (POST)

**Headers.** `Authorization: Bearer {Token}`, `Content-Type: application/json`։

**Body (JSON).**

| Դաշտ | Նկարագրություն |
|------|------------------|
| order_number | **GUID/UUID** — եզակի յուրաքանչյուր փորձի համար, ոչ թե մեր պատվերի համարը։ Պահպանվում է փորձի մեջ |
| amount | Գումար (unsigned int)՝ ճիշտ այն, ինչ պահպանվում է փորձի մեջ. ոչ ամբողջ գումար → init reject |
| description | Օր. "Order 260218-12345" |
| callback_url | Full URL — user redirect after payment |
| webhook_url | Full URL — server-to-server (optional) |
| external_order_id | Order id (optional) |

**Response.** Spec. `{ "status": "OK", "data": { "order": { ... }, "redirect_url": "https://..." } }`։ Այլ կառուցվածք (օր. `redirect_url` արմատում) spec-ում չկա — չընդունել։

---

## 6. Callback / Webhook և Check status

**Callback/webhook params (spec).** `status`, `order_number`։ Դրանք **միայն ազդանշան են**։

**Փորձի նույնացում.**
1. `order_number`-ը վալիդացնել որպես UUID և գտնել փորձը **ճշգրիտ** `order_number`-ով։ Չգտնվեց → 400/redirect առանց մանրամասների, վիճակը չի փոխվում։
2. Եթե URL-ում կա մեր `order`, այն պետք է համընկնի փորձի պատվերին. անհամապատասխանություն → `needs_review`։
3. Փնտրում `order`-ով առանց `order_number`-ի, գումարով կամ այլ դաշտերով — արգելված է (`01-GENERAL-RULES.md` §2.3)։

**Check status API** — `GET /vpos/order/status/{պահպանված order_number}`.

| Պատասխան | Մեր ստատուսը |
|----------|---------------|
| HTTP 200, `status` = `OK`, `data.order.status` = `completed` + համընկնում (ստորև) | `paid` |
| HTTP 200, `status` = `OK`, `data.order.status` = `pending` | `pending` |
| HTTP 200, `status` = `OK`, `data.order.status` = `rejected` կամ `expired` + `order_number` համընկնում | `failed` |
| `completed`, բայց համընկնում չկա | `needs_review` + alert |
| `data.order.status`-ի այլ արժեք | `needs_review` |
| HTTP 401 `UNAUTHORIZED`, 403 `FORBIDDEN`, 404 `NOT_FOUND`, 422 `INVALID_DATA`, 400 `ERROR`, 500 `APP_ERROR`, timeout, ցանցային սխալ, չվերլուծվող պատասխան | `needs_review` (ստատուսի գործողությունը հասանելի չէ) — callback-ի `status`-ը **չի օգտագործվում** |

**Համընկնում `paid`-ի համար.**
- `data.order.order_number` === փորձի պահպանված `order_number`;
- `data.order.order_guid` === register-ից պահպանված `order_guid`;
- `data.order.amount` === փորձի պահպանված գումարը;
- արժույթ. response-ում դաշտ չկա — պահանջվում է, որ փորձի պահպանված արժույթը լինի AMD և սեփականատերը հաստատած լինի AMD-only պայմանը (⚠️ §1)։

Միայն `completed`-ն է հաջողություն։ `success`, `paid`, `SUCCESS`, `COMPLETED`, `PAID` և այլ արժեքներ spec-ում չկան — չընդունել։

- **GET (user redirect).** Query params → Check status → redirect ըստ արդյունքի։
- **POST (webhook).** JSON or application/x-www-form-urlencoded (⚠️ webhook-ի body-ի ձևաչափը spec-ում նշված չէ — սեփականատերը պետք է հաստատի)։ Check status → պատասխան 200։

---

## 7. Init API (ձեր նախագիծ)

POST `/api/v1/payments/fastshift/init` body `{ orderNumber }` → response `{ redirectUrl }`։ Frontend `window.location.href = redirectUrl`։

---

## 8. Cancel / Refund

PayByFastShift (vers25.02.25)-ում **cancel կամ refund API չկա**։ Admin-ում Cancel/Refund կոճակներ FastShift-ի համար չավելացնել։ Վերադարձը կատարվում է միայն FastShift-ի հետ սեփականատիրոջ համաձայնեցրած ընթացակարգով (⚠️ սեփականատերը պետք է հաստատի)։ Եթե վերադարձը գրանցվում է համակարգում, այն առանձին refund գործողություն է (`01-GENERAL-RULES.md` §2.4). նույն հաստատման կրկնակի մուտքագրումը չի ստեղծում երկրորդ վերադարձ, և վերադարձը երբեք order-ը չի դարձնում `paid`։

---

## 9. Checklist

- [ ] Env: FASTSHIFT_TEST_MODE, FASTSHIFT_TOKEN (test), FASTSHIFT_LIVE_TOKEN (live)։
- [ ] Register request. `order_number` = նոր **GUID (UUID)** յուրաքանչյուր փորձի համար; `amount` = ամբողջ թիվ առանց կլորացման; `order_guid`-ը պահպանված։
- [ ] Callback/webhook. փորձը գտնել ճշգրիտ `order_number`-ով; ստատուսը՝ միայն **GET /vpos/order/status** (պահպանված `order_number`-ով); `completed` + `order_number`, `order_guid`, `amount` համընկնում → `paid`։
- [ ] Status API-ն հասանելի չէ / անհայտ ստատուս / անհամապատասխանություն → `needs_review`, callback params-ի fallback չկա։
- [ ] Idempotent, եթե արդեն paid է նույն փորձով։
- [ ] GET callback → redirect user to success / checkout / «ստուգվում է»; POST webhook → 200; errors → 400/redirect without leaking internals։
- [ ] Checkout-ում FastShift ընտրելիս redirect to FastShift (ոչ card modal)։
- [ ] Acceptance-սցենարներ. `03-TESTING-GUIDE.md` §5։

---

## 10. Սեփականատերը պետք է հաստատի

| Հարց | Պատճառ |
|------|--------|
| Merchant account-ի արժույթը (AMD-only) | Spec-ում արժույթի դաշտ չկա |
| Live host-ը և test/live տարբերությունը | Spec-ում `{domain}`, host-ը նշված է միայն ուղեկցող նամակում |
| Webhook-ի body-ի ձևաչափը և ստորագրությունը | Spec-ում նշված չէ |
| Cancel / refund ընթացակարգը | Spec-ում API չկա |
| Փորձի ժամկետը (`expires_at`) և reconciliation-ի հաճախականությունը | Որոշում է, երբ `pending`-ը դառնում է `needs_review` |
| IP whitelist-ի պահանջը | Spec-ում չկա |

---

**Փաստաթղթի տարբերակ.** 1.3\
**Ամսաթիվ.** 2026-11-23
