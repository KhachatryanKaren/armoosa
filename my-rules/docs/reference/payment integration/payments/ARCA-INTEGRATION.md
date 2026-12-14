# Arca — руководство по интеграции

> Этот документ описывает интеграцию через систему **ArCa** — национальную платёжную систему Армении. Один и тот же API используют несколько банков (IDBank, Inecobank, ACBA и др.). Отличается только base URL и credentials.
>
> **Ameriabank** использует собственный API (vPOS) и **не относится** к этому документу — см. `AMERIABANK-INTEGRATION.md`.
>
> **Официальная документация:** provider specification ArCa Ipay Merchant API Manual (vPOS Merchant Manual), version 1.55.1.0 (request the current document from the provider; not stored in the template). Всё, чего нет в этой версии, помечено «⚠️ подтвердить у владельца».
>
> **Общие правила подтверждения оплаты:** `01-GENERAL-RULES.md` §2.1–§2.4 — обязательны.

---

## 1. Общие сведения

- **Протокол:** HTTPS POST, `application/x-www-form-urlencoded`
- **Аутентификация:** userName + password (от банка-эквайера)
- **Callback:** 1 URL (returnUrl) — redirect пользователя через браузер (не server-to-server)
- **3DS2:** `jsonParams: {"FORCE_3DS2":"true"}`
- **Валюты:** AMD (051), USD (840), EUR (978), RUB (643)

### Банки на Arca

| Банк | Base URL (test) | Base URL (live) |
|------|----------------|-----------------|
| **IDBank** | `https://ipaytest.arca.am:8445/payment/rest` | `https://ipay.arca.am/payment/rest` |
| **Inecobank** | `https://pg.inecoecom.am/payment/rest` (test credentials) | `https://pg.inecoecom.am/payment/rest` |
| **ACBA, Converse, Evoca, AMIO…** | Уточнить у банка | Уточнить у банка |

Inecobank использует свой gateway (`pg.inecoecom.am`), но API идентичный Arca — те же endpoint-ы, параметры и статусы.

---

## 2. Environment variables

```env
# --- Arca ---
ARCA_TEST_MODE=true
ARCA_BANK=idbank
# Test
ARCA_USERNAME=
ARCA_PASSWORD=
# Live
ARCA_LIVE_USERNAME=
ARCA_LIVE_PASSWORD=
# App URL (no trailing slash)
APP_URL=https://yoursite.com
```

- `ARCA_BANK` — определяет base URL (idbank → `ipay.arca.am`, inecobank → `pg.inecoecom.am`)
- `ARCA_TEST_MODE=true` → test credentials + test URL
- `ARCA_TEST_MODE` ≠ `true` → live credentials + live URL

---

## 3. Callback URL

| Параметр | URL |
|----------|-----|
| **returnUrl** | `https://yoursite.com/api/v1/payments/arca/callback?order={orderId}` |

returnUrl передаётся в запросе `register.do`. Arca redirect пользователя на этот URL после оплаты. Свой `order` в query — только подсказка для UI; связывание — по сохранённой попытке (§6).

---

## 4. Workflow

1. Пользователь подтверждает заказ → создаётся Order + попытка оплаты (provider: `arca`, status: `pending`) с **новым уникальным** `orderNumber`, суммой в минимальных единицах и кодом валюты
2. **register.do** — регистрация заказа в Arca (с явным `currency`), сохраняем `orderId` в попытке и получаем `formUrl`
3. Redirect пользователя на `formUrl` — страница ввода карточных данных (на стороне банка)
4. Пользователь оплачивает (3DS если требуется)
5. Arca redirect пользователя на **returnUrl** с параметром `orderId`
6. Найти попытку по точному `orderId`; вызвать **getOrderStatusExtended.do** с сохранённым `orderId` (не доверяем URL params)
7. Успех по §5.2 + совпадение `orderNumber`, `amount`, `currency` с попыткой → order `paid`, cart clear, EHDM print
8. Окончательный отказ (§5.2) → `failed`; любой неясный результат → `needs_review` (`01-GENERAL-RULES.md` §2.2)

---

## 5. API methods

### 5.1 register.do — регистрация заказа

