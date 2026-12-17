import { useEffect, useRef } from 'react';

/**
 * Tło ekranu logowania: sieć świecących punktów w trzech warstwach głębi,
 * po której biegną iskry (impulsy przeskakujące od punktu do punktu).
 * Punkty przyciąga kursor, kliknięcie wypuszcza serię iskier.
 * Przy „ogranicz ruch” w systemie rysujemy jedną, nieruchomą klatkę.
 */
interface Node { x: number; y: number; vx: number; vy: number; z: number; flash: number; links: number[] }
interface Spark { path: number[]; seg: number; t: number; speed: number; hue: number }

/** Tempo tła (0.19.0): wolniej, „hipnotyzująco”. 1 = dawne tempo. */
const TEMPO = 0.4;

const COLORS = [[110, 231, 255], [91, 140, 255], [178, 107, 255]] as const;
const mix = (t: number) => {
  // Gradient marki: cyjan → niebieski → fiolet
  const k = Math.max(0, Math.min(1, t)) * 2;
  const [a, b] = k < 1 ? [COLORS[0], COLORS[1]] : [COLORS[1], COLORS[2]];
  const f = k < 1 ? k : k - 1;
  return [a[0] + (b[0] - a[0]) * f, a[1] + (b[1] - a[1]) * f, a[2] + (b[2] - a[2]) * f];
};

