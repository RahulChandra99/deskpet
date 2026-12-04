# DeskPet

A small pixel pet that lives on your desktop: a cat by default, or a puppy, bunny or fox. It walks along the top of the Dock (or the Windows taskbar), sits, naps, and wanders off again. Click it to pet it. Drag it somewhere and let go and it drops back down. It runs on macOS and Windows from one Electron codebase.

![DeskPet napping above the Dock](docs/screenshot.png)

The idea came from a reel of a desktop cat that stops you doomscrolling. That part isn't built yet. Right now it's just the cat, with sound and hearing.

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

That makes `dist/mac-arm64/DeskPet.app`, signed ad hoc so macOS will run it on this Mac. Drag it into Applications. `npm run dist:mac` makes a .dmg instead.

For Windows, run `npm run dist:win` on a Windows machine to get an installer. I haven't tested the Windows build yet.

## Make it yours

Pick **Customise...** in the menu to change your pet. There are four animals (cat, puppy, bunny and fox), each with its own ears, tail, face and voice. A puppy barks, a bunny boops and a fox yips. Under that are seven coat colours, an accessory (bow, collar with a bell, or flower) in five colours, and a name. The name shows when you hover over your pet, at the top of the menu and in its messages. Changes show up on your desktop as you make them. The menu bar icon is your pet's face too.

All the art lives in `src/sprites.js` as character grids. Each animal is just a head (ears and face) and two tail poses, and they share a body and legs. Eyes, blush and accessories get painted on top, so adding a new animal is mostly drawing one head.

## Menu

Every feature has its own switch in that menu, and they all start on:

- Tell me when Claude is done
- Walk across all screens
- Sounds
- Listen to mic

Under those is Hide until Claude needs me, which only works while Claude notifications are on. The menu also has Take a nap, Call cat here, Open at login and Quit. Your choices are saved between launches.

Adding a feature means adding one line to `FEATURES` at the top of `src/main.js`, then checking `settings.<key>` wherever the feature runs.

## Every monitor

The cat walks across all your screens. At the edge of one it carries straight on to the next, and if that screen's floor is higher or lower (different sizes, or a Dock on only one) it hops up or drops down and keeps walking. It only turns around at the outer edges. On a Mac it also shows on every Space and over full-screen apps.

`DESKPET_FAKE_SCREENS=1 npm start` splits a single screen into two with different floors, so you can test this without a second monitor.

## Tells you when Claude Code is done

When a Claude Code session finishes, or stops to ask for permission, the cat comes and tells you. If it's hidden it pops in from the edge of the screen your mouse is on, and if it's asleep it wakes up. Then it runs over to your pointer and sits there with a bubble that says "done!" (or "psst!" when Claude needs you) and the project name. It meows a few times if you ignore it. Click it and the Claude app comes forward, and the cat goes back to what it was doing.

Turn on **Hide until Claude needs me** in the tray menu and the cat stays out of sight the rest of the time.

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

On Windows without Git Bash, hooks run in PowerShell, so use `curl.exe -s -m 2 -X POST -H "Content-Type: application/json" --data-binary "@-" http://127.0.0.1:47321/claude` instead. The `|| true` keeps the hook quiet when the cat isn't running.

## Sound and hearing

The cat meows, purrs when you pet it and gives a little "mrrp" when it wakes up. There are no sound files. Every noise is built live with Web Audio in `src/audio.js`, so a meow is a buzzy tone that rises and falls, pushed through filters that sweep like a mouth opening.

It also listens to your mic level (not the words). Talk and it stops, turns toward your mouse pointer and opens its eyes wide. Talk near it while it's asleep and its ear flicks, and if you keep going it wakes up. A clap or a bang makes it jump. It keeps a running guess of how loud the room normally is, so a fan or the AC doesn't count as talking, and it ignores the mic while it's making noise itself. Audio never leaves your computer. While listening is on, the Mac shows the orange mic dot.

`DESKPET_DEBUG=1 npm start` prints mic levels to the terminal, which helps when tuning the thresholds at the top of the hearing section in `src/renderer.js`.

To build an installer, run `npm run dist:mac` on a Mac or `npm run dist:win` on Windows.

## How it works

The window is only 120x110 and the whole window moves as the cat walks. It's transparent, frameless and pinned above other windows. It ignores the mouse everywhere except over the cat's own pixels, so clicks on the empty corners go through to whatever's underneath. The cat is drawn from character grids in `src/sprites.js`, so there are no image files.

Built with Claude Code. See `NOTES-AI.md` for what it got wrong.
