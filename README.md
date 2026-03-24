# Attendance App (School)

A simple local attendance system for small schools (2-5 teachers, ~50 students).

## Features

- Personal teacher logins (username/password)
- Admin can create teacher accounts
- Add/remove class and division
- Add/remove students
- Mark daily attendance (Present/Absent/Late)
- Fetch attendance of previous days by class/division and date
- Promote all active students from one class/division to another

## Tech Stack

- Node.js + Express
- SQLite (better-sqlite3)
- EJS templates
- Session authentication

## Setup

1. Install Node.js (v18+ recommended).
2. Open terminal in project folder.
3. Install dependencies:

```bash
npm install
```

4. Run the app:

```bash
npm start
```

5. Open:

- http://localhost:3000/login

## Mobile Access (Same Wi-Fi)

1. Run the app on the school computer:

```bash
npm start
```

2. Find that computer's local IP (example: `192.168.1.20`).
3. Open from phone browser on same Wi-Fi:

- http://YOUR_LOCAL_IP:3000/login

Example:

- http://192.168.1.20:3000/login

4. On Android Chrome, tap **Add to Home Screen** to install it like an app.

The app is configured as a PWA (`manifest.webmanifest` + service worker), so it can be installed on mobile.

## Cloud Deployment (Internet Access)

Deploy this Node app on Render/Railway/Fly.io, then teachers can use it from any mobile with internet.

- Build command: `npm install`
- Start command: `npm start`
- Required environment variables:
	- `NODE_ENV=production`
	- `SESSION_SECRET=<strong-random-secret>`

Important for production:

- SQLite works for small usage, but regular backups of `attendance.db` are critical.
- For long-term reliability, migrate to managed PostgreSQL later.

## Build A Real Android APK (Capacitor)

This project is configured with Capacitor Android.

### 1) Set your deployed app URL

Before syncing Android, set an environment variable to your deployed server URL:

PowerShell:

```powershell
$env:CAP_SERVER_URL="https://your-deployed-domain.com"
```

### 2) Sync web + native project

```bash
npm run cap:sync
```

### 3) Build debug APK

```bash
npm run apk:debug
```

Generated file:

- android/app/build/outputs/apk/debug/app-debug.apk

### 4) Install on phone

- Transfer APK to Android phone and open it to install.
- You may need to enable "Install unknown apps" for your file manager.

### Notes

- Android SDK is required (Android Studio recommended).
- If you change CAP_SERVER_URL, run sync again before rebuilding.

## Default Admin Login

- Username: `admin`
- Password: `admin123`

After login, go to **Teachers** page and create personal accounts for each teacher.

## Important Notes

- Data is stored in `attendance.db` in this project folder.
- Keep a backup copy of `attendance.db` regularly.
- Change the default admin password by creating another admin account and avoiding shared credentials.
- Health endpoint for hosting checks: `/health`

## Suggested Real-World Workflow

1. Admin creates all classes/divisions.
2. Admin creates teacher accounts.
3. Teachers add students to their classes.
4. Teachers mark attendance daily.
5. Teachers/admin fetch attendance history for any date.
6. At year end, admin promotes students to next class.
