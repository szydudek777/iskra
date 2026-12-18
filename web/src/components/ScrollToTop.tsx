import { useLayoutEffect } from 'react';
import { useLocation, useNavigationType } from 'react-router-dom';

// Przejście na inną stronę (klik w menu, link) zaczyna się od góry.
// Wstecz/Dalej w przeglądarce (POP) zostawiamy przeglądarce, a adres z #kotwicą
// przewija do swojego miejsca sam (np. #api-keys w Ustawieniach).
export default function ScrollToTop() {
  const { pathname, hash } = useLocation();
  const navType = useNavigationType();
  useLayoutEffect(() => {
    if (navType === 'POP' || hash) return;
    window.scrollTo({ top: 0, left: 0, behavior: 'instant' as ScrollBehavior });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [pathname]);
  return null;
}
