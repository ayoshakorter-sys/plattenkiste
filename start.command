#!/bin/zsh -l
cd "$(dirname "$0")"
(sleep 1; open "http://127.0.0.1:5173/") &
node server.mjs
