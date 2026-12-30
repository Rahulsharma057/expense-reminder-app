const mongoose = require("mongoose");

// One row per scheduled dose per day — this is what Medicine History
// (daily/monthly) reads from, and what the cron/alarm flow updates.
// Kept entirely separate from the Reminder/Task models so medicine data
// never mixes with existing reminder history.
const medicineLogSchema = new mongoose.Schema(
  {
    medicine: { type: mongoose.Schema.Types.ObjectId, ref: "Medicine", required: true },
    user: { type: mongoose.Schema.Types.ObjectId, ref: "User", required: true },

    slot: { type: String, enum: ["morning", "afternoon", "evening", "night", "bedtime"], required: true },
    scheduledFor: { type: Date, required: true },

    status: { type: String, enum: ["pending", "taken", "missed", "skipped"], default: "pending" },
    takenAt: { type: Date, default: null },
    snoozedUntil: { type: Date, default: null },
    notifiedAt: { type: Date, default: null },
  },
  { timestamps: true }
);

medicineLogSchema.index({ user: 1, scheduledFor: 1 });
// One log per medicine per exact due instant — stops the cron from ever
// double-creating the same day's dose if two ticks overlap.
medicineLogSchema.index({ medicine: 1, scheduledFor: 1 }, { unique: true });

module.exports = mongoose.model("MedicineLog", medicineLogSchema);
