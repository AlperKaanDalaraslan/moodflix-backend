const express = require("express");
const authMiddleware = require("../middleware/authMiddleware");
const {
  getMe,
  patchMe,
  addFavoriteMovie,
  removeFavoriteMovie,
  addLikedMovie,
  removeLikedMovie,
  addWatchedMovie,
  removeWatchedMovie,
  logMood,
  logSearch,
  getInsights,
  getPersonalizedFeed,
  getRecommendations,
} = require("../controllers/profileController");

const router = express.Router();

router.use(authMiddleware);

router.get("/me", getMe);
router.patch("/me", patchMe);

router.get("/me/insights", getInsights);
router.get("/me/feed", getPersonalizedFeed);
router.get("/me/recommendations", getRecommendations);

router.post("/me/favorites/movies", addFavoriteMovie);
router.delete("/me/favorites/movies/:movieId", removeFavoriteMovie);

router.post("/me/liked-movies", addLikedMovie);
router.delete("/me/liked-movies/:movieId", removeLikedMovie);

router.post("/me/watched-movies", addWatchedMovie);
router.delete("/me/watched-movies/:movieId", removeWatchedMovie);

router.post("/me/mood", logMood);
router.post("/me/search", logSearch);

module.exports = router;
