
# Video Wall Application Backend 
#Frontend link that consume these api https://mk-video-wall.netlify.app/

## Overview

Backend for **Video Wall**, a YouTube-like video platform. Users can register, log in, upload and watch videos, like, comment, subscribe to channels, build playlists, post tweets (community posts) and see a channel dashboard.

Built with Node.js, Express, MongoDB (Mongoose), JWT auth (access + refresh tokens in httpOnly cookies or `Authorization: Bearer`), Multer and Cloudinary.

- [Models link](https://app.eraser.io/workspace/YtPqZ1VogxGy1jzIDkzj)
- Frontend: https://mk-video-wall.netlify.app

## Run locally

```bash
npm install
cp .env.sample .env   # fill in values
npm run dev           # http://localhost:8000/api/v1/healthcheck
```

## Deploy on Render (auto-sync with GitHub)

1. Push this repo to GitHub.
2. Render → **New → Blueprint** → choose the repo (uses `render.yaml`)
   *or* **New → Web Service** → Build: `npm install`, Start: `npm start`, Health check: `/api/v1/healthcheck`.
3. Add env vars from `.env.sample` (MONGODB_URI, Cloudinary keys, token secrets/expiry, CORS_ORIGIN).
4. In MongoDB Atlas → Network Access, allow `0.0.0.0/0` (Render IPs change).
5. Every `git push` to `main` redeploys automatically.

## Response format

Success: `{ statusCode, data, message, success: true }`
Error:   `{ statusCode, data: null, message, success: false, errors }`

🔒 = needs login. 👤 = works for guests, but uses login if present (e.g. `isLiked`, `isSubscribed`).

## API — base `/api/v1`

### Healthcheck
| Method | Route | Description |
|---|---|---|
| GET | `/healthcheck` | Server + DB status |

### Users `/users`
| Method | Route | Body / Notes |
|---|---|---|
| POST | `/register` | form-data: `fullName, email, username, password, avatar (file), coverImage (file, optional)` |
| POST | `/login` | `{ username or email, password }` |
| POST | `/refresh-token` | cookie or `{ refreshToken }` |
| POST | `/logout` 🔒 | |
| POST | `/change-password` 🔒 | `{ oldPassword, newPassword }` |
| GET | `/current-user` 🔒 | returns `{ user_id: <user>, flag: true }` |
| PATCH | `/update_account` (or `/update-account`) 🔒 | `{ fullName, email }` |
| PATCH | `/avatar` 🔒 | form-data: `avatar` |
| PATCH | `/cover-image` 🔒 | form-data: `coverImage` |
| GET | `/c/:username` 👤 | channel profile + subscriber counts |
| GET | `/history` 🔒 | watch history (latest first) |
| DELETE | `/history` 🔒 | clear history |
| DELETE | `/history/:videoId` 🔒 | remove one video from history |

### Videos `/videos`
| Method | Route | Body / Notes |
|---|---|---|
| GET | `/` 👤 | query: `page, limit, query (search), sortBy (createdAt/views/duration/title), sortType (asc/desc), userId` — paginated |
| POST | `/` 🔒 | form-data: `title, description, videoFile (file), thumbnail (file)` |
| GET | `/:videoId` 👤 | video + owner + likes; counts a view, adds to history |
| PATCH | `/:videoId` 🔒 owner | form-data: `title?, description?, thumbnail?` |
| DELETE | `/:videoId` 🔒 owner | also deletes its comments, likes, playlist entries, cloud files |
| PATCH | `/toggle/publish/:videoId` 🔒 owner | publish / unpublish |

### Comments `/comments`
| Method | Route | Body / Notes |
|---|---|---|
| GET | `/:videoId` 👤 | query: `page, limit` — paginated |
| POST | `/:videoId` 🔒 | `{ content }` |
| PATCH | `/c/:commentId` 🔒 owner | `{ content }` |
| DELETE | `/c/:commentId` 🔒 | comment owner or video owner |

### Likes `/likes` 🔒
| Method | Route | Notes |
|---|---|---|
| POST | `/toggle/v/:videoId` | returns `{ isLiked, likesCount }` |
| POST | `/toggle/c/:commentId` | |
| POST | `/toggle/t/:tweetId` | |
| GET | `/videos` | videos liked by current user |

### Tweets `/tweets`
| Method | Route | Body / Notes |
|---|---|---|
| POST | `/` 🔒 | `{ content }` |
| GET | `/user/:userId` 👤 | |
| PATCH | `/:tweetId` 🔒 owner | `{ content }` |
| DELETE | `/:tweetId` 🔒 owner | |

### Subscriptions `/subscriptions` 🔒
| Method | Route | Notes |
|---|---|---|
| POST | `/c/:channelId` | subscribe / unsubscribe, returns `{ isSubscribed, subscribersCount }` |
| GET | `/c/:channelId` | subscribers of a channel |
| GET | `/u/:subscriberId` | channels a user has subscribed to (with latest video) |

### Playlists `/playlist`
| Method | Route | Body / Notes |
|---|---|---|
| POST | `/` 🔒 | `{ name, description? }` |
| GET | `/user/:userId` 👤 | user's playlists with `totalVideos`, `thumbnail` |
| GET | `/:playlistId` 👤 | playlist with videos |
| PATCH | `/:playlistId` 🔒 owner | `{ name?, description? }` |
| DELETE | `/:playlistId` 🔒 owner | |
| PATCH | `/add/:videoId/:playlistId` 🔒 owner | |
| PATCH | `/remove/:videoId/:playlistId` 🔒 owner | |

### Dashboard `/dashboard` 🔒
| Method | Route | Notes |
|---|---|---|
| GET | `/stats` | totalVideos, publishedVideos, totalViews, totalSubscribers, totalLikes, totalTweets |
| GET | `/videos` | all own videos (incl. unpublished) with likes/comments count |

### YouTube `/youtube` (public, key stays on the server)
| Method | Route | Notes |
|---|---|---|
| GET | `/categories` | categories used for filtering |
| GET | `/random` | query: `count` (max 24), `category`, `region` — random popular videos, pool cached 1 hour |
| GET | `/search` | query: `q`, `pageToken` — cached 30 min, max 30 new searches per visitor per hour |
| GET | `/videos/:id` | one video with views, likes, duration |

Needs `YOUTUBE_API_KEY` (Google Cloud → enable **YouTube Data API v3** → Credentials → API key). Without it these routes answer 503 and the rest of the app works normally.

## Project structure

```
src/
  app.js, index.js, constant.js
  db/            MongoDB connection
  models/        user, video, subscription, comment, like, playlist, tweet
  controllers/   one per resource
  routes/        one per resource
  middlewares/   auth (verifyJWT, optionalJWT), multer, error handler
  utils/         ApiError, ApiResponse, asyncHandler, cloudinary, validateId, cookieOptions
```
