// Terminal-style loading line with blinking cursor.
export default function Loading({ text = 'loading' }) {
  return (
    <p className="loading">
      &gt; {text}...<span className="cursor" />
    </p>
  );
}
