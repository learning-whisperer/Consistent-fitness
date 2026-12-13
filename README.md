# Consistent

A five-minute morning bodyweight challenge with a coach who expects more.
Installable web app for Android (no build step, no app store).

- `index.html`, `css/style.css` — the shell and the look
- `js/data.js` — exercises, unlock order, surprise odds, the coach's personality and cached lines
- `js/engine.js` — scheduling, session modes, progression, streaks, milestones (no DOM)
- `js/coach.js` — live Claude coach with a cached fallback
- `js/music.js` — workout music, synthesized on the phone
- `fonts/` — Bricolage Grotesque and Fraunces, both SIL Open Font License
- `js/app.js` — screens and the session runner
- `sw.js` — offline support; network first, so pushed changes show up on the next open

Run locally: `python3 -m http.server` and open `http://localhost:8000`.
Preview another day: add `?date=2027-01-15` to the address.

All progress is stored on the phone (localStorage). Use Settings → Export backup.
