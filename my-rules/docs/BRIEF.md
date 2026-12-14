# Project brief

## Description

A SaaS platform for NEMT companies: businesses that drive patients to medical appointments. It covers booking, dispatch, the driver's work, proof of service and billing in one system.

Functional description: [NEMT_PRODUCT_ANALYSIS.md](NEMT_PRODUCT_ANALYSIS.md)
Technical decisions: [TECH_CARD.md](TECH_CARD.md)

## Users

| User | Main work |
|---|---|
| Owner, admin | Company settings, team, reports |
| Dispatcher | Assigns trips, follows the day, handles problems |
| Scheduler | Books trips and recurring rides |
| Billing | Rates, authorizations, invoices, claims |
| Fleet manager | Vehicles, inspections, costs |
| Driver | Performs trips in the driver app |

## Main functions, in build order

1. Companies, login, roles, permissions, audit log
2. Members, drivers, vehicles, facilities, payers, rates
3. Trips, runs, dispatch board, recurring schedules
4. Driver app
5. Invoices and payments
6. Insurance claims
7. Reports and alerts
8. Calls, messages, AI assistant

## Constraints

- Own code, design, texts and branding. Nothing is copied from existing products.
- One `.env` file for the whole project.
- TypeScript only.

## Open

Launch country or states, first paying customers, deadline, team size, product name, interface languages.
