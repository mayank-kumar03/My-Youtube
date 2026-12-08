import mongoose from "mongoose";
import { Video } from "../models/video.model.js";
import { User } from "../models/user.model.js";
import { Like } from "../models/like.model.js";
import { Comment } from "../models/comment.model.js";
import { Playlist } from "../models/playlist.model.js";
import { ApiError } from "../utils/ApiError.js";
import { ApiResponse } from "../utils/ApiResponse.js";
import { asyncHandler } from "../utils/asyncHandler.js";
import { validateId } from "../utils/validateId.js";
import {
  uploadOnCloudinary,
  deleteFromCloudinary,
  removeLocalFile,
} from "../utils/cloudinary.js";

const escapeRegex = (text) => text.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

// small owner info attached to every video
const ownerLookup = [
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
];

// GET /videos?page=1&limit=10&query=abc&sortBy=createdAt&sortType=desc&userId=...
const getAllVideos = asyncHandler(async (req, res) => {
  const {
    page = 1,
    limit = 10,
    query,
    sortBy = "createdAt",
    sortType = "desc",
    userId,
  } = req.query;

  const match = {};

  if (userId) {
    validateId(userId, "userId");
    match.owner = new mongoose.Types.ObjectId(userId);
  }

  // owners can see their own unpublished videos, everybody else only published
  const isOwnChannel =
    userId && req.user && req.user._id.toString() === userId.toString();
  if (!isOwnChannel) match.isPublished = true;

  if (query?.trim()) {
    const regex = new RegExp(escapeRegex(query.trim()), "i");
    match.$or = [{ title: regex }, { description: regex }];
  }

  const allowedSort = ["createdAt", "views", "duration", "title"];
  const sortField = allowedSort.includes(sortBy) ? sortBy : "createdAt";
  const sortOrder = sortType === "asc" ? 1 : -1;

  const aggregate = Video.aggregate([
    { $match: match },
    { $sort: { [sortField]: sortOrder, _id: -1 } },
    ...ownerLookup,
  ]);

  const videos = await Video.aggregatePaginate(aggregate, {
    page: Math.max(parseInt(page) || 1, 1),
    limit: Math.min(Math.max(parseInt(limit) || 10, 1), 50),
  });

  return res
    .status(200)
    .json(new ApiResponse(200, videos, "Videos fetched successfully"));
});

// POST /videos  (form-data: title, description, videoFile, thumbnail)
const publishAVideo = asyncHandler(async (req, res) => {
  const { title, description } = req.body;
  const videoLocalPath = req.files?.videoFile?.[0]?.path;
  const thumbnailLocalPath = req.files?.thumbnail?.[0]?.path;

  if (
    !title?.trim() ||
    !description?.trim() ||
    !videoLocalPath ||
    !thumbnailLocalPath
  ) {
    removeLocalFile(videoLocalPath);
    removeLocalFile(thumbnailLocalPath);
    throw new ApiError(
      400,
      "title, description, videoFile and thumbnail are required"
    );
  }

  const videoFile = await uploadOnCloudinary(videoLocalPath);
  if (!videoFile) {
    removeLocalFile(thumbnailLocalPath);
    throw new ApiError(500, "Error while uploading video file");
  }

  const thumbnail = await uploadOnCloudinary(thumbnailLocalPath);
  if (!thumbnail) {
    await deleteFromCloudinary(videoFile.secure_url, "video");
    throw new ApiError(500, "Error while uploading thumbnail");
  }

  const video = await Video.create({
    title: title.trim(),
    description: description.trim(),
    videoFile: videoFile.secure_url || videoFile.url,
    thumbnail: thumbnail.secure_url || thumbnail.url,
    duration: videoFile.duration || 0,
    owner: req.user._id,
    isPublished: true,
  });

  return res
    .status(201)
    .json(new ApiResponse(201, video, "Video published successfully"));
});

