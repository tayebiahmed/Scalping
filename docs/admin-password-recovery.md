# ScalpingDZ administrator password recovery

The application creates the `cryptoscanner_password_reset_tokens` table automatically during the existing platform-store initialization. No existing platform-state row or administrator account is dropped or reset.

Configure these environment variables in the hosting provider (never commit credentials):

- `RESEND_API_KEY`: a newly rotated Resend API key.
- `AUTH_EMAIL_FROM`: a sender address verified in Resend, for example `ScalpingDZ <no-reply@your-verified-domain.example>` (never a free `@gmail.com` domain; if a consumer webmail domain is configured, the server falls back to `ScalpingDZ <onboarding@resend.dev>` which delivers only to your Resend account email).
- `APP_BASE_URL`: the public HTTPS origin of this deployment, for example `https://scalping.enzonic.dev` (optional if proxy headers preserve the host, recommended to set explicitly).
- `ADMIN_SYNC_PASSWORD`: optional one-time flag (`true`) to force `ADMIN_PASSWORD` from environment variables to overwrite an existing logged-in admin password on boot; remove after signing in.

Recovery links are random, stored only as SHA-256 hashes, expire after 20 minutes, and can be used once. A successful reset changes the administrator password and revokes every active session and outstanding reset link for that administrator. The request endpoint returns the same public response whether or not the supplied email belongs to an administrator.

After configuring the variables, restart/redeploy the application and test delivery using the administrator email. Resend's sender-domain verification and account restrictions still apply. Do not paste API keys into source control, chat, logs, or client-side code.
