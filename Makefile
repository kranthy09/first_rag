.PHONY: up down build restart migrate logs ps shell worker flower clean

# Start all services (detached)
up:
	docker compose up -d

# Stop and remove containers (keep volumes)
down:
	docker compose down

# Rebuild images without cache, then start
build:
	docker compose build --no-cache
	docker compose up -d

# Run Alembic migrations inside the api container
migrate:
	docker compose exec api alembic upgrade head

# Tail logs — all services by default, or pass SERVICE=api
logs:
	docker compose logs -f $(SERVICE)

# Show running containers + health status
ps:
	docker compose ps

# Open a bash shell in the api container
shell:
	docker compose exec api bash

# Rebuild and restart a single service: make restart SERVICE=api
restart:
	docker compose up -d --build $(SERVICE)

# Tail Celery worker logs only
worker:
	docker compose logs -f worker

# Open Flower task monitor in browser (macOS/Linux)
flower:
	open http://localhost:5555 2>/dev/null || xdg-open http://localhost:5555 2>/dev/null || echo "Open http://localhost:5555 in your browser"

# Remove stopped containers, dangling images, and build cache
clean:
	docker compose down --remove-orphans
	docker image prune -f
	docker builder prune -f
