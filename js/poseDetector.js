const visionPackage = 'https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@0.10.32';
const liteModel = 'https://storage.googleapis.com/mediapipe-models/pose_landmarker/pose_landmarker_lite/float16/1/pose_landmarker_lite.task';
const wrists = [[15, 'left_wrist'], [16, 'right_wrist']];

export const poseDetector = new URLSearchParams(globalThis.location?.search).get('detector') === 'movenet'
  ? 'movenet' : 'mediapipe';

// Load only the selected runtime and expose wrist coordinates in video pixels.
// MediaPipe visibility supplies the confidence used by the existing slice logic.
export async function createPoseDetector() {
  if (poseDetector === 'movenet') {
    for (const path of [
      '@tensorflow/tfjs-core',
      '@tensorflow/tfjs-converter',
      '@tensorflow/tfjs-backend-webgl',
      '@tensorflow-models/pose-detection'
    ]) {
      await loadScript('https://cdn.jsdelivr.net/npm/' + path);
    }
    const api = window.poseDetection;
    const detector = await api.createDetector(api.SupportedModels.MoveNet);
    return {
      async estimate(video) {
        const poses = await detector.estimatePoses(video, { flipHorizontal: true });
        return poses[0] ?? null;
      }
    };
  }

  const { FilesetResolver, PoseLandmarker } = await import(visionPackage + '/vision_bundle.mjs');
  const wasm = await FilesetResolver.forVisionTasks(visionPackage + '/wasm');
  const detector = await PoseLandmarker.createFromOptions(wasm, {
    baseOptions: { modelAssetPath: liteModel },
    runningMode: 'VIDEO',
    numPoses: 1
  });
  return {
    estimate(video) {
      // Each screen has its own video element. Use the page clock so the
      // shared MediaPipe detector sees increasing timestamps across screens.
      const landmarks = detector.detectForVideo(video, performance.now()).landmarks[0];
      if (!landmarks) return null;
      return {
        // Preserve all native landmarks for diagnostics before wrist filtering.
        rawKeypoints: landmarks,
        keypoints: wrists.map(([index, name]) => ({
          name,
          x: landmarks[index].x * video.videoWidth,
          y: landmarks[index].y * video.videoHeight,
          score: landmarks[index].visibility
        }))
      };
    }
  };
}

// MoveNet's browser bundles register globals in dependency order.
function loadScript(url) {
  return new Promise((resolve, reject) => {
    const script = document.createElement('script');
    script.src = url;
    script.onload = resolve;
    script.onerror = () => reject(new Error('Could not load ' + url));
    document.head.appendChild(script);
  });
}
