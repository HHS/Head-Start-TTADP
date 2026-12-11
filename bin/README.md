# S3 Backup Retrieval Tool - latest_backup.sh

Retrieve database backups from a Cloud Foundry S3 service instance.

## Features

- Download and verify backups (.zip and .zenc) by default
- Generate presigned URLs (1-hour expiration)
- List backups with metadata (format, size, age, checksum presence)
- Delete backup files from S3
- Deletes the service key it creates when it exits, including on errors and Ctrl-C
- Deletes this service's script keys older than one day on every run

## Service keys

Each run creates a cloud.gov service key named `<service>-key-<cf user>-<YYYYMMDD>`. The key holds AWS credentials that can read and delete every backup in the bucket, from any machine, and it does not expire. The script deletes the key when it exits, so no credentials are left behind.

Two cases keep the key:
- `--generate-urls`: presigned URLs stop working once the key that signed them is deleted, so the key is kept until a later run removes it.
- `--keep-key`: keeps the key on purpose, for example to run several commands in a row.

Kept keys are deleted by the next run once they are more than one day old. Keys with other names are never touched.

## Prerequisites

**Required tools:**
- Cloud Foundry CLI ≥ 8.0.0
- AWS CLI
- jq (JSON parser)
- curl or wget
- uuidgen, unzip, openssl

**Authentication:**
```bash
cf login -a api.fr.cloud.gov --sso
cf target -s ttahub-prod
```

## Usage

```bash
./latest_backup.sh [OPTIONS]
```

### Options

| Flag | Description | Default |
|------|-------------|---------|
| `-l, --list-backup-files` | List all backups | - |
| `-d, --download-and-verify` | Download and verify (optional; default behavior) | Default |
| `-g, --generate-urls` | Output presigned URLs | - |
| `-e, --erase-file <file>` | Delete file from S3 | - |
| `-f, --specific-file <file>` | Target specific file | Latest |
| `-k, --delete-keys` | Only remove script keys older than one day | - |
| `--keep-key` | Keep this run's service key | - |
| `-a, --allow-deletion` | Delete this run's service key on exit | Default |
| `-n, --service-name <name>` | CF S3 service instance | `ttahub-db-backups` |
| `-s, --s3-folder <path>` | S3 folder path | `production` |
| `-h, --help` | Show usage | - |

## Examples

**Download and verify the latest backup (default):**
```bash
./latest_backup.sh
```

**Download and verify a specific backup:**
```bash
./latest_backup.sh --specific-file backup-2024-01-15.zenc
```


**Get presigned download URLs for the latest backup:**
```bash
./latest_backup.sh --generate-urls
# Outputs 4 URLs: backup file, password, MD5, SHA-256
# Keeps the service key so the URLs work for their 1 hour lifetime
```

**List all available backups:**
```bash
./latest_backup.sh --list-backup-files
# Shows: name, format, checksums, size, age
```

**Delete old backup file:**
```bash
./latest_backup.sh --erase-file old-backup.zip
# Removes: .zip, .pwd, .md5, .sha256
```

**Cleanup old service keys (older than 1 day):**
```bash
./latest_backup.sh --delete-keys
```
