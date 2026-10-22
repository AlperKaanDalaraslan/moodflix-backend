const User = require("../models/User");
const Activity = require("../models/Activity");

function relationStatus(currentUser, candidateId) {
  const id = String(candidateId);
  const isFriend = (currentUser.friends || []).some((f) => String(f) === id);
  if (isFriend) return "friend";
  const incoming = (currentUser.incomingFriendRequests || []).some((f) => String(f) === id);
  if (incoming) return "incoming_request";
  const outgoing = (currentUser.outgoingFriendRequests || []).some((f) => String(f) === id);
  if (outgoing) return "outgoing_request";
  return "none";
}

function toPublicUser(userDoc, currentUser) {
  return {
    id: userDoc._id,
    username: userDoc.username,
    name: userDoc.name,
    avatar: userDoc.avatar,
    relation: currentUser ? relationStatus(currentUser, userDoc._id) : undefined,
  };
}

function mapMovieEntry(movie) {
  return {
    movieId: movie.movieId,
    title: movie.title,
    genres: Array.isArray(movie.genres) ? movie.genres : [],
    likedAt: movie.likedAt,
    watchedAt: movie.watchedAt,
  };
}

function mapMoodEntry(mood) {
  return {
    mood: mood.mood,
    recordedAt: mood.recordedAt,
    context: mood.context,
  };
}