// GET /videos/:videoId
const getVideoById = asyncHandler(async (req, res) => {
  const { videoId } = req.params;
  validateId(videoId, "videoId");

  const userId = req.user?._id || null;

  const video = await Video.aggregate([
    { $match: { _id: new mongoose.Types.ObjectId(videoId) } },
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
        from: "users",
        localField: "owner",
        foreignField: "_id",
        as: "owner",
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
            $addFields: {
              subscribersCount: { $size: "$subscribers" },
              isSubscribed: {
                $in: [userId, "$subscribers.subscriber"],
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
    {
      $addFields: {
        owner: { $first: "$owner" },
        likesCount: { $size: "$likes" },
        isLiked: { $in: [userId, "$likes.likedBy"] },
      },
    },
    { $project: { likes: 0 } },
  ]);

  if (!video?.length) {
    throw new ApiError(404, "Video not found");
  }

  const result = video[0];
  const isOwner = userId && result.owner?._id?.toString() === userId.toString();
  if (!result.isPublished && !isOwner) {
    throw new ApiError(404, "Video not found");
  }

  // count the view
  await Video.updateOne({ _id: videoId }, { $inc: { views: 1 } });
  result.views += 1;

  // add to watch history (latest first, no duplicates, keep last 100)
  if (userId) {
    await User.updateOne(
      { _id: userId },
      { $pull: { watchHistory: result._id } }
    );
    await User.updateOne(
      { _id: userId },
      {
        $push: {
          watchHistory: { $each: [result._id], $position: 0, $slice: 100 },
        },
      }
    );
  }

  return res
    .status(200)
    .json(new ApiResponse(200, result, "Video fetched successfully"));
});

// PATCH /videos/:videoId  (form-data: title?, description?, thumbnail?)
const updateVideo = asyncHandler(async (req, res) => {
  const { videoId } = req.params;
  const { title, description } = req.body;
  const thumbnailLocalPath = req.file?.path;

  try {
    validateId(videoId, "videoId");
    if (!title?.trim() && !description?.trim() && !thumbnailLocalPath) {
      throw new ApiError(400, "Nothing to update");
    }
  } catch (error) {
    removeLocalFile(thumbnailLocalPath);
    throw error;
  }

  const video = await Video.findById(videoId);
  if (!video) {
    removeLocalFile(thumbnailLocalPath);
    throw new ApiError(404, "Video not found");
  }
  if (video.owner.toString() !== req.user._id.toString()) {
    removeLocalFile(thumbnailLocalPath);
    throw new ApiError(403, "You are not allowed to edit this video");
  }

  if (title?.trim()) video.title = title.trim();
  if (description?.trim()) video.description = description.trim();

  if (thumbnailLocalPath) {
    const thumbnail = await uploadOnCloudinary(thumbnailLocalPath);
    if (!thumbnail) {
      throw new ApiError(500, "Error while uploading thumbnail");
    }
    const oldThumbnail = video.thumbnail;
    video.thumbnail = thumbnail.secure_url || thumbnail.url;
    await deleteFromCloudinary(oldThumbnail, "image");
  }

  await video.save();

  return res
    .status(200)
    .json(new ApiResponse(200, video, "Video updated successfully"));
});

// DELETE /videos/:videoId
const deleteVideo = asyncHandler(async (req, res) => {
  const { videoId } = req.params;
  validateId(videoId, "videoId");

  const video = await Video.findById(videoId);
  if (!video) {
    throw new ApiError(404, "Video not found");
  }
  if (video.owner.toString() !== req.user._id.toString()) {
    throw new ApiError(403, "You are not allowed to delete this video");
  }

  await Video.findByIdAndDelete(videoId);

  // clean everything that belongs to this video
  const comments = await Comment.find({ video: videoId }).select("_id");
  const commentIds = comments.map((c) => c._id);
  await Promise.all([
    Like.deleteMany({
      $or: [{ video: videoId }, { comment: { $in: commentIds } }],
    }),
    Comment.deleteMany({ video: videoId }),
    Playlist.updateMany({ videos: videoId }, { $pull: { videos: videoId } }),
    User.updateMany(
      { watchHistory: videoId },
      { $pull: { watchHistory: videoId } }
    ),
    deleteFromCloudinary(video.videoFile, "video"),
    deleteFromCloudinary(video.thumbnail, "image"),
  ]);

  return res
    .status(200)
    .json(new ApiResponse(200, { videoId }, "Video deleted successfully"));
});

// PATCH /videos/toggle/publish/:videoId
const togglePublishStatus = asyncHandler(async (req, res) => {
  const { videoId } = req.params;
  validateId(videoId, "videoId");

  const video = await Video.findById(videoId);
  if (!video) {
    throw new ApiError(404, "Video not found");
  }
  if (video.owner.toString() !== req.user._id.toString()) {
    throw new ApiError(403, "You are not allowed to change this video");
  }

  video.isPublished = !video.isPublished;
  await video.save();

  return res
    .status(200)
    .json(
      new ApiResponse(
        200,
        { _id: video._id, isPublished: video.isPublished },
        `Video ${video.isPublished ? "published" : "unpublished"} successfully`
      )
    );
});

export {
  getAllVideos,
  publishAVideo,
  getVideoById,
  updateVideo,
  deleteVideo,
  togglePublishStatus,
};
