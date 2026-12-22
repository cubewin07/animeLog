# Watch capture: Phase 0 spikes

Throwaway test extension for the Phase 0 spikes in `docs/plans/watch-capture/implementation.md`. It is **not** the real extension: no build step, plain JavaScript, loaded unpacked. Delete this folder once the results are in `docs/plans/watch-capture/spikes.md`.

## What's here

| File | What it does |
|---|---|
| `manifest.json` | MV3 manifest: the `Command+Shift+1` global hotkey, tab capture, offscreen, displays, optional all-sites access |
| `sw.js` | Service worker: hotkey, finding the watch tab, frame grab at key press, overlay (modal `<dialog>` + iframe) or popup on the other display, the results log |
| `panel.html`, `panel.css`, `panel.js`, `panel-host.js` | The capture panel used by both hosts. It is the moment card being made: the frozen frame, with the line or the character's name typed onto it. Saves to the lab's log only; the keys it received are in the log and the report. |
| `lab.html`, `lab.js` | The lab: runs each spike, shows the live log, builds the report |
| `lib/recorder.js` | WebCodecs recorder: VP9 + Opus, rolling lookback, open-ended clip to OPFS, trim + mux to WebM |
| `lib/synthetic.js` | Test pattern for 0.5: a flash and a beep on every whole second |
| `detector.js` | Reports play / pause from every frame, so a global hotkey press can find the playing tab |
| `offscreen.html`, `offscreen.js` | Proves offscreen documents work (0.0) |
| `control/` | A stand-in player with its own `f` / `m` / space shortcuts and a key counter, directly in a page and in a cross-origin iframe |
| `vendor/mediabunny.min.mjs` | [Mediabunny](https://github.com/Vanilagy/mediabunny) 1.66.8 (MPL-2.0, `vendor/LICENSE`), the WebM muxer |

## Load it in Dia

1. Open Dia's extensions page (from the menu, or type `chrome://extensions` in the address bar) and turn on **Developer mode**.
2. **Load unpacked** → pick this `Extension/spikes` folder.
3. The lab opens by itself. Later, click the extension's toolbar icon to reopen it.
4. In the lab, click **Allow access to all sites**.
5. Check the hotkey in the lab's Setup. If it says "none assigned", or Dia already uses `⌘⇧1`, open the shortcuts page and pick another `⌘⇧` digit (not 3–6). If that page offers a scope, set it to **Global**.

If Dia can't load it or a check in 0.0 fails, load the same folder in Chrome and run the remaining spikes there.

## Run the spikes

Do them in order in the lab. Each section has its own steps.

| Spike | Needs |
|---|---|
| 0.0 Dia runs the extension | One click: **Run checks** |
| 0.1 Overlay over fullscreen | anikoto fullscreen, then the control page |
| 0.2 Second monitor | Both displays; "Displays have separate Spaces" on, then once off |
| 0.3 Global hotkey | Press it from Dia, from another app, and from the other monitor |
| 0.4 anikoto capture | An anikoto episode. Press the hotkey on that tab once before **Arm tab capture**. Save page fixtures from two or three different shows or episodes. |
| 0.5 Recording, trim, mux | The test pattern first, then the armed anikoto tab. A clip of at least 3 minutes. The Cloudinary upload is optional. |

The control page needs a tiny local server, because the iframe test needs two origins:

```bash
cd Extension/spikes/control && python3 -m http.server 8765
```

Then open `http://localhost:8765/`. Its players count every key they receive: if a count goes up while you type in the capture panel, keys are leaking.

## Report

At the bottom of the lab, set each spike to pass, partial or fail and add what you saw. Then **Copy report** (or **Download spikes.md**) and paste it into `docs/plans/watch-capture/spikes.md` under "On the Mac", or send it to Claude. Page fixtures download as `fixture-<host>-<time>.json`; put them in `Extension/src/sites/__fixtures__/` later, or send them along.

## Privacy

Fixtures contain the full HTML of the pages you save. Recordings stay in the browser (OPFS) unless you download or upload them. The optional upload goes to your own Cloudinary account with a temporary unsigned preset; delete the preset afterwards.
