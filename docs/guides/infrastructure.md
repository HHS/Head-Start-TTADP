# Infrastructure

## Overview

- The TTA Hub application(s) are run on the [cloud.gov](https://login.fr.cloud.gov/login) platform
- cloud.gov uses AWS and leverages [Cloud Foundry](https://docs.cloudfoundry.org/) tools
- CircleCI is used for automated build/test/deploy jobs, the project can be found [here](https://app.circleci.com/pipelines/github/HHS/Head-Start-TTADP).

## Architecture

- Application consists of a Node.js backend and React frontend.
- PostgreSQL is used extensively for persistant data storage.
- Redis handles caching and some realtime presence features
- AWS S3 is used for DB backups and some external data exchange

## Environments

- There are three environment "levels": prod, staging, and dev
- Each environment is isolated to its own cloud.org space
- Prod and staging follow similar configurations, with multiple instances serving incoming traffic
- There are multiple deployments within dev (blue, green, red, etc).  Each dev deployment consists of a single instance with dedicated database and redis, and has its own DNS entry.
- Dev and staging databases are restored to an anonymized version of production data every night, via a schedule job that runs via CircleCI

## Diagram

```mermaid

flowchart TB
    subgraph org["cloud.gov, TTA organization"]
        direction TB

        subgraph prodspace["prod space"]
            direction TB
            subgraph prodapp["prod app"]
                direction LR
                p1["instance"]
                p2["instance"]
            end
            proddb["prod db"]
            prodredis["prod redis"]
            prodapp --> proddb
            prodapp --> prodredis
        end

        subgraph stagingspace["staging space"]
            direction TB
            subgraph stagingapp["staging app"]
                direction LR
                s1["instance"]
                s2["instance"]
            end
            stagingdb["staging db"]
            stagingredis["staging redis"]
            stagingapp --> stagingdb
            stagingapp --> stagingredis
        end

        subgraph devspace["dev space"]
            direction TB
            subgraph devblueapp["dev-blue app"]
                b1["instance"]
            end
            subgraph devgreenapp["dev-green app"]
                g1["instance"]
            end
            devbluedb["dev-blue db"]
            devblueredis["dev-blue redis"]
            devgreendb["dev-green db"]
            devgreenredis["dev-green redis"]
            devblueapp --> devbluedb
            devblueapp --> devblueredis
            devgreenapp --> devgreendb
            devgreenapp --> devgreenredis
        end
    end
```

## Continuous Integration (CI)

The bulk of CI configurations can be found in this repo's [.circleci/config.yml](../../.circleci/config.yml) file, the [application manifest](../../manifest.yml) and the environment specific [deployment_config](../../deployment_config/) variable files. Linting, unit tests, test coverage analysis, and an accessibility scan are all run automatically on each push to the HHS/Head-Start-TTADP repo. Merges to the main branch are blocked if the CI tests do not pass. For more information on the security audit and scan tools used in the continuous integration pipeline see [ADR 0009](../adr/0009-security-scans.md).

## Continuous Deployment (CD)

- The `main` branch is automatically deployed to `staging` on merge, after tests pass
- The `production` branch is automatically deployed to `production` on merge, after tests pass

### Approving and merging the production PR

Reviewing, approving, or merging a production PR requires a GitHub account added to the HHS org with permission to approve and merge on the `production` branch. A new account can be created at [github.com/join](https://github.com/join). Confirm the required role with an existing repo admin.

The production PR follows the checklist already captured in [.github/pull_request_template.md](../../.github/pull_request_template.md) under "Production Deploy":

1. An engineer opens a PR from `main` into `production` as a Draft.
2. A staging smoke test is completed.
3. The PR is transitioned from Draft to Open. This automatically posts a notice in the `acf-ohs-ttahub--contractor-customer-team` Slack channel with the PR title, description, and linked issues (see [.github/workflows/pr-notifications.yml](../../.github/workflows/pr-notifications.yml)).
4. A reviewer is added only after the PR is Open, so the Slack notice fires correctly.

What the approver checks before signing off:

- The "Staging smoke test completed" checkbox in the PR body is checked. The other checklist items belong to earlier steps in the process and are not the approver's responsibility.

To approve and merge:

1. Open the PR on GitHub and use "Review changes" then "Approve".
2. Scroll down to the bottom of the PR page to find the "Merge" button. Merging to `production` triggers an automatic build, test, and deploy to the prod environment (see [.circleci/config.yml](../../.circleci/config.yml)).
3. Watch for the deploy success notice in the same Slack channel once CircleCI finishes.

Note that time can pass between the Slack notice that a production PR is ready and the approval. If another change is added to the PR in that window, the Merge button may not be available right after approving. Wait about 30 minutes, then come back to the PR to merge.

If something fails after merge, notify someone in the `acf-ohs-ttahub--contractor-customer-team` Slack channel for help.

### Production release provenance

Production deploys keep the existing production branch deployment automation. At the start of the production branch pipeline, CircleCI creates a local annotated release tag, checks out that tag for the build, and continues through the existing production deploy job. Before deployment, CircleCI verifies that any existing remote release tag is annotated and points to the same commit. After the production deploy, migrations, and existing deploy notifications run, CircleCI publishes the annotated tag to GitHub and attaches release evidence to that tag's GitHub Release.

The production release tag is created from the current `production` commit using this convention:

```sh
release_tag="prod-$(git rev-parse HEAD | cut -c1-10)"
```

CircleCI stores release evidence in both places:

- CircleCI `release-artifacts`, including `release-manifest.json` and `build-checksums.txt`
- the GitHub Release for the production release tag, with the same evidence files attached

### Release inventory reconciliation

`release/inventory.json` is the declared set of components a release is authorized to contain, established by [ADR 0029](../adr/0029-release-inventory-baseline-reconciliation.md). Release provenance records what was built; the inventory records what was approved, and reconciliation compares the two.

Every branch build reconciles the declared inventory against repository state. Every production deploy additionally reconciles it against the live `ttahub-prod` space, comparing applications, bound services, routes, process types, the stack, and the staged buildpack. Results are written to `inventoryReconciliation.json`, summarized in the `inventory` section of `release-manifest.json`, and attached to the GitHub Release alongside the existing evidence.

Production deploys also export the approved CI versions from `release/inventory.json` for configuration management audit evidence. The export is written as `cmsApprovedCiVersions.json` and `cmsApprovedCiVersions.csv`, summarized with SHA-256 hashes in the `cmsApprovedCiVersions` section of `release-manifest.json`, retained in CircleCI `release-artifacts`, and attached to the production GitHub Release. The export records each technical and programmatic CI's approved version or controlled value, owner, authorization reference, approval date when one is present in the inventory, production release tag, commit, and environment. It is derived from the approved inventory rather than from live observation; `inventoryReconciliation.json` is the companion artifact that proves the approved technical set was compared with the release and production space.

The programmatic CI currently in scope is the approved TTA Hub PMP, version 2.4, referenced from the CMS document recorded in `release/inventory.json`. The CM Plan is part of the PMP.

Both checks run in reporting mode. They record findings without failing the pipeline until the first clean production reconciliation is accepted as the starting baseline, at which point `--enforce` is added to the CI invocations.

To reproduce the repository half of a past release from its tag:

```sh
yarn release:inventory:verify --tag prod-<commitShortSha>
```

That reads the declared inventory and the configuration files as they existed at the tag, so it returns the same result whenever it runs. The live space half cannot be replayed this way, because it compares against the space as it exists now rather than as it existed at release time. For historical proof, read the `inventoryReconciliation.json` attached to that release.

To reconcile the current production space:

```sh
cf login -a https://api.fr.cloud.gov -o hhs-acf-ohs-tta -s ttahub-prod
yarn release:inventory:verify:space
```

Reconciliation records component names, types, GUIDs, and service plans only. It never reads application environment or service keys, because the GitHub Release these records attach to is public.

Components observed in the space but not declared, and declared components whose authorization reference is not yet resolvable, are tracked in `release/inventoryDispositions.json` using the `resolved`, `accepted`, and `deferred` vocabulary defined by [ADR 0027](../adr/0027-security-findings-register.md).

To generate the CMS-style approved CI version export outside a deploy:

```sh
yarn release:inventory:cms-export
```

If publishing the remote release tag or GitHub Release evidence fails after a successful production deploy, CircleCI sends an alert to `acf-head-start-alerts`. The production deploy is already complete in that case, so the release record should be remediated from the retained CircleCI `release-artifacts` by verifying the manifest's release tag and commit, creating or correcting the GitHub Release for that tag, and attaching the retained evidence files.

### Deploy changes directly to a test environment

You can deploy changes from any remote branch to a non-production environment by following these steps:

- Log in to CircleCI, go to pipelines <https://app.circleci.com/pipelines>
- Select your branch from the dropdown on the top right side
- Click "Trigger Pipeline" button in the top right
- Select `deploy_manual`, choose the environment you want to deploy to (ie dev-blue) from the dropdown, then run the pipeline.

## Secret Management

CircleCI's project-based "environment variables" are used for secret management. These secrets include:

- Cloud.gov deployer account username and password. These keys are specific to each cloud.gov
  organization/space, i.e. each deployment environment, and can be [regenerated by developers][cloudgov-deployer]
  who have proper cloud.gov permissions at any time.
- HSES authentication middleware secrets passed to the application as `AUTH_CLIENT_ID` and `PRIVATE_JWK_64`.
- The application `SESSION_SECRET`.
- The application `JWT_SECRET`.
- NewRelic license key, passed to the application as `NEW_RELIC_LICENSE_KEY`
- Amazon SES SMTP credentials, passed to the application as `SMTP_USER` and `SMTP_PASSWORD`. See
  [Rotating the SES SMTP credential](#rotating-the-ses-smtp-credential).

Exception:

- The environment specific postgres database URI is automatically available in the relevant cloud.gov application environment (because they share a cloud.gov "space"). The URI is accessible to the application as POSTGRES_URL. Consequently, this secret does not need to be managed by developers.

### Adding environment variables to an application

There are a few different things you will need to do in order to add a new secret or config variable, depending on whether the value is secret and whether it will change per environment or not.

- First, add it under the `env:` section in `manifest.yml`.  This is what populates values when the application is deployed to cloud.gov
- Next, add the value to each of the files under [deployment_config/](../../deployment_config/).
  - If the value is non-secret, simply add it in cleartext to these configs, ie `NEW_VAR: false`
  - If the value is secret, for now you will add the var name here with reference to what it will be called in CircleCI. ie `NEW_VAR: "${CIRCLE_VAR_NAME}"`
- If you created a secret-style var, you will now need to add it as a project-based "environment variable" in CircleCI.
  - Go to CircleCI [project settings](https://app.circleci.com/settings/project/github/HHS/Head-Start-TTADP/environment-variables).  You can create a separate value for each environment here, or use the same value across all environments, depending on what you defined in the deployment config yml files.

### Rotating a database credential

Use this runbook when a cloud.gov database credential (an `aws-rds` service instance such as `ttahub-prod` or
`ttahub-process`) may have been exposed, or on a regular rotation schedule. Rotating a credential the production
application is bound to causes downtime, so plan a window and put the app into [maintenance mode](#using-maintenance-mode).

> **Never print a credential.** Don't run `cf env`, `env`, `printenv` or `echo $VCAP_SERVICES`, and don't paste connection
> strings, passwords or `cf service-key` output into chat, tickets, docs or CI logs. CircleCI job logs for this project are
> publicly readable. To compare credentials, use a hash (below). Clear your terminal scrollback when you finish.

1. **Know what you are rotating.** `ttahub-prod` is the production database used by `tta-smarthub-prod`. `ttahub-process`
   is the scratch database that the nightly `restore_db_cron` job uses to anonymize production data; it is bound to
   `tta-automation` only while a job runs. Target the right space first: `cf target -s <space>`.

2. **Check what is bound to the instance and what keys exist**, because anything else using the credential will not pick up
   the new one automatically:

   ```bash
   cf service <instance>
   cf service-keys <instance>
   cf curl "/v3/service_credential_bindings?service_instance_names=<instance>"
   ```

   Also check whether the instance is shared into other spaces (shown by `cf service`). Do not rotate while a job that
   uses the instance is running (the nightly `restore_db_cron` job starts at 04:00 UTC, which is midnight Eastern). The automation jobs share a
   CircleCI serial group (`tta-automation-lock`).

3. **Production only: schedule a window and turn on maintenance mode.**

   ```bash
   ./bin/maintenance -m on -e prod
   ```

4. **Fingerprint the current credential without printing it.** From a shell in the app (`cf ssh <app> -t -c "/tmp/lifecycle/shell"`),
   this prints only the first 12 characters of a SHA-256 hash. It selects the binding by instance name, because an app can
   be bound to more than one `aws-rds` instance:

   ```bash
   node -e 'const c=JSON.parse(process.env.VCAP_SERVICES)["aws-rds"].find((s)=>s.instance_name===process.argv[1]).credentials;console.log(require("crypto").createHash("sha256").update(c.password).digest("hex").slice(0,12))' <instance>
   ```

   For an instance with no bound app, use `cf service-key <instance> <key-name> | sha256sum` instead; the pipe keeps the
   password off your screen. Compare the hash after the rotation: a different hash means the credential changed.

   **If you will run the old-credential check in step 11, capture the old connection values now.** A hash can't be turned back
   into the password, and step 6 replaces the binding and step 8 deletes old keys, so after the rotation there is no
   documented way to retrieve the old values. Copy the old database name, username and password to a secure,
   non-logging place that you control (for example your password manager's secure note), not into a terminal command,
   shell history, chat, ticket or file in the repo. Delete that copy as soon as step 11 is done (step 12).

5. **Rotate the credential**, then wait for the update to finish before doing anything else:

   ```bash
   cf update-service <instance> -c '{"rotate_credentials": true}'
   cf service <instance>   # repeat until the last operation shows "update succeeded"
   ```

   `cf curl /v3/jobs/<job-guid>` shows the state of an asynchronous operation (`PROCESSING`, `COMPLETE`, `FAILED`) and the
   error text if one failed.

6. **Rebind the app (apps bound to the instance only).** Unbinding and binding right after the update can fail with
   `instance not available yet. Please wait and try again`. That is the broker still settling, so wait a few minutes and
   retry. Don't force or delete anything to get past it.

   ```bash
   cf unbind-service <app> <instance>
   cf bind-service <app> <instance>
   ```

7. **Restage so the app picks up the new credential.** Don't restage before the binding exists, because the new instances
   would start without database credentials.

   ```bash
   cf restage <app> --strategy rolling
   ```

8. **Rotate or recreate service keys.** Delete any key that predates the rotation, and recreate keys that are still needed.
   (The automation jobs create their own temporary keys at run time.) Look for a leftover `SERVICE_CONNECT` key too. That
   is the temporary key `cf connect-to-service` creates for a session and normally deletes at the end. If one is still
   listed, confirm nobody has a session open, then delete it.

   ```bash
   cf service-keys <instance>
   cf delete-service-key <instance> <service-key-name>
   cf create-service-key <instance> <service-key-name>
   ```

9. **Verify.**
   - The app is healthy: `cf app <app>` shows the instances running, and `cf logs <app> --recent` shows no database
     connection errors.
   - **The app can reach the database with its new binding.** Don't rely on loading the public site for this. While an
     environment is in maintenance mode, its public route points at the maintenance page, not the application (see
     `bin/maintenance`), so a page that loads says nothing about the rotated credential. Check from inside the app
     instead; this prints only a fixed result, never the connection string:

     ```bash
     cf ssh <app> -t -c "/tmp/lifecycle/shell"
     # then, in the app's shell:
     node -e 'const {Client}=require("pg");const c=JSON.parse(process.env.VCAP_SERVICES)["aws-rds"].find((s)=>s.instance_name===process.argv[1]).credentials;const cl=new Client({connectionString:c.uri,ssl:{rejectUnauthorized:false}});cl.connect().then(()=>cl.query("select 1")).then(()=>{console.log("db ok");return cl.end()}).catch(e=>{console.log("db check failed:",e.code);process.exit(1)})' <instance>
     ```

     `db ok` means the app's new binding connects. Don't turn maintenance mode off (step 10) until you see it. This snippet
     has been tested only against a fake binding, not yet through a real rotation, so adjust it if the environment differs.
   - The fingerprint from step 4 changed.

10. **Production only: turn maintenance mode off**, only after the database check in step 9 passed.

    ```bash
    ./bin/maintenance -m off -e prod
    ```

11. **Verify that the old credential is revoked.** Open a tunnel and try the old credentials. Instance hosts are on a
    private network, so you can't connect to them directly from outside cloud.gov. This check doesn't need maintenance mode.

    ```bash
    # terminal 1: open the tunnel through a running app in the space and leave it running.
    # RDS_HOST is the instance's hostname. To get it without printing credentials, run this from a shell in the app and copy
    # only the host that it prints:
    #   echo "$VCAP_SERVICES" | jq -r '."aws-rds"[] | select(.instance_name=="<instance>") | .credentials.host'
    cf ssh -N -L 5433:$RDS_HOST:5432 <running-app>
    ```

    ```bash
    # terminal 2: enter the OLD values at the prompts, never in the command itself
    read "DBNAME?Database name: "
    read "DBUSER?Old username: "
    read -s "PGPASSWORD?Old password: "; echo
    export PGPASSWORD
    psql "host=localhost port=5433 dbname=$DBNAME user=$DBUSER sslmode=require connect_timeout=5" -c "select 1"
    unset PGPASSWORD DBNAME DBUSER
    ```

    `password authentication failed` (or `role ... does not exist`) means the old credential is revoked. If it
    returns a row, the old credential still works. A timeout or `connection refused` is inconclusive.
    The `read` prompts above are zsh syntax. In bash use `read -p "Database name: " DBNAME`,
    `read -p "Old username: " DBUSER` and `read -s -p "Old password: " PGPASSWORD`.

12. **Clean up and record it.** Delete the copy of the old connection values from step 4, close the tunnel, run
    `unset PGPASSWORD DBNAME DBUSER`, and clear your terminal scrollback. Note the date, the instance, and that the old
    credential was rejected, in the ticket and the incident report. Record conclusions only: never the credential,
    connection string, username or hostname.

### Rotating the SES SMTP credential

Rotate the SMTP credential at least every 365 days, and right away if it may have been exposed. Last rotated:
December 10, 2026 (TTAHUB-6198). Next due: December 10, 2027.

TTA Hub sends email through Amazon SES in the ACF AWS GovCloud account. The application signs in to the SES SMTP endpoint
with credentials that belong to a dedicated IAM user (`ses-smtp-user-<date>`). That user can only send email and has no
console access. Dev, staging and production all read the same CircleCI variables, `SMTP_USER` and `SMTP_PASSWORD`
(see `deployment_config/*_vars.yml`). Dev and staging connect to `STAGING_SMTP_HOST`, and production connects to
`SMTP_HOST`.

The old and new credentials both work until the old access key is deactivated, so the environments can switch to the new
credential at different times and nothing goes down during the rotation.

> **Never print the credential.** Don't paste the SMTP username or password into chat, tickets, pull requests or command
> arguments, and don't run `cf env` on a deployed app. CI logs on this project are publicly readable.

1. **Check SES sending policies.** In the GovCloud console, open Amazon SES, then **Identities**, then each verified
   identity, then **Authorization**. If a policy names the current SMTP user, plan to add the new user to it.

2. **Create the new credential.** In Amazon SES, open **SMTP settings** and choose **Create SMTP credentials**. Name the
   user `ses-smtp-user-<YYYYMMDD>`. AWS creates a new IAM user and shows the SMTP username and password once, so store
   both in the team password vault right away. Keep in mind:
   - The SMTP username is the access key ID shown on that page, not the IAM user name.
   - The SMTP password is not the IAM secret access key. Use the SMTP password from that page or its CSV download.
   - SMTP passwords only work in the region where they were created. Create the credential in the same region as the
     SMTP endpoint shown on the **SMTP settings** page.
   - Confirm the new user's policy only allows sending email, matching the old user.

3. **Test the new credential from your machine before changing CircleCI.** From the repository root, run the command
   below. It prompts for each value, so nothing ends up on screen or in your shell history, and sends one email to you.
   Use the SMTP endpoint from the SES **SMTP settings** page and the from address the application uses (the sender on
   any TTA Hub notification email).

   ```bash
   read "SMTP_HOST?SMTP host: " && read "SMTP_USER?SMTP username: " && read -s "SMTP_PASSWORD?SMTP password: " && echo && read "FROM?From address: " && read "TO?Your email: " && SMTP_HOST="$SMTP_HOST" SMTP_USER="$SMTP_USER" SMTP_PASSWORD="$SMTP_PASSWORD" FROM="$FROM" TO="$TO" node -e "require('nodemailer').createTransport({host:process.env.SMTP_HOST,port:587,secure:false,auth:{user:process.env.SMTP_USER,pass:process.env.SMTP_PASSWORD}}).sendMail({from:process.env.FROM,to:process.env.TO,subject:'SES SMTP test',text:'New credential test'}).then(r=>console.log('SENT:',r.response),e=>console.log('FAILED:',e.response||e.message))"; unset SMTP_HOST SMTP_USER SMTP_PASSWORD FROM TO
   ```

   - `SENT: 250 Ok ...` means the credential works. Check that the email arrives.
   - `535 Authentication Credentials Invalid` means the username, password or region is wrong (see step 2).
   - `554` with "not authorized" means the user can sign in but can't send. Check the user's IAM policy and the sending
     policies from step 1.

   The `read` prompts are zsh syntax. In bash use `read -p "SMTP host: " SMTP_HOST` and
   `read -s -p "SMTP password: " SMTP_PASSWORD`.

4. **Update CircleCI.** In the CircleCI
   [project settings](https://app.circleci.com/settings/project/github/HHS/Head-Start-TTADP/environment-variables),
   replace `SMTP_USER` and `SMTP_PASSWORD` with the values you just tested. Paste them exactly, with no spaces or line
   breaks before or after. CircleCI shows the last four characters of each variable, so compare those with your values.

5. **Test in a dev environment.** Deploy `main` to a dev environment so it picks up the new variables, then trigger a
   notification email. The simplest is having someone add you as a collaborator on an activity report.
   - **Set your notification preference in that environment first.** The collaborator email is only queued when the
     recipient has "I'm added as a collaborator on an activity report" saved as **Immediately**, and each environment has
     its own database. Without a saved preference the app queues nothing and logs nothing, which looks like an email
     failure. Open Notification Preferences on that environment as yourself (not while impersonating), save, then have
     the author remove you as a collaborator and add you back.
   - **Check the worker log.** Every email job logs either `Successfully sent`, `Did not send` (preferences) or `failed`
     (with the SMTP error):

     ```bash
     cf logs tta-smarthub-<env> --recent | grep -E "Successfully sent|Did not send|failed"
     ```

   Staging uses the same SMTP settings as dev, so it needs a deploy but not its own test.

6. **Deploy staging and production.** Each environment switches to the new credential on its next deploy. After the
   production deploy, confirm notification emails still go out.

7. **Confirm the old key is idle.** In IAM, open **Users**. After the production deploy, the old user's last activity
   should stop changing, and the new user's should keep updating.

8. **Deactivate the old key.** Only do this after dev, staging and production have all been deployed with the new
   credential. Keep it deactivated for at least one day. It can be reactivated in seconds if an environment still needs
   it. Then delete the old access key and the old IAM user.

9. **Record the rotation.** Note the date in the ticket, update the "Last rotated" and "Next due" dates at the top of this
   section, and remove the old credential from the password vault.

## Interacting with a deployed application or database

Read [TTAHUB-System-Operations](https://github.com/HHS/Head-Start-TTADP/wiki/TTAHUB-System-Operations) for information on how production may be accessed.

Our project includes three deployed Postgres databases, one to interact with each application environment (dev, staging, prod).

### First, log into Cloud Foundry instance

1. Install Cloud Foundry CLI v8 or later.

   - On MacOS: `brew install cloudfoundry/tap/cf-cli@8`
   - On other platforms: [Download and install cf][cf-install]. Be sure to get version 8 or later.

1. Login to cloud.gov account

   ```bash
   cf login -a api.fr.cloud.gov --sso
   # follow temporary authorization code prompts
   ```

1. Follow prompts to target the desired space

### Second, choose an interaction method

### Open an SSH session to a running application instance

Open a session to a running application instance
```cf ssh tta-smarthub-dev-blue```

Run `/tmp/lifecycle/launcher /home/vcap/app sh '{}'` or add it to the SSH command to open a shell with .profile settings active
```cf ssh tta-smarthub-dev-blue -t -c "/tmp/lifecycle/launcher /home/vcap/app sh '{}'"```

#### Run psql commands directly

1. If you haven't used the the cloud foundry plugin [cf-service-connect][cf-service-connect] before, install it now

   ```bash
   # Mac OSX ARM
   cf install-plugin https://github.com/cloud-gov/cf-service-connect/releases/download/v2.0.2/cf-service-connect_darwin_arm64
   # Mac OSX non-ARM
   cf install-plugin https://github.com/cloud-gov/cf-service-connect/releases/download/v2.0.2/cf-service-connect_darwin_amd64
   # Windows
   cf install-plugin https://github.com/cloud-gov/cf-service-connect/releases/download/v2.0.2/cf-service-connect_windows_386
   # Linux
   cf install-plugin https://github.com/cloud-gov/cf-service-connect/releases/download/v2.0.2/cf-service-connect_linux_amd64
   ```

1. Connect to your desired database

   ```bash
   # list services (ie postgres, redis, etc)
   cf services
   cf connect-to-service <app_name> <service_instance_name>
    # Example for dev pg
    cf connect-to-service tta-smarthub-dev-blue ttahub-dev
    # Example for dev redis
    cf connect-to-service tta-smarthub-dev-blue ttahub-redis-dev
   # ctrl-d to disconnect
   ```

   On success, your terminal prompt will change to match the `db_name` from the database instance credentials.
   This indicates you are in an open psql session, the command-line interface to PostgreSQL.
   You will need to have the pg/redis client installed locally and findable in your $PATH.
   Production instances are generally inaccessible for direct connection, although this can be disabled when necessary.

   Note: This plugin will not work for connecting to a replica database.
   Instead, use the script `./bin/replica-connect.sh` from this repo.

   ```
   ./bin/replica-connect.sh tta-smarthub-dev-blue
    Establishing SSH tunnel with PID: 38115
    Connecting to db replica for tta-smarthub-dev-blue on port 5432...
    cgawsbrokerprodbt584djy6n6cnuz=>
    ```

#### Run script as task

1. Use [cf run-task][cf-run-task] command

   ```bash
   cf run-task <app_name> --command "<yarn command>"
    # Example 1: running data validation script against dev
    cf run-task tta-smarthub-dev-blue --command "yarn db:validation"
   # Example 2: undo most recent database migration
    cf run-task tta-smarthub-dev-blue --command "yarn db:migrate:undo:prod:last"
   ```

1. Check log output, including those from task

   ```bash
   cf logs <app_name> --recent
    # Example 1: checking dev logs
    cf logs tta-smarthub-dev-blue --recent
    # Example 2: checking dev logs, grep just for task logs
    cf logs tta-smarthub-dev-blue --recent | grep APP/TASK/
    # Example 3: automation tasks (database backup, restore, process) run in the tta-automation app
    cf logs tta-automation --recent
   ```

   CI does not stream `tta-automation` task output into CircleCI, because CircleCI job logs are publicly readable. Retrieve it with `cf logs` as above. Do not copy it into tickets, chat or other public places, since task output can contain sensitive data.

#### Run script in an interactive shell

1. If on prod, enable shh in space first

   ```bash
   cf allow-space-ssh ttahub-prod
   ```

1. Ssh into your desired application (to see application names run `cf apps`)

   ```bash
   cf ssh <app_name>
    # ssh example for dev application
    cf ssh tta-smarthub-dev-blue
   ```

1. Open shell

   ```bash
   /tmp/lifecycle/shell
   ```

1. Run your desired command

   ```bash
   # example
   node ./build/server/src/tools/dataValidationCLI.js
   ```

1. If on prod, disable ssh in space

   ```bash
   cf disallow-space-ssh ttahub-prod
   ```

#### Manual Monitoring Import

These are the steps to manually import monitoring and generate any Goals associated with new monitoring review findings.

**Prerequisites:**

- Cloud Foundry CLI (cf CLI) installed.
- SSH access to the tta-smarthub-prod application in cloud.gov.
- Be logged into the production environment using the following command before running the script:

```bash
cf login -a api.fr.cloud.gov --sso
```

and choose the production option (option 2 as of the writing of these instructions)

**Basic command sequence:**

1. `cf ssh tta-smarthub-prod` to connect to the app
2. `/tmp/lifecycle/shell` to get a shell with the correct environment
3. `node ./build/server/src/tools/importSystemCLI.js download 1` to fetch the next zip file from ITAMS
4. `node ./build/server/src/tools/importSystemCLI.js process 1` to process the contents of the zip file into the database
5. `yarn cli:create-monitoring-goals` to create any monitoring Goals indicated by the new data

The download and process steps will need to be run once each per day that needs catchup, such as on a Monday after the weekend. Thus, the steps would go: 1,2,3,4,3,4,3,4,5.

**Adding validation via the prod database:**

These are easiest to do in a separate terminal window alongside the one you're using to run the basic command sequence. Otherwise you would have to exit out and rerun steps 1 and 2 above in order to resume.

1. `cf connect-to-service tta-smarthub-prod ttahub-prod` to connect to the production database console
2. `SELECT "ftpFileInfo"->>'name' filename ,status, "createdAt" FROM "ImportFiles" ORDER BY 3 DESC LIMIT 4;` to inspect the progress of steps 3 and 4 above. This will show the last four files downloaded. If only step 3 has been run, the process is finished if `status` has reached `COLLECTED`. If step 4 has been run, the process is finished if it reaches `PROCESSED`.
3. `SELECT LEFT(r.name,35) recipient, "regionId" region, COUNT(*) cnt FROM "Goals" g JOIN "Grants" gr ON g."grantId" = gr.id JOIN "Recipients" r ON gr."recipientId" = r.id WHERE "createdVia" = 'monitoring' AND g."createdAt" > (NOW() - INTERVAL '1 hour') GROUP BY 1,2 ORDER BY 2,1;` creates a small report of monitoring goals created in the last hour. It is useful after step 5. This may be important information OHS will want to know if the import is being run manually for some reason.

## Taking a production backup via CircleCI

We can quickly take a production backup via the CircleCI web interface. To do so, go to the `production` branch there and trigger a pipeline with the variable `manual-trigger` set to true. You can then retrieve this backup with the script `bin/latest_backup.sh`.

## Data in non-production environments

In order to keep the non-production environments as close to production as possible we developed a way to transform a restored version of the production database locally if using local database. This process is run automatically every night, so all non-prod envs will have a fresh, anonymized database each morning.

### The nightly refresh (`restore_db_cron`)

The `restore_db_cron` CircleCI workflow runs at 04:00 UTC on `main`. Its jobs share the `tta-automation-lock` serial
group and run through the `tta-automation` cloud.gov app in the prod space:

1. `backup_prod_db` backs up `ttahub-prod` to S3 under the `production` prefix.
2. `restore_prod_to_temp` drops and recreates the `ttahub-process` database, then restores the `production` backup into it.
   From here until step 3 succeeds, `ttahub-process` holds **unanonymized production data**.
3. `process_temp_db` runs `src/tools/processDataCLI.js`. `processData` anonymizes the data in a single transaction, and
   `verifyProcessedData` runs at the end of that transaction, before it commits. It checks, using counts only, that no
   user email was left unreplaced, no audit (`ZAL`) table still has rows, and `RequestErrors` is empty; any non-zero
   count fails the job. Any failure, including a failed verification, rolls back to the raw restored data rather than
   leaving it half processed. Processing is attempted once: it takes about 40 minutes, so a retry could not finish
   inside the job's 60-minute limit. The job output shows the counts line and, on failure, the error name.
4. `backup_temp_db` backs up `ttahub-process` under the `processed` prefix. `processed-latest-backup.txt` is only updated
   after the upload succeeds.
5. `restore (<env>)` restores the latest `processed` backup into each lower environment and waits for `yarn db:migrate:prod`.

Lower environments only ever restore from the `processed` prefix, and `backup_temp_db` `requires` `process_temp_db`, so
an unprocessed copy cannot reach them: if processing fails, nothing downstream runs and the lower environments keep the
previous night's anonymized data.

`backup_prod_manual` (`action=backup_prod`) runs steps 1-4, with the same alerts and cleanup.

#### Alerts

Every job in the workflow posts to `#acf-head-start-alerts` when it fails, with the job name, a job link, and a workflow
link. Cancelling a single job does not send this alert, but the clear job below still runs and posts what it did.

#### Cleanup when restoring or processing fails

If `restore_prod_to_temp` or `process_temp_db` fails or is cancelled, a `clear ttahub-process (...)` job runs
`automation/db-backup/scripts/db_clear.sh`, which drops and recreates the `ttahub-process` database (it refuses any other
service) and prints `Verification counts: tables=0 rows=0` to the job output. It posts to `#acf-head-start-alerts` when it
clears the database, and alerts again if it cannot. The clear job does not run if the whole workflow is cancelled.

Cancelling a CircleCI job does not stop the cloud.gov task it started, so before clearing, the clear job terminates any
restore or processing task (matched by name pattern, so every retry attempt is included) that is still pending, running
or cancelling, and waits for it to end. The drop uses `WITH (FORCE)`, so a client that reconnects in the meantime cannot
block it. Likewise, when a task outlives its job's
timeout, `cf_lambda.sh` terminates it by its task ID before failing the job.

#### Database state after each failure

| Failed job | `ttahub-process` after cleanup | Lower environments | Operator action |
|------------|--------------------------------|--------------------|-----------------|
| `backup_prod_db` | Previous night's anonymized data | Unchanged | Rerun the workflow once the cause is fixed |
| `restore_prod_to_temp` | Empty (cleared) | Unchanged | Fix the cause, rerun |
| `process_temp_db` | Empty (cleared) | Unchanged | Fix the cause, rerun |
| `backup_temp_db` | Anonymized data | Unchanged | Rerun, or let the next night's run replace it |
| `restore (<env>)` | Anonymized data | That environment may be empty, partially restored, or not migrated | Rerun the restore for that environment (below) |
| `clear ttahub-process (...)` | **May hold unanonymized production data** | Unchanged | Clear it manually (below) today |

#### Operator actions

- **Rerun the refresh:** trigger a pipeline on `main` with `action=backup_prod`, then `action=restore_db` with
  `target_env` for each lower environment, or wait for the next night's run. Avoid 04:00 UTC: the jobs share a lock.
- **Restore one lower environment:** trigger `action=restore_db` with `target_env`. It restores the latest `processed`
  backup and does not touch production.
- **Clear `ttahub-process` manually** if the clear job failed or the whole workflow was cancelled: rerun the failed
  `clear ttahub-process (...)` job from the CircleCI UI, or connect with `cf connect-to-service tta-smarthub-prod ttahub-process`
  in the prod space, switch to the `postgres` database (`\c postgres`), and run the same terminate, `DROP DATABASE`, and
  `CREATE DATABASE` statements as `db_clear.sh`.
- **Verify a cleared or processed database with counts only.** Use the counts in the job output
  (`Verification counts: ...` or `verifyProcessedData counts: ...`), or run count queries such as
  `SELECT COUNT(*) FROM information_schema.tables WHERE table_schema NOT IN ('pg_catalog', 'information_schema');`.
  Never record row values or personal data in tickets or Slack.

### Running a db refresh manually

While process does run every night automatically, it can also be run on-demand via CircleCI or by executing the script directly.

The script can be run using the following:

```
yarn cli:process-data
```

The transformed database can then be restored in the non-production environments.
For details on how to perform a backup and restore, there is information on the cloud.gov site:

<https://cloud.gov/docs/management/database-backup-restore/>

## Using Maintenance Mode

if you need to put the application into maintenance mode, you can run the maintenance script located at `bin/maintenance`.

This script requires Cloud Foundry CLI v8 or later. See [Download and install cf][cf-install].

The script takes two flags

- \-m | \-\-maintenance\-mode controls whether the script takes the app into maintenance mode or out of it.
  - Options are "on" or "off
- \-e | \-\-environment controls which environment you are targeting.
  - Options are "dev", "staging", and "prod"

Ex.

```
# Puts the dev environment into maintenance mode
./bin/maintenance -e dev -m on
```

If you are not logged into the cf cli, it will ask you for an sso temporary password. You can get a temporary password at <https://login.fr.cloud.gov/passcode>. The application will stay in maintenance mode even through deploys of the application. You need to explicitly run `./bin/maintenance -e ${env} -m off` to turn off maintenance mode.

## Creating a new environment

```
cf login -a api.fr.cloud.gov --sso
cf create-service aws-rds [size] [name] // ex micro-psql, ttahub-dev-green
cf create-service aws-elasticache-redis [size] [name] // ex redis-dev ttahub-redis-dev-green
cf create-service s3 [size] [name] // ex basic ttahub-document-upload-dev-green
```

Update the contentSecurityPolicy in app.js with the new full hostname.
Contact cloud.gov to allow the new routing

If you need to bind an identity provider:

```
# a provider can be reused within the same space
 cf create-service cloud-gov-identity-provider oauth-client oauth-provider-dev

 # create a service key for each env
 cf create-service-key \
     oauth-provider-dev \
     oauth-key-dev-green \
     -c '{
         "redirect_uri": [
             "https://tta-smarthub-dev-green.app.cloud.gov/authenticated",
             "https://tta-smarthub-dev-green.app.cloud.gov/logout"
         ]
     }'

 # retrieve created id & secret
 cf service-key oauth-provider-dev oauth-key-dev-green

```

## Shared Services

In order to access a service from multiple 'spaces', run the following command:
`cf share-service SERVICE-INSTANCE -s OTHER-SPACE`

Currently, database restore is done by sharing lower-env db access into the prod environment, where the s3 db backups are located.
An automated script will run in that environment and run updates and migrations on the lower-env databases.

<!-- Links -->

[cloudgov-deployer]: https://cloud.gov/docs/services/cloud-gov-service-account/
[cf-install]: https://docs.cloudfoundry.org/cf-cli/install-go-cli.html
[cf-run-task]: https://docs.cloudfoundry.org/devguide/using-tasks.html#run-tasks-v7
[cf-service-connect]: https://github.com/cloud-gov/cf-service-connect

## Creating and Applying a Deploy Key

In order for CircleCi to correctly pull the latest code from Github, we need to create and apply a SSH token to both Github and CircleCi.  This has already been done for existing environments but documented here for future reference

The following links outline the steps to take:
<https://circleci.com/docs/github-integration/#create-a-github-deploy-key>
<https://docs.github.com/en/authentication/connecting-to-github-with-ssh/generating-a-new-ssh-key-and-adding-it-to-the-ssh-agent>

Steps to create and apply deploy token:

1. Open the Git Bash CMD window
2. Enter the following command with your github (admin) e-mail: ssh-keygen -t rsa -b 4096 -C "<your_email@example.com>"
3. When prompted to enter a file name leave blank and press ENTER
4. When prompted to enter a PASSPHRASE leave blank and press ENTER (twice)
5. Search for the file created with the name "id_rsa"
6. Notice that two files have been created private and public in the .ssh folder
7. Open the public file and copy the entire contents of the file
8. In Github to the TTAHUB project and click 'Settings' in the top right corner
9. Under 'Security' click 'Deploy Keys' then 'Add deploy Key'
10. Give the key a name 'TTAHUB' and paste the private key contents, CHECK 'Allow write access' then click 'Add Key'
11. Open the private key file that was created and copy the entire contents of the file
12. Go to CircleCi and open the 'Head-Start-TTADP' project
13. Click 'Project settings' in the top right corner
14. Click 'SSH keys' and scroll down to the section 'Additional SSH Keys'
15. Click 'Add SSH Key', in 'Hostname' enter github.com then paste the contents of the private file in 'Private Key' section
16. Click 'Add SSH Key'

## Removing, creating and binding a service from the command line

In the past, we've needed to destroy and recreate particular services (for example, redis). This can be done through the Cloud.gov UI, through the Terraform architecture, and through the cloud foundry command line interface. The following are instructions for using the cloud foundry CLI (`cf`) for this.

- Login and target the environment you wish to make changes to. (`cf login --sso`).
- You can use `cf services` to list your services
- Remember that you can use `cf help COMMAND` to get the documentation for a particular command

To delete and recreate a service (this should not be done lightly, as it is a destructive action)

1 Unbind a service:
`cf us APP_NAME SERVICE`
ex:
`cf us tta-smarthub-staging ttahub-redis-staging`

2 Delete a service:
`cf ds SERVICE`
ex:
`cf ds ttahub-redis-staging`

3 Create a service:
`cf cs SERVICE_TYPE SERVICE_LABEL SERVICE`
ex:
`cf cs aws-elasticache-redis redis-dev ttahub-redis-staging`

4 Bind a service:
`cf bs APP_NAME SERVICE`
ex:
`cf bs ttahub-smarthub-staging ttahub-redis-staging`

1. Trigger a redeploy through the Circle CI UI (rather than restaging)

2. Finally, you may need to reconfigure the network policies to allow the app to connect to the virus scanning api. Check your network policies with:
   `cf network-policies`
   If you see nothing there, you'll need to add an appropriate policy.
   `cf add-network-policy tta-smarthub-APP_NAME clamav-api-ttahub-APP_NAME --protocol tcp --port 9443`
   ex:
   `cf add-network-policy tta-smarthub-dev clamav-api-ttahub-dev --protocol tcp --port 9443`
   You may need to connect across spaces (for example, our clamav-api-ttahub-dev app is shared by all of our ephemeral environments). If so, use the -s flag.
   ex:
   `cf add-network-policy tta-smarthub-staging -s ttahub-dev clamav-api-ttahub-dev --protocol tcp --port 9443`

## Terraform

The persistent AWS infrastructure is deployed as Cloud.gov assets via Terraform. For a description of persistent infrastructure and how it differs from ephemeral infrastructure see the root README.md.

These docs are verbose because this is technology with which developers will rarely interact. I suggest you settle in for a nice long read with your favorite drink of choice.

### Set up

**Install Terraform**

- On MacOS: `brew install terraform`
- On other platforms: [Download and install terraform][tf]

**Use githook for formatting**

Terraform has a specific whitespace formatting style that is difficult to maintain. Terraform includes a formatting command, `terraform fmt`, to help developers maintain the correct style. This repository contains a pre-commit hook that runs `terraform fmt` on all staged files so you don't have to remember to run this command.

If you are not using your own custom pre-commit hooks:

```bash
# start from repo root directory

# make the pre-commit file executable
chmod 755 .githooks/pre-commit

# change your default hooks directory to `.githooks`.
git config core.hooksPath .githooks
```

If you are already using git hooks, add the `.githooks/pre-commit` contents to your hooks directory or current pre-commit hook. Remember to make the file executable.

**Install Cloud Foundry CLI v8 or later**

- On MacOS: `brew install cloudfoundry/tap/cf-cli@8`
- On other platforms: [Download and install cf][cf-install]. Be sure to get version 8 or later.

**Add target environment credentials**

We are using Terraform to create Cloud Foundry resources in a Cloud.gov account. Creating infrastructure on the Cloud.gov platform requires a Cloud.gov service account username and password. These keys are specific to each cloud.gov organization/space, i.e. each deployment environment, and can be generated by developers who have proper Cloud.gov permissions at any time.

Follow the steps below to generate a new set of credentials. If you need more information, check out the [service account docs][cloudgov-deployer].

```bash
# login
cf login -a api.fr.cloud.gov --sso
# follow temporary authorization code prompts
# select org "hhs-acf-ohs-tta", and the space (env) within which you want to build infrastructure
# dev = ttahub-dev
# staging = ttahub-staging
# prod = ttahub-prod

# create a service instance that can provision service accounts
# the value for < YOUR-NAME > can be any version of your name, it isn't significant
cf create-service cloud-gov-service-account space-deployer < YOUR-NAME >

# bind a service key to the service instance
cf create-service-key < YOUR-NAME > space-deployer-key

# return a username/password pair for the service instance
cf service-key < YOUR-NAME > space-deployer-key
```

Add the username and password output from the last command to a `secrets.auto.tfvars` file in each environment directory. Terraform automatically loads this variable definition file. You can also provide variable values via environment variables. For more on this, check out [terraform variable definitions][tf-vars].

For example, your `terraform/dev/secrets.auto.tfvars` file should look something like this:

```
cf_user = "some-dev-user"
cf_password = "some-dev-password"
```

Additionally, for environments other than dev and production, we need to grant the space deployer
credentials access to the dev space to enable setting up network policies to the dev ClamAV server.

```
# Grant some-dev-user from previous step SpaceDeveloper access to ttahub-dev
cf set-space-role <some-dev-user from previous step> hhs-acf-ohs-tta ttahub-dev SpaceDeveloper
```

**Create S3 bucket credentials**

We are using an S3 bucket created by Cloud Foundry in Cloud.gov as our remote backend for Terraform. The backend maintains the "state" of Terraform and makes it possible for multiple developers to implement changes in a linear fashion.

Follow these directions to create a new service account and generate credentials. If you need more information check out the [services docs][cloudgov-service-keys].

```bash
# login
cf login -a api.fr.cloud.gov --sso
# follow temporary authorization code prompts
# select org "hhs-acf-ohs-tta", space "infrastructure-config"

# create a service instance
# the value for < YOUR-NAME > can be any version of your name
# it can be the same or different from the name you used for environment credentials in the previous step
cf create-service-key ohs-ttahub-iac-state < YOUR-NAME >

# return a username/password pair for the service instance
cf service-key ohs-ttahub-iac-state < YOUR-NAME >
```

These credentials are for an S3 bucket that is used for holding the state of the dev, staging, and prod terraform environments; you only need to create one set of these `ohs-ttahub-iac-state` S3 bucket credentials. If you're already using AWS CLI you may simply add your newly generated `access_key_id`, `secret_access_key` values to `~/.aws/credentials`, and your `region` value to `~/.aws/config`. If this is your first time using AWS CLI [install the tool][aws-install] and then follow the [Quick Configuration with aws configure guide][aws-config].

Your `~/.aws/credentials` file should look something like this:

```
[default]
aws_access_key_id = foo
aws_secret_access_key = bar
```

Your `~/.aws/config` file should look something like this:

```
[default]
region = us-gov-west-1
```

### Workflow

_Tip: You run terraform files from the directory in which they are stored. For example, to instantiate a database described in `terraform/dev/main.tf` you would run all the commands below from `terraform/dev`._

**Initialize your working directory**

The first time you are working in a new environment, for example, after cloning this repository, you will need to initialize a working directory containing Terraform configuration files using the `init` command. It is safe to run this command multiple times.

```bash
terraform init
```

**Check that your state is clean**

Terraform configuration files committed to the `main` branch should describe the infrastructure that is currently in use. This is described as a "clean state". Use the `plan` command to display a list of infrastructure that Terraform will need to update, delete or create to match what is in your local Terraform configuration files.

- If state is clean, `plan` will not display any changes.
- If state is not clean and you are working on a feature branch try merging in the main branch; your local terraform files might be behind the current/applied state. If `plan` still shows an unclean state, reach out to your fellow developers for clarification and advice on how to proceed. It is very likely that changes were accidentally applied and a developer is currently working on a fix.

```bash
terraform plan
```

**Make changes and get feedback**

Make any needed changes to your local Terraform configuration files. Open a PR for those changes. In your PR include the output from `terraform plan` so reviewers can see what resources will be updated, created and destroyed.

**Merge and apply changes immediately**

_Tip: Before you merge your PR ensure you have enough time to sit and work through any unexpected problems that could arise. Database changes can take upwards of ten minutes to apply._

Merge your PR into `main` and then **immediately** apply your changes. Always merge and apply in one sitting.

```bash
terraform apply
```

**Bind the infrastructure to the application**

Cloud Foundry/cloud.gov requires managed services to be bound to the application instance. In this repo, those bindings are declared in the [`services:` block of `manifest.yml`](../../manifest.yml), which is the source of truth for the current set of services bound during deployment. The `((env))` value comes from the environment-specific files under [deployment_config/](../../deployment_config/). If you add another managed service, add it to the manifest `services:` list so it is bound during deployment. See the [cloud.gov documentation][cloudgov-bind] for more direction on this.

[cloudgov-bind]: https://cloud.gov/docs/getting-started/your-first-deploy/#bind-a-service
