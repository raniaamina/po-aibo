import { useState, useEffect } from 'react'
import { useParams, useNavigate } from 'react-router-dom'
import EntryCard from '../components/EntryCard'
import { exportTranslated } from '../api'

export default function LiveTranslation() {
  const { filename } = useParams()
  const navigate = useNavigate()
  const project = decodeURIComponent(filename).replace('.po', '')

  const [entries, setEntries] = useState([])
  const [currentIdx, setCurrentIdx] = useState(0)
  const [streaming, setStreaming] = useState(false)
  const [currentTranslation, setCurrentTranslation] = useState('')
  const [results, setResults] = useState([])
  const [done, setDone] = useState(false)
  const [error, setError] = useState('')
  const [loading, setLoading] = useState(true)

  useEffect(() => {
    fetch(`/api/translate/live/entries?filename=${encodeURIComponent(decodeURIComponent(filename))}`)
      .then(r => {
        if (!r.ok) throw new Error('Failed to load entries')
        return r.json()
      })
      .then(data => {
        setEntries(data)
        setLoading(false)
        if (data.length > 0) streamEntry(data, 0)
      })
      .catch(e => { setError(e.message); setLoading(false) })
  }, [])

  async function streamEntry(entryList, idx) {
    if (idx >= entryList.length) return
    setStreaming(true)
    setCurrentTranslation('')

    try {
      const response = await fetch('/api/translate/live/stream', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          filename: decodeURIComponent(filename),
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
          } catch { /* partial JSON line, skip */ }
        }
      }
    } catch (e) {
      setError(e.message)
    }
    setStreaming(false)
  }

  function handleApprove(translation) {
    const entry = entries[currentIdx]
    setResults(prev => [...prev, { ...entry, msgstr: translation, status: 'approved' }])
    advance(entries, currentIdx + 1)
  }

  function handleSkip() {
    const entry = entries[currentIdx]
    setResults(prev => [...prev, { ...entry, status: 'skipped' }])
    advance(entries, currentIdx + 1)
  }

  function advance(entryList, next) {
    if (next >= entryList.length) {
      setDone(true)
    } else {
      setCurrentIdx(next)
      streamEntry(entryList, next)
    }
  }

  async function handleExport() {
    const data = await exportTranslated(decodeURIComponent(filename), results)
    window.location.href = `/api/files/${encodeURIComponent(data.filename)}/download`
  }

  const progress = entries.length > 0 ? Math.round((currentIdx / entries.length) * 100) : 0

  if (loading) return <div style={{ padding: '2rem' }}>Loading entries...</div>
  if (error) return <div style={{ padding: '2rem', color: '#f44336' }}>Error: {error} <button onClick={() => navigate('/')}>Back</button></div>
  if (entries.length === 0) return <div style={{ padding: '2rem' }}>No untranslated entries. <button onClick={() => navigate('/')}>Back</button></div>

  return (
    <div style={{ padding: '2rem', maxWidth: 720, margin: '0 auto' }}>
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '1.5rem' }}>
        <h2 style={{ margin: 0 }}>Live Translation</h2>
        <button onClick={() => navigate('/')} style={{ color: '#666', background: 'none', border: '1px solid #ddd', padding: '0.4rem 1rem', borderRadius: 4, cursor: 'pointer' }}>← Back</button>
      </div>

      {!done && (
        <>
          <div style={{ marginBottom: '0.5rem', display: 'flex', justifyContent: 'space-between', fontSize: 13, color: '#666' }}>
            <span>{decodeURIComponent(filename)}</span>
            <span>Entry {currentIdx + 1} of {entries.length} ({progress}%)</span>
          </div>
          <div style={{ height: 4, background: '#e0e0e0', borderRadius: 2, marginBottom: '1.5rem' }}>
            <div style={{ height: 4, background: '#4caf50', width: `${progress}%`, borderRadius: 2, transition: 'width 0.3s' }} />
          </div>
          <EntryCard
            entry={{ ...entries[currentIdx], msgstr: currentTranslation }}
            streaming={streaming}
            onApprove={handleApprove}
            onSkip={handleSkip}
          />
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
  )
}
