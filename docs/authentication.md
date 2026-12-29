# Prelude setup

Prelude owns credentials and sessions; this application owns authorization.
Everything below must be configured before the API will run.

### 1. Create the application and get the keys

From the Prelude dashboard, note the **application ID** and create a
**Management API key**. Put both in `.env`:

```dotenv
PRELUDE_APP_ID=your-app-id
PRELUDE_API_KEY=sk_live_...
```

The app ID names the application to the Management API, and — until a custom
domain is registered in the next step — determines both the JWKS URL
(`https://<app_id>.session.prelude.dev/.well-known/jwks.json`) and the expected
token issuer, so it must match exactly. The API fetches the key set at startup,
which means a wrong value fails immediately rather than at the first login.

**The API key is server-side only.** It can create and delete users; it must
never reach a browser.

### 2. Add a custom session domain — required in production

Prelude Auth authenticates with cookies, and by default it serves them from
`<app_id>.session.prelude.dev` — a third party to this site, which every modern
browser is entitled to block. A subdomain of the site itself is first-party, so
the cookies survive. Register it on the application:

```bash
curl -X POST "https://api.prelude.dev/v2/session/apps/${PRELUDE_APP_ID}/domains" \
  -H "Authorization: Bearer ${PRELUDE_API_KEY}" \
  -H "Content-Type: application/json" \
  -d '{"domain":"auth.songfolio.live"}'
```

The response carries the domain's `id` (`dom_…`) and the `cname_record` to point
at. Add that CNAME at the DNS provider — **unproxied**: behind Cloudflare's proxy
the record's target is hidden and TLS is terminated there, so Prelude can neither
validate the record nor issue a certificate. Then ask it to check:

```bash
curl -X POST "https://api.prelude.dev/v2/session/apps/${PRELUDE_APP_ID}/domains/${DOMAIN_ID}/validate" \
  -H "Authorization: Bearer ${PRELUDE_API_KEY}"
```

`status: active` means the certificate is issued and the host is serving;
`GET .../domains/${DOMAIN_ID}` re-reads it. Both stacks then have to agree on
that host, which is what the one setting is for:

```dotenv
PRELUDE_SESSION_DOMAIN=auth.songfolio.live
```

The API derives the JWKS URL and the expected `iss` from it; the frontend build
derives the SDK's domain from the same value. That sharing is load-bearing,
because **Prelude's issuer is per-host** — the custom domain's
`/.well-known/oauth-authorization-server` advertises the custom domain, and the
default host advertises the default. Point the two halves at different hosts and
every token is rejected as *"Access token is invalid or has expired"*. Leaving
the setting blank puts both back on the default host, which is how local
development runs: `localhost` cannot be a subdomain of the deployed site anyway.

Both hosts serve the same key set, so switching invalidates nothing signed
earlier. It does sign everyone out — the refresh cookie is `__Host-`-prefixed and
therefore host-scoped, so the browser will not send the old host's copy to the
new one.

If sign-in fails after the switch with that same message, the issuer did not
follow the host after all: set `PRELUDE_ISSUER=<app_id>.session.prelude.dev`,
which is a RUN_TIME value and so one env flip rather than a rebuild.

### 3. Enable password login

Every field is required — the API rejects a partial body.

```bash
curl -X POST "https://api.prelude.dev/v2/session/apps/${PRELUDE_APP_ID}/config/login/password" \
  -H "Authorization: Bearer ${PRELUDE_API_KEY}" \
  -H "Content-Type: application/json" \
  -d '{
    "hash_method": "argon2id",
    "enabled": true,
    "rate_limit_login_ip":         { "ttl": 3600, "limit": 10 },
    "rate_limit_login_identifier": { "ttl": 3600, "limit": 10 },
    "password_compliancy": {
      "min_length": 8, "max_length": 128,
      "uppercase": 0, "lowercase": 0, "numbers": 0, "symbols": 0
    }
  }'
```

The compliancy numbers are minimum counts of each character class; zero means
"not required". Tighten them here and the sign-up form picks the new rules up
automatically — it asks Prelude to validate and shows whatever it returns.

