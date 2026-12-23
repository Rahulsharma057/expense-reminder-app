const https = require("https");
const ExcelJS = require("exceljs");
const PDFDocument = require("pdfkit");

const Expense = require("../models/Expense");
const Recipient = require("../models/Recipient");
const { cloudinary } = require("../config/cloudinary");
const { asyncHandler } = require("../middleware/errorHandler");

const MAX_PHOTOS = 5;

/*
=============================================================
HELPER
=============================================================
*/

const getUserId = (req) => {
  return req.user?._id;
};

const getExpenseFilter = (req) => {
  return {
    createdBy: getUserId(req),
  };
};

/*
=============================================================
AUTO-SAVE RECIPIENT
=============================================================

Recipient is also linked to the logged-in user.

IMPORTANT:
Same recipient name can exist for different users.
=============================================================
*/

const upsertRecipient = async (name, userId) => {
  if (!name?.trim() || !userId) return;

  try {
    const nameLower = name.trim().toLowerCase();

    await Recipient.findOneAndUpdate(
      {
        nameLower,
        createdBy: userId,
      },
      {
        $setOnInsert: {
          name: name.trim(),
          nameLower,
          createdBy: userId,
        },
      },
      {
        upsert: true,
      }
    );
  } catch {
    // Non-critical.
  }
};

/*
=============================================================
CREATE EXPENSE
=============================================================
*/

const createExpense = asyncHandler(async (req, res) => {
  const {
    recipientName,
    amount,
    transactionId,
    date,
    reason,
    description,
    remarks,
    mode,
    paidByOther,
  } = req.body;

  if (!recipientName?.trim()) {
    return res.status(400).json({
      message: "Recipient name is required.",
    });
  }

  if (!amount || Number(amount) <= 0) {
    return res.status(400).json({
      message: "Enter a valid amount.",
    });
  }

  const files = req.files || [];

  if (files.length > MAX_PHOTOS) {
    return res.status(400).json({
      message: `You can attach at most ${MAX_PHOTOS} photos.`,
    });
  }

  const expense = await Expense.create({
    recipientName: recipientName.trim(),

    amount: Number(amount),

    transactionId: transactionId?.trim() || "",

    date: date ? new Date(date) : new Date(),

    reason: reason?.trim() || "",

    description: description || "",

    remarks: remarks || "",

    mode: mode || "Cash",

    paidByOther:
      mode === "Other"
        ? paidByOther?.trim() || ""
        : "",

    billPhotos: files.map((file) => ({
      url: file.path,
      publicId: file.filename,
    })),

    /*
     * VERY IMPORTANT
     * Expense belongs to currently logged-in user.
     */
    createdBy: req.user._id,
  });

  await upsertRecipient(
    recipientName,
    req.user._id
  );

  return res.status(201).json(expense);
});

/*
=============================================================
BULK CREATE (quick multi-row entry, with optional photos)
=============================================================

Table/spreadsheet-style "add several expenses at once" screen on the
frontend sends one multipart request: a JSON string of the row data
(`expensesData`), plus zero or more photo files per row, named
"row_<index>_photo" so each file can be matched back to its row.
Each row is validated independently; a row with both fields blank
(an unused extra row left in the table) is silently skipped rather
than treated as an error.
=============================================================
*/

const MODES_ENUM = ["PhonePe", "Bank Transfer", "Cash", "Other"];

