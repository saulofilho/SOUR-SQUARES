# SOUR SQUARES: plan

A small acid groovebox in the browser. One acid line, six drums, one page. Open it, press play, change a square.

*Sour is acid, squares are the steps (and one of the two waves).*

- **Platform:** any current browser, desktop and phone. Nothing to install, no account, no server.
- **Language:** interface, code and docs in English.
- **Preview:** `launch.json` "sour-squares", port **9513**, serves `docs/`. Mood board in `docs/moodboard/`; it plays.
- **Starting point:** a 20-second teaser of an acid app for a retro handheld by Ducking Rhythm. We take the *kind of
  instrument* (acid line, drums, Euclid, mutate) and nothing else: no name, screen, drawing, sound or code of theirs.

## Why another one

| | what it is | how big |
|---|---|---|
| ACID ENGINEER | one synth to study, every knob explained | 95 parameters |
| SYSTEM BREAKER | a complete studio, desktop only | 16 tracks, song, export |
| **SOUR SQUARES** | a toy that makes a good loop in a minute, and sends it as a link | 1 line, 6 drums, 8 controls |

The rule for every new idea: if it needs a second page or a menu, it belongs in SYSTEM BREAKER.

## The look: the page is the pattern

The user likes the mood of pb.toysandpanic.com: pale ground, giant blocks on a grid, very few flat colours, pixel
headlines, mono text, dry short sentences. We keep that spirit and give the blocks a job. There they decorate; here
they are the sequencer.

- **One grid of 16 columns, edge to edge.** Every part of the page sits on it: line, drums, controls, notes.
- **Colour always means something.**

| colour | hex | in the line | in the drums |
|---|---|---|---|
| ground | `#ECEBEF` | empty | |
| red | `#E8321E` | a note | the hit that is sounding |
| yellow | `#E6FF2A` | accent | accent |
| black | `#000000` | slide into the next step | the panel |
| yellow and black | | accent and slide | |

  In the controls, red is the amount; only the Accent control is yellow.
- **Type:** Tiny5 for headlines and numbers, DM Mono for everything else (both OFL; in `docs/fonts/`).
- **The lemon** is the only character. It is also a button: squeeze it and the pattern changes. It winces on accents.
- **The wave in the square:** the sounding note shows its real waveform in fat pixels.
- **Not allowed:** gradients, shadows, glow, icons without words, a second character, a drawing of a handheld,
  blue with orange (that pair is theirs).

## Version 1.0

| part | what it does |
|---|---|
| Line | 16 steps, 8 notes of a scale, accent, slide; 3 scales |
| Drums | kick, snare, clap, closed hat, open hat, tom; hit or accent; mute; each lane 2 to 16 steps long |
| Euclid | spread K hits over N steps, turn them, write them to any drum or to the line |
| Controls | cutoff, reso, envelope, decay, accent, drive, echo, pump |
| Squeeze | makes three small changes that keep the loop musical; any part can be protected; undo brings them back |
| Patterns | A B C D; a switch waits for the bar; copy one onto another |
| Link | the whole piece fits in the URL; no server |
| Export | WAV of the current pattern: 1, 2, 4 or 8 bars, 48 kHz, 16 bits, stereo |
| Playing it | mouse, touch, computer keyboard, gamepad; MIDI clock out where the browser has Web MIDI |

Not in 1.0: song mode, samples, more synths, recording, accounts, themes.

## Architecture

```
main thread                      AudioWorklet
page (buttons, one canvas)  -->  acid-engineer.wasm : line, slide, filter, echo
state + undo + URL          <--  drums, pump, master : same thread, same clock
```

1. **The acid is the ACID ENGINEER core, unchanged.** We use its existing `.wasm`. The original project
   stays untouched; we copy the built file and note its commit (68a96fe).
2. **Drums run beside it in the worklet.** The core says how many steps have started, not when inside a block. So we
   render in slices of 16 samples and look after each one: a drum is at most 16 samples (0.33 ms at 48 kHz) from its
   step. No change to the core.
3. **The core keeps the time.** Swing and tempo live there; drums only follow. The page can freeze and the beat holds.
4. **Pattern changes happen while step 16 sounds**, so the next bar starts complete. Every edit carries the letter of
   its pattern, so one that crosses a switch cannot land on the wrong one.
5. **The WAV comes from the same code** run offline, so the file is what was heard.
6. **No framework, no build step** for the page. GitHub Pages from `/docs`.

## Phases

