-- Read-only audit of how business dates are stored (issue #149).
-- Run with: sqlite3 -readonly <path-to-db> < date-audit.sql
.headers on
.mode markdown

DROP VIEW IF EXISTS temp.date_values;
CREATE TEMP VIEW date_values AS
          SELECT 'client' AS tbl, 'birthday' AS col, birthday AS value, created_at FROM client
UNION ALL SELECT 'offer', 'offered_at', offered_at, created_at FROM offer
UNION ALL SELECT 'offer', 'offer_valid_until', offer_valid_until, created_at FROM offer
UNION ALL SELECT 'offer_document', 'creation_date', creation_date, created_at FROM offer_document
UNION ALL SELECT 'offer_document', 'offered_at', offered_at, created_at FROM offer_document
UNION ALL SELECT 'offer_document', 'offer_valid_until', offer_valid_until, created_at FROM offer_document
UNION ALL SELECT 'invoice', 'invoice_date', invoice_date, created_at FROM invoice
UNION ALL SELECT 'invoice', 'payment_target', payment_target, created_at FROM invoice
UNION ALL SELECT 'invoice', 'service_dates[]', j.value, i.created_at FROM invoice i, json_each(i.service_dates) j
UNION ALL SELECT 'invoice_document', 'creation_date', creation_date, created_at FROM invoice_document
UNION ALL SELECT 'invoice_document', 'invoice_date', invoice_date, created_at FROM invoice_document
UNION ALL SELECT 'invoice_document', 'payment_target', payment_target, created_at FROM invoice_document
UNION ALL SELECT 'invoice_document', 'service_dates[]', j.value, d.created_at FROM invoice_document d, json_each(d.service_dates) j
UNION ALL SELECT 'overdue_notice', 'notice_date', notice_date, created_at FROM overdue_notice
UNION ALL SELECT 'overdue_notice', 'payments_until', payments_until, created_at FROM overdue_notice
UNION ALL SELECT 'overdue_notice', 'payment_target', payment_target, created_at FROM overdue_notice
UNION ALL SELECT 'overdue_notice_document', 'creation_date', creation_date, created_at FROM overdue_notice_document
UNION ALL SELECT 'overdue_notice_document', 'notice_date', notice_date, created_at FROM overdue_notice_document
UNION ALL SELECT 'overdue_notice_document', 'payments_until', payments_until, created_at FROM overdue_notice_document
UNION ALL SELECT 'overdue_notice_document', 'payment_target', payment_target, created_at FROM overdue_notice_document
UNION ALL SELECT 'credit_note', 'credit_date', credit_date, created_at FROM credit_note
UNION ALL SELECT 'credit_note_document', 'creation_date', creation_date, created_at FROM credit_note_document
UNION ALL SELECT 'credit_note_document', 'credit_date', credit_date, created_at FROM credit_note_document
UNION ALL SELECT 'credit_note_document', 'invoice_references[].invoice_date', json_extract(j.value, '$.invoice_date'), d.created_at
          FROM credit_note_document d, json_each(d.invoice_references) j;

DROP VIEW IF EXISTS temp.classified;
CREATE TEMP VIEW classified AS
SELECT *,
  CASE
    WHEN value IS NULL THEN 'null'
    WHEN value GLOB '[0-9][0-9][0-9][0-9]-[0-9][0-9]-[0-9][0-9]' THEN 'date'
    WHEN value GLOB '[0-9][0-9][0-9][0-9]-[0-9][0-9]-[0-9][0-9]T[0-9][0-9]:[0-9][0-9]:[0-9][0-9]*Z' THEN 'utc_timestamp'
    ELSE 'other'
  END AS format
FROM date_values;

.print '## 1. Format per column'
SELECT tbl, col, format, count(*) AS n,
       min(value) AS min_value, max(value) AS max_value,
       datetime(min(created_at), 'unixepoch') AS first_row_created,
       datetime(max(created_at), 'unixepoch') AS last_row_created
FROM classified
GROUP BY tbl, col, format
ORDER BY tbl, col, format;

.print
.print '## 2. UTC time of day of timestamp values'
SELECT tbl, col, substr(value, 12, 5) AS utc_time, count(*) AS n
FROM classified
WHERE format = 'utc_timestamp'
GROUP BY tbl, col, utc_time
ORDER BY tbl, col, n DESC;

.print
.print '## 3. Values in an unexpected format (first 50)'
SELECT tbl, col, value, datetime(created_at, 'unixepoch') AS row_created
FROM classified
WHERE format = 'other'
LIMIT 50;