const bulkCreateExpenses = asyncHandler(async (req, res) => {
  let rows;
  try {
    rows = JSON.parse(req.body.expensesData || "[]");
  } catch {
    return res.status(400).json({ message: "Could not read the submitted rows." });
  }

  if (!Array.isArray(rows) || !rows.length) {
    return res.status(400).json({ message: "No expense rows to save." });
  }

  // Group uploaded files by the row they belong to.
  const filesByRow = {};
  (req.files || []).forEach((file) => {
    const match = file.fieldname.match(/^row_(\d+)_photo$/);
    if (!match) return;
    const index = Number(match[1]);
    if (!filesByRow[index]) filesByRow[index] = [];
    filesByRow[index].push(file);
  });

  const toInsert = [];
  const errors = [];
  const recipientNames = new Set();

  rows.forEach((row, index) => {
    const recipientName = String(row?.recipientName ?? "").trim();
    const amount = Number(row?.amount);
    const rowFiles = filesByRow[index] || [];

    if (!recipientName && !row?.amount) return; // fully blank row — not an error

    if (!recipientName) {
      errors.push({ row: index + 1, reason: "Recipient name is required" });
      return;
    }

    if (!amount || amount <= 0) {
      errors.push({ row: index + 1, recipientName, reason: "Enter a valid amount" });
      return;
    }

    if (rowFiles.length > MAX_PHOTOS) {
      errors.push({ row: index + 1, recipientName, reason: `You can attach at most ${MAX_PHOTOS} photos per row` });
      return;
    }

    const mode = MODES_ENUM.includes(row?.mode) ? row.mode : "Cash";
    const parsedDate = row?.date ? new Date(row.date) : new Date();
    const date = Number.isNaN(parsedDate.getTime()) ? new Date() : parsedDate;

    toInsert.push({
      recipientName,
      amount,
      transactionId: String(row?.transactionId ?? "").trim(),
      date,
      reason: String(row?.reason ?? "").trim(),
      description: "",
      remarks: "",
      mode,
      paidByOther: mode === "Other" ? String(row?.paidByOther ?? "").trim() : "",
      billPhotos: rowFiles.map((file) => ({ url: file.path, publicId: file.filename })),
      createdBy: req.user._id,
    });

    recipientNames.add(recipientName);
  });

  if (!toInsert.length) {
    return res.status(400).json({ message: "No valid rows to save.", errors });
  }

  const created = await Expense.insertMany(toInsert);

  await Promise.all([...recipientNames].map((name) => upsertRecipient(name, req.user._id)));

  return res.status(201).json({
    message: `${created.length} expense${created.length !== 1 ? "s" : ""} saved${errors.length ? `, ${errors.length} row${errors.length !== 1 ? "s" : ""} skipped` : ""}.`,
    created: created.length,
    errors,
  });
});

/*
=============================================================
LIST EXPENSES
=============================================================

Only current user's expenses.
=============================================================
*/

const listExpenses = asyncHandler(async (req, res) => {
  const {
    search,
    mode,
    from,
    to,
    page = 1,
    limit = 20,
  } = req.query;

  /*
   * IMPORTANT:
   * Never start with {}
   */
  const filter = {
    createdBy: req.user._id,
  };

  if (search?.trim()) {
    const regex = new RegExp(
      search.trim(),
      "i"
    );

    filter.$or = [
      {
        recipientName: regex,
      },
      {
        reason: regex,
      },
      {
        transactionId: regex,
      },
    ];
  }

  if (mode) {
    filter.mode = mode;
  }

  if (from || to) {
    filter.date = {};

    if (from) {
      filter.date.$gte = new Date(from);
    }

    if (to) {
      filter.date.$lte = new Date(
        `${to}T23:59:59`
      );
    }
  }

  const pageNum = Math.max(
    parseInt(page, 10) || 1,
    1
  );

  const limitNum = Math.min(
    Math.max(
      parseInt(limit, 10) || 20,
      1
    ),
    100
  );

  const skip =
    (pageNum - 1) * limitNum;

  const [
    expenses,
    total,
    totalAmountAgg,
    claimStatusAgg,
  ] = await Promise.all([
    Expense.find(filter)
      .sort({
        date: -1,
        createdAt: -1,
      })
      .skip(skip)
      .limit(limitNum),

    Expense.countDocuments(filter),

    Expense.aggregate([
      {
        $match: filter,
      },
      {
        $group: {
          _id: null,
          sum: {
            $sum: "$amount",
          },
        },
      },
    ]),

    // Same filter, but grouped by claim status — lets the UI show
    // "Received/Claimed" vs "Not Claimed" totals alongside the grand
    // total, over the WHOLE filtered set (not just the current page).
    Expense.aggregate([
      {
        $match: filter,
      },
      {
        $group: {
          _id: "$claimStatus",
          sum: { $sum: "$amount" },
        },
      },
    ]),
  ]);

  let receivedOrClaimedTotal = 0;
  let notClaimedTotal = 0;

  claimStatusAgg.forEach((row) => {
    if (row._id === "Not Claimed") {
      notClaimedTotal += row.sum || 0;
    } else {
      // "Claimed" and "Received" both count as money that's been
      // accounted for; only "Not Claimed" is still pending.
      receivedOrClaimedTotal += row.sum || 0;
    }
  });

  return res.json({
    expenses,

    totalAmount:
      totalAmountAgg[0]?.sum || 0,

    receivedOrClaimedTotal,
    notClaimedTotal,

    pagination: {
      page: pageNum,
      limit: limitNum,
      total,
      totalPages: Math.max(
        Math.ceil(total / limitNum),
        1
      ),
    },
  });
});

/*
=============================================================
GET SINGLE EXPENSE
=============================================================

User can only open their own expense.
=============================================================
*/

