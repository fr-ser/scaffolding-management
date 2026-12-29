# Top-level Makefile
.PHONY: *

# Connection to the deployment machine, built from the SSH_USER, SSH_ADDRESS and SSH_PORT env vars.
# CI instead sets SSH_HOST to an alias from ~/.ssh/config, so no connection details end up in env vars or logs.
SSH_HOST ?= $(SSH_USER)@$(SSH_ADDRESS)
SSH_CMD = ssh$(if $(SSH_PORT), -p $(SSH_PORT))
SCP_CMD = scp -q$(if $(SSH_PORT), -P $(SSH_PORT))
# For folders: scp waits for the server several times per file, which takes minutes for a build; rsync sends one stream.
# Not `-a`, which keeps the owner of the files here: the server runs as root, and logrotate ignores a config of another user.
RSYNC_CMD = rsync -rltz -e "$(SSH_CMD)"
# The uploads run this first, before they delete anything on the server.
CHECK_RSYNC = command -v rsync > /dev/null || { echo "rsync is not installed on the server (see deployment/README.md)" >&2; exit 1; }

# Everything of the app that deployments do not swap (see "Data Folder" in deployment/README.md)
DATA_DIR := ~/apps/data/scaffolding
# An upload already brings the fail2ban configuration that watches this log, and fail2ban ignores missing files until its next reload.
CREATE_LOG = mkdir -p $(DATA_DIR)/logs && touch $(DATA_DIR)/logs/app.log

help: ## Show help
	@echo "Available commands:"
	@grep -E '^[a-zA-Z0-9_-]+:.*?## .*$$' $(MAKEFILE_LIST) \
		| awk 'BEGIN {FS = ":.*?## "}; {printf "  \033[36m%-25s\033[0m %s\n", $$1, $$2}'

install-all: ## install all the dependencies for both BE and FE
	npm install
	cd backend && npm install
	cd frontend && npm install
	@# downloads the browser build that the installed Playwright version expects (no-op if present)
	npx playwright install chromium

# The dev server output is also appended to this file, so /api/logs has something to show locally.
# The path is relative to backend/ and must match LOG_FILE_PATH in .env.development.
DEV_LOG_FILE := dev.log

start-be: ## start BE locally
	cd backend && npm run dev 2>&1 | tee -a $(DEV_LOG_FILE)

start-fe: ## start FE locally
	cd frontend && npm run dev

build-all: ## build backend and frontend for production
	cd backend && rm -rf dist && npm run build
	cd frontend && npm run build -- $(BUILD_ARGS)
	rm -rf backend/dist/static
	cp -r frontend/dist backend/dist/static
	@# Record what was built, so the deployed version can be compared with the repository (make deploy-read-version).
	@{ \
		echo "commit=$$(git rev-parse HEAD)"; \
		echo "branch=$$(git rev-parse --abbrev-ref HEAD)"; \
		echo "uncommitted_changes=$$(if [ -z "$$(git status --porcelain)" ]; then echo no; else echo yes; fi)"; \
		echo "built_at=$$(date -u +%Y-%m-%dT%H:%M:%SZ)"; \
	} > backend/dist/build-info.txt

lint-all: ## run linting across root, backend, and frontend
	npm run lint
	cd backend && npm run lint
	cd frontend && npm run lint

format-all: ## format files across root, backend, and frontend
	npm run format
	cd backend && npm run format
	cd frontend && npm run format

test-all: ## run all tests across all levels
	cd backend && npm run test
	cd frontend && npm run test
	npm run test
	npm run test:e2e

start-playwright-services: ## build, seed, and start the playwright backend with a fresh test database
	$(MAKE) build-all BUILD_ARGS="--mode test"
	cd backend && CONFIG_PATH=../.env.test npx ts-node --require tsconfig-paths/register scripts/seed-local-data.ts --overwrite
	cd backend && HTTP_PORT=$${PLAYWRIGHT_BACKEND_PORT:-3099} STATIC_FILE_ROOT=dist/static CONFIG_PATH=../.env.test node ./dist/src/index.js

