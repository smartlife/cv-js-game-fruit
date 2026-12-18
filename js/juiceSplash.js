const LIFE = 1.8;
const TAIL_END = Math.exp(-2.7);
const TAU = 2 * Math.PI;

// Keep the lab's three ovals, 1.2× spacing and 0.6× stretch. The configured
// fruit height and optional splashScale scale the entire cluster, including its spread and highlights.
// Motion is in pixels per real second, normalized by canvas height.
export function createJuiceSplash(fruit, hand, config, height, timeSpeed, now) {
  const vx = (0.76 * (hand.vx || 0) + 0.42 * (fruit.vx || 0) * timeSpeed) / height;
  const vy = (0.76 * (hand.vy || 0) + 0.42 * (fruit.vy || 0) * timeSpeed) / height;
  const impact = Math.hypot(vx, vy);
  const angle = impact > 0.01
    ? Math.atan2(vy, vx)
    : Math.atan2(hand.y - hand.prevY, hand.x - hand.prevX);
  const strength = Math.min(1.75, 0.67 + impact * 0.22);
  const drift = Math.min(0.1, impact * 0.021);
  const radius = 0.084 * (config.splashScale ?? 1) * (config.size / 0.15) * strength * (0.9 + Math.random() * 0.22);
  const ovals = Array.from({ length: 3 }, (_, index) => {
    const progress = index / 2;
    return {
      x: radius * 1.2 * (0.39 + progress * 0.88 + Math.random() * 0.32),
      y: radius * 1.2 * (index % 2 === 0 ? 1 : -1) * (0.22 + Math.random() * 0.50),
      size: radius * (1 - progress * 0.49) * (0.27 + Math.random() * 0.29),
      angle: -0.45 + Math.random() * 0.9,
    };
  });
  return {
    x: fruit.x / height + Math.cos(angle) * drift,
    y: fruit.y / height + Math.sin(angle) * drift,
    angle, radius, ovals, palette: config.juice,
    stretch: 1 + 0.6 * (0.55 + strength * 0.32),
    start: now, expires: now + LIFE * 1000,
  };
}

// Draw the overlapping ovals as one fill so their joins have no visible seams.
// A brief exponential flash gives way to a weaker exponential tail. Its final
// value is subtracted so it reaches zero at the 1.8 s cutoff.
export function drawJuiceSplash(ctx, splash, height, now) {
  const { x, y, radius, angle, stretch, ovals, palette, start, expires } = splash;
  if (now >= expires) return;
  const age = Math.max(0, (now - start) / 1000);
  const progress = age / LIFE;
  const tail = (Math.exp(-2.7 * progress) - TAIL_END) / (1 - TAIL_END);
  const bloom = height * (0.76 + 0.24 * (1 - Math.exp(-age * 38)));
  ctx.save();
  ctx.globalAlpha = 0.96 * (0.77 * Math.exp(-17 * progress) + 0.23 * tail);
  ctx.translate(x * height, y * height);
  ctx.rotate(angle);
  ctx.scale(stretch * bloom, bloom);
  const gradient = ctx.createLinearGradient(0, -radius, 0, radius);
  gradient.addColorStop(0, palette[0]);
  gradient.addColorStop(0.72, palette[1]);
  gradient.addColorStop(1, palette[2]);
  ctx.fillStyle = gradient;
  ctx.beginPath();
  ctx.ellipse(0, 0, radius * 0.87, radius * 0.87, 0, 0, TAU);
  ctx.closePath();
  for (const oval of ovals) {
    const width = oval.size * 1.25;
    ctx.moveTo(oval.x + width * Math.cos(oval.angle), oval.y + width * Math.sin(oval.angle));
    ctx.ellipse(oval.x, oval.y, width, oval.size, oval.angle, 0, TAU);
    ctx.closePath();
  }
  ctx.fill();
  ctx.fillStyle = '#ffffffa0';
  ctx.beginPath();
  ctx.ellipse(-radius * 0.22, -radius * 0.39, radius * 0.33, radius * 0.09, -0.15, 0, TAU);
  ctx.fill();
  ctx.restore();
}
