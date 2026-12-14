import { HOST } from '../constants/art.js';

// Kaomoji AI host with terminal-style speech line.
export default function Host({ line }) {
  return (
    <div className="host">
      <span className="face" aria-hidden="true">{HOST}</span>
      {line != null && (
        <p className="speech" aria-live="polite">
          {line}
          {!line.endsWith('...') && <span className="cursor" />}
        </p>
      )}
    </div>
  );
}