**URL:** `{baseUrl}/register.do`

**Параметры (POST, form-data):**

| Параметр | Тип | Обязательный | Описание |
|----------|-----|-------------|----------|
| userName | string | Да | Логин от банка |
| password | string | Да | Пароль от банка |
| orderNumber | string | Да | Номер попытки в вашей системе (уникальный, AN..32; новый для каждой попытки — повтор даёт errorCode `1`) |
| amount | integer | Да | Сумма в **минимальных единицах** (1000 AMD = 100000) |
| currency | string | Нет по спецификации, **у нас — всегда** | ISO 4217 numeric: `051` (AMD), `840` (USD), `978` (EUR), `643` (RUB). Если не передать, спецификация считает `643` |
| returnUrl | string | Да | URL возврата пользователя |
| description | string | Нет | Описание заказа |
| language | string | Нет | `hy` / `ru` / `en` |
| pageView | string | Нет | `MOBILE` / `DESKTOP` |
| jsonParams | string | Нет | `{"FORCE_3DS2":"true"}` для принудительного 3DS2 |
| clientId | string | Нет | ID клиента (для привязки карт) |

**Ответ:**

| Поле | Описание |
|------|----------|
| orderId | ID заказа в Arca (UUID) |
| formUrl | URL платёжной формы — redirect пользователя сюда |
| errorCode | `0` = обработано без системных ошибок (может отсутствовать при успехе) |
| errorMessage | Описание ошибки (если есть) |

`orderId` и `formUrl` отсутствуют, если регистрация не удалась.

**Коды ошибок register.do:**
- `0` — успех
- `1` — заказ с таким номером уже зарегистрирован
- `3` — неизвестная валюта
- `4` — отсутствует обязательный параметр
- `5` — ошибка значения параметра
- `7` — системная ошибка

---

### 5.2 getOrderStatusExtended.do — проверка статуса

**URL:** `{baseUrl}/getOrderStatusExtended.do`

**Параметры (POST, form-data):**

| Параметр | Тип | Описание |
|----------|-----|----------|
| userName | string | Логин от банка |
| password | string | Пароль от банка |
| orderId | string | ID заказа от Arca — **сохранённый в попытке** (из register.do) |

**Ответ (ключевые поля, Manual 1.55.1.0 §7.1.5):**

| Поле | Описание |
|------|----------|
| errorCode | `0` = запрос обработан без системных ошибок. **Не показывает статус заказа** |
| orderNumber | Номер попытки в вашей системе |
| orderStatus | Состояние заказа (N2); **отсутствует, если заказ не найден** |
| actionCode | Код ответа последней операции (`0` = Approved, Приложение №1) |
| amount | Сумма платежа в минимальных единицах |
| currency | Код валюты ISO 4217 (если не указан — считается `643`) |
| paymentAmountInfo.* | `approvedAmount`, `depositedAmount`, `refundedAmount`, `paymentState` — **только в версии ответа 03** |

Набор полей зависит от версии getOrderStatusExtended (01 / 02 / 03), заданной в настройках мерчанта. ⚠️ Версию для вашего мерчанта подтвердить у владельца/банка. `paymentState` по спецификации — N2 (числовой); таблица его значений в спецификации не приведена — ⚠️ не использовать строковые значения (`"DEPOSITED"`) для решения об оплате.

**Значения orderStatus (официальная таблица):**

| orderStatus | Описание (Manual 1.55.1.0) | Наш статус |
|-------------|----------------------------|------------|
| 0 | Заказ зарегистрирован, но не оплачен | `pending` |
| 1 | Деньги захолдированы (двухстадийный) | `pending` — **не** `paid` до `deposit.do` и статуса 2 |
| **2** | **Проведена полная авторизация суммы заказа** | кандидат в `paid` (см. ниже) |
| 3 | Авторизация отменена | `cancelled` — только в потоке отмены; в потоке оплаты → `needs_review` |
| 4 | По транзакции проведена операция возврата | поток возврата; **не успех**; в потоке оплаты → `needs_review` |
| 5 | Инициирована авторизация через ACS банка-эмитента | `pending` |
| 6 | Авторизация отклонена | `failed` |
| отсутствует / другое | Заказ не найден / значение вне спецификации | `needs_review` |

