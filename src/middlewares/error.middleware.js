import mongoose from "mongoose";
import multer from "multer";
import { ApiError } from "../utils/ApiError.js";

// Every error thrown inside asyncHandler ends up here and is sent as JSON
// in the same shape as ApiError: { statusCode, data, message, success, errors }
const errorHandler = (err, req, res, next) => {
  let error = err;

  if (!(error instanceof ApiError)) {
    let statusCode = error.statusCode || 500;
    let message = error.message || "Something went wrong";

    if (error instanceof mongoose.Error.CastError) {
      statusCode = 400;
      message = `Invalid ${error.path}: ${error.value}`;
    } else if (error instanceof mongoose.Error.ValidationError) {
      statusCode = 400;
    } else if (error?.code === 11000) {
      statusCode = 409;
      message = `Duplicate value for ${Object.keys(error.keyValue || {}).join(", ")}`;
    } else if (error instanceof multer.MulterError) {
      statusCode = 400;
    } else if (error?.type === "entity.too.large") {
      statusCode = 413;
    } else if (error instanceof SyntaxError && "body" in error) {
      statusCode = 400;
      message = "Invalid JSON body";
    }

    error = new ApiError(statusCode, message, error?.errors || [], err.stack);
  }

  const response = {
    statusCode: error.statusCode,
    data: null,
    message: error.message,
    success: false,
    errors: error.errors,
    ...(process.env.NODE_ENV === "development" ? { stack: error.stack } : {}),
  };

  if (error.statusCode >= 500 && error.statusCode !== 503) console.error(err);

  return res.status(error.statusCode).json(response);
};

export { errorHandler };
