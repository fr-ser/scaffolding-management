# Architecture Decision Records

Why the app is built the way it is, oldest decision first.
How things work today is in the READMEs.
ADR-001 to ADR-008 were written down on 2026-12-30 from the git history, with the dates of the original changes.

## ADR-001: PrimeVue stays on version 4

**Date:** 2026-12-06

**Decision:** Keep PrimeVue on version 4, `@primeuix/themes` on 2 and `primeicons` on 7.

**Context:** The next major versions are under the commercial PrimeUI license instead of MIT.
They need a license key and show a banner without one.

**Consequences:** Updates of the other dependencies must leave these packages out.

## ADR-002: Migrations written by hand

**Date:** 2026-12-15

**Decision:** Write the database migrations by hand and never generate them from the entities with TypeORM.

**Context:** The entities did not declare all rules that the migrations enforce, so a generated migration would have dropped some of them.
TypeORM also does not support `STRICT` tables and would rebuild the tables without it.

**Consequences:** A change of an entity needs a matching migration; a test compares the schemas of both.

## ADR-003: fail2ban instead of a login limit in the app

**Date:** 2026-12-17

**Decision:** fail2ban on the server blocks IP addresses in the firewall after too many failed logins, to the app and over SSH, and the app has no login limit of its own.

**Context:** The former limit of the app blocked an address for 15 minutes and could not protect SSH.

**Consequences:** fail2ban reads the request log, so a change of its format needs a change of the filters.

## ADR-004: Translatable web interface, German documents

**Date:** 2026-12-20

**Decision:** Prepare the web interface for translation, with German and English texts, but show it in German to everyone for now.
Everything the clients of the company receive stays German.

**Context:** The first version let users choose the language; the choice was removed again on the same day, and can be added later.

**Consequences:** Every new text of the web interface needs an English translation too, although nobody sees it yet.

## ADR-005: Logs emptied in place by logrotate

**Date:** 2026-12-23

**Decision:** logrotate copies the production log and empties it in place, and deployments do not touch it.

**Context:** fail2ban reads a log again from the start when the file is shortened or replaced, and counts its old failed logins as new ones.
The daily shortening of the log and the deployments, which copied it, got a legitimate user banned.

**Consequences:** Nothing else may shorten, copy back or replace the log.

## ADR-006: One data folder for the environment, the database and the logs

**Date:** 2026-12-25

**Decision:** The `.env`, the database and the logs of production are in `~/apps/data/scaffolding/`, which deployments and reverts do not swap.
An upgrade runs migrations on a copy, and a revert brings the old database back only if the upgrade ran migrations.

**Context:** Every upgrade copied the `.env` and the database into the new version, and every revert went back to the old copies.
So a revert lost all data entered since the upgrade.

**Consequences:** `pm2.config.js` and `run-task.js` pass the paths to the app and the scheduled tasks.

## ADR-007: Drafts of new entries in the browser

**Date:** 2026-12-26

**Decision:** Unsaved new entries are kept as drafts in the browser and never sent to the server.

**Context:** The input should survive a closed browser or a lost connection.

**Consequences:** A draft cannot be continued on another device, and people who share a login and a browser share the draft.
It is deleted after three days, as it can contain personal data.

## ADR-008: Numbers of deleted documents are used again

**Date:** 2026-12-28

**Decision:** A new document gets the first free number of its month, so the number of a deleted document is used again.

**Context:** This is agreed with the company: the numbers of a month then have no gaps.

## ADR-009: Own login for AI assistants

**Date:** 2026-12-29

**Decision:** AI assistants access the data through an MCP endpoint in the backend, and the app is its own OAuth server.

**Context:** Users allow the access in the browser with their normal login, so the assistant never sees their password.
A login service of another provider would need user accounts there, next to those in the environment.

**Consequences:** The app has to issue, renew and end the access itself.

## ADR-010: AI assistants change data only if the user allows it, and never delete

**Date:** 2026-12-30 (ADR-014 adds an exception for deleting)

**Decision:** The user chooses between reading and changing when connecting an assistant, with reading as the default.
An assistant that may change data can create and edit records and issue documents.
Editing includes clearing fields and removing items of an offer, invoice or credit note.
Deleting records or issued documents is not possible over MCP: the user does that in the app.

**Context:** An assistant can misunderstand the user or follow instructions hidden in the data.
This is a risk for every change, so the user has to allow changes at all; a deleted record cannot be brought back in the app.

