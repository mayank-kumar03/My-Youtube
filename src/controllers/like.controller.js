import mongoose from "mongoose";
import { Like } from "../models/like.model.js";
import { Video } from "../models/video.model.js";
import { Comment } from "../models/comment.model.js";
import { Tweet } from "../models/tweet.model.js";
import { ApiError } from "../utils/ApiError.js";
import { ApiResponse } from "../utils/ApiResponse.js";
import { asyncHandler } from "../utils/asyncHandler.js";
import { validateId } from "../utils/validateId.js";

// shared toggle logic for video / comment / tweet
const toggleLike = async (field, id, Model, userId) => {
  validateId(id, `${field}Id`);

  const exists = await Model.findById(id).select("_id");
  if (!exists) {
    throw new ApiError(404, `${field} not found`);
  }

  const existingLike = await Like.findOne({ [field]: id, likedBy: userId });

  if (existingLike) {
    await Like.findByIdAndDelete(existingLike._id);
  } else {
    await Like.create({ [field]: id, likedBy: userId });
  }

  const likesCount = await Like.countDocuments({ [field]: id });
  return { isLiked: !existingLike, likesCount };
};

// POST /likes/toggle/v/:videoId
const toggleVideoLike = asyncHandler(async (req, res) => {
  const { videoId } = req.params;
  const data = await toggleLike("video", videoId, Video, req.user._id);
  return res
    .status(200)
    .json(
      new ApiResponse(200, data, data.isLiked ? "Video liked" : "Video unliked")
    );
});

// POST /likes/toggle/c/:commentId
const toggleCommentLike = asyncHandler(async (req, res) => {
  const { commentId } = req.params;
  const data = await toggleLike("comment", commentId, Comment, req.user._id);
  return res
    .status(200)
    .json(
      new ApiResponse(
        200,
        data,
        data.isLiked ? "Comment liked" : "Comment unliked"
      )
    );
});

// POST /likes/toggle/t/:tweetId
const toggleTweetLike = asyncHandler(async (req, res) => {
  const { tweetId } = req.params;
  const data = await toggleLike("tweet", tweetId, Tweet, req.user._id);
  return res
    .status(200)
    .json(
      new ApiResponse(200, data, data.isLiked ? "Tweet liked" : "Tweet unliked")
    );
});

// GET /likes/videos
const getLikedVideos = asyncHandler(async (req, res) => {
  const likedVideos = await Like.aggregate([
    {
      $match: {
        likedBy: new mongoose.Types.ObjectId(req.user._id),
        video: { $exists: true, $ne: null },
      },
    },
    { $sort: { createdAt: -1 } },
    {
      $lookup: {
        from: "videos",
        localField: "video",
        foreignField: "_id",
        as: "video",
        pipeline: [
          { $match: { isPublished: true } },
          {
            $lookup: {
              from: "users",
              localField: "owner",
              foreignField: "_id",
              as: "owner",
              pipeline: [{ $project: { username: 1, fullName: 1, avatar: 1 } }],
            },
          },
          { $addFields: { owner: { $first: "$owner" } } },
        ],
      },
    },
    { $unwind: "$video" },
    {
      $replaceRoot: {
        newRoot: { $mergeObjects: ["$video", { likedAt: "$createdAt" }] },
      },
    },
  ]);

  return res
    .status(200)
    .json(
      new ApiResponse(200, likedVideos, "Liked videos fetched successfully")
    );
});

export { toggleVideoLike, toggleCommentLike, toggleTweetLike, getLikedVideos };
