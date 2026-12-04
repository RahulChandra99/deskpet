# DeskCat

A small pixel cat that lives on your desktop. It walks along the top of the Dock (or the Windows taskbar), sits, naps, and wanders off again. Click it to pet it. Drag it somewhere and let go and it drops back down. It runs on macOS and Windows from one Electron codebase.

![DeskCat napping above the Dock](docs/screenshot.png)

The idea came from a reel of a desktop cat that stops you doomscrolling. That part isn't built yet. Right now it's just the cat.

## Run it

```bash
npm install
npm start
```

Look for the cat's face in the menu bar (Mac) or system tray (Windows). It has Take a nap, Call cat here, Open at login and Quit.

To build an installer, run `npm run dist:mac` on a Mac or `npm run dist:win` on Windows.

## How it works

The window is only 120x110 and the whole window moves as the cat walks. It's transparent, frameless and pinned above other windows. It ignores the mouse everywhere except over the cat's own pixels, so clicks on the empty corners go through to whatever's underneath. The cat is drawn from character grids in `src/sprites.js`, so there are no image files.

Built with Claude Code. See `NOTES-AI.md` for what it got wrong.
