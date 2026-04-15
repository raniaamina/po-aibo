import { useState } from 'react'
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query'
import { fetchGlossary, saveGlossary, importGlossaryCSV, exportGlossaryCSV } from '../api'

export default function GlossaryManager({ scope }) {
  const qc = useQueryClient()
  const { data: entries = [] } = useQuery({ queryKey: ['glossary', scope], queryFn: () => fetchGlossary(scope) })
  const [newSource, setNewSource] = useState('')
  const [newTarget, setNewTarget] = useState('')

  const saveMutation = useMutation({
    mutationFn: (e) => saveGlossary(scope, e),
    onSuccess: () => qc.invalidateQueries({ queryKey: ['glossary', scope] }),
  })

  function addEntry() {
    if (!newSource.trim() || !newTarget.trim()) return
    saveMutation.mutate([...entries, { source: newSource.trim(), target: newTarget.trim() }])
    setNewSource(''); setNewTarget('')
  }

  function removeEntry(idx) {
    saveMutation.mutate(entries.filter((_, i) => i !== idx))
  }

  async function handleImportCSV(e) {
    const file = e.target.files[0]
    if (!file) return
    await importGlossaryCSV(scope, file)
    qc.invalidateQueries({ queryKey: ['glossary', scope] })
    e.target.value = ''
  }

  async function handleExportCSV() {
    const csv = await exportGlossaryCSV(scope)
    const blob = new Blob([csv], { type: 'text/csv' })
    const url = URL.createObjectURL(blob)
    const a = document.createElement('a')
    a.href = url; a.download = `glossary-${scope}.csv`; a.click()
    URL.revokeObjectURL(url)
  }

  return (
    <div>
      <div style={{ display: 'flex', gap: '0.5rem', marginBottom: '1rem' }}>
        <label htmlFor={`csv-import-${scope}`} style={{ cursor: 'pointer', padding: '0.35rem 0.9rem', border: '1px solid #ddd', borderRadius: 4, fontSize: 13 }}>Import CSV</label>
        <input type="file" accept=".csv" onChange={handleImportCSV} style={{ display: 'none' }} id={`csv-import-${scope}`} />
        <button onClick={handleExportCSV} style={{ padding: '0.35rem 0.9rem', border: '1px solid #ddd', borderRadius: 4, background: 'none', cursor: 'pointer', fontSize: 13 }}>Export CSV</button>
      </div>
      <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: 13 }}>
        <thead>
          <tr style={{ background: '#f5f5f5' }}>
            <th style={{ padding: '0.5rem', textAlign: 'left', borderBottom: '1px solid #e0e0e0' }}>Source</th>
            <th style={{ padding: '0.5rem', textAlign: 'left', borderBottom: '1px solid #e0e0e0' }}>Target</th>
            <th style={{ width: 40, borderBottom: '1px solid #e0e0e0' }} />
          </tr>
        </thead>
        <tbody>
          {entries.map((e, i) => (
            <tr key={i} style={{ borderBottom: '1px solid #f0f0f0' }}>
              <td style={{ padding: '0.4rem 0.5rem', fontFamily: 'monospace' }}>{e.source}</td>
              <td style={{ padding: '0.4rem 0.5rem', fontFamily: 'monospace' }}>{e.target}</td>
              <td style={{ padding: '0.4rem', textAlign: 'center' }}>
                <button onClick={() => removeEntry(i)} style={{ color: '#f44336', border: 'none', background: 'none', cursor: 'pointer', fontSize: 16 }}>✕</button>
              </td>
            </tr>
          ))}
          <tr>
            <td style={{ padding: '0.4rem 0.5rem' }}>
              <input value={newSource} onChange={e => setNewSource(e.target.value)} placeholder="Source" style={{ width: '100%', padding: '0.3rem', border: '1px solid #ddd', borderRadius: 3, boxSizing: 'border-box' }} />
            </td>
            <td style={{ padding: '0.4rem 0.5rem' }}>
              <input value={newTarget} onChange={e => setNewTarget(e.target.value)} placeholder="Target" onKeyDown={e => e.key === 'Enter' && addEntry()} style={{ width: '100%', padding: '0.3rem', border: '1px solid #ddd', borderRadius: 3, boxSizing: 'border-box' }} />
            </td>
            <td style={{ padding: '0.4rem', textAlign: 'center' }}>
              <button onClick={addEntry} style={{ background: '#4caf50', color: 'white', border: 'none', borderRadius: 3, padding: '0.3rem 0.6rem', cursor: 'pointer' }}>+</button>
            </td>
          </tr>
        </tbody>
      </table>
    </div>
  )
}
