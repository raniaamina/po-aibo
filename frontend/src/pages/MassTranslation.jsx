import { useState, useEffect } from 'react'
import { useParams, useNavigate } from 'react-router-dom'
import { massTranslateStream, stopMassTranslate, getMassSession, exportTranslated } from '../api'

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

  const [phase, setPhase] = useState('idle') // idle | resume-prompt | translating | review
  const [entries, setEntries] = useState([])
  const [cachedSession, setCachedSession] = useState(null)
  const [progress, setProgress] = useState({ done: 0, total: 0, current: '' })
  const [error, setError] = useState('')

  useEffect(() => {
    getMassSession(project).then(session => {
      if (session?.entries?.length) {
        setCachedSession(session)
        setPhase('resume-prompt')
      }
    })
  }, [project])

  function resumeSession() {
    setEntries(cachedSession.entries)
    setPhase('review')
  }

  async function startTranslation() {
    setPhase('translating')
    setError('')
    setProgress({ done: 0, total: 0, current: '' })
    setEntries([])

    try {
      const response = await massTranslateStream(decodedFilename, project)
      const reader = response.body.getReader()
      const decoder = new TextDecoder()
      const accumulated = []

      while (true) {
        const { done: rdone, value } = await reader.read()
        if (rdone) break
        const chunk = decoder.decode(value, { stream: true })
        for (const line of chunk.split('\n')) {
          if (!line.startsWith('data: ')) continue
          try {
            const msg = JSON.parse(line.slice(6))
            if (msg.total && !msg.done) {
              setProgress(p => ({ ...p, total: msg.total }))
            }
            if (msg.entry !== undefined) {
              accumulated.push(msg.entry)
              setEntries([...accumulated])
              setProgress({ done: msg.index + 1, total: msg.total, current: msg.entry.msgid })
            }
            if (msg.done) {
              setPhase('review')
              return
            }
          } catch { /* partial line */ }
        }
      }
    } catch (e) {
      setError(e.message)
      setPhase('idle')
    }
  }

  async function handleStop() {
    await stopMassTranslate(project)
    // phase will switch to review once stream emits done
  }

  function updateEntry(idx, newMsgstr) {
    setEntries(prev => prev.map((e, i) => i === idx ? { ...e, msgstr: newMsgstr } : e))
  }

  async function handleExport() {
    const data = await exportTranslated(decodedFilename, entries)
    window.location.href = `/api/files/${encodeURIComponent(data.filename)}/download`
  }

  const translated = entries.filter(e => e.status === 'translated').length
  const skipped = entries.filter(e => e.status === 'skipped_already_translated').length
  const failed = entries.filter(e => e.status === 'failed').length
  const pct = progress.total > 0 ? Math.round((progress.done / progress.total) * 100) : 0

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

      {phase === 'resume-prompt' && (
        <div style={{ padding: '2rem', background: '#fff8e1', border: '1px solid #ffe082', borderRadius: 8 }}>
          <p style={{ margin: '0 0 0.5rem', fontWeight: 600 }}>Previous session found</p>
          <p style={{ margin: '0 0 1.5rem', color: '#555', fontSize: 14 }}>
            {cachedSession.entries.filter(e => e.status === 'translated').length} of {cachedSession.entries.length} entries translated.
            Resume to review, or start fresh to retranslate.
          </p>
          <div style={{ display: 'flex', gap: '0.75rem' }}>
            <button
              onClick={resumeSession}
              style={{ background: '#4caf50', color: 'white', border: 'none', padding: '0.6rem 1.5rem', borderRadius: 4, cursor: 'pointer', fontWeight: 600 }}
            >
              Resume
            </button>
            <button
              onClick={startTranslation}
              style={{ background: 'none', border: '1px solid #999', color: '#555', padding: '0.6rem 1.5rem', borderRadius: 4, cursor: 'pointer' }}
            >
              Start fresh
            </button>
          </div>
        </div>
      )}

      {phase === 'translating' && (
        <div style={{ padding: '2rem', background: '#f5f5f5', borderRadius: 8 }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '0.75rem' }}>
            <span style={{ fontSize: 14, fontWeight: 600 }}>
              {progress.done} / {progress.total || '…'} entries
              {translated > 0 && ` · ${translated} translated`}
              {skipped > 0 && ` · ${skipped} skipped`}
              {failed > 0 && ` · ${failed} failed`}
            </span>
            <button
              onClick={handleStop}
              style={{ background: '#f44336', color: 'white', border: 'none', padding: '0.4rem 1rem', borderRadius: 4, cursor: 'pointer', fontSize: 13 }}
            >
              Stop
            </button>
          </div>
          <div style={{ height: 8, background: '#e0e0e0', borderRadius: 4, marginBottom: '0.75rem', overflow: 'hidden' }}>
            <div style={{ height: 8, background: '#2196f3', width: `${pct}%`, borderRadius: 4, transition: 'width 0.3s' }} />
          </div>
          <div style={{ fontSize: 12, color: '#888', fontFamily: 'monospace', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
            {progress.current ? `Translating: "${progress.current}"` : 'Starting…'}
          </div>
        </div>
      )}

      {error && <p style={{ color: '#f44336', marginTop: '1rem' }}>Error: {error}</p>}

      {(phase === 'review' || (phase === 'translating' && entries.length > 0)) && (
        <>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', margin: '1.5rem 0 1rem' }}>
            <span style={{ color: '#666', fontSize: 14 }}>
              {translated} translated · {skipped} skipped · {failed} failed · {entries.length} total
            </span>
            {phase === 'review' && (
              <button
                onClick={handleExport}
                style={{ background: '#4caf50', color: 'white', border: 'none', padding: '0.5rem 1.5rem', borderRadius: 4, cursor: 'pointer', fontWeight: 600 }}
              >
                Export PO File
              </button>
            )}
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
