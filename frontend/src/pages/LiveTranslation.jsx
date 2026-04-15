import { useState, useEffect, useRef } from 'react'
import { useParams, useNavigate } from 'react-router-dom'
import EntryCard from '../components/EntryCard'
import { approveEntry } from '../api'

export default function LiveTranslation() {
  const { filename } = useParams()
  const navigate = useNavigate()
  const project = decodeURIComponent(filename).replace('.po', '')

  const [entries, setEntries] = useState([])
  const [currentIdx, setCurrentIdx] = useState(0)
  const [streaming, setStreaming] = useState(false)
  const [currentTranslation, setCurrentTranslation] = useState('')
  const [mode, setMode] = useState('idle') // 'idle' | 'streaming' | 'review-existing'
  const [results, setResults] = useState([])
  const [done, setDone] = useState(false)
  const [error, setError] = useState('')
  const [loading, setLoading] = useState(true)
  const [rawContent, setRawContent] = useState('')
  const highlightRef = useRef(null)

  const decodedFilename = decodeURIComponent(filename)

  useEffect(() => {
    // Load entries and raw file content in parallel
    Promise.all([
      fetch(`/api/translate/live/entries?filename=${encodeURIComponent(decodedFilename)}`).then(r => {
        if (!r.ok) throw new Error('Failed to load entries')
        return r.json()
      }),
      (() => {
        const outName = decodedFilename.replace('.po', '-translated.po')
        return fetch(`/api/files/${encodeURIComponent(outName)}/raw`)
          .then(r => r.ok ? r.json() : null)
          .then(d => d?.content ? d : fetch(`/api/files/${encodeURIComponent(decodedFilename)}/raw`).then(r => r.ok ? r.json() : { content: '' }))
      })(),
    ])
      .then(([data, raw]) => {
        setEntries(data)
        setRawContent(raw.content || '')
        setLoading(false)
        if (data.length > 0) startEntry(data, 0)
      })
      .catch(e => { setError(e.message); setLoading(false) })
  }, [])

  // Scroll highlighted line into view when currentIdx changes
  useEffect(() => {
    if (highlightRef.current) {
      highlightRef.current.scrollIntoView({ block: 'center', behavior: 'smooth' })
    }
  }, [currentIdx])

  function startEntry(entryList, idx) {
    if (idx >= entryList.length) { setDone(true); return }
    setCurrentIdx(idx)
    const entry = entryList[idx]
    if (entry.msgstr) {
      setCurrentTranslation(entry.msgstr)
      setMode('review-existing')
    } else {
      streamEntry(entryList, idx)
    }
  }

  async function streamEntry(entryList, idx) {
    setStreaming(true)
    setMode('streaming')
    setCurrentTranslation('')

    try {
      const response = await fetch('/api/translate/live/stream', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          filename: decodedFilename,
          project,
          msgid: entryList[idx].msgid,
          model: '',
        }),
      })

      const reader = response.body.getReader()
      const decoder = new TextDecoder()
      let accumulated = ''

      while (true) {
        const { done: rdone, value } = await reader.read()
        if (rdone) break
        const chunk = decoder.decode(value, { stream: true })
        for (const line of chunk.split('\n')) {
          if (!line.startsWith('data: ')) continue
          try {
            const json = JSON.parse(line.slice(6))
            if (json.error) { setError(json.error); break }
            if (json.token) {
              accumulated += json.token
              setCurrentTranslation(accumulated)
            }
          } catch { /* partial JSON line */ }
        }
      }
    } catch (e) {
      setError(e.message)
    }
    setStreaming(false)
    setMode('idle')
  }

  async function handleApprove(translation) {
    const entry = entries[currentIdx]
    await approveEntry(decodedFilename, entry.msgid, translation).catch(console.error)
    refreshRaw()
    setResults(prev => [...prev, { ...entry, msgstr: translation, status: 'approved' }])
    startEntry(entries, currentIdx + 1)
  }

  async function handleKeep(translation) {
    const entry = entries[currentIdx]
    await approveEntry(decodedFilename, entry.msgid, translation).catch(console.error)
    refreshRaw()
    setResults(prev => [...prev, { ...entry, msgstr: translation, status: 'approved' }])
    startEntry(entries, currentIdx + 1)
  }

  function refreshRaw() {
    const outName = decodedFilename.replace('.po', '-translated.po')
    fetch(`/api/files/${encodeURIComponent(outName)}/raw`)
      .then(r => r.ok ? r.json() : null)
      .then(d => { if (d?.content) setRawContent(d.content) })
      .catch(() => {})
  }

  function handleSkip() {
    const entry = entries[currentIdx]
    setResults(prev => [...prev, { ...entry, status: 'skipped' }])
    startEntry(entries, currentIdx + 1)
  }

  function handleRetranslate() {
    streamEntry(entries, currentIdx)
  }

  function handleExport() {
    const outName = decodedFilename.replace('.po', '-translated.po')
    window.location.href = `/api/files/${encodeURIComponent(outName)}/download`
  }

  const progress = entries.length > 0 ? Math.round((currentIdx / entries.length) * 100) : 0
  const currentEntry = entries[currentIdx]
  const currentMsgid = currentEntry?.msgid

  if (loading) return <div style={{ padding: '2rem' }}>Loading entries...</div>
  if (error) return <div style={{ padding: '2rem', color: '#f44336' }}>Error: {error} <button onClick={() => navigate('/')}>Back</button></div>
  if (entries.length === 0) return <div style={{ padding: '2rem' }}>No entries found. <button onClick={() => navigate('/')}>Back</button></div>

  return (
    <div style={{ display: 'flex', height: 'calc(100vh - 0px)', overflow: 'hidden' }}>
      {/* Left: PO raw viewer */}
      <div style={{ width: '45%', borderRight: '1px solid #e0e0e0', overflow: 'auto', background: '#fafafa', fontFamily: 'monospace', fontSize: 12 }}>
        <div style={{ padding: '0.75rem 1rem', borderBottom: '1px solid #e0e0e0', fontSize: 11, color: '#888', fontFamily: 'sans-serif', fontWeight: 600, textTransform: 'uppercase', letterSpacing: 1 }}>
          {decodedFilename} — raw
        </div>
        <div style={{ padding: '0.5rem 0' }}>
          <PoViewer content={rawContent} activeMsgid={currentMsgid} highlightRef={highlightRef} />
        </div>
      </div>

      {/* Right: translation panel */}
      <div style={{ flex: 1, overflow: 'auto', padding: '1.5rem' }}>
        <div style={{ maxWidth: 600, margin: '0 auto' }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '1.5rem' }}>
            <h2 style={{ margin: 0, fontSize: 20 }}>Live Translation</h2>
            <button onClick={() => navigate('/')} style={{ color: '#666', background: 'none', border: '1px solid #ddd', padding: '0.4rem 1rem', borderRadius: 4, cursor: 'pointer' }}>← Back</button>
          </div>

          {!done && currentEntry && (
            <>
              <div style={{ marginBottom: '0.5rem', display: 'flex', justifyContent: 'space-between', fontSize: 13, color: '#666' }}>
                <span>{decodedFilename}</span>
                <span>Entry {currentIdx + 1} of {entries.length} ({progress}%)</span>
              </div>
              <div style={{ height: 4, background: '#e0e0e0', borderRadius: 2, marginBottom: '1.5rem' }}>
                <div style={{ height: 4, background: '#4caf50', width: `${progress}%`, borderRadius: 2, transition: 'width 0.3s' }} />
              </div>

              {mode === 'review-existing' ? (
                <ExistingEntryCard
                  entry={currentEntry}
                  onKeep={handleKeep}
                  onRetranslate={handleRetranslate}
                  onSkip={handleSkip}
                />
              ) : (
                <EntryCard
                  entry={{ ...currentEntry, msgstr: currentTranslation }}
                  streaming={streaming}
                  onApprove={handleApprove}
                  onSkip={handleSkip}
                />
              )}
            </>
          )}

          {done && (
            <div style={{ textAlign: 'center', padding: '3rem', background: '#f5f5f5', borderRadius: 8 }}>
              <div style={{ fontSize: 48, marginBottom: '1rem' }}>✅</div>
              <h3>All entries processed!</h3>
              <p style={{ color: '#666' }}>
                {results.filter(e => e.status === 'approved').length} approved,{' '}
                {results.filter(e => e.status === 'skipped').length} skipped
              </p>
              <button
                onClick={handleExport}
                style={{ background: '#2196f3', color: 'white', border: 'none', padding: '0.75rem 2rem', borderRadius: 4, cursor: 'pointer', fontSize: 16 }}
              >
                Export PO File
              </button>
            </div>
          )}
        </div>
      </div>
    </div>
  )
}

