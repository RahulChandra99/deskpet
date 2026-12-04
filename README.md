# DeskPet

A pet that lives on your desktop: Mochi the puppy by default, or a cat, bunny or fox. It wanders anywhere on your screens, naps, stretches, bats at things and chases your mouse pointer. Turn on Bring a second pet and Biscuit the cat joins, and now and then the two go and play together. Click one to pat it. Drag it somewhere and it stays there. Start typing and it sits down at its own little keyboard and types along with you. It also runs a focus timer, naps in a basket on your breaks and keeps a streak. It runs on macOS and Windows from one Electron codebase.

![Mochi and Biscuit looking sad while their health drops](docs/screenshot.png)

The idea came from a reel of a desktop cat that stops you doomscrolling. Here it works like a Tamagotchi. Doomscrolling makes your pets ill, and staying off it brings them back. Typing along, the focus timer, eyes that follow the pointer and daydreaming came from two paid desktop cats, LittleOne and MokaTaps. I took the ideas, not their art or code. Everything here is drawn and written from scratch.

## Run it

```bash
npm install
npm start
```

Look for the cat's face in the menu bar (Mac) or system tray (Windows).

## Build the app

`npm start` is fine for hacking on it, but Open at login and the mic prompt only behave properly in a real app.

```bash
npm run pack:mac
```

That makes `dist/mac-arm64/DeskPet.app`. Drag it into Applications. `npm run dist:mac` makes a .dmg instead.

macOS remembers permissions (mic, Accessibility, controlling your browser) against the app's signature. An ad hoc signature changes with every build, so every rebuild used to mean granting all three again. `scripts/sign-mac.sh` signs with a self-signed certificate called "DeskPet Local" if your keychain has one, so the identity stays the same between builds. To make one, create a self-signed certificate with code signing as its extended key usage (Keychain Access > Certificate Assistant > Create a Certificate, type Code Signing) and name it DeskPet Local. The first build asks for your login password; pick Always Allow. Without the certificate it falls back to ad hoc.

For Windows, run `npm run dist:win` on a Windows machine to get an installer. I haven't tested the Windows build yet.

## Make it yours

Pick **Customise...** in the menu. With two pets there's a tab for each. There are four animals (puppy, cat, bunny and fox), each with its own ears, tail, face and voice. A puppy barks, a cat meows, a bunny boops and a fox yips. There are 13 coats, including patterned ones (tuxedo, Siamese points, two tabbies, calico and tortoiseshell). There's one slot each for the head (bow, flower, beanie, party hat, crown), the face (glasses, shades) and the neck (collar, scarf, bandana), in five colours, plus a name. Changes show up on your desktop as you make them, and the menu bar icon is your first pet's face.

All the art is drawn in code in `src/art.js`, with canvas ellipses, curves and gradients and no image files. Each pose (walk, run, sit, play, sleep, lie, jump, stretch, held, and the front-facing desk pose) is a set of positions for the body, head, legs and tail. The head draws its own ears, face and accessory, so a new animal is mostly a new head and tail.

## Menu

Every feature has its own switch in the menu, and these all start on:

- Tell me when Claude is done
- Type along with me
- Key sounds
- Eyes follow the mouse
- Focus timer
- Doomscroll health
- Close doomscroll tabs
- Wander anywhere (off keeps them walking along the bottom of the screen)
- Chase the mouse
- Walk across all screens
- Sounds
- Listen to mic

Bring a second pet starts off. Under those is Hide until Claude needs me, which only works while Claude notifications are on. The menu also shows your pets' health, and has the focus controls, Take a nap, Call them here, Lock in place (Cmd+Option+L, or Ctrl+Alt+L on Windows, lets every click pass straight through), Size, Opacity, Green screen (a solid green box behind the pet, for keying it out in OBS), Open at login and Quit. Your choices are saved between launches.

Adding a feature means adding one line to `FEATURES` at the top of `src/main.js`, then checking `settings.<key>` wherever the feature runs.

## Types along with you

Start typing anywhere and your pet stops what it's doing, turns to face you and sits behind a tiny keyboard and mouse. Each key you press, its paw presses the same spot, left hand for the left half and right hand for the right, thumbs taking turns on the space bar. That key lights up in your accent colour. Use the mouse and its right paw moves over to its own mouse, and the wheel flicks when you scroll. Eight seconds after you stop it gets up again. Key sounds adds a soft click per key.

