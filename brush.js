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
      while (i > 1 && marks[i-1].d > d) i--;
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

  // OKLab keeps comparisons between pale yellow, dark blue and neutral paint perceptual.
  function lab(rgb) {
    const [r,g,b] = rgb.map(v => v <= 10.31475 ? v / 3294.6 : ((v / 255 + .055) / 1.055) ** 2.4);
    const l = Math.cbrt(.4122214708*r + .5363325363*g + .0514459929*b);
    const m = Math.cbrt(.2119034982*r + .6806995451*g + .1073969566*b);
    const s = Math.cbrt(.0883024619*r + .2817188376*g + .6299787005*b);
    return {L:.2104542553*l + .793617785*m - .0040720468*s,
      a:1.9779984951*l - 2.428592205*m + .4505937099*s,
      b:.0259040371*l + .7827717662*m - .808675766*s};
  }

  const hexColor = rgb => '#' + rgb.map(v=>v.toString(16).padStart(2,'0')).join('');

  function replyPaint(color, palette, ground, seed) {
    const user=pigment(color), ink=lab(user), paper=lab(ground);
    const tones=palette.map(([,hex])=>{const rgb=pigment(hex);return {rgb,...lab(rgb)};});
    // Close values need separation. Already distinct marks can echo in a nearer value.
    // A fresh load varies in value, but stays in the painting's palette.
    const paint=randomFrom(seed ^ 0x3b7126d1);
    const variation=(paint()-.5)*.22;
    const chroma=Math.hypot(ink.a,ink.b);
    const gap=ink.L-paper.L;
    const desired=Math.abs(gap)<.18 ? paper.L+(paper.L<.58 ? .23 : -.23) : ink.L-Math.sign(gap)*.07;
    function closest(target, value, forBody) {
      let best=tones[0], bestScore=Infinity;
      for(const tone of tones) {
        const hueDistance=Math.hypot(tone.a-target.a,tone.b-target.b);
        let score=1.45*hueDistance+Math.abs(tone.L-value);
        if(forBody) {
          const separation=Math.hypot(tone.L-ink.L,tone.a-ink.a,tone.b-ink.b);
          score+=1.75*Math.max(0,chroma-Math.hypot(tone.a,tone.b));
          score+=4.1*Math.max(0,.14-separation)+2.65*Math.max(0,.19-Math.abs(tone.L-paper.L));
        }
        if(score<bestScore){best=tone;bestScore=score;}
      }
      return best;
    }
    const localHue={a:.72*ink.a+.28*paper.a,b:.72*ink.b+.28*paper.b};
    const companion=closest(localHue,clamp(desired+variation,.08,.94),true);
    const rgb=mix(companion.rgb,user,.08+.13*paint());
    const body=lab(rgb);
    const light=closest(body,Math.min(.97,body.L+.22));
    const dark=closest(body,Math.max(.04,body.L-.22));
    return {color:hexColor(rgb),texture:{
      version:2,
      light:hexColor(mix(light.rgb,[255,249,227],.22)),
      dark:hexColor(mix(dark.rgb,[25,29,37],.20))
    }};
  }

  // The load of paint travels with the brush. Its ridges follow the curve
  // continuously instead of restarting at every stamp.
  function paintRibbon(ctx, marks, color, width, seed, mode, texture) {
    const at=sampler(marks), length=marks[marks.length-1].d;
    const steps=Math.max(2,Math.ceil(length/Math.max(1.5,width*.23)));
    const nodes=[];
    for(let i=0;i<=steps;i++) nodes.push(at(length*i/steps));
    const phase=randomFrom(seed)()*Math.PI*2;
    const edge=(pt,k)=>[pt.x+pt.nx*pt.radius*k,pt.y+pt.ny*pt.radius*k];
    for(let i=0;i<nodes.length;i++) {
      const pt=nodes[i], prev=nodes[Math.max(0,i-1)], next=nodes[Math.min(steps,i+1)];
      const dx=next.x-prev.x, dy=next.y-prev.y, magnitude=Math.hypot(dx,dy)||1;
      pt.nx=-dy/magnitude; pt.ny=dx/magnitude;
      const t=i/steps;
      // Saved pressure includes the tender entry and lifted tip of the reply.
      pt.radius=width*(.10+.56*pt.p)*(.96+.04*Math.sin(phase+length*t/width*1.8));
    }
    ctx.save();
    ctx.fillStyle=color;ctx.beginPath();
    for(let i=0;i<=steps;i++) {
      const xy=edge(nodes[i],-1);
      if(i===0)ctx.moveTo(...xy);else ctx.lineTo(...xy);
    }
    for(let i=steps;i>=0;i--)ctx.lineTo(...edge(nodes[i],1));
    ctx.closePath();ctx.fill();
    const random=randomFrom(seed);
    const ribs=Math.max(5,Math.min(16,Math.round(width*.48)));
    ctx.lineCap='round';ctx.lineJoin='round';
    for(let j=0;j<ribs;j++){
      const lane=-.94+1.88*(j+.35*random())/ribs;
      const wave=phase+random()*Math.PI*2;
      const start=Math.floor(steps*.09*random()), end=steps-Math.floor(steps*.10*random());
      ctx.strokeStyle=j%3===0 ? texture.dark : texture.light;
      ctx.globalAlpha=.26+random()*.54;
      ctx.lineWidth=Math.max(.55,width*(.027+.028*random()));
      ctx.beginPath();
      for(let i=start;i<=end;i++){
        const wiggle=(mode==='swirl' ? .11 : .055)*Math.sin(wave+i/steps*4.5);
        const xy=edge(nodes[i],lane+wiggle);
        if(i===start)ctx.moveTo(...xy);else ctx.lineTo(...xy);
      }
      ctx.stroke();
    }
    ctx.restore();
  }

  // Work in short overlapping loads of paint. Their spacing and bristle paths
  // are seeded by distance so extending a gesture leaves earlier ridges still.
  function paintImpasto(ctx, marks, color, width, seed, mode, texture) {
    const at = sampler(marks), random = randomFrom(seed);
    const length = marks[marks.length - 1].d;
    const dash = mode === 'dash', swirl = mode === 'swirl';
    const rgb = pigment(color);
    const light = texture.light ? pigment(texture.light) : mix(rgb, [255, 248, 201], .55);
    const dark = texture.dark ? pigment(texture.dark) : mix(rgb, [23, 36, 54], .54);
    const paints = [-.8, -.38, -.15, 0, .18, .48, .9].map(amount =>
      hexColor(mix(rgb, amount < 0 ? dark : light, Math.abs(amount)))
    );
    const hairCount = clamp(Math.round(width * .52), 5, 17);
    const grain = Math.max(1, width * .19);
    ctx.save();
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    let start = -.46 * width;
    while (start < length) {
      const size = width * (dash ? 1.05 + .46 * random() : 4.3 + 2.8 * random());
      const remaining = length + .56 * width - start;
      const span = remaining < size + .45 * width ? remaining : size;
      const steps = Math.max(6, Math.ceil(span / grain));
      const nodes = [];
      const tilt = random() - .5;
      const amplitude = swirl ? .28 + random() * .18 : .047;
      const dab = dash || span < width * 1.7;
      for (let i = 0; i <= steps; i++) {
        const t = i / steps;
        const d = start + span * t;
        const pt = at(clamp(d, 0, length));
        const extension = d - clamp(d, 0, length);
        const radius = width * (.22 + .46 * (pt.p ?? .5));
        const belly = Math.sin(Math.PI * Math.pow(t, .84));
        const taper = dab ? Math.pow(belly, .47) :
          Math.pow(Math.min(1, t * span / (.43 * width), (1 - t) * span / (.93 * width)), .55);
        const curl = dab ? .14 * belly + tilt * (t - .5) * .52 :
          amplitude * (Math.sin(t * Math.PI * 2) * belly + tilt * belly);
        nodes.push({
          x:pt.x + Math.cos(pt.angle) * extension,
          y:pt.y + Math.sin(pt.angle) * extension,
          bend:width * curl,
          radius:radius * (.74 + .34 * belly + .12 * random()) * taper
        });
      }
      for (let i = 0; i <= steps; i++) {
        const a = nodes[Math.max(0,i-1)], b = nodes[Math.min(steps,i+1)];
        const scale = Math.hypot(b.x-a.x,b.y-a.y) || 1;
        nodes[i].nx = (a.y-b.y)/scale;
        nodes[i].ny = (b.x-a.x)/scale;
      }
      ctx.beginPath();
      for (const side of [-1,1]) {
        for (let k = 0; k <= steps; k++) {
          const pt = nodes[side < 0 ? k : steps-k];
          const offset = pt.bend + side * pt.radius * (.76 + random() * .16);
          ctx.lineTo(pt.x + pt.nx * offset, pt.y + pt.ny * offset);
        }
      }
      ctx.fillStyle = paints[2 + Math.floor(random()*3)];
      ctx.fill();
      for (let j = 0; j < hairCount; j++) {
        const lane = (j + random() * .72) * 2 / hairCount - 1;
        const ridge = j === 1 || j === hairCount - 2;
        const shade = ridge ? (j === 1 ? 6 : 0) : Math.floor(random() * paints.length);
        const from = Math.floor(random() * steps * .21);
        const to = steps - Math.floor(random() * steps * .24);
        const phase = random() * Math.PI * 2;
        ctx.strokeStyle = paints[shade];
        ctx.lineWidth = Math.max(.5, width * (.019 + random() * .054));
        ctx.beginPath();
        for (let i = from; i <= to; i++) {
          const pt = nodes[i];
          const drift = .1 * Math.sin(phase + i * .42) + random() * .08;
          const offset = pt.bend + pt.radius * (lane + drift);
          ctx.lineTo(pt.x + pt.nx * offset, pt.y + pt.ny * offset);
        }
        ctx.stroke();
      }
      if (span === remaining) break;
      start += size + width * (dash ? .13 : -1);
    }
    ctx.restore();
  }

  function draw(ctx, points, color, width, seed, mode = 'oil', texture) {
    if (!points.length || !(width > 0)) return;
    const marks = measure(points);
    if (texture?.version === 2) {
      paintImpasto(ctx, marks, color, width, seed, mode, texture);
      return;
    }
    const length = marks[marks.length - 1].d;
    if(texture && mode!=='dash' && length>0) {
      paintRibbon(ctx,marks,color,width,seed,mode,texture);
      return;
    }
    const at = sampler(marks);
    const random = randomFrom(seed);
    const rgb = pigment(color);
    const lights = texture ? pigment(texture.light) : [255, 236, 170];
    const darks = texture ? pigment(texture.dark) : [27, 40, 55];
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

  function reply(points, color, width, seed, mode, W, H, paint) {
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
    const finish=paint ? replyPaint(color,paint.palette,paint.sampleGround(response),seed) : {color,texture:{version:2}};
    return {
      points: response,
      ...finish,
      width: width * (0.83 + random() * 0.28),
      seed: Math.floor(random() * 4294967296),
      mode
    };
  }

  window.VGBrush = { draw, reply };
})();
