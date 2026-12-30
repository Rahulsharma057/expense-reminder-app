const cron = require("node-cron");
const Medicine = require("../models/Medicine");
const MedicineLog = require("../models/MedicineLog");
const { sendPushToUser } = require("../utils/webPush");
const { getIO } = require("../utils/socket");
const {
  todayDateOnly,
  getMealPreference,
  ensureLogsForMedicineToday,
} = require("../services/medicineScheduleService");
const { pickDueTitle } = require("../config/medicineMessages");
const { SLOTS, TAKE_WITH } = require("../data/medicineOptions");

const SLOT_LABEL = Object.fromEntries(SLOTS.map((s) => [s.code, s.label]));
const TAKE_WITH_LABEL = Object.fromEntries(TAKE_WITH.map((t) => [t.code, t.label]));

// ==========================================================
// MEDICINE REMINDER CRON — separate from every other reminder/cron job
// in jobs/. Runs every minute:
//   1. Makes sure today's dose log exists for every active medicine.
//   2. Pushes + socket-emits for any dose that's due (or whose snooze
//      just expired), and auto-marks anything 2+ hours overdue "missed".
// ==========================================================

const RENOTIFY_GAP_MS = 5 * 60 * 1000; // don't re-push the same still-pending dose more than once per 5 min
const MISSED_AFTER_MS = 2 * 60 * 60 * 1000; // 2 hours overdue with no response -> missed

const ensureTodaysLogs = async () => {
  const today = todayDateOnly();
  const medicines = await Medicine.find({ active: true }).lean();
  const mealPrefCache = new Map();

  for (const medicine of medicines) {
    const key = String(medicine.createdBy);
    if (!mealPrefCache.has(key)) {
      mealPrefCache.set(key, await getMealPreference(medicine.createdBy));
    }
    await ensureLogsForMedicineToday(medicine, mealPrefCache.get(key), today);
  }
};

const notifyDueLogs = async () => {
  const now = new Date();

  const due = await MedicineLog.find({
    status: "pending",
    $or: [
      { snoozedUntil: { $lte: now } },
      { snoozedUntil: null, scheduledFor: { $lte: now } },
    ],
  }).populate("medicine", "name dose alarmEnabled photoUrl takeWith");

  for (const log of due) {
    if (!log.medicine) continue; // medicine was deleted after this log was created

    const dueSince = log.snoozedUntil || log.scheduledFor;
    if (now - dueSince > MISSED_AFTER_MS) {
      log.status = "missed";
      await log.save();
      continue;
    }

    if (log.notifiedAt && now - log.notifiedAt < RENOTIFY_GAP_MS) continue;

    const payload = {
      logId: String(log._id),
      medicineName: log.medicine.name,
      dose: log.medicine.dose || "",
      slot: log.slot,
      photoUrl: log.medicine.photoUrl || "",
      scheduledFor: log.scheduledFor,
    };

    const takeWithLabel = TAKE_WITH_LABEL[log.medicine.takeWith] || "";
    const timeLabel = new Date(log.scheduledFor).toLocaleTimeString("en-IN", { hour: "2-digit", minute: "2-digit" });
    const bodyParts = [
      `${SLOT_LABEL[log.slot] || log.slot} · ${timeLabel}`,
      log.medicine.dose || "",
      takeWithLabel && takeWithLabel !== "Nothing" ? `with ${takeWithLabel}` : "",
    ].filter(Boolean);

    sendPushToUser(log.user, {
      title: `${pickDueTitle()} — ${log.medicine.name}`,
      body: bodyParts.join(" · "),
      url: "/medicine-reminders",
      tag: `medicine-${log._id}`,
      notificationType: log.medicine.alarmEnabled ? "medicine-alarm" : "medicine",
      avatarUrl: log.medicine.photoUrl || "",
      ...payload,
    }).catch((e) => console.error("[medicineReminderCron] push failed:", e.message));

    const io = getIO();
    if (io && log.medicine.alarmEnabled) {
      io.to(String(log.user)).emit("medicine-due", payload);
    }

    log.notifiedAt = now;
    await log.save();
  }
};

const startMedicineReminderCron = () => {
  cron.schedule("* * * * *", () => {
    ensureTodaysLogs()
      .then(notifyDueLogs)
      .catch((err) => console.error("[medicineReminderCron] tick failed:", err.message));
  });
  console.log("✅ Medicine reminder cron scheduled (every 1 min)");
};

module.exports = { startMedicineReminderCron };
