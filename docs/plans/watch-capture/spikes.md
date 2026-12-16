# Watch capture: Phase 0 spike results

Spike extension and how to run it: `Extension/spikes/README.md`.

## Pre-check in the container (2026-12-16)

Run with the spike extension in headless Chromium 158 on Linux, driven by Playwright, with one virtual display. It checks the code and the browser behaviour that doesn't depend on Dia, macOS, two monitors or anikoto. **It does not replace the Mac run below.**

| Area | Result | Detail |
|---|---|---|
| 0.0 APIs | ✓ all | `commands`, `tabCapture.getMediaStreamId`, `captureVisibleTab`, `offscreen` (create, message, close), `system.display`, `<dialog>.showModal`, `MediaStreamTrackProcessor`, VP9 + VP8 encoding at 720p, Opus 48 kHz, OPFS |
| Overlay: `popover` over fullscreen | ✗ **unusable** | Drawn above the fullscreen player, but `elementFromPoint` and real clicks hit the video below. Typing went to the player, and `f` exited fullscreen. The same happens with `popover="auto"` and a non-modal `<dialog>`. |
| Overlay: modal `<dialog>` over fullscreen | ✓ | Clicks reach the panel. Typing `f`, `m`, spaces and arrows reached only the panel: the player's key counters stayed at 0. Fullscreen stayed on while typing and after closing. Same result for a player in the page and in a cross-origin iframe (anikoto's layout). The plan now uses this (README constraint 2, D3). |
| Frame grab at key press | ✓ | `captureVisibleTab` in 16–17 ms, before the panel appears |
| Snapshot | ✓ | Page title, `og:title`, headings from the top frame; `currentTime` from the cross-origin player iframe |
| 0.5 recorder (test pattern) | ✓ | VP9 1280×720 + Opus 48 kHz, 0 dropped frames. 6 s lookback + 7 s clip written to OPFS, JS heap 6–8 MB while recording. Trim to "4 s before the key press" snapped to the keyframe 0.65–0.79 s earlier (keyframe every 1 s). Muxed with mediabunny in 0.45–0.6 s. `ffprobe`: valid WebM, VP9 + Opus. |
| A/V sync | ✗ then ✓ | First run: audio 0.3 s off, because the video track's timestamps start at 0 while audio follows the page clock. Fixed by moving both tracks onto the page clock by arrival time. After the fix, beeps (x.993 s) and flashes (x.000 s) line up within 7 ms. Recorded in `design.md` §8. |

Not covered here, and still open for the Mac: Dia itself, the global hotkey from another app or monitor, the macOS Spaces behaviour with two displays, real tab capture (it needs a user invocation that the automation can't give), anikoto's page structure and DRM, long clips, and the Cloudinary upload.

## On the Mac (Dia, two monitors, anikoto)

Paste the lab's report here.
