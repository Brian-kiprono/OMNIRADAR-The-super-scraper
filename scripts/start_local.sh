#!/usr/bin/env bash
set -euo pipefail

echo "Starting OMNIRADAR (Local-First Web Intelligence Platform)..."

if [ ! -f ".env" ]; then
  cp .env.example .env
  echo "Created .env from .env.example"
fi

if [ ! -d "node_modules" ]; then
  npm install
fi

npm run dev
