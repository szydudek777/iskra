import { useEffect, useRef } from 'react';

/**
 * Tło ekranu logowania: trójwymiarowa sieć świecących punktów, po której biegną iskry
 * (impulsy przeskakujące od punktu do punktu). Cała przestrzeń powoli się obraca,
 * a ruch kursora (lub telefonu) lekko ją przechyla. Kliknięcie wypuszcza serię iskier.
 * Przy „ogranicz ruch” w systemie rysujemy jedną, nieruchomą klatkę.
 */
interface Node {
  x: number; y: number; z: number; vx: number; vy: number; vz: number; flash: number; links: number[];
  /** Rzut na ekran: pozycja, skala perspektywy i bliskość (0 = daleko, 1 = blisko) */
  px: number; py: number; ps: number; d: number;
}
interface Spark { path: number[]; seg: number; t: number; speed: number; hue: number }

/** Tempo tła (0.19.0): wolniej, „hipnotyzująco”. 1 = dawne tempo. */
const TEMPO = 0.4;
/** Pełny obrót przestrzeni trwa ok. 4 minut. */
const SPIN = (Math.PI * 2) / (240 * 60);
/** Odległość kamery (perspektywa): mniejsza = mocniejsze 3D. */
const FOCAL = 900;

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
    let w = 0, h = 0, dpr = 1, linkDist = 150, bx = 1, by = 1, bz = 1;
    let yaw = Math.random() * Math.PI * 2, tiltX = 0, tiltY = 0;
    let nodes: Node[] = [];
    let sparks: Spark[] = [];
    const mouse = { x: -9999, y: -9999, active: false };
    let raf = 0, last = performance.now(), spawnAcc = 0;

    const build = () => {
      dpr = Math.min(window.devicePixelRatio || 1, 2);
      w = canvas.clientWidth; h = canvas.clientHeight;
      canvas.width = Math.round(w * dpr); canvas.height = Math.round(h * dpr);
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      const count = Math.round(Math.min(170, Math.max(60, (w * h) / 9000)));
      // Prostopadłościan szerszy niż kadr: przy obrocie zawsze wypełnia ekran
      bx = w * 0.62; by = h * 0.62; bz = Math.max(w, h) * 0.62;
      linkDist = Math.cbrt((8 * bx * by * bz) / count) * 1.25;
      nodes = Array.from({ length: count }, () => {
        const sp = (0.08 + Math.random() * 0.16) * TEMPO;
        const a = Math.random() * Math.PI * 2, b = Math.acos(Math.random() * 2 - 1);
        return {
          x: (Math.random() * 2 - 1) * bx, y: (Math.random() * 2 - 1) * by, z: (Math.random() * 2 - 1) * bz,
          vx: Math.cos(a) * Math.sin(b) * sp, vy: Math.sin(a) * Math.sin(b) * sp, vz: Math.cos(b) * sp,
          flash: 0, links: [], px: 0, py: 0, ps: 1, d: 0.5,
        };
      });
      sparks = [];
    };

    const relink = () => {
      for (const n of nodes) n.links = [];
      for (let i = 0; i < nodes.length; i++) for (let j = i + 1; j < nodes.length; j++) {
        const a = nodes[i], b = nodes[j];
        const d = Math.hypot(a.x - b.x, a.y - b.y, a.z - b.z);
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

    /** Rzut perspektywiczny: obrót wokół osi pionowej (yaw + przechył) i poziomej. */
    const project = () => {
      const cy = Math.cos(yaw + tiltY), sy = Math.sin(yaw + tiltY), cx = Math.cos(tiltX), sx = Math.sin(tiltX);
      for (const n of nodes) {
        const x1 = n.x * cy + n.z * sy, z1 = -n.x * sy + n.z * cy;
        const y2 = n.y * cx - z1 * sx, z2 = n.y * sx + z1 * cx;
        // Punkt za kamerą (lub tuż przy niej) dawał ujemną skalę, a ujemny promień gradientu
        // rzucał wyjątek i zatrzymywał animację (0.26.4). Taki punkt ukrywamy: ps = 0.
        const den = FOCAL + z2 + bz * 0.35;
        const ps = den > FOCAL * 0.25 ? FOCAL / den : 0;
        n.px = w / 2 + x1 * ps; n.py = h / 2 + y2 * ps; n.ps = ps;
        n.d = Math.max(0, Math.min(1, 0.5 - z2 / (2 * bz)));
      }
    };

    const step = (dt: number) => {
      for (const n of nodes) {
        n.x += n.vx * dt; n.y += n.vy * dt; n.z += n.vz * dt;
        if (n.x < -bx) n.x += 2 * bx; else if (n.x > bx) n.x -= 2 * bx;
        if (n.y < -by) n.y += 2 * by; else if (n.y > by) n.y -= 2 * by;
        if (n.z < -bz) n.z += 2 * bz; else if (n.z > bz) n.z -= 2 * bz;
        n.flash = Math.max(0, n.flash - dt * 0.02 * TEMPO);
      }
      // Obrót przestrzeni i przechył za kursorem (płynnie doganiany)
      yaw += SPIN * dt;
      const tx = mouse.active ? ((mouse.y / h) - 0.5) * -0.35 : 0, ty = mouse.active ? ((mouse.x / w) - 0.5) * 0.5 : 0;
      tiltX += (tx - tiltX) * 0.02 * dt; tiltY += (ty - tiltY) * 0.02 * dt;
      project();
      for (const s of sparks) {
        const a = nodes[s.path[s.seg]], b = nodes[s.path[s.seg + 1]];
        const len = Math.max(1, Math.hypot(b.x - a.x, b.y - a.y, b.z - a.z));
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
          if (!a.ps || !b.ps) continue;
          const d = Math.hypot(a.x - b.x, a.y - b.y, a.z - b.z);
          if (d > linkDist) continue;
          const [r, g, bl] = mix((a.px + b.px) / 2 / w);
          const dd = (a.d + b.d) / 2;
          const alpha = (1 - d / linkDist) * (0.04 + 0.3 * dd * dd);
          ctx.lineWidth = 0.5 + dd * 1.1;
          ctx.strokeStyle = `rgba(${r | 0},${g | 0},${bl | 0},${alpha})`;
          ctx.beginPath(); ctx.moveTo(a.px, a.py); ctx.lineTo(b.px, b.py); ctx.stroke();
        }
      }
      // Linie do kursora
      if (mouse.active) {
        for (const n of nodes) {
          const d = Math.hypot(mouse.x - n.px, mouse.y - n.py);
          if (n.ps && d < 160 && n.d > 0.45) {
            ctx.lineWidth = 1;
            ctx.strokeStyle = `rgba(110,231,255,${(1 - d / 160) * 0.35 * n.d})`;
            ctx.beginPath(); ctx.moveTo(n.px, n.py); ctx.lineTo(mouse.x, mouse.y); ctx.stroke();
          }
        }
      }
      // Punkty
      for (const n of nodes) {
        if (!n.ps || n.px < -60 || n.px > w + 60 || n.py < -60 || n.py > h + 60) continue;
        const [r, g, b] = mix(n.px / w);
        const rad = (0.5 + n.d * 2.2 + n.flash * 2.5) * n.ps;
        const glow = rad * (4 + n.flash * 6);
        const grd = ctx.createRadialGradient(n.px, n.py, 0, n.px, n.py, glow);
        grd.addColorStop(0, `rgba(${r | 0},${g | 0},${b | 0},${0.12 + n.d * 0.5 + n.flash * 0.4})`);
        grd.addColorStop(1, `rgba(${r | 0},${g | 0},${b | 0},0)`);
        ctx.fillStyle = grd;
        ctx.beginPath(); ctx.arc(n.px, n.py, glow, 0, Math.PI * 2); ctx.fill();
        ctx.fillStyle = `rgba(235,240,255,${0.25 + n.d * 0.7})`;
        ctx.beginPath(); ctx.arc(n.px, n.py, rad * 0.6, 0, Math.PI * 2); ctx.fill();
      }
      // Iskry: jasna głowa ze smugą wzdłuż połączenia
      for (const s of sparks) {
        const a = nodes[s.path[s.seg]], b = nodes[s.path[s.seg + 1]];
        if (!a.ps || !b.ps) continue;
        const x = a.px + (b.px - a.px) * s.t, y = a.py + (b.py - a.py) * s.t;
        const tx = a.px + (b.px - a.px) * Math.max(0, s.t - 0.35), ty = a.py + (b.py - a.py) * Math.max(0, s.t - 0.35);
        const depth = a.d + (b.d - a.d) * s.t, sc = a.ps + (b.ps - a.ps) * s.t, hr = 14 * sc;
        const [r, g, bl] = mix(s.hue);
        const trail = ctx.createLinearGradient(tx, ty, x, y);
        trail.addColorStop(0, `rgba(${r | 0},${g | 0},${bl | 0},0)`);
        trail.addColorStop(1, `rgba(${r | 0},${g | 0},${bl | 0},0.95)`);
        ctx.strokeStyle = trail; ctx.lineWidth = 2 * sc; ctx.globalAlpha = 0.35 + depth * 0.65;
        ctx.beginPath(); ctx.moveTo(tx, ty); ctx.lineTo(x, y); ctx.stroke();
        const halo = ctx.createRadialGradient(x, y, 0, x, y, hr);
        halo.addColorStop(0, 'rgba(255,255,255,0.95)');
        halo.addColorStop(0.25, `rgba(${r | 0},${g | 0},${bl | 0},0.7)`);
        halo.addColorStop(1, `rgba(${r | 0},${g | 0},${bl | 0},0)`);
        ctx.fillStyle = halo;
        ctx.beginPath(); ctx.arc(x, y, hr, 0, Math.PI * 2); ctx.fill();
        ctx.globalAlpha = 1;
      }
      ctx.globalCompositeOperation = 'source-over';
    };

    let relinkAcc = 0;
    const frame = (now: number) => {
      const dt = Math.min(3, (now - last) / 16.67); // w „klatkach” 60 Hz
      last = now;
      // Następna klatka zamówiona przed rysowaniem: pojedynczy błąd nie zatrzyma już tła
      raf = requestAnimationFrame(frame);
      step(dt);
      relinkAcc += dt;
      if (relinkAcc > 10 / TEMPO) { relinkAcc = 0; relink(); }
      draw();
    };

    const onResize = () => { build(); relink(); project(); if (reduced) draw(); };
    const onMove = (e: PointerEvent) => { mouse.x = e.clientX; mouse.y = e.clientY; mouse.active = true; };
    const onLeave = () => { mouse.active = false; };
    const onClick = (e: PointerEvent) => {
      if ((e.target as HTMLElement).closest('form')) return;
      // Seria iskier z punktów najbliżej kliknięcia
      const near = nodes.map((n, i) => [i, n.ps ? Math.hypot(n.px - e.clientX, n.py - e.clientY) - n.d * 40 : Infinity] as const).sort((a, b) => a[1] - b[1]).slice(0, 6);
      for (const [i] of near) { nodes[i].flash = 1; spawn(i); spawn(i); }
    };

    build(); relink(); project();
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