const getExpense = asyncHandler(async (req, res) => {
  const expense = await Expense.findOne({
    _id: req.params.id,
    createdBy: req.user._id,
  });

  if (!expense) {
    return res.status(404).json({
      message: "Expense not found.",
    });
  }

  return res.json(expense);
});

/*
=============================================================
UPDATE EXPENSE
=============================================================
*/

const updateExpense = asyncHandler(async (req, res) => {
  const expense = await Expense.findOne({
    _id: req.params.id,
    createdBy: req.user._id,
  });

  if (!expense) {
    return res.status(404).json({
      message: "Expense not found.",
    });
  }

  const {
    recipientName,
    amount,
    transactionId,
    date,
    reason,
    description,
    remarks,
    mode,
    paidByOther,
    removedPhotoIds,
  } = req.body;

  if (recipientName !== undefined) {
    if (!recipientName?.trim()) {
      return res.status(400).json({
        message: "Recipient name is required.",
      });
    }

    expense.recipientName =
      recipientName.trim();
  }

  if (amount !== undefined) {
    if (Number(amount) <= 0) {
      return res.status(400).json({
        message: "Enter a valid amount.",
      });
    }

    expense.amount = Number(amount);
  }

  if (transactionId !== undefined) {
    expense.transactionId =
      transactionId.trim();
  }

  if (date !== undefined) {
    expense.date = new Date(date);
  }

  if (reason !== undefined) {
    expense.reason = reason.trim();
  }

  if (description !== undefined) {
    expense.description =
      description;
  }

  if (remarks !== undefined) {
    expense.remarks = remarks;
  }

  if (mode !== undefined) {
    expense.mode = mode;
  }

  expense.paidByOther =
    expense.mode === "Other"
      ? paidByOther?.trim() || ""
      : "";

  /*
  ===========================================================
  REMOVE PHOTOS
  ===========================================================
  */

  let idsToRemove = [];

  if (removedPhotoIds) {
    try {
      idsToRemove =
        JSON.parse(removedPhotoIds);

      if (!Array.isArray(idsToRemove)) {
        idsToRemove = [];
      }
    } catch {
      idsToRemove = [];
    }
  }

  if (idsToRemove.length) {
    await Promise.all(
      idsToRemove.map((publicId) =>
        cloudinary.uploader
          .destroy(publicId)
          .catch(() => {})
      )
    );

    expense.billPhotos =
      expense.billPhotos.filter(
        (photo) =>
          !idsToRemove.includes(
            photo.publicId
          )
      );
  }

  /*
  ===========================================================
  ADD NEW PHOTOS
  ===========================================================
  */

  const files = req.files || [];

  const newPhotos = files.map((file) => ({
    url: file.path,
    publicId: file.filename,
  }));

  if (
    expense.billPhotos.length +
      newPhotos.length >
    MAX_PHOTOS
  ) {
    return res.status(400).json({
      message: `You can attach at most ${MAX_PHOTOS} photos total.`,
    });
  }

  expense.billPhotos = [
    ...expense.billPhotos,
    ...newPhotos,
  ];

  await expense.save();

  if (recipientName !== undefined) {
    await upsertRecipient(
      recipientName,
      req.user._id
    );
  }

  return res.json(expense);
});

/*
=============================================================
DELETE EXPENSE
=============================================================
*/

const deleteExpense = asyncHandler(async (req, res) => {
  const expense = await Expense.findOne({
    _id: req.params.id,
    createdBy: req.user._id,
  });

  if (!expense) {
    return res.status(404).json({
      message: "Expense not found.",
    });
  }

  /*
   * Delete Cloudinary photos.
   */
  if (expense.billPhotos?.length) {
    await Promise.all(
      expense.billPhotos.map((photo) =>
        cloudinary.uploader
          .destroy(photo.publicId)
          .catch(() => {})
      )
    );
  }

  await expense.deleteOne();

  return res.json({
    message: "Expense deleted.",
    id: req.params.id,
  });
});

/*
=============================================================
RECIPIENT SUGGESTIONS
=============================================================

Only recipients belonging to current user.
=============================================================
*/

const suggestRecipients = asyncHandler(
  async (req, res) => {
    const recipients =
      await Recipient.find({
        createdBy: req.user._id,
      })
        .sort({
          name: 1,
        })
        .limit(50);

    if (recipients.length) {
      return res.json(
        recipients.map(
          (recipient) => recipient.name
        )
      );
    }

    /*
     * Fallback for old expense data.
     * Still restricted to current user.
     */
    const names =
      await Expense.distinct(
        "recipientName",
        {
          createdBy: req.user._id,
        }
      );

    return res.json(
      names.slice(0, 50)
    );
  }
);

