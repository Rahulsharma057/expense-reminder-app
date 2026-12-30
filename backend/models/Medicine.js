const mongoose = require("mongoose");
const { MEDICINE_TYPES } = require("../data/medicineOptions");

const medicineSchema = new mongoose.Schema(
  {
    name: { type: String, required: true, trim: true },
    type: { type: String, enum: MEDICINE_TYPES, default: "Tablet" },
    dose: { type: String, default: "", trim: true }, // e.g. "500mg", "2 tablets"

    foodTiming: { type: String, enum: ["before", "after", "with", "any"], default: "any" },
    // How many minutes before/after the meal this dose is due — only
    // used when foodTiming is "before" or "after" (user-set, not a
    // hardcoded guess).
    foodOffsetMinutes: { type: Number, default: 30 },
    // Which times of day this medicine is due. "evening" has no linked
    // meal, so it falls back to customTime. "bedtime" is linked to the
    // user's sleepTime (MealPreference), offset by bedtimeOffsetMinutes
    // — kept separate from foodTiming since a bedtime dose isn't
    // necessarily tied to a meal at all (see medicineScheduleService.js).
    slots: { type: [String], enum: ["morning", "afternoon", "evening", "night", "bedtime"], default: [] },
    customTime: { type: String, default: "" }, // "HH:mm", used for the evening slot / foodTiming "any"
    bedtimeOffsetMinutes: { type: Number, default: 0 }, // "take 15 min before sleeping" etc.
    // Which days this medicine is due, as JS Date.getDay() values
    // (0=Sunday..6=Saturday). Defaults to every day.
    daysOfWeek: { type: [Number], enum: [0, 1, 2, 3, 4, 5, 6], default: [0, 1, 2, 3, 4, 5, 6] },

    takeWith: { type: String, enum: ["water", "milk", "juice", "none", "other"], default: "water" },

    startDate: { type: Date, default: Date.now },
    endDate: { type: Date, default: null }, // null = ongoing
    durationDays: { type: Number, default: null }, // alternative to endDate

    alarmEnabled: { type: Boolean, default: false }, // the "ring like an alarm" toggle
    active: { type: Boolean, default: true },

    photoUrl: { type: String, default: "" }, // optional photo of the medicine, for easy identification
    photoPublicId: { type: String, default: "" },

    createdBy: { type: mongoose.Schema.Types.ObjectId, ref: "User", required: true },
  },
  { timestamps: true }
);

medicineSchema.index({ createdBy: 1, active: 1 });

module.exports = mongoose.model("Medicine", medicineSchema);
