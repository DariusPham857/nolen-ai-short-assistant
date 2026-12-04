# nolen-ai-short-assistant

AI short-film assistant scaffold. Start with [AGENTS](AGENTS.md) and
[PRD](docs/PRD/PRD_AI_Short_Film_Assistant_v1.0.md).

## Run locally with Docker Compose

[DECIDED] The local stack binds the web app to `127.0.0.1:3000` and runs
PostgreSQL 16, migrations, the web app, and the worker through Compose.
Use Docker Desktop on Windows or macOS, or Docker Engine with Compose v2 on
Linux. Docker supplies Node.js, pnpm, and FFmpeg for this setup.
[Compose configuration](docker-compose.yml) · [Local runbook](docs/development/FC-001-runbook.md)

### 1. Configure the workspace

Start Docker and open a terminal in the repository root. Generate an operator
token using one of these commands.

```powershell
# Windows PowerShell
$bytes = New-Object byte[] 32
$rng = [System.Security.Cryptography.RandomNumberGenerator]::Create()
try { $rng.GetBytes($bytes) } finally { $rng.Dispose() }
[BitConverter]::ToString($bytes).Replace('-', '').ToLowerInvariant()
```

```sh
# macOS or Linux
openssl rand -hex 32
```

Create or update the root `.env` file. Replace `replace-me` with the generated
token and keep this file local.

```dotenv
OPERATOR_TOKEN=replace-me
EXECUTION_MODE=REPLAY
```

`REPLAY` uses local fixtures for media generation and works without provider keys.

### 2. Start and verify

```sh
docker compose up --build --detach --wait --wait-timeout 180
docker compose ps --all
docker compose exec -T worker ffmpeg -version
```

Once `migration` exits with code `0`, the web and database should be healthy and
the worker should be running. Open [the workspace](http://127.0.0.1:3000) and
enter the same `OPERATOR_TOKEN` on the unlock screen. Use `127.0.0.1` exactly
because the app checks the request origin.

The [liveness check](http://127.0.0.1:3000/api/health/live) confirms that the web
process is up. The [readiness check](http://127.0.0.1:3000/api/health/ready) also
checks database connectivity and writable storage. If startup fails, inspect
the service logs.

```sh
docker compose logs --tail 100 db migration web worker
```

### 3. Enable Gemini planning if needed

Quick Create can call the Gemini API while media generation stays in `REPLAY`.
After verifying that the API key belongs to a Free Tier project, add these
values to the root `.env`. Gemini 3.5 Flash-Lite is the default planner model.
[Free Planner configuration](specs/free-planner/spec.md)

```dotenv
GEMINI_API_KEY=replace-me
GEMINI_NO_BILLING_ATTESTED=true
```

Recreate `web` to load the new key, then run the planner preflight.

```sh
docker compose up --no-deps --force-recreate --detach --wait --wait-timeout 60 web
docker compose exec -T web pnpm planner:preflight
```

If your Gemini settings are in `servers/.env`, pass
`--env-file servers/.env --env-file .env` after `docker compose` in both
commands. The root `.env` still supplies the operator token.

### Stop the stack

```sh
docker compose down
```

This preserves the named volumes for PostgreSQL data and generated media.

## Development

- [SDD-Lite decision](docs/development/ENG-DEC-001.md)
- [Verification commands and limitations](docs/development/verification.md)
- [Feature specs and templates](specs/README.md)
- [Current implementation evidence](specs/eng-dec-001/tasks.md)
- [Debt tracker](docs/DEBT.md)
- [Film Creation startup and verification](docs/development/FC-001-runbook.md)