/*
=============================================================
EXCEL COLUMNS
=============================================================
*/

const ALL_COLUMNS = {
  date: {
    header: "Date",
    width: 14,
    value: (expense) =>
      new Date(
        expense.date
      ).toLocaleDateString("en-IN"),
  },

  recipientName: {
    header: "Recipient",
    width: 24,
    value: (expense) =>
      expense.recipientName,
  },

  amount: {
    header: "Amount (Rs.)",
    width: 14,
    value: (expense) =>
      expense.amount,
  },

  mode: {
    header: "Paid Via",
    width: 16,
    value: (expense) =>
      expense.mode,
  },

  paidByOther: {
    header: "Paid By (Other)",
    width: 20,
    value: (expense) =>
      expense.paidByOther || "",
  },

  transactionId: {
    header: "Transaction ID",
    width: 20,
    value: (expense) =>
      expense.transactionId || "",
  },

  reason: {
    header: "Reason",
    width: 22,
    value: (expense) =>
      expense.reason || "",
  },

  description: {
    header: "Description",
    width: 30,
    value: (expense) =>
      expense.description || "",
  },

  remarks: {
    header: "Remarks",
    width: 30,
    value: (expense) =>
      expense.remarks || "",
  },

  createdAt: {
    header: "Added On",
    width: 18,
    value: (expense) =>
      new Date(
        expense.createdAt
      ).toLocaleString("en-IN"),
  },
};

/*
=============================================================
EXCEL EXPORT
=============================================================
*/

const exportExcel = asyncHandler(
  async (req, res) => {
    const {
      from,
      to,
      columns,
    } = req.query;

    /*
     * Current user only.
     */
    const filter = {
      createdBy: req.user._id,
    };

    if (from || to) {
      filter.date = {};

      if (from) {
        filter.date.$gte =
          new Date(from);
      }

      if (to) {
        filter.date.$lte =
          new Date(
            `${to}T23:59:59`
          );
      }
    }

    const selectedKeys = (
      columns
        ? columns.split(",")
        : Object.keys(ALL_COLUMNS)
    )
      .map((key) => key.trim())
      .filter(
        (key) => ALL_COLUMNS[key]
      );

    const keys = selectedKeys.length
      ? selectedKeys
      : Object.keys(ALL_COLUMNS);

    const expenses =
      await Expense.find(filter)
        .sort({
          date: 1,
        });

    const workbook =
      new ExcelJS.Workbook();

    const sheet =
      workbook.addWorksheet(
        "Expenses"
      );

    sheet.columns = keys.map(
      (key) => ({
        header:
          ALL_COLUMNS[key].header,
        key,
        width:
          ALL_COLUMNS[key].width,
      })
    );

    sheet.getRow(1).font = {
      bold: true,
      color: {
        argb: "FFFFFFFF",
      },
    };

    sheet.getRow(1).fill = {
      type: "pattern",
      pattern: "solid",
      fgColor: {
        argb: "FF7C3AED",
      },
    };

    let total = 0;

    expenses.forEach((expense) => {
      const row = {};

      keys.forEach((key) => {
        row[key] =
          ALL_COLUMNS[key].value(
            expense
          );
      });

      sheet.addRow(row);

      total +=
        Number(expense.amount) || 0;
    });

    sheet.addRow({});

    const totalRow =
      sheet.addRow({
        [keys[0]]: "TOTAL",

        ...(keys.includes("amount")
          ? {
              amount: total,
            }
          : {}),
      });

    totalRow.font = {
      bold: true,
    };

    const filename =
      `expenses_${from || "all"}_to_${to || "all"}.xlsx`;

    res.setHeader(
      "Content-Type",
      "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"
    );

    res.setHeader(
      "Content-Disposition",
      `attachment; filename="${filename}"`
    );

    await workbook.xlsx.write(res);

    res.end();
  }
);

/*
=============================================================
EXCEL IMPORT — PREVIEW (bulk upload, step 1 of 2)
=============================================================

Takes the same file the "Export" button produces (same column
headers), so the workflow is: export once to get the format,
add new rows below the existing ones (or in a fresh copy), then
import. This step ONLY parses and validates the file — it never
writes to the database. The frontend shows the parsed rows back
to the user in a confirmation dialog (with a chance to attach a
bill/screenshot photo to each row) before anything is saved; the
actual save happens through the same endpoint as "Add Multiple"
(POST /expenses/bulk), so a confirmed row and a manually-typed
bulk row are handled identically from that point on.

Rows whose "Transaction ID" matches an expense the user already
has are left out of the preview (not just skipped silently later),
so re-importing the same exported file twice doesn't surface
duplicates to confirm in the first place.
=============================================================
*/

