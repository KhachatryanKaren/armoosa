# Զարգացման կանոնների կաղապար (Cursor AI)

Cursor-ում AI-զարգացման կանոններով repo-ի կաղապար։ Next.js / NestJS, ճարտարապետություն, կոդ, անվտանգություն, թեստեր, դեպլոյ։

---

## Ինչպես սկսել

1. **Repo** — GitHub → Use this template → clone, բացի՛ր պրոյեկտի թղթապանակը Cursor-ում։ Առաջին commit-ով ամրագրի՛ր կաղապարի ճշգրիտ SHA-ն (և tag-ը, եթե կա) `template-origin.json`-ում՝ ըստ [template updates ուղեցույցի](docs/reference/template-updates/README.md#2-record-the-origin-in-a-new-project)։
2. **BRIEF** — լրացրու՛ `docs/BRIEF.md` (նկարագրություն, ֆունկցիաներ, ինտեգրացիաներ)։
3. **AI** — chat-ում. «Կարդա՛ docs/BRIEF.md, սկսի՛ր ըստ [project-onboarding Skill](.agents/skills/project-onboarding/SKILL.md)-ի. Փուլ 1 — չափը, Փուլ 2 — TECH_CARD. Սպասում եմ հաստատում կոդից առաջ»։
4. **Հաստատում** — TECH_CARD և ճարտարապետությունը հաստատի՛ր, ապա env։

---

## Մշակողի դերը

- **Կոդից առաջ:** BRIEF, TECH_CARD, ճարտարապետություն — AI-ն առաջարկում է, դու հաստատում ես։
- **Տվյալներ (AI-ն կխնդրի ըստ need-ի):** Neon (DATABASE_URL), R2 (bucket + բանալիներ), Vercel (env), Auth (OAuth), Resend/Stripe/Դոմեն — անհրաժեշտության դեպքում։
- **Env:** Ստեղծել `.env` + `.env.example` (առանց գաղտնիքների), `.gitignore`-ում — `.env`, `.env.local`. 
Հերթականություն. 
Neon → `.env`
R2 →  `.env`
Resend / Upstash (եթե պետք է) → `.env`. Գաղտնիքները միայն env-ում, `.env` — չի commit-վում։
- **Ընթացքում:** Պատասխանի՛ր AI-ի հարցերին, ստուգի՛ր PROGRESS.md, թեստավորի՛ր փուլերը։
- **Ավարտին:** TECH_CARD ✅, PROGRESS 100%, դեպլոյ + .env.example փաստաթղթավորված։

---

## Նախագծերի չափեր

| Չափ | Նկարագրություն | Կառուցվածք |
|-----|-----------------|------------|
| **A** | 1–3 ամիս, 5–15 ֆիչ | `src/app`, `components`, `lib` |
| **B** | 3–6 ամիս, 15–50 ֆիչ | `src/features/*`, `shared/*` |
| **C** | 6+ ամիս, 50+ ֆիչ | Monorepo `apps/*`, `packages/*` |

**Տեղեկատուներ.** [project sizing](.agents/skills/project-onboarding/references/project-sizing.md), `docs/reference/knowledge-base/`, `docs/reference/templates/` — նախագծի չափեր, տեխնիկական տեղեկություններ և փաստաթղթերի կաղապարներ։ Agent համակարգի կառուցվածքը՝ [`.agents/system/ARCHITECTURE.md`](.agents/system/ARCHITECTURE.md)։

## Rules և Skills

- `docs/` — ստեղծվող product-ի փաստաթղթեր։
- `.cursor/rules/` — Cursor-ի մշտական և file-scoped coding standards։
- `.agents/skills/` — Cursor-ի և Codex-ի reusable task workflow-ներ։
- [`.agents/catalog/`](.agents/catalog/) — Skill registry, profiles և external provenance։
- `.agents/system/` — Agent համակարգի architecture և governance փաստաթղթեր։
- Skill-ի մանրամասն references-ը բացվում են միայն անհրաժեշտության դեպքում։

Կառուցվածքի ստուգում (Rules-ի և Skills-ի frontmatter-ը ստուգվում է խիստ YAML 1.2 parser-ով, `scripts/agent-validation/`)՝

```bash
npm ci --ignore-scripts --no-audit --no-fund --prefix scripts/agent-validation
node scripts/validate-agent-config.mjs
node --test scripts/agent-validation/test/frontmatter.test.mjs scripts/agent-validation/test/template-origin.test.mjs
```

Նույն ստուգումը աշխատում է յուրաքանչյուր pull request-ի վրա՝ `.github/workflows/agent-config-validation.yml` (միայն կարդալու իրավունք, առանց deploy-ի)։

---

## Կանոնների թարմացում

Template-ի կանոնները թարմացվում են։ Յուրաքանչյուր նախագիծ `template-origin.json`-ում պահում է կաղապարի այն ճշգրիտ commit-ը (և SemVer tag-ը, եթե կա), որից ստեղծվել կամ վերջին անգամ թարմացվել է, ինչպես նաև `protectedPaths`՝ ֆայլեր, որոնք թարմացումը երբեք չի վերագրում (README, LICENSE, BRIEF, բրենդինգ)։

- **Ինչ է փոխվել** — [`docs/reference/template-updates/CHANGELOG.md`](docs/reference/template-updates/CHANGELOG.md) և `git diff <commit> template/main`։
- **Ինչպես թարմացնել** — առանձին branch-ում update block-ը կիրառում է `git apply --3way` միայն template-owned/shared ուղիների դրական ցուցակով (`protectedPaths`-ը բացառվում է, չդասակարգված ուղիները չեն կիրառվում, միայն ցուցադրվում են) և կանգ է առնում, եթե SHA-ն չկա/չի լուծվում, ancestry-ն հաստատված չէ կամ worktree-ն մաքուր չէ։ Առանց `merge --allow-unrelated-histories`-ի և ամբողջ ծառի checkout-ի. նախագծի կարգավորումները, տվյալները և բրենդինգը մնում են անփոփոխ, համընկնող փոփոխությունները դառնում են conflict-ներ։ Քայլերը՝ [template updates ուղեցույց](docs/reference/template-updates/README.md)։
- **Տարբերակներ** — SemVer (`vMAJOR.MINOR.PATCH`) ընդունված է Owner-ի որոշմամբ (2026-11-23). առաջին release-ը `v0.1.0`-ն է։ Նախագծերը պահում են ճշգրիտ SHA-ն և, release-ի դեպքում, tag-ը (տե՛ս ուղեցույցը)։

---

## Quality Automation

- **Հավելվածի CI** — միայն `pull_request`-ի վրա. lint (ներառյալ format check), typecheck, unit tests, build։ Merge-ից հետո `main`-ում չի կրկնվում։ Օրինակը՝ `docs/reference/workflows/ci-quality.yml.example`։
- **Լոկալ ստուգումներ** — e2e, dependency audit և secret scan-ը CI-ում չեն աշխատում. դրանք կատարվում են լոկալ՝ merge-ից կամ release-ից առաջ։ Արդյունքը գրանցվում է PR-ի կամ release-ի evidence-ում (ստուգված SHA, pass/fail/N/A՝ պատճառով, հղում ելքին առանց գաղտնի տվյալների)՝ ըստ [PR template-ի](.github/PULL_REQUEST_TEMPLATE.md)։
- **Rules-Template-ի validator** — `.github/workflows/agent-config-validation.yml`-ը ստուգում է միայն Agent կոնֆիգուրացիան. այն հավելվածի CI չէ և չի փոխարինում այն։
- **Deploy** — `.github/workflows/deploy-vercel.yml`-ը CI-ից առանձին workflow է (push `main`/`deploy`/`staging`)։

Պրոյեկտ ստեղծելուց հետո AI-ն կարգավորում է TECH_CARD-ում հաստատված quality workflow-ը։ Մշակողը կարգավորում է Branch Protection (`main`), Secret Protection և dependency updates՝ ըստ ընտրված platform-ի։

---

[MIT](LICENSE) — ազատ օգտագործում և հարմարեցում։