The composition rules live here and are deliberately **not** duplicated in this
codebase: a second copy would drift and start rejecting passwords Prelude would
accept. The sign-up form asks Prelude to validate as you type, and surfaces its
messages verbatim.

### 4. Add the `email` custom claim — required

```bash
curl -X POST "https://api.prelude.dev/v2/session/apps/${PRELUDE_APP_ID}/config/claims" \
  -H "Authorization: Bearer ${PRELUDE_API_KEY}" \
  -H "Content-Type: application/json" \
  -d '{
    "mapping": {
      "user_id": { "$input": "user_id", "$type": "uuid" },
      "email":   { "$input": "emails",  "$type": "string" }
    }
  }'
```

Two things about the resulting token are worth knowing, because both are easy to
get wrong and fail in ways that look like an expired session:

- **`sub`, not `user_id`, is the join key.** `sub` is the `usr_...` identifier
  the Management API returns when creating a user, and is what
  `users.prelude_user_id` stores. The `user_id` claim resolves to Prelude's
  separate internal UUID for the same account.
- **The token's `iss` is the bare host** (`<app_id>.session.prelude.dev`) while
  the OAuth metadata advertises it with an `https://` scheme. The verifier
  compares hosts and accepts either.

The `emails` input resolves to the user's **verified** email identifiers. Access
tokens carry no email unless you map one. The API needs it for two things:

- **Just-in-time provisioning** — a valid token for an account this database
  has never seen (created in the Prelude dashboard, or lost to a restore from
  an older backup) creates the local record on first request instead of
  returning a confusing 403.
- **Admin bootstrap** — matching `ADMIN_EMAILS`.

Without the claim, existing users still work, but a first-time sign-in fails
with `Account cannot be provisioned`.

### 5. Enable email verification — required for sign-up

New accounts must confirm their address before the API will do anything for
them. Prelude proves the address with a **step-up challenge**: it emails a
six-digit code, checks the code itself, and signs the granted scope into the
access token. Two things have to exist on the application.

A step-up configuration declaring the scope, in `direct` mode so Prelude runs
the challenge without calling back into anything of ours:

```bash
curl -X POST "https://api.prelude.dev/v2/session/apps/${PRELUDE_APP_ID}/config/stepup" \
  -H "Authorization: Bearer ${PRELUDE_API_KEY}" \
  -H "Content-Type: application/json" \
  -d '{
    "step_keys": [],
    "allowed_scopes": [{
      "scope": "email:verify",
      "mode": "direct",
      "direct": {
        "identifier_types": ["email_address"],
        "status": "review",
        "granted_for": 600,
        "grant_mode": "session-bound",
        "steps": [{ "order": 1, "key": "verify_email", "expiration_duration": 600 }]
      }
    }]
  }'
```

The scope name appears in three places that must agree: this configuration,
`EMAIL_VERIFY_SCOPE` in `web/src/auth/AuthProvider.tsx`, and `EmailVerifyScope`
in `backend/internal/api/auth.go`.

`grant_mode: session-bound` is deliberate. A `single-use` grant rides on exactly
one token, and the client refreshes between completing the challenge and telling
the API about it — which would drop the proof on the floor. Session-bound keeps
it for `granted_for` seconds, so any token minted in that window still carries
it.

**Not** an OTP *login* configuration. `POST /v2/session/apps/{id}/config/login/otp`
would also send codes, but it does so by enabling passwordless sign-in for every
account: anyone able to read a mailbox could then take over the account it
belongs to, without the password. Verification must not buy that. The step-up
route sends the same code and grants only the one scope.

Password reset is the one flow that does need such a configuration, because it
has to mail a visitor who cannot sign in at all — see step 6. Verification still
does not use it, and the two must not be merged: this one grants a scope to a
session that already exists, that one produces the session.

The `verify_email` step needs a way to deliver mail, so an application that has
never sent anything may need Verify provisioned or funded on the Prelude
account. A failure shows up as a non-2xx on `POST /v1/session/otp`, after
`POST /v1/session/stepup/request` has already answered 200.

### 6. Enable password writes — required for "Forgot your password?" and for changing a password

