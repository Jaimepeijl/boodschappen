# WaterPeijl development tasks. Run `make help` for the list.
SHELL := /bin/bash

# A sleeping Mac makes long browser tests fail.
AWAKE := $(shell command -v caffeinate >/dev/null && echo caffeinate -i)

.DEFAULT_GOAL := help
.PHONY: help up down logs backend-run frontend-run run-all run-user test-all test test-backend test-frontend test-one test-e2e test-scripts build icons clean

help: ## Show this list
	@grep -E '^[a-z0-9-]+:.*## ' $(MAKEFILE_LIST) | awk -F':.*## ' '{printf "  \033[36m%-14s\033[0m %s\n", $$1, $$2}'

# --- Run --------------------------------------------------------------------

up: ## Build and start the whole app on http://localhost:8090, as on the server (needs .env)
	docker compose up -d --build --wait

down: ## Stop the whole app (data is kept)
	docker compose down

logs: ## Follow the logs of the whole app
	docker compose logs -f app

backend-run: ## Run the backend on :8080 with an empty temporary database (needs Docker)
	cd backend && ./mvnw -q spring-boot:test-run

frontend-run: frontend/node_modules ## Run the frontend on :4200 (proxies /api to :8080)
	cd frontend && npx ng serve --proxy-config proxy.conf.json

run-all: frontend/node_modules ## Run backend and frontend together (Ctrl-C stops both); the log shows the link for the first account
	@echo "Backend on :8080, frontend on http://localhost:4200 (put the /welkom/... link from the log behind it)"
	@trap 'kill 0' INT TERM; \
	(cd backend && ./mvnw -q spring-boot:test-run) & \
	(cd frontend && npx ng serve --proxy-config proxy.conf.json); \
	kill 0

run-user: export TEST_USER = true
run-user: run-all ## The same as run-all, with an account already made: log in as test / testtesttest

# --- Test & build -----------------------------------------------------------

# The first three do not depend on each other. The browser tests measure time, so they run alone.
# The production build of the frontend is part of the image that the last two make.
test-all: frontend/node_modules ## Everything to run before committing, the same as CI: unit and API tests, build, recovery, backups and browser tests
	@$(MAKE) --no-print-directory -k -j3 logged-test-frontend logged-test-backend logged-test-scripts
	@$(MAKE) --no-print-directory logged-test-e2e
	@echo "test-all: OK"

# Runs a target with its output in a file, and shows only the result.
logged-%:
	@mkdir -p e2e/test-logs
	@start=$$SECONDS; log=e2e/test-logs/$*.log; \
	if $(MAKE) --no-print-directory $* >$$log 2>&1; then echo "$*: OK ($$((SECONDS - start)) s)"; \
	else echo "$*: FAILED, see $$log"; tail -n 40 $$log; exit 1; fi; \
	grep -aE 'Tests run:.*Skipped: [0-9]+$$|^ .*Tests .*passed|^ +[0-9]+ (passed|failed|skipped|flaky)' $$log || true

test: test-frontend test-backend ## Frontend and backend tests, without the browser

test-backend: ## Backend tests (needs Docker for Testcontainers)
	cd backend && ./mvnw -B test

test-frontend: frontend/node_modules ## Frontend unit tests
	cd frontend && npx ng test --watch=false

test-one: ## Run one backend test class: make test-one T=TripTest
	@[ -n "$(T)" ] || { echo "Usage: make test-one T=ClassName"; exit 1; }
	cd backend && ./mvnw -B test -Dtest='$(T)'

test-e2e: ## Browser tests in a separate temporary app: make test-e2e [ARGS="baby --project=android"]
	$(AWAKE) bash e2e/run.sh browser $(ARGS)

test-scripts: ## Recovery after an outage, and making and restoring backups, in a separate temporary app
	$(AWAKE) bash e2e/run.sh scripts

build: frontend/node_modules ## Build the frontend and the backend jar (the image comes from `make up`)
	cd frontend && npm run build
	cd backend && ./mvnw -B -q -DskipTests package

icons: frontend/node_modules ## Make public/producten.svg again after a change in catalog/icons.ts
	cd frontend && npm run icons

clean: ## Remove build output
	rm -rf backend/target frontend/dist frontend/.angular e2e/test-results e2e/test-logs

frontend/node_modules: frontend/package-lock.json
	cd frontend && npm ci
	@touch $@
