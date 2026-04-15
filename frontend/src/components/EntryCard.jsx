import { useState, useEffect } from 'react'

export default function EntryCard({ entry, streaming, onApprove, onSkip }) {
  const [edited, setEdited] = useState(entry.msgstr || '')

  useEffect(() => {
    setEdited(entry.msgstr || '')
  }, [entry.msgstr])

  return (
    <div style={{ border: '1px solid #e0e0e0', borderRadius: 8, padding: '1.5rem', background: '#fff' }}>
      <div style={{ marginBottom: '1rem' }}>
        <div style={{ fontSize: 11, color: '#888', textTransform: 'uppercase', letterSpacing: 1, marginBottom: '0.4rem' }}>Source</div>
        <div style={{ fontFamily: 'monospace', background: '#f5f5f5', padding: '0.75rem', borderRadius: 4, fontSize: 14 }}>
          {entry.msgid}
        </div>
      </div>

      <div style={{ marginBottom: '1.25rem' }}>
        <div style={{ fontSize: 11, color: '#888', textTransform: 'uppercase', letterSpacing: 1, marginBottom: '0.4rem' }}>Translation</div>
        {streaming ? (
          <div style={{ fontFamily: 'monospace', background: '#fffde7', padding: '0.75rem', borderRadius: 4, fontSize: 14, minHeight: 48, border: '1px solid #fff9c4' }}>
            {edited || <span style={{ opacity: 0.4 }}>Translating...</span>}
            {edited && <span style={{ opacity: 0.4 }}>▋</span>}
          </div>
        ) : (
          <textarea
            value={edited}
            onChange={(e) => setEdited(e.target.value)}
            rows={3}
            style={{ width: '100%', fontFamily: 'monospace', fontSize: 14, padding: '0.75rem', borderRadius: 4, border: '1px solid #ddd', boxSizing: 'border-box', resize: 'vertical' }}
          />
        )}
      </div>

      <div style={{ display: 'flex', gap: '0.5rem' }}>
        <button
          onClick={() => onApprove(edited)}
          disabled={streaming || !edited.trim()}
          style={{ background: streaming || !edited.trim() ? '#c8e6c9' : '#4caf50', color: 'white', border: 'none', padding: '0.5rem 1.5rem', borderRadius: 4, cursor: streaming ? 'not-allowed' : 'pointer', fontWeight: 600 }}
        >
          Approve
        </button>
        <button
          onClick={onSkip}
          disabled={streaming}
          style={{ background: streaming ? '#f5f5f5' : '#fff', color: '#666', border: '1px solid #ddd', padding: '0.5rem 1.25rem', borderRadius: 4, cursor: streaming ? 'not-allowed' : 'pointer' }}
        >
          Skip
        </button>
      </div>
    </div>
  )
}
