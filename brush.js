(() => {
  'use strict';

  function randomFrom(seed) {
    let state = seed >>> 0;
    return () => {
      state = (Math.imul(1664525, state) + 1013904223) >>> 0;
      return state / 4294967296;
    };
  }

  const clamp = (n, low, high) => Math.max(low, Math.min(n, high));

  function pigment(color) {
    const hex = /^#([0-9a-f]{3}|[0-9a-f]{6})$/i.exec(color);
    if (hex) {
      const digits = hex[1].length === 3 ? [...hex[1]].map(c => c + c).join('') : hex[1];
      return [0, 2, 4].map(i => parseInt(digits.slice(i, i + 2), 16));
    }
    const rgb = /^rgba?\(\s*(\d+)\s*,\s*(\d+)\s*,\s*(\d+)/i.exec(color);
    return rgb ? rgb.slice(1).map(Number) : [44, 71, 110];
  }

  function mix(rgb, other, amount) {
    return rgb.map((v, i) => Math.round(v + (other[i] - v) * amount));
  }

  // Measure once so that sparse mouse events and dense touch events lay down
  // the same length of paint. Duplicate points are common on pointerup.
  function measure(points) {
    const marks = [{ ...points[0], d: 0 }];
    for (let i = 1; i < points.length; i++) {
      const last = marks[marks.length - 1];
      const pt = points[i];
      const delta = Math.hypot(pt.x - last.x, pt.y - last.y);
      if (delta > 0.01) marks.push({ ...pt, d: last.d + delta });
    }
    return marks;
  }

  function sampler(marks) {
    let i = 1;
    return d => {
      const max = marks.length - 1;
      if (!max) return { ...marks[0], angle: -0.48 };
      while (i < max && marks[i].d < d) i++;
      const a = marks[i - 1], b = marks[i];
      const t = clamp((d - a.d) / (b.d - a.d), 0, 1);
      return {
        x: a.x + (b.x - a.x) * t,
        y: a.y + (b.y - a.y) * t,
        p: (a.p || 0.5) + ((b.p || 0.5) - (a.p || 0.5)) * t,
        angle: Math.atan2(b.y - a.y, b.x - a.x)
      };
    };
  }

  function draw(ctx, points, color, width, seed, mode = 'oil') {
    if (!points.length || !(width > 0)) return;
    const marks = measure(points);
    const length = marks[marks.length - 1].d;
    const at = sampler(marks);
    const random = randomFrom(seed);
    const rgb = pigment(color);
    const lights = [255, 236, 170], darks = [27, 40, 55];
    const shades = [-0.45, -0.24, -0.09, 0, 0.13, 0.29, 0.49].map(t =>
      'rgb(' + mix(rgb, t < 0 ? darks : lights, Math.abs(t)).join(',') + ')'
    );
    const dash = mode === 'dash', swirl = mode === 'swirl';
    const spacing = Math.max(1.8, width * (dash ? 1.42 : 0.58));
    const phase = random() * 6.28;
    ctx.save();
    ctx.lineCap = 'round';
    for (let d = 0; d <= length; d += spacing) {
      const pt = at(d);
      const feather = length > width * 2
        ? 0.73 + 0.27 * Math.min(1, d / width, (length - d) / width)
        : 1;
      const breadth = width * feather * (0.69 + 0.53 * (pt.p || 0.5));
      const half = breadth * (0.39 + random() * 0.1);
      const reach = width * (dash ? 0.56 : 0.64) * (0.84 + random() * 0.25);
      const lean = swirl ? Math.sin(d / (width * 2.6) + phase) * 0.31 : 0;
      const curve = (swirl ? 0.38 : 0.12) * breadth * Math.sin(d / (width * 3) + phase);
      ctx.save();
      ctx.translate(pt.x, pt.y);
      ctx.rotate(pt.angle + lean + (random() - 0.5) * (dash ? 0.31 : 0.14));
      // A loaded flat brush leaves an asymmetric body with a raised edge.
      ctx.fillStyle = shades[random() > 0.66 ? 2 : 3];
      ctx.beginPath();
      ctx.moveTo(-reach, -half * 0.13);
      ctx.bezierCurveTo(-reach, -half * 0.82, -reach * 0.12, -half + curve, reach * 0.77, -half * 0.75);
      ctx.quadraticCurveTo(reach * 1.08, -half * 0.46, reach * 0.93, half * 0.22);
      ctx.bezierCurveTo(reach * 0.66, half * 0.8, -reach * 0.28, half + curve, -reach * 0.88, half * 0.62);
      ctx.closePath();
      ctx.fill();
      const hairs = Math.min(15, Math.max(5, Math.round(breadth * 0.63)));
      for (let j = 0; j < hairs; j++) {
        const v = (j + random() * 0.65) / hairs;
        const y = (v * 2 - 1) * half * 0.91;
        const start = -reach * (0.42 + random() * 0.6);
        const end = reach * (0.36 + random() * 0.64);
        ctx.strokeStyle = shades[j === 1 ? 6 : Math.floor(random() * shades.length)];
        ctx.lineWidth = Math.max(0.36, breadth * (0.024 + random() * 0.043));
        ctx.beginPath();
        ctx.moveTo(start, y + (random() - 0.5) * half * 0.22);
        ctx.quadraticCurveTo(0, y + curve, end, y - half * 0.11);
        ctx.stroke();
      }
      ctx.restore();
    }
    ctx.restore();
  }

  function reply(points, color, width, seed, mode, W, H) {
    const random = randomFrom(seed ^ 0xafe277);
    const marks = measure(points.length ? points : [{ x: W / 2, y: H / 2 }]);
    const length = marks[marks.length - 1].d;
    const side = Math.min(W, H);
    const gap = Math.min(side * 0.06, Math.max(width * 1.35, side * 0.014));
    const span = clamp(length * (0.64 + random() * 0.18), gap * 2.5, side * 0.32);
    const end = length * (0.87 + random() * 0.13);
    const start = Math.max(0, end - span);
    const traced = end - start;
    const direction = random() * Math.PI * 2;
    const preferredSide = random() < 0.5 ? -1 : 1;
    const shoulder = mode === 'swirl' ? 0.68 : mode === 'dash' ? 0.18 : 0.4;
    const margin = Math.min(width * 1.1, side * 0.06);
    const steps = Math.max(12, Math.ceil(span / 3));
    const at = sampler(marks), behind = sampler(marks), ahead = sampler(marks);
    const frames = [];
    let leftOverflow = 0, rightOverflow = 0;
    function overflow(x, y) {
      return Math.max(0, margin-x, x-W+margin) + Math.max(0, margin-y, y-H+margin);
    }
    for (let i = 0; i <= steps; i++) {
      const t = i / steps, arch = Math.sin(Math.PI * t);
      const d = start + traced * t;
      const pt = at(d);
      // Averaging the tangent over a brush-sized interval follows curves and
      // softens abrupt reversals, where a unit normal would flip in one step.
      const lo = Math.max(0, d - gap), hi = Math.min(length, d + gap);
      const a = behind(lo), b = ahead(hi);
      const tx = hi > lo ? (b.x - a.x) / (hi - lo) : Math.cos(direction);
      const ty = hi > lo ? (b.y - a.y) / (hi - lo) : Math.sin(direction);
      // A tap or tiny flick opens into a short, tapered comma.
      const advance = (span - traced) * t;
      const x = pt.x + tx * advance, y = pt.y + ty * advance;
      const offset = gap * (0.84 + shoulder * arch + 0.16 * t);
      const dx = -ty * offset, dy = tx * offset;
      const pressure = (0.3 + 0.7 * (pt.p ?? 0.5)) * (0.35 + 0.65 * arch);
      frames.push({x, y, dx, dy, p:pressure});
      leftOverflow += overflow(x + dx, y + dy);
      rightOverflow += overflow(x - dx, y - dy);
    }
    // Choose the side using the entire gesture, including a bend near an edge.
    const sign = leftOverflow === rightOverflow ? preferredSide : leftOverflow < rightOverflow ? 1 : -1;
    const response = frames.map(({x,y,dx,dy,p}) => ({x:x+sign*dx,y:y+sign*dy,p}));
    const xs = response.map(pt => pt.x), ys = response.map(pt => pt.y);
    const shiftX = clamp(0, margin - Math.min(...xs), W - margin - Math.max(...xs));
    const shiftY = clamp(0, margin - Math.min(...ys), H - margin - Math.max(...ys));
    for (const pt of response) { pt.x += shiftX; pt.y += shiftY; }
    const rgb = pigment(color);
    const warm = rgb[0] >= rgb[2];
    const accent = warm ? [255, 210, 90] : [75, 167, 184];
    const tone = mix(rgb, accent, 0.28 + random() * 0.37);
    return {
      points: response,
      color: '#' + tone.map(v => v.toString(16).padStart(2, '0')).join(''),
      width: width * (0.83 + random() * 0.28),
      seed: Math.floor(random() * 4294967296),
      mode
    };
  }

  window.VGBrush = { draw, reply };
})();
