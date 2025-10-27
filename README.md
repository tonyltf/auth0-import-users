# Steps to execute

1. ensure `.env` is set correctly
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

6. Add metadata
```shell
jq 'map(. +{app_metadata: {analyse_access: true}, email_verified: true})' *.valid.json > output.json  
```

7. Create import job

```shell
deno --allow-env --allow-net --env import_users.ts --file output.json
```

8. Check import job and fix duplicated users

```shell
deno --allow-env --allow-net --env check_import_job.ts --job-id <job_id>
```

9. Export from Analyse DB exclude all emails already import

You can get list of email address by:
```shell
jq 'map(.name)' output.json > email.json
```

```sql
SELECT 
	'auth0|' || cast (u.id as text) as id,
	coalesce(p.nickname, '') as nickname,
	coalesce(p.fullname, '') as name,
	u.email,
	true as email_verified,
	u.created_at,
	u.updated_at,
	cast ('{"analyse_access": true}' as jsonb) as app_metadata
FROM users u
JOIN profiles p ON u.profile_id = p.id
AND email NOT IN (...)
```

10. Repeat step 7 & 8 with the DB export result

