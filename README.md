# AudioStream — Realtime Voice & Transcription Studio

A full-stack **React + FastAPI** studio for connecting to OpenAI's Realtime WebSocket API (`wss://api.openai.com/v1/realtime?model=gpt-realtime-2.1`) with a user-configurable Bearer JWT token, live microphone PCM16 streaming, and real-time transcription.

## Architecture

- **Frontend (`frontend/`)**: React + TypeScript + Vite with an `AudioWorkletProcessor` (`public/audio-processor.js`) that captures microphone audio, downsamples to **24 kHz mono PCM16**, and streams `input_audio_buffer.append` frames.
- **Backend (`backend/`)**: FastAPI WebSocket relay (`/ws/realtime`) that accepts the browser connection, reads the JWT from the initial `auth` frame, and opens an authenticated upstream WebSocket to `wss://api.openai.com/v1/realtime` with `Authorization: Bearer <token>`.

## Running Locally

### 1. Start the FastAPI Backend
```powershell
cd backend
.\.venv\Scripts\uvicorn.exe app.main:app --reload --port 8001
```

### 2. Start the React Frontend
```powershell
cd frontend
npm run dev
```

Open `http://localhost:5173`, paste your JWT token into **Bearer JWT Token**, and click **Connect & Start Mic**.

## Screenshots

| Live Transcript & Floating Dock | Connection & Auth Settings |
| :---: | :---: |
| <img src="docs/mobile-home.png" alt="AudioStream Live Transcript" width="280" /> | <img src="docs/mobile-settings.jpg" alt="AudioStream Settings" width="280" /> |

## Contributing

Contributions are welcome! Please read [CONTRIBUTING.md](CONTRIBUTING.md) before opening a pull request.

## License

This project is licensed under the [MIT License](LICENSE).