export default function SparkField() {
  const ref = useRef<HTMLCanvasElement>(null);

  useEffect(() => {
    const canvas = ref.current!;
    const ctx = canvas.getContext('2d')!;
    const reduced = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    let w = 0, h = 0, dpr = 1, linkDist = 150;
    let nodes: Node[] = [];
    let sparks: Spark[] = [];
    const mouse = { x: -9999, y: -9999, active: false };
    let raf = 0, last = performance.now(), spawnAcc = 0;

    const build = () => {
      dpr = Math.min(window.devicePixelRatio || 1, 2);
      w = canvas.clientWidth; h = canvas.clientHeight;
      canvas.width = Math.round(w * dpr); canvas.height = Math.round(h * dpr);
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      const count = Math.round(Math.min(140, Math.max(45, (w * h) / 11000)));
      linkDist = Math.max(110, Math.min(170, Math.sqrt((w * h) / count) * 1.35));
      nodes = Array.from({ length: count }, () => {
        const z = Math.random(); // 0 = daleko, 1 = blisko
        const sp = (0.06 + z * 0.18) * TEMPO;
        const a = Math.random() * Math.PI * 2;
        return { x: Math.random() * w, y: Math.random() * h, vx: Math.cos(a) * sp, vy: Math.sin(a) * sp, z, flash: 0, links: [] };
      });
      sparks = [];
    };

    const relink = () => {
      for (const n of nodes) n.links = [];
      for (let i = 0; i < nodes.length; i++) for (let j = i + 1; j < nodes.length; j++) {
        const a = nodes[i], b = nodes[j];
        if (Math.abs(a.z - b.z) > 0.55) continue; // łączymy tylko punkty z podobnej głębi
        const d = Math.hypot(a.x - b.x, a.y - b.y);
        if (d < linkDist) { a.links.push(j); b.links.push(i); }
      }
    };

    const spawn = (from?: number) => {
      const start = from ?? Math.floor(Math.random() * nodes.length);
      const path = [start];
      const hops = 3 + Math.floor(Math.random() * 6);
      for (let k = 0; k < hops; k++) {
        const cur = nodes[path[path.length - 1]];
        const options = cur.links.filter((l) => !path.includes(l));
        if (!options.length) break;
        path.push(options[Math.floor(Math.random() * options.length)]);
      }
      if (path.length > 1) sparks.push({ path, seg: 0, t: 0, speed: (0.9 + Math.random() * 1.1) * TEMPO, hue: Math.random() });
    };

    const step = (dt: number) => {
      for (const n of nodes) {
        n.x += n.vx * dt; n.y += n.vy * dt;
        if (n.x < -20) n.x = w + 20; else if (n.x > w + 20) n.x = -20;
        if (n.y < -20) n.y = h + 20; else if (n.y > h + 20) n.y = -20;
        if (mouse.active) {
          const dx = mouse.x - n.x, dy = mouse.y - n.y, d = Math.hypot(dx, dy);
          if (d < 180 && d > 1) { const f = (1 - d / 180) * 0.018 * (0.4 + n.z); n.x += dx * f; n.y += dy * f; }
        }
        n.flash = Math.max(0, n.flash - dt * 0.02 * TEMPO);
      }
      for (const s of sparks) {
        const a = nodes[s.path[s.seg]], b = nodes[s.path[s.seg + 1]];
        const len = Math.max(1, Math.hypot(b.x - a.x, b.y - a.y));
        s.t += (s.speed * dt * 4) / len;
        if (s.t >= 1) { b.flash = 1; s.seg++; s.t = 0; }
      }
      sparks = sparks.filter((s) => s.seg < s.path.length - 1);
      spawnAcc += dt;
      const every = (w < 700 ? 22 : 12) / TEMPO;
      while (spawnAcc > every) { spawnAcc -= every; if (sparks.length < 40) spawn(); }
    };

    const draw = () => {
      ctx.clearRect(0, 0, w, h);
      ctx.globalCompositeOperation = 'lighter';
      // Połączenia
      ctx.lineWidth = 1;
      for (let i = 0; i < nodes.length; i++) {
        const a = nodes[i];
        for (const j of a.links) {
          if (j < i) continue;
          const b = nodes[j];
          const d = Math.hypot(a.x - b.x, a.y - b.y);
          if (d > linkDist) continue;
          const [r, g, bl] = mix((a.x + b.x) / 2 / w);
          const alpha = (1 - d / linkDist) * (0.08 + 0.22 * ((a.z + b.z) / 2));
          ctx.strokeStyle = `rgba(${r | 0},${g | 0},${bl | 0},${alpha})`;
          ctx.beginPath(); ctx.moveTo(a.x, a.y); ctx.lineTo(b.x, b.y); ctx.stroke();
        }
      }
      // Linie do kursora
      if (mouse.active) {
        for (const n of nodes) {
          const d = Math.hypot(mouse.x - n.x, mouse.y - n.y);
          if (d < 160) {
            ctx.strokeStyle = `rgba(110,231,255,${(1 - d / 160) * 0.35})`;
            ctx.beginPath(); ctx.moveTo(n.x, n.y); ctx.lineTo(mouse.x, mouse.y); ctx.stroke();
          }
        }
      }
      // Punkty
      for (const n of nodes) {
        const [r, g, b] = mix(n.x / w);
        const rad = 0.8 + n.z * 1.9 + n.flash * 2.5;
        const glow = rad * (4 + n.flash * 6);
        const grd = ctx.createRadialGradient(n.x, n.y, 0, n.x, n.y, glow);
        grd.addColorStop(0, `rgba(${r | 0},${g | 0},${b | 0},${0.25 + n.z * 0.35 + n.flash * 0.4})`);
        grd.addColorStop(1, `rgba(${r | 0},${g | 0},${b | 0},0)`);
        ctx.fillStyle = grd;
        ctx.beginPath(); ctx.arc(n.x, n.y, glow, 0, Math.PI * 2); ctx.fill();
        ctx.fillStyle = `rgba(235,240,255,${0.45 + n.z * 0.5})`;
        ctx.beginPath(); ctx.arc(n.x, n.y, rad * 0.6, 0, Math.PI * 2); ctx.fill();
      }
      // Iskry: jasna głowa ze smugą wzdłuż połączenia
      for (const s of sparks) {
        const a = nodes[s.path[s.seg]], b = nodes[s.path[s.seg + 1]];
        const x = a.x + (b.x - a.x) * s.t, y = a.y + (b.y - a.y) * s.t;
        const tx = a.x + (b.x - a.x) * Math.max(0, s.t - 0.35), ty = a.y + (b.y - a.y) * Math.max(0, s.t - 0.35);
        const [r, g, bl] = mix(s.hue);
        const trail = ctx.createLinearGradient(tx, ty, x, y);
        trail.addColorStop(0, `rgba(${r | 0},${g | 0},${bl | 0},0)`);
        trail.addColorStop(1, `rgba(${r | 0},${g | 0},${bl | 0},0.95)`);
        ctx.strokeStyle = trail; ctx.lineWidth = 2;
        ctx.beginPath(); ctx.moveTo(tx, ty); ctx.lineTo(x, y); ctx.stroke();
        const halo = ctx.createRadialGradient(x, y, 0, x, y, 14);
        halo.addColorStop(0, 'rgba(255,255,255,0.95)');
        halo.addColorStop(0.25, `rgba(${r | 0},${g | 0},${bl | 0},0.7)`);
        halo.addColorStop(1, `rgba(${r | 0},${g | 0},${bl | 0},0)`);
        ctx.fillStyle = halo;
        ctx.beginPath(); ctx.arc(x, y, 14, 0, Math.PI * 2); ctx.fill();
      }
      ctx.globalCompositeOperation = 'source-over';
    };

    let relinkAcc = 0;
    const frame = (now: number) => {
      const dt = Math.min(3, (now - last) / 16.67); // w „klatkach” 60 Hz
      last = now;
      step(dt);
      relinkAcc += dt;
      if (relinkAcc > 10 / TEMPO) { relinkAcc = 0; relink(); }
      draw();
      raf = requestAnimationFrame(frame);
    };

    const onResize = () => { build(); relink(); if (reduced) draw(); };
    const onMove = (e: PointerEvent) => { mouse.x = e.clientX; mouse.y = e.clientY; mouse.active = true; };
    const onLeave = () => { mouse.active = false; };
    const onClick = (e: PointerEvent) => {
      if ((e.target as HTMLElement).closest('form')) return;
      // Seria iskier z punktów najbliżej kliknięcia
      const near = nodes.map((n, i) => [i, Math.hypot(n.x - e.clientX, n.y - e.clientY)] as const).sort((a, b) => a[1] - b[1]).slice(0, 6);
      for (const [i] of near) { nodes[i].flash = 1; spawn(i); spawn(i); }
    };

    build(); relink();
    if (reduced) { draw(); } else {
      // Kilka iskier od razu, żeby ekran nie startował pusty
      for (let i = 0; i < 12; i++) spawn();
      raf = requestAnimationFrame(frame);
      window.addEventListener('pointermove', onMove);
      window.addEventListener('pointerdown', onClick);
      document.addEventListener('pointerleave', onLeave);
    }
    window.addEventListener('resize', onResize);
    return () => {
      cancelAnimationFrame(raf);
      window.removeEventListener('resize', onResize);
      window.removeEventListener('pointermove', onMove);
      window.removeEventListener('pointerdown', onClick);
      document.removeEventListener('pointerleave', onLeave);
    };
  }, []);

  return <canvas ref={ref} className="spark-field" aria-hidden="true" />;
}
