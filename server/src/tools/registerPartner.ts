/**
 * Jednorazowa rejestracja aplikacji w regionie EU Fleet API.
 * Wymaga, by klucz publiczny był już dostępny pod
 * https://<domena>/.well-known/appspecific/com.tesla.3p.public-key.pem
 */
import { fleet, keyDomain, partnerToken } from '../lib/tesla.js';

const domain = keyDomain();
const token = await partnerToken();
const res = await fleet('/api/1/partner_accounts', { method: 'POST', body: { domain }, token });
console.log('Zarejestrowano:', JSON.stringify(res, null, 2));
const key = await fleet(`/api/1/partner_accounts/public_key?domain=${encodeURIComponent(domain)}`, { token });
console.log('Tesla widzi klucz publiczny:', JSON.stringify(key));
