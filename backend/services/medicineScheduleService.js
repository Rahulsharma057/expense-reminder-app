const Medicine = require("../models/Medicine");
const MedicineLog = require("../models/MedicineLog");
const MealPreference = require("../models/MealPreference");

/*
=============================================================
MEDICINE SCHEDULING — shared by the cron job (jobs/medicineReminderCron.js)
and the "today" API (controllers/medicineController.js), so a dose's due
time is computed exactly the same way whether the cron creates today's
log first or the user opens the page first.
=============================================================
*/

const SLOT_MEAL_FIELD = { morning: "breakfastTime", afternoon: "lunchTime", night: "dinnerTime" };
const DEFAULT_MEAL_TIMES = { breakfastTime: "08:00", lunchTime: "13:00", dinnerTime: "20:00" };
const DEFAULT_EVENING_TIME = "17:00";
const DEFAULT_SLEEP_TIME = "22:30";

const todayDateOnly = () => {
  const d = new Date();
  d.setHours(0, 0, 0, 0);
  return d;
};

const parseHM = (hm) => {
  const [h, m] = String(hm || "00:00").split(":").map(Number);
  return { h: h || 0, m: m || 0 };
};

const combineDateTime = (dateOnly, hm) => {
  const { h, m } = parseHM(hm);
  const d = new Date(dateOnly);
  d.setHours(h, m, 0, 0);
  return d;
};

// "evening" has no linked meal — falls back to the medicine's own
// customTime, then a sensible default. "bedtime" is anchored to the
// user's sleepTime, shifted earlier by bedtimeOffsetMinutes — NOT a
// food-linked slot, so foodTiming/foodOffsetMinutes don't apply to it.
// Morning/afternoon/night are anchored to the user's meal times,
// shifted by foodTiming.
const computeSlotDueTime = (medicine, mealPref, slot, dateOnly) => {
  if (slot === "evening") {
    return combineDateTime(dateOnly, medicine.customTime || DEFAULT_EVENING_TIME);
  }
  if (slot === "bedtime") {
    const sleepTime = mealPref?.sleepTime || DEFAULT_SLEEP_TIME;
    const offsetMin = Number(medicine.bedtimeOffsetMinutes) || 0;
    return new Date(combineDateTime(dateOnly, sleepTime).getTime() - offsetMin * 60000);
  }
  const mealField = SLOT_MEAL_FIELD[slot];
  const mealTime = mealPref?.[mealField] || DEFAULT_MEAL_TIMES[mealField];
  let dt = combineDateTime(dateOnly, mealTime);
  const offsetMin = Number(medicine.foodOffsetMinutes) || 30;
  if (medicine.foodTiming === "before") dt = new Date(dt.getTime() - offsetMin * 60000);
  else if (medicine.foodTiming === "after") dt = new Date(dt.getTime() + offsetMin * 60000);
  return dt;
};

const getMealPreference = (userId) => MealPreference.findOne({ user: userId }).lean();

// Is `medicine` due at all on `dateOnly`, respecting startDate/endDate/
// durationDays and which days of the week it's taken on?
const isMedicineActiveOn = (medicine, dateOnly) => {
  if (!medicine.active) return false;
  const day = new Date(dateOnly);
  day.setHours(0, 0, 0, 0);

  const daysOfWeek = medicine.daysOfWeek?.length ? medicine.daysOfWeek : [0, 1, 2, 3, 4, 5, 6];
  if (!daysOfWeek.includes(day.getDay())) return false;

  const start = new Date(medicine.startDate);
  start.setHours(0, 0, 0, 0);
  if (day < start) return false;

  if (medicine.endDate) {
    const end = new Date(medicine.endDate);
    end.setHours(23, 59, 59, 999);
    if (day > end) return false;
  } else if (medicine.durationDays) {
    const end = new Date(start.getTime() + (medicine.durationDays - 1) * 86400000);
    end.setHours(23, 59, 59, 999);
    if (day > end) return false;
  }
  return true;
};

// Creates today's MedicineLog rows for one medicine (one per slot).
// A slot that already has a log today is skipped outright — not just
// de-duped by exact timestamp — so editing meal/sleep/bedtime-offset
// times mid-day can't spawn a second log for a slot already scheduled.
const ensureLogsForMedicineToday = async (medicine, mealPref, dateOnly) => {
  if (!isMedicineActiveOn(medicine, dateOnly) || !medicine.slots?.length) return;

  const tomorrow = new Date(dateOnly.getTime() + 86400000);
  const existing = await MedicineLog.find({
    medicine: medicine._id,
    scheduledFor: { $gte: dateOnly, $lt: tomorrow },
  }).select("slot").lean();
  const haveSlot = new Set(existing.map((l) => l.slot));

  for (const slot of medicine.slots) {
    if (haveSlot.has(slot)) continue;
    const scheduledFor = computeSlotDueTime(medicine, mealPref, slot, dateOnly);
    try {
      await MedicineLog.create({ medicine: medicine._id, user: medicine.createdBy, slot, scheduledFor });
    } catch (e) {
      if (e.code !== 11000) throw e; // 11000 = duplicate key, already created — fine
    }
  }
};

// Same as above, but for every active medicine belonging to one user —
// used by the "today" API so the page is correct even before the next
// cron tick.
const ensureTodaysLogsForUser = async (userId) => {
  const today = todayDateOnly();
  const [medicines, mealPref] = await Promise.all([
    Medicine.find({ createdBy: userId, active: true }).lean(),
    getMealPreference(userId),
  ]);
  for (const medicine of medicines) {
    try {
      await ensureLogsForMedicineToday(medicine, mealPref, today);
    } catch (e) {
      // One bad medicine (e.g. a stale/invalid slot) must not stop the
      // rest of this user's doses from being scheduled for today.
      console.error(`[medicineScheduleService] failed to ensure logs for medicine ${medicine._id}:`, e.message);
    }
  }
};

module.exports = {
  todayDateOnly,
  computeSlotDueTime,
  getMealPreference,
  isMedicineActiveOn,
  ensureLogsForMedicineToday,
  ensureTodaysLogsForUser,
};
