const Activity = require("../models/Activity");

async function createActivity({ userId, type, payload }) {
  if (!userId || !type) return null;
  try {
    return await Activity.create({
      user: userId,
      type,
      payload: payload || {},
    });
  } catch (error) {
    console.error("createActivity:", error);
    return null;
  }
}

module.exports = {
  createActivity,
};
