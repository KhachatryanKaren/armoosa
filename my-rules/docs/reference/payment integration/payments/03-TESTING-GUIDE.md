# Тестирование платёжных интеграций

> Единый гайд по тестированию всех платёжных провайдеров: настройка окружения, Cloudflare Tunnel, test flow для каждого метода, что проверять, обязательные acceptance-сценарии, troubleshooting.
>
> Правила подтверждения оплаты, которые здесь проверяются: `01-GENERAL-RULES.md` §2.1–§2.4.

---

## 1. Общие принципы

- Все провайдеры поддерживают **test и production** режимы
- Переключение через ENV: `{PROVIDER}_TEST_MODE=true`
- Test режим использует тестовые credentials — реальные деньги не списываются
- Один и тот же код для test и production (разные credentials/URL)
- Acceptance-сценарии §5 выполняются **только на синтетических данных** с подменённым (mock/stub) клиентом провайдера — без запросов к рабочим (production) платёжным сервисам, без реальных карт, кошельков и credentials

---

## 2. Cloudflare Tunnel — публичный URL для localhost

Некоторые провайдеры отправляют server-to-server callback (POST на ваш URL). С `localhost` это не работает — нужен публичный туннель.

Мы используем **Cloudflare Tunnel** с постоянным тестовым доменом `dev.neetrino.com`.

### Кому нужен туннель

| Провайдер | Нужен туннель для теста | Причина |
|-----------|------------------------|---------|
| Ameriabank | Нет | BackURL = redirect через браузер |
| Arca | Нет | returnUrl = redirect через браузер |
| Idram | **Да** | RESULT_URL = server-to-server POST |
| Telcell | **Да** | RESULT_URL = server-to-server callback |
| FastShift | Частично | callback_url = redirect (работает без туннеля); webhook_url = server POST (нужен туннель) |

### Преимущества перед ngrok

- **Постоянный домен** `dev.neetrino.com` — не меняется при перезапуске
- Не нужно обновлять `.env` и перерегистрировать URL у провайдера после каждого запуска
- Бесплатно (в рамках Cloudflare)

### Настройка (один раз)

**Установка `cloudflared`:**

```bash
brew install cloudflare/cloudflare/cloudflared
cloudflared login
```

После `login` — авторизоваться в браузере, выбрать zone `neetrino.com`.

**Создание туннеля:**

```bash
cloudflared tunnel create dev-neetrino
cloudflared tunnel route dns dev-neetrino dev.neetrino.com
```

Это создаёт туннель и привязывает `dev.neetrino.com` к нему (выполняется один раз).

### Запуск

Терминал 1 — приложение:
```bash
npm run dev
```

Терминал 2 — туннель:
```bash
cloudflared tunnel run --url http://localhost:3000 dev-neetrino
```

После запуска `https://dev.neetrino.com` проксирует на `localhost:3000`.

### Настройка .env

```
APP_URL=https://dev.neetrino.com
```

URL **постоянный** — менять `.env` при перезапуске туннеля не нужно.

### Важно

- Оба процесса должны быть запущены: Next.js + cloudflared
- Открывать сайт для теста по `https://dev.neetrino.com` (не localhost) — чтобы callback URL-ы совпадали
- SSL обеспечивается Cloudflare автоматически
- Если туннель не стартует — проверить `cloudflared tunnel list` и что DNS-запись существует

---

## 3. Тестирование по провайдерам

### 3.1 Ameriabank

**Получить:** test ClientID, Username, Password — от Ameriabank.

**ENV:**
```
AMERIA_TEST_MODE=true
AMERIA_CLIENT_ID=...
AMERIA_USERNAME=...
AMERIA_PASSWORD=...
```

**Test base URL:** `https://servicestest.ameriabank.am/VPOS`

**Test flow:**
1. Checkout → выбрать Ameriabank → init
2. InitPayment → получить PaymentID → redirect на Pay page
3. Ввести тестовые карточные данные на странице банка
4. Банк redirect на callback URL (GET) с query params
5. Callback: найти попытку по точному `paymentID` → вызвать GetPaymentDetails с сохранённым PaymentID → `ResponseCode === "00"`, `OrderStatus === 2`, совпадение `OrderID`, `Amount`, `Currency` с попыткой
6. Проверить: order `paid`, корзина очищена, EHDM receipt

**Туннель:** не нужен (BackURL = browser redirect, localhost работает).

**Тестовые карты:** запросить у банка (обычно предоставляют при выдаче test credentials).

---

### 3.2 Arca (IDBank / Inecobank)

**Получить:** test userName, password — от банка (IDBank, Inecobank и т.д.).

**ENV:**
```
ARCA_TEST_MODE=true
ARCA_USERNAME=...
ARCA_PASSWORD=...
```

