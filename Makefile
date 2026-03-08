.PHONY: up down migrate worker logs ps build

# Start all services
up:
	docker compose up -d

# Stop all services
down:
	docker compose down

# Build images without cache
build:
	docker compose up -d --build

# Run Alembic migrations inside the api container
migrate:
	docker compose exec api alembic upgrade head

# Tail logs for all services (or pass SERVICE=api)
logs:
	docker compose logs -f $(SERVICE)

# Show running containers
ps:
	docker compose ps

# Open a shell in the api container
shell:
	docker compose exec api bash

# Run Celery worker locally (for dev without Docker)
worker:
	cd backend && celery -A app.celery_app worker --loglevel=info -Q rag_tasks

# Rebuild and restart a single service: make restart SERVICE=api
restart:
	docker compose up -d --build $(SERVICE)
