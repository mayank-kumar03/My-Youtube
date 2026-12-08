import mongoose from "mongoose";
import { User } from "../models/user.model.js";
import { Subscription } from "../models/subscription.model.js";
import { ApiError } from "../utils/ApiError.js";
import { ApiResponse } from "../utils/ApiResponse.js";
import { asyncHandler } from "../utils/asyncHandler.js";
import { validateId } from "../utils/validateId.js";

// POST /subscriptions/c/:channelId   -> subscribe / unsubscribe
const toggleSubscription = asyncHandler(async (req, res) => {
  const { channelId } = req.params;
  validateId(channelId, "channelId");

  if (channelId.toString() === req.user._id.toString()) {
    throw new ApiError(400, "You cannot subscribe to your own channel");
  }

  const channel = await User.findById(channelId).select("_id");
  if (!channel) {
    throw new ApiError(404, "Channel not found");
  }

  const existing = await Subscription.findOne({
    subscriber: req.user._id,
    channel: channelId,
  });

  if (existing) {
    await Subscription.findByIdAndDelete(existing._id);
  } else {
    await Subscription.create({ subscriber: req.user._id, channel: channelId });
  }

  const subscribersCount = await Subscription.countDocuments({
    channel: channelId,
  });

  return res
    .status(200)
    .json(
      new ApiResponse(
        200,
        { isSubscribed: !existing, subscribersCount },
        existing ? "Unsubscribed successfully" : "Subscribed successfully"
      )
    );
});

// GET /subscriptions/c/:channelId  -> list of subscribers of a channel
const getUserChannelSubscribers = asyncHandler(async (req, res) => {
  const { channelId } = req.params;
  validateId(channelId, "channelId");

  const currentUserId = req.user?._id || null;

  const subscribers = await Subscription.aggregate([
    { $match: { channel: new mongoose.Types.ObjectId(channelId) } },
    { $sort: { createdAt: -1 } },
    {
      $lookup: {
        from: "users",
        localField: "subscriber",
        foreignField: "_id",
        as: "subscriber",
        pipeline: [
          {
            $lookup: {
              from: "subscriptions",
              localField: "_id",
              foreignField: "channel",
              as: "subscribersOfSubscriber",
            },
          },
          {
            $addFields: {
              subscribersCount: { $size: "$subscribersOfSubscriber" },
              // does the logged-in user follow this subscriber back?
              isSubscribed: {
                $in: [currentUserId, "$subscribersOfSubscriber.subscriber"],
              },
            },
          },
          {
            $project: {
              username: 1,
              fullName: 1,
              avatar: 1,
              subscribersCount: 1,
              isSubscribed: 1,
            },
          },
        ],
      },
    },
    { $unwind: "$subscriber" },
    {
      $project: {
        _id: 0,
        subscriber: 1,
        subscribedAt: "$createdAt",
      },
    },
  ]);

  return res
    .status(200)
    .json(
      new ApiResponse(200, subscribers, "Subscribers fetched successfully")
    );
});

// GET /subscriptions/u/:subscriberId  -> channels a user has subscribed to
const getSubscribedChannels = asyncHandler(async (req, res) => {
  const { subscriberId } = req.params;
  validateId(subscriberId, "subscriberId");

  const channels = await Subscription.aggregate([
    { $match: { subscriber: new mongoose.Types.ObjectId(subscriberId) } },
    { $sort: { createdAt: -1 } },
    {
      $lookup: {
        from: "users",
        localField: "channel",
        foreignField: "_id",
        as: "channel",
        pipeline: [
          {
            $lookup: {
              from: "subscriptions",
              localField: "_id",
              foreignField: "channel",
              as: "subscribers",
            },
          },
          {
            $lookup: {
              from: "videos",
              localField: "_id",
              foreignField: "owner",
              as: "latestVideo",
              pipeline: [
                { $match: { isPublished: true } },
                { $sort: { createdAt: -1 } },
                { $limit: 1 },
                {
                  $project: {
                    title: 1,
                    thumbnail: 1,
                    videoFile: 1,
                    duration: 1,
                    views: 1,
                    createdAt: 1,
                  },
                },
              ],
            },
          },
          {
            $addFields: {
              subscribersCount: { $size: "$subscribers" },
              latestVideo: { $first: "$latestVideo" },
            },
          },
          {
            $project: {
              username: 1,
              fullName: 1,
              avatar: 1,
              subscribersCount: 1,
              latestVideo: 1,
            },
          },
        ],
      },
    },
    { $unwind: "$channel" },
    {
      $project: {
        _id: 0,
        channel: 1,
        subscribedAt: "$createdAt",
      },
    },
  ]);

  return res
    .status(200)
    .json(
      new ApiResponse(200, channels, "Subscribed channels fetched successfully")
    );
});

export { toggleSubscription, getUserChannelSubscribers, getSubscribedChannels };
