# Google Event LLM

An interactive CLI assistant powered by **Google Gemini** and the **Google Calendar API** that schedules Google Calendar events and Google Meet links from natural-language conversations.

![Node.js](https://img.shields.io/badge/Node.js-ESM-339933?logo=node.js&logoColor=white)
![Gemini AI](https://img.shields.io/badge/Gemini_AI-%40google%2Fgenai-4285F4?logo=google&logoColor=white)
![Google Calendar](https://img.shields.io/badge/Google_Calendar-API_v3-0F9D58?logo=google-calendar&logoColor=white)
![Express](https://img.shields.io/badge/Express-5.x-000000?logo=express&logoColor=white)
![License](https://img.shields.io/badge/License-ISC-blue)

---

## Features

- **Natural-Language Scheduling** — Chat normally with Gemini (`gemini-3.5-flash-lite`); when you ask to book a calendar event or schedule a meeting, Gemini automatically invokes the `create_calendar_event` tool and prompts only for missing details.
- **Google OAuth 2.0 Flow** — Generates an offline-access OAuth consent URL with the `calendar.events` scope and provides a local Express callback endpoint (`/auth`) to capture the authorization code.
- **Google Meet Integration** — Automatically attaches a Google Meet (`hangoutsMeet`) conference link via `conferenceDataVersion: 1`.
- **Flexible Time & Timezone Support** — Parses both 12-hour (`3:00 PM`) and 24-hour (`15:00`) times, creates a 1-hour event (including midnight rollover), and applies the requested IANA timezone (e.g., `Asia/Kolkata`, `America/New_York`).

---

## How It Works

```mermaid
flowchart LR
    A["Terminal CLI (src/app.js)"] -->|"1. Generate OAuth URL"| B["Google OAuth Consent"]
    B -->|"2. Redirect with ?code="| C["Express Server (src/server.js :3000/auth)"]
    C -->|"3. Copy auth code"| A
    A -->|"4. User prompt + history"| D["Gemini API (Function Calling)"]
    D -->|"5. create_calendar_event(args)"| A
    A -->|"6. events.insert + Google Meet"| E["Google Calendar API v3"]
    E -->|"7. Event HTML link"| D
    D -->|"8. Natural-language summary"| A
```

---

## Project Structure

```text
Google Event LLM/
├── src/
│   ├── app.js          # OAuth2 setup, Gemini chat loop, tool calling & Calendar event creation
│   └── server.js       # Express server listening on port 3000 for the /auth OAuth callback
├── .env                # Environment variables (not committed)
├── .gitignore
├── package.json
└── README.md
```

---

## Prerequisites

- **Node.js** (v18+ recommended, ES Modules enabled)
- A **Google Cloud Project** with:
  - The **Google Calendar API** enabled
  - An **OAuth 2.0 Client ID** (Web application) with your redirect URI configured (e.g., `http://localhost:3000/auth`)
- A **Gemini API Key** from Google AI Studio

---

## Setup

### 1. Install dependencies

```bash
npm install
```

### 2. Configure environment variables

Create a `.env` file in the project root with the following keys:

```env
GOOGLE_CLIENT_ID=your_google_client_id
GOOGLE_CLIENT_SECRET=your_google_client_secret
REDIRECT_URI=http://localhost:3000/auth
GEMINI_API_KEY=your_gemini_api_key
```

---

## Usage

You will run the OAuth callback server and the interactive CLI in two terminals.

### Terminal 1 — Start the OAuth callback server

```bash
npm run dev
```

This runs `nodemon ./src/server.js` on `http://localhost:3000`.

### Terminal 2 — Start the Gemini Calendar CLI

```bash
node src/app.js
```

1. Open the authorization URL printed in the terminal and sign in with Google.
2. Google redirects to `http://localhost:3000/auth?code=...`, where the Express server logs the code and returns it in the JSON response.
3. Paste the authorization code back into the CLI prompt.
4. Once `Authentication successful!` appears, start chatting!

### Example Prompt

```text
Ask Gemini (or say 'book calendar'): Schedule a meeting called "Sprint Sync" on 2026-12-12 at 3:00 PM IST for alex@example.com
```

Gemini extracts `title`, `email`, `date`, `time`, and `timezone`, creates the 1-hour event on your primary Google Calendar, and replies with the event link.

---

## Tech Stack

| Package | Purpose |
| --- | --- |
| [`@google/genai`](https://www.npmjs.com/package/@google/genai) | Gemini model inference and automatic function calling |
| [`googleapis`](https://www.npmjs.com/package/googleapis) | Google OAuth 2.0 client and Calendar API v3 (`events.insert`) |
| [`express`](https://www.npmjs.com/package/express) | Local `/auth` OAuth redirect endpoint |
| [`dotenv`](https://www.npmjs.com/package/dotenv) | Environment variable loading from `.env` |
| [`readline`](https://www.npmjs.com/package/readline) | Interactive terminal input/output |

---

## License

This project is licensed under the **ISC** License.
