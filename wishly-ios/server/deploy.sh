#!/bin/sh
# Builds and deploys the Wishly API to Cloud Run. Run from wishly-ios/:
#   sh server/deploy.sh
# Scale to zero: no instances (and no cost) while nobody is using it; at most
# 10 instances, so a traffic spike can't run up a bill.
# Secrets come from Secret Manager; only the ones that have a value are
# attached (add one with: printf '%s' "$VALUE" | gcloud secrets versions add NAME --data-file=-).
set -e
cd "$(dirname "$0")/.."

PROJECT=hypergro-deployment-vibes
REGION=us-central1
SERVICE=wishly-api
IMAGE="$REGION-docker.pkg.dev/$PROJECT/wishly/api:$(date +%Y%m%d-%H%M%S)"

SECRETS=""
for S in GEMINI_API_KEY RAZORPAY_KEY_ID RAZORPAY_KEY_SECRET RAZORPAY_WEBHOOK_SECRET RAZORPAY_TEST_BUYERS SMTP_USER SMTP_PASS; do
  if gcloud secrets versions list "$S" --project "$PROJECT" --filter=state=ENABLED --limit=1 --format="value(name)" 2>/dev/null | grep -q .; then
    SECRETS="$SECRETS${SECRETS:+,}$S=$S:latest"
  else
    echo "Note: secret $S has no value yet; deploying without it."
  fi
done

gcloud builds submit --project "$PROJECT" --region "$REGION" --config server/cloudbuild.yaml --substitutions "_IMAGE=$IMAGE" .

gcloud run deploy "$SERVICE" --project "$PROJECT" --region "$REGION" --image "$IMAGE" \
  --service-account "wishly-api@$PROJECT.iam.gserviceaccount.com" \
  --allow-unauthenticated --ingress all \
  --min-instances 0 --max-instances 10 --concurrency 40 \
  --cpu 1 --memory 512Mi --cpu-throttling --cpu-boost --timeout 360 \
  --set-env-vars "WISHLY_BASE44_GIFT=https://wishly-61fd03a5.base44.app/api/apps/6ae33a4fc9fab5ae61fd03a5/functions/getGift" \
  ${SECRETS:+--set-secrets "$SECRETS"}