Prelude opens step-up challenges only on sessions that already exist, and somebody
who has forgotten their password has none. The reset therefore mails a code
through an **OTP login configuration**, signs the visitor in with it, and only
then steps up for `prld:pwd:write` — Prelude's own scope for writing a password,
which it consumes as the password is written.

```bash
curl -X POST "https://api.prelude.dev/v2/session/apps/${APP_ID}/config/login/otp" \
  -H "Authorization: Bearer ${PRELUDE_API_KEY}" \
  -H 'Content-Type: application/json' \
  -d '{
    "config_type": "otp",
    "channel_type": "email",
    "is_default": false,
    "code_size": 6
  }'
```

`is_default: false` is deliberate: it keeps an emailed code from being offered as
an ordinary way to sign in. The reset names this configuration explicitly, so put
the `lcfg_...` the call returns in `.env` —

```dotenv
PRELUDE_OTP_LOGIN_CONFIG_ID=lcfg_...
```

— which `make web` and `scripts/deploy-do.sh` map to
`NEXT_PUBLIC_PRELUDE_OTP_LOGIN_CONFIG_ID`. The deploy refuses to run without it; a dev
server started without it shows "Password reset is not configured for this
deployment." on the first screen rather than failing as though Prelude were down.

Then add `prld:pwd:write` to the step-up configuration from step 5. **`PUT`, not
`POST`** — the create call answers `409 step_up_config_already_exists`, and the
body replaces the whole configuration, so it has to carry the `email:verify`
entry as well or sign-up verification stops working:

```bash
curl -X PUT "https://api.prelude.dev/v2/session/apps/${APP_ID}/config/stepup" \
  -H "Authorization: Bearer ${PRELUDE_API_KEY}" \
  -H 'Content-Type: application/json' \
  -d '{
    "jwks_url": "",
    "step_keys": [],
    "allowed_scopes": [
      { "scope": "email:verify", "...": "exactly as in step 5" },
      {
        "scope": "prld:pwd:write",
        "mode": "direct",
        "direct": {
          "identifier_types": ["email_address"],
          "status": "review",
          "grant_mode": "session-bound",
          "granted_for": 300,
          "steps": [{ "order": 1, "key": "verify_email", "expiration_duration": 600 }]
        }
      }
    ]
  }'
```

`status: review` makes Prelude email a code before it grants the scope, and this
entry's policy is shared by every flow that writes a password: there is one
step-up configuration, one entry per scope, and `requestStepUp` names a scope and
nothing else. So the strictest flow decides it, and that is the signed-in "change
password" screen: it has nothing to offer but the session that asked,
which is exactly what a stolen session is, so a code is the only proof available
to it. `continue` would grant the scope to any live session and reduce that
screen to decoration.

The reset pays for that with a second code — one to sign in, one to permit the
write, proving the same mailbox seconds apart. Both statuses are handled by the
client, so this entry can be flipped back to `continue` with no deploy and no
window where reset is broken: the reset then asks for one code again, and the
change-password screen refuses itself and says why. `granted_for` is the window
the password form has to be finished in — a slower visitor is refused with
nothing wrong with the password they chose, which the screens name as a case of
its own — and `expiration_duration` is how long the emailed code lasts.

Nothing else has to be configured for **`/change-password`**, the screen a
signed-in visitor reaches from their profile. It runs this same step-up, so the
code it emails is the whole of its proof: a "current password" field would be
checked by nothing (the browser cannot verify one, and the step-up has no step
that does), which is why the screen does not ask for one.

Neither flow touches this API: the codes and the new password all go from the
browser to Prelude, and the backend only ever answers `GET /me`.

### 7. Bootstrap an admin

```dotenv
ADMIN_EMAILS=you@example.com
```

The first account matching one of these gets the `admin` role. **Nothing else
can create the first admin** — roles are only changeable by an admin, so
without this entry nobody can ever be promoted.

This applies at provisioning time only: adding an email here later does not
promote an account that already exists. Promote it from **Admin → Users**, or
in SQL:

```sql
UPDATE users SET role = 'admin' WHERE email = 'you@example.com';
```
