import mongoose from "mongoose";
import { Video } from "../models/video.model.js";
import { Subscription } from "../models/subscription.model.js";
import { Like } from "../models/like.model.js";
import { Tweet } from "../models/tweet.model.js";
import { ApiResponse } from "../utils/ApiResponse.js";
import { asyncHandler } from "../utils/asyncHandler.js";

// GET /dashboard/stats -> numbers for the logged-in user's channel
const getChannelStats = asyncHandler(async (req, res) => {
  const userId = new mongoose.Types.ObjectId(req.user._id);

  const [videoStats, totalSubscribers, totalTweets, likeStats] =
    await Promise.all([
      Video.aggregate([
        { $match: { owner: userId } },
        {
          $group: {
            _id: null,
            totalVideos: { $sum: 1 },
            totalViews: { $sum: "$views" },
            publishedVideos: { $sum: { $cond: ["$isPublished", 1, 0] } },
          },
        },
      ]),
      Subscription.countDocuments({ channel: userId }),
      Tweet.countDocuments({ owner: userId }),
      Video.aggregate([
        { $match: { owner: userId } },
        {
          $lookup: {
            from: "likes",
            localField: "_id",
            foreignField: "video",
            as: "likes",
          },
        },
        { $group: { _id: null, totalLikes: { $sum: { $size: "$likes" } } } },
      ]),
    ]);

  const stats = {
    totalVideos: videoStats[0]?.totalVideos || 0,
    publishedVideos: videoStats[0]?.publishedVideos || 0,
    totalViews: videoStats[0]?.totalViews || 0,
    totalSubscribers,
    totalLikes: likeStats[0]?.totalLikes || 0,
    totalTweets,
  };

  return res
    .status(200)
    .json(new ApiResponse(200, stats, "Channel stats fetched successfully"));
});

// GET /dashboard/videos -> all videos of the logged-in user (incl. unpublished)
const getChannelVideos = asyncHandler(async (req, res) => {
  const userId = new mongoose.Types.ObjectId(req.user._id);

  const videos = await Video.aggregate([
    { $match: { owner: userId } },
    { $sort: { createdAt: -1 } },
    {
      $lookup: {
        from: "likes",
        localField: "_id",
        foreignField: "video",
        as: "likes",
      },
    },
    {
      $lookup: {
        from: "comments",
        localField: "_id",
        foreignField: "video",
        as: "comments",
      },
    },
    {
      $addFields: {
        likesCount: { $size: "$likes" },
        commentsCount: { $size: "$comments" },
      },
    },
    { $project: { likes: 0, comments: 0 } },
  ]);

  return res
    .status(200)
    .json(new ApiResponse(200, videos, "Channel videos fetched successfully"));
});

export { getChannelStats, getChannelVideos };
