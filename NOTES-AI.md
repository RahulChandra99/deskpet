# Notes on what AI got wrong

- Started as a native Swift app before the ask changed to Mac and Windows. Switched to Electron so there's one codebase.
- The speech bubble's float-up animation used a hardcoded 90-tick lifetime, so short bubbles (the heart lasts 45 ticks) jumped straight to the top. Fixed by storing each bubble's starting lifetime.
- Launching the app from Claude Code made macOS ask for mic access on behalf of the Claude app, not the cat, because macOS blames the process that started it. Launching through Electron.app with `open` (or a built DeskCat.app) fixes who gets asked.
- A scripted edit to `renderer.js` matched `cat.y = floorY();` in two places, and the script refused to run. Needed more surrounding text to pin down the right one.
- The mic's first buffers are digital silence (about -180 dB). The room-level tracker seeded itself from those and then crept up slowly, so for minutes every normal sound read as 50 to 100 dB above the room and the cat "listened" more than half the time. Caught by logging levels with `DESKCAT_DEBUG=1`. Fixed by skipping silent buffers and letting the level settle quickly for the first two seconds.
- Even after that, typing set off "listening". Now a sound has to stay above the threshold for about 130ms.
- Picking which monitor the cat is on by straight-line distance broke when the next screen's floor was higher. The cat's body was below that screen's bottom edge, so the old screen still looked closer and the cat never hopped up. Caught with the fake-screens mode, steering the cat over the boundary through Electron's remote debugger. Fixed by choosing the screen the cat is above first.
- The first version of "come back out when hiding is switched off" reused the run-to-you code, which ends by holding up a note. With no note waiting it showed an empty "done!" bubble. Caught while reading the code back, before it shipped. Now it only holds a note if there is one.
- Two finished chats showed as "+2 chats", which reads like two more on top of the one shown. Changed to "2 chats" after seeing it on screen.
- Tested the hook path without waiting for real Claude runs by posting fake hook JSON with curl and reading the cat's state through Electron's remote debugger.
- The first redraw had a body so long the cat looked like a dachshund. Rendered every animal and pose to one PNG before wiring anything up, saw it, and cut four pixels off the body.
- The Customise window was too short and cut off the Done button, and its `<title>` tag overrode the window title, so the pet's name didn't show in the title bar. Both caught from a screenshot.
- In development, "Open at login" registers bare Electron.app, not DeskCat, because macOS login items ignore launch arguments. Only a packaged DeskCat.app fixes it properly.
