# Duff Gatherings

Party invitations for Joe & Lauren: one shared link per party where guests RSVP,
add friends, sign up to bring something, and see who's coming.

- **Guest page:** `/<event-slug>/` (e.g. `/nye-2026/`)
- **Host dashboard:** `/host/` (passphrase protected)
- **Hosting:** GitHub Pages (plain HTML/CSS/JS — no build step)
- **Data:** Supabase project `duff-gatherings` (free tier)

## Files

| Path | What it is |
|---|---|
| `assets/gatherings.css` | Shared look. Event pages override `--accent` etc. |
| `assets/config.js` | Supabase URL + publishable key (safe to be public) |
| `assets/api.js` | Tiny database client + helpers |
| `assets/guest.js` | Guest page: RSVP, add someone, what to bring, guest list |
| `assets/host.js` | Host dashboard |
| `assets/alerts.js`, `host/sw.js` | Phone alerts for hosts |
| `host/manifest.webmanifest` | Lets the dashboard install as an app |
| `nye-2026/index.html` | New Year's Eve 2026 page (copy, theme, details) |

## Set or change the host passphrase

In the Supabase dashboard → SQL Editor, run:

```sql
select set_admin_passphrase('your long passphrase here');
```

The website can't call this function — only the SQL editor can.

## Phone alerts

- **iPhone:** open `/host/` in Safari, tap Share, then **Add to Home Screen**. Open
  the new Gatherings app, sign in, and tap **Turn on alerts**. iPhones only
  allow alerts from the installed app.
- **Android:** open `/host/` in Chrome, sign in, tap **Turn on alerts**
  (and **Install app** if you'd like the icon).
- Guest RSVPs, changes, bring-list sign-ups and wall posts send an alert.
  Changes made from the dashboard are logged in Recent activity but don't.
- How it works: database triggers write to `activity` and call the Supabase
  Edge Function `push-alert`, which sends to every row in `push_subscriptions`.
  Its signing keys live in the private `push_config` table. If a phone stops
  getting alerts, look at `last_error` in `push_subscriptions`.

## Make a new party

1. Copy `nye-2026/` to a new folder, e.g. `fall-fest-2027/`.
2. Edit the copy: title, date, details cards, `data-event="fall-fest-2027"`,
   `data-countdown`, and the theme colors in the `<style>` block.
3. In the Supabase SQL Editor:
   ```sql
   insert into events(slug, title) values ('fall-fest-2027', 'Fall Fest 2027');
   ```
4. Add bring-list categories from the host dashboard.
5. Add a button for it on the root `index.html`, commit, and push.

## How privacy works

- Guests can read names, RSVP status, headcounts, and bring-list sign-ups.
- Private notes and edit tokens can't be read through the public key.
- Guests change data only through database functions. A guest can edit only the
  RSVPs and sign-ups made from their own phone, which holds a secret edit token.
- Host actions check the passphrase on the server on every call.
- Pages carry `noindex`, so search engines skip them.

## Notes

- Free Supabase projects pause after about a week with no visits. If the site
  says it can't load the guest list, open the Supabase dashboard and click
  **Restore**.
- To stop new RSVPs, untick **RSVPs open** on the host dashboard.
