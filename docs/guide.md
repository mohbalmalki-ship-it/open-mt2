## Requirements

- **TMP4 client** (40k client)
- **Node.js** (version 20 or higher)
- **Docker**

## Setup Client

Open serverinfo.py file and update the variables:

```python
SERVER_NAME			= "Open MT2 Server"
SERVER_IP			= "localhost"
CH1_NAME			= "CH1"
PORT_1				= 13001
PORT_AUTH			= 11002
PORT_MARK			= 13001
```

ps: If you changed the ports in the .env, put the relative values ​​here

## Run

- Install dependencies
```bash
npm install
```
- Setup .env file (you can use .env.example as example)
- Execute this command on terminal:
```bash
npm run docker:dep
```
- Execute migration command:
```bash
npm run migrate
```
- Run the auth server
```bash
npm run dev:auth
```
- Run the game server
```bash
npm run dev:game
```
ps: `npm run dev:auth:debug` / `npm run dev:game:debug` run the same servers with `LOG_LEVEL=debug` — useful when investigating, since many rejection paths only log at debug level.
- Open mt2 client and use these values for login and password:
```bash
login: admin
password: admin
```

## Production deployment (Docker)

`docker-compose.prod.yml` runs a prebuilt image: nothing is compiled on the
server. The `Publish Docker image` workflow builds it on every push to the
default branch, after the unit tests pass, and pushes it to
`ghcr.io/<owner>/<repo>:latest`.

Published: the auth and game ports, and 80/443 for the player sign-up page.
MySQL 8.4, Redis and the sign-up app stay on the internal Docker network. A
one-shot `migrate` service creates the schema on an empty database; on later
starts it only applies the non-destructive upgrades in
`src/core/infra/database/schemaUpgrades.ts`, so restarts keep player data
(unlike `npm run migrate`, which drops both databases).

Create a `.env` next to the compose file (never commit it):

```bash
IMAGE=ghcr.io/<owner>/<repo>:latest
PUBLIC_IP=<your server's public IPv4>
DB_ROOT_PASSWORD=<long random value>
SEED_ADMIN_PASSWORD=<password of the first GM account, admin>
WEB_DB_PASSWORD=<long random value, 16+ characters>
SITE_HOST=<hostname of the sign-up page, pointing at this server>
```

Then:

```bash
docker compose -f docker-compose.prod.yml up -d
```

Open only TCP 11002 (auth), 13001 (game), 80 and 443 (sign-up page) in the
firewall, plus SSH. In the client's `serverinfo.py`, set `SERVER_IP` to the
same public IP.

### Player sign-up page

`src/web` serves a sign-up form at `https://<SITE_HOST>/`. Caddy gets and
renews the HTTPS certificate itself, so `SITE_HOST` must resolve to the server
before the first start (a VPS hostname like `srvNNNN.hstgr.cloud` works, or
your own domain). Accounts it creates log in through the auth server like any
other; they always start at GM level 0.

- It connects to MySQL as a `web` user that can only `SELECT`/`INSERT` on
  `auth.account` and read `auth.account_status`; `migrate` creates it from
  `WEB_DB_PASSWORD`.
- Passwords are limited to 16 characters, because the client's login packet
  cannot carry more, and hashed with bcrypt.
- CSRF token, honeypot field, per-IP limits in Redis (20 attempts per 10
  minutes, `SIGNUP_ACCOUNTS_PER_DAY` accounts per day, default 5).

To update, push to the default branch, wait for the workflow, then:

```bash
docker compose -f docker-compose.prod.yml pull && docker compose -f docker-compose.prod.yml up -d
```
