.PHONY: *

help: ## Show help
	@echo "Available commands:"
	@grep -E '^[a-zA-Z0-9_-]+:.*?## .*$$' $(MAKEFILE_LIST) \
		| awk 'BEGIN {FS = ":.*?## "}; {printf "  \033[36m%-25s\033[0m %s\n", $$1, $$2}'

# The task output is also appended to this file, so /api/logs?source=cron has something to show locally.
# The backend reads it next to LOG_FILE_PATH of .env.development, both relative to backend/.
DEV_CRON_LOG_FILE := cron.log

generate-pdf-snapshots: ## regenerate PDF test snapshots
	npm run build && CONFIG_PATH=../.env.development node ./dist/src/tests/pdf/generate-snapshot-pdfs.js

db-seed: ## seed the development database
	npm run build && CONFIG_PATH=../.env.development npx ts-node --require tsconfig-paths/register scripts/seed-local-data.ts

db-seed-overwrite: ## seed the development database, overwriting existing data
	npm run build && CONFIG_PATH=../.env.development npx ts-node --require tsconfig-paths/register scripts/seed-local-data.ts --overwrite

# NAME is the descriptive part of the migration's file name, e.g. make db-create-migration NAME=add-order-notes
# This creates an empty migration on purpose: migration:generate would rebuild the tables without STRICT
# and with TypeORM's own constraint names (see "Migrations" in README.md).
db-create-migration: ## create an empty migration to write by hand (requires NAME)
	@test -n "$(NAME)" || (echo "usage: make db-create-migration NAME=<descriptive-name>" && exit 1)
	npx typeorm-ts-node-commonjs migration:create ./src/migrations/$(NAME)

db-migrate: ## run pending migrations against the development database
	CONFIG_PATH=../.env.development NODE_OPTIONS='--require tsconfig-paths/register' npx typeorm-ts-node-commonjs migration:run --dataSource ./src/db/dataSource.ts

task-prepared-orders-email: ## run the prepared orders email task
	npm run build && CONFIG_PATH=../.env.development node ./dist/src/tasks/prepared_orders_mail/task.js 2>&1 | tee -a $(DEV_CRON_LOG_FILE)

task-overdue-email: ## run the overdue email task
	npm run build && CONFIG_PATH=../.env.development node ./dist/src/tasks/overdue_email/task.js 2>&1 | tee -a $(DEV_CRON_LOG_FILE)

task-backup: ## run the backup task
	npm run build && CONFIG_PATH=../.env.development node ./dist/src/tasks/backup/task.js 2>&1 | tee -a $(DEV_CRON_LOG_FILE)
