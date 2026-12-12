TODO (from Chrome Web Store reviews, Dec 2026):

- Settings page (Nick P, Jul 31 2026)
  - Let users set their target time per email
  - Let users choose when the first roast appears and how often roasts repeat (both are hard-coded in content.js: 3 min, then every 2 min)
  - Let users choose what happens past the target time (roasts, timer only, or nothing)
  - Show the current roast timing somewhere so users know when it starts

- Analytics (James Carroll, Dec 3 2026)
  - Graph of average time per email for each of the last 12 weeks (can use the dates already saved in timerSessions)
  - Average drafting time per recipient (needs recipients saved on Send; stores email addresses locally, so update the store privacy disclosure)
  - Time per word / WPM for sent emails (needs word count and sent/discarded/closed outcome saved with each session)

- Count how many times the user has been roasted (from the README's planned features)

Cleanup:
- Remove the stray `.000` line in observeForComposeWindows() in content.js
- Update the README's "What's Going to be Added" section: the average and total time popup already exists
