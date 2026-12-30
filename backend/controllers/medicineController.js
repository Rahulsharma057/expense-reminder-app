const { asyncHandler } = require("../middleware/errorHandler");
const Medicine = require("../models/Medicine");
const MedicineLog = require("../models/MedicineLog");
const MealPreference = require("../models/MealPreference");
const { cloudinary } = require("../config/cloudinary");
const { sendPushToUser } = require("../utils/webPush");
const { createNotification } = require("../services/notificationService");
const { getIO } = require("../utils/socket");
const { todayDateOnly, ensureTodaysLogsForUser } = require("../services/medicineScheduleService");
const { pickCompliment } = require("../config/medicineMessages");
const { MEDICINE_TYPES, FOOD_TIMINGS, SLOTS, TAKE_WITH } = require("../data/medicineOptions");

const destroyPhoto = (publicId) => {
  if (!publicId) return Promise.resolve();
  return cloudinary.uploader.destroy(publicId).catch(() => {});
};

// ============================================================
// OPTIONS (for the Add Medicine form's dropdowns)
// ============================================================
const getOptions = asyncHandler(async (req, res) => {
  res.json({ types: MEDICINE_TYPES, foodTimings: FOOD_TIMINGS, slots: SLOTS, takeWith: TAKE_WITH });
});

// ============================================================
// MEAL PREFERENCE
// ============================================================
const getMealPreferenceHandler = asyncHandler(async (req, res) => {
  const pref = await MealPreference.findOne({ user: req.user._id }).lean();
  res.json(pref || { breakfastTime: "08:00", lunchTime: "13:00", dinnerTime: "20:00", sleepTime: "22:30" });
});

const saveMealPreference = asyncHandler(async (req, res) => {
  const { breakfastTime, lunchTime, dinnerTime, sleepTime } = req.body;
  const pref = await MealPreference.findOneAndUpdate(
    { user: req.user._id },
    { breakfastTime, lunchTime, dinnerTime, sleepTime },
    { upsert: true, new: true, setDefaultsOnInsert: true }
  );
  res.json(pref);
});

// ============================================================
// MEDICINE CRUD
// ============================================================

// FormData (used so the photo can ride along) collapses a single
// repeated field to a bare string instead of a 1-item array, and
// numbers/booleans all arrive as strings — normalize both here.
const toArray = (value) => (Array.isArray(value) ? value : value !== undefined && value !== "" ? [value] : []);
const toBool = (value) => value === true || value === "true";

const createMedicine = asyncHandler(async (req, res) => {
  const {
    name, type, dose, foodTiming, foodOffsetMinutes, slots, customTime, bedtimeOffsetMinutes,
    daysOfWeek, takeWith, startDate, endDate, durationDays, alarmEnabled,
  } = req.body;

  const slotsArr = toArray(slots);
  if (!name?.trim()) return res.status(400).json({ message: "Medicine name is required." });
  if (!slotsArr.length) return res.status(400).json({ message: "Pick at least one time of day." });

  const daysArr = toArray(daysOfWeek).map(Number);
  const file = req.file || null;

  const medicine = await Medicine.create({
    name: name.trim(),
    type: type || "Tablet",
    dose: dose || "",
    foodTiming: foodTiming || "any",
    foodOffsetMinutes: foodOffsetMinutes || 30,
    slots: slotsArr,
    customTime: customTime || "",
    bedtimeOffsetMinutes: bedtimeOffsetMinutes || 0,
    daysOfWeek: daysArr.length ? daysArr : [0, 1, 2, 3, 4, 5, 6],
    takeWith: takeWith || "water",
    startDate: startDate ? new Date(startDate) : new Date(),
    endDate: endDate ? new Date(endDate) : null,
    durationDays: durationDays || null,
    alarmEnabled: toBool(alarmEnabled),
    photoUrl: file ? file.path : "",
    photoPublicId: file ? file.filename : "",
    createdBy: req.user._id,
  });

  res.status(201).json(medicine);
});

