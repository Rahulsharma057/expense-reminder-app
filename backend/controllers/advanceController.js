const PDFDocument = require("pdfkit");
const Advance = require("../models/Advance");
const Expense = require("../models/Expense");
const { asyncHandler } = require("../middleware/errorHandler");

const TYPES = ["Advance", "Reimbursement", "Adjustment"];

/*
=============================================================
CREATE — "company ne itna paisa de diya", or a correction/
settlement entry. `amount` can be negative (money going back out,
or reverting an earlier entry that was wrong).
=============================================================
*/

const createAdvance = asyncHandler(async (req, res) => {
  const { amount, type, date, note } = req.body;
  const parsedAmount = Number(amount);

  if (!amount || Number.isNaN(parsedAmount) || parsedAmount === 0) {
    return res.status(400).json({ message: "Enter a valid (non-zero) amount." });
  }

  const advance = await Advance.create({
    amount: parsedAmount,
    type: TYPES.includes(type) ? type : "Advance",
    date: date ? new Date(date) : new Date(),
    note: note?.trim() || "",
    createdBy: req.user._id,
  });

  return res.status(201).json(advance);
});

/*
=============================================================
LIST — current user's advance history, newest first
=============================================================
*/

const listAdvances = asyncHandler(async (req, res) => {
  const advances = await Advance.find({ createdBy: req.user._id }).sort({ date: -1, createdAt: -1 });
  return res.json(advances);
});

/*
=============================================================
SUMMARY — total advanced (including any +/- adjustments and
reimbursements), total spent (all expenses, since advance money is
simply being drawn down as it's used), and the running balance.
Negative balance = spent more than was ever advanced.
=============================================================
*/

const getAdvanceSummary = asyncHandler(async (req, res) => {
  const [advanceAgg, expenseAgg] = await Promise.all([
    Advance.aggregate([
      { $match: { createdBy: req.user._id } },
      { $group: { _id: null, sum: { $sum: "$amount" } } },
    ]),
    Expense.aggregate([
      { $match: { createdBy: req.user._id } },
      { $group: { _id: null, sum: { $sum: "$amount" } } },
    ]),
  ]);

  const totalAdvance = advanceAgg[0]?.sum || 0;
  const totalSpent = expenseAgg[0]?.sum || 0;

  return res.json({
    totalAdvance,
    totalSpent,
    balance: totalAdvance - totalSpent,
  });
});

/*
=============================================================
DELETE — also how an entry gets "reverted": remove it and its
effect on the running balance disappears with it.
=============================================================
*/

const deleteAdvance = asyncHandler(async (req, res) => {
  const advance = await Advance.findOne({ _id: req.params.id, createdBy: req.user._id });

  if (!advance) {
    return res.status(404).json({ message: "Advance entry not found." });
  }

  await advance.deleteOne();

  return res.json({ message: "Advance entry deleted.", id: req.params.id });
});

/*
=============================================================
PDF REPORT — full advance/adjustment history plus the current
summary, same visual style as the expense report.
=============================================================
*/

const getAdvanceReportPdf = asyncHandler(async (req, res) => {
  const [entries, expenseAgg] = await Promise.all([
    Advance.find({ createdBy: req.user._id }).sort({ date: 1 }),
    Expense.aggregate([
      { $match: { createdBy: req.user._id } },
      { $group: { _id: null, sum: { $sum: "$amount" } } },
    ]),
  ]);

  const totalAdvance = entries.reduce((sum, entry) => sum + entry.amount, 0);
  const totalSpent = expenseAgg[0]?.sum || 0;
  const balance = totalAdvance - totalSpent;

  const doc = new PDFDocument({ margin: 40, size: "A4" });

  res.setHeader("Content-Type", "application/pdf");
  res.setHeader("Content-Disposition", 'attachment; filename="company_advance_report.pdf"');

  doc.pipe(res);

  doc.fontSize(18).fillColor("#5B21B6").text("Company Advance Report", { align: "center" });
  doc.moveDown(0.3);
  doc.fontSize(9.5).fillColor("#777").text(`Generated: ${new Date().toLocaleString("en-IN")}`, { align: "center" });
  doc.moveDown(1);

  doc.fontSize(11).fillColor("#15803D").text(`Total Advance / Adjustments: Rs. ${totalAdvance.toLocaleString("en-IN")}`, { align: "center" });
  doc.fontSize(11).fillColor("#B45309").text(`Total Spent: Rs. ${totalSpent.toLocaleString("en-IN")}`, { align: "center" });
  doc
    .fontSize(13)
    .fillColor(balance < 0 ? "#B42318" : "#15803D")
    .text(`Balance: ${balance < 0 ? "-" : ""}Rs. ${Math.abs(balance).toLocaleString("en-IN")}`, { align: "center" });

  doc.moveDown(1.2);

  const tableTop = doc.y;
  const colX = { date: 40, type: 115, amount: 225, note: 330 };

  doc.rect(40, tableTop, 515, 20).fill("#7C3AED");
  doc.fillColor("#FFFFFF").fontSize(9);
  doc.text("Date", colX.date + 3, tableTop + 5);
  doc.text("Type", colX.type + 3, tableTop + 5);
  doc.text("Amount", colX.amount + 3, tableTop + 5);
  doc.text("Note", colX.note + 3, tableTop + 5);

  let y = tableTop + 24;

  if (!entries.length) {
    doc.fillColor("#777").fontSize(9.5).text("No advance entries yet.", colX.date + 3, y);
  }

  entries.forEach((entry, index) => {
    if (y > 760) {
      doc.addPage();
      y = 40;
    }

    if (index % 2 === 0) {
      doc.rect(40, y - 3, 515, 18).fill("#F5F3FF");
    }

    doc.fillColor("#222").fontSize(8.5);
    doc.text(new Date(entry.date).toLocaleDateString("en-IN"), colX.date + 3, y);
    doc.text(entry.type, colX.type + 3, y);
    doc.text(`${entry.amount < 0 ? "-" : ""}Rs. ${Math.abs(entry.amount).toLocaleString("en-IN")}`, colX.amount + 3, y);
    doc.text(entry.note || "-", colX.note + 3, y, { width: 220 });

    y += 18;
  });

  doc.end();
});

module.exports = {
  createAdvance,
  listAdvances,
  getAdvanceSummary,
  deleteAdvance,
  getAdvanceReportPdf,
};
