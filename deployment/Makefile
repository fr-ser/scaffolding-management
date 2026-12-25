.PHONY: *

# The .env, the database and the logs are outside the app folders, which activate-next and revert swap
# (see "Data Folder" in README.md; keep the path in step with pm2.config.js and prepare-data.sh).
DATA_DIR := $(HOME)/apps/data/scaffolding
DATABASE := $(DATA_DIR)/production.db
# the migrated copy, until activate-next puts it in place
NEXT_DATABASE := $(DATA_DIR)/next-production.db
# the database from before the last upgrade, for revert; it only exists if that upgrade ran migrations
BACKUP_DATABASE := $(DATA_DIR)/backup-production.db
# the database that the last revert replaced
REVERTED_DATABASE := $(DATA_DIR)/reverted-production.db
# The live database, for recipes that run in an install: between the upload and the activation of the first version
# with the data folder, these scripts are already on the server, but the database is still in the app folder.
FIND_DATABASE = if [ -e $(DATABASE) ]; then echo $(DATABASE); else cd ~/apps/scaffolding && node ../deployment/database.js install-path; fi

# Database copies taken on every deployment.
BACKUP_DIR := $(HOME)/apps/database-backups
# Number of copies to keep: deploying several times in a row must not push out the copy from before a migration.
BACKUP_KEEP := 10

# fail2ban reads a copied or replaced log again from its start and counts the old failed logins as new ones,
# so no target may copy, move or rewrite app.log.
LOG_DIR := $(DATA_DIR)/logs

# Pending migrations run on a copy of the database, which replaces it when the new version is activated.
# Every step between stopping production and activate-next leaves the live version and its database unchanged,
# so on failure the previous version is started again with it.
update: ensure-pm2 prepare-next check-data
	@$(MAKE) prepare-data backup-database migrate-next || $(MAKE) restart-after-failure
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
start-production: ensure-pm2 prepare-data create-logs
	pm2 start pm2.config.js
	pm2 save
	$(MAKE) fail2ban-reload

# Fails before production is stopped if the .env or the database is missing.
check-data:
	sh ./prepare-data.sh check

# Moves the data of versions from before the data folder there. The app must not write to it meanwhile.
prepare-data: stop-production
	sh ./prepare-data.sh

# fail2ban only watches files that exist when it loads its configuration, and the cron jobs need the folder.
# The upload creates them too, as it already brings the configuration of fail2ban.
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

activate-next:
	rm -rf ~/apps/backup-scaffolding
	mv ~/apps/scaffolding ~/apps/backup-scaffolding
	mv ~/apps/next-scaffolding ~/apps/scaffolding
	@# Without migrations the database stays as it is, and a revert keeps it.
	rm -f $(BACKUP_DATABASE)*
	if [ -e $(NEXT_DATABASE) ]; then \
		sh ./move-database.sh $(DATABASE) $(BACKUP_DATABASE) && sh ./move-database.sh $(NEXT_DATABASE) $(DATABASE); \
	fi

update-uat: ensure-pm2
	cd ~/apps/uat-scaffolding && npm install --omit=dev --no-audit
	pm2 restart uat-scaffolding || pm2 start pm2.uat.config.js
	pm2 save

# Applies pending migrations to the live database, with the active version.
migrate:
	cd ~/apps/scaffolding && CONFIG_PATH=$(DATA_DIR)/.env DB_PATH=$(DATABASE) ./node_modules/.bin/typeorm migration:run --dataSource ./dist/src/db/dataSource.js