async function searchUsers(req, res) {
  try {
    const q = String(req.query.q || "").trim();
    if (!q || q.length < 2) {
      return res.status(400).json({ message: "q en az 2 karakter olmalı." });
    }
    const limitValue = Number(req.query.limit);
    const limit = Number.isInteger(limitValue) && limitValue > 0 && limitValue <= 25 ? limitValue : 10;
    const regex = new RegExp(q.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"), "i");

    const [currentUser, users] = await Promise.all([
      User.findById(req.user.userId).select(
        "friends incomingFriendRequests outgoingFriendRequests"
      ),
      User.find({
        _id: { $ne: req.user.userId },
        $or: [{ username: regex }, { name: regex }],
      })
        .select("username name avatar")
        .limit(limit),
    ]);

    if (!currentUser) {
      return res.status(404).json({ message: "Kullanıcı bulunamadı." });
    }

    return res.json({
      users: users.map((u) => toPublicUser(u, currentUser)),
    });
  } catch (error) {
    console.error("searchUsers:", error);
    return res.status(500).json({ message: "Sunucu hatası." });
  }
}

async function sendFriendRequest(req, res) {
  try {
    const targetUserId = String(req.body?.toUserId || "").trim();
    if (!targetUserId) {
      return res.status(400).json({ message: "toUserId zorunlu." });
    }
    if (targetUserId === String(req.user.userId)) {
      return res.status(400).json({ message: "Kendine istek gönderemezsin." });
    }

    const [me, target] = await Promise.all([
      User.findById(req.user.userId),
      User.findById(targetUserId),
    ]);

    if (!me || !target) {
      return res.status(404).json({ message: "Kullanıcı bulunamadı." });
    }

    const alreadyFriend = (me.friends || []).some((id) => String(id) === targetUserId);
    if (alreadyFriend) {
      return res.status(409).json({ message: "Zaten arkadaşsınız." });
    }

    const alreadySent = (me.outgoingFriendRequests || []).some(
      (id) => String(id) === targetUserId
    );
    if (alreadySent) {
      return res.status(409).json({ message: "İstek zaten gönderilmiş." });
    }

    const incomingFromTarget = (me.incomingFriendRequests || []).some(
      (id) => String(id) === targetUserId
    );
    if (incomingFromTarget) {
      return res
        .status(409)
        .json({ message: "Bu kullanıcı sana istek göndermiş. Önce kabul et." });
    }

    me.outgoingFriendRequests.push(target._id);
    target.incomingFriendRequests.push(me._id);
    await Promise.all([me.save(), target.save()]);

    return res.status(201).json({ message: "Arkadaş isteği gönderildi." });
  } catch (error) {
    console.error("sendFriendRequest:", error);
    return res.status(500).json({ message: "Sunucu hatası." });
  }
}

async function acceptFriendRequest(req, res) {
  try {
    const requesterId = String(req.params.userId || "").trim();
    if (!requesterId) {
      return res.status(400).json({ message: "userId zorunlu." });
    }

    const [me, requester] = await Promise.all([
      User.findById(req.user.userId),
      User.findById(requesterId),
    ]);

    if (!me || !requester) {
      return res.status(404).json({ message: "Kullanıcı bulunamadı." });
    }

    const hasIncoming = (me.incomingFriendRequests || []).some(
      (id) => String(id) === requesterId
    );
    if (!hasIncoming) {
      return res.status(404).json({ message: "Bekleyen istek bulunamadı." });
    }

    me.incomingFriendRequests = (me.incomingFriendRequests || []).filter(
      (id) => String(id) !== requesterId
    );
    requester.outgoingFriendRequests = (requester.outgoingFriendRequests || []).filter(
      (id) => String(id) !== String(me._id)
    );

    if (!(me.friends || []).some((id) => String(id) === requesterId)) {
      me.friends.push(requester._id);
    }
    if (!(requester.friends || []).some((id) => String(id) === String(me._id))) {
      requester.friends.push(me._id);
    }

    await Promise.all([me.save(), requester.save()]);
    return res.json({ message: "Arkadaş isteği kabul edildi." });
  } catch (error) {
    console.error("acceptFriendRequest:", error);
    return res.status(500).json({ message: "Sunucu hatası." });
  }
}

async function getFriendList(req, res) {
  try {
    const me = await User.findById(req.user.userId)
      .populate("friends", "username name avatar")
      .populate("incomingFriendRequests", "username name avatar")
      .populate("outgoingFriendRequests", "username name avatar");

    if (!me) {
      return res.status(404).json({ message: "Kullanıcı bulunamadı." });
    }

    return res.json({
      friends: (me.friends || []).map((u) => toPublicUser(u)),
      incomingRequests: (me.incomingFriendRequests || []).map((u) => toPublicUser(u)),
      outgoingRequests: (me.outgoingFriendRequests || []).map((u) => toPublicUser(u)),
    });
  } catch (error) {
    console.error("getFriendList:", error);
    return res.status(500).json({ message: "Sunucu hatası." });
  }
}

async function getActivityFeed(req, res) {
  try {
    const me = await User.findById(req.user.userId).select("friends");
    if (!me) {
      return res.status(404).json({ message: "Kullanıcı bulunamadı." });
    }

    const includeSelf = String(req.query.includeSelf || "true").toLowerCase() !== "false";
    const limitValue = Number(req.query.limit);
    const limit = Number.isInteger(limitValue) && limitValue > 0 && limitValue <= 50 ? limitValue : 20;

    const actorIds = (me.friends || []).map((id) => String(id));
    if (includeSelf) actorIds.push(String(me._id));

    const activities = await Activity.find({
      user: { $in: actorIds },
    })
      .sort({ createdAt: -1 })
      .limit(limit)
      .populate("user", "username name avatar");

    return res.json({
      feed: activities.map((a) => ({
        id: a._id,
        type: a.type,
        payload: a.payload || {},
        createdAt: a.createdAt,
        actor: a.user
          ? {
              id: a.user._id,
              username: a.user.username,
              name: a.user.name,
              avatar: a.user.avatar,
            }
          : null,
      })),
    });
  } catch (error) {
    console.error("getActivityFeed:", error);
    return res.status(500).json({ message: "Sunucu hatası." });
  }
}

async function getFriendProfile(req, res) {
  try {
    const targetUserId = String(req.params.userId || "").trim();
    if (!targetUserId) {
      return res.status(400).json({ message: "userId zorunlu." });
    }

    const [me, target] = await Promise.all([
      User.findById(req.user.userId).select("friends"),
      User.findById(targetUserId).select(
        "username name avatar bio favoriteGenres likedMovies watchedMovies moodHistory"
      ),
    ]);

    if (!me || !target) {
      return res.status(404).json({ message: "Kullanıcı bulunamadı." });
    }

    const isSelf = String(me._id) === String(target._id);
    const isFriend = (me.friends || []).some((id) => String(id) === String(target._id));
    if (!isSelf && !isFriend) {
      return res.status(403).json({ message: "Bu profil sadece arkadaşlara açık." });
    }

    const watchedMovies = (target.watchedMovies || [])
      .sort((a, b) => new Date(b.watchedAt || 0) - new Date(a.watchedAt || 0))
      .slice(0, 100)
      .map(mapMovieEntry);
    const likedMovies = (target.likedMovies || [])
      .sort((a, b) => new Date(b.likedAt || 0) - new Date(a.likedAt || 0))
      .slice(0, 100)
      .map(mapMovieEntry);
    const moodHistory = (target.moodHistory || [])
      .sort((a, b) => new Date(b.recordedAt || 0) - new Date(a.recordedAt || 0))
      .slice(0, 30)
      .map(mapMoodEntry);

    return res.json({
      profile: {
        id: target._id,
        username: target.username,
        name: target.name,
        avatar: target.avatar,
        bio: target.bio,
        favoriteGenres: target.favoriteGenres || [],
        genres: target.favoriteGenres || [],
        latestMood: moodHistory[0] || null,
        moodHistory,
        likedMovies,
        watchedMovies,
      },
    });
  } catch (error) {
    console.error("getFriendProfile:", error);
    return res.status(500).json({ message: "Sunucu hatası." });
  }
}

module.exports = {
  searchUsers,
  sendFriendRequest,
  acceptFriendRequest,
  getFriendList,
  getActivityFeed,
  getFriendProfile,
};
