// Terminal-style labeled input with > prompt.
export default function Field({ label, textarea, ...rest }) {
  const Input = textarea ? 'textarea' : 'input';
  return (
    <div className="field">
      <label>{label}</label>
      <div className="input-wrap">
        <Input {...rest} />
      </div>
    </div>
  );
}
