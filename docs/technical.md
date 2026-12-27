# Fruit Slice technical documentation

## Overview

- **index.html** – offers a pose detector selector and switches between game modes.
- **js/poseDetector.js** – loads the selected runtime and adapts its output to wrist coordinates in video pixels.
- **js/poseProcessor.js** – wrapper around pose detection library. Initializes the webcam stream and pose detector once and draws fading ice-blue blade trails.
- **js/config.js** – global configuration with a `DEBUG` flag, `USE_STUB` to simulate movement without a webcam and `ACTIVE_SPEED_FRACTION` controlling how fast a hand must move to become active.
- **js/sliceMotion.js** – confirms a slice from consecutive fast, directionally coherent wrist movements, allowing smooth arcs and rejecting recognition jitter.
- **js/fruitConfig.js** – list of available fruits with image and size. Each
  fruit's aspect ratio is measured when the image loads.
- **js/levelConfig.js** – game levels defining speed, duration, spawn rate and prioritized fruit choices.
- **js/modeManager.js** – simple controller used to register and switch between modes.
- **js/startMode.js** – displays the intro screen with live webcam feed. Cutting the start button with a fast hand movement begins the game.
- **js/fruit.js** – small physics object representing a falling fruit.
- **js/gameMode.js** – real‑time game loop that updates the timer, fruits and palm positions every frame.
- **img/** – folder with fruit images. The `basic` entry in `js/fruitConfig.js`
  provides the image used for the start button. Fruit images are loaded once at
  startup to determine their aspect ratios so visuals render without distortion.

The code is written in small modules so that additional modes (for example a score screen or settings) can be added later by registering new mode classes with `ModeManager`.

## Run locally

From the project root, run `npx serve` and open the localhost URL it prints. For remote hosting, serve the page over HTTPS so the browser can grant webcam access.

The game scales all visuals according to the height of the video feed. The feed is cropped to a 4:3 ratio and displayed full-screen with black borders if necessary. If you set `USE_STUB` to `true` in `js/config.js`, the game will generate mock hand motion so you can test without a webcam. Enable `DEBUG` for verbose console logging from all modules.
MediaPipe Pose Landmarker Lite is the default single-player detector. The **Pose detector** menu reloads the page with the selected detector. The menu stores the selection under `fruit-slice:detector`. Explicit URL options override this preference for the current visit. Use `?detector=movenet` for MoveNet Lightning, `?detector=thunder` for MoveNet Thunder or `?detector=mediapipe` for MediaPipe Lite. If storage fails, the menu switches via the URL. Unknown preferences fall back to MediaPipe Lite. The selected runtime loads on demand. MediaPipe loads its package and WASM from jsDelivr and its model from Google Cloud Storage.

Edit `js/levelConfig.js` to tweak the game speed, duration, spawn rate or change which fruits appear in each level. The webcam stream and pose detector are kept alive across modes so they only need to initialize once.

Cutting a strawberry awards no points and triples the fruit spawn rate for
10 real seconds. It does not change the fruits' movement speed. If less time
remains, the multiplier is `1 + 20 / remainingSeconds`, preserving the expected
extra twenty seconds of normal spawns. Strawberries do not spawn during the
boost, and strawberries already on screen cannot stack or refresh it. The
next-level preview shows `x3 fruit spawns for 10 seconds; no points` when
introducing strawberries, reading the multiplier and duration from gameplay config.
Configure this effect with `spawnBoost.duration` and `spawnBoost.multiplier`
in `js/fruitConfig.js`.

During a boost, static strawberries decorate both screen edges. Their count
represents the expected extra spawn budget (rounded up), decreases with the
remaining real time, and removes the topmost overlapping decorations first.
Positions and rotations stay fixed for each activation.

Run gameplay checks with Node.js 22 or newer: `node --test tests/*.test.mjs`.

Each level completion shows its score, current rank, and the full leaderboard of
the last ten runs for that level. History is stored in browser `localStorage`
under `fruit-slice:leaderboard:v1:<level index>`. The oldest run expires even if
it has the highest score; retained runs rank by descending score, with the newest
run first on ties. If storage is blocked or full, results remain in memory for
the session and the completion screen shows a notice.

The direct launch requires at least three consecutive fast movements, at least 35 ms of
motion and travel of 2.5% of the video height. Neighbouring steps may turn by up
to about 80 degrees, and net displacement must be at least 65% of travelled distance
in the trailing confirmation window, allowing smooth arcs while rejecting
back-and-forth jitter. Activation requires 90% of video height per second; confirmed strokes can
continue above 55% per second and tolerate two consecutive slow camera samples. The third ends the stroke. Display repeats do not count.
Longer stops, reversals, missing wrists, and sample gaps over 150 ms reset
confirmation. The same detector controls the start
button and fruit slicing, separately for each hand. Tune the `SLICE_*` constants
in `js/config.js` together with `ACTIVE_SPEED_FRACTION`.

Startup waits for camera playback, model initialization, one inference (including an empty detection), and valid fruit image dimensions. After 15 seconds in any step a reload action appears without cancelling the operation. Errors include recovery guidance. The JSON startup array stores relative times, stage, model and error class within the same 60-second window as frames.

Open **↓** at the bottom left on any screen. ModeManager keeps sampling and marks paused frames while suppressing sound triggers and gesture actions. Level time, spawning, physics, juice decay, boosts and the Continue delay use active time. Frames spanning menu changes are discarded for gameplay. Closing the panel resets stroke history and resumes with a zero time step.

Select the detector
before playing, since switching reloads the page and clears the log.
The default rolling recorder retains 60 seconds in tab memory. **Download JSON**
prunes expired frames again at click time. Unchecking the log clears it.
Schema 2 includes the tracking source, screen, viewport, canvas, video dimensions,
timestamps, original keypoints (normalized MediaPipe landmarks with visibility
or MoveNet pixels with scores), missing wrists, decisions and diagnostics.
Empty detections have an empty keypoint array. No images or sound are stored.

Pose updates now consume each camera `currentTime` once, independently of the
display refresh rate. Speed uses elapsed camera time; repeated display frames
retain the hand indicator with a zero-length collision segment. A feed stalled
for over 150 ms clears tracking. Single-sample position jumps over 25% of video
height reset the stroke without creating a slicing segment. Debug capture logs
only processed camera samples, including `frameTime` and display `renderDt`.
The anonymized coordinate fixture reproduces the 120 Hz display / 30 Hz camera
failure and checks that recorded sweeps activate while the quiet tail does not.

## Opt-in motion simulation

Motion simulations and recorded-camera replays are intentionally separate from
`node --test tests/*.test.mjs`. Run them explicitly when changing motion logic:

```sh
node simulation/run.mjs
node --test simulation/*.test.mjs
```

The CLI runs straight back-and-forth motion, a continuous ellipse, slow movement,
and stationary noise through the real `PoseProcessor` and `SliceMotion`. Its
minimal DOM stub replaces only canvas creation. Defaults match the recording's
480 px video height, 30 Hz camera and 120 Hz display; trajectories and noise are
synthetic approximations, not an exact statistical fit of the recognition model.
Output reports percentage of red frames, activation transitions per minute,
longest uninterrupted red interval, processed camera samples, and red frames
on injected jumps. For `noise` and `slow`, activations are false positives; for
`line`, reactivation around direction changes is expected.

Noise parameters are explicit and reproducible:

| Flag | Default | Meaning |
| --- | --- | --- |
| `--noise-std` | 1.5 | Stationary Gaussian standard deviation in pixels per axis |
| `--noise-correlation` | 0.6 | Correlation between neighbouring camera samples, between -1 and 1 |
| `--seed` | 42 | Integer random seed |
| `--duration` | 30 | Simulated seconds per scenario, without waiting in real time |
| `--camera-fps` | 30 | New wrist measurements per second |
| `--display-fps` | 120 | Display updates per second, including repeated measurements |
| `--height` | 480 | Video height in pixels; noise remains in pixels when height changes |
| `--speed` | 1.1 | Straight-line speed in video heights per second across a span of 1.15 heights |
| `--ellipse-period` | 1.15 | Seconds per ellipse; radii are 0.38 and 0.18 video heights |
| `--jump-rate` | 0 | Mean single-camera-frame recognition jumps per second |
| `--jump-size` | 0.6 | Jump distance in video heights, in a random direction |
| `--output` | none | Save parameters, metrics and complete coordinate/activation timeline as JSON |

```sh
node simulation/run.mjs --noise-std 3 --noise-correlation 0.6 --duration 120 --seed 7
node simulation/run.mjs --jump-rate 0.1 --jump-size 0.6
node simulation/run.mjs --noise-std 6 --output /tmp/motion-stress.json
```

The opt-in suite checks several random seeds and camera/display rates. With
normal jitter (1.5 px, correlation 0.6), moving paths must stay red over 85% of
the time, while stationary/slow paths allow at most 0.2% red frames and one false
activation per minute. At 3 px jitter the explicit stress budget is under 2% red
frames, at most 15 false activations per minute, and no red burst over 0.25 s.
These budgets are test bounds for the specified noise models, not guarantees for
arbitrarily strong noise. Increasing noise to 6 px can produce frequent false
positives; the CLI exposes that failure instead of silently loosening assertions.

## Blade artwork

All screens share a white-core, ice-blue blade trail with a soft blue halo.
Confirmed moving hands leave a separate 240 ms history that narrows toward the
tail and fades in real time, independently of level speed. Idle hands show no
circles; their last trail fades away. Tracking discontinuities break the path,
and mode changes clear its history. The artwork never participates in hits:
only the existing current confirmed movement segment cuts fruit or buttons.

The leading ribbon is up to 80% thicker and extends slightly ahead using a
weighted average of up to three recent measured segments. The visual lead is
capped at 12 canvas pixels, the old palm circle radius (3% of video height),
1.8% of video height and 40% of an average step (whichever is smallest), reduced for noisy
directions, and broken at stroke boundaries or sharp reversals. Prediction is
fixed per new measurement and fades with the head; it never changes collisions.

## Sound

The game tries AudioContext.resume() at startup and observes state changes.
If autoplay is blocked, the first click retries, including a tap on the
large sound button. The menu checkbox persists explicit mute in localStorage under `fruit-slice:muted`. Muting skips startup and gesture retries until explicit activation. The playfield button is hidden while audio runs.
The first active frame
of each hand gesture plays the supplied `audio/air-whip.wav` at a speed
based on wrist velocity. Direct cuts, including start and continue, play
cached sounds from `js/fruitAudio.js`. Robots and indirect clears are silent.
Pomegranate pieces use size 0.075. Repeated cuts vary slightly in pitch
and duration, with a shared compressor for combos.

Each fruit preloads its own compact 48 kHz WAV from audio/cut-<type>.wav. Pomegranate fragments use blueberry. While loading or on failure the following synthesis serves as a fallback.

The fallback watermelon uses 52% air, 95% wet friction, 134% fibre crackle,
148% body and 305 ms. Screen-relative size smoothly scales duration from
175 to 370 ms, lowering the resonances and increasing crackle and body
as fruit gets larger. Sound is optional and does not consume gameplay RNG.

## Juice appearance

Each fruit's `juice` palette sets the highlight, body and edge colors. Apple uses a white-green highlight and a deeper green edge than pear. The optional `splashScale` multiplies all splash radii and satellite offsets. Pineapple uses 0.85. Other fruit default to 1. Sprite size, collisions and audio are independent of this multiplier.

The renderer blends two matching cubic outlines once per cut and caches the
outline and lower rim on the splash. The three droplets spread slightly as
the patch expands. Adjust OPACITY in js/juiceSplash.js for the entire effect.
Each cut samples a shape blend from 15% to 50%. Wrist speed controls forward stretch up to three screen heights per second. The three droplets vary independently in size, angle and travel.

The fallback cut uses a generated skin snap embedded in js/juicyCut.js and a seeded,
low-pass filtered friction tail. Tear scales the attack and body controls the
lower part of the decay. Pitch and duration still depend on fruit size.

The softer second set uses the mandarin as its base. Apple and pear add crisp apple, pineapple adds a delayed fibre layer, and watermelon and pomegranate use filtered watermelon crunch. Berries use short quieter citrus segments.

## Uneven swipe timing

For uneven camera measurements a second launch path checks net displacement
over the shortest trailing window spanning 65 ms and at least three steps.
It requires net speed above 0.98 video heights/s, at least 80% straightness,
three forward steps above 0.9 heights/s and a current forward movement
above 0.4 heights/s. Diagnostics report windowSpeed and rescued. Three slow
samples drop pending evidence. Tracking loss and jumps clear both paths.