// The "Export" button writes the Date column as a plain en-IN locale
// string (DD/MM/YYYY), not ISO — and `new Date("13/11/2026")` fails
// silently (either Invalid Date, or the wrong day for ambiguous dates
// like "01/02/2026"). Parse that format explicitly; a real Date (Excel
// may hand ExcelJS one if the cell is date-formatted) or an Excel
// serial-date number both pass through too.
const parseImportDate = (raw) => {
  if (raw instanceof Date && !Number.isNaN(raw.getTime())) return raw;

  if (typeof raw === "number") {
    const fromSerial = new Date(Date.UTC(1899, 11, 30) + raw * 86400000);
    return Number.isNaN(fromSerial.getTime()) ? null : fromSerial;
  }

  const str = String(raw ?? "").trim();
  if (!str) return null;

  const ddmmyyyy = str.match(/^(\d{1,2})[/-](\d{1,2})[/-](\d{4})$/);
  if (ddmmyyyy) {
    const [, d, m, y] = ddmmyyyy;
    const date = new Date(Number(y), Number(m) - 1, Number(d));
    if (!Number.isNaN(date.getTime())) return date;
  }

  const fallback = new Date(str);
  return Number.isNaN(fallback.getTime()) ? null : fallback;
};

const previewExcelImport = asyncHandler(async (req, res) => {
  if (!req.file) {
    return res.status(400).json({ message: "Please attach an Excel (.xlsx) file." });
  }

  const workbook = new ExcelJS.Workbook();
  await workbook.xlsx.load(req.file.buffer);
  const sheet = workbook.worksheets[0];

  if (!sheet || sheet.rowCount < 2) {
    return res.status(400).json({ message: "This file has no rows to import." });
  }

  // Match columns by header text (row 1), not position — so column
  // order/extra columns in the sheet don't matter, only the headers do.
  const colIndexToKey = {};
  sheet.getRow(1).eachCell((cell, colNumber) => {
    const text = String(cell.value || "").trim();
    const matchKey = Object.keys(ALL_COLUMNS).find((key) => ALL_COLUMNS[key].header === text);
    if (matchKey) colIndexToKey[colNumber] = matchKey;
  });

  const mappedKeys = Object.values(colIndexToKey);
  if (!mappedKeys.includes("recipientName") || !mappedKeys.includes("amount")) {
    return res.status(400).json({
      message: 'This doesn\'t look like an expense sheet — use "Export" first to get the correct column headers, then import that file.',
    });
  }

  const existingTxnIds = new Set(
    (
      await Expense.find({ createdBy: req.user._id, transactionId: { $ne: "" } })
        .select("transactionId")
        .lean()
    ).map((e) => e.transactionId)
  );

  const rows = [];
  const skipped = [];
  const MODES = ["PhonePe", "Bank Transfer", "Cash", "Other"];

  for (let rowNumber = 2; rowNumber <= sheet.rowCount; rowNumber++) {
    const row = sheet.getRow(rowNumber);
    const raw = {};
    row.eachCell({ includeEmpty: false }, (cell, colNumber) => {
      const key = colIndexToKey[colNumber];
      if (key) raw[key] = cell.value;
    });

    const recipientName = String(raw.recipientName ?? "").trim();
    // Blank rows and the "TOTAL" summary row the export adds are silently
    // skipped — they're not import errors, just not data rows.
    if (!recipientName || recipientName.toUpperCase() === "TOTAL") continue;

    const amount = Number(raw.amount);
    if (!amount || amount <= 0) {
      skipped.push({ row: rowNumber, recipientName, reason: "Missing or invalid amount" });
      continue;
    }

    const transactionId = String(raw.transactionId ?? "").trim();
    if (transactionId && existingTxnIds.has(transactionId)) {
      skipped.push({ row: rowNumber, recipientName, reason: "Already imported earlier (same Transaction ID)" });
      continue;
    }

    const date = parseImportDate(raw.date) || new Date();

    const mode = MODES.includes(raw.mode) ? raw.mode : "Cash";

    rows.push({
      recipientName,
      amount,
      transactionId,
      date: date.toISOString(),
      reason: String(raw.reason ?? "").trim(),
      description: String(raw.description ?? ""),
      remarks: String(raw.remarks ?? ""),
      mode,
      paidByOther: mode === "Other" ? String(raw.paidByOther ?? "").trim() : "",
    });

    // Guards against two rows in the same file sharing a Transaction ID.
    if (transactionId) existingTxnIds.add(transactionId);
  }

  if (!rows.length) {
    return res.status(400).json({ message: "No new rows to import — everything was blank, invalid, or already imported.", skipped });
  }

  return res.json({
    message: `${rows.length} row${rows.length !== 1 ? "s" : ""} ready to import${skipped.length ? `, ${skipped.length} row${skipped.length !== 1 ? "s" : ""} skipped` : ""}. Review below, attach bill photos if you have them, then confirm.`,
    rows,
    skipped,
  });
});

