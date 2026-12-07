import { useState, useEffect, useRef } from 'react'
import { useParams, useNavigate, useSearchParams, Link } from 'react-router-dom'
import { useQuery } from '@tanstack/react-query'
import EntryCard from '../components/EntryCard'
import AutoResizeTextarea from '../components/AutoResizeTextarea'
import { approveEntry, fetchSettings, fetchProviders } from '../api'

function cleanDraft(text) {
  if (!text) return ''
  const s = text.trim()
  if ((s.startsWith('{') && s.endsWith('}')) || (s.startsWith('```') && s.includes('{'))) {
    try {
      const unquoted = s.replace(/^```(?:json)?\s*/i, '').replace(/\s*```$/, '').trim()
      let parsed = null
      try {
        parsed = JSON.parse(unquoted)
      } catch {
        const jsonStyle = unquoted
          .replace(/'/g, '"')
          .replace(/\bTrue\b/g, 'true')
          .replace(/\bFalse\b/g, 'false')
          .replace(/\bNone\b/g, 'null')
        parsed = JSON.parse(jsonStyle)
      }
      if (parsed && typeof parsed === 'object') {
        const val = parsed.content || parsed.text || parsed.translation || parsed.translated || parsed.value || parsed.result
        if (typeof val === 'string' && val.trim()) return val.trim()
      }
    } catch {
      // keep raw text when not a dict wrapper
    }
  }
  return text
}

export default function LiveTranslation() {
  const { filename } = useParams()
  const navigate = useNavigate()
  const [searchParams, setSearchParams] = useSearchParams()
  const decodedFilename = decodeURIComponent(filename)
  const project = decodedFilename.replace('.po', '')

  const isReviewParam = searchParams.get('review') === 'true' || searchParams.get('mode') === 'review'
  const [reviewMode, setReviewMode] = useState(isReviewParam)
  const reviewModeRef = useRef(isReviewParam)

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
  const [sourceLang, setSourceLang] = useState('en')
  const [targetLang, setTargetLang] = useState('id')

  const highlightRef = useRef(null)
  const streamAbortRef = useRef(null)
  const sourceLangRef = useRef('en')
  const targetLangRef = useRef('id')

  const { data: settings } = useQuery({ queryKey: ['settings'], queryFn: fetchSettings })

  useEffect(() => {
    if (settings) {
      const sl = settings.source_lang || 'en'
      const tl = settings.target_lang || 'id'
      setSourceLang(sl)
      setTargetLang(tl)
      sourceLangRef.current = sl
      targetLangRef.current = tl
    }
  }, [settings])
  const { data: providers = [] } = useQuery({ queryKey: ['providers'], queryFn: fetchProviders })
  const activeProvider = providers.find(p => p.id === settings?.active_provider)
  const ready = !!activeProvider && !!activeProvider.model

  useEffect(() => {
    Promise.all([
      fetch(`/api/translate/live/entries?filename=${encodeURIComponent(decodedFilename)}`).then(r => {
        if (!r.ok) throw new Error('Failed to load entries')
        return r.json()
      }),
      (() => {
        const outName = decodedFilename.replace('.po', '-translated.po')
        return fetch(`/api/files/${encodeURIComponent(outName)}/raw`)
          .then(r => (r.ok ? r.json() : null))
          .then(d => (d?.content ? d : fetch(`/api/files/${encodeURIComponent(decodedFilename)}/raw`).then(r => (r.ok ? r.json() : { content: '' }))))
      })(),
    ])
      .then(([data, raw]) => {
        setEntries(data)
        setRawContent(raw.content || '')
        setLoading(false)
        if (data.length > 0) startEntry(data, 0)
      })
      .catch(e => { setError(e.message); setLoading(false) })

    return () => {
      if (streamAbortRef.current) {
        streamAbortRef.current.abort()
      }
    }
  }, [decodedFilename])

  useEffect(() => {
    if (highlightRef.current) {
      highlightRef.current.scrollIntoView({ block: 'center', behavior: 'smooth' })
    }
  }, [currentIdx])

  function abortActiveStream() {
    if (streamAbortRef.current) {
      streamAbortRef.current.abort()
      streamAbortRef.current = null
    }
  }

  function toggleReviewMode(val) {
    setReviewMode(val)
    reviewModeRef.current = val
    if (val) {
      abortActiveStream()
      setStreaming(false)
      setSearchParams({ review: 'true' }, { replace: true })
      const entry = entries[currentIdx]
      if (entry) {
        setCurrentTranslation(entry.msgstr || '')
        setMode(entry.msgstr ? 'review-existing' : 'idle')
      }
    } else {
      setSearchParams({}, { replace: true })
      const entry = entries[currentIdx]
      if (entry && !entry.msgstr && ready) {
        streamEntry(entries, currentIdx)
      }
    }
  }

  function startEntry(entryList, idx) {
    abortActiveStream()
    if (idx >= entryList.length) {
      setDone(true)
      setStreaming(false)
      return
    }
    setDone(false)
    setCurrentIdx(idx)
    const entry = entryList[idx]
    if (entry.msgstr) {
      setCurrentTranslation(entry.msgstr)
      setMode('review-existing')
      setStreaming(false)
    } else if (reviewModeRef.current || !ready) {
      setCurrentTranslation('')
      setMode('idle')
      setStreaming(false)
    } else {
      streamEntry(entryList, idx)
    }
  }

  async function streamEntry(entryList, idx) {
    abortActiveStream()
    const controller = new AbortController()
    streamAbortRef.current = controller

    setStreaming(true)
    setMode('streaming')
    setCurrentTranslation('')

    try {
      const response = await fetch('/api/translate/live/stream', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        signal: controller.signal,
        body: JSON.stringify({
          filename: decodedFilename,
          project,
          msgid: entryList[idx].msgid,
          msgid_plural: entryList[idx].msgid_plural || '',
          comment: entryList[idx].comment || '',
          occurrences: entryList[idx].occurrences || [],
          model: '',
          source_lang: sourceLangRef.current,
          target_lang: targetLangRef.current,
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
      if (!controller.signal.aborted) {
        setCurrentTranslation(cleanDraft(accumulated))
      }
    } catch (e) {
      if (e.name !== 'AbortError') {
        setError(e.message)
      }
    } finally {
      if (streamAbortRef.current === controller) {
        streamAbortRef.current = null
        setStreaming(false)
        setMode('idle')
      }
    }
  }

  async function saveAndAdvance(translation, fuzzy = false) {
    const entry = entries[currentIdx]
    const cleaned = cleanDraft(translation)
    await approveEntry(decodedFilename, entry.msgid, cleaned, fuzzy).catch(console.error)

    const updatedEntries = entries.map((e, idx) => (
      idx === currentIdx
        ? { ...e, msgstr: cleaned, translated: Boolean(cleaned.trim()), fuzzy }
        : e
    ))
    setEntries(updatedEntries)
    refreshRaw()
    setResults(prev => [...prev, { ...entry, msgstr: cleaned, fuzzy, status: 'approved' }])
    startEntry(updatedEntries, currentIdx + 1)
  }

  function refreshRaw() {
    const outName = decodedFilename.replace('.po', '-translated.po')
    fetch(`/api/files/${encodeURIComponent(outName)}/raw`)
      .then(r => (r.ok ? r.json() : null))
      .then(d => { if (d?.content) setRawContent(d.content) })
      .catch(() => {})
  }

  function handleSkip() {
    const entry = entries[currentIdx]
    setResults(prev => [...prev, { ...entry, status: 'skipped' }])
    startEntry(entries, currentIdx + 1)
  }

  function handleRetranslate() {
    if (!ready) return
    streamEntry(entries, currentIdx)
  }

  async function handleClearTranslations() {
    if (!window.confirm('Kosongkan semua terjemahan? Struktur file tetap ada tapi semua msgstr akan dihapus. Tindakan ini tidak bisa dibatalkan.')) return
    abortActiveStream()
    const outName = decodedFilename.replace('.po', '-translated.po')
    const targetName = await fetch(`/api/files/${encodeURIComponent(outName)}/raw`)
      .then(r => (r.ok ? outName : decodedFilename))
    await fetch(`/api/files/${encodeURIComponent(targetName)}/clear-translations`, { method: 'POST' })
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
    window.location.href = `/api/files/${encodeURIComponent(decodedFilename)}/download`
  }

  const translatedCount = entries.filter(e => e.msgstr || results.some(r => r.msgid === e.msgid && r.status === 'approved')).length
  const fuzzyCount = entries.filter(e => e.fuzzy).length
  const progress = entries.length > 0 ? Math.round((translatedCount / entries.length) * 100) : 0
  const currentEntry = entries[currentIdx]

  if (loading) return <div style={{ padding: '2rem' }}>Loading entries...</div>
  if (!ready && !reviewMode) return (
    <div style={{ padding: '2rem', maxWidth: 560, margin: '0 auto' }}>
      <div style={{ padding: '1.5rem', background: '#fff8e1', border: '1px solid #ffe082', borderRadius: 8 }}>
        <strong>⚠ No active provider</strong>
        <p style={{ margin: '0.5rem 0 1rem', color: '#555', fontSize: 14 }}>
          Live translation needs an LLM provider to be configured, or switch to Review Mode to inspect/edit existing entries.
        </p>
        <div style={{ display: 'flex', gap: '0.75rem', flexWrap: 'wrap' }}>
          <Link to="/settings" style={{ background: '#2196f3', color: 'white', padding: '0.5rem 1rem', borderRadius: 4, textDecoration: 'none', fontSize: 13 }}>Open Settings</Link>
          <button onClick={() => toggleReviewMode(true)} style={{ background: '#4caf50', color: 'white', border: 'none', padding: '0.5rem 1rem', borderRadius: 4, cursor: 'pointer', fontSize: 13 }}>Open Review Mode</button>
          <button onClick={() => navigate('/')} style={{ border: '1px solid #ddd', background: 'none', padding: '0.5rem 1rem', borderRadius: 4, cursor: 'pointer', fontSize: 13 }}>Back</button>
        </div>
      </div>
    </div>
  )
  if (error) return <div style={{ padding: '2rem', color: '#f44336' }}>Error: {error} <button onClick={() => navigate('/')}>Back</button></div>
  if (entries.length === 0) return <div style={{ padding: '2rem' }}>No entries found. <button onClick={() => navigate('/')}>Back</button></div>

  return (
    <div style={{ display: 'flex', height: 'calc(100vh - 50px)', overflow: 'hidden' }}>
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
        <div style={{ maxWidth: 640, margin: '0 auto' }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '1rem', gap: '0.75rem', flexWrap: 'wrap' }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: '0.6rem' }}>
              <h2 style={{ margin: 0, fontSize: 20 }}>Live Translation</h2>
              <span style={{
                fontSize: 11,
                fontWeight: 700,
                padding: '0.15rem 0.5rem',
                borderRadius: 4,
                background: reviewMode ? '#e8f5e9' : '#e3f2fd',
                color: reviewMode ? '#2e7d32' : '#1565c0',
              }}>
                {reviewMode ? 'REVIEW MODE' : 'LIVE TRANSLATE'}
              </span>
            </div>
            <div style={{ display: 'flex', alignItems: 'center', gap: '0.6rem', flexWrap: 'wrap' }}>
              <label style={{ display: 'inline-flex', flexDirection: 'row', alignItems: 'center', gap: '0.25rem', fontSize: 12, color: '#555' }}>
                From
                <input
                  list="po-lang-presets"
                  value={sourceLang}
                  onChange={e => { setSourceLang(e.target.value); sourceLangRef.current = e.target.value }}
                  style={{ width: 46, padding: '0.2rem 0.35rem', border: '1px solid #ddd', borderRadius: 4, fontSize: 12 }}
                />
              </label>
              <span style={{ color: '#999', fontSize: 12 }}>→</span>
              <label style={{ display: 'inline-flex', flexDirection: 'row', alignItems: 'center', gap: '0.25rem', fontSize: 12, color: '#555' }}>
                To
                <input
                  list="po-lang-presets"
                  value={targetLang}
                  onChange={e => { setTargetLang(e.target.value); targetLangRef.current = e.target.value }}
                  style={{ width: 46, padding: '0.2rem 0.35rem', border: '1px solid #ddd', borderRadius: 4, fontSize: 12 }}
                />
              </label>
              <label style={{ display: 'inline-flex', flexDirection: 'row', alignItems: 'center', gap: '0.35rem', fontSize: 13, cursor: 'pointer' }}>
                <input type="checkbox" checked={reviewMode} onChange={e => toggleReviewMode(e.target.checked)} />
                <span>Review mode</span>
              </label>
              <button onClick={() => navigate('/')} style={{ color: '#666', background: 'none', border: '1px solid #ddd', padding: '0.4rem 1rem', borderRadius: 4, cursor: 'pointer' }}>← Back</button>
            </div>
          </div>

          {!done && currentEntry && (
            <>
              <div style={{ marginBottom: '0.5rem', display: 'flex', justifyContent: 'space-between', fontSize: 13, color: '#666' }}>
                <span>{decodedFilename}</span>
                <span>
                  Entry {currentIdx + 1} of {entries.length} — {translatedCount} translated ({progress}%)
                  {fuzzyCount > 0 && ` · ${fuzzyCount} fuzzy`}
                </span>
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
                  onKeep={(text, fuzzy) => saveAndAdvance(text, fuzzy)}
                  onRetranslate={handleRetranslate}
                  onSkip={handleSkip}
                  canTranslate={ready}
                />
              ) : (
                <EntryCard
                  entry={{ ...currentEntry, msgstr: currentTranslation }}
                  streaming={streaming}
                  onApprove={(text, fuzzy) => saveAndAdvance(text, fuzzy)}
                  onSkip={handleSkip}
                  onRetranslate={handleRetranslate}
                  canTranslate={ready}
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
              <div style={{ display: 'flex', gap: '0.75rem', justifyContent: 'center' }}>
                <button
                  onClick={() => startEntry(entries, 0)}
                  style={{ background: '#fff', color: '#444', border: '1px solid #ccc', padding: '0.75rem 1.25rem', borderRadius: 4, cursor: 'pointer', fontSize: 14 }}
                >
                  Review from #1
                </button>
                <button
                  onClick={handleExport}
                  style={{ background: '#2196f3', color: 'white', border: 'none', padding: '0.75rem 2rem', borderRadius: 4, cursor: 'pointer', fontSize: 16 }}
                >
                  Export PO File
                </button>
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  )
}

function unescapePoQuoted(line) {
  const m = line.match(/"((?:\\.|[^"\\])*)"/)
  if (!m) return ''
  return m[1]
    .replace(/\\n/g, '\n')
    .replace(/\\t/g, '\t')
    .replace(/\\"/g, '"')
    .replace(/\\\\/g, '\\')
}

// Build index: for each entry msgid, find its line range in the raw content (supports single and multiline msgids)
function buildEntryLineMap(lines, entries) {
  const blocks = []
  let i = 0
  while (i < lines.length) {
    if (lines[i].startsWith('msgid ')) {
      let idText = unescapePoQuoted(lines[i].slice(6))
      let j = i + 1
      while (j < lines.length && lines[j].startsWith('"')) {
        idText += unescapePoQuoted(lines[j])
        j++
      }
      let end = lines.length - 1
      for (let k = j; k < lines.length; k++) {
        if (lines[k] === '' || lines[k].startsWith('msgid ')) {
          end = lines[k] === '' ? k - 1 : k - 1
          break
        }
      }
      if (idText) {
        blocks.push({ idText, start: i, end })
      }
      i = end + 1
    } else {
      i++
    }
  }

  const map = []
  const used = new Set()
  for (let ei = 0; ei < entries.length; ei++) {
    const target = entries[ei].msgid
    const idx = blocks.findIndex((b, bi) => !used.has(bi) && b.idText === target)
    if (idx !== -1) {
      used.add(idx)
      map.push({ entryIdx: ei, start: blocks[idx].start, end: blocks[idx].end })
    }
  }
  return map
}

function PoViewer({ content, entries, activeIdx, highlightRef, onClickEntry }) {
  if (!content) return <div style={{ padding: '1rem', color: '#aaa' }}>No content</div>

  const lines = content.split('\n')
  const entryMap = buildEntryLineMap(lines, entries)

  const lineToEntry = new Array(lines.length).fill(null)
  const startLineToNum = new Map()
  for (const { entryIdx, start, end } of entryMap) {
    startLineToNum.set(start, entryIdx + 1)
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
          const entryNum = startLineToNum.get(i) ?? null
          const isClickable = entryIdx !== null

          return (
            <tr
              key={i}
              ref={isBlockStart ? highlightRef : null}
              onClick={isClickable ? () => onClickEntry(entryIdx) : undefined}
              style={{
                background: isActive ? '#fff9c4' : 'transparent',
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

  const lastTranslatedIdx = (() => {
    for (let i = entries.length - 1; i >= 0; i--) {
      if (entries[i].msgstr) return i
    }
    return -1
  })()

  const firstUntranslatedIdx = entries.findIndex(e => !e.msgstr)
  const firstFuzzyIdx = entries.findIndex(e => e.fuzzy)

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
      {firstUntranslatedIdx >= 0 && firstUntranslatedIdx !== currentIdx && (
        <button
          onClick={() => onJump(firstUntranslatedIdx)}
          title={`Jump to first untranslated: entry ${firstUntranslatedIdx + 1}`}
          style={{ fontSize: 12, padding: '0.3rem 0.75rem', border: '1px solid #90caf9', borderRadius: 4, background: '#e3f2fd', cursor: 'pointer', color: '#1565c0' }}
        >
          ⏭ Next untranslated (#{firstUntranslatedIdx + 1})
        </button>
      )}
      {lastTranslatedIdx >= 0 && (
        <button
          onClick={() => onJump(lastTranslatedIdx)}
          title={`Jump to last translated: entry ${lastTranslatedIdx + 1}`}
          style={{ fontSize: 12, padding: '0.3rem 0.75rem', border: '1px solid #ddd', borderRadius: 4, background: '#f5f5f5', cursor: 'pointer', color: '#555' }}
        >
          ↩ Last translated (#{lastTranslatedIdx + 1})
        </button>
      )}
      {firstFuzzyIdx >= 0 && (
        <button
          onClick={() => onJump(firstFuzzyIdx)}
          title={`Jump to first fuzzy entry: #${firstFuzzyIdx + 1}`}
          style={{ fontSize: 12, padding: '0.3rem 0.75rem', border: '1px solid #ffe082', borderRadius: 4, background: '#fff8e1', cursor: 'pointer', color: '#e65100' }}
        >
          ⚑ Fuzzy (#{firstFuzzyIdx + 1})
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

function ExistingEntryCard({ entry, onKeep, onRetranslate, onSkip, canTranslate = true }) {
  const [edited, setEdited] = useState(entry.msgstr || '')
  const [fuzzy, setFuzzy] = useState(Boolean(entry.fuzzy))

  useEffect(() => {
    setEdited(entry.msgstr || '')
  }, [entry.msgstr, entry.msgid])

  useEffect(() => {
    setFuzzy(Boolean(entry.fuzzy))
  }, [entry.fuzzy, entry.msgid])

  return (
    <div style={{ border: '1px solid #ddd', borderRadius: 8, padding: '1.5rem', background: '#fff' }}>
      <div style={{ marginBottom: '1rem' }}>
        <div style={{ fontSize: 11, fontWeight: 600, color: '#888', textTransform: 'uppercase', letterSpacing: 1, marginBottom: 6 }}>Source</div>
        <div style={{ fontFamily: 'monospace', background: '#f5f5f5', padding: '0.75rem', borderRadius: 4, fontSize: 14, whiteSpace: 'pre-wrap' }}>{entry.msgid}</div>
      </div>

      {(entry.comment || entry.occurrences?.length > 0) && (
        <div style={{ marginBottom: '1rem', fontSize: 12, color: '#666', background: '#f8fafc', padding: '0.5rem 0.75rem', borderRadius: 4, border: '1px solid #e8eef3' }}>
          {entry.comment && <div><strong>Note:</strong> {entry.comment}</div>}
          {entry.occurrences?.length > 0 && (
            <div style={{ fontFamily: 'monospace', fontSize: 11, marginTop: entry.comment ? 3 : 0 }}>
              Locations: {entry.occurrences.slice(0, 4).map(([f, l]) => `${f}:${l}`).join(', ')}
            </div>
          )}
        </div>
      )}

      <div style={{ marginBottom: '1rem' }}>
        <div style={{ fontSize: 11, fontWeight: 600, color: '#2196f3', textTransform: 'uppercase', letterSpacing: 1, marginBottom: 6 }}>
          Existing Translation
        </div>
        <AutoResizeTextarea
          value={edited}
          onChange={e => setEdited(e.target.value)}
          minHeight={84}
          style={{ fontSize: 14, padding: '0.75rem', borderRadius: 4, border: '1px solid #2196f3', lineHeight: 1.5 }}
        />
      </div>

      <div style={{ marginBottom: '1rem' }}>
        <label style={{ display: 'inline-flex', flexDirection: 'row', alignItems: 'center', gap: '0.4rem', fontSize: 13, color: '#555', cursor: 'pointer' }}>
          <input type="checkbox" checked={fuzzy} onChange={e => setFuzzy(e.target.checked)} />
          <span>Mark as fuzzy (<code>#, fuzzy</code>)</span>
        </label>
      </div>

      <div style={{ display: 'flex', gap: '0.5rem', flexWrap: 'wrap' }}>
        <button
          onClick={() => onKeep(edited, fuzzy)}
          style={{ background: '#4caf50', color: 'white', border: 'none', padding: '0.5rem 1.25rem', borderRadius: 4, cursor: 'pointer', fontWeight: 600 }}
        >
          Keep
        </button>
        <button
          onClick={onRetranslate}
          disabled={!canTranslate}
          title={!canTranslate ? 'Configure a provider first' : ''}
          style={{ background: canTranslate ? '#ff9800' : '#ffe0b2', color: 'white', border: 'none', padding: '0.5rem 1.25rem', borderRadius: 4, cursor: canTranslate ? 'pointer' : 'not-allowed' }}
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
