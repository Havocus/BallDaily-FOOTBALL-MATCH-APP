<!--
  This is the README for the PUBLIC download repository, not for this one.
  It is kept here so there is always a copy under version control.
  Paste its contents (everything below this comment) into the public repo.
-->

# ⚽ BALL DAILY

**Live football scores from around the world — as a Windows app.**

Every match on one screen: the score, the running clock, who scored, every
booking, and the substitutions. Grouped by continent and competition, so you
read one region at a time. Click any match to open it up — possession, corners,
fouls, shots, and both line-ups with player photos.

---

# ⬇ DOWNLOAD THE APP

### [**Download BALL DAILY for Windows**](../../releases/latest/download/BallDaily-Setup.exe)

[![Download the app](https://img.shields.io/badge/DOWNLOAD%20THE%20APP-BALL%20DAILY%20for%20Windows-36e27e?style=for-the-badge&labelColor=05080a)](../../releases/latest/download/BallDaily-Setup.exe)

**119 MB · Windows 10 and 11 (64-bit) · No account, no sign-up**

---

## Installing it

1. Run the downloaded **BallDaily-Setup.exe**.
2. Windows will show a blue box: **"Windows protected your PC"**.
   Click **More info**, then **Run anyway**.
   *This appears because the app is not code-signed — a certificate costs
   hundreds of euros a year. The app is safe; it only talks to the football
   data service and nothing else.*
3. Choose where to install it, and click **Install**.
4. Open it from your **Desktop** or the **Start menu**.

Nothing else is needed. No Node, no npm, no terminal, no browser.

---

## First time you open it

BALL DAILY starts on a **simulated** feed. The clock runs and goals arrive, but
the matches are invented — the app tells you so on screen.

This is deliberate: live football data comes from a service that gives every
person their own free allowance, so the app cannot ship with one built in.

## Switching on real matches

1. Get a **free** key at **[dashboard.api-football.com](https://dashboard.api-football.com)**
   (an email address is all it takes).
2. In BALL DAILY, open the menu bar: **BallDaily → API key and settings…**
   A text file opens.
3. Paste your key after `API_FOOTBALL_KEY=`, with no quotes and no spaces:

   ```ini
   API_FOOTBALL_KEY=your_key_goes_here
   ```

4. Save the file and **restart** BALL DAILY.

That's it — the board fills with real matches.

> The free plan allows 100 requests a day, which the app spreads across 24
> hours by default. It never overspends: once the day's allowance is gone it
> keeps showing the last board it received rather than going blank. The
> settings file explains how to change the pace if you have a paid plan.

---

## What it does

- **Every live match worldwide**, grouped by continent, then country, then competition
- **A clock that keeps moving** between updates, including stoppage time
- **Goals, cards and substitutions** with the player's name, in the order they happened
- **Click a match** for possession, shots, corners, fouls, offsides, saves and expected goals
- **Line-ups** for both sides with formation, shirt numbers and player photos
- **Search and filter** by team, competition or country
- Scales from a full window down to a phone-width panel

---

## Questions

**Does it cost anything?** No. The app is free and the football data plan is free.

**Does it work on Mac or Linux?** Not yet — this build is Windows only.

**Where are my settings kept?** In `%APPDATA%\BALL DAILY\config.env`. They
survive upgrades, and uninstalling leaves them alone.

**How do I remove it?** Windows Settings → Apps → BALL DAILY → Uninstall.

---

© 2027 Konstantinos Dimitriadis. All rights reserved.

The application is free to download and use for personal purposes. The source
code is not published and is not licensed for reuse. Football data is supplied
by API-Football and is subject to its own terms.
