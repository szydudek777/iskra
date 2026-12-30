import { randomBytes } from 'node:crypto';
import { HttpError } from './access.js';

/**
 * Sprzedane auto zostaje u sprzedającego pod identyfikatorem „VIN~xxxxxx”. Dzięki temu jego historia jest oddzielona
 * od historii nowego właściciela, który dodaje auto pod zwykłym numerem VIN.
 */
export const soldId = (vin: string) => `${vin}~${randomBytes(3).toString('hex')}`;
export const isSold = (vin: string) => vin.includes('~');
/** Prawdziwy numer VIN, także dla sprzedanego auta. */
export const realVin = (vin: string) => vin.split('~')[0];

/** Zapytania do Tesli mają sens tylko dla auta, które nadal jest na koncie. */
export function assertNotSold(vin: string) {
  if (isSold(vin)) throw new HttpError(409, 'To auto jest oznaczone jako sprzedane');
}