const listMedicines = asyncHandler(async (req, res) => {
  const medicines = await Medicine.find({ createdBy: req.user._id }).sort({ createdAt: -1 });
  res.json(medicines);
});

const getMedicine = asyncHandler(async (req, res) => {
  const medicine = await Medicine.findOne({ _id: req.params.id, createdBy: req.user._id });
  if (!medicine) return res.status(404).json({ message: "Medicine not found." });
  res.json(medicine);
});

const updateMedicine = asyncHandler(async (req, res) => {
  const medicine = await Medicine.findOne({ _id: req.params.id, createdBy: req.user._id });
  if (!medicine) return res.status(404).json({ message: "Medicine not found." });

  const arrayFields = ["slots", "daysOfWeek"];
  const boolFields = ["alarmEnabled", "active"];
  // "" from a FormData field means "clear this" — cast to null instead of
  // letting Mongoose try (and fail) to cast an empty string into a Date/Number.
  const nullableFields = ["endDate", "durationDays"];
  const editable = [
    "name", "type", "dose", "foodTiming", "foodOffsetMinutes", "slots", "customTime", "bedtimeOffsetMinutes",
    "daysOfWeek", "takeWith", "startDate", "endDate", "durationDays", "alarmEnabled", "active",
  ];
  editable.forEach((field) => {
    if (req.body[field] === undefined) return;
    if (arrayFields.includes(field)) {
      const arr = toArray(req.body[field]);
      medicine[field] = field === "daysOfWeek" ? arr.map(Number) : arr;
    } else if (boolFields.includes(field)) {
      medicine[field] = toBool(req.body[field]);
    } else if (nullableFields.includes(field) && req.body[field] === "") {
      medicine[field] = null;
    } else {
      medicine[field] = req.body[field];
    }
  });

  if (req.body.removePhoto === "true" || req.body.removePhoto === true) {
    await destroyPhoto(medicine.photoPublicId);
    medicine.photoUrl = "";
    medicine.photoPublicId = "";
  }
  if (req.file) {
    await destroyPhoto(medicine.photoPublicId);
    medicine.photoUrl = req.file.path;
    medicine.photoPublicId = req.file.filename;
  }

  await medicine.save();
  res.json(medicine);
});

const deleteMedicine = asyncHandler(async (req, res) => {
  const medicine = await Medicine.findOneAndDelete({ _id: req.params.id, createdBy: req.user._id });
  if (!medicine) return res.status(404).json({ message: "Medicine not found." });

  await destroyPhoto(medicine.photoPublicId);
  // Only drop pending logs — taken/missed/skipped history stays intact.
  await MedicineLog.deleteMany({ medicine: medicine._id, status: "pending" });
  res.json({ message: "Medicine deleted.", id: req.params.id });
});

// ============================================================
// TODAY'S SCHEDULE
// ============================================================
const listToday = asyncHandler(async (req, res) => {
  await ensureTodaysLogsForUser(req.user._id);

  const today = todayDateOnly();
  const tomorrow = new Date(today.getTime() + 86400000);

  const logs = await MedicineLog.find({
    user: req.user._id,
    scheduledFor: { $gte: today, $lt: tomorrow },
  })
    .populate("medicine", "name type dose foodTiming alarmEnabled takeWith photoUrl")
    .sort({ scheduledFor: 1 });

  res.json({ logs });
});

// ============================================================
// HISTORY (daily/monthly — frontend groups by date/month from this list)
// ============================================================
const listHistory = asyncHandler(async (req, res) => {
  const days = Math.min(90, Math.max(1, Number(req.query.days) || 30));
  const since = new Date(Date.now() - days * 86400000);

  const logs = await MedicineLog.find({
    user: req.user._id,
    scheduledFor: { $gte: since },
    status: { $ne: "pending" },
  })
    .populate("medicine", "name type dose")
    .sort({ scheduledFor: -1 });

  res.json({ logs });
});

