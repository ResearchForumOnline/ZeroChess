# ZeroChess

ZeroChess is a self-hosted chess game by Shafaet Brady Hussain. Play against an AI opponent, create a duel room for two players, or explore the included opening variants. The browser client uses TypeScript, Vite and three.js. The local API uses FastAPI and python-chess, with optional support for a separately installed Stockfish engine.

This community source edition starts with a fresh local database. It contains the browser client, API, tests and setup instructions for local play.

## Play locally

Install Python 3.11 or newer and a supported Node.js release (Node 22 LTS recommended). Open two terminals from the checkout.

In the first terminal, create and activate a virtual environment in `backend/`. On Windows PowerShell the activation command is `.venv\Scripts\Activate.ps1`. On macOS or Linux use `source .venv/bin/activate`.

```sh
cd backend
python -m venv .venv
# Activate it using the command above, then:
python -m pip install -e ".[dev]"
python -m uvicorn app.main:app --host 127.0.0.1 --port 8000
```

In the second terminal:

```sh
cd frontend
npm ci
npm run dev
```

Open [http://127.0.0.1:5173](http://127.0.0.1:5173). Both services bind to your machine by default. Solo play can use the built-in fallback if Stockfish is unavailable. Use two local browser sessions to try a duel room. Review authentication, backups and deployment controls separately before exposing a server to other users.

The separate Shadow Math mode can call an external AI provider if you configure one. The chess engine can run locally.

## Licence

Original ZeroChess source in this release is available under [GPL-3.0-or-later](LICENSE). Dependencies retain their own licences. [python-chess](https://github.com/niklasf/python-chess) and [Stockfish](https://github.com/official-stockfish/Stockfish) are GPL projects. Stockfish binaries are installed separately. [three.js](https://github.com/mrdoob/three.js) uses MIT.

[Support ZeroChess and the other ResearchForumOnline projects on GitHub Sponsors](https://github.com/sponsors/ResearchForumOnline).