// Renders raw PO content line by line, highlighting the block containing activeMsgid
function PoViewer({ content, activeMsgid, highlightRef }) {
  if (!content) return <div style={{ padding: '1rem', color: '#aaa' }}>No content</div>

  const lines = content.split('\n')

  // Find the line range of the active msgid block
  let blockStart = -1
  let blockEnd = -1
  if (activeMsgid) {
    const needle = `msgid "${activeMsgid.replace(/"/g, '\\"')}"`
    for (let i = 0; i < lines.length; i++) {
      if (lines[i] === needle || lines[i].startsWith(needle)) {
        blockStart = i
        // Find end: next blank line or next msgid
        for (let j = i + 1; j < lines.length; j++) {
          if (lines[j] === '' || lines[j].startsWith('msgid ')) {
            blockEnd = j - 1
            break
          }
        }
        if (blockEnd === -1) blockEnd = lines.length - 1
        break
      }
    }
  }

  return (
    <table style={{ borderCollapse: 'collapse', width: '100%' }}>
      <tbody>
        {lines.map((line, i) => {
          const inBlock = blockStart !== -1 && i >= blockStart && i <= blockEnd
          const isFirst = i === blockStart
          return (
            <tr
              key={i}
              ref={isFirst ? highlightRef : null}
              style={{ background: inBlock ? '#fff9c4' : 'transparent' }}
            >
              <td style={{ padding: '1px 8px', color: '#bbb', userSelect: 'none', textAlign: 'right', minWidth: 36, borderRight: '1px solid #e8e8e8', fontSize: 11 }}>
                {i + 1}
              </td>
              <td style={{ padding: '1px 12px', whiteSpace: 'pre-wrap', wordBreak: 'break-all', color: lineColor(line) }}>
                {line || '\u00a0'}
              </td>
            </tr>
          )
        })}
      </tbody>
    </table>
  )
}

