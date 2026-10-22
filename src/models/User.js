const mongoose = require("mongoose");

const USERNAME_REGEX = /^[a-z0-9._]+$/;

const favoriteMovieSchema = new mongoose.Schema(
  {
    movieId: { type: String, required: true, trim: true },
    title: { type: String, trim: true, maxlength: 300 },
  },
  { _id: false }
);

const likedMovieSchema = new mongoose.Schema(
  {
    movieId: { type: String, required: true, trim: true },
    title: { type: String, trim: true, maxlength: 300 },
    genres: [{ type: String, trim: true, lowercase: true }],
    likedAt: { type: Date, default: Date.now },
  },
  { _id: false }
);

const watchedMovieSchema = new mongoose.Schema(
  {
    movieId: { type: String, required: true, trim: true },
    title: { type: String, trim: true, maxlength: 300 },
    genres: [{ type: String, trim: true, lowercase: true }],
    watchedAt: { type: Date, default: Date.now },
  },
  { _id: true }
);

const moodEntrySchema = new mongoose.Schema(
  {
    mood: { type: String, required: true, trim: true, lowercase: true, maxlength: 40 },
    recordedAt: { type: Date, default: Date.now },
    context: { type: String, trim: true, maxlength: 120 },
  },
  { _id: true }
);

const searchEntrySchema = new mongoose.Schema(
  {
    query: { type: String, required: true, trim: true, maxlength: 200 },
    searchedAt: { type: Date, default: Date.now },
  },
  { _id: true }
);

const userSchema = new mongoose.Schema(
  {
    username: {
      type: String,
      required: true,
      unique: true,
      lowercase: true,
      trim: true,
      minlength: 2,
      maxlength: 32,
      match: [
        USERNAME_REGEX,
        "Kullanıcı adı sadece küçük harf, rakam, nokta ve alt çizgi içerebilir.",
      ],
    },
    email: {
      type: String,
      required: true,
      unique: true,
      lowercase: true,
      trim: true,
    },
    password: {
      type: String,
      required: true,
      minlength: 6,
      select: false,
    },
    /** Görünen isim (profil); login kimliği username + email */
    name: {
      type: String,
      trim: true,
      maxlength: 80,
    },
    avatar: {
      type: String,
      trim: true,
      maxlength: 2000,
    },
    bio: {
      type: String,
      trim: true,
      maxlength: 500,
    },
    favoriteGenres: {
      type: [String],
      default: [],
    },
    favoriteMovies: {
      type: [favoriteMovieSchema],
      default: [],
    },
    likedMovies: {
      type: [likedMovieSchema],
      default: [],
    },
    watchedMovies: {
      type: [watchedMovieSchema],
      default: [],
    },
    moodHistory: {
      type: [moodEntrySchema],
      default: [],
    },
    searchHistory: {
      type: [searchEntrySchema],
      default: [],
    },
    friends: [
      {
        type: mongoose.Schema.Types.ObjectId,
        ref: "User",
      },
    ],
    incomingFriendRequests: [
      {
        type: mongoose.Schema.Types.ObjectId,
        ref: "User",
      },
    ],
    outgoingFriendRequests: [
      {
        type: mongoose.Schema.Types.ObjectId,
        ref: "User",
      },
    ],
  },
  {
    timestamps: true,
  }
);

userSchema.index({ "favoriteMovies.movieId": 1 });
userSchema.index({ "likedMovies.movieId": 1 });

module.exports = mongoose.model("User", userSchema);
