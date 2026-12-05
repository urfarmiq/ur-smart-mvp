# Satellite analysis access model

## Public digital access

Direct Sentinel-2 field analysis, index statistics, and per-pixel imagery are free for authenticated owners of saved fields. There is no per-field payment activation, quote, or manual approval gate for these digital tools.

The Worker verifies the live Supabase session, field ownership, and saved boundary before contacting Copernicus. Browser-supplied flags, headers, hostnames, or account state cannot bypass these checks. Copernicus coverage, cloud-free observations, provider quotas, and service availability still apply; free access does not promise daily new imagery or a field diagnosis.

The public status endpoint reports `paid_service=false` and `free_launch=true` for compatibility with existing clients. The value is now a free-access status, not a temporary launch-only entitlement. The Worker does not query the per-field satellite payment RPC for direct statistics or imagery.

## Free field and research services

New comprehensive field reports, periodic monitoring and research orders are free. New orders are approved automatically after the server verifies account ownership and the selected field. Field boundaries, report due dates, report quotas, consent, data-source checks and research result validation remain enforced. Historical paid orders retain their original payment data and review workflow; no old rows are rewritten.

The historical `satellite_access_orders` records, owner/MFA-admin RLS, quote acceptance, payment verification, and expiry logic are retained for audit/history and possible future product decisions. They do not gate direct digital satellite analysis in this release.

The free-service migrations are additive: they add explicit `is_free` flags and limited read grants without deleting or rewriting existing farms, fields, reports, accounts or historical payment records.

## Limits and safety

Free access does not mean unlimited satellite processing. Existing Copernicus quotas and data availability still govern requests. Authentication, live field ownership, and boundary checks remain mandatory. Historical reports and user data are retained. Sentinel-2 indices are remote-sensing indicators, not laboratory measurements or confirmed diagnoses.
