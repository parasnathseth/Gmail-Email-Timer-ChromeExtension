# Gmail Email Timer ⏱️

* An extension that adds a timer to your Gmail email drafts and roasts you if you take too long! ⌛
* **[Get it on the Chrome Web Store](https://chromewebstore.google.com/detail/gmail-email-timer/lmghcoogakahhopibeogejnepdlfngei)**

## What It Does

- This extension adds a timer to every new email draft you compose in Gmail.
- If you take very long, it roasts you to keep you on your toes! 😄
- This is a fun, light-hearted extension, not meant to shame anyone. Use it to improve your email habits, or just for laughs!

## What's Going to be Added

- More analytics and trends:
    - Average drafting time per recipient
    - Writing speed (time per word) for sent emails
    - How many times you've been roasted since installation 🔥

---

## Screenshots

*The timer starts as soon as you open a new draft:*
![Screenshot of a timer above a new draft email, on Gmail](screenshots/newTimer.png)

*Take too long, and the roasts begin...*
![Screenshot of a timer and a roast above draft email, on Gmail](screenshots/roast1.png)

*You get a fresh roast every 2 minutes...until you send or discard*
![Screenshot showing a timer and a roast above a minimized draft email, on Gmail](screenshots/roast2.png)

---

## Features

* **Automatic Timer:** Starts a timer the moment you open a new message, reply or forward.
* **Your Own Target:** Set how long an email should take. The timer shows it (e.g. `1:23 / 3:00`) and turns red when you go over.
* **Random Roasts:** Go over your target and a random, humorous "roast" pops up, with a fresh one every few minutes. Prefer no jokes? Choose "just turn the timer red" or "do nothing" in settings.
* **Stats:** Click the extension's icon to see your average time per draft against your target, a trend chart for the last month, 3 months, 6 months or year, and how much time you've spent writing today, this week and overall.
* **Auto-Stop:** The timer stops and cleans up automatically when you send, discard or close the email.

---

## Known Limitations

This extension has a few key limitations:

* **DOM Dependence:** The extension is highly dependent on Gmail's specific HTML structure and CSS selectors. If Google updates its UI, this extension may break until it's manually updated to find the new selectors.
* **No Per-Draft Persistence:** It cannot currently track a single, persistent timer for each specific draft. If you close a draft (saving it for later) and go back to re-open it, the timer will reset to 0:00.

---

### For Local Development

If you want to load the extension from this source code:

1.  Download or clone this repository to your local machine.
2.  Open Google Chrome and navigate to `chrome://extensions`.
3.  Enable **"Developer mode"** (using the toggle in the top right).
4.  Click the **"Load unpacked"** button.
5.  Select the folder where you saved this project.
6.  Open (or refresh) Gmail, and you should see the timer when you click "Compose"!

You only need to load it once: Chrome reads the files straight from this folder.

#### Auto-reload while developing

Needs [Node.js](https://nodejs.org) 20 or later. In this folder, run:

```bash
npm run dev
```

Leave it running, then switch to (or refresh) your Gmail tab once so the extension connects. After that, every time you save a file the extension reloads itself and your Gmail tabs refresh, so there's no need to click reload on `chrome://extensions`. A Gmail tab with a draft open waits until you close the draft before refreshing.

If you just added the extension or changed `manifest.json`, click reload on `chrome://extensions` once first.

The reload code lives in `dev/`. It only runs while `npm run dev` is running and the extension is loaded unpacked, so people who load the extension from this repo without running it don't get it. It's never included in the store zip.

#### Publishing to the Chrome Web Store

```bash
npm run package
```

This creates `dist/gmail-email-timer-<version>.zip` without the dev reload code. Bump `version` in `manifest.json` first, then upload the zip in the Chrome Web Store developer dashboard.
