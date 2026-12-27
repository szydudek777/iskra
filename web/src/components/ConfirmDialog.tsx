import { useEffect, useId, useRef, useState, type ReactNode } from 'react';
import { t } from '../i18n';

/**
 * Okno potwierdzenia przed nieodwracalną zmianą. Natywny <dialog> sam pilnuje fokusu, klawisza Esc i powrotu do przycisku,
 * który okno otworzył. Fokus startowy jest na „Anuluj”, żeby Enter niczego nie usunął.
 * `onConfirm` może się nie udać: wtedy okno zostaje otwarte z komunikatem błędu.
 */
export default function ConfirmDialog({ title, children, confirm, danger, onConfirm, onClose }: {
  title: string; children?: ReactNode; confirm: string; danger?: boolean; onConfirm: () => Promise<void>; onClose: () => void;
}) {
  const ref = useRef<HTMLDialogElement>(null);
  const id = useId();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  useEffect(() => {
    const d = ref.current!;
    if (!d.open) d.showModal();
  }, []);

  const run = async () => {
    setBusy(true); setError(null);
    try { await onConfirm(); ref.current?.close(); }
    catch (e) { setError((e as Error).message); setBusy(false); }
  };

  return (
    <dialog ref={ref} className="confirm" aria-labelledby={`${id}-t`} aria-describedby={`${id}-d`}
      onClose={onClose} onCancel={(e) => { if (busy) e.preventDefault(); }}>
      <h3 id={`${id}-t`}>{title}</h3>
      <div id={`${id}-d`} className="confirm-body">{children}</div>
      {error && <p className="error" role="alert">{error}</p>}
      <div className="confirm-actions">
        <button type="button" className="ghost" autoFocus disabled={busy} onClick={() => ref.current?.close()}>{t('Anuluj')}</button>
        <button type="button" className={danger ? 'ghost danger' : ''} disabled={busy} onClick={run}>{confirm}</button>
      </div>
    </dialog>
  );
}
