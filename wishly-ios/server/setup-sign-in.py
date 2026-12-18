"""Turns on Google and/or Apple sign-in for Wishly's users (Identity Platform
tenant wishly-fe3oi), from a KEY=VALUE secrets file. Uses your gcloud login.
  python3 -I server/setup-sign-in.py ../.secrets
Google: GOOGLE_CLIENT_ID, GOOGLE_CLIENT_SECRET (a Web OAuth client in project
  hypergro-deployment-vibes, with redirect URIs https://app.trywishly.co/__/auth/handler
  and https://trywishly-app.web.app/__/auth/handler).
Apple: APPLE_SERVICES_ID, APPLE_TEAM_ID, APPLE_KEY_ID, APPLE_PRIVATE_KEY_FILE (path to
  the .p8 "Sign in with Apple" key), optional APPLE_BUNDLE_ID (com.hypergro.wishly).
Prints which providers are on; then build the app with
WISHLY_AUTH_PROVIDERS=google,apple so the buttons show."""
import json, os, re, subprocess, sys, urllib.request

PROJECT, TENANT = 'hypergro-deployment-vibes', 'wishly-fe3oi'
BASE = f'https://identitytoolkit.googleapis.com/v2/projects/{PROJECT}/tenants/{TENANT}/defaultSupportedIdpConfigs'

vals = {}
for line in open(sys.argv[1]):
    m = re.match(r'\s*([A-Za-z_][A-Za-z0-9_]*)\s*=\s*(.*?)\s*$', line)
    if m: vals[m.group(1)] = m.group(2).strip().strip('"').strip("'")
token = subprocess.run(['gcloud', 'auth', 'print-access-token'], capture_output=True, text=True, check=True).stdout.strip()

def call(method, url, body=None):
    req = urllib.request.Request(url, method=method, data=json.dumps(body).encode() if body is not None else None,
        headers={'Authorization': f'Bearer {token}', 'x-goog-user-project': PROJECT, 'content-type': 'application/json'})
    try:
        with urllib.request.urlopen(req) as r: return r.status, json.loads(r.read() or b'{}')
    except urllib.error.HTTPError as e: return e.code, json.loads(e.read() or b'{}')

def upsert(idp, body, mask):
    status, _ = call('GET', f'{BASE}/{idp}')
    if status == 200:
        status, res = call('PATCH', f'{BASE}/{idp}?updateMask={mask}', body)
    else:
        status, res = call('POST', f'{BASE}?idpId={idp}', body)
    print(idp, 'on' if status == 200 and res.get('enabled') else f'FAILED {status} {res.get("error", {}).get("message", "")}')

if vals.get('GOOGLE_CLIENT_ID') and vals.get('GOOGLE_CLIENT_SECRET'):
    upsert('google.com', {'enabled': True, 'clientId': vals['GOOGLE_CLIENT_ID'], 'clientSecret': vals['GOOGLE_CLIENT_SECRET']}, 'enabled,clientId,clientSecret')
else:
    print('google.com: GOOGLE_CLIENT_ID / GOOGLE_CLIENT_SECRET not in the file, skipped')

if all(vals.get(k) for k in ['APPLE_SERVICES_ID', 'APPLE_TEAM_ID', 'APPLE_KEY_ID', 'APPLE_PRIVATE_KEY_FILE']):
    key = open(os.path.expanduser(vals['APPLE_PRIVATE_KEY_FILE'])).read()
    upsert('apple.com', {'enabled': True, 'clientId': vals['APPLE_SERVICES_ID'], 'appleSignInConfig': {
        'bundleIds': [vals.get('APPLE_BUNDLE_ID', 'com.hypergro.wishly')],
        'codeFlowConfig': {'teamId': vals['APPLE_TEAM_ID'], 'keyId': vals['APPLE_KEY_ID'], 'privateKey': key}}},
        'enabled,clientId,appleSignInConfig')
else:
    print('apple.com: APPLE_SERVICES_ID / APPLE_TEAM_ID / APPLE_KEY_ID / APPLE_PRIVATE_KEY_FILE not all in the file, skipped')