// ============================================================
// TRACKER — adherence % + current streak + a 30-day calendar heatmap.
// ============================================================
const TRACKER_RANGE_DAYS = 30;

const listTracker = asyncHandler(async (req, res) => {
  const today = todayDateOnly();
  const since = new Date(today.getTime() - (TRACKER_RANGE_DAYS - 1) * 86400000);
  const rangeEnd = new Date(today.getTime() + 86400000);

  const logs = await MedicineLog.find({
    user: req.user._id,
    scheduledFor: { $gte: since, $lt: rangeEnd },
  }).select("scheduledFor status").lean();

  const byDate = new Map();
  logs.forEach((log) => {
    const key = new Date(log.scheduledFor).toISOString().slice(0, 10);
    if (!byDate.has(key)) byDate.set(key, []);
    byDate.get(key).push(log);
  });

  const heatmap = [];
  for (let i = 0; i < TRACKER_RANGE_DAYS; i++) {
    const d = new Date(since.getTime() + i * 86400000);
    const key = d.toISOString().slice(0, 10);
    const dayLogs = byDate.get(key) || [];
    let status = "none"; // nothing was scheduled this day
    if (dayLogs.length) {
      const allTaken = dayLogs.every((l) => l.status === "taken");
      const noneTaken = dayLogs.every((l) => l.status !== "taken");
      status = allTaken ? "complete" : noneTaken ? "missed" : "partial";
    }
    heatmap.push({ date: key, status });
  }

  // Streak: walk backwards from today. Today not being "complete" yet
  // doesn't break the streak (the day isn't over) — any earlier day
  // does, except "none" days (nothing was even scheduled), which are
  // just skipped over.
  let streak = 0;
  for (let i = heatmap.length - 1; i >= 0; i--) {
    const isToday = i === heatmap.length - 1;
    const status = heatmap[i].status;
    if (status === "none") continue;
    if (status === "complete") {
      streak++;
      continue;
    }
    if (isToday) continue;
    break;
  }

  const totalScheduled = logs.length;
  const totalTaken = logs.filter((l) => l.status === "taken").length;

  res.json({
    rangeDays: TRACKER_RANGE_DAYS,
    takenPercent: totalScheduled ? Math.round((totalTaken / totalScheduled) * 100) : 0,
    totalTaken,
    totalMissed: logs.filter((l) => l.status === "missed").length,
    totalSkipped: logs.filter((l) => l.status === "skipped").length,
    currentStreak: streak,
    heatmap,
  });
});

// ============================================================
// Congrats + compliment, only when EVERY dose scheduled for today has
// been taken (skipped/missed doses mean no congrats that day — this
// rewards full adherence, not just "no pending left").
// ============================================================
const celebrateIfDayComplete = async (userId) => {
  const today = todayDateOnly();
  const tomorrow = new Date(today.getTime() + 86400000);

  const [totalToday, notTaken] = await Promise.all([
    MedicineLog.countDocuments({ user: userId, scheduledFor: { $gte: today, $lt: tomorrow } }),
    MedicineLog.countDocuments({ user: userId, scheduledFor: { $gte: today, $lt: tomorrow }, status: { $ne: "taken" } }),
  ]);

  if (totalToday === 0 || notTaken > 0) return null;

  const message = pickCompliment();

  await createNotification({
    recipient: userId,
    type: "MEDICINE_DAY_COMPLETE",
    title: "🎉 All medicines taken today!",
    message,
  });

  sendPushToUser(userId, {
    title: "🎉 All Done for Today!",
    body: message,
    url: "/medicine-reminders",
    tag: `medicine-complete-${today.toISOString().slice(0, 10)}`,
    notificationType: "medicine-congrats",
  }).catch((e) => console.error("[medicineController] congrats push failed:", e.message));

  const io = getIO();
  if (io) io.to(String(userId)).emit("medicine-day-completed", { message });

  return message;
};

