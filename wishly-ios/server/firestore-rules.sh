#!/bin/sh
# Publishes server/firestore.rules for the `wishly` Firestore database.
set -e
cd "$(dirname "$0")"
P=hypergro-deployment-vibes
T=$(gcloud auth print-access-token)
BODY=$(python3 -c "import json; print(json.dumps({'source': {'files': [{'name': 'firestore.rules', 'content': open('firestore.rules').read()}]}}))")
RULESET=$(curl -sf -X POST -H "Authorization: Bearer $T" -H "x-goog-user-project: $P" -H "content-type: application/json" \
  "https://firebaserules.googleapis.com/v1/projects/$P/rulesets" -d "$BODY" | python3 -c "import json,sys; print(json.load(sys.stdin)['name'])")
REL="projects/$P/releases/cloud.firestore/wishly"
if curl -sf -H "Authorization: Bearer $T" -H "x-goog-user-project: $P" "https://firebaserules.googleapis.com/v1/$REL" >/dev/null; then
  curl -sf -X PATCH -H "Authorization: Bearer $T" -H "x-goog-user-project: $P" -H "content-type: application/json" \
    "https://firebaserules.googleapis.com/v1/$REL" -d "{\"release\":{\"name\":\"$REL\",\"rulesetName\":\"$RULESET\"}}" >/dev/null
else
  curl -sf -X POST -H "Authorization: Bearer $T" -H "x-goog-user-project: $P" -H "content-type: application/json" \
    "https://firebaserules.googleapis.com/v1/projects/$P/releases" -d "{\"name\":\"$REL\",\"rulesetName\":\"$RULESET\"}" >/dev/null
fi
echo "Published $RULESET to $REL"
