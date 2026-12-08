import { Router } from "express";
import {
  getCategories,
  getRandomVideos,
  getYoutubeVideo,
  searchVideos,
} from "../controllers/youtube.controller.js";

// public routes: browsing YouTube videos doesn't need an account
const router = Router();

router.route("/categories").get(getCategories);
router.route("/random").get(getRandomVideos);
router.route("/search").get(searchVideos);
router.route("/videos/:id").get(getYoutubeVideo);

export default router;
