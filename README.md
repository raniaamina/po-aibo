# po-aibo

A local GUI tool for translating PO (Gettext) files with LLM assistance.

## Features

- **Live translation** — translate entry by entry with streaming output; approve, edit, or skip each one
- **Mass translation** — translate all entries at once, then review and edit before export
- **Glossary** — global and per-project term pairs for consistent translations (import/export CSV or JSON)
- **Rules** — global rules file (Markdown) injected into every LLM prompt
- **Multi-provider** — LM Studio and Ollama with auto model detection; OpenAI, Anthropic, OpenRouter, Google AI, and custom OpenAI-compatible endpoints
- **Tone** — formal or casual translation style

## Requirements

- Python 3.11+
- Node.js 18+

## Setup

### 1. Create a virtual environment and install Python dependencies

```bash
python -m venv .venv
.venv/bin/pip install -r requirements.txt
```

### 2. Install frontend dependencies

```bash
cd frontend && npm install
```

### 3. Start both servers

```bash
./start.sh
```

Then open **http://localhost:5173** in your browser.

Or start them separately:
```bash
# Backend
.venv/bin/uvicorn backend.main:app --reload --port 8000

# Frontend (in another terminal)
cd frontend && npm run dev
```

## Data Storage

All data is stored locally in `~/.po-aibo/`:
```
~/.po-aibo/
├── settings.json      # API keys, active provider, language, tone
├── glossary/
│   ├── global.json    # Global glossary
│   └── {project}.json # Per-project glossary
├── rules/
│   ├── global.md      # Global rules (do not translate URLs, etc.)
│   └── {project}.md   # Per-project rules
├── sessions/          # Mass translation progress (resumable)
└── uploads/           # Uploaded PO files
```

Override the data directory: `PO_AIBO_DATA_DIR=/path/to/dir ./start.sh`

## Providers

| Provider | Type | Model Selection |
|----------|------|----------------|
| LM Studio | Local | Auto-detected |
| Ollama | Local | Auto-detected |
| OpenAI | Cloud | Manual |
| Anthropic | Cloud | Manual |
| OpenRouter | Cloud | Manual |
| Google AI | Cloud | Manual |
| Custom | Any | Manual |

Configure providers in Settings → Providers.

## Development

```bash
# Run backend tests
.venv/bin/python -m pytest backend/tests/ -v
```
