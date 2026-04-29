import { useState } from 'react'

const PROVIDER_TYPES = ['lmstudio', 'ollama', 'openai', 'anthropic', 'openrouter', 'googleai', 'custom']
const LOCAL_PROVIDERS = ['lmstudio', 'ollama']

const TYPE_DEFAULTS = {
  lmstudio: { base_url: 'http://localhost:1234' },
  ollama: { base_url: 'http://localhost:11434' },
  openai: { base_url: '' },
  anthropic: { base_url: '' },
  openrouter: { base_url: '' },
  googleai: { base_url: '' },
  custom: { base_url: '' },
}

export default function ProviderForm({ onSave, onCancel, initial }) {
  const isEdit = !!initial
  const [form, setForm] = useState(() => initial ? { ...initial } : {
    id: crypto.randomUUID(),
    type: 'lmstudio',
    label: '',
    base_url: TYPE_DEFAULTS.lmstudio.base_url,
    api_key: '',
    model: '',
  })

  function set(key, val) { setForm(prev => ({ ...prev, [key]: val })) }

  function handleTypeChange(type) {
    setForm(prev => ({ ...prev, type, base_url: TYPE_DEFAULTS[type]?.base_url || '', api_key: '', model: '' }))
  }

  const isLocal = LOCAL_PROVIDERS.includes(form.type)

  return (
    <div style={{ border: '1px solid #ddd', padding: '1.5rem', borderRadius: 8, marginBottom: '1rem', background: '#fafafa' }}>
      <h4 style={{ margin: '0 0 1rem' }}>{isEdit ? 'Edit Provider' : 'Add Provider'}</h4>
      <div style={{ display: 'grid', gap: '0.75rem', maxWidth: 400 }}>
        <label style={{ display: 'flex', flexDirection: 'column', gap: '0.25rem', fontSize: 13 }}>
          Type
          <select value={form.type} onChange={e => handleTypeChange(e.target.value)} disabled={isEdit} style={{ padding: '0.4rem' }}>
            {PROVIDER_TYPES.map(t => <option key={t} value={t}>{t}</option>)}
          </select>
        </label>
        <label style={{ display: 'flex', flexDirection: 'column', gap: '0.25rem', fontSize: 13 }}>
          Label
          <input value={form.label} onChange={e => set('label', e.target.value)} placeholder="My Provider" style={{ padding: '0.4rem', border: '1px solid #ddd', borderRadius: 4 }} />
        </label>
        {(isLocal || form.type === 'custom') && (
          <label style={{ display: 'flex', flexDirection: 'column', gap: '0.25rem', fontSize: 13 }}>
            Base URL
            <input value={form.base_url} onChange={e => set('base_url', e.target.value)} style={{ padding: '0.4rem', border: '1px solid #ddd', borderRadius: 4 }} />
          </label>
        )}
        {!isLocal && (
          <label style={{ display: 'flex', flexDirection: 'column', gap: '0.25rem', fontSize: 13 }}>
            API Key
            <input type="password" value={form.api_key} onChange={e => set('api_key', e.target.value)} style={{ padding: '0.4rem', border: '1px solid #ddd', borderRadius: 4 }} />
          </label>
        )}
        {(form.type === 'custom' || form.type === 'openrouter') && (
          <label style={{ display: 'flex', flexDirection: 'column', gap: '0.25rem', fontSize: 13 }}>
            Model
            <input value={form.model} onChange={e => set('model', e.target.value)} placeholder="model-name" style={{ padding: '0.4rem', border: '1px solid #ddd', borderRadius: 4 }} />
          </label>
        )}
        <div style={{ display: 'flex', gap: '0.5rem', marginTop: '0.25rem' }}>
          <button onClick={() => onSave(form)} style={{ background: '#2196f3', color: 'white', border: 'none', padding: '0.5rem 1.25rem', borderRadius: 4, cursor: 'pointer' }}>Save</button>
          <button onClick={onCancel} style={{ background: 'none', border: '1px solid #ddd', padding: '0.5rem 1rem', borderRadius: 4, cursor: 'pointer' }}>Cancel</button>
        </div>
      </div>
    </div>
  )
}
