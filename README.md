# SOUR SQUARES

A small acid groovebox in the browser. One acid line, six drums, one page. Press play, change a square.

The big blocks are the pattern: red is a note, yellow an accent, black a slide into the next step. Squeeze the lemon and
three small things change; undo brings them back. Protect the parts you like and it leaves them alone.

Link puts the whole piece in the address. Whoever opens it hears your loop, and keeps their own: undo brings it back.

## Run it

```
python3 -m http.server 9513 --directory docs
```

Then open <http://localhost:9513>. There is no build step.

## Keys

Everything works without a mouse.

| key | does |
|---|---|
| Space | play or stop |
| L D K E | go to the line, the drums, the sound, the ring |
| Arrows | move, or turn a control |
| Enter | note, accent, slide, both, off |
| A S | accent and slide on this step |
| Delete | empty this step |
| X | mute this drum |
| , . | make this drum shorter, longer |
| P | protect this drum, or the line, from the lemon |
| 1 2 3 4 | next pattern, on the bar |
| Shift 1 2 3 4 | copy this pattern to A, B, C, D |
| C | copy, then choose the letter; Esc to stop |
| - = | slower, faster |
| M | squeeze the lemon |
| W | save a WAV |
| Z, Shift Z | undo, redo |

A game controller works too: Start plays, the arrows move, A presses, the sticks turn cutoff, reso, envelope and decay.
The page lists every button.

## Take it along

- **Save WAV** makes 1, 2, 4 or 8 bars of the pattern you are on, with its mutes. The end runs into the start.
- **MIDI clock** makes a drum machine or a synth keep time with the page, in browsers with Web MIDI (not Safari).

## Inside

| file | what |
|---|---|
| `docs/js/state.js` | the piece, edits, undo, text form; knows nothing of the page or the sound |
| `docs/js/lemon.js` | what the lemon may do, and the rules that keep a loop musical |
| `docs/js/audio.js` | starts the sound and sends it what changed |
| `docs/js/worklet.js` | the audio thread: acid core, drums, pattern switches |
| `docs/js/render.js`, `render-worker.js` | the same audio code, run fast, for the WAV |
| `docs/js/clock.js`, `pad.js` | MIDI clock, game controller |
| `docs/js/wire.js` | the piece as messages for the audio code |
| `docs/js/app.js`, `pictures.js` | the page, the keys, the lemon and the wave |
| `docs/wasm/acid-engineer.wasm` | the acid voice: the ACID ENGINEER core, built from its commit 68a96fe |
| `docs/moodboard/` | the first sketch |

`npm test` checks the rules and the sound without a browser. `npm run test:browser` uses the page in
headless Chrome, then plays for ten minutes and counts dropouts. `swift tools/webkit.swift` opens links in WebKit. The plan is in [PLAN.md](PLAN.md).

Fonts: Tiny5 and DM Mono, SIL Open Font License (texts in `docs/fonts/`).
