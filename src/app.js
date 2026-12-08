import express from "express";
import cors from "cors";
import cookieParser from "cookie-parser";
import { ApiResponse } from "./utils/ApiResponse.js";
import { ApiError } from "./utils/ApiError.js";
import { errorHandler } from "./middlewares/error.middleware.js";

const app = express();

// Render sits behind a proxy -> needed for secure cookies / correct req.ip
app.set("trust proxy", 1);

// allowed frontends: defaults + comma separated list from CORS_ORIGIN env
const defaultOrigins = [
  "http://localhost:5173",
  "https://mk-video-wall.netlify.app",
];
const envOrigins = (process.env.CORS_ORIGIN || "")
  .split(",")
  .map((o) => o.trim())
  .filter((o) => o && o !== "*");
const allowedOrigins = [...new Set([...defaultOrigins, ...envOrigins])];

app.use(
  cors({
    origin: (origin, callback) => {
      // allow tools like Postman / curl (no origin) and listed frontends
      if (!origin || allowedOrigins.includes(origin)) {
        return callback(null, true);
      }
      return callback(
        new ApiError(403, `Origin ${origin} not allowed by CORS`)
      );
    },
    credentials: true,
  })
);

// user also enter json file data so we can set limit otherwise server crash
app.use(express.json({ limit: "16kb" }));
app.use(express.urlencoded({ extended: true, limit: "16kb" }));
app.use(express.static("public"));
app.use(cookieParser());

// routes import
import healthcheckRouter from "./routes/healthcheck.routes.js";
import userRouter from "./routes/user.routes.js";
import videoRouter from "./routes/video.routes.js";
import commentRouter from "./routes/comment.routes.js";
import likeRouter from "./routes/like.routes.js";
import tweetRouter from "./routes/tweet.routes.js";
import subscriptionRouter from "./routes/subscription.routes.js";
import playlistRouter from "./routes/playlist.routes.js";
import dashboardRouter from "./routes/dashboard.routes.js";
import youtubeRouter from "./routes/youtube.routes.js";

// root route so opening the Render URL shows something useful
app.get("/", (req, res) => {
  res
    .status(200)
    .json(
      new ApiResponse(
        200,
        { docs: "/api/v1/healthcheck" },
        "Video Wall API is running"
      )
    );
});

//routes declaration
app.use("/api/v1/healthcheck", healthcheckRouter);
app.use("/api/v1/users", userRouter);
app.use("/api/v1/videos", videoRouter);
app.use("/api/v1/comments", commentRouter);
app.use("/api/v1/likes", likeRouter);
app.use("/api/v1/tweets", tweetRouter);
app.use("/api/v1/subscriptions", subscriptionRouter);
app.use("/api/v1/playlist", playlistRouter);
app.use("/api/v1/dashboard", dashboardRouter);
app.use("/api/v1/youtube", youtubeRouter);

//http://localhost:8000/api/v1/users/register

// unknown route -> 404 json
app.use((req, res, next) => {
  next(new ApiError(404, `Route not found: ${req.method} ${req.originalUrl}`));
});

// central error handler (must be last)
app.use(errorHandler);

export { app };
