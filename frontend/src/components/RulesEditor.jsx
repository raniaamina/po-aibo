export default function RulesEditor({ scope, value, onChange }) {
  return (
    <textarea
      value={value}
      onChange={e => onChange(e.target.value)}
      rows={10}
      placeholder={`Rules for ${scope}...\n\nExamples:\n- Do not translate URLs\n- Do not translate brand names: Acme, MyApp\n- Do not translate placeholder variables like {name} or %s`}
      style={{ width: '100%', fontFamily: 'monospace', fontSize: 13, padding: '0.75rem', border: '1px solid #ddd', borderRadius: 4, boxSizing: 'border-box', resize: 'vertical' }}
    />
  )
}
