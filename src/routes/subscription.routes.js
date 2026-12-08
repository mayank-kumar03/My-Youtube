import { Router } from "express";
import {
  getSubscribedChannels,
  getUserChannelSubscribers,
  toggleSubscription,
} from "../controllers/subscription.controller.js";
import { verifyJWT } from "../middlewares/auth.middleware.js";

const router = Router();
router.use(verifyJWT); // all subscription routes need login

router
  .route("/c/:channelId")
  .get(getUserChannelSubscribers) // subscribers of this channel
  .post(toggleSubscription); // subscribe / unsubscribe

router.route("/u/:subscriberId").get(getSubscribedChannels); // channels this user follows

export default router;
