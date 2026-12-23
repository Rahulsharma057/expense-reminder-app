const express = require("express");
const router = express.Router();
const {
  createExpense, bulkCreateExpenses, listExpenses, getExpense, updateExpense, deleteExpense, suggestRecipients,
  exportExcel, previewExcelImport, reportPdf, invoicePdf, updateClaimStatus, bulkUpdateClaimStatus,
} = require("../controllers/expenseController");
const { protect } = require("../middleware/auth");
const upload = require("../middleware/upload");
const { uploadExcel } = require("../middleware/upload");

router.use(protect);

router.get("/suggestions/recipients", suggestRecipients);
router.get("/export/excel", exportExcel);
// Step 1 of 2: parse the file and return the rows (no DB write). The
// frontend shows them in a confirm dialog with per-row photo upload,
// then POSTs the (possibly edited) rows to /expenses/bulk to actually save.
router.post("/import/excel/preview", uploadExcel.single("file"), previewExcelImport);
router.get("/report/pdf", reportPdf);
router.patch("/bulk/claim", bulkUpdateClaimStatus); // "/:id/claim" se PEHLE, warna "bulk" ko id samajh lega

router.get("/", listExpenses);
router.post("/", upload.array("billPhotos", 5), createExpense);
router.post("/bulk", upload.any(), bulkCreateExpenses);

router.get("/:id/invoice", invoicePdf);
router.patch("/:id/claim", updateClaimStatus);
router.get("/:id", getExpense);
router.put("/:id", upload.array("billPhotos", 5), updateExpense);
router.delete("/:id", deleteExpense);

module.exports = router;