# Fruit Slice

Swipe your hand in front of your webcam to slice flying fruit and score points before time runs out. Fruit Slice is free to play right in your browser, with no installation required.

## How to play

1. Open the game in a modern browser and allow webcam access when prompted.
2. Keep your hands in view. Swipe either hand quickly across the start fruit on the mirrored camera feed to begin.
3. Swipe through flying fruit to score points before the timer runs out. The results screen shows your score and rank among your recent runs for that level.
4. When the continue fruit appears, slice it to start the next level.

## Technical note

Fruit Slice tracks wrists with MediaPipe Pose Landmarker Lite by default. Choose MoveNet Lightning from the **Pose detector** menu on the start screen. See the [technical documentation](docs/technical.md) for local setup, configuration, and testing.

## Juice on fruit cuts

A successful fruit cut leaves a colored splash on the gameplay canvas, above
the camera feed and behind the fruits. The fruit's configured height scales the
whole splash. The hand and fruit velocities determine its direction and impact,
with fruit velocity adjusted for the level's movement speed.

The gameplay preset uses a round core with three oval satellites at 1.2×
spacing and 0.6× elongation. It has no bubbles or drips. The initial flash fades
quickly into a faint exponential tail, and the stain clears after 1.8 real
seconds. Only direct cuts of fruit create a stain. Robot hits and pomegranate
fragments have no juice. The effect clears between rounds.

## Sound

Click **Enable sound** to hear your swings and cuts. Faster swings sound shorter. Larger fruit makes a deeper, longer crackle. Use the three fruit buttons to preview the sounds or click **Sound: on** to mute.
