#!/usr/bin/env bash
set -euo pipefail
: "${GCP_PROJECT_ID:?Set your billed Google Cloud project}"
: "${APP_URL:?Set the deployed HTTPS Vercel origin}"
: "${ENQUEUER_SERVICE_ACCOUNT_EMAIL:?Set the service account used by the Vercel queue dispatcher}"
CLOUD_TASKS_LOCATION="${CLOUD_TASKS_LOCATION:-europe-west1}"
CLOUD_TASKS_QUEUE="${CLOUD_TASKS_QUEUE:-nouhaila-job-evaluations}"
TASKS_SERVICE_ACCOUNT_NAME="${TASKS_SERVICE_ACCOUNT_NAME:-job-hunter-tasks}"
TASKS_SERVICE_ACCOUNT_EMAIL="${TASKS_SERVICE_ACCOUNT_NAME}@${GCP_PROJECT_ID}.iam.gserviceaccount.com"
command -v gcloud >/dev/null || { echo 'Install and authenticate the Google Cloud CLI first.' >&2; exit 1; }
case "$APP_URL" in https://*) ;; *) echo 'APP_URL must use HTTPS.' >&2; exit 1;; esac
gcloud services enable cloudtasks.googleapis.com --project="$GCP_PROJECT_ID"
if ! gcloud iam service-accounts describe "$TASKS_SERVICE_ACCOUNT_EMAIL" --project="$GCP_PROJECT_ID" >/dev/null 2>&1; then
  gcloud iam service-accounts create "$TASKS_SERVICE_ACCOUNT_NAME" --display-name='Nouhaila evaluation task identity' --project="$GCP_PROJECT_ID"
fi
if gcloud tasks queues describe "$CLOUD_TASKS_QUEUE" --location="$CLOUD_TASKS_LOCATION" --project="$GCP_PROJECT_ID" >/dev/null 2>&1; then
  gcloud tasks queues update "$CLOUD_TASKS_QUEUE" --location="$CLOUD_TASKS_LOCATION" --project="$GCP_PROJECT_ID" --max-concurrent-dispatches=2 --max-dispatches-per-second=1 --max-attempts=5 --max-retry-duration=600s --min-backoff=15s --max-backoff=120s
else
  gcloud tasks queues create "$CLOUD_TASKS_QUEUE" --location="$CLOUD_TASKS_LOCATION" --project="$GCP_PROJECT_ID" --max-concurrent-dispatches=2 --max-dispatches-per-second=1 --max-attempts=5 --max-retry-duration=600s --min-backoff=15s --max-backoff=120s
fi
gcloud projects add-iam-policy-binding "$GCP_PROJECT_ID" --member="serviceAccount:$ENQUEUER_SERVICE_ACCOUNT_EMAIL" --role=roles/cloudtasks.enqueuer --condition=None >/dev/null
gcloud iam service-accounts add-iam-policy-binding "$TASKS_SERVICE_ACCOUNT_EMAIL" --member="serviceAccount:$ENQUEUER_SERVICE_ACCOUNT_EMAIL" --role=roles/iam.serviceAccountUser --project="$GCP_PROJECT_ID" >/dev/null
printf 'Set these Vercel server variables, then redeploy:\nGOOGLE_CLOUD_PROJECT=%s\nCLOUD_TASKS_LOCATION=%s\nCLOUD_TASKS_QUEUE=%s\nTASKS_SERVICE_ACCOUNT_EMAIL=%s\nTASKS_AUDIENCE=%s/api/search/evaluate\n' "$GCP_PROJECT_ID" "$CLOUD_TASKS_LOCATION" "$CLOUD_TASKS_QUEUE" "$TASKS_SERVICE_ACCOUNT_EMAIL" "${APP_URL%/}"
printf 'Provide GCP_SERVICE_ACCOUNT_JSON securely through Vercel secrets for the enqueuer identity. Never commit the credential or use a project-wide Owner key.\n'
