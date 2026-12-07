import { useState, useEffect, useRef, useMemo } from 'react'
import { useParams, useNavigate, useSearchParams, Link } from 'react-router-dom'
import { useQuery } from '@tanstack/react-query'
import AutoResizeTextarea from '../components/AutoResizeTextarea'
import {
  massTranslateStream,
  pauseMassTranslate,
  resumeMassTranslate,
  stopMassTranslate,
  getMassSession,
  exportTranslated,
  clearTranslations,
  replaceInMass,
  fetchSettings,
  fetchProviders,
} from '../api'

const STATUS_STYLE = {
  translated: { background: '#e8f5e9' },
  failed: { background: '#ffebee' },
  skipped_already_translated: { background: '#f5f5f5' },
  skipped: { background: '#fafafa' },
}

export default function MassTranslation() {
  const { filename } = useParams()
  const navigate = useNavigate()
  const [searchParams] = useSearchParams()
  const decodedFilename = decodeURIComponent(filename)
  const project = decodedFilename.replace('.po', '')

  const [phase, setPhase] = useState('idle') // idle | resume-prompt | translating | review
  const [entries, setEntries] = useState([])
  const [cachedSession, setCachedSession] = useState(null)
  const [progress, setProgress] = useState({ done: 0, total: 0, current: '' })
  const [paused, setPaused] = useState(false)
  const [concurrency, setConcurrency] = useState(() => {
    const p = parseInt(sessionStorage.getItem('po_marathon_parallel') || '4', 10)
    return Number.isFinite(p) && p >= 1 ? Math.min(16, p) : 4
  })
  const [error, setError] = useState('')
  const [clearing, setClearing] = useState(false)
  const [sourceLang, setSourceLang] = useState('en')
  const [targetLang, setTargetLang] = useState('id')

  // Marathon state
  const isMarathonParam = searchParams.get('marathon') === '1'
  const marathonFiles = useMemo(() => {
    try {
      return JSON.parse(sessionStorage.getItem('po_marathon_files') || '[]')
    } catch {
      return []
    }
  }, [decodedFilename])
  const marathonActive = isMarathonParam && sessionStorage.getItem('po_marathon_active') === '1' && marathonFiles.length > 0
  const marathonIdx = marathonFiles.indexOf(decodedFilename)
  const [marathonAdvancing, setMarathonAdvancing] = useState(false)
  const [marathonCompleted, setMarathonCompleted] = useState(false)
  const marathonTimerRef = useRef(null)

  // Find & Replace state
  const [showFindReplace, setShowFindReplace] = useState(false)
  const [findText, setFindText] = useState('')
  const [replaceText, setReplaceText] = useState('')
  const [matchCase, setMatchCase] = useState(false)
  const [replacing, setReplacing] = useState(false)
  const [replaceFeedback, setReplaceFeedback] = useState('')
  const findInputRef = useRef(null)

  const { data: settings } = useQuery({ queryKey: ['settings'], queryFn: fetchSettings })
  const { data: providers = [] } = useQuery({ queryKey: ['providers'], queryFn: fetchProviders })
  const activeProvider = providers.find(p => p.id === settings?.active_provider)
  const ready = !!activeProvider && !!activeProvider.model

  useEffect(() => {
    if (settings) {
      setSourceLang(settings.source_lang || 'en')
      setTargetLang(settings.target_lang || 'id')
    }
  }, [settings])

  useEffect(() => {
    if (marathonTimerRef.current) {
      clearTimeout(marathonTimerRef.current)
      marathonTimerRef.current = null
    }
    setPhase('idle')
    setEntries([])
    setCachedSession(null)
    setError('')
    setMarathonAdvancing(false)
    setMarathonCompleted(false)

    if (marathonActive && ready) {
      const mParallel = parseInt(sessionStorage.getItem('po_marathon_parallel') || '4', 10)
      const effectiveConcurrency = Number.isFinite(mParallel) && mParallel >= 1 ? Math.min(16, mParallel) : 4
      setConcurrency(effectiveConcurrency)
      startTranslation({ fresh: false, concurrencyOverride: effectiveConcurrency, autoMarathon: true })
      return
    }

    getMassSession(project).then(session => {
      if (session?.entries?.length) {
        setCachedSession(session)
        setPhase('resume-prompt')
      }
    })

    return () => {
      if (marathonTimerRef.current) clearTimeout(marathonTimerRef.current)
    }
  }, [decodedFilename, project, marathonActive, ready])

  useEffect(() => {
    function onKeyDown(e) {
      if ((e.ctrlKey || e.metaKey) && (e.key.toLowerCase() === 'f' || e.key.toLowerCase() === 'h')) {
        if (phase === 'review' || (phase === 'translating' && entries.length > 0)) {
          e.preventDefault()
          setShowFindReplace(true)
          setTimeout(() => findInputRef.current?.focus(), 0)
        }
      } else if (e.key === 'Escape' && showFindReplace) {
        setShowFindReplace(false)
      }
    }
    window.addEventListener('keydown', onKeyDown)
    return () => window.removeEventListener('keydown', onKeyDown)
  }, [phase, entries.length, showFindReplace])

  const matchStats = useMemo(() => {
    if (!findText) return { totalMatches: 0, matchingEntries: 0 }
    const escaped = findText.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
    const re = new RegExp(escaped, matchCase ? 'g' : 'gi')
    let totalMatches = 0
    let matchingEntries = 0
    for (const e of entries) {
      const m = (e.msgstr || '').match(re)
      if (m?.length) {
        totalMatches += m.length
        matchingEntries += 1
      }
    }
    return { totalMatches, matchingEntries }
  }, [entries, findText, matchCase])

  function resumeSession() {
    setEntries(cachedSession.entries)
    setPhase('review')
  }

  function stopMarathon() {
    if (marathonTimerRef.current) {
      clearTimeout(marathonTimerRef.current)
      marathonTimerRef.current = null
    }
    sessionStorage.removeItem('po_marathon_active')
    sessionStorage.removeItem('po_marathon_files')
    sessionStorage.removeItem('po_marathon_index')
    sessionStorage.removeItem('po_marathon_parallel')
    setMarathonAdvancing(false)
    if (phase === 'translating') {
      stopMassTranslate(project).catch(() => {})
    }
    navigate(`/mass/${encodeURIComponent(decodedFilename)}`, { replace: true })
  }

  function advanceMarathon(currentIdx) {
    const nextIdx = currentIdx + 1
    if (nextIdx < marathonFiles.length) {
      sessionStorage.setItem('po_marathon_index', String(nextIdx))
      setMarathonAdvancing(true)
      marathonTimerRef.current = setTimeout(() => {
        navigate(`/mass/${encodeURIComponent(marathonFiles[nextIdx])}?marathon=1`)
      }, 1200)
    } else {
      sessionStorage.removeItem('po_marathon_active')
      sessionStorage.removeItem('po_marathon_files')
      sessionStorage.removeItem('po_marathon_index')
      sessionStorage.removeItem('po_marathon_parallel')
      setMarathonCompleted(true)
    }
  }

  async function startTranslation({ fresh = false, concurrencyOverride = null, autoMarathon = false } = {}) {
    if (!ready) {
      setError('No provider configured. Open Settings and set up a provider before translating.')
      return
    }
    setPhase('translating')
    setPaused(false)
    setError('')
    setProgress({ done: 0, total: 0, current: '' })
    if (fresh) setEntries([])

    const effectiveConcurrency = concurrencyOverride ?? Math.max(1, Math.min(16, Number(concurrency) || 4))

    try {
      const response = await massTranslateStream(decodedFilename, project, {
        fresh,
        concurrency: effectiveConcurrency,
        sourceLang,
        targetLang,
      })
      if (!response.ok) {
        const body = await response.json().catch(() => ({}))
        throw new Error(body.detail || `Failed (${response.status})`)
      }

      const reader = response.body.getReader()
      const decoder = new TextDecoder()
      let workingEntries = []
      let buffer = ''

      while (true) {
        const { done: rdone, value } = await reader.read()
        if (rdone) break
        buffer += decoder.decode(value, { stream: true })
        const lines = buffer.split('\n')
        buffer = lines.pop() ?? ''

        for (const line of lines) {
          if (!line.startsWith('data: ')) continue
          try {
            const msg = JSON.parse(line.slice(6))
            if (Array.isArray(msg.entries)) {
              workingEntries = msg.entries
              const preTranslated = workingEntries.filter(e => e.translated).length
              setEntries([...workingEntries])
              setProgress({ done: preTranslated, total: msg.total || workingEntries.length, current: '' })
            } else if (msg.total && !msg.done && msg.entry === undefined) {
              setProgress(p => ({ ...p, total: msg.total }))
            }
            if (msg.entry !== undefined) {
              if (workingEntries[msg.index] !== undefined) {
                workingEntries[msg.index] = msg.entry
              } else {
                workingEntries.push(msg.entry)
              }
              setEntries([...workingEntries])
              setProgress({
                done: msg.doneCount ?? (msg.index + 1),
                total: msg.total,
                current: msg.entry.msgid,
              })
            }
            if (msg.done) {
              setPaused(false)
              setPhase('review')
              if ((autoMarathon || marathonActive) && !msg.stopped && sessionStorage.getItem('po_marathon_active') === '1') {
                advanceMarathon(marathonIdx >= 0 ? marathonIdx : 0)
              }
              return
            }
          } catch { /* partial line */ }
        }
      }
      setPaused(false)
      setPhase('review')
    } catch (e) {
      setError(e.message)
      setPaused(false)
      setPhase('idle')
    }
  }

  async function handlePauseToggle() {
    if (paused) {
      await resumeMassTranslate(project)
      setPaused(false)
    } else {
      await pauseMassTranslate(project)
      setPaused(true)
    }
  }

  async function handleStop() {
    if (marathonActive) {
      stopMarathon()
      return
    }
    await stopMassTranslate(project)
  }

  function updateEntry(idx, newMsgstr) {
    setEntries(prev => prev.map((e, i) => (
      i === idx ? { ...e, msgstr: newMsgstr, translated: Boolean(newMsgstr.trim()) } : e
    )))
  }

  async function handleReplaceAll(e) {
    e.preventDefault()
    if (!findText) return
    if (!window.confirm(`Replace ${matchStats.totalMatches} occurrence(s) across ${matchStats.matchingEntries} entries?`)) return
    setReplacing(true)
    try {
      // Save any local textarea edits first so backend session has latest text
      await exportTranslated(decodedFilename, entries)
      const res = await replaceInMass(decodedFilename, project, findText, replaceText, matchCase)
      setEntries(res.entries)
      setReplaceFeedback(`Replaced ${res.replaced_count} occurrence(s) in ${res.updated_entries} entries.`)
      setTimeout(() => setReplaceFeedback(''), 4000)
    } catch (err) {
      setError(err.message)
    } finally {
      setReplacing(false)
    }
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
  const untranslatedCount = entries.filter(e => !(e.msgstr || '').trim()).length
  const pct = progress.total > 0 ? Math.round((progress.done / progress.total) * 100) : 0

  return (
    <div style={{ padding: '1.5rem 2rem', maxWidth: 1200, margin: '0 auto' }}>
      <div style={{ position: 'sticky', top: 50, zIndex: 20, background: '#fff', padding: '0.75rem 0', borderBottom: '1px solid #eee', marginBottom: '1rem' }}>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '0.75rem', flexWrap: 'wrap' }}>
          <h2 style={{ margin: 0, fontSize: 20 }}>Mass Translation — {decodedFilename}</h2>
          <div style={{ display: 'flex', gap: '0.5rem', alignItems: 'center', flexWrap: 'wrap' }}>
            <label style={{ display: 'inline-flex', alignItems: 'center', gap: '0.25rem', fontSize: 13, color: '#555' }}>
              From
              <input
                list="po-lang-presets"
                value={sourceLang}
                disabled={phase === 'translating'}
                onChange={e => setSourceLang(e.target.value)}
                style={{ width: 46, padding: '0.25rem 0.35rem', border: '1px solid #ddd', borderRadius: 4, fontSize: 13 }}
              />
            </label>
            <span style={{ color: '#999', fontSize: 12 }}>→</span>
            <label style={{ display: 'inline-flex', alignItems: 'center', gap: '0.25rem', fontSize: 13, color: '#555' }}>
              To
              <input
                list="po-lang-presets"
                value={targetLang}
                disabled={phase === 'translating'}
                onChange={e => setTargetLang(e.target.value)}
                style={{ width: 46, padding: '0.25rem 0.35rem', border: '1px solid #ddd', borderRadius: 4, fontSize: 13 }}
              />
            </label>
            <label style={{ display: 'inline-flex', alignItems: 'center', gap: '0.35rem', fontSize: 13, color: '#555' }}>
              Parallel
              <input
                type="number"
                min={1}
                max={16}
                value={concurrency}
                disabled={phase === 'translating' || marathonActive}
                onChange={e => setConcurrency(Math.max(1, Math.min(16, parseInt(e.target.value, 10) || 1)))}
                style={{ width: 52, padding: '0.25rem 0.4rem', border: '1px solid #ddd', borderRadius: 4, fontSize: 13 }}
              />
            </label>
            {(phase === 'review' || (phase === 'translating' && entries.length > 0)) && (
              <button
                onClick={() => {
                  setShowFindReplace(v => !v)
                  setTimeout(() => findInputRef.current?.focus(), 0)
                }}
                style={{
                  background: showFindReplace ? '#e3f2fd' : '#fff',
                  color: showFindReplace ? '#1976d2' : '#444',
                  border: '1px solid #ddd',
                  padding: '0.35rem 0.75rem',
                  borderRadius: 4,
                  cursor: 'pointer',
                  fontSize: 13,
                }}
              >
                🔍 Find & Replace
              </button>
            )}
            <button onClick={() => navigate('/')} style={{ color: '#666', background: 'none', border: '1px solid #ddd', padding: '0.4rem 1rem', borderRadius: 4, cursor: 'pointer' }}>← Back</button>
          </div>
        </div>

        {showFindReplace && (
          <form onSubmit={handleReplaceAll} style={{ marginTop: '0.75rem', padding: '0.75rem', background: '#f8fafc', border: '1px solid #dce3ea', borderRadius: 6, display: 'flex', gap: '0.5rem', alignItems: 'center', flexWrap: 'wrap' }}>
            <input
              ref={findInputRef}
              value={findText}
              onChange={e => setFindText(e.target.value)}
              placeholder="Find in translations..."
              style={{ flex: 1, minWidth: 160, padding: '0.35rem 0.6rem', border: '1px solid #ccc', borderRadius: 4, fontSize: 13 }}
            />
            <input
              value={replaceText}
              onChange={e => setReplaceText(e.target.value)}
              placeholder="Replace with..."
              style={{ flex: 1, minWidth: 160, padding: '0.35rem 0.6rem', border: '1px solid #ccc', borderRadius: 4, fontSize: 13 }}
            />
            <label title="Match Case Replacement" style={{ display: 'inline-flex', alignItems: 'center', gap: '0.3rem', fontSize: 13, cursor: 'pointer', padding: '0.25rem 0.45rem', border: '1px solid #ddd', borderRadius: 4, background: '#fff' }}>
              <input type="checkbox" checked={matchCase} onChange={e => setMatchCase(e.target.checked)} />
              <span>Aa</span>
            </label>
            {findText && (
              <span style={{ fontSize: 12, color: '#555' }}>
                {matchStats.totalMatches} match(es) in {matchStats.matchingEntries} entries
              </span>
            )}
            <button
              type="submit"
              disabled={!findText || matchStats.totalMatches === 0 || replacing}
              style={{ background: !findText || matchStats.totalMatches === 0 ? '#bdbdbd' : '#2196f3', color: '#fff', border: 'none', padding: '0.4rem 0.85rem', borderRadius: 4, cursor: !findText || matchStats.totalMatches === 0 ? 'not-allowed' : 'pointer', fontSize: 13 }}
            >
              {replacing ? 'Replacing…' : 'Replace All'}
            </button>
            {replaceFeedback && <span style={{ fontSize: 12, color: '#2e7d32', fontWeight: 600 }}>{replaceFeedback}</span>}
          </form>
        )}
      </div>

      {marathonActive && (
        <div style={{ padding: '0.75rem 1rem', background: '#f5f0ff', border: '1px solid #d1c4e9', borderRadius: 8, marginBottom: '1rem', display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '0.75rem', flexWrap: 'wrap' }}>
          <div style={{ fontSize: 13 }}>
            <strong>🏃 Marathon: File {(marathonIdx >= 0 ? marathonIdx : 0) + 1} of {marathonFiles.length}</strong> — <code>{decodedFilename}</code> (Parallel: {concurrency})
            {marathonAdvancing && <span style={{ marginLeft: '0.5rem', color: '#5e35b1', fontWeight: 600 }}>Advancing to next file…</span>}
          </div>
          <div style={{ display: 'flex', gap: '0.5rem' }}>
            <button
              onClick={() => advanceMarathon(marathonIdx >= 0 ? marathonIdx : 0)}
              style={{ background: '#fff', border: '1px solid #b39ddb', color: '#5e35b1', padding: '0.3rem 0.7rem', borderRadius: 4, cursor: 'pointer', fontSize: 12 }}
            >
              ⏭ Skip
            </button>
            <button
              onClick={stopMarathon}
              style={{ background: '#f44336', color: '#fff', border: 'none', padding: '0.3rem 0.7rem', borderRadius: 4, cursor: 'pointer', fontSize: 12 }}
            >
              ⏹ Stop Marathon
            </button>
          </div>
        </div>
      )}

      {marathonCompleted && (
        <div style={{ padding: '1rem 1.25rem', background: '#e8f5e9', border: '1px solid #a5d6a7', borderRadius: 8, marginBottom: '1rem', display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '0.75rem', flexWrap: 'wrap' }}>
          <span style={{ fontSize: 14, fontWeight: 600, color: '#2e7d32' }}>
            🎉 Marathon completed! All {marathonFiles.length} file(s) processed.
          </span>
          <button onClick={() => navigate('/')} style={{ background: '#4caf50', color: '#fff', border: 'none', padding: '0.4rem 0.9rem', borderRadius: 4, cursor: 'pointer', fontSize: 13 }}>
            Back to Home
          </button>
        </div>
      )}

      {phase === 'idle' && !ready && <ProviderWarning />}

      {phase === 'idle' && (
        <div style={{ textAlign: 'center', padding: '3rem', background: '#f5f5f5', borderRadius: 8 }}>
          <p style={{ color: '#555', marginBottom: '1.5rem' }}>Translate all untranslated entries in parallel ({concurrency} workers), then review and edit before exporting.</p>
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
            {cachedSession.entries.filter(e => (e.msgstr || '').trim()).length} of {cachedSession.entries.length} entries have translations.
            Continue remaining, review saved entries, or start fresh.
          </p>
          <div style={{ display: 'flex', gap: '0.75rem', flexWrap: 'wrap' }}>
            <button
              onClick={() => startTranslation({ fresh: false })}
              disabled={!ready}
              style={{ background: ready ? '#2196f3' : '#bdbdbd', color: 'white', border: 'none', padding: '0.6rem 1.5rem', borderRadius: 4, cursor: ready ? 'pointer' : 'not-allowed', fontWeight: 600 }}
            >
              ▶ Continue Remaining
            </button>
            <button
              onClick={resumeSession}
              style={{ background: '#4caf50', color: 'white', border: 'none', padding: '0.6rem 1.5rem', borderRadius: 4, cursor: 'pointer', fontWeight: 600 }}
            >
              Review Saved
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
        <div style={{ padding: '1.5rem', background: '#f5f5f5', borderRadius: 8 }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '0.75rem', gap: '0.5rem', flexWrap: 'wrap' }}>
            <span style={{ fontSize: 14, fontWeight: 600 }}>
              {progress.done} / {progress.total || '…'} entries
              {translated > 0 && ` · ${translated} translated`}
              {skipped > 0 && ` · ${skipped} skipped`}
              {failed > 0 && ` · ${failed} failed`}
              {paused && ' · PAUSED'}
            </span>
            <div style={{ display: 'flex', gap: '0.5rem' }}>
              <button
                onClick={handlePauseToggle}
                style={{ background: paused ? '#4caf50' : '#ff9800', color: 'white', border: 'none', padding: '0.4rem 1rem', borderRadius: 4, cursor: 'pointer', fontSize: 13 }}
              >
                {paused ? '▶ Resume' : '⏸ Pause'}
              </button>
              <button
                onClick={handleStop}
                style={{ background: '#f44336', color: 'white', border: 'none', padding: '0.4rem 1rem', borderRadius: 4, cursor: 'pointer', fontSize: 13 }}
              >
                ⏹ Stop
              </button>
            </div>
          </div>
          <div style={{ height: 8, background: '#e0e0e0', borderRadius: 4, marginBottom: '0.75rem', overflow: 'hidden' }}>
            <div style={{ height: 8, background: paused ? '#ff9800' : '#2196f3', width: `${pct}%`, borderRadius: 4, transition: 'width 0.3s' }} />
          </div>
          <div style={{ fontSize: 12, color: '#888', fontFamily: 'monospace', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
            {paused ? 'Paused — click Resume to continue…' : (progress.current ? `Latest: "${progress.current}"` : 'Starting…')}
          </div>
        </div>
      )}

      {error && <p style={{ color: '#f44336', marginTop: '1rem' }}>Error: {error}</p>}

      {(phase === 'review' || (phase === 'translating' && entries.length > 0)) && (
        <>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', margin: '1.25rem 0 1rem', gap: '0.5rem', flexWrap: 'wrap' }}>
            <span style={{ color: '#666', fontSize: 14 }}>
              {translated} translated · {skipped} skipped · {failed} failed · {entries.length} total
            </span>
            {phase === 'review' && (
              <div style={{ display: 'flex', gap: '0.5rem', flexWrap: 'wrap' }}>
                {(untranslatedCount > 0 || failed > 0) && ready && (
                  <button
                    onClick={() => startTranslation({ fresh: false })}
                    style={{ background: '#2196f3', color: 'white', border: 'none', padding: '0.5rem 1rem', borderRadius: 4, cursor: 'pointer', fontWeight: 600 }}
                  >
                    {failed > 0 ? `↻ Continue / Retry (${untranslatedCount + failed})` : `▶ Continue Remaining (${untranslatedCount})`}
                  </button>
                )}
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

          <table style={{ width: '100%', tableLayout: 'fixed', borderCollapse: 'collapse', fontSize: 13 }}>
            <thead>
              <tr style={{ background: '#f5f5f5' }}>
                <th style={{ padding: '0.6rem 0.75rem', textAlign: 'left', width: '43%', borderBottom: '2px solid #e0e0e0' }}>Source</th>
                <th style={{ padding: '0.6rem 0.75rem', textAlign: 'left', width: '45%', borderBottom: '2px solid #e0e0e0' }}>Translation</th>
                <th style={{ padding: '0.6rem 0.75rem', textAlign: 'left', width: '12%', borderBottom: '2px solid #e0e0e0' }}>Status</th>
              </tr>
            </thead>
            <tbody>
              {entries.map((entry, idx) => (
                <tr key={idx} style={{ ...(STATUS_STYLE[entry.status] || {}), borderBottom: '1px solid #eee' }}>
                  <td style={{ padding: '0.5rem 0.75rem', fontFamily: 'monospace', verticalAlign: 'top', whiteSpace: 'pre-wrap', overflowWrap: 'anywhere', wordBreak: 'break-word' }}>{entry.msgid}</td>
                  <td style={{ padding: '0.5rem 0.75rem', verticalAlign: 'top' }}>
                    {entry.status === 'failed' && !(entry.msgstr || '').trim() ? (
                      <span style={{ color: '#f44336', overflowWrap: 'anywhere' }}>Failed: {entry.error}</span>
                    ) : (
                      <AutoResizeTextarea
                        value={entry.msgstr || ''}
                        onChange={e => updateEntry(idx, e.target.value)}
                        minHeight={48}
                        style={{ fontSize: 12, border: '1px solid #ddd', borderRadius: 3, padding: '0.35rem 0.45rem', lineHeight: 1.45 }}
                      />
                    )}
                  </td>
                  <td style={{ padding: '0.5rem 0.75rem', color: '#888', fontSize: 11, verticalAlign: 'top', overflowWrap: 'anywhere' }}>{entry.status || (entry.translated ? 'translated' : 'pending')}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </>
      )}
    </div>
  )
}
