# Fruit Slice

Swipe your hand in front of your webcam to slice flying fruit and score points before time runs out. Fruit Slice is free to play right in your browser, with no installation required.

## How to play

1. Open the game in a modern browser and allow webcam access when prompted.
2. Keep your hands in view. Swipe either hand quickly across the start fruit on the mirrored camera feed to begin.
3. Use quick swipes, even if your speed varies slightly, through flying fruit to score points before the timer runs out. The results screen shows your score and rank among your recent runs for that level.
4. When the continue fruit appears, slice it to start the next level.

## Startup and Debug

The startup screen shows camera access, model loading and the first frame check. If a step takes more than 15 seconds, you can wait or choose **Try again** to reload the page.

Open **↓** in the lower left to pause the game. Camera tracking continues. Close the menu or press Escape to resume. You can download the last minute of motion data and startup events as JSON. The log stays in this tab and contains no camera images or sound. Uncheck **Log last 60 seconds** to stop recording and clear it.

Choose **MediaPipe Pose Landmarker Lite** (default), **MoveNet Lightning** or **MoveNet Thunder**. The browser remembers the choice when local storage is available. Changing detectors restarts the game and clears the log. See the [technical documentation](docs/technical.md) for setup and testing.

## Juice on fruit cuts

A successful fruit cut leaves a colored splash on the gameplay canvas, above
the camera feed and behind the fruits. The fruit's configured height scales the
whole splash. The hand and fruit velocities determine its direction and impact,
with fruit velocity adjusted for the level's movement speed.

Splashes stretch along your swipe. Faster cuts pull the juice farther, with three
small droplets. Each splash fades over 1.8 seconds of play. Only direct cuts of fruit create a stain. Robot hits and pomegranate
fragments have no juice. The effect clears between rounds.

## Sound

Sound starts automatically when the browser allows it. Otherwise click **Click to enable sound** at the bottom or tap anywhere in the game. Open **↓** and check **Mute sound** to silence the game across visits. Click **Click to enable sound** directly on the playfield to restore audio. Faster swings sound shorter. Larger fruit makes a deeper, longer crackle.