| phase | what | done when |
|---|---|---|
| 0 (done) | Plan and playable mood board | the user picks name and look |
| 1 (done) | The instrument: page, state, undo, keyboard, fonts in the repo | a loop can be made without a mouse; 10 minutes with no dropout |
| 2 (done) | Drum sound: tune the six voices, choke, pump, levels against the line | the user likes the kit by ear |
| 3 (done) | Euclid and squeeze: lane lengths, protected parts (the kick is, at first), musical rules | 20 squeezes in a row stay musical and all undo |
| 4 (built) | Patterns and link: A to D, copy, URL format with version number, damaged links handled. Checked in Chrome and in WebKit; Firefox still to do | a link opens the same on Chrome, Safari and Firefox |
| 5 (built, first iPhone checks fine, Android to do) | Phone: 8 steps at a time, touch targets of 44 px, silent-switch and background behaviour | played for real on an iPhone and an Android |
| 6 (built, waits for real gear) | WAV export, gamepad, MIDI clock out | the WAV is identical to the offline render of the test |
| 7 (built, waits for the user's ear) | Release: 12 starter patterns, README with GIFs, share image, Pages | live |

Phases 2, 3 and 4 do not depend on each other. Phase 5 can start once phase 1 is done.

## The lemon's rules

It tries a small move and keeps it only if the pattern breaks no more rules than before (`docs/js/lemon.js`):

- the bar starts with a note; a third of the notes are home or its octaves; at most 3 very high notes and 3 leaps over
  an octave; 1 to 6 accents; at most 6 slides, never 4 in a row; no hole of nearly two beats;
- each drum has favourite places and a limit: claps on 2 and 4, open hats off the beat, never a crowd.

A strange pattern made by hand is not repaired: the lemon only promises not to make it stranger. Lane lengths are the
player's; the lemon never touches them. The rules catch what is plainly wrong. Whether it sounds good is for ears.

## Links

The piece is text after the `#`: version, tempo, scale, pattern, controls, then A to D. About 600 letters.

- **Links in the world must open for ever.** `tools/state.mjs` holds one made by the first release. A new format gets a
  new version number and keeps reading the old one.
- Escaped letters, or a full stop or bracket left behind by a chat program, are forgiven. Any other damage: the link is
  refused whole, because half a piece is worse than none.
- **A visitor's own piece is safe.** A link opens as one undoable change, and replaces the saved piece only when
  something in it is changed. That change also clears the address, so a reload cannot bring the old link back.

## On a phone

- Nothing to press is under 44 px, from 360 px wide up (at 320 px the squares are 40).
- **Silent switch:** the page asks iOS to be treated as a music player (`navigator.audioSession`), so the switch should
  not mute it. It also means that Play stops music from other apps.
- **Sound taken away** (a call, the lock screen, another app): on the way back the page watches the audio clock, tries
  to resume, then to restart. If the clock stands still for 1.5 s, it says so and the next Play builds a new sound.
- Whether it goes on playing in the background is the phone's choice. The screen stays on while it plays.
- Four seconds after Stop the audio thread sleeps.

**2026-12-26, iPhone:** the user reports that the silent switch, another app and the lock screen are all fine (1 and 2
below). Not reported yet: a call, two minutes untouched, a loop by thumb, and any Android.

By hand, on an iPhone and an Android, from the https address:

1. Silent switch on, press Play: is there sound?
2. While it plays, go to another app for 10 seconds and come back. Then again with the lock button.
3. Get a call, or start a video in another app, and come back.
4. Leave it playing for two minutes without touching: the screen stays on, the sound has no gaps.
5. Make a loop with a thumb: tap squares, turn controls sideways, scroll over them, copy A to B, send the link.

## Starters

Twelve patterns (`docs/js/starters.js`): the four the page opens with, and eight more. A starter replaces only the
pattern you are on; tempo, scale and sound are shared by A to D, so it leaves them alone. All pass the lemon's rules.

## Taking it along

- **WAV:** `render.js` runs the live audio code (`worklet.js`) in a worker, faster than real time. The loop is played
  twice and the second time is kept, so it starts with the echo of its own end; the last 5 ms fade into what came
  before the start. Drum lanes that do not fit the bar start again at the seam.
- **MIDI clock:** 24 ticks a beat, Start and Stop. Ticks go out up to two steps ahead with time stamps. Play waits a
  moment while the clock is on, until the sound card reports a steady delay. A box chosen while playing joins on the next
  bar. No Web MIDI in Safari, so no clock there.
- **Controller:** standard layout, read once a picture. Browsers want one click or key before the first sound.

By hand: a real drum machine on the clock for five minutes, and a real controller.

## Tests

- `node tools/check.mjs` runs the real worklet without a browser: drums land within 16 samples of their step, lane
  lengths, bar-aligned pattern change, no clipping, no NaN.
- `node tools/drums.mjs`: each drum alone: level as the ear weighs it, accent, no click when hit again, choke.
- `node tools/state.mjs`: edits, undo and redo, Euclid rings, 300 runs of 20 squeezes, all 128 ways to protect parts, 20,000 damaged
  links, a link from the first release, every place a link can be cut, and copying.
- `node tools/out.mjs`: the WAV (exact length, no click at the seam, sample for sample what plays live, a fixed
  fingerprint), the clock with uneven readings, the controller.
- `node tools/browser.mjs [minutes]`: four parts at the same time, then the long run alone. Headless Chrome writes a loop with keys only, then plays while keys and window
  sizes keep changing, and reads Chrome's dropout counter. It also opens good, cut and newer links,
  and uses the page as a phone: finger taps and drags, sound suspended, sound lost for good. A pretend
  MIDI box and a pretend controller stand in for real ones.
- `swift tools/webkit.swift` (macOS): opens links in WebKit, the engine of Safari. It also plays, silently, and checks that the
  acid core runs there and saves the same WAV, byte for byte.

## Risks

- **It overlaps with SYSTEM BREAKER.** The one-page rule above is the defence.
- **Safari and phones** start audio only after a tap and may stop it in the background. Phase 5 is a real test on
  devices, not an emulation.
- **Cheap phones:** the line takes about 0.5 % of a core on an M2 Pro (native). Phones are not measured yet.
- **Too close to the reference.** Different colours, character, layout and purpose for the blocks; checked again
  before release.

## Decided

2026-12-25, by the user: the name SOUR SQUARES, red with yellow and black, and the lemon stays. The drums: a driven kick with
a click and a bright snare, picked from three kits (the other two are deleted).
