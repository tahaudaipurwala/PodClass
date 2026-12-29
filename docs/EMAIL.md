# Email: sign-up, sign-in and "Forgot password"

PodClass accounts have a username, an email address and a password. People sign in with the email **or** the username.
"Forgot password" sends a one-time link by email; the link works once and expires after an hour.

## Sign-up rules (all set in `backend\.env`)

| Setting | What it does |
|---|---|
| `PODCLASS_AUTH=required` | Every request needs a signed-in session. |
| `PODCLASS_OPEN_SIGNUP=1` | Anyone who can reach the server may create an account. Without it only the first account can. |
| `PODCLASS_INVITE_CODE=...` | Optional. If set, it is also required to sign up. Leave it out for a fully open sign-up. |
| `PODCLASS_MAX_USERS=50` | Optional. Stops new sign-ups at that many accounts, so strangers cannot use up your AI keys' free quota. |
| `PODCLASS_PUBLIC_URL=https://podclass-app.netlify.app` | The address in the reset link. |
| `PODCLASS_COOKIE_SECURE=1` | Set when the site is served over HTTPS. |

## Sending the reset email (free, Brevo)

1. Make a free account at brevo.com (300 emails a day on the free plan).
2. Brevo, **Senders, domains & dedicated IPs, Senders**: add your own email address as a sender and click the link Brevo mails you.
3. Brevo, **SMTP & API, API keys**: create a key.
4. Put these in `backend\.env` (never in chat, never in Git):
   ```
   BREVO_API_KEY=your-key
   PODCLASS_MAIL_FROM=the-sender-address-you-verified@example.com
   ```
5. Restart the server. Its window says `Email: password-reset links are sent through Brevo from ...`.

Without these two lines the server still works: the reset link is **printed in the server window** instead, and you can pass it on by hand.

## What it does not do (yet)

* The email address is not verified when someone signs up (no "confirm your email" step). Someone could type another person's address; that person would then receive reset emails for it.
* People who made an account before this version have no email, so they cannot use "Forgot password". They can still sign in with their username.
* Not tried against a real Brevo account by the author: the request format is tested against a fake, and Brevo's own checks (sender approval, account review) are on their side.
* A reset ends every other signed-in device of that person.
