const bcrypt = require("bcrypt");
const jwt = require("jsonwebtoken");

const User = require("../models/User");

async function register(req, res) {
  try {
    const { username, email, password, name, avatar } = req.body;

    if (!username || !email || !password) {
      return res.status(400).json({
        message: "username, email ve password zorunludur.",
      });
    }

    const normalizedUsername = String(username).toLowerCase().trim();

    const existingByEmail = await User.findOne({ email: email.toLowerCase() });
    if (existingByEmail) {
      return res.status(409).json({ message: "Bu email zaten kayıtlı." });
    }

    const existingByUsername = await User.findOne({
      username: normalizedUsername,
    });
    if (existingByUsername) {
      return res.status(409).json({ message: "Bu kullanıcı adı zaten alınmış." });
    }

    const hashedPassword = await bcrypt.hash(password, 10);

    const payload = {
      username: normalizedUsername,
      email,
      password: hashedPassword,
    };
    if (name !== undefined && name !== null) {
      const n = String(name).trim().slice(0, 80);
      if (n) payload.name = n;
    }
    if (avatar !== undefined && avatar !== null && typeof avatar === "string") {
      const a = avatar.trim().slice(0, 2000);
      if (a) payload.avatar = a;
    }

    const user = await User.create(payload);

    return res.status(201).json({
      message: "Kullanıcı oluşturuldu.",
      user: {
        id: user._id,
        username: user.username,
        email: user.email,
        name: user.name,
        avatar: user.avatar,
      },
    });
  } catch (error) {
    if (error.code === 11000) {
      const field = error.keyPattern ? Object.keys(error.keyPattern)[0] : null;
      if (field === "username") {
        return res.status(409).json({ message: "Bu kullanıcı adı zaten alınmış." });
      }
      if (field === "email") {
        return res.status(409).json({ message: "Bu email zaten kayıtlı." });
      }
      return res.status(409).json({ message: "Bu bilgiler zaten kayıtlı." });
    }
    if (error.name === "ValidationError") {
      const msg = Object.values(error.errors || {})
        .map((e) => e.message)
        .join(" ");
      return res.status(400).json({ message: msg || "Geçersiz veri." });
    }
    console.error("Register hatası:", error);
    return res.status(500).json({ message: "Sunucu hatası." });
  }
}

async function login(req, res) {
  try {
    const { email, username, authUsername, identifier, password } = req.body;

    const trim = (v) => (typeof v === "string" ? v.trim() : "");

    let rawEmail = trim(email);
    let rawUsername = trim(username) || trim(authUsername);

    const id = trim(identifier);
    if (id && !rawEmail && !rawUsername) {
      if (id.includes("@")) {
        rawEmail = id;
      } else {
        rawUsername = id;
      }
    }

    if (!password) {
      return res.status(400).json({ message: "password zorunludur." });
    }

    if (!rawEmail && !rawUsername) {
      return res.status(400).json({
        message:
          "email veya kullanıcı adı (ikisinden biri yeterli) ve password zorunludur.",
      });
    }

    let user = null;
    if (rawEmail) {
      user = await User.findOne({ email: rawEmail.toLowerCase() }).select(
        "+password"
      );
    }
    if (!user && rawUsername) {
      user = await User.findOne({
        username: rawUsername.toLowerCase(),
      }).select("+password");
    }

    if (!user) {
      return res
        .status(401)
        .json({ message: "Geçersiz email, kullanıcı adı veya şifre." });
    }

    const isPasswordCorrect = await bcrypt.compare(password, user.password);
    if (!isPasswordCorrect) {
      return res
        .status(401)
        .json({ message: "Geçersiz email, kullanıcı adı veya şifre." });
    }

    if (!process.env.JWT_SECRET) {
      return res.status(500).json({ message: "JWT_SECRET tanımlı değil." });
    }

    const token = jwt.sign(
      { userId: user._id, email: user.email, username: user.username },
      process.env.JWT_SECRET,
      { expiresIn: "7d" }
    );

    return res.status(200).json({
      message: "Giriş başarılı.",
      token,
      user: {
        id: user._id,
        username: user.username,
        email: user.email,
        name: user.name,
        avatar: user.avatar,
      },
    });
  } catch (error) {
    console.error("Login hatası:", error);
    return res.status(500).json({ message: "Sunucu hatası." });
  }
}

module.exports = {
  register,
  login,
};