// ============================================================
// SINGLE LOG — lets a cold-started app (opened from a notification tap,
// not a live socket event) reconstruct the alarm overlay's payload.
// ============================================================
const getLog = asyncHandler(async (req, res) => {
  const log = await MedicineLog.findOne({ _id: req.params.logId, user: req.user._id })
    .populate("medicine", "name dose alarmEnabled photoUrl takeWith");
  if (!log) return res.status(404).json({ message: "Dose not found." });
  res.json({ log });
});

// Still-unresolved (pending or missed/overdue) + alarm-enabled + already
// due — used on app load/refresh so a reload can't silently cancel an
// alarm that was never acted on. "missed" is deliberately included: the
// cron keeps nagging an overdue dose every few minutes forever (not just
// pending ones), so reopening the app should surface that too.
const getDueNow = asyncHandler(async (req, res) => {
  const now = new Date();
  const log = await MedicineLog.findOne({
    user: req.user._id,
    status: { $in: ["pending", "missed"] },
    scheduledFor: { $lte: now },
  })
    .populate("medicine", "name dose alarmEnabled photoUrl takeWith")
    .sort({ scheduledFor: 1 });

  if (!log || !log.medicine?.alarmEnabled) return res.json({ due: null });

  res.json({
    due: {
      logId: String(log._id),
      medicineName: log.medicine.name,
      dose: log.medicine.dose || "",
      slot: log.slot,
      photoUrl: log.medicine.photoUrl || "",
      scheduledFor: log.scheduledFor,
      overdue: log.status === "missed",
    },
  });
});

// ============================================================
// LOG ACTIONS (Taken / Skip / Snooze 10 min)
// ============================================================
const markLogTaken = asyncHandler(async (req, res) => {
  const log = await MedicineLog.findOne({ _id: req.params.logId, user: req.user._id });
  if (!log) return res.status(404).json({ message: "Dose not found." });

  log.status = "taken";
  log.takenAt = new Date();
  log.snoozedUntil = null;
  await log.save();

  const compliment = await celebrateIfDayComplete(req.user._id);
  res.json({ log, dayCompleted: !!compliment, compliment });
});

const markLogSkipped = asyncHandler(async (req, res) => {
  const log = await MedicineLog.findOne({ _id: req.params.logId, user: req.user._id });
  if (!log) return res.status(404).json({ message: "Dose not found." });

  log.status = "skipped";
  await log.save();
  res.json({ log });
});

const snoozeLog = asyncHandler(async (req, res) => {
  const log = await MedicineLog.findOne({ _id: req.params.logId, user: req.user._id });
  if (!log) return res.status(404).json({ message: "Dose not found." });

  log.snoozedUntil = new Date(Date.now() + 10 * 60000);
  log.notifiedAt = null; // lets the cron re-notify once the snooze expires
  await log.save();
  res.json({ log });
});

// Fixes a mistaken tap — puts a wrongly-marked "missed"/"skipped" dose
// back to "pending" so it can be acted on again (and re-notified by the cron).
const undoLog = asyncHandler(async (req, res) => {
  const log = await MedicineLog.findOne({ _id: req.params.logId, user: req.user._id });
  if (!log) return res.status(404).json({ message: "Dose not found." });
  if (!["missed", "skipped"].includes(log.status)) {
    return res.status(400).json({ message: "Only a missed or skipped dose can be undone." });
  }

  log.status = "pending";
  log.takenAt = null;
  log.snoozedUntil = null;
  log.notifiedAt = null;
  await log.save();
  res.json({ log });
});

module.exports = {
  getOptions,
  getMealPreferenceHandler,
  saveMealPreference,
  createMedicine,
  listMedicines,
  getMedicine,
  updateMedicine,
  deleteMedicine,
  listToday,
  listHistory,
  listTracker,
  getLog,
  getDueNow,
  markLogTaken,
  markLogSkipped,
  snoozeLog,
  undoLog,
};
