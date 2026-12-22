const express = require("express");
const router = express.Router();
const {
  createExpense, bulkCreateExpenses, listExpenses, getExpense, updateExpense, deleteExpense, suggestRecipients,
  exportExcel, importExcel, reportPdf, invoicePdf, updateClaimStatus, bulkUpdateClaimStatus,
} = require("../controllers/expenseController");
const { protect } = require("../middleware/auth");
const upload = require("../middleware/upload");
const { uploadExcel } = require("../middleware/upload");

router.use(protect);

router.get("/suggestions/recipients", suggestRecipients);
router.get("/export/excel", exportExcel);
router.post("/import/excel", uploadExcel.single("file"), importExcel);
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