/*
=============================================================
DATE RANGE PDF REPORT
=============================================================
*/

const reportPdf = asyncHandler(
  async (req, res) => {
    const { from, to } =
      req.query;

    /*
     * Current user's expenses only.
     */
    const filter = {
      createdBy: req.user._id,
    };

    if (from || to) {
      filter.date = {};

      if (from) {
        filter.date.$gte =
          new Date(from);
      }

      if (to) {
        filter.date.$lte =
          new Date(
            `${to}T23:59:59`
          );
      }
    }

    const expenses =
      await Expense.find(filter)
        .sort({
          date: 1,
        });

    let total = 0;
    let receivedOrClaimedTotal = 0;
    let notClaimedTotal = 0;

    expenses.forEach((expense) => {
      const amount = Number(expense.amount) || 0;
      total += amount;
      if (expense.claimStatus === "Not Claimed") {
        notClaimedTotal += amount;
      } else {
        receivedOrClaimedTotal += amount;
      }
    });

    const doc = new PDFDocument({
      margin: 40,
      size: "A4",
    });

    const filename =
      `expense_report_${from || "all"}_to_${to || "all"}.pdf`;

    res.setHeader(
      "Content-Type",
      "application/pdf"
    );

    res.setHeader(
      "Content-Disposition",
      `attachment; filename="${filename}"`
    );

    doc.pipe(res);

    doc
      .fontSize(18)
      .fillColor("#5B21B6")
      .text("Expense Report", {
        align: "center",
      });

    doc.moveDown(0.3);

    doc
      .fontSize(10)
      .fillColor("#555")
      .text(
        `Period: ${
          from
            ? new Date(
                from
              ).toLocaleDateString(
                "en-IN"
              )
            : "Beginning"
        } - ${
          to
            ? new Date(
                to
              ).toLocaleDateString(
                "en-IN"
              )
            : "Today"
        }`,
        {
          align: "center",
        }
      );

    doc.moveDown(0.5);

    doc
      .fontSize(10)
      .fillColor("#15803D")
      .text(
        `Received / Claimed: Rs. ${receivedOrClaimedTotal.toLocaleString("en-IN")}`,
        { align: "center" }
      );

    doc
      .fontSize(10)
      .fillColor("#B45309")
      .text(
        `Not Received / Not Claimed: Rs. ${notClaimedTotal.toLocaleString("en-IN")}`,
        { align: "center" }
      );

    doc.moveDown(1);

    const tableTop =
      doc.y;

    const colX = {
      date: 40,
      recipient: 105,
      amount: 240,
      mode: 305,
      reason: 390,
    };

    doc
      .rect(
        40,
        tableTop,
        515,
        20
      )
      .fill("#7C3AED");

    doc
      .fillColor("#FFFFFF")
      .fontSize(9);

    doc.text(
      "Date",
      colX.date + 3,
      tableTop + 5
    );

    doc.text(
      "Recipient",
      colX.recipient + 3,
      tableTop + 5
    );

    doc.text(
      "Amount",
      colX.amount + 3,
      tableTop + 5
    );

    doc.text(
      "Mode",
      colX.mode + 3,
      tableTop + 5
    );

    doc.text(
      "Reason",
      colX.reason + 3,
      tableTop + 5
    );

    let y =
      tableTop + 24;

    expenses.forEach(
      (expense, index) => {
        if (y > 760) {
          doc.addPage();
          y = 40;
        }

        if (index % 2 === 0) {
          doc
            .rect(
              40,
              y - 3,
              515,
              18
            )
            .fill("#F5F3FF");
        }

        doc
          .fillColor("#222")
          .fontSize(8.5);

        doc.text(
          new Date(
            expense.date
          ).toLocaleDateString(
            "en-IN"
          ),
          colX.date + 3,
          y
        );

        doc.text(
          expense.recipientName,
          colX.recipient + 3,
          y,
          {
            width: 130,
          }
        );

        doc.text(
          `Rs. ${Number(
            expense.amount
          ).toLocaleString("en-IN")}`,
          colX.amount + 3,
          y
        );

        doc.text(
          expense.mode,
          colX.mode + 3,
          y
        );

        doc.text(
          expense.reason || "-",
          colX.reason + 3,
          y,
          {
            width: 120,
          }
        );

        y += 18;
      }
    );

    doc.moveDown(2);

    doc
      .moveTo(40, y + 5)
      .lineTo(555, y + 5)
      .stroke("#ccc");

    doc
      .fontSize(12)
      .fillColor("#5B21B6")
      .text(
        `Total: Rs. ${total.toLocaleString(
          "en-IN"
        )}`,
        40,
        y + 12,
        {
          align: "right",
          width: 515,
        }
      );

    doc
      .fontSize(9.5)
      .fillColor("#15803D")
      .text(
        `Received / Claimed: Rs. ${receivedOrClaimedTotal.toLocaleString("en-IN")}`,
        40,
        y + 30,
        { align: "right", width: 515 }
      );

    doc
      .fontSize(9.5)
      .fillColor("#B45309")
      .text(
        `Not Received / Not Claimed: Rs. ${notClaimedTotal.toLocaleString("en-IN")}`,
        40,
        y + 45,
        { align: "right", width: 515 }
      );

    /*
    =============================================================
    ATTACHED BILL / SLIP PHOTOS
    =============================================================

    One appendix section at the end of the report, each expense that
    has bill photos gets its own heading (date/recipient/amount) so
    a photo can be traced back to its row in the table above.
    =============================================================
    */

    const photoRows = expenses.flatMap((expense) =>
      (expense.billPhotos || []).map((photo) => ({ expense, photo }))
    );

    if (photoRows.length) {
      doc.addPage();

      doc
        .fontSize(14)
        .fillColor("#5B21B6")
        .font("Helvetica-Bold")
        .text("Attached Bill / Slip Photos", { align: "center" });

      doc.moveDown(1);

      const marginLeft = 40;
      const imageSize = 130;
      const detailsX = marginLeft + imageSize + 15;
      const detailsWidth = 515 - imageSize - 15;
      const rowGap = 12; // gap before the NEXT row — kept tight on purpose

      for (const { expense, photo } of photoRows) {
        if (doc.y + imageSize > 780) doc.addPage();

        let buffer;
        try {
          buffer = await fetchImageBuffer(photo.url);
        } catch {
          // Couldn't fetch this photo — skip it, the rest of the report still finishes.
          continue;
        }

        const rowTop = doc.y;

        // Left: the photo itself.
        doc.image(buffer, marginLeft, rowTop, { fit: [imageSize, imageSize] });

        // Right: that expense's details, lined up beside the photo.
        doc
          .fontSize(10.5)
          .fillColor("#222")
          .font("Helvetica-Bold")
          .text(expense.recipientName, detailsX, rowTop, { width: detailsWidth });

        doc
          .fontSize(9)
          .fillColor("#555")
          .font("Helvetica")
          .text(`Date: ${new Date(expense.date).toLocaleDateString("en-IN")}`, detailsX, doc.y + 3, { width: detailsWidth })
          .text(`Amount: Rs. ${Number(expense.amount).toLocaleString("en-IN")}`, detailsX, doc.y + 2, { width: detailsWidth });

        if (expense.reason) {
          doc.text(`Reason: ${expense.reason}`, detailsX, doc.y + 2, { width: detailsWidth });
        }

        // Next row starts right below the taller of the photo / details block.
        doc.x = marginLeft;
        doc.y = Math.max(rowTop + imageSize, doc.y) + rowGap;
      }
    }

    doc.end();
  }
);

