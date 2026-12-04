import { useEffect, useRef } from 'react';
import { Link } from 'react-router-dom';
import '../styles/NotFound.css';

export default function NotFound() {
  const heading = useRef(null);
  useEffect(() => {
    const previousTitle = document.title;
    document.title = 'Page not found | UB CCSD';
    heading.current?.focus({ preventScroll: true });
    return () => { document.title = previousTitle; };
  }, []);
  return <main className="not-found-page">
    <div>
      <h1 ref={heading} tabIndex={-1}>404 — Page not found</h1>
      <p>The page you’re looking for may have moved or is no longer available.</p>
      <div className="not-found-actions">
        <Link className="not-found-home" to="/">Back to home</Link>
        <Link className="not-found-services" to="/services">Browse services</Link>
      </div>
    </div>
  </main>;
}