Названия состояний в интерфейсе (CREATED, APPROVED, DECLINED, REVERSED, DEPOSITED, REFUNDED — §5.5) не являются значениями `orderStatus`; ⚠️ соответствие названий числовым кодам спецификация явно не задаёт.

**Success (`paid`)** — все условия одновременно:
- `errorCode` = `0` (или отсутствует) и HTTP-ответ получен;
- `orderStatus` = `2` и `actionCode` = `0`;
- `orderNumber` = `orderNumber` сохранённой попытки, а запрос был выполнен по сохранённому `orderId`;
- `amount` = сохранённой сумме попытки (минимальные единицы);
- `currency` присутствует и = сохранённому коду валюты. Отсутствие `currency` → `needs_review`, **никогда** не успех, в т. ч. для RUB-попытки: спецификация трактует отсутствие как `643` (provider specification Ipay Merchant API Manual 1.55.1.0, §7.1.5, поле `currency`; request the current document from the provider; not stored in the template), но по `01-GENERAL-RULES.md` §2.1 отсутствующее поле = несовпадение;
- если ответ версии 03: `paymentAmountInfo.depositedAmount` = сохранённой сумме, `refundedAmount` = 0 или отсутствует.

Иначе — `failed` только для `orderStatus` = `6`; всё остальное — `pending` / `needs_review` по таблице.

**Статусная операция недоступна** (timeout, сетевая ошибка, HTTP 5xx, `errorCode` ≠ 0, неразбираемый ответ) → `needs_review`, повторная проверка через reconciliation.

---

### 5.3 reverse.do — отмена платежа

**URL:** `{baseUrl}/reverse.do`

**Параметры:** userName, password, orderId.

Используется для отмены платежа (аналог Ameriabank CancelPayment). Срок — по договору интернет-эквайринга с банком (⚠️ подтвердить у владельца). По спецификации отмену можно выполнить **только один раз**; если она закончилась ошибкой, повторная отмена не пройдёт — поэтому неясный результат → `needs_review`, без автоматического повтора. `cancelled` — только после `errorCode` = 0 и повторной проверки getOrderStatusExtended (`orderStatus` = 3).

---

### 5.4 refund.do — возврат средств

**URL:** `{baseUrl}/refund.do`

**Параметры:** userName, password, orderId, amount.

`amount` — сумма возврата в минимальных единицах. По спецификации возврат возможен несколько раз, пока общая сумма возвратов не превышает сумму заказа. Для полного возврата — передать оставшуюся сумму.

Возврат — отдельная операция (`01-GENERAL-RULES.md` §2.4): запись с ключом идемпотентности создаётся до вызова `refund.do`; подтверждённой считается только после `errorCode` = 0 и повторной проверки getOrderStatusExtended (`refundedAmount` в версии 03 или `orderStatus` = 4 — ⚠️ поведение `orderStatus` при частичном возврате подтвердить у владельца). Повтор подтверждения той же операции не создаёт второй возврат и не отправляет повторный `refund.do`. Неясный результат → `needs_review`.

---

### 5.5 registerPreAuth.do + deposit.do — двухстадийный платёж

1. `registerPreAuth.do` — блокировка средств (параметры как register.do)
2. `deposit.do` — списание средств (orderId, amount)

Используется для авторизации с последующим подтверждением (бронирование и т.д.). `orderStatus` = 1 (hold) — не `paid`; `paid` — только после `deposit.do` и статуса 2 по правилам §5.2.

---

## 6. Важные нюансы

### Сумма в минимальных единицах

В отличие от Ameriabank (передаёт сумму как есть), Arca требует сумму в **минимальных единицах валюты**:
- AMD: 1000 AMD → `100000` (x100; ⚠️ экспоненту AMD подтвердить у банка-эквайера)
- USD: 10.50 USD → `1050`
- EUR: 25.00 EUR → `2500`

### returnUrl = browser redirect

