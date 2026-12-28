# Manage guest access

The tracker has a public HTTPS address and a private library. Each approved guest can use their email and a password you provision in Auth0. They need no Cloudflare account or server login. This guide uses Auth0 as an OpenID Connect (OIDC) provider. The Worker never handles passwords. Cloudflare Access issues the assertion that CasaOS already verifies.

## 1. Prepare the existing Access application

In Cloudflare Zero Trust, open **Access controls → Applications**. Identify the application protecting the production tracker Worker on **All traffic**. Record its audience (AUD), policies, login methods and your team domain privately. Keep an administrator session open while testing in a separate browser.

Edit this application in place to preserve its audience. Leave the VPC service, tunnel, PostgreSQL credentials and API verification unchanged. If a policy is shared with other applications, create a tracker-specific policy instead of editing the shared policy.

## 2. Configure Auth0

1. In the Auth0 dashboard create a **Regular Web Application** for the tracker. Cloudflare is the confidential client. In **Allowed Callback URLs** enter only `https://TEAM.cloudflareaccess.com/cdn-cgi/access/callback`, replacing TEAM with your actual Cloudflare Zero Trust team name. Save.
2. Under **Authentication → Database**, use a dedicated database connection for this application. Turn on **Disable Sign Ups**. In the application's **Connections**, enable only that connection. Enable MFA for the accounts where possible.
3. Under **User Management → Users → Create User**, add yourself and a test guest to that connection with separate email addresses and unique random initial passwords. Use verified addresses controlled by the account holders. Use a private password manager for handoff or have each person use **Forgot password** to set their own password after configuring email delivery. Never share your administrator login.
4. Open `https://YOUR_AUTH0_DOMAIN/.well-known/openid-configuration` using the domain shown in the Auth0 application. Keep the application's Client Secret in the provider dashboards only.

## 3. Connect Cloudflare to Auth0

In **Zero Trust → Integrations → Identity providers**, choose **Add new** and select **OpenID Connect**. Give it a recognizable name such as **Tracker accounts**. Copy the following values directly between dashboards.

| Cloudflare field | Source |
| --- | --- |
| App ID | Auth0 application Client ID |
| Client secret | Auth0 application Client Secret |
| Auth URL | Discovery document `authorization_endpoint` |
| Token URL | Discovery document `token_endpoint` |
| Certificate URL | Discovery document `jwks_uri` |

Use the standard `email` claim, request `openid`, `email` and `profile` scopes and enable PKCE. Save and choose **Test** next to the provider. Confirm it returns the email of the test account. The certificate URL is a public key endpoint. You do not need a client certificate.

## 4. Restrict the tracker

1. Return to the tracker application. Under **Login methods** turn off **Accept all available identity providers** and choose **Tracker accounts**. Keep your previous method during testing only if you need it for recovery.
2. Attach a dedicated **Allow** policy. Use **Include → Emails** for your own address and each guest, plus **Require → Login Methods** for the new provider. Use a session duration appropriate for shared devices, for example eight hours. Keep **Bypass** and **Everyone** off. Review every attached policy because another Allow policy can independently grant access.
3. Test your own Auth0 account before removing your previous administrator access path. Once successful, remove overlapping policies from this application and leave only the intended provider. If desired, enable instant authentication to skip the provider picker when there is only one method.
4. In a private window, sign in as the test guest. Verify the [session](https://uzi-tracker.nmajjiga.workers.dev/api/session) and [catalog](https://uzi-tracker.nmajjiga.workers.dev/api/songs). Confirm an Auth0 user outside the email list is denied. Check that signed-out requests redirect with `npm run check:live`. This automated check cannot verify successful guest login.

If Access accepts the user but the API returns 403, compare the original AUD, team issuer and email claim with the API configuration. Check any server-side email restrictions. Keep assertion validation enabled. To recover, restore the original login method and policy on the same application.

## Add or revoke a guest

- **Add** an account in Auth0 and add the same email to the tracker Allow policy. Share only the site URL and that person's account setup instructions.
- **Remove** the email from the policy, block the account in Auth0 and revoke the user's active sessions in Cloudflare Zero Trust. Test in a fresh browser.
- **Sign out** uses Cloudflare's logout endpoint and can end other Access sessions on the same team. The identity provider may still have a session. On shared devices also sign out of Auth0 or close the private browsing session.

For a passwordless alternative, enable Cloudflare One-time PIN and use the same email allowlist with the matching login method requirement. Cloudflare emails each guest a code. Avoid enabling both methods if you intend to enforce Auth0 MFA.

## Check for secrets before publishing

With Gitleaks installed, run these from the repository root after building. The project config extends the default rules with a database credential check. Keep reports private and use redaction.

```sh
gitleaks git --redact=100 --log-opts="--all --full-history -m" .
gitleaks git --staged --redact=100 .
gitleaks dir --redact=100 dist/site
```

Never commit provider secrets, signing keys, tokens, passwords or the generated Wrangler configuration. A clean scan cannot rule out every credential. Revoke exposed credentials at the provider.

## References

[Cloudflare OIDC](https://developers.cloudflare.com/cloudflare-one/integrations/identity-providers/generic-oidc/) · [Worker protection](https://developers.cloudflare.com/workers/configuration/cloudflare-access/) · [Session management](https://developers.cloudflare.com/cloudflare-one/access-controls/access-settings/session-management/) · [Auth0 users](https://auth0.com/docs/manage-users/user-accounts/create-users) · [Disable registration](https://support.auth0.com/center/s/article/Disable-Signups-at-Connection-Level) · [Email PIN](https://developers.cloudflare.com/cloudflare-one/integrations/identity-providers/one-time-pin/)