**Consequences:** An assistant has to name the items it removes, because it may leave some out by mistake.
A repeated call does not issue a second document, because assistants sometimes repeat a call by mistake; another one of an offer has to be asked for explicitly, and the others can have only one.
A possible duplicate of a client or order is refused until the user confirms it, because a dictated name is easily misheard and the assistant cannot delete the duplicate.
The log names the changed record and fields, but not the values, because these can be personal data.

## ADR-011: Separate accesses for coding assistants and chat assistants

**Date:** 2026-12-30 (replaced by ADR-013)

**Decision:** There are two accesses for AI, each for its own use:

- The diagnostics user (`DIAGNOSTICS_*`) is for coding assistants with a shell, such as Claude Code, and for developers.
  They investigate problems of the app with it: it reads the logs and the database through the API, and changes nothing (see ADR-012).
- MCP (see ADR-009 and ADR-010) is for the users of the app, who work with an assistant in a chat, such as the Claude app.
  It offers tools for the daily work, acts with the login of the user, and can also change data if the user allows it.

**Context:** A coding assistant can send any request with `curl` and needs the logs and SQL queries to find a problem.
A chat has no shell, so it needs ready-made tools, and its users need neither logs nor SQL.

**Consequences:** Debug tools are added to the API for the diagnostics user, not as MCP tools; tools for the daily work are added to MCP.
The separation is about the intended use: Claude Code can connect over MCP too, e.g. to try out the tools.

## ADR-012: The diagnostics user gets only what MCP does not offer

**Date:** 2026-12-31 (replaced by ADR-013)

**Decision:** The diagnostics user may only use a fixed list of endpoints: the debug tools, and the attachments, which MCP does not offer.
All other endpoints and the web interface are refused.
It was called "read-only user" before, and its variables `READONLY_*`; both are now named after its purpose, `DIAGNOSTICS_*`.

**Context:** The login could read all business data through the API, which assistants now get over MCP, with the access of the user who connected them.
Two ways to the same data are harder to control, and an endpoint was open to the login unless someone remembered to close it.

**Consequences:** A new endpoint is closed to the diagnostics user until it is added to the list.
SQL queries can still read every table, because problems of the data cannot be found without them, so this is no protection of the data from someone who knows the password.
The old variables are ignored: the app starts with them, but without the diagnostics user.

## ADR-013: Logs and SQL queries over MCP instead of a diagnostics user

**Date:** 2027-01-01

**Decision:** There is no diagnostics user anymore.
AI assistants that the system administrator connected can read the logs and run read-only SQL queries with the MCP tools `read_logs` and `query_database`.
The fail2ban status and the database overview stay on the debug page only.

**Context:** Coding assistants can connect over MCP like chat assistants, so a second access for them was one more password to protect.
An assistant over MCP gets its own access instead of a password, which the system administrator can end at any time, and the log names the assistant for each call.

**Consequences:** SQL queries are only for ad hoc questions, such as a one-off report or a problem in the data, never for the daily work, as the tables do not show the rules of the business; the description of the tool tells the assistant so.
The logs contain text that strangers chose, such as the addresses of their requests, which could try to instruct the assistant, so an assistant for investigating problems is best connected only for reading.
No assistant can read the attachments of orders anymore.
The `DIAGNOSTICS_*` variables are ignored.

## ADR-014: AI assistants can delete what they created in the same chat

**Date:** 2027-01-02

**Decision:** The tools that create a record or issue a document also return a key for deleting it.
With this key, the same connection can delete it for an hour, if the user may delete it in the app and no other record uses it.
Unlike in the app, an order with offers, invoices or attachments cannot be deleted this way, as these may be from the user.

**Context:** An assistant that noticed its own mistake, such as a duplicate or a wrong invoice, had to send the user to the app.
The server cannot tell the chats of an assistant apart: it only sees the connection, which all chats share for weeks.

**Consequences:** Only the chat that created the record has seen the key, as no other tool returns it.
This is no proof of the chat: the key also works where the assistant or the user takes it, e.g. into a copy of the chat.
The connection and the hour limit that.
The key is a signature of the connection, the record and the time it was created, so nothing is stored and it does not work for a later record with the same id.
An assistant that lost the key, e.g. because a long chat was summarized, has to ask the user again.
A deleted document frees its number (see ADR-008), so the assistant is told to ask whether the client has it already.
Assistants that were connected with write access before can do this too.
