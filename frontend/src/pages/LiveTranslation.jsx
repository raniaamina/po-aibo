import { useState, useEffect, useRef } from 'react'
import { useParams, useNavigate, Link } from 'react-router-dom'
import { useQuery } from '@tanstack/react-query'
import EntryCard from '../components/EntryCard'
import { approveEntry, fetchSettings, fetchProviders } from '../api'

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

  const { data: settings } = useQuery({ queryKey: ['settings'], queryFn: fetchSettings })
  const { data: providers = [] } = useQuery({ queryKey: ['providers'], queryFn: fetchProviders })
  const activeProvider = providers.find(p => p.id === settings?.active_provider)
  const ready = !!activeProvider && !!activeProvider.model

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
          msgid_plural: entryList[idx].msgid_plural || '',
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

  async function handleClearTranslations() {
    if (!window.confirm('Kosongkan semua terjemahan? Struktur file tetap ada tapi semua msgstr akan dihapus. Tindakan ini tidak bisa dibatalkan.')) return
    const outName = decodedFilename.replace('.po', '-translated.po')
    // Clear the output file if it exists, otherwise clear the source
    const targetName = await fetch(`/api/files/${encodeURIComponent(outName)}/raw`)
      .then(r => r.ok ? outName : decodedFilename)
    await fetch(`/api/files/${encodeURIComponent(targetName)}/clear-translations`, { method: 'POST' })
    // Reset state and reload
    setResults([])
    setDone(false)
    setCurrentIdx(0)
    setMode('idle')
    setCurrentTranslation('')
    const [data, raw] = await Promise.all([
      fetch(`/api/translate/live/entries?filename=${encodeURIComponent(decodedFilename)}`).then(r => r.json()),
      fetch(`/api/files/${encodeURIComponent(targetName)}/raw`).then(r => r.json()),
    ])
    setEntries(data)
    setRawContent(raw.content || '')
    if (data.length > 0) startEntry(data, 0)
  }

  function handleExport() {
    const outName = decodedFilename.replace('.po', '-translated.po')
    window.location.href = `/api/files/${encodeURIComponent(outName)}/download`
  }

  const translatedCount = entries.filter(e => e.msgstr || results.some(r => r.msgid === e.msgid && r.status === 'approved')).length
  const progress = entries.length > 0 ? Math.round((translatedCount / entries.length) * 100) : 0
  const currentEntry = entries[currentIdx]

  if (loading) return <div style={{ padding: '2rem' }}>Loading entries...</div>
  if (!ready) return (
    <div style={{ padding: '2rem', maxWidth: 560, margin: '0 auto' }}>
      <div style={{ padding: '1.5rem', background: '#fff8e1', border: '1px solid #ffe082', borderRadius: 8 }}>
        <strong>⚠ No active provider</strong>
        <p style={{ margin: '0.5rem 0 1rem', color: '#555', fontSize: 14 }}>
          Live translation needs an LLM provider to be configured and selected as default.
        </p>
        <div style={{ display: 'flex', gap: '0.75rem' }}>
          <Link to="/settings" style={{ background: '#2196f3', color: 'white', padding: '0.5rem 1rem', borderRadius: 4, textDecoration: 'none', fontSize: 13 }}>Open Settings</Link>
          <button onClick={() => navigate('/')} style={{ border: '1px solid #ddd', background: 'none', padding: '0.5rem 1rem', borderRadius: 4, cursor: 'pointer', fontSize: 13 }}>Back</button>
        </div>
      </div>
    </div>
  )
  if (error) return <div style={{ padding: '2rem', color: '#f44336' }}>Error: {error} <button onClick={() => navigate('/')}>Back</button></div>
  if (entries.length === 0) return <div style={{ padding: '2rem' }}>No entries found. <button onClick={() => navigate('/')}>Back</button></div>

  return (
    <div style={{ display: 'flex', height: 'calc(100vh - 0px)', overflow: 'hidden' }}>
      {/* Left: PO raw viewer */}
      <div style={{ width: '45%', borderRight: '1px solid #e0e0e0', display: 'flex', flexDirection: 'column', background: '#fafafa', fontFamily: 'monospace', fontSize: 12 }}>
        <div style={{ padding: '0.5rem 1rem', borderBottom: '1px solid #e0e0e0', fontSize: 11, color: '#888', fontFamily: 'sans-serif', fontWeight: 600, textTransform: 'uppercase', letterSpacing: 1, flexShrink: 0, display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
          <span>{decodedFilename} — raw</span>
          <button
            onClick={handleClearTranslations}
            title="Delete all saved translations and start fresh"
            style={{ fontSize: 11, padding: '0.2rem 0.6rem', border: '1px solid #f44336', borderRadius: 4, background: 'none', color: '#f44336', cursor: 'pointer', fontWeight: 400, textTransform: 'none', letterSpacing: 0 }}
          >
            Clear all
          </button>
        </div>
        <div style={{ flex: 1, overflow: 'auto' }}>
          <PoViewer
            content={rawContent}
            entries={entries}
            activeIdx={currentIdx}
            highlightRef={highlightRef}
            onClickEntry={idx => startEntry(entries, idx)}
          />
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
                <span>Entry {currentIdx + 1} of {entries.length} — {translatedCount} translated ({progress}%)</span>
              </div>
              <div style={{ height: 4, background: '#e0e0e0', borderRadius: 2, marginBottom: '0.75rem' }}>
                <div style={{ height: 4, background: '#4caf50', width: `${progress}%`, borderRadius: 2, transition: 'width 0.3s' }} />
              </div>
              <JumpToolbar
                entries={entries}
                currentIdx={currentIdx}
                onJump={idx => startEntry(entries, idx)}
              />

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

// Build index: for each entry msgid, find its line range in the raw content
function buildEntryLineMap(lines, entries) {
  // Map from msgid → { start, end, entryIdx }
  const map = []
  for (let ei = 0; ei < entries.length; ei++) {
    const msgid = entries[ei].msgid
    const needle = `msgid "${msgid.replace(/\\/g, '\\\\').replace(/"/g, '\\"')}"`
    for (let i = 0; i < lines.length; i++) {
      if (lines[i] === needle || lines[i].startsWith(needle + '"') || lines[i] === needle) {
        let end = lines.length - 1
        for (let j = i + 1; j < lines.length; j++) {
          if (lines[j] === '' || (lines[j].startsWith('msgid ') && j > i)) {
            end = j - 1
            break
          }
        }
        map.push({ entryIdx: ei, start: i, end })
        break
      }
    }
  }
  return map
}

function PoViewer({ content, entries, activeIdx, highlightRef, onClickEntry }) {
  if (!content) return <div style={{ padding: '1rem', color: '#aaa' }}>No content</div>

  const lines = content.split('\n')
  const entryMap = buildEntryLineMap(lines, entries)

  // line → { entryIdx, inBlock }
  const lineToEntry = new Array(lines.length).fill(null)
  for (const { entryIdx, start, end } of entryMap) {
    for (let i = start; i <= end; i++) {
      lineToEntry[i] = entryIdx
    }
  }

  const activeBlock = entryMap.find(e => e.entryIdx === activeIdx)

  return (
    <table style={{ borderCollapse: 'collapse', width: '100%' }}>
      <tbody>
        {lines.map((line, i) => {
          const entryIdx = lineToEntry[i]
          const isActive = activeBlock && i >= activeBlock.start && i <= activeBlock.end
          const isBlockStart = activeBlock && i === activeBlock.start
          const isEntryStart = entryMap.find(e => e.start === i)
          const entryNum = isEntryStart ? isEntryStart.entryIdx + 1 : null
          const isClickable = entryIdx !== null

          return (
            <tr
              key={i}
              ref={isBlockStart ? highlightRef : null}
              onClick={isClickable ? () => onClickEntry(entryIdx) : undefined}
              style={{
                background: isActive ? '#fff9c4' : isClickable ? 'transparent' : 'transparent',
                cursor: isClickable ? 'pointer' : 'default',
              }}
              onMouseEnter={e => { if (isClickable) e.currentTarget.style.background = isActive ? '#fff176' : '#f0f0f0' }}
              onMouseLeave={e => { e.currentTarget.style.background = isActive ? '#fff9c4' : 'transparent' }}
            >
              <td style={{ padding: '1px 6px', color: '#bbb', userSelect: 'none', textAlign: 'right', minWidth: 28, borderRight: '1px solid #e8e8e8', fontSize: 10 }}>
                {entryNum != null
                  ? <span style={{ color: '#999', fontWeight: 600 }}>#{entryNum}</span>
                  : null}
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

function JumpToolbar({ entries, currentIdx, onJump }) {
  const [jumpInput, setJumpInput] = useState('')

  // Find last translated entry index
  const lastTranslatedIdx = (() => {
    for (let i = entries.length - 1; i >= 0; i--) {
      if (entries[i].msgstr) return i
    }
    return -1
  })()

  function handleJumpSubmit(e) {
    e.preventDefault()
    const n = parseInt(jumpInput, 10)
    if (!isNaN(n) && n >= 1 && n <= entries.length) {
      onJump(n - 1)
      setJumpInput('')
    }
  }

  return (
    <div style={{ display: 'flex', gap: '0.5rem', alignItems: 'center', marginBottom: '1rem', flexWrap: 'wrap' }}>
      {lastTranslatedIdx >= 0 && (
        <button
          onClick={() => onJump(lastTranslatedIdx)}
          title={`Jump to last translated: entry ${lastTranslatedIdx + 1}`}
          style={{ fontSize: 12, padding: '0.3rem 0.75rem', border: '1px solid #ddd', borderRadius: 4, background: '#f5f5f5', cursor: 'pointer', color: '#555' }}
        >
          ↩ Last translated (#{lastTranslatedIdx + 1})
        </button>
      )}
      <form onSubmit={handleJumpSubmit} style={{ display: 'flex', gap: '0.25rem' }}>
        <input
          type="number"
          min={1}
          max={entries.length}
          value={jumpInput}
          onChange={e => setJumpInput(e.target.value)}
          placeholder={`Go to # (1–${entries.length})`}
          style={{ width: 140, fontSize: 12, padding: '0.3rem 0.5rem', border: '1px solid #ddd', borderRadius: 4 }}
        />
        <button
          type="submit"
          style={{ fontSize: 12, padding: '0.3rem 0.75rem', border: '1px solid #ddd', borderRadius: 4, background: '#f5f5f5', cursor: 'pointer', color: '#555' }}
        >
          Go
        </button>
      </form>
    </div>
  )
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