**Test base URL:**
- IDBank: `https://ipaytest.arca.am:8445/payment/rest`
- Inecobank: `https://pg.inecoecom.am/payment/rest` (test credentials)

**Test flow:**
1. Checkout → выбрать Arca → init
2. register.do → получить formUrl → redirect
3. Ввести тестовые карточные данные
4. Arca redirect на returnUrl с orderId
5. Callback: найти попытку по точному `orderId` → вызвать getOrderStatusExtended.do с сохранённым orderId → `orderStatus = 2`, `actionCode = 0`, совпадение `orderNumber`, `amount`, `currency` с попыткой
6. Проверить: order `paid`, корзина очищена, EHDM receipt

**Туннель:** не нужен (returnUrl = browser redirect).

---

### 3.3 Idram

**Получить:** test EDP_REC_ACCOUNT, SECRET_KEY — запросить у технического персонала Idram.

**ENV:**
```
IDRAM_TEST_MODE=true
IDRAM_REC_ACCOUNT=...
IDRAM_SECRET_KEY=...
```

**Form URL (test и live одинаковый):** `https://banking.idram.am/Payment/GetPayment`

**Test flow:**
1. Checkout → выбрать Idram → init → получить formAction + formData
2. Frontend submit form POST → banking.idram.am
3. Idram отправляет 2 POST на RESULT_URL:
   - (a) Precheck: `EDP_PRECHECK=YES` → попытка по точному `EDP_BILL_NO`, сумма точно равна сохранённой → ответить `OK` (plain text)
   - (b) Confirmation: с EDP_CHECKSUM → проверить checksum, затем попытку и сумму (без допуска), ответить `OK`
4. Idram redirect пользователя на SUCCESS_URL / FAIL_URL
5. Проверить: order `paid`, корзина очищена, EHDM receipt

**Туннель:** **обязателен** (RESULT_URL = server-to-server POST).

**Регистрация URL у Idram:**

| Параметр | URL |
|----------|-----|
| RESULT_URL | `https://dev.neetrino.com/api/v1/payments/idram/callback` |
| SUCCESS_URL | `https://dev.neetrino.com/api/v1/payments/idram/success` |
| FAIL_URL | `https://dev.neetrino.com/api/v1/payments/idram/fail` |

---

### 3.4 Telcell

**Получить:** test shop_id, shop_key — от Telcell.

**ENV:**
```
TELCELL_TEST_MODE=true
TELCELL_SHOP_ID=...
TELCELL_SHOP_KEY=...
```

**API URL:** `https://telcellmoney.am/invoices` (WEB v1.2). ⚠️ Test URL для PostInvoice подтвердить у владельца — v2.x указывает для test-контура `proto_test2` (см. `TELCELL-INTEGRATION.md` §1.1)

**Test flow:**
1. Checkout → выбрать Telcell → init → получить redirectUrl
2. Redirect → telcellmoney.am → оплата
3. Telcell отправляет callback на RESULT_URL (POST): invoice, issuer_id, payment_id, currency, sum, time, status, checksum
4. Проверить checksum (одна формула WEB v1.2) → найти попытку по точному `issuer_id` → `status === "PAID"` и совпадение `sum`, `currency` с попыткой → order paid
5. Telcell redirect пользователя на REDIRECT_URL
6. Проверить: order `paid`, корзина очищена, EHDM receipt

**Туннель:** **обязателен** (RESULT_URL = server callback).

**Регистрация URL у Telcell:**

| Параметр | URL |
|----------|-----|
| RESULT_URL | `https://dev.neetrino.com/api/v1/payments/telcell/callback` |
| REDIRECT_URL | `https://dev.neetrino.com/api/v1/payments/telcell/redirect` |

---

### 3.5 FastShift

**Получить:** test Bearer Token — от FastShift.

**ENV:**
```
FASTSHIFT_TEST_MODE=true
FASTSHIFT_TOKEN=...
```

**Register URL (test и live одинаковый):** `https://merchants.fastshift.am/api/en/vpos/order/register`

**Test flow:**
1. Checkout → выбрать FastShift → init
2. Register order → получить redirect_url → redirect
3. Пользователь оплачивает
4. FastShift redirect на callback_url (GET) с status, order_number
5. Callback: найти попытку по точному `order_number` → FastShift Status API (GET `/vpos/order/status/{сохранённый order_number}`) → `data.order.status === "completed"` и совпадение `order_number`, `order_guid`, `amount` с попыткой. Status API недоступен → `needs_review` (статус из callback не используется)
6. Проверить: order `paid`, корзина очищена, EHDM receipt

**Туннель:** нужен только для webhook_url (POST). callback_url (GET redirect) работает с localhost.

---

## 4. Что проверять (все провайдеры)

