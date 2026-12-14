## Նկարագրություն

<!-- Համառոտ. ինչ արվել է և ինչու -->

## Փոփոխությունների տիպ

- [ ] Բագի ուղղում
- [ ] Նոր հնարավորություն / կանոն
- [ ] Փաստաթղթավորման թարմացում
- [ ] Ռեֆակտորինգ / կառուցվածքի բարելավում
- [ ] Այլ (նկարագրի՛ր ներքևում)

## Կապված issue

<!-- Օր. Closes #123 -->

## Ստուգացուցակ

- [ ] Կանոններ/փաստաթղթեր համաձայնեցված են առկա ոճի հետ
- [ ] Կանոնների ֆայլերի համարակալումն ու անունները համապատասխանում են կոնվենցիաներին (00-core, 01-..., globs)
- [ ] Կոնֆլիկտներ այլ կանոնների հետ չկան
- [ ] README-ն թարմացվել է անհրաժեշտության դեպքում

## Evidence

<!--
Ստուգված SHA-ն PR-ի head commit-ն է։ Կարգավիճակ՝ pass / fail / N/A (N/A-ն միշտ պատճառով)։
Ելք՝ CI run-ի հղում կամ լոկալ ելքի ամփոփում/հղում։ Գաղտնիքներ, token-ներ, PII, ամբողջական env կամ secret scan-ի գտած արժեքներ չտեղադրել։
Քաղաքականությունը՝ .cursor/rules/17-cicd.mdc։ Release-ի համար նույն ձևաչափը՝ docs/reference/Check/Quality/release-audit-checklist.md (Release Readiness Summary)։

Սինթետիկ օրինակ.
SHA: 0123456789abcdef0123456789abcdef01234567
| lint/typecheck/unit/build | CI, pull_request | pass | https://github.com/example-org/example-app/actions/runs/1000000001 |
| e2e | լոկալ | N/A | փոխվել են միայն փաստաթղթեր, UI/API-ն չի փոխվել |
| dependency audit | լոկալ | pass | `pnpm audit --audit-level=high` — 0 high, 0 critical |
| secret scan | լոկալ | pass | `gitleaks git --redact` — no leaks found |
| agent-config validation | CI, pull_request | pass | https://github.com/example-org/example-app/actions/runs/1000000002 |
-->

Ստուգված SHA: `<head SHA>`

| Ստուգում | Որտեղ | Կարգավիճակ | Ելք |
| --- | --- | --- | --- |
| lint / typecheck / unit / build | CI, `pull_request` | | |
| e2e | լոկալ | | |
| dependency audit | լոկալ | | |
| secret scan | լոկալ | | |
| agent-config validation | CI, `pull_request` | | |

## Լրացուցիչ

<!-- Հղումներ, screenshot-ներ, նշումներ revue-ի համար -->
