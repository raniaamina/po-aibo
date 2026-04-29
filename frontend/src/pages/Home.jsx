import { useState } from 'react'
import { useNavigate, Link } from 'react-router-dom'
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query'
import { fetchFiles, deleteFile, fetchSettings, fetchProviders } from '../api'

export default function Home() {
  const navigate = useNavigate()
  const qc = useQueryClient()
  const { data: files = [], isLoading } = useQuery({ queryKey: ['files'], queryFn: fetchFiles })
  const { data: settings } = useQuery({ queryKey: ['settings'], queryFn: fetchSettings })
  const { data: providers = [] } = useQuery({ queryKey: ['providers'], queryFn: fetchProviders })
  const activeProvider = providers.find(p => p.id === settings?.active_provider)
  const ready = !!activeProvider && !!activeProvider.model
  const [uploading, setUploading] = useState(false)

  const deleteMutation = useMutation({
    mutationFn: deleteFile,
    onSuccess: () => qc.invalidateQueries({ queryKey: ['files'] }),
  })

  async function handleFileChange(e) {
    const file = e.target.files[0]
    if (!file) return
    setUploading(true)
    const fd = new FormData()
    fd.append('file', file)
    await fetch('/api/files/upload', { method: 'POST', body: fd })
    qc.invalidateQueries({ queryKey: ['files'] })
    setUploading(false)
    e.target.value = ''
  }

  return (
    <div style={{ padding: '2rem', maxWidth: 720, margin: '0 auto' }}>
      <h1 style={{ marginBottom: '0.25rem' }}>PO File Translator</h1>
      <p style={{ color: '#666', marginTop: 0 }}>Upload a PO file and choose a translation mode.</p>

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

      <div style={{ margin: '1.5rem 0', padding: '1.5rem', border: '2px dashed #ddd', borderRadius: 8, textAlign: 'center' }}>
        <label style={{ cursor: 'pointer' }}>
          <span style={{ display: 'block', fontSize: 32, marginBottom: '0.5rem' }}>📄</span>
          <span style={{ color: '#2196f3', fontWeight: 600 }}>Click to upload a .po file</span>
          <input type="file" accept=".po" onChange={handleFileChange} style={{ display: 'none' }} />
        </label>
        {uploading && <p style={{ color: '#888', marginTop: '0.5rem' }}>Uploading...</p>}
      </div>

      {isLoading && <p>Loading files...</p>}

      {files.length > 0 && (
        <div>
          <h2 style={{ marginBottom: '1rem' }}>Files</h2>
          {files.map((filename) => (
            <div key={filename} style={{ display: 'flex', gap: '0.75rem', alignItems: 'center', marginBottom: '0.75rem', padding: '1rem', border: '1px solid #e0e0e0', borderRadius: 8, background: '#fafafa' }}>
              <span style={{ flex: 1, fontFamily: 'monospace', fontSize: 14 }}>{filename}</span>
              <button
                onClick={() => navigate(`/live/${encodeURIComponent(filename)}`)}
                disabled={!ready}
                title={!ready ? 'Configure a provider first' : ''}
                style={{ background: ready ? '#4caf50' : '#bdbdbd', color: 'white', border: 'none', padding: '0.4rem 1rem', borderRadius: 4, cursor: ready ? 'pointer' : 'not-allowed', fontSize: 13 }}
              >
                Live
              </button>
              <button
                onClick={() => navigate(`/mass/${encodeURIComponent(filename)}`)}
                disabled={!ready}
                title={!ready ? 'Configure a provider first' : ''}
                style={{ background: ready ? '#2196f3' : '#bdbdbd', color: 'white', border: 'none', padding: '0.4rem 1rem', borderRadius: 4, cursor: ready ? 'pointer' : 'not-allowed', fontSize: 13 }}
              >
                Mass
              </button>
              <button
                onClick={() => deleteMutation.mutate(filename)}
                style={{ background: 'none', color: '#f44336', border: '1px solid #f44336', padding: '0.4rem 0.75rem', borderRadius: 4, cursor: 'pointer', fontSize: 13 }}
              >
                Delete
              </button>
            </div>
          ))}
        </div>
      )}

      {!isLoading && files.length === 0 && (
        <p style={{ color: '#999', textAlign: 'center' }}>No files uploaded yet.</p>
      )}
    </div>
  )
}
