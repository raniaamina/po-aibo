# po-aibo

**PO-AIBO: Your PO Translation Partner** — a local web GUI tool for translating Gettext `.po` files with LLM assistance.

## Features

- **Live Translation & Review** — stream translations entry by entry, edit in auto-resizing textareas, toggle **Review mode** (inspect/edit without auto-calling the LLM), mark entries with native `#, fuzzy`, and navigate via the clickable PO raw viewer (`Next untranslated`, `Fuzzy`, `Last translated`, or jump by index)
- **Mass Translation** — parallel worker pool (1–16 concurrent requests) with automatic retry pass, Pause/Resume/Stop controls, checkpoint persistence, Find & Replace (`Ctrl+F` / `Ctrl+H`, Match Case), and PO export
- **Marathon Mode** — select multiple `.po` files from Home and translate them sequentially end-to-end
- **File Management** — multi-file drag-and-drop upload, natural alphanumeric sorting (`A → Z` / `Z → A`), per-file translation progress bars, direct `.po` download, and **Bulk Download** as a `.zip`
- **Context-Aware Prompts & Output Sanitizer** — injects PO developer comments and UI locations (`occurrences`) into prompts and strips accidental JSON/dict wrappers without altering placeholders (`{0}`, `%s`)
- **Glossary & Rules** — global and per-project term pairs (CSV/JSON import & export) and Markdown rules injected into every prompt
- **Multi-Provider Support** — LM Studio and Ollama with auto model detection; OpenAI, Anthropic, OpenRouter, Google AI, and custom OpenAI-compatible endpoints with health checks, latency response tests, and a searchable model picker
- **Language & Tone** — configurable source/target languages (with presets and quick overrides in Live/Mass views) and formal or casual tone

## Requirements

- Python 3.11+
- Node.js 18+

## Setup

### 1. Create a virtual environment and install Python dependencies

```bash
python -m venv venv
venv/bin/pip install -r requirements.txt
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
venv/bin/uvicorn backend.main:app --reload --port 8000

# Frontend (in another terminal)
cd frontend && npm run dev
```

## Standalone Binary

Build a single-file executable (`dist/po-aibo`):

```bash
cd frontend && npm install && npm run build && cd ..
venv/bin/pip install pyinstaller
venv/bin/pyinstaller --clean --noconfirm po-aibo.spec
```

## Data Storage

All data is stored locally in `~/.po-aibo/`:

```
~/.po-aibo/
├── settings.json      # API keys, active provider, test latency, language, tone
├── glossary/
│   ├── global.json    # Global glossary
│   └── {project}.json # Per-project glossary
├── rules/
│   ├── global.md      # Global rules (do not translate URLs, etc.)
│   └── {project}.md   # Per-project rules
├── sessions/          # Mass translation progress (resumable)
└── uploads/           # Uploaded PO files and *-translated.po outputs
```

Override the data directory:

```bash
PO_AIBO_DATA_DIR=/path/to/dir ./start.sh
```

## Providers

| Provider | Type | Model Selection |
|----------|------|----------------|
| LM Studio | Local | Auto-detected |
| Ollama | Local | Auto-detected |
| OpenAI | Cloud | Live / Searchable |
| Anthropic | Cloud | Live / Searchable |
| OpenRouter | Cloud | Live / Searchable |
| Google AI | Cloud | Live / Searchable |
| Custom | Any | Live / Manual |

Configure providers in **Settings → Providers**.

## Development

```bash
# Run backend tests
venv/bin/python -m pytest backend/tests/ -v

# Build frontend production bundle
cd frontend && npm run build
```

## Disclaimer 
We don't guarantee anything about this tool/extension, so please use it at your own risk. We can't provide 24/7 support if you encounter issues when using this project.

If you find this tool helpful, feel free to support development: [Support Dev on Saweria](https://saweria.co/raniaamina) :")

## License

Licensed under the [GNU General Public License v3.0](LICENSE).
