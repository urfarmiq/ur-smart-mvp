# Satellite analysis access model

## Public digital access

Direct Sentinel-2 field analysis, index statistics, and per-pixel imagery are free for authenticated owners of saved fields. There is no per-field payment activation, quote, or manual approval gate for these digital tools.

The Worker verifies the live Supabase session, field ownership, and saved boundary before contacting Copernicus. Browser-supplied flags, headers, hostnames, or account state cannot bypass these checks. Copernicus coverage, cloud-free observations, provider quotas, and service availability still apply; free access does not promise daily new imagery or a field diagnosis.

The public status endpoint reports `paid_service=false` and `free_launch=true` for compatibility with existing clients. The value is now a free-access status, not a temporary launch-only entitlement. The Worker does not query the per-field satellite payment RPC for direct statistics or imagery.

## Services that remain request-based

Comprehensive field reports, periodic monitoring prepared by the UR team, and research support remain human-prepared services. Their scope, delivery time, and any agreed fee are handled separately with the user. Their existing orders, approval flow, and stored payment history are unchanged.

The historical `satellite_access_orders` records, owner/MFA-admin RLS, quote acceptance, payment verification, and expiry logic are retained for audit/history and possible future product decisions. They do not gate direct digital satellite analysis in this release.

No database migration, account change, or destructive data operation is required. No existing farm, field, report, or payment history is deleted.

## Limits and safety

Free access does not mean unlimited satellite processing. Existing Copernicus quotas and data availability still govern requests. Authentication, live field ownership, and boundary checks remain mandatory. Historical reports and user data are retained. Sentinel-2 indices are remote-sensing indicators, not laboratory measurements or confirmed diagnoses.
