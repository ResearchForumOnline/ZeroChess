# Engines

The backend looks for chess engines through environment variables:

- `THEGAME_STOCKFISH_PATH`
- `THEGAME_FAIRY_STOCKFISH_PATH`

Recommended production layout on Ubuntu:

- `/usr/games/stockfish` from `apt install stockfish`
- `/opt/thegame/engines/fairy-stockfish` if and when Zero variants expand

The current MVP uses Stockfish for classic play and a heuristic fallback when the binary is missing. The adapter layer already leaves room for Fairy-Stockfish later without changing the public API.
