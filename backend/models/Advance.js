const mongoose = require("mongoose");

// Money the company hands over upfront to spend on its behalf (not a
// reimbursement — this is cash already "theirs" that just passes through
// the user). Expenses eat into this; the running balance is advances
// minus expenses, and can go negative when more has been spent than
// was ever advanced.
//
// `amount` can be negative — that's how a correction/revert or a
// "money going back to the company" entry is recorded, instead of a
// separate signed field. `type` is just a label for the history/report;
// it doesn't change how the amount is summed.

const advanceSchema = new mongoose.Schema(
  {
    amount: { type: Number, required: true },
    type: {
      type: String,
      enum: ["Advance", "Reimbursement", "Adjustment"],
      default: "Advance",
    },
    date: { type: Date, required: true, default: Date.now },
    note: { type: String, default: "", trim: true },

    createdBy: { type: mongoose.Schema.Types.ObjectId, ref: "User", required: true },
  },
  { timestamps: true }
);

advanceSchema.index({ createdBy: 1, date: -1 });

module.exports = mongoose.model("Advance", advanceSchema);
