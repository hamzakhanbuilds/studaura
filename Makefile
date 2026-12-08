.PHONY: dev test lint

dev:
	docker compose up --build

test:
	cd backend && .venv/bin/pytest
	cd frontend && npm run typecheck

lint:
	cd backend && .venv/bin/ruff check .
	cd frontend && npm run lint
