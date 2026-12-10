# CA Compass — Study Planner & Tracker for Chartered Accountancy

A dependency-free web app for CA students (Foundation / Intermediate / Final) to plan study, follow the Class → Notes → Study → Questions flow, tick work in a Task Done module, record mock tests and track progress.

It works in two modes:
- **Local mode (default):** data is saved in browser `localStorage` on the current device.
- **Cloud mode (Firebase):** login with email, data stored in Firebase Firestore cloud, accessible from anywhere in real time. Supports roles: **admin**, **supervisor**, **user**.

> Important: Google Drive is **not** used as the app database. Google Drive is file storage, not a realtime multi-user database. This app uses **Firebase Auth + Firestore** for cloud login/data.

## Run locally

**Option A — open the file**

Double-click `index.html`. Works offline in local mode.

**Option B — local server (recommended)**

```bash
node serve.js
# open http://localhost:8080
```

On Windows you can also double-click `START.bat`.

## What's inside

| View | Features |
| --- | --- |
| **Dashboard** | Exam countdown, timeline, checkpoint counts, weekly study, streak, today's plan, progress, heatmap. |
| **Planner** | Month/Week/Day calendar + timetable. Class → Notes → Study → Questions flow, ordered ticking, next-day move, drag-and-drop, day/month reset. |
| **Task Done** | Separate task-ticking module with Today/Upcoming/All/Done filters and manual study-minute logging. |
| **Syllabus & Topics** | Paper/chapter checklist, C/N/S/Q checkpoints, confidence, notes, class links, custom topics. |
| **Mock Tests** | Score/accuracy tracking, trend, paper averages. |
| **Analytics** | 30-day study chart, paper split, consistency heatmap, CSV export. |
| **Users & Roles** | Admin/supervisor view for listing users and changing roles (cloud mode only). |
| **Settings** | Profile, timetable setup, daily routine, theme, export/import JSON, cloud status. |

## Step-by-step: make it a realtime cloud web app

### 1. Create a Firebase project
1. Go to https://console.firebase.google.com and click **Add project**.
2. Open the project.

### 2. Enable Authentication (email login)
1. In Firebase Console: **Build → Authentication → Get started**.
2. Open **Sign-in method**.
3. Enable **Email/Password** and save.

### 3. Create Firestore database
1. In Firebase Console: **Build → Firestore Database → Create database**.
2. Choose production mode (recommended), then pick a location.
3. Open **Rules** and paste the rules from `firestore.rules.example` (adjust as needed), then **Publish**.

### 4. Add a web app and copy config
1. Project settings (gear icon) → **General** → **Your apps** → Web app (`</>`).
2. Register the app (name: `ca-compass`).
3. Copy the Firebase config object.

### 5. Configure this project
1. Open `firebase-config.js`.
2. Paste your config values.
3. Set `enabled: true`.
4. Save.

```js
window.CA_FIREBASE_CONFIG = {
  enabled: true,
  apiKey: "...",
  authDomain: "YOUR_PROJECT.firebaseapp.com",
  projectId: "YOUR_PROJECT",
  storageBucket: "YOUR_PROJECT.appspot.com",
  messagingSenderId: "...",
  appId: "..."
};
```

### 6. Create users and roles
1. Open the app and use **Create account** (email + password).
2. New users get role **user** by default.
3. To make the first admin:
   - Firebase Console → Firestore Database → `users` collection → your user document.
   - Set field `role` to `admin` (string).
4. After that, admin can change roles from the app’s **Users & Roles** page.

Roles:
- **admin**: full access + can change roles.
- **supervisor**: can use planner + view users list (read-only).
- **user**: can use their own planner.

### 7. Host on GitHub Pages (real web URL)
1. Create a GitHub account if needed: https://github.com
2. Create a new repository (e.g. `ca-compass`).
3. Upload/push these project files to the repository root (include `index.html`).
4. In GitHub repo: **Settings → Pages**.
5. Under **Build and deployment**, select:
   - Source: **Deploy from a branch**
   - Branch: **main** (or `master`) / folder: **/(root)**
6. Save. GitHub will give you a URL like:
   `https://YOUR_USERNAME.github.io/ca-compass/`
7. In Firebase Console → Authentication → Settings → Authorized domains, add:
   - `YOUR_USERNAME.github.io`
   - `localhost` (for local testing)

### 8. Update the app later (directly from GitHub)
- Edit files in GitHub (web editor) or push from your computer.
- GitHub Pages redeploys the site automatically.
- Your cloud data stays in Firebase (not in GitHub), so users keep their data.

## Cloud data model (Firestore)

- `users/{uid}` — profile: `uid`, `email`, `name`, `role`, timestamps.
- `users/{uid}/app/state` — planner state (`state` object).

Each signed-in user reads/writes their own state. Admin can read/write all states (per rules example). Supervisor can read user list.

## Local data (fallback)

- localStorage key: `ca-compass-v1`.
- Use **Settings → Export backup** for JSON backup.
- Import restores local state; when cloud mode is signed in, the imported state is saved locally and then synced by normal saves.

## Syllabus note

Paper structure follows ICAI's current scheme (Foundation/Intermediate/Final). Chapter lists are a planning guide — always verify with official ICAI material for your attempt.

## Files

- `index.html` — app shell/login UI
- `styles.css` — styles
- `data.js` — syllabus/default state
- `app.js` — app logic
- `cloud.js` — Firebase auth + Firestore sync
- `firebase-config.js` — your Firebase config (fill this)
- `firestore.rules.example` — sample Firestore security rules
- `serve.js` — optional local server
- `.nojekyll` — GitHub Pages helper