# migration:run does nothing without pending migrations; then the copy is not needed.
# After a failure the copy stays for investigation, until the next upgrade.
migrate-next:
	rm -f $(NEXT_DATABASE)*
	cd ~/apps/next-scaffolding && \
		node ../deployment/database.js backup $(DATABASE) $(NEXT_DATABASE) && \
		before=$$(node ../deployment/database.js migration-count $(NEXT_DATABASE)) && \
		CONFIG_PATH=$(DATA_DIR)/.env DB_PATH=$(NEXT_DATABASE) \
			./node_modules/.bin/typeorm migration:run --dataSource ./dist/src/db/dataSource.js && \
		after=$$(node ../deployment/database.js migration-count $(NEXT_DATABASE)) && \
		if [ "$$before" = "$$after" ]; then \
			echo "No pending migrations" && \
			rm $(NEXT_DATABASE); \
		else \
			echo "Applied $$((after - before)) migration(s), checking the database" && \
			node ../deployment/database.js check $(NEXT_DATABASE); \
		fi

migrate-uat:
	cd ~/apps/uat-scaffolding && CONFIG_PATH=.env ./node_modules/.bin/typeorm migration:run --dataSource ./dist/src/db/dataSource.js

# Copy name: <time>_<commit of the version that used this database>.db, so names sort chronologically.
backup-database:
	mkdir -p $(BACKUP_DIR)
	database=$$($(FIND_DATABASE)) && \
		cd ~/apps/scaffolding && \
		commit=$$(sed -n 's/^commit=//p' dist/build-info.txt 2>/dev/null | cut -c1-12) && \
		node ../deployment/database.js backup "$$database" "$(BACKUP_DIR)/$$(date +%Y-%m-%dT%H-%M-%S)_$${commit:-unknown}.db"
	ls -1 $(BACKUP_DIR)/*.db | sort -r | tail -n +$$(( $(BACKUP_KEEP) + 1 )) | xargs -r rm -v --

list-database-backups:
	@ls -1 $(BACKUP_DIR)/*.db 2>/dev/null | sort -r || echo "No database backups in $(BACKUP_DIR)"

check-database:
	database=$$($(FIND_DATABASE)) && cd ~/apps/scaffolding && node ../deployment/database.js check "$$database"

start-uat: ensure-pm2
	pm2 start pm2.uat.config.js
	pm2 save

stop-uat: ensure-pm2
	pm2 stop uat-scaffolding
	pm2 save

# Restores the previous version. Only if the last upgrade ran migrations, which the previous version may not work with,
# the database from before it comes back too: data written since then is then only in REVERTED_DATABASE.
revert: check-previous-version ensure-pm2 check-data take-over-previous-database
	$(MAKE) prepare-data
	rm -rf ~/apps/next-scaffolding
	mv ~/apps/scaffolding ~/apps/next-scaffolding
	mv ~/apps/backup-scaffolding ~/apps/scaffolding
	if [ -e $(BACKUP_DATABASE) ]; then \
		rm -f $(REVERTED_DATABASE)* && \
		sh ./move-database.sh $(DATABASE) $(REVERTED_DATABASE) && \
		sh ./move-database.sh $(BACKUP_DATABASE) $(DATABASE); \
	fi
	$(MAKE) start-production

check-previous-version:
	@test -d ~/apps/backup-scaffolding || { echo "There is no previous version to revert to"; exit 1; }

# An upgrade from before the data folder left the previous version with its own .env and database. That database is only
# needed if the upgrade ran migrations; otherwise the live one stays, as after any other upgrade without migrations.
take-over-previous-database:
	@if [ -e ~/apps/backup-scaffolding/.env ] && [ ! -e $(BACKUP_DATABASE) ]; then \
		live=$$($(FIND_DATABASE)) && \
		cd ~/apps/backup-scaffolding && \
		previous=$$(node ../deployment/database.js install-path) && \
		previous_count=$$(node ../deployment/database.js migration-count "$$previous") && \
		live_count=$$(node ../deployment/database.js migration-count "$$live") && \
		if [ "$$previous_count" != "$$live_count" ]; then \
			mkdir -p $(DATA_DIR) && sh ../deployment/move-database.sh "$$previous" $(BACKUP_DATABASE); \
		fi; \
	fi
