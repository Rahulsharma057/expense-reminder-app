const express = require("express");
const router = express.Router();
const { protect } = require("../middleware/auth");
const { uploadMedicinePhoto } = require("../middleware/upload");
const {
  getOptions, getMealPreferenceHandler, saveMealPreference,
  createMedicine, listMedicines, getMedicine, updateMedicine, deleteMedicine,
  listToday, listHistory, listTracker, getLog, getDueNow,
  markLogTaken, markLogSkipped, snoozeLog, undoLog,
} = require("../controllers/medicineController");

router.use(protect);

router.get("/options", getOptions);

router.get("/meal-preference", getMealPreferenceHandler);
router.put("/meal-preference", saveMealPreference);

// Must come before "/:id" below — otherwise Express would treat
// "due-now" as a medicine id.
router.get("/due-now", getDueNow);

router.get("/today", listToday);
router.get("/history", listHistory);
router.get("/tracker", listTracker);

router.get("/", listMedicines);
router.post("/", uploadMedicinePhoto.single("photo"), createMedicine);
router.get("/:id", getMedicine);
router.patch("/:id", uploadMedicinePhoto.single("photo"), updateMedicine);
router.delete("/:id", deleteMedicine);

router.get("/logs/:logId", getLog);
router.post("/logs/:logId/taken", markLogTaken);
router.post("/logs/:logId/skip", markLogSkipped);
router.post("/logs/:logId/snooze", snoozeLog);
router.post("/logs/:logId/undo", undoLog);

module.exports = router;
