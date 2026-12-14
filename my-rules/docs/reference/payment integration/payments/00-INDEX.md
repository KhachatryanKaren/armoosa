# Payment Integration — документация

> Документация по интеграции платёжных систем для проектов на Next.js / NestJS. Каждый файл — самодостаточное руководство по конкретному провайдеру или теме.

---

## Порядок чтения

1. **01-GENERAL-RULES.md** — общие правила (URL-конвенция, статусы, правило отметки «оплачено», исключительные состояния, возвраты, безопасность, admin panel)
2. **02-NEW-METHOD-CHECKLIST.md** — чеклист при подключении нового провайдера
3. Руководство по конкретному провайдеру (см. ниже)
4. **03-TESTING-GUIDE.md** — тестирование (Cloudflare Tunnel, test flow, troubleshooting)

---

## Платёжные методы

### Карточные платежи (банки)

| Документ | Провайдер | Тип | Особенности |
|----------|-----------|-----|-------------|
| [AMERIABANK-INTEGRATION.md](AMERIABANK-INTEGRATION.md) | Ameriabank vPOS 3.1 | Карта | Собственный API; AMD/USD/EUR/RUB; Cancel 72h + Refund |
| [ARCA-INTEGRATION.md](ARCA-INTEGRATION.md) | Arca (IDBank, Inecobank, ACBA…) | Карта | Единый Arca API для нескольких банков; AMD/USD/EUR/RUB |

### Электронные кошельки

| Документ | Провайдер | Тип | Особенности |
|----------|-----------|-----|-------------|
| [IDRAM-INTEGRATION.md](IDRAM-INTEGRATION.md) | Idram | Кошелёк | Form POST; 2 server callback; checksum; только AMD |
| [TELCELL-INTEGRATION.md](TELCELL-INTEGRATION.md) | Telcell Money | Кошелёк | Redirect; server POST callback; checksum; без статусной операции в WEB v1.2; только AMD |
| [FASTSHIFT-INTEGRATION.md](FASTSHIFT-INTEGRATION.md) | FastShift | Кошелёк | Register order + GUID; Bearer token; Check status API; только AMD (⚠️ подтвердить) |

### Фискальные чеки (post-payment)

| Документ | Система | Описание |
|----------|---------|----------|
| [EHDM-INTEGRATION.md](EHDM-INTEGRATION.md) | ЭҺДМ (ecrm.taxservice.am) | Электронные фискальные чеки ПЕК; client certificate; auto-print после оплаты |

---

## Общие документы

| Документ | Описание |
|----------|----------|
| [01-GENERAL-RULES.md](01-GENERAL-RULES.md) | URL-конвенция, payment status, правило отметки «оплачено» (§2.1), исключительные состояния и `needs_review` (§2.2), запрещённые fallback-правила (§2.3), возврат/отмена (§2.4), cart clearing, ENV, безопасность, admin panel, checkout UI |
| [02-NEW-METHOD-CHECKLIST.md](02-NEW-METHOD-CHECKLIST.md) | Пошаговый чеклист для добавления нового платёжного метода (12 пунктов) |
| [03-TESTING-GUIDE.md](03-TESTING-GUIDE.md) | Cloudflare Tunnel (`dev.neetrino.com`), per-method test flow, что проверять, обязательные acceptance-сценарии на синтетических данных (§5), troubleshooting |

---

## URL-конвенция (кратко)

```
/api/v1/payments/{provider}/init       — POST, инициация платежа
/api/v1/payments/{provider}/callback   — GET/POST, callback от провайдера
/api/v1/payments/{provider}/success    — GET, redirect при успехе
/api/v1/payments/{provider}/fail       — GET, redirect при ошибке
```

Подробности: `01-GENERAL-RULES.md` → раздел 1.

---

## Официальная документация провайдеров

Официальные документы провайдеров (PDF, DOCX, ZIP, руководства, их расшифровки и сопроводительные письма) **в шаблоне не хранятся** (решение владельца от 2026-11-23). Актуальные документы провайдер выдаёт под каждый проект; они хранятся вне шаблона, в документах проекта, а credentials — только в секрет-хранилище / ENV. Папка `payment integration/official-api-integration-docs/` внесена в `.gitignore`, чтобы документы провайдеров не попали в шаблон случайно; история Git не переписывалась.

Руководства ссылаются на спецификации по названию и версии — `provider specification <название, версия> (request the current document from the provider; not stored in the template)`:

- **AmeriaBank** — AmeriaBank vPOS 3.1 API Protocol Description, version 3.1 (EN, AM)
- **Arca** — Ipay Merchant API Manual (vPOS Merchant Manual), version 1.55.1.0
- **IDram** — Idram Payment System merchant interface description, edition «Idram Merchant API New» (без номера версии)
- **TelCell** — «WEB Магазинный шлюз» v1.2; «Магазинный шлюз» v2 и v2.6 (архив провайдера от 26-02-09)
- **FastShift** — Pay by FastShift v1.0 (vers25.02.25) и сопроводительное письмо провайдера
- **EHDM** — ՀՀ ՊԵԿ electronic HDM integration manual, edition 11/2024

Руководства опираются только на эти версии. Если провайдер выдал другую версию, сверить руководство с ней до реализации. Поля, номера статусов и версии, которых в них нет, помечены «⚠️ подтвердить у владельца» и не должны угадываться при реализации.

---

## Рекомендуемый порядок интеграции

1. Ameriabank → 2. Arca (IDBank/Inecobank) → 3. Idram → 4. Telcell → 5. FastShift

---

**Версия:** 1.2\
**Дата:** 2026-11-23