It uses a global keyboard and mouse hook ([uiohook-napi](https://github.com/SnosMe/uiohook-napi), prebuilt for Mac and Windows). On a Mac that needs DeskPet ticked under System Settings > Privacy & Security > Accessibility. DeskPet asks on first launch and starts typing along as soon as you allow it.

What it does with your keys is the part to be careful about, so `src/input.js` is short. A key code goes in, a position on a 12-column grid comes out, and the code is dropped. Only that position, never a key name, goes to the pet window. Nothing is stored or logged, and the debug log only says whether the hook started.

## Eyes, daydreams and naps

The pets' eyes follow your mouse pointer, and go big and round when it gets close. Leave the computer alone for a minute and a sitting pet sits up and stares into the distance with a thought cloud. After two minutes away it falls asleep wherever it is, and stays asleep until you touch the keyboard or mouse, when it wakes up with a stretch. Coloured eyes (black, tuxedo, Siamese, tortie) get proper pupils.

## Focus timer and stats

Pick **Start focus** in the menu. Your pet shows a little clock over its head, and on a Mac the time left sits next to the menu bar icon. Doomscrolling during focus drains health twice as fast, and the pet comes over and says so. When it's done you get a chime and a notification, and the pet curls up in a basket for your break, suggesting things to do with it ("drink some water", "look out a window"). Type during the break and it'll remind you it's break time. After the break it stretches and asks if you're ready to go again.

Focus and break lengths are in **Focus settings**. **Stats...** shows your streak (days in a row you hit your daily focus goal), today's focus and doomscrolling minutes, and the last seven days as bars against your goal. Only per-day minute totals are kept, for about two months.

`DESKPET_FAST_FOCUS=1 npm start` makes a minute last one second and starts a focus session right away, so a whole cycle takes half a minute.

## Doomscroll health

Every 5 seconds DeskPet checks which app is in front. If it's a browser, it asks the browser for the current tab's address. Instagram, TikTok, X, Reddit, Facebook, Threads and YouTube Shorts count as doomscrolling. Ordinary YouTube doesn't.

While you're on one of those (and actually at the computer, so a tab left open doesn't count), health drops from full to empty in about 10 minutes. Off them, it climbs back over about 50 minutes. The pets come and sit next to your pointer looking sad, with a health bar over their heads and the odd "please stop..." and a whimper. Close the tab and they hop and give you a heart. Health also changes how they behave the rest of the time:

- Above 70% they're happy, play a lot and the puppy wags with its tongue out
- Under 40% their ears droop, they walk slower and sleep more
- Under 15% they look poorly, with a green tinge and a sweat drop, and mostly lie down

If you keep going for about 8 seconds (or at all during a focus session), your first pet says "enough!", winds up and reaches out a paw to close the tab for you. Right before closing, it checks the front tab again and only closes it if it's still a feed, so switching tabs at the last second is safe. Turn this off with **Close doomscroll tabs** and the pets only lose health. On Windows it presses Ctrl+W in the browser when the window title still looks like a feed (untested).

On a Mac, the first time it checks each browser, macOS asks whether DeskPet may control it. That's how it reads the tab address, and the address never leaves your computer. It works with Safari, Chrome, Arc, Brave, Edge, Vivaldi and Opera. Firefox can't be asked for its URL, so it isn't covered. On Windows it reads the front window's title instead, which is untested.

`DESKPET_FAKE_DOOM=1 npm start` pretends you're always doomscrolling, for testing.

## Every monitor

The pets wander across all your screens, and on a Mac they show on every Space and over full-screen apps. With Wander anywhere off they stay on the bottom edge. At the edge of one screen they carry on to the next, and if that screen's floor is higher or lower they hop up or drop down.

`DESKPET_FAKE_SCREENS=1 npm start` splits a single screen into two with different floors, so you can test this without a second monitor.

## Tells you when Claude Code is done

When a Claude Code session finishes, or stops to ask for permission, your first pet comes and tells you. If it's hidden it pops in from the edge of the screen your mouse is on, and if it's asleep it wakes up. Then it runs over to your pointer and sits there with a bubble that says "done!" (or "psst!" when Claude needs you) and the project name. It calls out a few times if you ignore it. Click it and the Claude app comes forward, and it goes back to what it was doing.

Turn on **Hide until Claude needs me** in the tray menu and the pets stay out of sight the rest of the time.

It works through Claude Code hooks. The app listens on `127.0.0.1:47321` (this computer only), and two hooks in `~/.claude/settings.json` send it each event:

```json
"hooks": {
  "Stop": [
    { "hooks": [{ "type": "command", "async": true, "timeout": 5,
      "command": "curl -s -m 2 -X POST -H 'Content-Type: application/json' --data-binary @- http://127.0.0.1:47321/claude >/dev/null 2>&1 || true" }] }
  ],
  "Notification": [
    { "matcher": "permission_prompt|elicitation_dialog",
      "hooks": [{ "type": "command", "async": true, "timeout": 5,
      "command": "curl -s -m 2 -X POST -H 'Content-Type: application/json' --data-binary @- http://127.0.0.1:47321/claude >/dev/null 2>&1 || true" }] }
  ]
}
```

On Windows without Git Bash, hooks run in PowerShell, so use `curl.exe -s -m 2 -X POST -H "Content-Type: application/json" --data-binary "@-" http://127.0.0.1:47321/claude` instead. The `|| true` keeps the hook quiet when DeskPet isn't running.

## Sound and hearing

The pets bark, meow, boop or yip, purr when you pat them, give a little "mrrp" when they wake up and whimper while you doomscroll. There are no sound files. Every noise is built live with Web Audio in `src/audio.js`, so a meow is a buzzy tone that rises and falls, pushed through filters that sweep like a mouth opening.

They also listen to your mic level (not the words). Talk and they stop, turn toward your mouse pointer and open their eyes wide. Talk near a sleeping pet and its ear flicks, and if you keep going it wakes up. A clap or a bang makes them jump. They keep a running guess of how loud the room normally is, so a fan or the AC doesn't count as talking, and they ignore the mic while making noise themselves. Audio never leaves your computer. While listening is on, the Mac shows the orange mic dot.

`DESKPET_DEBUG=1 npm start` prints mic levels to the terminal, which helps when tuning the thresholds at the top of the hearing section in `src/renderer.js`.

## How it works

Each pet has its own 150x170 window (scaled by Size), and the whole window moves as the pet goes about. It's transparent, frameless and pinned above other windows. It ignores the mouse everywhere except over the pet's own pixels, so clicks on the empty corners go through to whatever's underneath. The pet's behaviour is a small state machine in `src/renderer.js` running 30 times a second. The two pets know nothing about each other. `src/main.js` notices when both are idle and sends the second one over to visit.

Built with Claude Code. See `NOTES-AI.md` for what it got wrong.
