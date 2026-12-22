# Sharing a lesson

Open a finished lesson and press **Make a read-only link**. Anyone who has the link can read and hear that one lesson, without an account. **Stop sharing** kills the link at once; a new link is a different one.

- The link holds a random 128-bit token. Treat it like a password: whoever receives it can pass it on.
- The public page shows the title, level, text and audio of each part. It shows no ids, no voice settings, no errors, no notes, no review cards, no podcasts.
- The audio is served through the token, so the normal audio address stays behind sign-in.
- Links are kept in `shares.json` in the data folder (owner-only permissions on systems that have them).
- Search engines are told not to index the page (`X-Robots-Tag: noindex`), and the page sends no referrer.
- Not covered: a link opened on someone else's device is only as private as that device; there is no expiry date or view counter.
