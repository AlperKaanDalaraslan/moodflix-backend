const express = require("express");

const { register, login } = require("../controllers/authController");

const router = express.Router();

router.get("/health", (req, res) => {
  res.json({
    ok: true,
    service: "moodflix-backend",
    auth: ["POST /api/auth/register", "POST /api/auth/login"],
    profile: [
      "GET /api/profile/me (Bearer)",
      "PATCH /api/profile/me",
      "GET /api/profile/me/insights",
      "GET /api/profile/me/feed",
    ],
  });
});

router.post("/register", register);
router.post("/login", login);

module.exports = router;
