/** Próbny mail powitalny (bez zakładania konta): node dist/tools/testMail.js adres@example.com [pl|en] */
import { config } from '../config.js';
import { mailConfigured, sendMail, welcomeMail } from '../lib/mail.js';

const [to, lang] = process.argv.slice(2);
if (!to) {
  console.error('Podaj adres: node dist/tools/testMail.js adres@example.com [pl|en]');
  process.exit(1);
}
if (!mailConfigured()) {
  console.error('Brak SMTP_HOST, SMTP_USER lub SMTP_PASSWORD w .env');
  process.exit(1);
}
try {
  await sendMail(to, welcomeMail({ name: null, email: to, password: 'to-tylko-test', url: config.publicUrl, lang: lang === 'en' ? 'en' : 'pl' }));
  console.log(`Wysłano próbny mail na ${to}`);
} catch (e) {
  console.error(`Nie udało się wysłać: ${(e as Error).message}`);
  process.exit(1);
}
