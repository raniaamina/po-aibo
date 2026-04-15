import { useState, useEffect } from 'react'
import { useParams, useNavigate } from 'react-router-dom'
import { massTranslate, getMassSession, exportTranslated } from '../api'

const STATUS_STYLE = {
  translated: { background: '#e8f5e9' },
  failed: { background: '#ffebee' },
  skipped_already_translated: { background: '#f5f5f5' },
  skipped: { background: '#fafafa' },
}

export default function MassTranslation() {
  const { filename } = useParams()
  const navigate = useNavigate()
  const decodedFilename = decodeURIComponent(filename)
  const project = decodedFilename.replace('.po', '')

  const [phase, setPhase] = useState('idle')
  const [entries, setEntries] = useState([])
  const [error, setError] = useState('')

  useEffect(() => {
    getMassSession(project).then(session => {
      if (session) {
        setEntries(session.entries)
        setPhase('review')
      }
    })
  }, [project])

  async function startTranslation() {
    setPhase('translating')
    setError('')
    try {
      await massTranslate(decodedFilename, project)
      const session = await getMassSession(project)
      if (session) {
        setEntries(session.entries)
        setPhase('review')
      }
    } catch (e) {
      setError(e.message)
      setPhase('idle')
    }
  }

  function updateEntry(idx, newMsgstr) {
    setEntries(prev => prev.map((e, i) => i === idx ? { ...e, msgstr: newMsgstr } : e))
  }

  async function handleExport() {
    const data = await exportTranslated(decodedFilename, entries)
    window.location.href = `/api/files/${encodeURIComponent(data.filename)}/download`
  }

  const translated = entries.filter(e => e.status === 'translated').length
  const failed = entries.filter(e => e.status === 'failed').length

  return (
    <div style={{ padding: '2rem', maxWidth: 900, margin: '0 auto' }}>
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '1.5rem' }}>
        <h2 style={{ margin: 0 }}>Mass Translation — {decodedFilename}</h2>
        <button onClick={() => navigate('/')} style={{ color: '#666', background: 'none', border: '1px solid #ddd', padding: '0.4rem 1rem', borderRadius: 4, cursor: 'pointer' }}>← Back</button>
      </div>

      {phase === 'idle' && (
        <div style={{ textAlign: 'center', padding: '3rem', background: '#f5f5f5', borderRadius: 8 }}>
          <p style={{ color: '#555', marginBottom: '1.5rem' }}>Translate all untranslated entries at once, then review and edit before exporting.</p>
          <button
            onClick={startTranslation}
            style={{ background: '#2196f3', color: 'white', border: 'none', padding: '0.75rem 2.5rem', borderRadius: 4, cursor: 'pointer', fontSize: 16, fontWeight: 600 }}
          >
            Translate All
          </button>
        </div>
      )}

      {phase === 'translating' && (
        <div style={{ textAlign: 'center', padding: '3rem', background: '#f5f5f5', borderRadius: 8 }}>
          <div style={{ fontSize: 48, marginBottom: '1rem' }}>⏳</div>
          <p>Translating all entries... Please wait.</p>
        </div>
      )}

      {error && <p style={{ color: '#f44336', marginTop: '1rem' }}>Error: {error}</p>}

      {phase === 'review' && (
        <>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '1rem' }}>
            <span style={{ color: '#666', fontSize: 14 }}>
              {translated} translated · {failed} failed · {entries.length} total
            </span>
            <button
              onClick={handleExport}
              style={{ background: '#4caf50', color: 'white', border: 'none', padding: '0.5rem 1.5rem', borderRadius: 4, cursor: 'pointer', fontWeight: 600 }}
            >
              Export PO File
            </button>
          </div>

          <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: 13 }}>
            <thead>
              <tr style={{ background: '#f5f5f5' }}>
                <th style={{ padding: '0.6rem 0.75rem', textAlign: 'left', width: '40%', borderBottom: '2px solid #e0e0e0' }}>Source</th>
                <th style={{ padding: '0.6rem 0.75rem', textAlign: 'left', width: '45%', borderBottom: '2px solid #e0e0e0' }}>Translation</th>
                <th style={{ padding: '0.6rem 0.75rem', textAlign: 'left', width: '15%', borderBottom: '2px solid #e0e0e0' }}>Status</th>
              </tr>
            </thead>
            <tbody>
              {entries.map((entry, idx) => (
                <tr key={idx} style={{ ...(STATUS_STYLE[entry.status] || {}), borderBottom: '1px solid #eee' }}>
                  <td style={{ padding: '0.5rem 0.75rem', fontFamily: 'monospace', verticalAlign: 'top' }}>{entry.msgid}</td>
                  <td style={{ padding: '0.5rem 0.75rem', verticalAlign: 'top' }}>
                    {entry.status === 'failed' ? (
                      <span style={{ color: '#f44336' }}>Failed: {entry.error}</span>
                    ) : (
                      <textarea
                        value={entry.msgstr || ''}
                        onChange={e => updateEntry(idx, e.target.value)}
                        rows={2}
                        style={{ width: '100%', fontFamily: 'monospace', fontSize: 12, border: '1px solid #ddd', borderRadius: 3, padding: '0.3rem', boxSizing: 'border-box', resize: 'vertical' }}
                      />
                    )}
                  </td>
                  <td style={{ padding: '0.5rem 0.75rem', color: '#888', fontSize: 11, verticalAlign: 'top' }}>{entry.status}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </>
      )}
    </div>
  )
}
