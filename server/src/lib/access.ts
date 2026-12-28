import type { FastifyRequest } from 'fastify';
import { query } from '../db.js';
import type { User } from './users.js';

declare module 'fastify' {
  interface FastifyRequest {
    /** Zalogowany użytkownik (ustawiany w zabezpieczonej części API) */
    user: User;
    /** VIN-y aut zalogowanego użytkownika */
    vins: string[];
  }
}

export class HttpError extends Error {
  constructor(public statusCode: number, message: string) { super(message); }
}

export async function userVins(userId: number): Promise<string[]> {
  return (await query<{ vin: string }>('SELECT vin FROM vehicles WHERE user_id=$1 ORDER BY sold_at IS NOT NULL, created_at', [userId])).rows.map((r) => r.vin);
}

/**
 * Auta, których dotyczy zapytanie: wskazane auto (tylko jeśli należy do użytkownika)
 * albo wszystkie auta użytkownika. Cudzy VIN daje 404, tak samo jak nieistniejący.
 */
export function scope(req: FastifyRequest, vin?: string | null): string[] {
  if (vin) {
    if (!req.vins.includes(vin)) throw new HttpError(404, 'Nie znaleziono auta');
    return [vin];
  }
  return req.vins;
}

/** Jedno auto: wskazane albo pierwsze auto użytkownika; null, gdy nie ma żadnego. */
export function oneVin(req: FastifyRequest, vin?: string | null): string | null {
  return scope(req, vin)[0] ?? null;
}

/** Sprawdza, czy rekord (jazda, ładowanie) należy do auta użytkownika. */
export function assertOwns(req: FastifyRequest, vin: string | null | undefined) {
  if (!vin || !req.vins.includes(vin)) throw new HttpError(404, 'Nie znaleziono');
}
