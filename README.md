# Scaffolding Management

An application to manage a small scaffolding rental business.
It runs on a server under PM2, reachable through the browser, with a separate UAT instance for testing.

## Features

- Clients and their orders, from the offer to the dismantled scaffolding
- Articles (price list) as templates for the positions of offers and invoices
- Offers, invoices, credit notes and overdue notices as PDF, invoices and credit notes also as ZUGFeRD e-invoices
- Reporting
- Scheduled tasks: database and document backups to Dropbox, and emails about overdue invoices and prepared orders
- [Roles](#roles) with different permissions, from full access to looking only at clients and orders
- [AI assistants](#ai-assistants) such as Claude can read the data and, if the user allows it, create and change it (optional)
- [Business rules](#business-rules) such as the automatic rental note of offers and invoices

## Quick start

With Node.js and Make installed (see [DEVELOPMENT.md](DEVELOPMENT.md#prerequisites)):

```bash
make install-all
cd backend && make db-seed && cd ..
make start-be   # in one terminal
make start-fe   # in another terminal
```

Then open the URL that `make start-fe` prints and log in with one of the `USER_*` logins from `.env.development`.

## Roles

Everyone logs in with HTTP Basic Auth.
Each role is one login, whose name and password are set in the `.env` file.
The browser asks for the login and remembers it until it is closed or the user clicks the logout button (the arrow at the top right).
After the logout the browser asks for a login again, so another user can log in.
After the login the browser opens the page that was requested.
Chrome on Android closes the login prompt when the user switches to another app, e.g. a password manager; the app opens it again when the user returns.

| Role                 | Login variables                                  | Access                                                                                                                        |
| -------------------- | ------------------------------------------------ | ----------------------------------------------------------------------------------------------------------------------------- |
| Admin                | `USER_ADMIN_NAME`, `USER_ADMIN_PASSWORD`         | Everything in the business: clients, orders, articles, documents, emails, attachments and reports                             |
| Partner              | `USER_PARTNER_NAME`, `USER_PARTNER_PASSWORD`     | The same as Admin                                                                                                             |
| Invoicing            | `USER_INVOICING_NAME`, `USER_INVOICING_PASSWORD` | Offers, invoices, credit notes and overdue notices with their documents and emails, editing orders                            |
| Employee             | `USER_EMPLOYEE_NAME`, `USER_EMPLOYEE_PASSWORD`   | Only looking at clients and orders                                                                                            |
| System administrator | `USER_SYSADMIN_NAME`, `USER_SYSADMIN_PASSWORD`   | Everything Admin may, plus the logs, SQL queries, the debug page and the connected [AI assistants](#ai-assistants) (optional) |
| Diagnostics user     | `DIAGNOSTICS_USERNAME`, `DIAGNOSTICS_PASSWORD`   | Only the debug tools and attachments for investigating problems, through the API (optional)                                   |

- Invoicing may neither create nor delete orders, nor edit clients, articles or attachments, and does not see the article list.
- The debug tools are for running the app, not for the business: only the system administrator and the diagnostics user may read the logs (`/api/logs`), the fail2ban status (`/api/fail2ban`) and the database overview (`/api/database`).
  Only the system administrator sees the debug page and may query the database with SQL, there or through an [AI assistant](#ai-assistants).
- Admin, Partner, Invoicing and the system administrator may connect [AI assistants](#ai-assistants) with their own login.
- The diagnostics user is a technical login for investigating problems in production through the API, for developers and coding assistants with a shell, such as Claude Code.
  It has only what [AI assistants](#ai-assistants) do not get over MCP: the logs, the fail2ban status, the database overview and the attachments of orders.
  Everything else is refused, including SQL queries, the web interface and the lists of clients, orders, articles and documents.
  It cannot change data, send emails or upload files.
- The two optional logins are off unless both of their variables are set.
  The app does not start with only one of them, or if two logins share a name.

See [Configuration](DEVELOPMENT.md#configuration) for the login variables and [deployment/README.md](deployment/README.md#logs-and-data-without-ssh) for the debug tools.

## AI assistants

Users can connect Claude and other assistants that support MCP (Model Context Protocol) to the app, if it is [turned on](deployment/README.md#ai-assistants-over-mcp).
The assistant can then answer questions about clients, orders, offers, invoices, credit notes, overdue notices and articles.
The [diagnostics user](#roles) is something else: a technical login for coding assistants and developers that investigate problems of the app.
The reasons for the rules below are in [docs/decisions.md](docs/decisions.md).

### Access

- When connecting it, the user chooses whether it may only read, which is the default, or also create and change data and issue documents.
  To change the choice later, the user connects the assistant again.
- It may read what the user who connected it may see and change what that user may change, so an assistant of Invoicing has no access to the article list and cannot create orders.
- An assistant of the system administrator may also run read-only SQL queries, which can read every table.
  They are only for ad hoc questions, such as a one-off report or a problem in the data; for the daily work the assistant is told to use its other tools.
- Employee and the diagnostics user cannot connect an assistant.
- Only the system administrator sees and disconnects the connected assistants of all users, on the debug page.
- An assistant loses its access when the password of the user changes, or when it has not been used for 30 days.

### How it finds records

- Users may dictate, so the searches of the assistant also return records that are only spelled alike or sound alike, e.g. "Schmidt" for "Schmitt".
  They are listed separately, so that the assistant can ask whether one of them is meant.
  The searches in the app itself only find the exact text.
- For the prices of a new offer or invoice it can look up what earlier invoices charged for, optionally only those of one client.
  Many articles have no price in the price list, as it depends on the job.
  It is told never to make up a price, and to ask if the price list and the latest invoices differ.
- When it opens or saves an order, or issues a document, it gets the address of that page in the app, so it can give the user a link.
- It can give the user a link that downloads an issued document as PDF, the same file that the client receives.
  The link works for an hour without a login, so that it also opens on a phone where the user is not logged in: whoever has it can download the file.
  It stops working earlier when the assistant is disconnected.

### What it can change

- With write access it can create and change clients, articles, orders, offers, invoices, credit notes and overdue notices.
  It can also issue their documents, which get their [number](#document-numbers) from the app as usual.
- Editing includes clearing fields and removing items of an offer, invoice or credit note.
  It has to name each item it removes, so an item that it forgets is not lost.
- It cannot delete anything, e.g. a client, an order or a wrong document: the user does that in the app.
  It cannot send an email or change attachments either.
- It does not create a client with the name, company or phone number of an existing one, or a second order with the same title for a client, before the user confirms that it is another one.
  The app itself has no such check.
- It does not issue an offer or credit note a second time by accident, but only if it is told to; an invoice or overdue notice has only one document anyway.
- What it creates follows the forms of the app: the same dates and status to start with, the [automatic rental note](#automatic-rental-note), which it can leave out, and negative prices in credit notes.
- The assistant decides whether it asks the user before each change; the app marks the tools that overwrite data or issue a document so that it can.

### Privacy

- Everything the assistant reads goes to its provider, including the personal data of the clients.
  The app says so before the user allows the access.
- It sees neither attachments nor logs.

## Business rules

### Languages

The web interface is German for everyone.
Its texts are prepared for translation and an English translation exists, but users cannot choose a language yet.
Everything the clients of the company receive stays German, also once the web interface can be switched:
the documents and their PDFs and e-invoices, the preview of a document, the default subject and message of the document emails, and the automatic rental note.
The emails of the scheduled tasks stay German as well.
Stored values such as the order status or the units are German too: the web interface only shows them translated, and the units not at all, as they are printed on the documents.

### Document numbers

A new offer, invoice, credit note or overdue notice gets the first free number of its month, e.g. `2026-12-03`.
So the number of a deleted document is used again by the next one.
This is intended and agreed with the company: the numbers of a month then have no gaps.

### Deleting orders

An order can only be deleted once it has no documents.
Its attachments are deleted with it, because the next new order gets the same ID if the deleted order was the latest one.
Dropbox keeps deleted files for a while, so they can be restored there.

### Statuses

The users set the statuses by hand, with one exception: issuing sets the status of an offer to "Ausgestellt" and that of an invoice to "Ausstehend", if it is still "-".
Any other status stays, and deleting a document changes no status.

### Overdue

The report "Überfällige Unteraufträge" and the weekly email about overdue items use the same rule:

- An offer is overdue if its status is "Ausgestellt" and its last day of validity has passed.
- An invoice is overdue if its status is "Ausstehend" and its payment target has passed.
  With the status "Gemahnt" it is not, as its overdue notice takes its place.
- An overdue notice is overdue if its payment status is "Ausstehend" or "Teilweise bezahlt" and its payment target has passed.

### Automatic rental note

New offers and invoices get a "Hinweis Standmiete" heading as their last position.
It tells the client how much rent is charged per calendar week when the scaffolding stays longer than four weeks:
5 % of the net sum if the net sum of the line items is above 1000 €, 10 % if it is 1000 € or less.
The note only informs the client: it has no amount or price, and the app does not charge the extension.

While the offer or invoice is new, the note cannot be edited and its percentage follows the line items; it can be deleted.
On save, it is stored as a normal heading, so it can be edited later and its percentage no longer changes with the line items.
Credit notes do not get the note.

### Unsaved changes and drafts

Closing or leaving a form with unsaved changes asks whether to keep editing or to close without saving, and the browser warns before the page is reloaded or closed.

New clients, orders, offers, invoices, credit notes and overdue notices are also kept as a draft while they are filled in, so that the input survives a closed browser or a lost connection.
The next empty form of the same type offers the draft to be continued or discarded; new input replaces it, but not within the first five seconds.

- There is one draft per type and login, and only in the browser it was typed in: it is never sent to the server, and people who share a login share the draft.
- The draft of an offer, invoice, credit note or overdue notice is offered only in its own order, but new input in another order replaces it too.
- Leaving a new entry through the navigation or the back button of the browser asks nothing, as the draft is kept.
- A draft is deleted when the entry is created, when it is discarded or closed without saving, and after three days, as it can contain personal data.
- Articles have so few fields that they get only the question, not a draft.

## Documentation

- [DEVELOPMENT.md](DEVELOPMENT.md): setup, operating systems, running, testing and building
- [backend/README.md](backend/README.md): scheduled tasks, Dropbox, e-invoices, scripts and database migrations
- [frontend/README.md](frontend/README.md): frontend notes, including the translations, the forms and why PrimeVue stays on version 4
- [deployment/README.md](deployment/README.md): server, deployment, UAT and operations
- [docs/decisions.md](docs/decisions.md): architecture decisions and their reasons
