#!/usr/bin/env bash
# Sets up the Google Cloud side of Waypoint. Run it in Google Cloud Shell (https://shell.cloud.google.com),
# which is already signed in as you:  bash google-setup.sh
# It creates (or reuses) a project, links billing, turns on the APIs, makes a map key that only works on the
# Waypoint site, and adds a small budget alert. It prints the two values to paste into Waypoint's Settings.
# Nothing here is secret: the map key is locked to the site, and an OAuth client ID is public by design.
set -euo pipefail

SITE="https://mckack.github.io"
LOCAL="http://127.0.0.1:8765"
NAME="Waypoint"

say() { printf '\n\033[1m%s\033[0m\n' "$*"; }

# 1. Project: reuse one named Waypoint, else create it
PROJECT="${PROJECT:-$(gcloud projects list --filter="name=$NAME" --format='value(projectId)' --limit=1)}"
if [ -z "$PROJECT" ]; then
  PROJECT="waypoint-$(date +%s | tail -c 7)"
  say "Creating project $PROJECT"
  gcloud projects create "$PROJECT" --name="$NAME"
fi
gcloud config set project "$PROJECT" >/dev/null
say "Using project $PROJECT"

# 2. Billing: needed for the Google map (it stays inside the free monthly amount for personal use)
BILLING="$(gcloud billing projects describe "$PROJECT" --format='value(billingAccountName)' 2>/dev/null | sed 's#billingAccounts/##')"
if [ -z "$BILLING" ]; then
  mapfile -t ACCOUNTS < <(gcloud billing accounts list --filter=open=true --format='value(name.basename())')
  if [ "${#ACCOUNTS[@]}" -eq 0 ]; then
    say "No billing account yet. Make one at https://console.cloud.google.com/billing/create, then run this again."
    say "(Sign-in, Drive, Calendar and Tasks work without billing; only the Google map needs it.)"
  else
    BILLING="${ACCOUNTS[0]}"
    if [ "${#ACCOUNTS[@]}" -gt 1 ]; then
      gcloud billing accounts list --filter=open=true
      read -r -p "Billing account ID to use [$BILLING]: " pick; BILLING="${pick:-$BILLING}"
    fi
    say "Linking billing account $BILLING"
    gcloud billing projects link "$PROJECT" --billing-account="$BILLING" >/dev/null
  fi
fi

# 3. APIs
say "Turning on the APIs"
APIS=(drive.googleapis.com calendar-json.googleapis.com tasks.googleapis.com apikeys.googleapis.com)
[ -n "$BILLING" ] && APIS+=(tile.googleapis.com billingbudgets.googleapis.com)
gcloud services enable "${APIS[@]}"

# 4. Map key, locked to the Waypoint site and to the Map Tiles API
KEY=""
if [ -n "$BILLING" ]; then
  KEYID="$(gcloud services api-keys list --filter="displayName='Waypoint map'" --format='value(name.basename())' --limit=1)"
  if [ -z "$KEYID" ]; then
    say "Creating the map key"
    gcloud services api-keys create --display-name="Waypoint map" \
      --allowed-referrers="$SITE/*,$LOCAL/*" --api-target=service=tile.googleapis.com >/dev/null
    KEYID="$(gcloud services api-keys list --filter="displayName='Waypoint map'" --format='value(name.basename())' --limit=1)"
  fi
  KEY="$(gcloud services api-keys get-key-string "$KEYID" --format='value(keyString)')"

  # 5. Budget alert (emails you; it doesn't stop usage)
  if ! gcloud billing budgets list --billing-account="$BILLING" --format='value(displayName)' 2>/dev/null | grep -qx "$NAME"; then
    say "Adding a 5 USD budget alert"
    gcloud billing budgets create --billing-account="$BILLING" --display-name="$NAME" \
      --budget-amount=5USD --filter-projects="projects/$PROJECT" \
      --threshold-rule=percent=0.2 --threshold-rule=percent=1.0 >/dev/null || echo "Budget alert skipped (add one in the console if you like)."
  fi
fi

NUM="$(gcloud projects describe "$PROJECT" --format='value(projectNumber)')"
say "Done with the automatic part."
cat <<EOF

Two short steps Google only allows in the console (about 2 minutes):

  1. Sign-in screen: https://console.cloud.google.com/auth/overview/create?project=$PROJECT
     App name Waypoint, your email, Audience: External. Then under Audience, add yourself as a test user:
     https://console.cloud.google.com/auth/audience?project=$PROJECT

  2. Sign-in client: https://console.cloud.google.com/auth/clients/create?project=$PROJECT
     Type: Web application. Authorised JavaScript origins: $SITE and $LOCAL
     Copy the client ID it shows (ends in .apps.googleusercontent.com).

Then in Waypoint, Settings → Google: paste the client ID, and the map key below if you want the Google map.

  Project:  $PROJECT ($NUM)
  Map key:  ${KEY:-"(none: link a billing account and run this again)"}

Optional cap: limit map tiles per day at
  https://console.cloud.google.com/apis/api/tile.googleapis.com/quotas?project=$PROJECT
EOF
