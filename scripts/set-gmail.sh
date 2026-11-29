#!/bin/bash
# One-time: connect the Gmail account the app sends from and reads replies in.
# Asks for the App Password with hidden input and stores it only in Vercel's encrypted env vars.
# Make an App Password at https://myaccount.google.com/apppasswords (needs 2-Step Verification).
set -euo pipefail
cd "$(dirname "$0")/.."

read -rp "Gmail address the app should send from: " GMAIL_USER
printf "App Password (16 letters, hidden): "
IFS= read -rs GMAIL_APP_PASSWORD
echo
GMAIL_APP_PASSWORD="$(printf '%s' "$GMAIL_APP_PASSWORD" | tr -d '[:space:]')"
if [ ${#GMAIL_APP_PASSWORD} -ne 16 ]; then echo "That doesn't look like a 16-letter App Password. Nothing saved."; exit 1; fi

for ENV in production; do
  vercel env rm GMAIL_USER "$ENV" -y >/dev/null 2>&1 || true
  vercel env rm GMAIL_APP_PASSWORD "$ENV" -y >/dev/null 2>&1 || true
  printf '%s' "$GMAIL_USER" | vercel env add GMAIL_USER "$ENV" >/dev/null
  printf '%s' "$GMAIL_APP_PASSWORD" | vercel env add GMAIL_APP_PASSWORD "$ENV" --sensitive >/dev/null
done
GMAIL_APP_PASSWORD=""
echo "Saved to Vercel. Redeploying so the live app picks it up..."
vercel --prod --yes >/dev/null
echo "Done. Check https://glowleaf-outreach-six.vercel.app/api/health -> email_transport should be \"gmail\"."