/*
=============================================================
FETCH IMAGE
=============================================================
*/

const fetchImageBuffer = (url) =>
  new Promise(
    (resolve, reject) => {
      https
        .get(url, (response) => {
          const chunks = [];

          response.on(
            "data",
            (chunk) =>
              chunks.push(chunk)
          );

          response.on(
            "end",
            () =>
              resolve(
                Buffer.concat(chunks)
              )
          );
        })
        .on("error", reject);
    }
  );

/*
=============================================================
SINGLE EXPENSE INVOICE PDF
=============================================================
*/

const invoicePdf = asyncHandler(
  async (req, res) => {
    const expense =
      await Expense.findOne({
        _id: req.params.id,
        createdBy: req.user._id,
      });

    if (!expense) {
      return res.status(404).json({
        message: "Expense not found.",
      });
    }

    const doc =
      new PDFDocument({
        margin: 40,
        size: "A4",
      });

    res.setHeader(
      "Content-Type",
      "application/pdf"
    );

    res.setHeader(
      "Content-Disposition",
      `attachment; filename="invoice_${expense._id}.pdf"`
    );

    doc.pipe(res);

    doc
      .fontSize(20)
      .fillColor("#5B21B6")
      .text(
        "Expense Invoice",
        {
          align: "center",
        }
      );

    doc.moveDown(1);

    const rows = [
      [
        "Recipient",
        expense.recipientName,
      ],
      [
        "Amount",
        `Rs. ${Number(
          expense.amount
        ).toLocaleString("en-IN")}`,
      ],
      [
        "Date",
        new Date(
          expense.date
        ).toLocaleDateString(
          "en-IN"
        ),
      ],
      [
        "Paid Via",
        expense.mode === "Other"
          ? `Other (${
              expense.paidByOther ||
              "-"
            })`
          : expense.mode,
      ],
      [
        "Transaction ID",
        expense.transactionId ||
          "-",
      ],
      [
        "Reason",
        expense.reason || "-",
      ],
      [
        "Description",
        expense.description ||
          "-",
      ],
      [
        "Remarks",
        expense.remarks || "-",
      ],
    ];

    doc
      .fontSize(11)
      .fillColor("#222");

    rows.forEach(
      ([label, value]) => {
        doc
          .font("Helvetica-Bold")
          .text(
            `${label}: `,
            {
              continued: true,
            }
          );

        doc
          .font("Helvetica")
          .text(value);

        doc.moveDown(0.3);
      }
    );

    const photos =
      expense.billPhotos?.length
        ? expense.billPhotos
        : [];

    if (photos.length) {
      doc.moveDown(1);

      doc
        .fontSize(12)
        .font("Helvetica-Bold")
        .fillColor("#5B21B6")
        .text(
          "Attached Bill / Slip Photos"
        );

      doc.moveDown(0.5);

      for (const photo of photos) {
        try {
          const buffer =
            await fetchImageBuffer(
              photo.url
            );

          if (doc.y > 600) {
            doc.addPage();
          }

          doc.image(buffer, {
            fit: [250, 250],
            align: "center",
          });

          doc.moveDown(1);
        } catch {
          // Skip inaccessible photo.
        }
      }
    }

    doc.end();
  }
);

