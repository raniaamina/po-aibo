import { useState, useEffect } from 'react'
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query'
import { fetchProviders, saveProvider, deleteProvider, setActiveProvider, fetchSettings, saveSettings, fetchRules, saveRules } from '../api'
import ProviderForm from '../components/ProviderForm'
import ProviderCard from '../components/ProviderCard'
import GlossaryManager from '../components/GlossaryManager'
import RulesEditor from '../components/RulesEditor'

export default function Settings() {
  const qc = useQueryClient()
  const { data: providers = [] } = useQuery({ queryKey: ['providers'], queryFn: fetchProviders })
  const { data: settingsData } = useQuery({ queryKey: ['settings'], queryFn: fetchSettings })

  const [showForm, setShowForm] = useState(false)
  const [editingProvider, setEditingProvider] = useState(null)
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
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['providers'] })
      qc.invalidateQueries({ queryKey: ['settings'] })
      setShowForm(false)
      setEditingProvider(null)
    },
  })
  const deleteMutation = useMutation({
    mutationFn: deleteProvider,
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['providers'] })
      qc.invalidateQueries({ queryKey: ['settings'] })
    },
  })
  async function handleSetDefault(providerId) {
    await setActiveProvider(providerId)
    qc.invalidateQueries({ queryKey: ['providers'] })
    qc.invalidateQueries({ queryKey: ['settings'] })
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
          {showForm && !editingProvider && (
            <ProviderForm onSave={p => saveMutation.mutate(p)} onCancel={() => setShowForm(false)} />
          )}
          {editingProvider && (
            <ProviderForm
              initial={editingProvider}
              onSave={p => saveMutation.mutate(p)}
              onCancel={() => setEditingProvider(null)}
            />
          )}
          {!showForm && !editingProvider && (
            <button onClick={() => setShowForm(true)}
              style={{ background: '#2196f3', color: 'white', border: 'none', padding: '0.5rem 1.25rem', borderRadius: 4, cursor: 'pointer', marginBottom: '1rem' }}>
              + Add Provider
            </button>
          )}
          {providers.length === 0 && <p style={{ color: '#999' }}>No providers configured. Add one to start translating.</p>}
          {providers.map(p => (
            <ProviderCard
              key={p.id}
              provider={p}
              isDefault={p.id === activeProviderData}
              onSetDefault={() => handleSetDefault(p.id)}
              onEdit={() => setEditingProvider(p)}
              onDelete={() => deleteMutation.mutate(p.id)}
              onModelChanged={() => {
                qc.invalidateQueries({ queryKey: ['providers'] })
                qc.invalidateQueries({ queryKey: ['settings'] })
              }}
            />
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
              <input list="po-lang-presets" value={general.source_lang} onChange={e => setGeneral(p => ({ ...p, source_lang: e.target.value }))}
                style={{ padding: '0.4rem', border: '1px solid #ddd', borderRadius: 4 }} />
            </label>
            <label style={{ display: 'flex', flexDirection: 'column', gap: '0.35rem', fontSize: 13 }}>
              Target Language
              <input list="po-lang-presets" value={general.target_lang} onChange={e => setGeneral(p => ({ ...p, target_lang: e.target.value }))}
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
