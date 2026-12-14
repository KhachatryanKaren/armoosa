# Чеклист: подключение нового платёжного метода

> Универсальный пошаговый чеклист для интеграции любого платёжного провайдера. Без привязки к конкретному API — только структура и порядок действий.

---

## Перед началом

- [ ] Прочитать `01-GENERAL-RULES.md` (общие правила, URL-конвенция, статусы)
- [ ] Получить от провайдера: официальную документацию API с номером версии, test credentials, контакт техподдержки
- [ ] Хранить официальную спецификацию вне шаблона — в документах проекта, полученных от провайдера (в репозиторий шаблона не добавлять, см. `00-INDEX.md`); в руководстве ссылаться на неё как `provider specification <название, версия>` без путей к файлам; всё, чего нет в спецификации (поля, коды статусов, форматы, версии), пометить «⚠️ подтвердить у владельца» — не угадывать
- [ ] Выписать из спецификации: статусную операцию (если есть), однозначно успешный статус, окончательные отрицательные статусы, промежуточные статусы, поля идентификатора, суммы и валюты в подтверждении
- [ ] Определить тип интеграции: redirect / form POST / iframe

---

## 1. ENV переменные

- [ ] Добавить в `.env` и `.env.example`:
  - `{PROVIDER}_TEST_MODE=true`
  - Test credentials (ключи, токены, пароли)
  - Live credentials (отдельные переменные `{PROVIDER}_LIVE_*`)
- [ ] Убедиться, что `.env` в `.gitignore`
- [ ] Создать config-модуль: `lib/payments/{provider}/config.ts` — читает ENV, выбирает test/live

---

## 2. Callback URL

- [ ] Определить, какие URL нужны провайдеру (callback, success, fail, webhook)
- [ ] Зарегистрировать URL у провайдера (панель мерчанта или через API)
- [ ] URL по конвенции: `/api/v1/payments/{provider}/callback`, `/success`, `/fail`

---

## 3. Init endpoint

- [ ] Создать `POST /api/v1/payments/{provider}/init`
- [ ] Файл: `app/api/v1/payments/{provider}/init/route.ts`
- [ ] Логика:
  - Найти order в БД, проверить что `paymentStatus = pending`
  - Проверить валюту (если провайдер поддерживает только AMD — reject для других)
  - Проверить, что сумму можно передать провайдеру без округления (иначе reject)
  - Создать **новую** запись попытки оплаты (attempt) с уникальным идентификатором для провайдера, суммой ровно в отправляемом виде и валютой — `01-GENERAL-RULES.md` §2.1
  - Вызвать API провайдера для регистрации платежа; сохранить в попытке идентификаторы из ответа
  - Вернуть `{ redirectUrl }` или `{ formAction, formData }` для frontend

---

## 4. Callback handler

- [ ] Создать handler для каждого callback endpoint
- [ ] Файл: `app/api/v1/payments/{provider}/callback/route.ts` (+ success, fail если нужны)
- [ ] Логика:
  - Получить параметры из request (query / body)
  - Найти **сохранённую попытку** по точному идентификатору; без fallback-правил (`01-GENERAL-RULES.md` §2.3)
  - **Проверить статус через статусную операцию провайдера**; checksum callback-а — только если статусной операции нет в спецификации (не доверять URL params)
  - Сверить идентификатор, сумму и валюту подтверждения с попыткой (§2.1)
  - Обновить order/payment status (`paid` / `failed` / `needs_review`) — исключительные состояния §2.2
  - Idempotency: если order уже `paid` по этой же попытке — не обновлять повторно
  - При `paid`: очистить корзину (logged-in user), вызвать EHDM print
  - Вернуть ответ в формате, который ожидает провайдер (plain text `OK`, 200, redirect)

---

## 5. Payment status update

- [ ] Модель Payment attempt: provider, status, идентификаторы для/от провайдера, сумма (в единицах провайдера), валюта, paidAt
- [ ] Модель Refund/Cancel operation: attempt, сумма, валюта, идентификатор операции у провайдера, ключ идемпотентности, статус операции
- [ ] Модель Order: paymentStatus, paymentMethod
- [ ] Transitions: `pending → paid`, `pending → failed`, `pending → needs_review`, `needs_review → paid / failed` (только по §2.1 через reconciliation), `paid → cancelled`, `paid → refunded`
- [ ] `refunded` / `cancelled` никогда не переходят обратно в `paid`; возврат — не успешная оплата (§2.4)
- [ ] Event log: записывать каждое изменение статуса (кто, когда, с какого на какой, результат сверки)

---

## 6. Очистка корзины

- [ ] Cart clear вызывается только при `paymentStatus = paid`
- [ ] На success page: проверить `paymentStatus = paid` в БД перед очисткой (статус в URL не учитывать)
- [ ] При `failed` / `needs_review`: корзина остаётся

---

## 7. Admin UI

- [ ] Список заказов: колонки Payment Status, Payment Method
- [ ] Детали заказа: блок Payment Info (статус, метод, transaction ID, дата)
- [ ] Кнопка Cancel (если провайдер поддерживает отмену; `cancelled` — после проверенного ответа провайдера)
- [ ] Кнопка Refund (если провайдер поддерживает возврат; полный/частичный; идемпотентная операция)
- [ ] Кнопка «Проверить статус» (reconcile по сохранённой попытке, §2.2); ручной отметки `paid` без проверенного подтверждения провайдера нет
- [ ] История статусов — лог изменений

---

## 8. Профиль пользователя

- [ ] «Мои заказы»: payment status и payment method для каждого заказа
- [ ] Ссылка на фискальный чек (если создан)

---

## 9. Checkout UI

- [ ] Добавить провайдера в выбор способов оплаты
- [ ] Определить тип: redirect / form POST
- [ ] Для redirect: `window.location.href = redirectUrl`
- [ ] Для form POST: построить form и submit (Idram)
- [ ] Card modal **не нужен** для redirect-based провайдеров

---

## 10. Тестирование

- [ ] Настроить test credentials в `.env`
- [ ] Если callback server-to-server (Idram, Telcell, FastShift webhook): запустить Cloudflare Tunnel (`dev.neetrino.com`)
- [ ] Протестировать success flow (полный цикл)
- [ ] Протестировать fail flow
- [ ] Протестировать duplicate callback (idempotency)
- [ ] Пройти обязательные acceptance-сценарии на синтетических данных (`03-TESTING-GUIDE.md` §5): несоответствие попытки/суммы/валюты, недоступность статусной операции, повтор подтверждения возврата
- [ ] Проверить cart clearing после success
- [ ] Проверить payment status в admin и профиле
- [ ] Подробности: `03-TESTING-GUIDE.md`

---

## 11. EHDM (фискальный чек)

- [ ] В callback handler при `paid`: вызвать `printReceiptForOrder(orderId)` (fire-and-forget)
- [ ] При переводе в `paid` через reconciliation из админки: тоже вызвать EHDM print
- [ ] Не печатать дважды (проверка существующего receipt)
- [ ] Только для заказов в AMD
- [ ] Подробности: `EHDM-INTEGRATION.md`

---

## 12. Финальная проверка

- [ ] Все ENV добавлены в `.env.example` (без значений)
- [ ] Документация провайдера: `{PROVIDER}-INTEGRATION.md` в этой папке
- [ ] Callback URL зарегистрированы у провайдера (test + production)
- [ ] Test/live переключение через `{PROVIDER}_TEST_MODE`
- [ ] Production: переключить `TEST_MODE=false`, обновить credentials

---

**Версия:** 1.2\
**Дата:** 2026-11-23
