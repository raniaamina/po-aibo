import { useState, useEffect } from 'react'
import AutoResizeTextarea from './AutoResizeTextarea'

export default function EntryCard({ entry, streaming, onApprove, onSkip, onRetranslate, canTranslate = true }) {
  const [edited, setEdited] = useState(entry.msgstr || '')
  const [fuzzy, setFuzzy] = useState(Boolean(entry.fuzzy))

  useEffect(() => {
    setEdited(entry.msgstr || '')
  }, [entry.msgstr, entry.msgid])

  useEffect(() => {
    setFuzzy(Boolean(entry.fuzzy))
  }, [entry.fuzzy, entry.msgid])

  return (
    <div style={{ border: '1px solid #e0e0e0', borderRadius: 8, padding: '1.5rem', background: '#fff' }}>
      <div style={{ marginBottom: '1rem' }}>
        <div style={{ fontSize: 11, color: '#888', textTransform: 'uppercase', letterSpacing: 1, marginBottom: '0.4rem' }}>Source</div>
        <div style={{ fontFamily: 'monospace', background: '#f5f5f5', padding: '0.75rem', borderRadius: 4, fontSize: 14, whiteSpace: 'pre-wrap' }}>
          {entry.msgid}
        </div>
        {entry.msgid_plural && (
          <div style={{ fontFamily: 'monospace', background: '#f5f5f5', padding: '0.5rem 0.75rem', borderRadius: 4, fontSize: 12, marginTop: '0.4rem', color: '#555' }}>
            Plural: {entry.msgid_plural}
          </div>
        )}
      </div>

      {(entry.comment || entry.occurrences?.length > 0) && (
        <div style={{ marginBottom: '1rem', fontSize: 12, color: '#666', background: '#f8fafc', padding: '0.5rem 0.75rem', borderRadius: 4, border: '1px solid #e8eef3' }}>
          {entry.comment && <div><strong>Note:</strong> {entry.comment}</div>}
          {entry.occurrences?.length > 0 && (
            <div style={{ fontFamily: 'monospace', fontSize: 11, marginTop: entry.comment ? 3 : 0 }}>
              Locations: {entry.occurrences.slice(0, 4).map(([f, l]) => `${f}:${l}`).join(', ')}
              {entry.occurrences.length > 4 ? ` (+${entry.occurrences.length - 4})` : ''}
            </div>
          )}
        </div>
      )}

      <div style={{ marginBottom: '1rem' }}>
        <div style={{ fontSize: 11, color: '#888', textTransform: 'uppercase', letterSpacing: 1, marginBottom: '0.4rem' }}>Translation</div>
        {streaming ? (
          <div style={{ fontFamily: 'monospace', background: '#fffde7', padding: '0.75rem', borderRadius: 4, fontSize: 14, minHeight: 48, border: '1px solid #fff9c4', whiteSpace: 'pre-wrap' }}>
            {edited || <span style={{ opacity: 0.4 }}>Translating...</span>}
            {edited && <span style={{ opacity: 0.4 }}>▋</span>}
          </div>
        ) : (
          <AutoResizeTextarea
            value={edited}
            onChange={(e) => setEdited(e.target.value)}
            minHeight={84}
            style={{ fontSize: 14, padding: '0.75rem', borderRadius: 4, border: '1px solid #ddd', lineHeight: 1.5 }}
          />
        )}
      </div>

      <div style={{ marginBottom: '1rem' }}>
        <label style={{ display: 'inline-flex', flexDirection: 'row', alignItems: 'center', gap: '0.4rem', fontSize: 13, color: '#555', cursor: 'pointer' }}>
          <input type="checkbox" checked={fuzzy} onChange={e => setFuzzy(e.target.checked)} disabled={streaming} />
          <span>Mark as fuzzy (<code>#, fuzzy</code>)</span>
        </label>
      </div>

      <div style={{ display: 'flex', gap: '0.5rem', flexWrap: 'wrap' }}>
        <button
          onClick={() => onApprove(edited, fuzzy)}
          disabled={streaming || !edited.trim()}
          style={{ background: streaming || !edited.trim() ? '#c8e6c9' : '#4caf50', color: 'white', border: 'none', padding: '0.5rem 1.5rem', borderRadius: 4, cursor: streaming ? 'not-allowed' : 'pointer', fontWeight: 600 }}
        >
          Approve
        </button>
        {onRetranslate && (
          <button
            onClick={onRetranslate}
            disabled={streaming || !canTranslate}
            title={!canTranslate ? 'Configure a provider first' : ''}
            style={{ background: streaming || !canTranslate ? '#ffe0b2' : '#ff9800', color: 'white', border: 'none', padding: '0.5rem 1.1rem', borderRadius: 4, cursor: streaming || !canTranslate ? 'not-allowed' : 'pointer' }}
          >
            Translate / Retry
          </button>
        )}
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
