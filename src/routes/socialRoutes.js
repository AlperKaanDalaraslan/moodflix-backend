const express = require("express");

const authMiddleware = require("../middleware/authMiddleware");
const {
  searchUsers,
  sendFriendRequest,
  acceptFriendRequest,
  getFriendList,
  getActivityFeed,
  getFriendProfile,
} = require("../controllers/socialController");

const router = express.Router();

router.use(authMiddleware);

router.get("/users/search", searchUsers);
router.post("/friends/requests", sendFriendRequest);
router.post("/friends/requests/:userId/accept", acceptFriendRequest);
router.get("/friends", getFriendList);
router.get("/friends/:userId/profile", getFriendProfile);
router.get("/feed", getActivityFeed);

module.exports = router;
