# Contributing to AudioStream

Thank you for your interest in contributing to AudioStream!

## Project Structure

- `backend/` — FastAPI WebSocket relay (`/ws/realtime`)
- `frontend/` — React + TypeScript + Vite web studio
- `mobile/` — React Native Android app with native Kotlin audio, overlay, and accessibility services

## Getting Started

1. Fork the repository and create a branch from `main`:
   ```bash
   git checkout -b feat/your-feature-name
   ```

2. Run checks before opening a Pull Request:
   - **Backend**:
     ```bash
     cd backend
     pip install -r requirements.txt
     python -m py_compile app/__init__.py app/main.py app/realtime_proxy.py
     ```
   - **Frontend**:
     ```bash
     cd frontend
     npm ci
     npm run build
     ```
   - **Mobile**:
     ```bash
     cd mobile
     npm ci
     npx tsc --noEmit
     npm run lint
     npm test -- --watchAll=false
     ```

## Pull Request Guidelines

- Keep PRs focused on a single feature or bug fix.
- Never commit secrets, JWT tokens, or personal credentials.
- Ensure all CI/CD checks (web build, mobile lint/typecheck/tests, Android debug build, and security scans) pass before requesting review.

## License

By contributing, you agree that your contributions will be licensed under the [MIT License](LICENSE).
