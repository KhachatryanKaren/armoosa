# 8. Dependency scanning

> [!info] Условные обозначения
> - **🤖 В коде** — задаёшь AI: добавить скрипт audit и запускать его локально.
> - **👤 Вручную** — включить Dependabot/Renovate в репозитории. Делаешь ты.

---

## 🤖👤 8.1 Dependency scanning (локальный audit / Dependabot/Renovate)

> CI приложения запускается только на `pull_request` и выполняет lint/typecheck/unit/build ([17-cicd.mdc](../../../../.cursor/rules/17-cicd.mdc)); dependency audit в CI не добавляется.

**Вариант А — в коде, запуск локально (🤖):**
- Перед merge/release запускать `npm audit --audit-level=high` (или `pnpm audit --audit-level=high`, `yarn audit`). При наличии уязвимостей уровня high/critical проверка должна падать (exit code ≠ 0).
- Опционально: Snyk или другой сканер, если настроен.
- Результат записать как evidence в PR/release: проверенный SHA, pass/fail/N/A с причиной, итоговая строка вывода.

**Проверка:** Локально при наличии уязвимости high — audit падает.

---

**Вариант Б — вручную в репозитории (👤):**
- **GitHub:** **Repository → Settings → Code security and analysis.** Включить **Dependabot alerts** и при желании **Dependabot security updates**. Тогда GitHub будет создавать PR с обновлениями уязвимых зависимостей.
- **Renovate (альтернатива):** Установить приложение Renovate для репо и настроить (по умолчанию создаёт PR для обновлений). В конфиге можно включить только security fixes.

**Проверка:** В разделе Security репозитория видны алерты по зависимостям; при появлении уязвимости приходит PR или уведомление.

---

**Рекомендация:** использовать оба подхода: 🤖 локальный `npm audit` как жёсткий гейт перед merge/release (с evidence) и 👤 Dependabot/Renovate для автоматических PR с фиксами.
