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
    const at = sampler(marks);
    const length = marks[marks.length - 1].d;
    const side = Math.min(W, H);
    const span = clamp(length * (0.55 + random() * 0.27), side * 0.046, side * 0.26);
    const end = length * (0.7 + random() * 0.3);
    const start = Math.max(0, end - span);
    const anchor = at(start);
    const angle = length > 0 ? anchor.angle : random() * Math.PI * 2;
    const nx = -Math.sin(angle), ny = Math.cos(angle);
    const gap = Math.min(side * 0.09, Math.max(width * 1.38, side * 0.019));
    const margin = Math.min(width, side * 0.05);
    let sign = random() > 0.5 ? 1 : -1;
    if (anchor.x + nx * gap * sign < margin || anchor.x + nx * gap * sign > W - margin ||
        anchor.y + ny * gap * sign < margin || anchor.y + ny * gap * sign > H - margin) sign *= -1;
    const response = [];
    // Echo the contour in a local parallel arc. A tap becomes a short curl.
    const steps = Math.max(12, Math.ceil(span / 3));
    for (let i = 0; i <= steps; i++) {
      const t = i / steps, arch = Math.sin(Math.PI * t);
      const pt = at(start + (end - start) * t);
      const bend = sign * gap * (0.76 + (mode === 'swirl' ? 1.04 : 0.63) * arch);
      const extension = (span - (end - start)) * t;
      const x = pt.x + nx * bend + Math.cos(angle) * extension;
      const y = pt.y + ny * bend + Math.sin(angle) * extension;
      response.push({ x, y, p: 0.35 + 0.48 * arch });
    }
    // Slide the whole stroke back onto the paper at an edge or corner.
    // Clamping each point separately can flatten a curved reply into a dot.
    const xs = response.map(p => p.x), ys = response.map(p => p.y);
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
