.PHONY: *

# Database copies taken on every deployment, kept outside the app folders so that
# swapping or deleting those folders (activate-next, revert) never touches them.
BACKUP_DIR := $(HOME)/apps/database-backups
# Number of copies to keep: deploying several times in a row must not push out the copy from before a migration.
BACKUP_KEEP := 10

# Pending migrations run on the copied database in the next install, before it is activated.
# Every step between stopping production and activate-next leaves the live install untouched,
# so on failure the previous version is started again and production keeps its database.
update: ensure-pm2 prepare-next stop-production
	@$(MAKE) backup-database copy-production-state migrate-next || $(MAKE) restart-after-failure
	$(MAKE) activate-next
	$(MAKE) start-production
	$(MAKE) fail2ban-reload

# PM2 is a global npm package, which nvm installs per Node version: after the default Node version
# changes, `pm2` is missing until it is installed again. Every target that uses PM2 depends on this,
# so a deployment installs it (or fails) before it changes anything, instead of skipping `pm2 delete`.
# The running PM2 daemon may still belong to the previous Node version: `pm2 update` restarts it
# (and the apps it runs, from their current folders) with the new one.
ensure-pm2:
	@if ! command -v pm2 > /dev/null; then \
		echo "pm2 is not installed for Node $$(node --version): installing it" && \
		npm install -g pm2 && \
		pm2 update; \
	fi
	@command -v pm2 > /dev/null || (echo "pm2 is still not on the PATH after installing it" && exit 1)

start-production: ensure-pm2
	pm2 start pm2.config.js
	pm2 save

# Applies the fail2ban configuration in this folder, which the symlinks in /etc/fail2ban point to.
# A deployment copies a new version of it here, so `update` runs this too; without fail2ban it does nothing.
fail2ban-reload:
	@if ! command -v fail2ban-client > /dev/null; then echo "fail2ban is not installed: skipping its reload"; exit 0; fi; \
		fail2ban-client -t && systemctl reload-or-restart fail2ban && systemctl is-active fail2ban

restart-after-failure:
	@echo ""
	@echo "Deployment failed before the new version was activated: restarting the previous version with its unchanged database."
	@echo ""
	$(MAKE) start-production
	@exit 1

prepare-next:
	mkdir -p ~/apps/next-scaffolding/node_modules
	cp -a ~/apps/scaffolding/node_modules/. ~/apps/next-scaffolding/node_modules
	@# copy over the real images
	cp  ~/apps/scaffolding/dist/static/*.png ~/apps/next-scaffolding/dist/static
	cd ~/apps/next-scaffolding && npm install --omit=dev --no-audit

stop-production: ensure-pm2
	pm2 delete scaffolding || true

copy-production-state:
	@# copy over the production configuration
	cp -r ~/apps/scaffolding/.env ~/apps/next-scaffolding
	@# copy over the database
	cp  ~/apps/scaffolding/*.db ~/apps/next-scaffolding
	@# keep logs across directory swaps
	@if [ -f "$$HOME/apps/scaffolding/app.log" ]; then cp -p "$$HOME/apps/scaffolding/app.log" "$$HOME/apps/next-scaffolding/app.log"; else touch "$$HOME/apps/next-scaffolding/app.log"; fi
	@if [ -f "$$HOME/apps/scaffolding/cron.log" ]; then cp -p "$$HOME/apps/scaffolding/cron.log" "$$HOME/apps/next-scaffolding/cron.log"; else touch "$$HOME/apps/next-scaffolding/cron.log"; fi

activate-next:
	rm -rf ~/apps/backup-scaffolding
	mv ~/apps/scaffolding ~/apps/backup-scaffolding
	mv ~/apps/next-scaffolding ~/apps/scaffolding

update-uat: ensure-pm2
	cd ~/apps/uat-scaffolding && npm install --omit=dev --no-audit
	pm2 restart uat-scaffolding || pm2 start pm2.uat.config.js
	pm2 save

migrate:
	cd ~/apps/scaffolding && CONFIG_PATH=.env ./node_modules/.bin/typeorm migration:run --dataSource ./dist/src/db/dataSource.js

# migration:run does nothing without pending migrations; the database is only checked if it applied any.
migrate-next:
	cd ~/apps/next-scaffolding && \
		before=$$(node ../deployment/database.js migration-count) && \
		CONFIG_PATH=.env ./node_modules/.bin/typeorm migration:run --dataSource ./dist/src/db/dataSource.js && \
		after=$$(node ../deployment/database.js migration-count) && \
		if [ "$$before" = "$$after" ]; then \
			echo "No pending migrations"; \
		else \
			echo "Applied $$((after - before)) migration(s), checking the database" && \
			node ../deployment/database.js check; \
		fi

migrate-uat:
	cd ~/apps/uat-scaffolding && CONFIG_PATH=.env ./node_modules/.bin/typeorm migration:run --dataSource ./dist/src/db/dataSource.js

# Copy name: <time>_<commit of the version that used this database>.db, so names sort chronologically.
backup-database:
	mkdir -p $(BACKUP_DIR)
	cd ~/apps/scaffolding && \
		commit=$$(sed -n 's/^commit=//p' dist/build-info.txt 2>/dev/null | cut -c1-12) && \
		node ../deployment/database.js backup "$(BACKUP_DIR)/$$(date +%Y-%m-%dT%H-%M-%S)_$${commit:-unknown}.db"
	ls -1 $(BACKUP_DIR)/*.db | sort -r | tail -n +$$(( $(BACKUP_KEEP) + 1 )) | xargs -r rm -v --

list-database-backups:
	@ls -1 $(BACKUP_DIR)/*.db 2>/dev/null | sort -r || echo "No database backups in $(BACKUP_DIR)"

check-database:
	cd ~/apps/scaffolding && node ../deployment/database.js check

start-uat: ensure-pm2
	pm2 start pm2.uat.config.js
	pm2 save

stop-uat: ensure-pm2
	pm2 stop uat-scaffolding
	pm2 save

# Restores the previous install including its database: data written since the last deployment is lost.
revert: ensure-pm2
	rm -rf ~/apps/next-scaffolding
	mv ~/apps/scaffolding ~/apps/next-scaffolding
	mv ~/apps/backup-scaffolding ~/apps/scaffolding

	pm2 delete scaffolding || true
	pm2 start pm2.config.js
	pm2 save
