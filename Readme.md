# 🎬 Video Wall: Backend API

> REST API for **Video Wall**, a full-stack YouTube-style video platform. Users upload and watch videos, like, comment, follow channels, write posts, build collections and browse real YouTube videos side by side with community uploads.

[![Live API](https://img.shields.io/badge/API-videos--wall.onrender.com-46E3B7?logo=render&logoColor=white)](https://videos-wall.onrender.com/api/v1/healthcheck)
[![Live App](https://img.shields.io/badge/Live%20App-mk--video--wall.netlify.app-00C7B7?logo=netlify&logoColor=white)](https://mk-video-wall.netlify.app)
[![Frontend Repo](https://img.shields.io/badge/Frontend%20Repo-Video--Wall-181717?logo=github)](https://github.com/mayank-kumar03/Video-Wall)
![Node](https://img.shields.io/badge/Node.js-18+-339933?logo=node.js&logoColor=white)
![Express](https://img.shields.io/badge/Express-4-000000?logo=express)
![MongoDB](https://img.shields.io/badge/MongoDB-Mongoose%208-47A248?logo=mongodb&logoColor=white)

| | Link |
|---|---|
| 🌐 Live app | https://mk-video-wall.netlify.app |
| ⚙️ Live API | https://videos-wall.onrender.com/api/v1 |
| 💻 Frontend repo | https://github.com/mayank-kumar03/Video-Wall |
| 🛠️ Backend repo (this one) | https://github.com/mayank-kumar03/My-Youtube |
| 🗂️ Data model diagram | [Eraser workspace](https://app.eraser.io/workspace/YtPqZ1VogxGy1jzIDkzj) |
| 🧪 Postman collection | [`Video-Wall-API.postman_collection.json`](./Video-Wall-API.postman_collection.json) |

---

## 📌 Table of contents

- [How the two repos connect](#-how-the-two-repos-connect)
- [Features](#-features)
- [Tech stack](#-tech-stack)
- [Architecture](#-architecture)
- [Data model](#-data-model)
- [Authentication flow](#-authentication-flow)
- [API reference](#-api-reference)
- [Run locally](#-run-locally)
- [Environment variables](#-environment-variables)
- [Deployment (Render)](#-deployment-render)
- [Troubleshooting](#-troubleshooting)
- [Project structure](#-project-structure)

---

## 🔗 How the two repos connect

Video Wall is split into **two independent repositories** that are deployed separately and talk over HTTPS:

| Repo | Role | Hosted on |
|---|---|---|
| [`Video-Wall`](https://github.com/mayank-kumar03/Video-Wall) | React + Vite single-page app (the UI) | **Netlify** |
| [`My-Youtube`](https://github.com/mayank-kumar03/My-Youtube) (this repo) | Express REST API, database, file uploads, auth | **Render** |

```mermaid
flowchart LR
    U[👤 Browser] -->|loads UI| N[Netlify<br/>Video-Wall frontend]
    N -->|fetch /api/v1/* <br/> Bearer token + cookies| R[Render<br/>My-Youtube API]
    R -->|Mongoose| M[(MongoDB Atlas)]
    R -->|upload / delete media| C[(Cloudinary)]
    R -->|YouTube Data API v3<br/>key stays on server| Y[(YouTube)]
```

The contract between them is small:

1. **Base URL.** The frontend reads `VITE_API_URL` (e.g. `https://videos-wall.onrender.com/api/v1`) and sends every request there.
2. **CORS.** This API only answers browsers whose origin is on its allow-list: `http://localhost:5173`, `https://mk-video-wall.netlify.app`, plus anything in `CORS_ORIGIN`. Credentials are allowed.
3. **Auth.** Login returns an access token and a refresh token. They come back as `httpOnly` cookies **and** in the JSON body. The frontend sends `Authorization: Bearer <token>`, so login works even when a browser blocks third-party cookies.
4. **Response shape.** Every response uses the same envelope (below), so the frontend has one parser.

```jsonc
// success
{ "statusCode": 200, "data": { ... }, "message": "Video fetched", "success": true }
// error
{ "statusCode": 404, "data": null, "message": "Video not found", "success": false, "errors": [] }
```

---

## ✨ Features

- **Accounts:** register with avatar and cover image, login by username or email, change password, update profile, logout.
- **JWT auth:** short-lived access token and long-lived refresh token with rotation. Tokens are accepted from a cookie or a Bearer header.
- **Videos:** upload video and thumbnail to Cloudinary, edit, delete (also cleans up comments, likes, playlist entries and cloud files), publish or hide, view counting.
- **Search, sort and paginate** videos by title or description, date, views, duration or owner (`mongoose-aggregate-paginate-v2`).
- **Watch history:** added automatically on watch. Remove one item or clear all.
- **Comments, likes, posts (tweets), subscriptions and playlists**, with owner-only edit and delete checks.
- **Channel profile and creator dashboard:** subscriber counts, total views, likes, videos and posts.
- **Optional auth on public routes** (`optionalJWT`). Guests can browse, and logged-in users also get `isLiked` and `isSubscribed`.
- **YouTube integration:** random popular videos by category or region, search, and video details. The API key never reaches the browser. An in-memory cache plus per-visitor rate limiting protects the 10,000 units/day quota.
- **Central error handling:** a custom `ApiError` class, an `asyncHandler` wrapper and one error middleware, plus JSON 404s for unknown routes.
- **Deployment-ready:** Render blueprint (`render.yaml`), a health check that reports DB status, `trust proxy` for secure cookies behind Render's proxy.

---

## 🧰 Tech stack

| Layer | Tools |
|---|---|
| Runtime / framework | Node.js 18+, Express 4 (ES modules) |
| Database | MongoDB Atlas, Mongoose 8, aggregation pipelines, `mongoose-aggregate-paginate-v2` |
| Auth & security | JSON Web Tokens, bcrypt password hashing, httpOnly / Secure / SameSite=None cookies, CORS allow-list |
| File uploads | Multer (temp disk storage), then Cloudinary |
| External API | YouTube Data API v3 |
| Dev tooling | nodemon, Prettier, Postman |
| Hosting | Render (API), Netlify (frontend), MongoDB Atlas, Cloudinary |

---

## 🏗️ Architecture

Each request flows through layers with one job each:

```
Request
  → CORS / JSON / cookie parsers           (app.js)
  → Router                                 (routes/*.routes.js)
  → Auth middleware  verifyJWT | optionalJWT
  → Multer           (only upload routes)
  → Controller       (controllers/*.controller.js, wrapped in asyncHandler)
  → Mongoose models / Cloudinary / YouTube
  → ApiResponse  ── or ──  throw ApiError → errorHandler middleware
```

---

## 🗃️ Data model

```mermaid
erDiagram
    USER ||--o{ VIDEO : uploads
    USER ||--o{ COMMENT : writes
    USER ||--o{ TWEET : posts
    USER ||--o{ PLAYLIST : owns
    USER ||--o{ LIKE : gives
    USER ||--o{ SUBSCRIPTION : "subscriber / channel"
    VIDEO ||--o{ COMMENT : has
    VIDEO ||--o{ LIKE : receives
    PLAYLIST }o--o{ VIDEO : contains
    USER }o--o{ VIDEO : "watchHistory"

    USER { string username string email string fullName string avatar string coverImage string password string refreshToken }
    VIDEO { string videoFile string thumbnail string title string description number duration number views bool isPublished }
    COMMENT { string content }
    TWEET { string content }
    PLAYLIST { string name string description }
    LIKE { ObjectId video ObjectId comment ObjectId tweet ObjectId likedBy }
    SUBSCRIPTION { ObjectId subscriber ObjectId channel }
```

- Passwords are hashed with bcrypt in a `pre("save")` hook. The `isPasswordCorrect`, `generateAccessToken` and `generateRefreshToken` methods live on the schema.
- Indexes: a unique `{ subscriber, channel }` index (no duplicate follows) and `{ owner, createdAt }` on videos for fast channel feeds.

---

## 🔐 Authentication flow

```mermaid
sequenceDiagram
    participant F as Frontend (Netlify)
    participant A as API (Render)
    participant D as MongoDB
    F->>A: POST /users/login {email/username, password}
    A->>D: find user, bcrypt.compare
    A-->>F: accessToken + refreshToken (JSON + httpOnly cookies)
    F->>A: GET /videos  (Authorization: Bearer access)
    A-->>F: 200 data
    F->>A: any request with expired access token
    A-->>F: 401
    F->>A: POST /users/refresh-token {refreshToken}
    A->>D: verify stored refresh token, rotate
    A-->>F: new token pair
    F->>A: retry original request ✅
```

---

## 📚 API reference

Base URL: **`/api/v1`**  ·  🔒 needs login  ·  👤 works for guests and personalises if logged in

<details>
<summary><b>Healthcheck</b></summary>

| Method | Route | Description |
|---|---|---|
| GET | `/healthcheck` | Server and DB status |
</details>

<details>
<summary><b>Users</b> <code>/users</code></summary>

| Method | Route | Body / Notes |
|---|---|---|
| POST | `/register` | form-data: `fullName, email, username, password, avatar (file), coverImage (file, optional)` |
| POST | `/login` | `{ username or email, password }` |
| POST | `/refresh-token` | cookie or `{ refreshToken }` |
| POST | `/logout` 🔒 | |
| POST | `/change-password` 🔒 | `{ oldPassword, newPassword }` |
| GET | `/current-user` 🔒 | |
| PATCH | `/update-account` 🔒 | `{ fullName, email }` (alias `/update_account`) |
| PATCH | `/avatar` 🔒 | form-data: `avatar` |
| PATCH | `/cover-image` 🔒 | form-data: `coverImage` |
| GET | `/c/:username` 👤 | channel profile and subscriber counts |
| GET | `/history` 🔒 | watch history, latest first |
| DELETE | `/history` 🔒 | clear history |
| DELETE | `/history/:videoId` 🔒 | remove one video |
</details>

<details>
<summary><b>Videos</b> <code>/videos</code></summary>

| Method | Route | Body / Notes |
|---|---|---|
| GET | `/` 👤 | `page, limit, query, sortBy (createdAt/views/duration/title), sortType, userId`, paginated |
| POST | `/` 🔒 | form-data: `title, description, videoFile, thumbnail` |
| GET | `/:videoId` 👤 | video, owner and likes; counts a view and adds to history |
| PATCH | `/:videoId` 🔒 owner | form-data: `title?, description?, thumbnail?` |
| DELETE | `/:videoId` 🔒 owner | cascades to comments, likes, playlists and Cloudinary files |
| PATCH | `/toggle/publish/:videoId` 🔒 owner | publish or hide |
</details>

<details>
<summary><b>Comments</b> <code>/comments</code></summary>

| Method | Route | Body / Notes |
|---|---|---|
| GET | `/:videoId` 👤 | `page, limit`, paginated |
| POST | `/:videoId` 🔒 | `{ content }` |
| PATCH | `/c/:commentId` 🔒 owner | `{ content }` |
| DELETE | `/c/:commentId` 🔒 | comment owner or video owner |
</details>

<details>
<summary><b>Likes</b> <code>/likes</code> 🔒</summary>

| Method | Route | Notes |
|---|---|---|
| POST | `/toggle/v/:videoId` | returns `{ isLiked, likesCount }` |
| POST | `/toggle/c/:commentId` | |
| POST | `/toggle/t/:tweetId` | |
| GET | `/videos` | videos liked by the current user |
</details>

<details>
<summary><b>Tweets (posts)</b> <code>/tweets</code></summary>

| Method | Route | Body / Notes |
|---|---|---|
| POST | `/` 🔒 | `{ content }` |
| GET | `/user/:userId` 👤 | |
| PATCH | `/:tweetId` 🔒 owner | `{ content }` |
| DELETE | `/:tweetId` 🔒 owner | |
</details>

<details>
<summary><b>Subscriptions</b> <code>/subscriptions</code> 🔒</summary>

| Method | Route | Notes |
|---|---|---|
| POST | `/c/:channelId` | toggle; returns `{ isSubscribed, subscribersCount }` |
| GET | `/c/:channelId` | a channel's subscribers |
| GET | `/u/:subscriberId` | channels a user follows, with their latest video |
</details>

<details>
<summary><b>Playlists</b> <code>/playlist</code></summary>

| Method | Route | Body / Notes |
|---|---|---|
| POST | `/` 🔒 | `{ name, description? }` |
| GET | `/user/:userId` 👤 | with `totalVideos` and `thumbnail` |
| GET | `/:playlistId` 👤 | playlist with its videos |
| PATCH | `/:playlistId` 🔒 owner | `{ name?, description? }` |
| DELETE | `/:playlistId` 🔒 owner | |
| PATCH | `/add/:videoId/:playlistId` 🔒 owner | |
| PATCH | `/remove/:videoId/:playlistId` 🔒 owner | |
</details>

<details>
<summary><b>Dashboard</b> <code>/dashboard</code> 🔒</summary>

| Method | Route | Notes |
|---|---|---|
| GET | `/stats` | totalVideos, publishedVideos, totalViews, totalSubscribers, totalLikes, totalTweets |
| GET | `/videos` | all own videos (including hidden) with like and comment counts |
</details>

<details>
<summary><b>YouTube</b> <code>/youtube</code> (public, key stays on the server)</summary>

| Method | Route | Notes |
|---|---|---|
| GET | `/categories` | categories for filtering |
| GET | `/random` | `count` (max 24), `category`, `region`; pool cached for 1 hour |
| GET | `/search` | `q`, `pageToken`; cached 30 min, max 30 new searches per visitor per hour |
| GET | `/videos/:id` | one video with views, likes and duration |

Without `YOUTUBE_API_KEY` these routes return **503**, and the rest of the app keeps working.
</details>

---

## 🚀 Run locally

**Prerequisites:** Node.js 18+, a MongoDB connection string (Atlas free tier works), a Cloudinary account, and optionally a YouTube Data API v3 key.

```bash
git clone https://github.com/mayank-kumar03/My-Youtube.git
cd My-Youtube
npm install
# create .env (see the next section)
npm run dev        # → http://localhost:8000/api/v1/healthcheck
```

Then run the frontend so you have a UI:

```bash
git clone https://github.com/mayank-kumar03/Video-Wall.git
cd Video-Wall
npm install
echo "VITE_API_URL=http://localhost:8000/api/v1" > .env
npm run dev        # → http://localhost:5173  (already allowed by CORS)
```

---

## 🔑 Environment variables

Create a `.env` in the project root. **Never commit it** (it's already in `.gitignore`).

| Variable | Example | Purpose |
|---|---|---|
| `PORT` | `8000` | Local port (Render sets its own) |
| `MONGODB_URI` | `mongodb+srv://user:pass@cluster.mongodb.net` | Database connection |
| `CORS_ORIGIN` | `https://mk-video-wall.netlify.app` | Extra allowed frontends, comma-separated |
| `ACCESS_TOKEN_SECRET` | long random string | Signs access tokens |
| `ACCESS_TOKEN_EXPIRY` | `1d` | |
| `REFRESH_TOKEN_SECRET` | long random string | Signs refresh tokens |
| `REFRESH_TOKEN_EXPIRY` | `10d` | |
| `CLOUDINARY_CLOUD_NAME` | | Media storage |
| `CLOUDINARY_API_KEY` | | |
| `CLOUDINARY_API_SECRET` | | |
| `YOUTUBE_API_KEY` | | Optional; turns on the YouTube routes |
| `YOUTUBE_REGION` | `IN` | Default region for random videos |

---

## ☁️ Deployment (Render)

1. Push to GitHub.
2. Render → **New → Blueprint** → pick this repo. It uses [`render.yaml`](./render.yaml): build `npm install`, start `npm start`, health check `/api/v1/healthcheck`, auto-deploy on every push to `main`.
3. In **Environment**, fill in the variables marked `sync: false`: `MONGODB_URI`, `CORS_ORIGIN`, Cloudinary keys, `YOUTUBE_API_KEY`. Token secrets are generated automatically.
4. MongoDB Atlas → **Network Access** → allow `0.0.0.0/0` (Render's IPs change).
5. Put the Render URL plus `/api/v1` into the frontend's `VITE_API_URL` on Netlify and redeploy the frontend.

> ℹ️ Render's free tier sleeps after inactivity, so the first request can take 30–60 s.

---

## 🩺 Troubleshooting

| Symptom in browser console | Cause | Fix |
|---|---|---|
| `blocked by CORS policy` + **403** | Frontend origin not on the allow-list (e.g. a `<hash>--site.netlify.app` deploy URL) | Use the main Netlify URL, or add the origin to `CORS_ORIGIN` |
| **404** on `/users/...` | Frontend base URL is missing `/api/v1` | Set `VITE_API_URL=https://videos-wall.onrender.com/api/v1` and redeploy the frontend |
| **503** on `/youtube/*` | `YOUTUBE_API_KEY` not set on Render, or daily quota used up | Add the key in Render → Environment, or wait for the quota reset |
| **502** on `/youtube/*` | YouTube rejected the key | Enable YouTube Data API v3; don't restrict the key to HTTP referrers |
| Always **401** after login | Cross-site cookie blocked | Bearer header is already used; check that the frontend sends `Authorization` |

---

## 📁 Project structure

```
src/
├── index.js            # loads env, connects DB, starts server
├── app.js              # express app, CORS, parsers, routes, error handler
├── constant.js         # DB name
├── config/env.js
├── db/                 # MongoDB connection
├── models/             # user, video, comment, like, playlist, subscription, tweet
├── controllers/        # one per resource (+ youtube, healthcheck, dashboard)
├── routes/             # one per resource
├── middlewares/        # auth (verifyJWT, optionalJWT), multer, error handler
└── utils/              # ApiError, ApiResponse, asyncHandler, cloudinary, validateId, cookieOptions
render.yaml             # Render blueprint
Video-Wall-API.postman_collection.json
```

---

## 👤 Author

**Mayank Kumar** · [GitHub @mayank-kumar03](https://github.com/mayank-kumar03)

If you found this project useful, consider giving both repos a ⭐.
