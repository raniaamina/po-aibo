import { useState, useEffect, useCallback } from 'react'
import { fetchModels, fetchProviderHealth, setProviderModel } from '../api'

const dotStyle = (state) => ({
  display: 'inline-block',
  width: 8,
  height: 8,
  borderRadius: '50%',
  marginRight: 6,
  background: state === 'online' ? '#4caf50' : state === 'offline' ? '#f44336' : '#bbb',
  boxShadow: state === 'online' ? '0 0 4px #4caf50' : 'none',
})

export default function ProviderCard({ provider, isDefault, onSetDefault, onDelete, onModelChanged }) {
  const [health, setHealth] = useState('checking') // 'checking' | 'online' | 'offline'
  const [latency, setLatency] = useState(null)
  const [models, setModels] = useState([])
  const [loadingModels, setLoadingModels] = useState(false)
  const [modelsError, setModelsError] = useState('')
  const [setDefaultError, setSetDefaultError] = useState('')

  const checkHealth = useCallback(async () => {
    setHealth('checking')
    try {
      const { online, latency_ms } = await fetchProviderHealth(provider.id)
      setHealth(online ? 'online' : 'offline')
      setLatency(latency_ms)
      return online
    } catch {
      setHealth('offline')
      return false
    }
  }, [provider.id])

  const loadModels = useCallback(async () => {
    setLoadingModels(true)
    setModelsError('')
    try {
      const { models: list } = await fetchModels(provider.id)
      setModels(list || [])
    } catch (e) {
      setModelsError('Could not fetch models')
      setModels([])
    } finally {
      setLoadingModels(false)
    }
  }, [provider.id])

  const refresh = useCallback(async () => {
    const online = await checkHealth()
    if (online) await loadModels()
    else setModels([])
  }, [checkHealth, loadModels])

  useEffect(() => { refresh() }, [refresh])

  async function handleModelSelect(e) {
    const model = e.target.value
    await setProviderModel(provider.id, model)
    onModelChanged?.()
  }

  async function handleSetDefault() {
    setSetDefaultError('')
    try {
      await onSetDefault()
    } catch (err) {
      setSetDefaultError(err?.message || 'Failed')
    }
  }

  const hasModel = !!provider.model
  const cardBg = isDefault ? '#e3f2fd' : '#fff'
  const cardBorder = isDefault ? '1px solid #90caf9' : '1px solid #e0e0e0'

  return (
    <div style={{ border: cardBorder, padding: '1rem 1.25rem', borderRadius: 8, marginBottom: '0.75rem', background: cardBg }}>
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', gap: '1rem' }}>
        <div style={{ flex: 1, minWidth: 0 }}>
          <div style={{ display: 'flex', alignItems: 'center', flexWrap: 'wrap', gap: '0.5rem' }}>
            <strong>{provider.label || provider.type}</strong>
            <span style={{ color: '#888', fontSize: 12 }}>({provider.type})</span>
            <span style={{ fontSize: 12, color: health === 'online' ? '#2e7d32' : health === 'offline' ? '#c62828' : '#888' }}>
              <span style={dotStyle(health)} />
              {health === 'checking' ? 'Checking…' : health === 'online' ? `Online${latency != null ? ` · ${latency}ms` : ''}` : 'Offline'}
            </span>
            {isDefault && (
              <span style={{ fontSize: 11, fontWeight: 600, color: '#1565c0', background: '#bbdefb', padding: '2px 8px', borderRadius: 10 }}>
                ★ Default
              </span>
            )}
          </div>
          {provider.base_url && (
            <div style={{ fontSize: 12, color: '#666', marginTop: '0.2rem' }}>{provider.base_url}</div>
          )}

          <div style={{ marginTop: '0.75rem' }}>
            <div style={{ fontSize: 12, color: '#555', marginBottom: 4 }}>
              Active model: {hasModel ? <strong>{provider.model}</strong> : <em style={{ color: '#c62828' }}>not set</em>}
            </div>
            <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
              <select
                value={provider.model || ''}
                onChange={handleModelSelect}
                disabled={health !== 'online' || loadingModels}
                style={{ fontSize: 12, padding: '0.35rem 0.5rem', border: '1px solid #ddd', borderRadius: 4, maxWidth: 320, flex: 1 }}
              >
                <option value="">
                  {loadingModels ? 'Loading…' : health !== 'online' ? '— provider offline —' : models.length === 0 ? '— no models —' : '— select model —'}
                </option>
                {models.map(m => <option key={m} value={m}>{m}</option>)}
              </select>
              <button
                onClick={refresh}
                disabled={loadingModels || health === 'checking'}
                title="Refresh health & models"
                style={{ padding: '0.3rem 0.55rem', border: '1px solid #ddd', borderRadius: 4, background: '#fafafa', cursor: 'pointer', fontSize: 13 }}
              >
                ↻
              </button>
            </div>
            {modelsError && <div style={{ fontSize: 11, color: '#c62828', marginTop: 4 }}>{modelsError}</div>}
            {!hasModel && health === 'online' && models.length > 0 && (
              <div style={{ fontSize: 11, color: '#b26a00', marginTop: 4 }}>⚠ Select a model to activate this provider.</div>
            )}
          </div>
        </div>

        <div style={{ display: 'flex', flexDirection: 'column', gap: '0.4rem', alignItems: 'stretch', minWidth: 130 }}>
          <button
            onClick={handleSetDefault}
            disabled={isDefault || !hasModel}
            title={!hasModel ? 'Select a model first' : isDefault ? 'Already default' : 'Use this provider by default'}
            style={{
              background: isDefault ? '#4caf50' : 'transparent',
              color: isDefault ? 'white' : !hasModel ? '#9e9e9e' : '#4caf50',
              border: `1px solid ${!hasModel && !isDefault ? '#cfd8dc' : '#4caf50'}`,
              padding: '0.4rem 0.9rem',
              borderRadius: 4,
              cursor: isDefault || !hasModel ? 'not-allowed' : 'pointer',
              fontSize: 12,
              fontWeight: 600,
            }}
          >
            {isDefault ? '★ Default' : 'Set as Default'}
          </button>
          <button
            onClick={onDelete}
            style={{ color: '#f44336', border: '1px solid #f44336', background: 'none', padding: '0.35rem 0.75rem', borderRadius: 4, cursor: 'pointer', fontSize: 12 }}
          >
            Delete
          </button>
        </div>
      </div>
      {setDefaultError && <div style={{ fontSize: 11, color: '#c62828', marginTop: 6 }}>{setDefaultError}</div>}
    </div>
  )
}
