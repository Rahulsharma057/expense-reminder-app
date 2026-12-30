const mongoose = require("mongoose");

// Per-user meal times, used to schedule meal-linked medicine slots
// (morning -> breakfast, afternoon -> lunch, night -> dinner). Kept as
// its own tiny collection instead of extra fields on User, so this
// module never touches the existing auth/user schema.
const mealPreferenceSchema = new mongoose.Schema(
  {
    user: { type: mongoose.Schema.Types.ObjectId, ref: "User", required: true, unique: true },
    breakfastTime: { type: String, default: "08:00" }, // "HH:mm"
    lunchTime: { type: String, default: "13:00" },
    dinnerTime: { type: String, default: "20:00" },
    sleepTime: { type: String, default: "22:30" }, // used for the "bedtime" slot
  },
  { timestamps: true }
);

module.exports = mongoose.model("MealPreference", mealPreferenceSchema);