/*
=============================================================
CLAIM STATUS
=============================================================
*/

const updateClaimStatus =
  asyncHandler(
    async (req, res) => {
      const {
        claimStatus,
        expectedReturnDate,
        claimRemark,
      } = req.body;

      const expense =
        await Expense.findOne({
          _id: req.params.id,
          createdBy: req.user._id,
        });

      if (!expense) {
        return res.status(404).json({
          message:
            "Expense not found.",
        });
      }

      if (
        claimStatus !== undefined
      ) {
        expense.claimStatus =
          claimStatus;
      }

      if (
        expectedReturnDate !==
        undefined
      ) {
        expense.expectedReturnDate =
          expectedReturnDate
            ? new Date(
                expectedReturnDate
              )
            : null;
      }

      if (
        claimRemark !== undefined
      ) {
        expense.claimRemark =
          claimRemark;
      }

      await expense.save();

      return res.json(expense);
    }
  );

/*
=============================================================
BULK CLAIM STATUS
=============================================================
*/

const bulkUpdateClaimStatus =
  asyncHandler(
    async (req, res) => {
      const {
        ids,
        claimStatus,
      } = req.body;

      if (
        !Array.isArray(ids) ||
        !ids.length
      ) {
        return res.status(400).json({
          message:
            "No expenses selected.",
        });
      }

      if (!claimStatus) {
        return res.status(400).json({
          message:
            "Claim status is required.",
        });
      }

      /*
       * VERY IMPORTANT:
       * Only update selected expenses
       * belonging to current user.
       */
      const result =
        await Expense.updateMany(
          {
            _id: {
              $in: ids,
            },

            createdBy:
              req.user._id,
          },
          {
            $set: {
              claimStatus,
            },
          }
        );

      return res.json({
        message:
          "Claim status updated.",

        /*
         * Actual number updated,
         * not blindly ids.length.
         */
        updated:
          result.modifiedCount || 0,
      });
    }
  );

/*
=============================================================
EXPORTS
=============================================================
*/

module.exports = {
  createExpense,
  bulkCreateExpenses,
  listExpenses,
  getExpense,
  updateExpense,
  deleteExpense,
  suggestRecipients,
  exportExcel,
  previewExcelImport,
  reportPdf,
  invoicePdf,
  updateClaimStatus,
  bulkUpdateClaimStatus,
};