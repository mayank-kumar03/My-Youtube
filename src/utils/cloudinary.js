import { v2 as cloudinary } from "cloudinary";
import fs from "fs";
import path from "path";

// Cloudinary Configuration
cloudinary.config({
  cloud_name: process.env.CLOUDINARY_CLOUD_NAME,
  api_key: process.env.CLOUDINARY_API_KEY,
  api_secret: process.env.CLOUDINARY_API_SECRET,
});

const removeLocalFile = (filePath) => {
  try {
    if (filePath && fs.existsSync(filePath)) fs.unlinkSync(filePath);
  } catch (err) {
    console.error("Could not delete temp file:", filePath, err?.message);
  }
};

// uploads image OR video (resource_type: auto) and always cleans the temp file
const uploadOnCloudinary = async (filePath) => {
  if (!filePath) return null;
  const absoluteFilePath = path.resolve(filePath);
  try {
    if (!fs.existsSync(absoluteFilePath)) {
      console.error(`File not found: ${absoluteFilePath}`);
      return null;
    }

    const result = await cloudinary.uploader.upload(absoluteFilePath, {
      folder: "uploads",
      resource_type: "auto",
    });

    removeLocalFile(absoluteFilePath);
    return result;
  } catch (error) {
    console.error("Error uploading to Cloudinary:", error?.message || error);
    removeLocalFile(absoluteFilePath);
    return null;
  }
};

// https://res.cloudinary.com/<cloud>/video/upload/v123/uploads/abc.mp4 -> uploads/abc
const getPublicIdFromUrl = (url) => {
  if (!url) return null;
  const afterUpload = url.split("/upload/")[1];
  if (!afterUpload) return null;
  const withoutVersion = afterUpload.replace(/^v\d+\//, "");
  return withoutVersion.replace(/\.[^/.]+$/, "");
};

const deleteFromCloudinary = async (url, resourceType = "image") => {
  try {
    const publicId = getPublicIdFromUrl(url);
    if (!publicId) return null;
    return await cloudinary.uploader.destroy(publicId, {
      resource_type: resourceType,
    });
  } catch (error) {
    // never break the request because an old file could not be removed
    console.error("Error deleting from Cloudinary:", error?.message || error);
    return null;
  }
};

export { uploadOnCloudinary, deleteFromCloudinary, removeLocalFile };
