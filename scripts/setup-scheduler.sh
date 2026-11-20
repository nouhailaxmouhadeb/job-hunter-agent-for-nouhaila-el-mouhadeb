#!/usr/bin/env bash
set -euo pipefail
# Run only after deployment, Supabase setup, and the owner's first sign-in.
: "${GCP_PROJECT_ID:?Set GCP_PROJECT_ID to your billed Google Cloud project}"
: "${APP_URL:?Set APP_URL to the deployed HTTPS Vercel origin}"
SCHEDULER_REGION="${SCHEDULER_REGION:-europe-west1}"
SCHEDULER_JOB_NAME="${SCHEDULER_JOB_NAME:-nouhaila-job-search}"
SCHEDULER_SERVICE_ACCOUNT_NAME="${SCHEDULER_SERVICE_ACCOUNT_NAME:-job-hunter-scheduler}"
SCHEDULER_SERVICE_ACCOUNT_EMAIL="${SCHEDULER_SERVICE_ACCOUNT_NAME}@${GCP_PROJECT_ID}.iam.gserviceaccount.com"
SCHEDULER_ENDPOINT="${APP_URL%/}/api/search/scheduled"
command -v gcloud >/dev/null || { echo 'Install and authenticate the Google Cloud CLI first.' >&2; exit 1; }
case "$APP_URL" in https://*) ;; *) echo 'APP_URL must use HTTPS.' >&2; exit 1;; esac
gcloud services enable cloudscheduler.googleapis.com --project="$GCP_PROJECT_ID"
if ! gcloud iam service-accounts describe "$SCHEDULER_SERVICE_ACCOUNT_EMAIL" --project="$GCP_PROJECT_ID" >/dev/null 2>&1; then
  gcloud iam service-accounts create "$SCHEDULER_SERVICE_ACCOUNT_NAME" --display-name='Nouhaila job search scheduler' --project="$GCP_PROJECT_ID"
fi
# The authenticated gcloud caller needs iam.serviceAccounts.actAs on this identity.
# Cloud Scheduler's service agent normally receives its token-creation role automatically.
if gcloud scheduler jobs describe "$SCHEDULER_JOB_NAME" --location="$SCHEDULER_REGION" --project="$GCP_PROJECT_ID" >/dev/null 2>&1; then
  gcloud scheduler jobs update http "$SCHEDULER_JOB_NAME" --project="$GCP_PROJECT_ID" --location="$SCHEDULER_REGION" --schedule='0 8,12,16,20 * * *' --time-zone='Europe/Paris' --uri="$SCHEDULER_ENDPOINT" --http-method=POST --oidc-service-account-email="$SCHEDULER_SERVICE_ACCOUNT_EMAIL" --oidc-token-audience="$SCHEDULER_ENDPOINT" --attempt-deadline=300s --max-retry-attempts=2 --min-backoff=30s --max-backoff=120s --message-body='{}'
else
  gcloud scheduler jobs create http "$SCHEDULER_JOB_NAME" --project="$GCP_PROJECT_ID" --location="$SCHEDULER_REGION" --schedule='0 8,12,16,20 * * *' --time-zone='Europe/Paris' --uri="$SCHEDULER_ENDPOINT" --http-method=POST --oidc-service-account-email="$SCHEDULER_SERVICE_ACCOUNT_EMAIL" --oidc-token-audience="$SCHEDULER_ENDPOINT" --attempt-deadline=300s --max-retry-attempts=2 --min-backoff=30s --max-backoff=120s --message-body='{}'
fi
printf 'Set these Vercel server environment variables, then redeploy:\nSCHEDULER_AUDIENCE=%s\nSCHEDULER_SERVICE_ACCOUNT_EMAIL=%s\n' "$SCHEDULER_ENDPOINT" "$SCHEDULER_SERVICE_ACCOUNT_EMAIL"
printf 'Schedule created. Verify an actual completed run in the dashboard; this script does not prove provider connectivity.\n'
