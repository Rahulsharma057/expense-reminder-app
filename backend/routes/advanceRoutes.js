const express = require("express");
const router = express.Router();
const {
  createAdvance, listAdvances, getAdvanceSummary, deleteAdvance, getAdvanceReportPdf,
} = require("../controllers/advanceController");
const { protect } = require("../middleware/auth");

router.use(protect);

router.get("/summary", getAdvanceSummary);
router.get("/report/pdf", getAdvanceReportPdf);

router.get("/", listAdvances);
router.post("/", createAdvance);
router.delete("/:id", deleteAdvance);

module.exports = router;
