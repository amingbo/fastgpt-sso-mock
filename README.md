# fastgpt-sso-mock

Lightweight mock SSO service implementing the FastGPT Pro external user system HTTP protocol for QA and customer-environment simulation.

## Implemented Endpoints

- `GET /health` / `GET /test`: health probe
- `GET /login/oauth/config`: returns `{ success: true, provider }`
- `GET /login/oauth/getAuthURL?redirect_uri=...`: returns `{ success: true, message: "", authURL }`
- `GET /mock-login?redirect_uri=...`: simulated enterprise SSO login page
- `POST /mock-login/submit`: issues a one-time code and redirects to `${redirect_uri}?code=...`
- `GET /login/oauth/getUserInfo?code=...`: validates and consumes the one-time code, returning `{ success: true, username, memberName, avatar, contact }`

## Environment Variables

| Variable | Default | Description |
|---|---|---|
| `PORT` | `3000` | Listen port |
| `PUBLIC_BASE_URL` | auto from `X-Forwarded-*` / `Host` | External HTTPS origin used in `authURL` (required when FastGPT Pro calls this service over internal cluster DNS) |
| `SSO_PROVIDER_NAME` | `mock-sso` | Provider name returned by `/login/oauth/config` |
| `DEFAULT_SSO_USERNAME` | `mock_sso_user` | Pre-filled username on `/mock-login` (and used when `AUTO_CALLBACK=true`) |
| `DEFAULT_SSO_MEMBER_NAME` | `""` | Optional display name |
| `AUTO_CALLBACK` | `false` | When `true`, `/login/oauth/getAuthURL` skips the login page and redirects straight back with a code |
| `CODE_TTL_MS` | `300000` | One-time code expiration in ms |

## Connecting to FastGPT Pro

1. Set `EXTERNAL_USER_SYSTEM_BASE_URL` on `fastgpt-admin` (`fastgpt-pro`) to this service URL.
2. In FastGPT Admin System Settings → Auth → SSO, toggle `autoLogin` and `disablePasswordForSsoUsers` as needed.
