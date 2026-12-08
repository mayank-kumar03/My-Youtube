import { isValidObjectId } from "mongoose";
import { ApiError } from "./ApiError.js";

// throws 400 if the id from params is not a valid mongo ObjectId
const validateId = (id, name = "id") => {
  if (!id || !isValidObjectId(id)) {
    throw new ApiError(400, `Invalid ${name}`);
  }
};

export { validateId };
