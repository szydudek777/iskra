import { t } from '../i18n';

/** Dla kogo jest konto. Konto dla firmy ma zakładkę „Flota”. Te same nazwy są w formularzu na stronie produktu. */
export default function AccountUse({ value, onChange }: { /** null = jeszcze nie wybrano */ value: boolean | null; onChange: (fleet: boolean) => void }) {
  const option = (fleet: boolean, title: string, text: string) => (
    <label className={value === fleet ? 'on' : undefined}>
      <input type="radio" name="account-use" checked={value === fleet} onChange={() => onChange(fleet)} required />
      <span><b>{title}</b><small>{text}</small></span>
    </label>
  );
  return (
    <fieldset className="account-use"><legend>{t('Dla kogo jest konto?')}</legend>
      {option(false, t('Dla siebie lub małej firmy'), t('Prywatne auta albo 2–3 auta firmowe, bez zarządzania flotą'))}
      {option(true, t('Dla firmy (flota aut)'), t('Panel floty, raporty i konta dla zespołu'))}
    </fieldset>
  );
}
