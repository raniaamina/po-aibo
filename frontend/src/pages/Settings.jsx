import { useState, useEffect } from 'react'
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query'
import { fetchProviders, saveProvider, deleteProvider, setActiveProvider, setProviderModel, fetchModels, fetchSettings, saveSettings, fetchRules, saveRules } from '../api'
import ProviderForm from '../components/ProviderForm'
import GlossaryManager from '../components/GlossaryManager'
import RulesEditor from '../components/RulesEditor'

export default function Settings() {
  const qc = useQueryClient()
  const { data: providers = [] } = useQuery({ queryKey: ['providers'], queryFn: fetchProviders })
  const { data: settingsData } = useQuery({ queryKey: ['settings'], queryFn: fetchSettings })

  const [showForm, setShowForm] = useState(false)
  const [modelMap, setModelMap] = useState({})
  const [loadingModels, setLoadingModels] = useState({})
  const [activeTab, setActiveTab] = useState('providers')
  const [globalRules, setGlobalRules] = useState('')
  const [rulesSaved, setRulesSaved] = useState(false)
  const [general, setGeneral] = useState({ source_lang: 'en', target_lang: 'id', tone: 'formal' })
  const [generalSaved, setGeneralSaved] = useState(false)

  useEffect(() => {
    if (settingsData) {
      setGeneral({ source_lang: settingsData.source_lang, target_lang: settingsData.target_lang, tone: settingsData.tone })
    }
  }, [settingsData])

  useEffect(() => {
    fetchRules('global').then(d => setGlobalRules(d.content || ''))
  }, [])

  const saveMutation = useMutation({
    mutationFn: saveProvider,
    onSuccess: () => { qc.invalidateQueries({ queryKey: ['providers'] }); setShowForm(false) },
  })
  const deleteMutation = useMutation({
    mutationFn: deleteProvider,
    onSuccess: () => qc.invalidateQueries({ queryKey: ['providers'] }),
  })
  const activeMutation = useMutation({
    mutationFn: setActiveProvider,
    onSuccess: () => qc.invalidateQueries({ queryKey: ['providers'] }),
  })

  async function handleLoadModels(provider) {
    setLoadingModels(prev => ({ ...prev, [provider.id]: true }))
    try {
      const { models } = await fetchModels(provider.id)
      setModelMap(prev => ({ ...prev, [provider.id]: models }))
    } finally {
      setLoadingModels(prev => ({ ...prev, [provider.id]: false }))
    }
  }

  async function handleSelectModel(providerId, model) {
    await setProviderModel(providerId, model)
    qc.invalidateQueries({ queryKey: ['providers'] })
  }

  async function handleSaveRules() {
    await saveRules('global', globalRules)
    setRulesSaved(true)
    setTimeout(() => setRulesSaved(false), 2000)
  }

  async function handleSaveGeneral() {
    await saveSettings(general)
    qc.invalidateQueries({ queryKey: ['settings'] })
    setGeneralSaved(true)
    setTimeout(() => setGeneralSaved(false), 2000)
  }

  const tabs = [
    { id: 'providers', label: 'Providers' },
    { id: 'glossary', label: 'Glossary' },
    { id: 'rules', label: 'Rules' },
    { id: 'general', label: 'General' },
  ]

  const activeProviderData = settingsData?.active_provider

  return (
    <div style={{ padding: '2rem', maxWidth: 820, margin: '0 auto' }}>
      <h2 style={{ marginBottom: '1.5rem' }}>Settings</h2>

      <div style={{ display: 'flex', gap: 0, borderBottom: '1px solid #e0e0e0', marginBottom: '1.5rem' }}>
        {tabs.map(t => (
          <button key={t.id} onClick={() => setActiveTab(t.id)}
            style={{ border: 'none', background: 'none', padding: '0.6rem 1.25rem', cursor: 'pointer', fontSize: 14,
              borderBottom: activeTab === t.id ? '2px solid #2196f3' : '2px solid transparent',
              color: activeTab === t.id ? '#2196f3' : '#666', fontWeight: activeTab === t.id ? 600 : 400 }}>
            {t.label}
          </button>
        ))}
      </div>

      {activeTab === 'providers' && (
        <div>
          {showForm && <ProviderForm onSave={p => saveMutation.mutate(p)} onCancel={() => setShowForm(false)} />}
          {!showForm && (
            <button onClick={() => setShowForm(true)}
              style={{ background: '#2196f3', color: 'white', border: 'none', padding: '0.5rem 1.25rem', borderRadius: 4, cursor: 'pointer', marginBottom: '1rem' }}>
              + Add Provider
            </button>
          )}
          {providers.length === 0 && <p style={{ color: '#999' }}>No providers configured. Add one to start translating.</p>}
          {providers.map(p => (
            <div key={p.id} style={{ border: '1px solid #e0e0e0', padding: '1rem 1.25rem', borderRadius: 8, marginBottom: '0.75rem', background: p.id === activeProviderData ? '#e3f2fd' : '#fff' }}>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                <div>
                  <strong>{p.label || p.type}</strong>
                  <span style={{ color: '#888', fontSize: 12, marginLeft: '0.5rem' }}>({p.type})</span>
                  {p.id === activeProviderData && <span style={{ color: '#2196f3', fontSize: 12, marginLeft: '0.5rem', fontWeight: 600 }}>● Active</span>}
                  {p.base_url && <div style={{ fontSize: 12, color: '#666', marginTop: '0.2rem' }}>{p.base_url}</div>}
                  {modelMap[p.id] && (
                    <div style={{ marginTop: '0.5rem', display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
                      <select
                        value={p.model || ''}
                        onChange={e => handleSelectModel(p.id, e.target.value)}
                        style={{ fontSize: 12, padding: '0.3rem 0.5rem', border: '1px solid #ddd', borderRadius: 4, maxWidth: 280 }}
                      >
                        <option value="">— select model —</option>
                        {modelMap[p.id].map(m => <option key={m} value={m}>{m}</option>)}
                      </select>
                    </div>
                  )}
                </div>
                <div style={{ display: 'flex', gap: '0.5rem', alignItems: 'center' }}>
                  <button onClick={() => activeMutation.mutate(p.id)}
                    style={{ background: '#4caf50', color: 'white', border: 'none', padding: '0.35rem 0.9rem', borderRadius: 4, cursor: 'pointer', fontSize: 12 }}>
                    Set Active
                  </button>
                  <button onClick={() => handleLoadModels(p)}
                    disabled={loadingModels[p.id]}
                    style={{ padding: '0.35rem 0.9rem', border: '1px solid #ddd', borderRadius: 4, background: 'none', cursor: 'pointer', fontSize: 12 }}>
                    {loadingModels[p.id] ? 'Loading...' : 'Load Models'}
                  </button>
                  <button onClick={() => deleteMutation.mutate(p.id)}
                    style={{ color: '#f44336', border: '1px solid #f44336', background: 'none', padding: '0.35rem 0.75rem', borderRadius: 4, cursor: 'pointer', fontSize: 12 }}>
                    Delete
                  </button>
                </div>
              </div>
            </div>
          ))}
        </div>
      )}

      {activeTab === 'glossary' && (
        <div>
          <h3 style={{ marginTop: 0 }}>Global Glossary</h3>
          <p style={{ color: '#666', fontSize: 14, marginBottom: '1rem' }}>Terms here are used consistently across all projects.</p>
          <GlossaryManager scope="global" />
        </div>
      )}

      {activeTab === 'rules' && (
        <div>
          <h3 style={{ marginTop: 0 }}>Global Rules</h3>
          <p style={{ color: '#666', fontSize: 14, marginBottom: '0.75rem' }}>Applied to all translations. Write plain text or Markdown.</p>
          <RulesEditor scope="global" value={globalRules} onChange={setGlobalRules} />
          <div style={{ marginTop: '0.75rem', display: 'flex', gap: '0.75rem', alignItems: 'center' }}>
            <button onClick={handleSaveRules}
              style={{ background: '#2196f3', color: 'white', border: 'none', padding: '0.5rem 1.25rem', borderRadius: 4, cursor: 'pointer' }}>
              Save Rules
            </button>
            {rulesSaved && <span style={{ color: '#4caf50', fontSize: 14 }}>✓ Saved</span>}
          </div>
        </div>
      )}

      {activeTab === 'general' && (
        <div style={{ maxWidth: 380 }}>
          <h3 style={{ marginTop: 0 }}>Translation Settings</h3>
          <div style={{ display: 'grid', gap: '1rem' }}>
            <label style={{ display: 'flex', flexDirection: 'column', gap: '0.35rem', fontSize: 13 }}>
              Source Language
              <input value={general.source_lang} onChange={e => setGeneral(p => ({ ...p, source_lang: e.target.value }))}
                style={{ padding: '0.4rem', border: '1px solid #ddd', borderRadius: 4 }} />
            </label>
            <label style={{ display: 'flex', flexDirection: 'column', gap: '0.35rem', fontSize: 13 }}>
              Target Language
              <input value={general.target_lang} onChange={e => setGeneral(p => ({ ...p, target_lang: e.target.value }))}
                style={{ padding: '0.4rem', border: '1px solid #ddd', borderRadius: 4 }} />
            </label>
            <label style={{ display: 'flex', flexDirection: 'column', gap: '0.35rem', fontSize: 13 }}>
              Tone
              <select value={general.tone} onChange={e => setGeneral(p => ({ ...p, tone: e.target.value }))}
                style={{ padding: '0.4rem', border: '1px solid #ddd', borderRadius: 4 }}>
                <option value="formal">Formal</option>
                <option value="casual">Casual</option>
              </select>
            </label>
            <div style={{ display: 'flex', gap: '0.75rem', alignItems: 'center' }}>
              <button onClick={handleSaveGeneral}
                style={{ background: '#2196f3', color: 'white', border: 'none', padding: '0.5rem 1.25rem', borderRadius: 4, cursor: 'pointer' }}>
                Save Settings
              </button>
              {generalSaved && <span style={{ color: '#4caf50', fontSize: 14 }}>✓ Saved</span>}
            </div>
          </div>
        </div>
      )}
    </div>
  )
}