function lineColor(line) {
  if (line.startsWith('#')) return '#888'
  if (line.startsWith('msgid')) return '#1565c0'
  if (line.startsWith('msgstr')) return '#2e7d32'
  if (line.startsWith('"')) return '#555'
  return '#333'
}

function ExistingEntryCard({ entry, onKeep, onRetranslate, onSkip }) {
  const [edited, setEdited] = useState(entry.msgstr)

  return (
    <div style={{ border: '1px solid #ddd', borderRadius: 8, padding: '1.5rem', background: '#fff' }}>
      <div style={{ marginBottom: '1rem' }}>
        <div style={{ fontSize: 11, fontWeight: 600, color: '#888', textTransform: 'uppercase', letterSpacing: 1, marginBottom: 6 }}>Source</div>
        <div style={{ fontFamily: 'monospace', background: '#f5f5f5', padding: '0.75rem', borderRadius: 4, fontSize: 14 }}>{entry.msgid}</div>
      </div>

      <div style={{ marginBottom: '1rem' }}>
        <div style={{ fontSize: 11, fontWeight: 600, color: '#2196f3', textTransform: 'uppercase', letterSpacing: 1, marginBottom: 6 }}>
          Existing Translation
        </div>
        <textarea
          value={edited}
          onChange={e => setEdited(e.target.value)}
          rows={3}
          style={{ width: '100%', fontFamily: 'monospace', fontSize: 14, padding: '0.75rem', borderRadius: 4, border: '1px solid #2196f3', boxSizing: 'border-box', resize: 'vertical' }}
        />
      </div>

      <div style={{ display: 'flex', gap: '0.5rem', flexWrap: 'wrap' }}>
        <button
          onClick={() => onKeep(edited)}
          style={{ background: '#4caf50', color: 'white', border: 'none', padding: '0.5rem 1.25rem', borderRadius: 4, cursor: 'pointer', fontWeight: 600 }}
        >
          Keep
        </button>
        <button
          onClick={onRetranslate}
          style={{ background: '#ff9800', color: 'white', border: 'none', padding: '0.5rem 1.25rem', borderRadius: 4, cursor: 'pointer' }}
        >
          Re-translate
        </button>
        <button
          onClick={onSkip}
          style={{ background: 'none', color: '#666', border: '1px solid #ddd', padding: '0.5rem 1.25rem', borderRadius: 4, cursor: 'pointer' }}
        >
          Skip
        </button>
      </div>
    </div>
  )
}
