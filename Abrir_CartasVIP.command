#!/bin/bash
cd "$(dirname "$0")/backend"
npm install >/dev/null 2>&1
node server.js >/dev/null 2>&1 &
sleep 3
open ../frontend/index.html
