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

Only the auth and game ports are published; MySQL 8.4 and Redis stay on the
internal Docker network. A one-shot `migrate` service creates the schema on an
empty database and does nothing on later starts, so restarts keep player data
(unlike `npm run migrate`, which drops both databases).

Create a `.env` next to the compose file (never commit it):

```bash
IMAGE=ghcr.io/<owner>/<repo>:latest
PUBLIC_IP=<your server's public IPv4>
DB_ROOT_PASSWORD=<long random value>
SEED_ADMIN_PASSWORD=<password of the first GM account, admin>
```

Then:

```bash
docker compose -f docker-compose.prod.yml up -d
```

Open only TCP 11002 (auth) and 13001 (game) in the firewall, plus SSH. In the
client's `serverinfo.py`, set `SERVER_IP` to the same public IP.

To update, push to the default branch, wait for the workflow, then:

```bash
docker compose -f docker-compose.prod.yml pull && docker compose -f docker-compose.prod.yml up -d
```
