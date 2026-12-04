# Notes on what AI got wrong

- Started as a native Swift app before the ask changed to Mac and Windows. Switched to Electron so there's one codebase.
- The speech bubble's float-up animation used a hardcoded 90-tick lifetime, so short bubbles (the heart lasts 45 ticks) jumped straight to the top. Fixed by storing each bubble's starting lifetime.
