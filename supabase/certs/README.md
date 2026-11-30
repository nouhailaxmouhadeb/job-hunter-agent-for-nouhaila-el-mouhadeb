# Supabase database certificate authority

The public `prod-ca-2021.crt` trust anchor is downloaded from Supabase’s [production certificate URL](https://supabase-downloads.s3-ap-southeast-1.amazonaws.com/prod/ssl/prod-ca-2021.crt). The URL is defined by the [official dashboard certificate configuration](https://github.com/supabase/supabase/blob/master/apps/studio/hooks/custom-content/custom-content.json), using the `prod` environment. Supabase’s [SSL enforcement guide](https://supabase.com/docs/guides/platform/ssl-enforcement) describes certificate and hostname verification.

Certificate SHA-256 fingerprint:

```text
80:70:25:AD:50:D4:ED:21:9D:2C:9C:7D:29:9C:00:4F:82:4E:B0:0C:F7:F6:5A:FE:F6:07:D0:7B:72:E6:CA:FA
```

Subject and issuer: **Supabase Root 2021 CA**. Validity: 28 April 2021 to 26 April 2031. Provenance and fingerprint checked on 30 November 2026.

The operator scheduler script loads this public CA and keeps certificate and hostname validation enabled. `SUPABASE_DB_CA_FILE` can select a replacement CA file supplied by the operator.
