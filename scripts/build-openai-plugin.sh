#!/usr/bin/env bash
# Builds dist/auckland-transit-openai-plugin.zip from openai-plugin/ for upload at
# https://platform.openai.com/plugins. Files sit at the ZIP root, as OpenAI expects.
set -euo pipefail
cd "$(dirname "$0")/../openai-plugin"
mkdir -p ../dist
out=../dist/auckland-transit-openai-plugin.zip
rm -f "$out"
zip -q -X -r "$out" plugin.json mcp.json assets
echo "built dist/auckland-transit-openai-plugin.zip"
