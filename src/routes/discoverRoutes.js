const express = require("express");
const {
  postDiscoverAi,
  postDiscoverInterpret,
  postDiscoverPhoto,
} = require("../controllers/discoverController");

const router = express.Router();
router.post("/ai", postDiscoverAi);
router.post("/interpret", postDiscoverInterpret);
router.post("/photo", postDiscoverPhoto);

module.exports = router;
