# Running the app on a real server

A plan for the first server. Nothing is bought or decided yet: the last table lists what is still open.
The files for the server are in [server/](../../server/).

## What is needed

| Part | Proposal | Why |
|---|---|---|
| Server | One Amazon EC2 computer with Ubuntu LTS, 2 processors and 4 GB memory | Runs the website and the API. AWS signs the agreement for health data (BAA) online |
| Database | Neon, plan Scale, a new project only for real companies | Chosen in the [tech card](TECH_CARD.md). Copies of every moment for up to 30 days, and a BAA |
| Emails | Amazon SES | Invitations and new passwords. Not connected in the app yet |
| Domain | Any seller. The app runs on `app.` of it | Needed for https |

The server and the database must be in the same AWS region. Each page asks the database several times, so
distance makes every page slower. For California, Oregon (`us-west-2`) is near and cheaper than Northern
California.

**Before any data of real patients:** accept the BAA of AWS (in AWS Artifact) and of Neon (in its Console,
and turn on HIPAA for the project), and check on the AWS list of HIPAA eligible services that every service
in use is there.

## First set-up

1. Create the server. Open only the ports 80 and 443 to everybody, and port 22 only to your own address.
   Turn on encryption of the disk and automatic security updates.
2. Point `app.<domain>` to the address of the server.
3. Install Node.js 24 (as `/usr/bin/node`), pnpm 12, Git and Caddy.
4. Create the user and the folders:

   ```bash
   sudo useradd --system --create-home --shell /bin/bash armoosa
   sudo install --directory --owner=armoosa --group=armoosa /srv/armoosa /srv/armoosa/releases
   ```

5. As the user `armoosa`, copy the repository to `/srv/armoosa/repository`, and create
   `/srv/armoosa/.env` from `.env.example` with rights only for this user (`chmod 600`):
   - `NODE_ENV=production`, `LOG_LEVEL=info`
   - `WEB_URL=https://app.<domain>`
   - **new** `AUTH_SECRET` and `DATA_KEY`, never those of development
   - both links of the new database, and `OPERATOR_EMAIL`
6. Copy `server/armoosa-api.service` and `server/armoosa-web.service` to `/etc/systemd/system/`, and
   `server/Caddyfile` with the right address to `/etc/caddy/`. Turn on both services with
   `systemctl enable`.
7. Let the user `armoosa` restart these two services, and nothing else (file `/etc/sudoers.d/armoosa`):

   ```text
   armoosa ALL=(root) NOPASSWD: /usr/bin/systemctl restart armoosa-api armoosa-web
   ```

8. As `armoosa`: `repository/server/update.sh <version>`. Then, in `/srv/armoosa/current`,
   `pnpm run db:login`, and restart the services.
9. In `/srv/armoosa/current`: `pnpm run server:check`. It says what is still missing.

**Keep `DATA_KEY` in a second safe place**, for example a password manager. Without it the medical notes
cannot be read again, not even from a copy of the database.

## A new version

```bash
/srv/armoosa/repository/server/update.sh <commit or tag>
```

It builds the version in its own folder, applies the database changes, and restarts. People notice only the
last few seconds. A version that cannot be built never starts. When a version does not answer within a
minute, the one before comes back by itself. The same command with an older version goes back by hand.

Database changes are not taken back. So a change may only add something, and what is not needed any more is
removed one version later.

## Errors

- A request that fails, a page that breaks and daily work that fails are written into the log, and sent to
  `OPERATOR_EMAIL`: the same error once an hour, and at most five different ones.
- Only the kind of the error and its place in the code are kept, never its text: it could have names.
- The log: `journalctl -u armoosa-api -u armoosa-web`.
- A service outside should look at `https://app.<domain>/api/v1/health/ready` every minute, because a server
  that is down cannot tell about itself. It gets 503 when the database is down.

## Copies of the data

- Neon keeps every moment of the last days. Set the history window to at least 7 days: the usual 1 day is
  too short to notice a mistake after a weekend.
- **Try it before the first company, and then every three months:** restore yesterday into a new branch,
  connect a test copy of the app to it, sign in, and open a member with medical notes. Nobody knows whether
  a copy works before it was used.

## Still open

| Question | Who |
|---|---|
| AWS account, in the name of the business | Owner |
| Domain | Owner |
| Neon plan Scale | Owner |
| Connecting Amazon SES in the app | After the AWS account exists |
| A second server, so that the app works while one is down. Login limits, instant updates and error emails know only one server now | Later, with more companies |
| Check by an outside security specialist | Before the first real patient |
