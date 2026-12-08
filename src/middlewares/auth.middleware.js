import { ApiError } from "../utils/ApiError.js";
import { asyncHandler } from "../utils/asyncHandler.js";
import jwt from "jsonwebtoken";
import { User } from "../models/user.model.js";

const getToken = (req) =>
  req.cookies?.accessToken ||
  req.header("Authorization")?.replace("Bearer ", "");

// route needs a logged-in user
export const verifyJWT = asyncHandler(async (req, _, next) => {
  try {
    const token = getToken(req);

    if (!token) {
      throw new ApiError(401, "token not found ");
    }

    const decodedToken = jwt.verify(token, process.env.ACCESS_TOKEN_SECRET);

    const user = await User.findById(decodedToken?._id).select(
      "-password -refreshToken"
    );

    if (!user) {
      throw new ApiError(401, "Invalid Access Token");
    }

    req.user = user;
    next();
  } catch (error) {
    throw new ApiError(401, error?.message || "Invalid access token");
  }
});

// route works for guests too, but knows the user if a valid token is sent
// (used for browsing videos / comments without login)
export const optionalJWT = asyncHandler(async (req, _, next) => {
  const token = getToken(req);
  if (!token) return next();
  try {
    const decodedToken = jwt.verify(token, process.env.ACCESS_TOKEN_SECRET);
    const user = await User.findById(decodedToken?._id).select(
      "-password -refreshToken"
    );
    if (user) req.user = user;
  } catch (error) {
    // invalid / expired token -> continue as guest
  }
  next();
});
