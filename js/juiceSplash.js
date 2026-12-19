const LIFE = 1.8;
const TAIL_END = Math.exp(-2.7);
const TAU = 2 * Math.PI;

const OPACITY = 0.76;

// Matching cubic segments let us blend a soft puddle and a broad cartoon
// splat without growing narrow spikes. Local coordinates follow the swipe.
const puddle = [
  [-96, 12], [-96,-10,-77,-17,-60,-24], [-43,-31,-47,-65,-15,-69],
  [9,-72,13,-44,37,-47], [58,-50,64,-64,85,-58],
  [115,-49,111,-6,89,10], [71,23,56,18,47,37],
  [35,63,11,75,-12,65], [-35,55,-30,36,-56,44],
  [-77,50,-87,37,-90,30]
];
const splat = [
  [-107,-22], [-105,-63,-62,-34,-43,-32], [-21,-30,-27,-88,8,-89],
  [44,-90,25,-22,55,-36], [82,-49,103,-42,106,-17],
  [111,16,54,5,57,29], [58,46,82,66,55,80],
  [26,95,10,39,-14,50], [-36,60,-57,98,-79,71],
  [-100,43,-57,23,-74,5],
];

// Cache the geometry once per hit. Detached beads move outward as it opens.
function outline(mix) {
  const path = new Path2D();
  for (let i = 0; i < puddle.length; i++) {
    const points = puddle[i].map((v, j) => v + (splat[i][j] - v) * mix);
    if (i === 0) path.moveTo(...points);
    else path.bezierCurveTo(...points);
  }
  path.bezierCurveTo(-93, 23 - 23 * mix, -96 - 12 * mix, 19 - 22 * mix,
    -96 - 11 * mix, 12 - 34 * mix);
  path.closePath();
  const rim = new Path2D();
  rim.rect(-120, -100, 240, 200);
  rim.addPath(path, new DOMMatrix().translate(-4, -16));
  return { shape: path, rim };
}

// Size follows fruit height, while gesture speed controls drift and stretch.
// Store numeric shape parameters so headless simulations need no canvas.
export function createJuiceSplash(fruit, hand, config, height, timeSpeed, now) {
  const vx = (0.76 * (hand.vx || 0) + 0.42 * (fruit.vx || 0) * timeSpeed) / height;
  const vy = (0.76 * (hand.vy || 0) + 0.42 * (fruit.vy || 0) * timeSpeed) / height;
  const impact = Math.hypot(vx, vy);
  // The hand sets direction even when the fruit travels against the cut.
  const speed = Math.hypot(hand.vx || 0, hand.vy || 0) / height;
  const dx = (hand.x ?? 0) - (hand.prevX ?? 0);
  const dy = (hand.y ?? 0) - (hand.prevY ?? 0);
  const angle = speed > 0.01 ? Math.atan2(hand.vy || 0, hand.vx || 0)
    : dx || dy ? Math.atan2(dy, dx) : Math.atan2(vy, vx);
  const reach = Math.min(1, speed / 3);
  const strength = Math.min(1.75, 0.67 + impact * 0.22);
  const drift = Math.min(0.1, impact * 0.021);
  const radius = 0.084 * (config.splashScale ?? 1) * (config.size / 0.15) * strength * (0.9 + Math.random() * 0.22);
  const mix = (15 + Math.floor(Math.random() * 36)) / 100;
  // Two forward beads and one trailing bead occupy separate sectors.
  // Sample once per cut so droplets never jitter during the fade.
  const side = Math.random() < 0.5 ? -1 : 1;
  const ovals = [0.22, -0.88, 2.48].map((base, i) => {
    const direction = side * (base + (Math.random() - 0.5) * 0.64);
    const distance = 1.12 + Math.random() * 0.22 + (i === 0 ? 0.12 : 0);
    return {
      x: 100 * distance * Math.cos(direction),
      y: 84 * distance * Math.sin(direction),
      size: 6 + Math.random() * 8,
      travel: 0.06 + Math.random() * 0.11 + (i === 0 ? reach * 0.14 : 0),
    };
  });
  return {
    x: fruit.x / height + Math.cos(angle) * drift,
    y: fruit.y / height + Math.sin(angle) * drift,
    angle, radius, mix, ovals, palette: config.juice,
    stretch: 1.04 + reach * 0.53 + Math.random() * 0.08,
    start: now, expires: now + LIFE * 1000,
  };
}

// One translucent fill, a darker lower lip and a curved glint keep the
// camera visible. The outline stays fixed throughout the 1.8 second fade.
export function drawJuiceSplash(ctx, splash, height, now, opacity = OPACITY) {
  const { x, y, radius, angle, stretch, mix, ovals, palette, start, expires } = splash;
  if (now >= expires) return;
  const age = Math.max(0, (now - start) / 1000);
  const tail = (Math.exp(-2.7 * age / LIFE) - TAIL_END) / (1 - TAIL_END);
  const alpha = opacity * (0.45 * Math.exp(-12 * age) + 0.55 * tail);
  const bloom = 1 - 0.42 * Math.exp(-age * 42);
  const scale = height * radius * bloom / 100;
  const { shape, rim } = splash.paths ??= outline(mix);
  ctx.save();
  ctx.translate(x * height, y * height);
  ctx.rotate(angle);
  // Grow forward along local X while keeping the back edge anchored.
  const extension = (stretch - 1) * (1 - Math.exp(-age * 28));
  ctx.translate(scale * extension * 75, 0);
  ctx.scale(scale * (1 + extension), scale);
  ctx.save();
  ctx.clip(shape);
  const fill = ctx.createLinearGradient(0, -85, 0, 65);
  fill.addColorStop(0, palette[0]);
  fill.addColorStop(0.43, palette[1]);
  fill.addColorStop(1, palette[2]);
  ctx.globalAlpha = alpha * (0.64 + 0.26 * mix);
  ctx.fillStyle = fill;
  ctx.fillRect(-120, -100, 240, 200);
  ctx.globalAlpha = alpha * 0.67;
  ctx.fillStyle = palette[2];
  ctx.fill(rim, 'evenodd');
  ctx.strokeStyle = palette[0];
  ctx.lineWidth = 5;
  ctx.stroke(shape);
  ctx.translate(-15 + mix * 23, -69 - mix * 20);
  ctx.beginPath();
  ctx.moveTo(-23, 30);
  ctx.bezierCurveTo(-20, 17, -12, 9, 0, 9);
  ctx.bezierCurveTo(7, 9, 7, 16, 1, 17);
  ctx.bezierCurveTo(-10, 19, -13, 25, -18, 33);
  ctx.quadraticCurveTo(-25, 38, -23, 30);
  ctx.globalAlpha = alpha;
  ctx.fillStyle = '#fffcec';
  ctx.fill();
  ctx.restore();
  const flight = 1 - Math.exp(-age * 18);
  for (const bead of ovals) {
    ctx.save();
    const spread = 1 + bead.travel * flight;
    ctx.translate(bead.x * spread, bead.y * spread);
    ctx.rotate(Math.atan2(bead.y, bead.x));
    ctx.scale(bead.size * (1 + mix * 0.4), bead.size);
    ctx.globalAlpha = alpha;
    ctx.fillStyle = palette[1];
    ctx.beginPath();
    ctx.arc(0, 0, 1, 0, TAU);
    ctx.fill();
    ctx.fillStyle = '#fffcec';
    ctx.beginPath();
    ctx.ellipse(-0.27, -0.41, 0.34, 0.16, -0.65, 0, TAU);
    ctx.fill();
    ctx.restore();
  }
  ctx.restore();
}
