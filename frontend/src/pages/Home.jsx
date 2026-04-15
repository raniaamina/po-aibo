import { useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query'
import { fetchFiles, deleteFile } from '../api'

export default function Home() {
  const navigate = useNavigate()
  const qc = useQueryClient()
  const { data: files = [], isLoading } = useQuery({ queryKey: ['files'], queryFn: fetchFiles })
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
                style={{ background: '#4caf50', color: 'white', border: 'none', padding: '0.4rem 1rem', borderRadius: 4, cursor: 'pointer', fontSize: 13 }}
              >
                Live
              </button>
              <button
                onClick={() => navigate(`/mass/${encodeURIComponent(filename)}`)}
                style={{ background: '#2196f3', color: 'white', border: 'none', padding: '0.4rem 1rem', borderRadius: 4, cursor: 'pointer', fontSize: 13 }}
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
