import mongoose from "mongoose";
import { ApiResponse } from "../utils/ApiResponse.js";
import { asyncHandler } from "../utils/asyncHandler.js";

// GET /healthcheck -> used by Render health check & to wake the server
const healthcheck = asyncHandler(async (req, res) => {
  const dbStates = ["disconnected", "connected", "connecting", "disconnecting"];
  return res.status(200).json(
    new ApiResponse(
      200,
      {
        status: "OK",
        uptime: process.uptime(),
        database: dbStates[mongoose.connection.readyState] || "unknown",
        youtube: Boolean(process.env.YOUTUBE_API_KEY),
        timestamp: new Date().toISOString(),
      },
      "Server is healthy"
    )
  );
});

export { healthcheck };
