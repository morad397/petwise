# PetWise

Pet-care platform: final project, Software Engineering, Kinneret Academic College.

- **Frontend:** React + Vite (this folder), hosted on Vercel (https://petwise-delta.vercel.app) and GitHub Pages
- **Backend:** Python FastAPI ([backend/](backend/README.md)), hosted on Render
- **Database:** MongoDB Atlas (NoSQL, cloud)

```
Browser ──> GitHub Pages (React) ──> Render (FastAPI) ──> MongoDB Atlas
```

## Run locally

1. Backend (one-time setup in [backend/README.md](backend/README.md)):
   ```powershell
   cd backend
   .venv\Scripts\python -m uvicorn app.main:app --reload --port 8000
   ```
2. Frontend (second terminal, this folder):
   ```powershell
   npm install
   npm run dev
   ```
3. Open http://localhost:5173/petwise/

Locally the frontend calls `http://localhost:8000/api` (`.env.development`).

## Put it online

1. Deploy the backend to Render (steps in [backend/README.md](backend/README.md)).
2. Put the Render URL in `.env.production` (`VITE_API_URL=https://<service>.onrender.com/api`).
3. Publish the frontend to GitHub Pages:
   ```powershell
   npm run deploy
   ```
4. Open https://morad397.github.io/petwise/

## Progress (step 2: backend + API integration)

| Module | Status |
|---|---|
| 1. Authentication, roles, users, clinics, pets | Connected to MongoDB |
| 2. Medical records, reminders, appointments | Connected to MongoDB |
| 3. Clinic staff views (appointments, patients, schedule, profile) | Connected to MongoDB |
| 4. Shop, cart, orders (test payment), community posts/comments/likes | Connected to MongoDB |
| 5. Admin dashboard, orders, reports, activity log, notifications | Connected to MongoDB |
| SOS settings, first-aid guides, feeding schedule | Connected to MongoDB |
| Product reviews, featured products, saved addresses | Connected to MongoDB |
| Profile photo / bio / preferences, change password, admin password reset | Connected to MongoDB |
| Dashboard care score and activity, habits | Connected to MongoDB |
| Community stories, groups, following | Connected to MongoDB |
| Phone layout (checked at 375 px and 764 px) | Done |
| Admin application settings (maintenance mode, sign-up, notifications, reminders), pet recommendations | Connected to MongoDB |
| AI assistant, Docker | Planned (after the professor's approval) |

Backend: 93 automated tests (`cd backend; .venv\Scripts\python -m pytest -q`).
Documents for the professor are in [docs/](docs/).