# Without a window system (e.g. WSL without WSLg) pass PLAYWRIGHT_UI_ARGS=--ui-host=0.0.0.0 and open the printed URL.
PLAYWRIGHT_UI_ARGS ?= --ui

test-e2e-dev: ## run playwright UI tests against the running development instance
	PLAYWRIGHT_REUSE_EXISTING_SERVER=true PLAYWRIGHT_BACKEND_PORT=3001 npm run test:e2e -- $(PLAYWRIGHT_UI_ARGS)


deploy-ssh: ## connect to deploy target via ssh
	$(SSH_CMD) $(SSH_HOST)

deploy-database-to-local: ## copy the production database to the local machine
	$(SCP_CMD) $(SSH_HOST):$(DATA_DIR)/production.db ./production.db

deploy-database-to-remote: ## copy the local database to the deployment machine
	$(SCP_CMD) ./production.db $(SSH_HOST):$(DATA_DIR)/production.copy.db

deploy-build: test-all deploy-build-no-test ## Build, test, and upload to production machine
	@echo ""
	@echo "To replace the old version run"
	@echo ""
	@echo "make deploy-upgrade"

deploy-build-no-test: ## build and upload to production machine, without tests
	@# Vite bakes the VITE_* values of .env.production into the frontend bundle at build time.
	@test -f .env.production || (echo "Production env for the frontend not found!" && exit 1)
	$(MAKE) build-all
	$(MAKE) deploy-upload

deploy-upload: ## upload an existing production build (see build-all) to the production machine
	@# rsync only adds and overwrites files here: the fail2ban folder is replaced, so that filters deleted here are
	@# gone on the server too, and `make fail2ban-reload` of the upgrade removes their links in /etc/fail2ban
	$(SSH_CMD) $(SSH_HOST) '$(CHECK_RSYNC); rm -rf ~/apps/next-scaffolding ~/apps/deployment/fail2ban && mkdir -p ~/apps/next-scaffolding && $(CREATE_LOG)'
	$(RSYNC_CMD) ./backend/dist ./backend/package*.json $(SSH_HOST):~/apps/next-scaffolding/
	$(RSYNC_CMD) ./deployment $(SSH_HOST):~/apps/

deploy-read-version: ## read the deployed version from the server and the commits on main that are not deployed yet
	@info=$$($(SSH_CMD) $(SSH_HOST) 'cat ~/apps/scaffolding/dist/build-info.txt') && \
		echo "$$info" && \
		git fetch -q origin main && \
		echo "" && \
		echo "Commits on main that are not deployed:" && \
		git --no-pager log --oneline "$$(echo "$$info" | sed -n 's/^commit=//p')..origin/main"

deploy-upgrade: ## update the application and run pending database migrations on the deployment target - causes downtime
	$(SSH_CMD) $(SSH_HOST) 'cd ~/apps/deployment && make update'

deploy-revert: ## roll back to the previous version (and its database if the last upgrade ran migrations) on the deployment target - causes downtime
	$(SSH_CMD) $(SSH_HOST) 'cd ~/apps/deployment && make revert'

uat-deploy: uat-build-no-test ## Build and upload to UAT machine
	$(SSH_CMD) $(SSH_HOST) '$(CHECK_RSYNC); mkdir -p ~/apps/uat-scaffolding && $(CREATE_LOG)'
	$(RSYNC_CMD) ./backend/dist ./backend/package*.json $(SSH_HOST):~/apps/uat-scaffolding/
	$(RSYNC_CMD) ./deployment $(SSH_HOST):~/apps/
	$(SSH_CMD) $(SSH_HOST) 'cd ~/apps/deployment && make update-uat'

uat-build-no-test:
	@# VITE_UAT shows the UAT banner in the frontend
	VITE_UAT=true $(MAKE) build-all BUILD_ARGS="--mode development"
	@test -f .env.development || (echo "Development env for the UAT not found!" && exit 1)

uat-start: ## Start UAT on the server
	$(SSH_CMD) $(SSH_HOST) 'cd ~/apps/deployment && make start-uat'

uat-stop: ## Stop UAT on the server
	$(SSH_CMD) $(SSH_HOST) 'cd ~/apps/deployment && make stop-uat'
