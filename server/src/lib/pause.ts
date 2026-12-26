import { query } from '../db.js';
import { HttpError } from './access.js';

/** Konto wstrzymane po okresie próbnym: historia jest dostępna, ale nowych danych nie zbieramy i nie pytamy Tesli (każde zapytanie kosztuje). */
export const isPaused = async (userId: number): Promise<boolean> =>
  !!(await query('SELECT 1 FROM users WHERE id=$1 AND paused', [userId])).rowCount;

export async function assertNotPaused(userId: number) {
  const u = (await query<{ paid: boolean }>('SELECT paid_until IS NOT NULL AS paid FROM users WHERE id=$1 AND paused', [userId])).rows[0];
  if (u) throw new HttpError(403, u.paid ? 'Opłacony dostęp się skończył, więc Mileva nie pobiera nowych danych z Tesli' : 'Okres próbny się skończył, więc Mileva nie pobiera nowych danych z Tesli');
}
