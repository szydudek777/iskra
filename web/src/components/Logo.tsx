import { useId } from 'react';

export default function Logo() {
  // Unikalne id gradientu: logo występuje kilka razy (menu boczne i górny pasek), a ukryte nie może „zabrać” gradientu
  const id = 'logo' + useId().replace(/[^a-zA-Z0-9_-]/g, '');
  return (
    <svg className="logo" viewBox="0 0 24 24" aria-hidden="true">
      <defs><linearGradient id={id} x1="0" y1="0" x2="1" y2="1"><stop offset="0" stopColor="#5B8CFF" /><stop offset="1" stopColor="#B26BFF" /></linearGradient></defs>
      <path d="M13 2L4 14h7l-1 8 9-12h-7z" fill={`url(#${id})`} />
    </svg>
  );
}

export const Aurora = () => <div className="aurora" aria-hidden="true"><i /><i /><i /></div>;
