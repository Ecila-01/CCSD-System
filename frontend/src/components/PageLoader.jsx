import '../styles/PageLoader.css';

export default function PageLoader({ label = 'Loading…', compact = false }) {
  return <div className={`page-loader${compact ? ' page-loader-compact' : ''}`} role="status" aria-live="polite" aria-busy="true">
    <span className="page-loader-spinner" aria-hidden="true" />
    <span>{label}</span>
  </div>;
}
