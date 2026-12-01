# Contributing to OMNIRADAR

Thank you for contributing to OMNIRADAR.

## Development Workflow

1. Fork the repository and create a feature branch from `main`.
2. Keep monitoring modules decoupled from the shared collection engine (`FETCH -> EXTRACT -> NORMALIZE -> STORE -> COMPARE -> DETECT -> NOTIFY`).
3. Never commit `.env`, `node_modules/`, `.venv/`, or `data/*.db`.
4. Run automated tests before opening a pull request:
   - Node/Frontend suite: `npm test` and `npm run lint` and `npm run build`
   - Python backend suite: `cd backend && pytest`

## Adding a New Monitoring Module

1. Register the module metadata in `server/db/database.ts` and `backend/app/main.py`.
2. Add default field rules in `src/components/SourceWizardModal.tsx`.
3. Add a sidebar entry in `src/App.tsx` pointing to `ModuleWorkbenchView` or a specialized view using `/api/items` and `/api/changes`.
