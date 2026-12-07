import { useState, useMemo } from 'react'
import { useNavigate, Link } from 'react-router-dom'
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query'
import { fetchFiles, uploadFile, deleteFile, bulkDownload, downloadUrl, fetchSettings, fetchProviders } from '../api'

export default function Home() {
  const navigate = useNavigate()
  const qc = useQueryClient()
  const { data: files = [], isLoading } = useQuery({ queryKey: ['files'], queryFn: fetchFiles })
  const { data: settings } = useQuery({ queryKey: ['settings'], queryFn: fetchSettings })
  const { data: providers = [] } = useQuery({ queryKey: ['providers'], queryFn: fetchProviders })
  const activeProvider = providers.find(p => p.id === settings?.active_provider)
  const ready = !!activeProvider && !!activeProvider.model

  const [uploading, setUploading] = useState(false)
  const [uploadProgress, setUploadProgress] = useState('')
  const [uploadError, setUploadError] = useState('')
  const [dragging, setDragging] = useState(false)
  const [sortOrder, setSortOrder] = useState('asc') // asc | desc

  const [bulkMode, setBulkMode] = useState(false)
  const [marathonMode, setMarathonMode] = useState(false)
  const [marathonParallel, setMarathonParallel] = useState(4)
  const [selectedFiles, setSelectedFiles] = useState([])
  const [downloadingBulk, setDownloadingBulk] = useState(false)
  const [openLiveMenu, setOpenLiveMenu] = useState(null)

  const deleteMutation = useMutation({
    mutationFn: deleteFile,
    onSuccess: () => qc.invalidateQueries({ queryKey: ['files'] }),
  })

  const normalizedFiles = useMemo(() => {
    return files.map(f => (typeof f === 'string'
      ? { filename: f, total: 0, translated: 0, remaining: 0, percent: 0, has_translated: false }
      : f))
  }, [files])

  const sortedFiles = useMemo(() => {
    const copy = [...normalizedFiles]
    copy.sort((a, b) => {
      const cmp = a.filename.localeCompare(b.filename, undefined, { numeric: true, sensitivity: 'base' })
      return sortOrder === 'asc' ? cmp : -cmp
    })
    return copy
  }, [normalizedFiles, sortOrder])

  async function processFiles(fileList) {
    const valid = Array.from(fileList || []).filter(f => f.name.toLowerCase().endsWith('.po'))
    if (valid.length === 0) {
      setUploadError('Only .po files are accepted.')
      return
    }
    setUploadError('')
    setUploading(true)
    try {
      for (let i = 0; i < valid.length; i++) {
        setUploadProgress(`Uploading ${i + 1} of ${valid.length}: ${valid[i].name}`)
        await uploadFile(valid[i])
      }
      await qc.invalidateQueries({ queryKey: ['files'] })
    } catch (e) {
      setUploadError(e.message || 'Upload failed')
    } finally {
      setUploading(false)
      setUploadProgress('')
    }
  }

  function handleFileChange(e) {
    processFiles(e.target.files)
    e.target.value = ''
  }

  function handleDrop(e) {
    e.preventDefault()
    e.stopPropagation()
    setDragging(false)
    if (e.dataTransfer?.files?.length) {
      processFiles(e.dataTransfer.files)
    }
  }

  function toggleSelect(filename) {
    setSelectedFiles(prev => (
      prev.includes(filename) ? prev.filter(f => f !== filename) : [...prev, filename]
    ))
  }

  function toggleSelectAll() {
    if (selectedFiles.length === sortedFiles.length) {
      setSelectedFiles([])
    } else {
      setSelectedFiles(sortedFiles.map(f => f.filename))
    }
  }

  function handleStartMarathon() {
    if (!ready || selectedFiles.length === 0) return
    const ordered = sortedFiles.map(f => f.filename).filter(f => selectedFiles.includes(f))
    if (ordered.length === 0) return
    const parallel = Math.max(1, Math.min(16, Number(marathonParallel) || 4))
    sessionStorage.setItem('po_marathon_active', '1')
    sessionStorage.setItem('po_marathon_files', JSON.stringify(ordered))
    sessionStorage.setItem('po_marathon_index', '0')
    sessionStorage.setItem('po_marathon_parallel', String(parallel))
    navigate(`/mass/${encodeURIComponent(ordered[0])}?marathon=1`)
  }

  const selectionActive = bulkMode || marathonMode
  async function handleBulkDownload() {
    if (selectedFiles.length === 0) return
    setDownloadingBulk(true)
    try {
      await bulkDownload(selectedFiles)
      setBulkMode(false)
      setSelectedFiles([])
    } catch (e) {
      setUploadError(e.message || 'Bulk download failed')
    } finally {
      setDownloadingBulk(false)
    }
  }

  return (
    <div style={{ padding: '2rem', maxWidth: 820, margin: '0 auto' }}>
      <h1 style={{ marginBottom: '0.25rem' }}>PO File Translator</h1>
      <p style={{ color: '#666', marginTop: 0 }}>Upload PO files and choose a translation mode.</p>

      {!ready && (
        <div style={{ padding: '0.75rem 1rem', background: '#fff8e1', border: '1px solid #ffe082', borderRadius: 8, margin: '1rem 0', display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '1rem', flexWrap: 'wrap' }}>
          <span style={{ fontSize: 14 }}>
            <strong>⚠ No active provider.</strong> Set up a provider with a model to enable AI translation.
          </span>
          <Link to="/settings" style={{ background: '#2196f3', color: 'white', padding: '0.4rem 0.9rem', borderRadius: 4, textDecoration: 'none', fontSize: 13 }}>
            Open Settings
          </Link>
        </div>
      )}

      <div
        onDragOver={e => { e.preventDefault(); setDragging(true) }}
        onDragEnter={e => { e.preventDefault(); setDragging(true) }}
        onDragLeave={() => setDragging(false)}
        onDrop={handleDrop}
        style={{
          margin: '1.5rem 0',
          padding: '1.75rem',
          border: dragging ? '2px solid #2196f3' : '2px dashed #ddd',
          background: dragging ? '#e3f2fd' : 'transparent',
          borderRadius: 8,
          textAlign: 'center',
          transition: 'all 0.15s ease',
        }}
      >
        <label style={{ cursor: 'pointer', display: 'block' }}>
          <span style={{ display: 'block', fontSize: 32, marginBottom: '0.5rem' }}>📄</span>
          <span style={{ color: '#2196f3', fontWeight: 600 }}>
            Click or drag & drop .po files here (supports multiple files)
          </span>
          <input type="file" accept=".po" multiple onChange={handleFileChange} style={{ display: 'none' }} />
        </label>
        {uploading && <p style={{ color: '#555', marginTop: '0.6rem', fontSize: 13 }}>{uploadProgress || 'Uploading...'}</p>}
        {uploadError && <p style={{ color: '#f44336', marginTop: '0.6rem', fontSize: 13 }}>{uploadError}</p>}
      </div>

      {isLoading && <p>Loading files...</p>}

      {sortedFiles.length > 0 && (
        <div>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '0.85rem', gap: '0.5rem', flexWrap: 'wrap' }}>
            <h2 style={{ margin: 0 }}>Files ({sortedFiles.length})</h2>
            <div style={{ display: 'flex', gap: '0.5rem', flexWrap: 'wrap' }}>
              <button
                onClick={() => setSortOrder(o => (o === 'asc' ? 'desc' : 'asc'))}
                style={{ background: '#fff', border: '1px solid #ddd', padding: '0.35rem 0.75rem', borderRadius: 4, cursor: 'pointer', fontSize: 13 }}
                title="Toggle natural sort order"
              >
                Sort: {sortOrder === 'asc' ? 'A → Z' : 'Z → A'}
              </button>
              <button
                onClick={() => {
                  const next = !bulkMode
                  setBulkMode(next)
                  setMarathonMode(false)
                  setSelectedFiles(next ? sortedFiles.map(f => f.filename) : [])
                }}
                style={{
                  background: bulkMode ? '#e3f2fd' : '#fff',
                  color: bulkMode ? '#1976d2' : '#333',
                  border: '1px solid #ddd',
                  padding: '0.35rem 0.75rem',
                  borderRadius: 4,
                  cursor: 'pointer',
                  fontSize: 13,
                }}
              >
                📦 Bulk Download
              </button>
              <button
                disabled={!ready}
                title={!ready ? 'Configure a provider first' : 'Translate multiple files sequentially'}
                onClick={() => {
                  const next = !marathonMode
                  setMarathonMode(next)
                  setBulkMode(false)
                  if (next) {
                    const pending = sortedFiles.filter(f => f.remaining > 0 || f.total === 0).map(f => f.filename)
                    setSelectedFiles(pending.length ? pending : sortedFiles.map(f => f.filename))
                  } else {
                    setSelectedFiles([])
                  }
                }}
                style={{
                  background: marathonMode ? '#ede7f6' : '#fff',
                  color: !ready ? '#aaa' : (marathonMode ? '#5e35b1' : '#333'),
                  border: '1px solid #ddd',
                  padding: '0.35rem 0.75rem',
                  borderRadius: 4,
                  cursor: ready ? 'pointer' : 'not-allowed',
                  fontSize: 13,
                }}
              >
                🏃 Marathon
              </button>
            </div>
          </div>

          {marathonMode && (
            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', padding: '0.75rem 1rem', background: '#f5f0ff', border: '1px solid #d1c4e9', borderRadius: 8, marginBottom: '0.85rem', gap: '0.75rem', flexWrap: 'wrap' }}>
              <label style={{ display: 'inline-flex', alignItems: 'center', gap: '0.5rem', cursor: 'pointer', fontSize: 13 }}>
                <input
                  type="checkbox"
                  checked={selectedFiles.length === sortedFiles.length && sortedFiles.length > 0}
                  onChange={toggleSelectAll}
                />
                Select All ({selectedFiles.length}/{sortedFiles.length})
              </label>
              <div style={{ display: 'flex', gap: '0.5rem', alignItems: 'center', flexWrap: 'wrap' }}>
                <label style={{ display: 'inline-flex', alignItems: 'center', gap: '0.35rem', fontSize: 13 }}>
                  Parallel:
                  <input
                    type="number"
                    min={1}
                    max={16}
                    value={marathonParallel}
                    onChange={e => setMarathonParallel(Math.max(1, Math.min(16, parseInt(e.target.value, 10) || 1)))}
                    style={{ width: 52, padding: '0.25rem 0.4rem', border: '1px solid #ccc', borderRadius: 4, fontSize: 13 }}
                  />
                </label>
                <button
                  onClick={handleStartMarathon}
                  disabled={selectedFiles.length === 0 || !ready}
                  style={{ background: selectedFiles.length === 0 ? '#bdbdbd' : '#673ab7', color: 'white', border: 'none', padding: '0.4rem 0.9rem', borderRadius: 4, cursor: selectedFiles.length === 0 ? 'not-allowed' : 'pointer', fontSize: 13, fontWeight: 600 }}
                >
                  ▶ Start Marathon ({selectedFiles.length})
                </button>
                <button
                  onClick={() => { setMarathonMode(false); setSelectedFiles([]) }}
                  style={{ background: '#fff', border: '1px solid #ddd', padding: '0.4rem 0.75rem', borderRadius: 4, cursor: 'pointer', fontSize: 13 }}
                >
                  Cancel
                </button>
              </div>
            </div>
          )}

          {bulkMode && (
            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', padding: '0.75rem 1rem', background: '#f5f7fa', border: '1px solid #dce3ea', borderRadius: 8, marginBottom: '0.85rem', gap: '0.75rem', flexWrap: 'wrap' }}>
              <label style={{ display: 'inline-flex', alignItems: 'center', gap: '0.5rem', cursor: 'pointer', fontSize: 13 }}>
                <input
                  type="checkbox"
                  checked={selectedFiles.length === sortedFiles.length && sortedFiles.length > 0}
                  onChange={toggleSelectAll}
                />
                Select All ({selectedFiles.length}/{sortedFiles.length})
              </label>
              <div style={{ display: 'flex', gap: '0.5rem' }}>
                <button
                  onClick={handleBulkDownload}
                  disabled={selectedFiles.length === 0 || downloadingBulk}
                  style={{ background: selectedFiles.length === 0 ? '#bdbdbd' : '#4caf50', color: 'white', border: 'none', padding: '0.4rem 0.9rem', borderRadius: 4, cursor: selectedFiles.length === 0 ? 'not-allowed' : 'pointer', fontSize: 13, fontWeight: 600 }}
                >
                  {downloadingBulk ? 'Packaging…' : `⬇ Download ZIP (${selectedFiles.length})`}
                </button>
                <button
                  onClick={() => { setBulkMode(false); setSelectedFiles([]) }}
                  style={{ background: '#fff', border: '1px solid #ddd', padding: '0.4rem 0.75rem', borderRadius: 4, cursor: 'pointer', fontSize: 13 }}
                >
                  Cancel
                </button>
              </div>
            </div>
          )}

          {sortedFiles.map((file) => {
            const isSelected = selectedFiles.includes(file.filename)
            return (
              <div
                key={file.filename}
                onClick={selectionActive ? () => toggleSelect(file.filename) : undefined}
                style={{
                  display: 'flex',
                  gap: '0.75rem',
                  alignItems: 'center',
                  marginBottom: '0.75rem',
                  padding: '0.9rem 1rem',
                  border: isSelected && selectionActive ? '1px solid #2196f3' : '1px solid #e0e0e0',
                  borderRadius: 8,
                  background: isSelected && selectionActive ? '#f0f7ff' : '#fafafa',
                  cursor: selectionActive ? 'pointer' : 'default',
                  flexWrap: 'wrap',
                }}
              >
                {selectionActive && (
                  <input
                    type="checkbox"
                    checked={isSelected}
                    onChange={() => toggleSelect(file.filename)}
                    onClick={e => e.stopPropagation()}
                  />
                )}
                <div style={{ flex: 1, minWidth: 200 }}>
                  <div style={{ fontFamily: 'monospace', fontSize: 14, fontWeight: 600 }}>{file.filename}</div>
                  {file.total > 0 && (
                    <div style={{ marginTop: '0.4rem' }}>
                      <div style={{ height: 5, background: '#e0e0e0', borderRadius: 3, overflow: 'hidden', maxWidth: 320 }}>
                        <div style={{ height: 5, width: `${file.percent}%`, background: file.percent === 100 ? '#4caf50' : '#2196f3', transition: 'width 0.3s' }} />
                      </div>
                      <div style={{ fontSize: 11, color: '#666', marginTop: '0.2rem' }}>
                        {file.translated} / {file.total} translated ({file.percent}%)
                        {file.remaining > 0 ? ` · ${file.remaining} remaining` : ' · Complete'}
                      </div>
                    </div>
                  )}
                </div>

                {!selectionActive && (
                  <div style={{ display: 'flex', gap: '0.5rem', alignItems: 'center', position: 'relative' }}>
                    <div style={{ position: 'relative' }}>
                      <button
                        onClick={() => setOpenLiveMenu(openLiveMenu === file.filename ? null : file.filename)}
                        style={{ background: '#4caf50', color: 'white', border: 'none', padding: '0.4rem 0.85rem', borderRadius: 4, cursor: 'pointer', fontSize: 13 }}
                      >
                        Live ▾
                      </button>
                      {openLiveMenu === file.filename && (
                        <div
                          onMouseLeave={() => setOpenLiveMenu(null)}
                          style={{ position: 'absolute', top: '100%', right: 0, marginTop: 4, background: '#fff', border: '1px solid #ddd', borderRadius: 6, boxShadow: '0 4px 12px rgba(0,0,0,0.12)', zIndex: 20, minWidth: 150, overflow: 'hidden' }}
                        >
                          <button
                            disabled={!ready}
                            title={!ready ? 'Configure a provider first' : ''}
                            onClick={() => { setOpenLiveMenu(null); navigate(`/live/${encodeURIComponent(file.filename)}`) }}
                            style={{ display: 'block', width: '100%', textAlign: 'left', padding: '0.5rem 0.85rem', border: 'none', background: '#fff', cursor: ready ? 'pointer' : 'not-allowed', color: ready ? '#222' : '#aaa', fontSize: 13 }}
                          >
                            Live translate
                          </button>
                          <button
                            onClick={() => { setOpenLiveMenu(null); navigate(`/live/${encodeURIComponent(file.filename)}?review=true`) }}
                            style={{ display: 'block', width: '100%', textAlign: 'left', padding: '0.5rem 0.85rem', border: 'none', borderTop: '1px solid #f0f0f0', background: '#fff', cursor: 'pointer', color: '#222', fontSize: 13 }}
                          >
                            Live review
                          </button>
                        </div>
                      )}
                    </div>
                    <button
                      onClick={() => navigate(`/mass/${encodeURIComponent(file.filename)}`)}
                      disabled={!ready}
                      title={!ready ? 'Configure a provider first' : ''}
                      style={{ background: ready ? '#2196f3' : '#bdbdbd', color: 'white', border: 'none', padding: '0.4rem 0.9rem', borderRadius: 4, cursor: ready ? 'pointer' : 'not-allowed', fontSize: 13 }}
                    >
                      Mass
                    </button>
                    <a
                      href={downloadUrl(file.filename)}
                      style={{ background: '#fff', color: '#333', border: '1px solid #ddd', padding: '0.35rem 0.75rem', borderRadius: 4, textDecoration: 'none', fontSize: 13 }}
                    >
                      ⬇ PO
                    </a>
                    <button
                      onClick={() => deleteMutation.mutate(file.filename)}
                      style={{ background: 'none', color: '#f44336', border: '1px solid #f44336', padding: '0.4rem 0.75rem', borderRadius: 4, cursor: 'pointer', fontSize: 13 }}
                    >
                      Delete
                    </button>
                  </div>
                )}
              </div>
            )
          })}
        </div>
      )}

      {!isLoading && sortedFiles.length === 0 && (
        <p style={{ color: '#999', textAlign: 'center' }}>No files uploaded yet.</p>
      )}
    </div>
  )
}
