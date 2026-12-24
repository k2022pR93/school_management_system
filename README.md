<<<<<<< HEAD
# Campusly

A school management application built with React, TypeScript, Node.js, Express and PostgreSQL.

## Features

- Separate school admin, student and parent sign-in portals
- Role-specific dashboards and school announcements
- Student, teacher and class management
- Daily attendance records and a class attendance register
- Grades, fee records and class timetables
- Portal account creation with student and parent links
- Responsive layouts and a browser-local demo

## Run locally

Requirements are Node.js 20+, npm and PostgreSQL 16 (or Docker with Compose).

1. Install dependencies with `npm install`.
2. Copy `.env.example` to `.env` and set `DATABASE_URL` to your PostgreSQL connection string.
3. Start PostgreSQL. For the included local database, run `docker compose up -d`.
4. Initialize the schema and sample records with `npm run db:setup`.
5. Run `npm run dev` and open the Vite URL printed in the terminal.

The sample accounts use `admin@campusly.edu`, `student@campusly.edu` and `parent@campusly.edu`. Choose the matching portal and use `CampuslyDemo2026!` as the password. Set `SEED_PASSWORD` before initial setup to choose a different sample password. Setup preserves existing accounts and records when rerun.

The Explore demo button works without PostgreSQL. Demo changes are stored in the current browser and do not modify the database. Demo accounts cannot sign in to the server.

## Build and serve

Run `npm run build`, then `npm start`. Express serves the built application on port 3001 or the value of `PORT`. Set `NODE_ENV=production` when serving over HTTPS so session cookies require a secure connection. Configure your deployment to provide HTTPS and environment variables. The bundled database credentials and sample accounts are intended for local development.

## Verify

Run `npm run build` to type-check and build the frontend. To run the API smoke test, initialize a disposable database with `npm run db:setup`, set `TEST_DATABASE_URL` to its connection string, and run `npm run test:smoke`. The test creates a sample student and attendance record in that database.

## Project structure

- `src/` contains the React application and styles.
- `server/` contains the Express API, PostgreSQL schema and setup script.
- `shared/` contains shared record definitions and sample data.

The application models one school workspace. Parent accounts can link to multiple students. Student and parent portals display records for their linked students. Fee records track payment status and do not process payments.
=======
# school_management_system
>>>>>>> a9a34e8e68ea79a991102b1dcfbc8223c835a44c
