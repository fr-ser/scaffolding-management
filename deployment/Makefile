.PHONY: *

# Database copies taken on every deployment, kept outside the app folders so that
# swapping or deleting those folders (activate-next, revert) never touches them.
BACKUP_DIR := $(HOME)/apps/database-backups
# Number of copies to keep: deploying several times in a row must not push out the copy from before a migration.
BACKUP_KEEP := 10

# The logs of production, also outside the app folders: fail2ban reads a copied or replaced log again from its
# start and counts the old failed logins as new ones, so no target may copy, move or rewrite app.log.
LOG_DIR := $(HOME)/apps/logs

# Pending migrations run on the copied database in the next install, before it is activated.
# Every step between stopping production and activate-next leaves the live install untouched,
# so on failure the previous version is started again and production keeps its database.
update: ensure-pm2 prepare-next stop-production
	@$(MAKE) backup-database copy-production-state migrate-next || $(MAKE) restart-after-failure
	$(MAKE) activate-next
	$(MAKE) start-production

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

# Reloads fail2ban too, so that it always watches the log file that pm2.config.js names.
start-production: ensure-pm2 create-logs
	pm2 start pm2.config.js
	pm2 save
	$(MAKE) fail2ban-reload

# fail2ban only watches files that exist when it loads its configuration, and the cron jobs need the folder.
create-logs:
	@mkdir -p $(LOG_DIR)
	@touch $(LOG_DIR)/app.log $(LOG_DIR)/cron.log

# Applies the fail2ban configuration in this folder: links it into /etc/fail2ban, checks it and reloads fail2ban.
# A deployment copies a new version of it here, so `start-production` runs this too; without fail2ban it does nothing.
fail2ban-reload: create-logs
	@if ! command -v fail2ban-client > /dev/null; then echo "fail2ban is not installed: skipping its reload"; exit 0; fi; \
		$(MAKE) --no-print-directory fail2ban-link && \
		fail2ban-client -t && systemctl reload-or-restart fail2ban && systemctl is-active fail2ban

FAIL2BAN_CONFIG := $(CURDIR)/fail2ban
FAIL2BAN_ETC := /etc/fail2ban

# Links jail.local and every filter of this folder into /etc/fail2ban, whose filter.d also holds the filters
# of the fail2ban package, so each file gets its own link. Removes the links to filters deleted from this folder.
# The server-only /etc/fail2ban/jail.d/scaffolding-ports.local is not touched.
fail2ban-link:
	@ln -sfv $(FAIL2BAN_CONFIG)/jail.local $(FAIL2BAN_ETC)/jail.local
	@for file in $(FAIL2BAN_CONFIG)/filter.d/*; do ln -sfv "$$file" $(FAIL2BAN_ETC)/filter.d/; done
	@find $(FAIL2BAN_ETC)/filter.d -maxdepth 1 -type l -lname '$(FAIL2BAN_CONFIG)/*' ! -exec test -e {} \; -exec rm -v {} +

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
	$(MAKE) start-production
