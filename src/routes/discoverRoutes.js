const express = require("express");
const { postDiscoverAi } = require("../controllers/discoverController");

const router = express.Router();
router.post("/ai", postDiscoverAi);

module.exports = router;
