import * as L from 'leaflet';

/** Od tylu przejazdów tą samą drogą kolor osiąga koniec skali */
export const HEAT_TOP = 60;

type Rgba = [number, number, number, number];
/**
 * Skala (kolor i krycie): niebieski (rzadko) → fiolet → róż → czerwień (często).
 * Krycie rośnie razem z liczbą przejazdów, więc pojedyncze trasy nie przyćmiewają codziennych.
 */
const RAMP: Rgba[] = [[92, 128, 255, 0.6], [168, 92, 240, 0.78], [240, 56, 130, 0.92], [255, 28, 36, 1]];
export const HEAT_CSS = `linear-gradient(90deg, ${RAMP.map((c) => `rgba(${c.join(',')})`).join(', ')})`;

function rampColor(v: number): Rgba {
  const x = Math.max(0, Math.min(1, v)) * (RAMP.length - 1);
  const i = Math.min(Math.floor(x), RAMP.length - 2);
  return [0, 1, 2, 3].map((k) => RAMP[i][k] + (RAMP[i + 1][k] - RAMP[i][k]) * (x - i)) as Rgba;
}

/** Grubość linii w pikselach: na zbliżeniu szersza, bo dokładność GPS to kilka metrów i ślady tej samej drogi się rozchodzą. */
const lineWidth = (zoom: number) => (zoom <= 10 ? 2.5 : zoom <= 13 ? 2.5 + (zoom - 10) * 0.6 : 4.3 * 1.32 ** (zoom - 13));

/** Najwięcej pikseli płótna (duże monitory, ekrany o wysokiej gęstości) */
const MAX_PIXELS = 5e6;

interface Line { xy: Float64Array; minX: number; minY: number; maxX: number; maxY: number }

/** Prywatne pola L.Renderer, z których korzystamy (ta sama mechanika co wbudowany L.Canvas). */
interface RendererInternals {
  _map: L.Map & { _animatingZoom?: boolean };
  _container: HTMLCanvasElement;
  _bounds?: L.Bounds;
}
const Base = L.Renderer as unknown as new (options?: L.RendererOptions) => L.Layer & RendererInternals;
const baseUpdate = (L.Renderer.prototype as unknown as { _update: () => void })._update;

/**
 * Heatmapa przejazdów. Każda jazda to jedno pociągnięcie półprzezroczystą linią, a krycie się sumuje,
 * więc przezroczystość piksela mówi, ile razy tamtędy przejechano. Potem zamieniamy ją na kolor ze skali.
 */
export class HeatLayer extends Base {
  private drives: Line[][];
  private top: number;

  /** drives: dla każdej jazdy lista odcinków [szerokość, długość]; maxPasses: najwięcej przejazdów w jednym miejscu */
  constructor(drives: [number, number][][][], maxPasses: number) {
    super({ padding: 0.2 });
    this.top = Math.max(2, Math.min(HEAT_TOP, maxPasses));
    // Współrzędne w skali 0–1 całego świata: przy zmianie powiększenia wystarczy mnożenie
    this.drives = drives.map((lines) => lines.map((pts) => {
      const xy = new Float64Array(pts.length * 2);
      const line: Line = { xy, minX: 1, minY: 1, maxX: 0, maxY: 0 };
      pts.forEach(([lat, lon], i) => {
        const p = L.CRS.EPSG3857.latLngToPoint(L.latLng(lat, lon), 0);
        const x = p.x / 256, y = p.y / 256;
        xy[i * 2] = x; xy[i * 2 + 1] = y;
        line.minX = Math.min(line.minX, x); line.maxX = Math.max(line.maxX, x);
        line.minY = Math.min(line.minY, y); line.maxY = Math.max(line.maxY, y);
      });
      return line;
    }));
  }

  _initContainer() {
    this._container = document.createElement('canvas');
    this._container.style.pointerEvents = 'none';
  }

  _destroyContainer() {
    this._container.remove();
  }

  _updatePaths() { /* wymagane przez L.Renderer; rysujemy w _update */ }

  _update() {
    if (this._map._animatingZoom && this._bounds) return;
    baseUpdate.call(this);
    this.draw();
  }

  private draw() {
    const map = this._map, canvas = this._container, b = this._bounds!;
    const min = b.min!, size = b.getSize();
    if (!size.x || !size.y) return;
    const ratio = Math.min(window.devicePixelRatio || 1, 2, Math.max(1, Math.sqrt(MAX_PIXELS / (size.x * size.y))));
    const w = Math.round(size.x * ratio), h = Math.round(size.y * ratio);
    L.DomUtil.setPosition(canvas, min);
    canvas.width = w; canvas.height = h;
    canvas.style.width = `${size.x}px`; canvas.style.height = `${size.y}px`;
    const ctx = canvas.getContext('2d', { willReadFrequently: true });
    if (!ctx) return;

    const zoom = map.getZoom();
    const world = map.options.crs!.scale(zoom) * ratio;
    const origin = map.getPixelOrigin();
    const ox = (origin.x + min.x) * ratio, oy = (origin.y + min.y) * ratio;
    const width = lineWidth(zoom) * ratio;

    // 1. Liczenie przejazdów w kanale przezroczystości: jedna jazda = jeden krok
    ctx.globalCompositeOperation = 'lighter';
    ctx.globalAlpha = 1 / this.top;
    ctx.strokeStyle = '#fff';
    ctx.lineWidth = width;
    ctx.lineJoin = ctx.lineCap = 'round';
    for (const lines of this.drives) {
      let any = false;
      ctx.beginPath();
      for (const l of lines) {
        if (l.maxX * world - ox < -width || l.minX * world - ox > w + width || l.maxY * world - oy < -width || l.minY * world - oy > h + width) continue;
        any = true;
        ctx.moveTo(l.xy[0] * world - ox, l.xy[1] * world - oy);
        for (let i = 2; i < l.xy.length; i += 2) ctx.lineTo(l.xy[i] * world - ox, l.xy[i + 1] * world - oy);
      }
      if (any) ctx.stroke();
    }

    // 2. Liczba przejazdów → kolor (skala logarytmiczna, żeby pojedyncze trasy też było widać)
    const lut = new Uint8ClampedArray(256 * 4);
    for (let a = 1; a < 256; a++) {
      const passes = (a / 255) * this.top;
      const [r, g, bl, alpha] = rampColor(Math.log(Math.max(1, passes)) / Math.log(this.top));
      lut.set([r, g, bl, Math.min(1, passes) * alpha * 255], a * 4);
    }
    const img = ctx.getImageData(0, 0, w, h), d = img.data;
    for (let i = 3; i < d.length; i += 4) {
      const a = d[i];
      if (!a) continue;
      const k = a * 4;
      d[i - 3] = lut[k]; d[i - 2] = lut[k + 1]; d[i - 1] = lut[k + 2]; d[i] = lut[k + 3];
    }
    ctx.putImageData(img, 0, 0);

    // 3. Poświata: pomniejszona kopia rozciągnięta pod spodem (działa też tam, gdzie płótno nie ma filtra blur)
    const small = document.createElement('canvas');
    small.width = Math.max(1, Math.round(w / (6 * ratio))); small.height = Math.max(1, Math.round(h / (6 * ratio)));
    const sctx = small.getContext('2d');
    if (!sctx) return;
    sctx.drawImage(canvas, 0, 0, small.width, small.height);
    ctx.globalCompositeOperation = 'destination-over';
    ctx.globalAlpha = 0.6;
    ctx.imageSmoothingQuality = 'high';
    ctx.drawImage(small, 0, 0, w, h);
  }
}
