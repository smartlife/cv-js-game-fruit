// FRUITS defines the artwork and gameplay properties of each fruit type. The
// images are preloaded before a level starts so spawning a fruit can use a
// ready-made Image element without waiting for network requests. Juice colors
// run from highlight through fill to edge.
export const FRUITS = {
  strawberry: {
    image: 'img/strawberry.png',
    juice: ['#ffd0b5', '#ff6275', '#e94152'],
    score: 0,
    size: 0.12,
    spawnBoost: { duration: 10, multiplier: 3 },
  },
  basic: {
    image: 'img/watermelon.png',
    juice: ['#ffc3aa', '#ff5f82', '#fa3a62'],
    score: 1,
    size: 0.15,
  },
  pineapple: {
    image: 'img/pineapple.png',
    juice: ['#fff8b6', '#ffcf4f', '#f5a42e'],
    splashScale: 0.85,
    score: 1,
    size: 0.2,
  },
  pear: {
    image: 'img/pear.png',
    juice: ['#faffb1', '#c6e955', '#9cce3a'],
    score: 2,
    size: 0.15, // fraction of screen height
  },
  apple: {
    image: 'img/apple.png',
    juice: ['#f2ffe0', '#89e83e', '#42b525'],
    score: 3,
    size: 0.12, // fraction of screen height
  },
  mandarine: {
    image: 'img/mandarine.png',
    juice: ['#fff5a1', '#ffab31', '#fc7c31'],
    score: 4,
    size: 0.08, // fraction of screen height
  },
  blueberry: {
    image: 'img/blueberry.png',
    juice: ['#c1d4ff', '#8079fa', '#6864db'],
    score: 10,
    size: 0.05, // fraction of screen height
  },
  robot: {
    image: 'img/robot.png',
    score: -10,
    size: 0.25, // fraction of screen height
  },
  pomegranate: {
    image: 'img/pomegranate.png',
    juice: ['#ffbbdf', '#ec569c', '#c23b89'],
    sliceAll: {
      piecesImage: 'img/pomegranate_pieces.png',
      // Speed at which explosion pieces travel. Defined in screen heights per
      // second so the motion scales with the canvas size.
      piecesSpeed: 3,
    },
    score: 0,
    size: 0.15,
    scoreMessage: 'slices all',
  },
};

// Loads fruit images to calculate their aspect ratios once. The resulting Image
// objects are kept on the config entries so later code can spawn fruits using
// these preloaded elements without additional network requests.
let loadPromise = null;
export function loadFruitAspects() {
  if (loadPromise) return loadPromise;
  loadPromise = Promise.all(Object.keys(FRUITS).map(key => new Promise(resolve => {
    const cfg = FRUITS[key];
    const img = new Image();
    img.src = cfg.image;
    cfg.imageObj = img; // cache loaded object for later use
    if (img.complete) {
      cfg.aspect = img.naturalWidth / img.naturalHeight;
      if (cfg.sliceAll && cfg.sliceAll.piecesImage) {
        const pImg = new Image();
        pImg.src = cfg.sliceAll.piecesImage;
        cfg.sliceAll.piecesImageObj = pImg; // keep reference for later use
        if (pImg.complete) {
          cfg.sliceAll.piecesAspect = pImg.naturalWidth / pImg.naturalHeight;
          resolve();
        } else {
          pImg.onload = () => {
            cfg.sliceAll.piecesAspect = pImg.naturalWidth / pImg.naturalHeight;
            resolve();
          };
          pImg.onerror = () => resolve();
        }
      } else {
        resolve();
      }
    } else {
      img.onload = () => {
        cfg.aspect = img.naturalWidth / img.naturalHeight;
        if (cfg.sliceAll && cfg.sliceAll.piecesImage) {
          const pImg = new Image();
          pImg.src = cfg.sliceAll.piecesImage;
          cfg.sliceAll.piecesImageObj = pImg; // keep reference for later use
          if (pImg.complete) {
            cfg.sliceAll.piecesAspect = pImg.naturalWidth / pImg.naturalHeight;
            resolve();
          } else {
            pImg.onload = () => {
              cfg.sliceAll.piecesAspect = pImg.naturalWidth / pImg.naturalHeight;
              resolve();
            };
            pImg.onerror = () => resolve();
          }
        } else {
          resolve();
        }
      };
      img.onerror = () => resolve();
    }
  })));
  return loadPromise;
}