- [ ] **Success flow** — полный цикл: checkout → оплата → callback → order paid → cart clear → EHDM
- [ ] **Fail flow** — отклонённая оплата → order failed → корзина остаётся
- [ ] **Duplicate callback** — повторный callback не меняет состояние (idempotency)
- [ ] **Неверный checksum** (Idram, Telcell) — callback отклоняется
- [ ] **Несуществующий order** — callback возвращает ошибку без утечки данных
- [ ] **Cart clearing** — только при paid, не при failed
- [ ] **Payment status в admin** — корректное отображение в списке и деталях
- [ ] **Payment status в профиле** — корректное отображение для пользователя
- [ ] **EHDM print** — фискальный чек создан при paid (только AMD)
- [ ] **Cancel / Refund** (если поддерживается) — через admin кнопки; статус «возврат» не считается успешной оплатой
- [ ] **needs_review** — неясные статусы не дают ни `paid`, ни `failed`; корзина и EHDM не затрагиваются
- [ ] **Обязательные acceptance-сценарии** — §5

---

## 5. Обязательные acceptance-сценарии (для разработчика)

Выполняются до приёмки каждого провайдера. Условия:

- **Только синтетические данные:** выдуманные заказы, попытки и ответы провайдера (fixtures) через mock/stub клиента провайдера на уровне кода. Не обращаться к рабочим (production) сервисам провайдеров, не использовать реальные карты, кошельки, токены и ключи; значения credentials в тестах и отчётах не выводить.
- Каждый сценарий — автоматический тест (unit/integration) с проверкой итогового состояния: `paymentStatus`, записи попытки/операции, корзина, вызов EHDM, лог статусов.
- Общий ожидаемый результат для «не подтверждено»: заказ **не** `paid`, `needs_review`, корзина не очищена, EHDM print не вызван, в логе — причина (какое поле не совпало / какая операция недоступна).

### 5.1 Сценарии

| ID | Сценарий | Синтетическое условие | Ожидаемый результат |
|----|----------|-----------------------|---------------------|
| AC-01 | Несоответствие попытки | Провайдер (mock) отвечает успешным статусом, но идентификатор заказа/платежа в ответе отличается от сохранённой попытки | `needs_review`, алерт; исходная попытка не меняется |
| AC-02 | Callback для неизвестной попытки | Callback с идентификатором, которого нет среди сохранённых попыток (в т. ч. наш `order` в URL указывает на другой заказ) | Ни один заказ не меняет состояние; ответ без утечки деталей; при расхождении `order` и попытки — `needs_review` |
| AC-03 | Несоответствие суммы | Успешный статус, сумма отличается от сохранённой на одну минимальную единицу (больше и меньше) | `needs_review` в обоих случаях |
| AC-04 | Сумма отсутствует | Успешный статус без поля суммы | `needs_review` |
| AC-05 | Несоответствие валюты | Успешный статус, валюта отличается от сохранённой | `needs_review` |
| AC-06 | Валюта отсутствует | Успешный статус без поля валюты (для провайдеров, у которых валюта есть в спецификации) | `needs_review` |
| AC-07 | Статусная операция недоступна | Callback/redirect с «успехом» в параметрах; статусная операция (mock) — timeout, сетевая ошибка, HTTP 5xx, 401/403, неразбираемый ответ | `needs_review`, не `paid` и не `failed`; статус из callback-параметров не использован |
| AC-08 | Восстановление после недоступности | После AC-07 reconciliation повторно вызывает статусную операцию (mock отвечает корректно и совпадает) | Переход в `paid` ровно один раз; корзина очищена и EHDM вызван один раз |
| AC-09 | Повтор подтверждения возврата | Одно и то же положительное подтверждение возврата обрабатывается дважды (повтор ответа, двойное нажатие, повтор задачи) | Одна запись возврата; возвращённая сумма не удвоена; второй запрос возврата провайдеру не отправлен; заказ не возвращается в `paid` |
| AC-10 | Неясный результат возврата | Запрос возврата (mock) — timeout без ответа | Операция возврата `needs_review`; повторный запрос возврата не отправлен до проверки статуса |
| AC-11 | Возврат ≠ успешная оплата | В потоке подтверждения оплаты статусная операция (mock) возвращает статус «возврат» / «отмена» | Не `paid`; `needs_review` |
| AC-12 | Неизвестный статус | Статус или формат значения, которого нет в официальной спецификации (в т. ч. альтернативные строки «успеха», `"0"` вместо `"00"`) | `needs_review` |
| AC-13 | Повторное подтверждение оплаты | Тот же успешный callback/статус по той же попытке приходит дважды | Состояние не меняется; корзина и EHDM — один раз |

### 5.2 Что считается попыткой, суммой, валютой и статусной операцией

