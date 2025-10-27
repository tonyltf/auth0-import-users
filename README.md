# Requirementuth0 user migration script for EiQ Analyse

## Requirement

[Deno](https://docs.deno.com/runtime/getting_started/installation/) installed.

## Steps to execute

1. ensure `.env` is set correctly

- `FROM_AUTH0_TENANT`: Soruce tenant with users, append with `.uk` for our UK tenants. i.e. `eiq-analyse-dev-1.uk`
- `FROM_AUTH0_TOKEN`: Source tenant's management API access token, need a few scopes
- `AUTH0_TENANT`: Target tenant to import user, append with `.uk` for our UK tenants. i.e. `eiq-dev-1.uk`
- `AUTH0_TOKEN`: Target tenant's management API access token, need a few scopes
- `AUTH0_CONNECTION`: Target tenant's database connection ID


2. Create export job

```shell
deno --allow-env --allow-net --env export_users.ts
```

3. Download export file

```shell
deno --allow-env --env --allow-net check_export_job.ts --job-id <job_id>
```

4. Extract json file

```shell
gunzip export.*.json.gz
```

5. Convert JSON into correct format

```shell
deno run --allow-read --allow-write convert_json.ts --file <*.json>
```

6. Add metadata for Analyse access
```shell
jq 'map(. +{app_metadata: {analyse_access: true} })' *.valid.json > output.json  
```

7. Create import job

```shell
deno --allow-env --allow-net --env import_users.ts --file output.json
```

8. Check import job and fix duplicated users

```shell
deno --allow-env --allow-net --env check_import_job.ts --job-id <job_id>
```

