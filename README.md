# Scaffolding Management

An application to manage a small scaffolding rental business.
It runs on a server under PM2, reachable through the browser, with a separate UAT instance for testing.

## Features

- Clients and their orders, from the offer to the dismantled scaffolding
- Articles (price list) as templates for the positions of offers and invoices
- Offers, invoices, credit notes and overdue notices as PDF, invoices and credit notes also as ZUGFeRD e-invoices
- Reporting
- Scheduled tasks: database and document backups to Dropbox, and emails about overdue invoices and prepared orders
- Four roles with different permissions, and an optional read-only login

## Quick start

With Node.js and Make installed (see [DEVELOPMENT.md](DEVELOPMENT.md#prerequisites)):

```bash
make install-all
cd backend && make db-seed && cd ..
make start-be   # in one terminal
make start-fe   # in another terminal
```

Then open the URL that `make start-fe` prints and log in with one of the `USER_*` logins from `.env.development`.

## Documentation

- [DEVELOPMENT.md](DEVELOPMENT.md): setup, operating systems, running, testing and building
- [backend/README.md](backend/README.md): scheduled tasks, e-invoices, scripts and database migrations
- [frontend/README.md](frontend/README.md): frontend notes, including why PrimeVue stays on version 4
- [deployment/README.md](deployment/README.md): server, deployment, UAT and operations
