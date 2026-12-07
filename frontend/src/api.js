const BASE = '/api'

export async function fetchFiles() {
  const r = await fetch(`${BASE}/files/`)
  return r.json()
}

export async function uploadFile(file) {
  const fd = new FormData()
  fd.append('file', file)
  const r = await fetch(`${BASE}/files/upload`, { method: 'POST', body: fd })
  return r.json()
}

export async function uploadFiles(files) {
  const fd = new FormData()
  for (const file of files) {
    fd.append('files', file)
  }
  const r = await fetch(`${BASE}/files/upload`, { method: 'POST', body: fd })
  if (!r.ok) {
    const body = await r.json().catch(() => ({}))
    throw new Error(body.detail || `Upload failed (${r.status})`)
  }
  return r.json()
}

export function downloadUrl(filename) {
  return `${BASE}/files/${encodeURIComponent(filename)}/download`
}

export async function bulkDownload(filenames) {
  const r = await fetch(`${BASE}/files/bulk-download`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ filenames }),
  })
  if (!r.ok) {
    const body = await r.json().catch(() => ({}))
    throw new Error(body.detail || `Bulk download failed (${r.status})`)
  }
  const blob = await r.blob()
  const url = URL.createObjectURL(blob)
  const a = document.createElement('a')
  a.href = url
  a.download = 'po-translations.zip'
  document.body.appendChild(a)
  a.click()
  a.remove()
  URL.revokeObjectURL(url)
}

export async function deleteFile(filename) {
  return fetch(`${BASE}/files/${encodeURIComponent(filename)}`, { method: 'DELETE' })
}

export async function fetchProviders() {
  const r = await fetch(`${BASE}/providers/`)
  return r.json()
}

export async function saveProvider(data) {
  const r = await fetch(`${BASE}/providers/`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(data),
  })
  return r.json()
}

export async function deleteProvider(id) {
  return fetch(`${BASE}/providers/${id}`, { method: 'DELETE' })
}

export async function fetchModels(providerId) {
  const r = await fetch(`${BASE}/providers/${providerId}/models`)
  return r.json()
}

export async function fetchProviderHealth(providerId) {
  const r = await fetch(`${BASE}/providers/${providerId}/health`)
  return r.json()
}

export async function testProvider(providerId, model) {
  const r = await fetch(`${BASE}/providers/${providerId}/test`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ model }),
  })
  if (!r.ok) {
    const body = await r.json().catch(() => ({}))
    throw new Error(body.detail || `Failed (${r.status})`)
  }
  return r.json()
}

export async function setProviderModel(id, model) {
  const r = await fetch(`${BASE}/providers/${id}/model`, {
    method: 'PATCH',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ model }),
  })
  return r.json()
}

export async function setActiveProvider(id) {
  const r = await fetch(`${BASE}/providers/active/${id}`, { method: 'POST' })
  if (!r.ok) {
    const body = await r.json().catch(() => ({}))
    throw new Error(body.detail || `Failed (${r.status})`)
  }
  return r.json()
}

export async function fetchGlossary(scope) {
  const r = await fetch(`${BASE}/glossary/${scope}`)
  return r.json()
}

export async function saveGlossary(scope, entries) {
  const r = await fetch(`${BASE}/glossary/${scope}`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(entries),
  })
  return r.json()
}

export async function importGlossaryCSV(scope, file) {
  const fd = new FormData()
  fd.append('file', file)
  const r = await fetch(`${BASE}/glossary/${scope}/import/csv`, { method: 'POST', body: fd })
  return r.json()
}

export async function exportGlossaryCSV(scope) {
  const r = await fetch(`${BASE}/glossary/${scope}/export/csv`)
  return r.text()
}

export async function fetchSettings() {
  const r = await fetch(`${BASE}/settings`)
  return r.json()
}

export async function saveSettings(data) {
  const r = await fetch(`${BASE}/settings`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(data),
  })
  return r.json()
}

export async function fetchRules(scope) {
  const r = await fetch(`${BASE}/rules/${scope}`)
  return r.json()
}

export async function saveRules(scope, content) {
  const r = await fetch(`${BASE}/rules/${scope}`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ content }),
  })
  return r.json()
}

export function massTranslateStream(
  filename,
  project,
  { model = '', fresh = false, concurrency = 4, sourceLang = '', targetLang = '' } = {},
) {
  return fetch(`${BASE}/translate/mass/start`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      filename,
      project,
      model,
      fresh,
      concurrency,
      source_lang: sourceLang || null,
      target_lang: targetLang || null,
    }),
  })
}

export async function pauseMassTranslate(project) {
  const r = await fetch(`${BASE}/translate/mass/pause/${encodeURIComponent(project)}`, { method: 'POST' })
  return r.json()
}

export async function resumeMassTranslate(project) {
  const r = await fetch(`${BASE}/translate/mass/resume/${encodeURIComponent(project)}`, { method: 'POST' })
  return r.json()
}

export async function replaceInMass(filename, project, find, replace, matchCase = false) {
  const r = await fetch(`${BASE}/translate/replace`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ filename, project, find, replace, match_case: matchCase }),
  })
  if (!r.ok) {
    const body = await r.json().catch(() => ({}))
    throw new Error(body.detail || `Replace failed (${r.status})`)
  }
  return r.json()
}

export async function clearTranslations(filename) {
  const r = await fetch(`${BASE}/files/${encodeURIComponent(filename)}/clear-translations`, { method: 'POST' })
  return r.json()
}

export async function stopMassTranslate(project) {
  const r = await fetch(`${BASE}/translate/mass/stop/${encodeURIComponent(project)}`, { method: 'POST' })
  return r.json()
}

export async function getMassSession(project) {
  const r = await fetch(`${BASE}/translate/mass/session/${project}`)
  if (!r.ok) return null
  return r.json()
}

export async function approveEntry(filename, msgid, msgstr, fuzzy = false) {
  const r = await fetch(`${BASE}/translate/live/approve`, {
    method: 'PATCH',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ filename, msgid, msgstr, fuzzy }),
  })
  return r.json()
}

export async function exportTranslated(filename, entries) {
  const r = await fetch(`${BASE}/translate/export`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ filename, entries }),
  })
  return r.json()
}
