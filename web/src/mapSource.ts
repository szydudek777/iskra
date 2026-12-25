import { PMTiles, type RangeResponse } from 'pmtiles';

/**
 * Dwa pliki mapy jako jedno źródło: przegląd (cały świat, tylko małe zbliżenia) i plik szczegółowy
 * (np. Polska, wszystkie zbliżenia). Sam plik szczegółowy ma przy oddaleniu tylko kafelki stykające się
 * z jego obszarem, więc na szerokim ekranie reszta mapy byłaby pusta.
 * Gdy pliku przeglądowego nie ma na serwerze, działa sam plik szczegółowy.
 */
export class LayeredPMTiles extends PMTiles {
  private overview: PMTiles;
  private overviewMissing = false;

  constructor(detailUrl: string, overviewUrl: string) {
    super(detailUrl);
    this.overview = new PMTiles(overviewUrl);
  }

  async getZxy(z: number, x: number, y: number, signal?: AbortSignal): Promise<RangeResponse | undefined> {
    if (!this.overviewMissing) {
      try {
        const header = await this.overview.getHeader();
        if (z <= header.maxZoom) return await this.overview.getZxy(z, x, y, signal);
      } catch {
        // Przerwane zapytanie (zmiana zbliżenia) to nie brak pliku
        signal?.throwIfAborted();
        this.overviewMissing = true;
      }
    }
    return super.getZxy(z, x, y, signal);
  }
}
