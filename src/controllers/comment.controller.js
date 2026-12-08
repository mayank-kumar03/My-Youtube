import mongoose from "mongoose";
import { Comment } from "../models/comment.model.js";
import { Video } from "../models/video.model.js";
import { Like } from "../models/like.model.js";
import { ApiError } from "../utils/ApiError.js";
import { ApiResponse } from "../utils/ApiResponse.js";
import { asyncHandler } from "../utils/asyncHandler.js";
import { validateId } from "../utils/validateId.js";

// GET /comments/:videoId?page=1&limit=10
const getVideoComments = asyncHandler(async (req, res) => {
  const { videoId } = req.params;
  const { page = 1, limit = 10 } = req.query;
  validateId(videoId, "videoId");

  const video = await Video.findById(videoId).select("_id");
  if (!video) {
    throw new ApiError(404, "Video not found");
  }

  const userId = req.user?._id || null;

  const aggregate = Comment.aggregate([
    { $match: { video: new mongoose.Types.ObjectId(videoId) } },
    { $sort: { createdAt: -1 } },
    {
      $lookup: {
        from: "users",
        localField: "owner",
        foreignField: "_id",
        as: "owner",
        pipeline: [{ $project: { username: 1, fullName: 1, avatar: 1 } }],
      },
    },
    {
      $lookup: {
        from: "likes",
        localField: "_id",
        foreignField: "comment",
        as: "likes",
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

  const comments = await Comment.aggregatePaginate(aggregate, {
    page: Math.max(parseInt(page) || 1, 1),
    limit: Math.min(Math.max(parseInt(limit) || 10, 1), 50),
  });

  return res
    .status(200)
    .json(new ApiResponse(200, comments, "Comments fetched successfully"));
});

// POST /comments/:videoId  { content }
const addComment = asyncHandler(async (req, res) => {
  const { videoId } = req.params;
  const { content } = req.body;
  validateId(videoId, "videoId");

  if (!content?.trim()) {
    throw new ApiError(400, "Comment content is required");
  }

  const video = await Video.findById(videoId).select("_id");
  if (!video) {
    throw new ApiError(404, "Video not found");
  }

  const comment = await Comment.create({
    content: content.trim(),
    video: videoId,
    owner: req.user._id,
  });

  const result = {
    ...comment.toObject(),
    owner: {
      _id: req.user._id,
      username: req.user.username,
      fullName: req.user.fullName,
      avatar: req.user.avatar,
    },
    likesCount: 0,
    isLiked: false,
  };

  return res
    .status(201)
    .json(new ApiResponse(201, result, "Comment added successfully"));
});

// PATCH /comments/c/:commentId  { content }
const updateComment = asyncHandler(async (req, res) => {
  const { commentId } = req.params;
  const { content } = req.body;
  validateId(commentId, "commentId");

  if (!content?.trim()) {
    throw new ApiError(400, "Comment content is required");
  }

  const comment = await Comment.findById(commentId);
  if (!comment) {
    throw new ApiError(404, "Comment not found");
  }
  if (comment.owner.toString() !== req.user._id.toString()) {
    throw new ApiError(403, "You are not allowed to edit this comment");
  }

  comment.content = content.trim();
  await comment.save();

  return res
    .status(200)
    .json(new ApiResponse(200, comment, "Comment updated successfully"));
});

// DELETE /comments/c/:commentId
const deleteComment = asyncHandler(async (req, res) => {
  const { commentId } = req.params;
  validateId(commentId, "commentId");

  const comment = await Comment.findById(commentId);
  if (!comment) {
    throw new ApiError(404, "Comment not found");
  }

  // comment owner OR video owner can delete it
  const video = await Video.findById(comment.video).select("owner");
  const isCommentOwner = comment.owner.toString() === req.user._id.toString();
  const isVideoOwner = video?.owner?.toString() === req.user._id.toString();
  if (!isCommentOwner && !isVideoOwner) {
    throw new ApiError(403, "You are not allowed to delete this comment");
  }

  await Comment.findByIdAndDelete(commentId);
  await Like.deleteMany({ comment: commentId });

  return res
    .status(200)
    .json(new ApiResponse(200, { commentId }, "Comment deleted successfully"));
});

export { getVideoComments, addComment, updateComment, deleteComment };