Arca не отправляет server-to-server callback. Пользователь redirect через браузер на returnUrl. Это значит:
- `localhost` работает для тестов (Cloudflare Tunnel не нужен)
- Но если пользователь закроет браузер до redirect — callback не придёт
- Поэтому обязательна проверка статуса по расписанию (reconciliation) для `pending` попыток; по истечении срока, согласованного владельцем, — `needs_review`

### Идентификация заказа в callback

Arca добавляет `orderId` в returnUrl params. Связывание — **только** с сохранённой попыткой:
- найти попытку по точному `orderId` из returnUrl; не найдена → ошибка без утечки деталей, состояние заказов не меняется;
- если в returnUrl есть наш `order`, он должен совпадать с заказом попытки; расхождение → `needs_review`;
- статус запрашивать по `orderId` из сохранённой попытки; `orderNumber` в ответе должен совпадать с попыткой.

Поиск по сумме, по «последнему pending заказу» или по другим полям не допускается (`01-GENERAL-RULES.md` §2.3).

---

## 7. Структура файлов (Next.js)

```
app/api/v1/payments/arca/
  init/route.ts        -- POST: register.do, вернуть { redirectUrl: formUrl }
  callback/route.ts    -- GET: getOrderStatusExtended.do, update order, redirect

lib/payments/arca/
  config.ts            -- ENV, base URL по ARCA_BANK
  client.ts            -- register, getOrderStatus, reverse, refund
  types.ts             -- response types, status codes
```

---

## 8. Checklist

- [ ] ENV: `ARCA_TEST_MODE`, `ARCA_BANK`, `ARCA_USERNAME`, `ARCA_PASSWORD` (test/live), `APP_URL`
- [ ] register.do: новый уникальный `orderNumber` на попытку; amount в **минимальных единицах**; `currency` всегда явно; returnUrl с order ID; `jsonParams: {"FORCE_3DS2":"true"}`
- [ ] Callback: **не доверять URL params** — всегда `getOrderStatusExtended.do` по сохранённому `orderId`
- [ ] Success: `orderStatus === 2` и `actionCode === 0` + совпадение `orderNumber`, `amount`, `currency` с попыткой (§5.2)
- [ ] `orderStatus` 3 / 4 — не успех; 1 / 5 — `pending`; 6 — `failed`; отсутствует / неизвестен — `needs_review`
- [ ] Admin: reverse.do (отмена, один раз), refund.do (возврат; сумма всех возвратов ≤ суммы оплаты; идемпотентная операция)
- [ ] Валюты: 051 (AMD), 840 (USD), 978 (EUR), 643 (RUB)
- [ ] Checkout: redirect на formUrl (не card modal)
- [ ] Cart clear и EHDM print: только после `paid` по §5.2 (`orderStatus` = 2 + совпадение попытки, суммы и валюты; `01-GENERAL-RULES.md` §3). Название состояния `DEPOSITED` (provider specification Ipay Merchant API Manual 1.55.1.0, §5.5; request the current document from the provider; not stored in the template) и строковый `paymentState` для решения не использовать
- [ ] EHDM: fiscal print после paid (только AMD); не после ручной отметки в админке
- [ ] Для pending попыток: reconciliation по расписанию (returnUrl может не прийти)
- [ ] Acceptance-сценарии: `03-TESTING-GUIDE.md` §5

---

## 9. Требует подтверждения владельца

| Вопрос | Почему |
|--------|--------|
| Версия ответа getOrderStatusExtended (01 / 02 / 03) для мерчанта | От неё зависит наличие `paymentAmountInfo` |
| Значения `paymentAmountInfo.paymentState` (N2) | Таблица значений в Manual 1.55.1.0 не приведена |
| Соответствие названий CREATED…REFUNDED числовым `orderStatus` | Спецификация явно не задаёт |
| `orderStatus` после частичного возврата | Нужен для подтверждения возврата |
| Срок отмены (`reverse.do`) | По договору с банком |
| Экспонента AMD для `amount` | Подтвердить у банка-эквайера |
| Test/live base URL для Inecobank и других банков | В Manual 1.55.1.0 указаны адреса `ipaytest.arca.am` / `ipay.arca.am` |
| Одно- или двухстадийная схема мерчанта | Определяет, когда `orderStatus` = 2 |

---

**Версия:** 1.3\
**Дата:** 2026-11-23
