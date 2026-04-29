import { useState, useEffect } from 'react'
import { useParams, useNavigate, Link } from 'react-router-dom'
import { useQuery } from '@tanstack/react-query'
import { massTranslateStream, stopMassTranslate, getMassSession, exportTranslated, clearTranslations, fetchSettings, fetchProviders } from '../api'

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
  const [clearing, setClearing] = useState(false)

  const { data: settings } = useQuery({ queryKey: ['settings'], queryFn: fetchSettings })
  const { data: providers = [] } = useQuery({ queryKey: ['providers'], queryFn: fetchProviders })
  const activeProvider = providers.find(p => p.id === settings?.active_provider)
  const ready = !!activeProvider && !!activeProvider.model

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

  async function startTranslation({ fresh = false } = {}) {
    if (!ready) {
      setError('No provider configured. Open Settings and set up a provider before translating.')
      return
    }
    setPhase('translating')
    setError('')
    setProgress({ done: 0, total: 0, current: '' })
    setEntries([])

    try {
      const response = await massTranslateStream(decodedFilename, project, { fresh })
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

  async function handleClearTranslations() {
    if (!confirm('Clear all translations for this file? This cannot be undone.')) return
    setClearing(true)
    try {
      const outName = decodedFilename.replace('.po', '-translated.po')
      await clearTranslations(outName).catch(() => clearTranslations(decodedFilename))
      setEntries([])
      setCachedSession(null)
      setPhase('idle')
    } finally {
      setClearing(false)
    }
  }

  const ProviderWarning = () => (
    <div style={{ padding: '1rem 1.25rem', background: '#fff8e1', border: '1px solid #ffe082', borderRadius: 8, marginBottom: '1rem' }}>
      <strong>⚠ No active provider</strong>
      <p style={{ margin: '0.4rem 0 0.75rem', color: '#555', fontSize: 14 }}>
        AI translation is disabled until you configure a provider with a model selected.
      </p>
      <Link to="/settings" style={{ display: 'inline-block', background: '#2196f3', color: 'white', padding: '0.45rem 1rem', borderRadius: 4, textDecoration: 'none', fontSize: 13 }}>
        Open Settings
      </Link>
    </div>
  )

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

      {phase === 'idle' && !ready && <ProviderWarning />}

      {phase === 'idle' && (
        <div style={{ textAlign: 'center', padding: '3rem', background: '#f5f5f5', borderRadius: 8 }}>
          <p style={{ color: '#555', marginBottom: '1.5rem' }}>Translate all untranslated entries at once, then review and edit before exporting.</p>
          <button
            onClick={() => startTranslation()}
            disabled={!ready}
            title={!ready ? 'Configure a provider first' : ''}
            style={{ background: ready ? '#2196f3' : '#bdbdbd', color: 'white', border: 'none', padding: '0.75rem 2.5rem', borderRadius: 4, cursor: ready ? 'pointer' : 'not-allowed', fontSize: 16, fontWeight: 600 }}
          >
            Translate All
          </button>
        </div>
      )}

      {phase === 'resume-prompt' && !ready && <ProviderWarning />}

      {phase === 'resume-prompt' && (
        <div style={{ padding: '2rem', background: '#fff8e1', border: '1px solid #ffe082', borderRadius: 8 }}>
          <p style={{ margin: '0 0 0.5rem', fontWeight: 600 }}>Previous session found</p>
          <p style={{ margin: '0 0 1.5rem', color: '#555', fontSize: 14 }}>
            {cachedSession.entries.filter(e => e.status === 'translated').length} of {cachedSession.entries.length} entries translated.
            Resume to review, or start fresh to retranslate.
          </p>
          <div style={{ display: 'flex', gap: '0.75rem', flexWrap: 'wrap' }}>
            <button
              onClick={resumeSession}
              style={{ background: '#4caf50', color: 'white', border: 'none', padding: '0.6rem 1.5rem', borderRadius: 4, cursor: 'pointer', fontWeight: 600 }}
            >
              Resume
            </button>
            <button
              onClick={() => startTranslation({ fresh: true })}
              disabled={!ready}
              title={!ready ? 'Configure a provider first' : ''}
              style={{ background: 'none', border: '1px solid #999', color: ready ? '#555' : '#bbb', padding: '0.6rem 1.5rem', borderRadius: 4, cursor: ready ? 'pointer' : 'not-allowed' }}
            >
              Start fresh
            </button>
            <button
              onClick={handleClearTranslations}
              disabled={clearing}
              style={{ background: 'none', border: '1px solid #f44336', color: '#f44336', padding: '0.6rem 1.5rem', borderRadius: 4, cursor: clearing ? 'wait' : 'pointer', marginLeft: 'auto' }}
            >
              {clearing ? 'Clearing…' : 'Clear translations'}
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
              <div style={{ display: 'flex', gap: '0.5rem' }}>
                <button
                  onClick={handleClearTranslations}
                  disabled={clearing}
                  style={{ background: 'none', border: '1px solid #f44336', color: '#f44336', padding: '0.5rem 1rem', borderRadius: 4, cursor: clearing ? 'wait' : 'pointer' }}
                >
                  {clearing ? 'Clearing…' : 'Clear all'}
                </button>
                <button
                  onClick={handleExport}
                  style={{ background: '#4caf50', color: 'white', border: 'none', padding: '0.5rem 1.5rem', borderRadius: 4, cursor: 'pointer', fontWeight: 600 }}
                >
                  Export PO File
                </button>
              </div>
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