| Провайдер | Попытка (точное совпадение) | Сумма | Валюта | Статусная операция для AC-07 | Возврат для AC-09/AC-10 |
|-----------|-----------------------------|-------|--------|------------------------------|-------------------------|
| Ameriabank | `PaymentID`, `OrderID`, `Opaque` | `Amount` (+ `DepositedAmount`, если есть) | `Currency` (⚠️ формат) | GetPaymentDetails | RefundPayment + GetPaymentDetails (`RefundedAmount`) |
| Arca | `orderId`, `orderNumber` | `amount` (минимальные единицы; v03: `depositedAmount`) | `currency` — обязателен в ответе. Отсутствие → `needs_review`, **никогда** не успех, в т. ч. для RUB-попытки: спецификация трактует отсутствие как 643 (provider specification Ipay Merchant API Manual 1.55.1.0, §7.1.5; request the current document from the provider; not stored in the template), но по §2.1 отсутствующее поле = несовпадение | getOrderStatusExtended.do (`errorCode` ≠ 0 — тоже недоступность) | refund.do + getOrderStatusExtended.do |
| Idram | `EDP_BILL_NO` (точное значение попытки), `EDP_REC_ACCOUNT`; `EDP_TRANS_ID` для идемпотентности | `EDP_AMOUNT` — точное десятичное равенство без допуска (`IDRAM-INTEGRATION.md` §6.3) | ⚠️ Поля нет в спецификации: AC-05/AC-06 проверяются на init — попытка не в AMD отклоняется | Нет: подтверждение — только callback (b) с валидным `EDP_CHECKSUM`; AC-07 проверяет, что без него заказ остаётся `pending`, а по истечении срока — `needs_review` | ⚠️ API возврата нет в спецификации — ручная запись подтверждения возврата |
| FastShift | `order_number`, `order_guid` | `data.order.amount` | ⚠️ Поля нет в спецификации: AC-05/AC-06 проверяются на init — попытка не в AMD отклоняется | Check status API (HTTP 401/403/404/422/400/500, timeout) | ⚠️ API возврата нет в спецификации — AC-09 проверяет ручную запись подтверждения возврата |
| Telcell | `issuer_id` (точное base64-значение), `invoice` | `sum` (⚠️ формат) | `currency` (⚠️ формат) | WEB v1.2 — нет: AC-07 проверяет, что без валидного callback заказ остаётся `pending`, а по истечении срока — `needs_review`; `check_bill` — ⚠️ если подтверждён | `refund_bill` — ⚠️ если подтверждён; иначе ручная запись |

Для Telcell дополнительно: невалидный checksum → запрос отклонён, состояние не меняется; callback c `issuer_id` в другом формате (decoded / число) → попытка не найдена, fallback по `sum`+`currency` не выполняется.

---

## 6. Troubleshooting

| Проблема | Причина | Решение |
|----------|---------|---------|
| RESULT_URL не доходит | Cloudflare Tunnel не запущен или DNS не настроен | Проверить `cloudflared tunnel list`, убедиться что `dev.neetrino.com` резолвится |
| Checksum mismatch (Idram) | Неверный порядок полей в MD5 | Порядок: `EDP_REC_ACCOUNT:EDP_AMOUNT:SECRET_KEY:EDP_BILL_NO:EDP_PAYER_ACCOUNT:EDP_TRANS_ID:EDP_TRANS_DATE` |
| Checksum mismatch (Telcell) | Неверный порядок полей | Порядок: `shop_key+invoice+issuer_id+payment_id+currency+sum+time+status` |
| Order not found (Telcell) | `issuer_id` в callback не совпадает с сохранённым base64-значением | Не перебирать варианты декодирования и не искать по `sum`+`currency`. Зафиксировать фактический формат и подтвердить у владельца (`TELCELL-INTEGRATION.md` §12) |
| Ameriabank: заказ в `needs_review`, хотя на странице банка «успех» | `ResponseCode` не равен ровно `"00"`, `OrderStatus` не `2` или не совпали `OrderID` / `Amount` / `Currency` | Посмотреть в логе, какое условие не выполнено. Не использовать `startsWith("00")` и не считать `4` (refunded) успехом; формат подтвердить у владельца (`AMERIABANK-INTEGRATION.md` §14) |
| Arca сумма неверная | Не умножена на 100 | Сумма в минимальных единицах: 1000 AMD = 100000 |
| Arca валюта 643 вместо 051 | `currency` не передан в register.do | Всегда передавать `currency` явно |
| FastShift order_number не найден | GUID формат не совпадает | Валидировать UUID формат |
| Туннель не стартует | Туннель не создан или не авторизован | `cloudflared tunnel list` → `cloudflared login` → `cloudflared tunnel create dev-neetrino` |
| SSL ошибка при callback | Cloudflare сертификат не выпущен | Подождать 1–2 мин после первого запуска; проверить DNS в Cloudflare dashboard |

---

**Версия:** 1.4\
**Дата:** 2026-11-23
