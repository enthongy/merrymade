// Renders a box with +----+ style borders sized to content width.
// Border char count adapts so real text inside stays readable.
export default function AsciiBox({ title, children, className = '' }) {
  const width = 38;
  const top = '+' + '-'.repeat(width + 2) + '+';
  const bottom = top;
  const titleRow = title
    ? '| ' + title.padEnd(width, ' ') + '   |'
    : null;

  return (
    <div className={`ascii-box ${className}`}>
      <pre className="ascii" aria-hidden="true">{title ? top + '\n' + titleRow : top}</pre>
      <div className="content">{children}</div>
      <pre className="ascii" aria-hidden="true">{bottom}</pre>
    </div>
  );
}
