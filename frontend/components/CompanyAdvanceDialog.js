"use client";

import { useEffect, useState } from "react";
import {
  Dialog, DialogTitle, DialogContent, DialogActions, Button, IconButton,
  TextField, Typography, Stack, Box, Paper, CircularProgress, Tooltip, Divider,
  MenuItem, ToggleButton, ToggleButtonGroup, Chip,
} from "@mui/material";
import DeleteOutlineRoundedIcon from "@mui/icons-material/DeleteOutlineRounded";
import CloseIcon from "@mui/icons-material/Close";
import PictureAsPdfIcon from "@mui/icons-material/PictureAsPdf";
import { toast } from "react-toastify";
import api from "../lib/api";
import { downloadBlobResponse } from "../lib/download";

const today = () => new Date().toISOString().slice(0, 10);

const TYPES = ["Advance", "Reimbursement", "Adjustment"];
const TYPE_CHIP_COLOR = {
  Advance: { bg: "rgba(37,99,235,0.12)", color: "#2563EB" },
  Reimbursement: { bg: "rgba(21,128,61,0.12)", color: "#15803D" },
  Adjustment: { bg: "rgba(180,98,24,0.12)", color: "#B45309" },
};

const getErrorMessage = (error, fallback) => error?.response?.data?.message || error?.message || fallback;

export default function CompanyAdvanceDialog({ open, onClose, onChanged }) {
  const [summary, setSummary] = useState({ totalAdvance: 0, totalSpent: 0, balance: 0 });
  const [history, setHistory] = useState([]);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [reportDownloading, setReportDownloading] = useState(false);

  const [amount, setAmount] = useState("");
  const [sign, setSign] = useState("+");
  const [type, setType] = useState("Advance");
  const [date, setDate] = useState(today());
  const [note, setNote] = useState("");

  const load = () => {
    setLoading(true);
    Promise.all([
      api.get("/advances/summary"),
      api.get("/advances"),
    ])
      .then(([summaryRes, historyRes]) => {
        setSummary(summaryRes.data || { totalAdvance: 0, totalSpent: 0, balance: 0 });
        setHistory(historyRes.data || []);
      })
      .catch(() => toast.error("Could not load advance details"))
      .finally(() => setLoading(false));
  };

  useEffect(() => {
    if (!open) return;
    setAmount("");
    setSign("+");
    setType("Advance");
    setDate(today());
    setNote("");
    load();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open]);

  const handleAdd = async () => {
    if (!amount || Number(amount) <= 0) return toast.error("Enter a valid amount");

    try {
      setSaving(true);
      const signedAmount = sign === "-" ? -Number(amount) : Number(amount);
      await api.post("/advances", { amount: signedAmount, type, date, note });
      toast.success("Saved");
      setAmount("");
      setNote("");
      load();
      onChanged?.();
    } catch (error) {
      toast.error(getErrorMessage(error, "Could not save this entry"));
    } finally {
      setSaving(false);
    }
  };

  const handleDelete = async (entry) => {
    if (!window.confirm(`Revert this ${entry.type.toLowerCase()} entry of ₹${Math.abs(entry.amount).toLocaleString("en-IN")}?`)) return;
    try {
      await api.delete(`/advances/${entry._id}`);
      load();
      onChanged?.();
    } catch (error) {
      toast.error(getErrorMessage(error, "Could not revert this entry"));
    }
  };

  const handleReportDownload = async () => {
    setReportDownloading(true);
    try {
      const res = await api.get("/advances/report/pdf", { responseType: "blob" });
      downloadBlobResponse(res, "company_advance_report.pdf");
    } catch {
      toast.error("Could not download the report");
    } finally {
      setReportDownloading(false);
    }
  };

  const balanceColor = summary.balance < 0 ? "#B42318" : "#15803D";

  return (
    <Dialog open={open} onClose={onClose} fullWidth maxWidth="sm" PaperProps={{ sx: { borderRadius: 3 } }}>
      <DialogTitle sx={{ fontWeight: 800, display: "flex", justifyContent: "space-between", alignItems: "center" }}>
        Company Advance
        <IconButton size="small" onClick={onClose}><CloseIcon fontSize="small" /></IconButton>
      </DialogTitle>
      <DialogContent>
        {loading ? (
          <Stack alignItems="center" sx={{ py: 4 }}><CircularProgress size={28} /></Stack>
        ) : (
          <Stack spacing={2}>
            <Paper elevation={0} sx={{ p: 1.75, borderRadius: 2.5, border: "1px solid", borderColor: "divider", textAlign: "center" }}>
              <Typography sx={{ fontSize: 10.5, color: "text.secondary", fontWeight: 600, textTransform: "uppercase", letterSpacing: 0.4 }}>
                {summary.balance < 0 ? "In Minus (spent over advance)" : "Balance Left With You"}
              </Typography>
              <Typography sx={{ mt: 0.3, fontSize: 26, fontWeight: 800, color: balanceColor }}>
                {summary.balance < 0 ? "−" : ""}₹{Math.abs(summary.balance).toLocaleString("en-IN")}
              </Typography>
              <Stack direction="row" justifyContent="center" spacing={2} sx={{ mt: 1 }}>
                <Box>
                  <Typography sx={{ fontSize: 9.5, color: "text.secondary" }}>Advance / Adjustments</Typography>
                  <Typography sx={{ fontSize: 13, fontWeight: 700 }}>₹{summary.totalAdvance.toLocaleString("en-IN")}</Typography>
                </Box>
                <Box>
                  <Typography sx={{ fontSize: 9.5, color: "text.secondary" }}>Total Spent</Typography>
                  <Typography sx={{ fontSize: 13, fontWeight: 700 }}>₹{summary.totalSpent.toLocaleString("en-IN")}</Typography>
                </Box>
              </Stack>
              <Button
                size="small"
                startIcon={reportDownloading ? <CircularProgress size={13} /> : <PictureAsPdfIcon sx={{ fontSize: 16 }} />}
                onClick={handleReportDownload}
                disabled={reportDownloading}
                sx={{ mt: 1.25, textTransform: "none", fontWeight: 700, fontSize: 11.5 }}
              >
                Download Report (PDF)
              </Button>
            </Paper>

            <Box>
              <Typography sx={{ fontSize: 12.5, fontWeight: 700, mb: 1 }}>Add entry</Typography>

              <Stack direction="row" spacing={1} sx={{ mb: 1 }}>
                <ToggleButtonGroup
                  exclusive size="small" value={sign}
                  onChange={(_e, value) => value && setSign(value)}
                  sx={{ "& .MuiToggleButton-root": { px: 1.5, fontWeight: 800 } }}
                >
                  <ToggleButton value="+" sx={{ color: "#15803D" }}>+ Money In</ToggleButton>
                  <ToggleButton value="-" sx={{ color: "#B42318" }}>− Money Out</ToggleButton>
                </ToggleButtonGroup>
              </Stack>

              <Stack direction="row" spacing={1}>
                <TextField size="small" type="number" label="Amount" placeholder="0" value={amount} onChange={(e) => setAmount(e.target.value)} sx={{ flex: 1 }} />
                <TextField select size="small" label="Type" value={type} onChange={(e) => setType(e.target.value)} sx={{ flex: 1 }}>
                  {TYPES.map((t) => <MenuItem key={t} value={t}>{t}</MenuItem>)}
                </TextField>
              </Stack>
              <TextField size="small" fullWidth type="date" label="Date" value={date} onChange={(e) => setDate(e.target.value)} InputLabelProps={{ shrink: true }} sx={{ mt: 1 }} />
              <TextField size="small" fullWidth placeholder="Note (optional) — e.g. which claimed expense this settles" value={note} onChange={(e) => setNote(e.target.value)} sx={{ mt: 1 }} />
              <Button fullWidth variant="contained" onClick={handleAdd} disabled={saving} sx={{ mt: 1, borderRadius: 2, textTransform: "none", fontWeight: 700 }}>
                {saving ? "Saving..." : "Save Entry"}
              </Button>
            </Box>

            {history.length > 0 && (
              <>
                <Divider />
                <Box>
                  <Typography sx={{ fontSize: 12.5, fontWeight: 700, mb: 1 }}>History</Typography>
                  <Stack spacing={0.75} sx={{ maxHeight: 220, overflowY: "auto" }}>
                    {history.map((entry) => {
                      const typeColor = TYPE_CHIP_COLOR[entry.type] || TYPE_CHIP_COLOR.Advance;
                      return (
                        <Stack key={entry._id} direction="row" justifyContent="space-between" alignItems="center" sx={{ p: 1, borderRadius: 2, bgcolor: "rgba(0,0,0,0.02)" }}>
                          <Box sx={{ minWidth: 0 }}>
                            <Stack direction="row" spacing={0.6} alignItems="center">
                              <Typography sx={{ fontSize: 13, fontWeight: 700, color: entry.amount < 0 ? "#B42318" : "#15803D" }}>
                                {entry.amount < 0 ? "−" : "+"}₹{Math.abs(entry.amount).toLocaleString("en-IN")}
                              </Typography>
                              <Chip size="small" label={entry.type} sx={{ height: 18, fontSize: 9.5, fontWeight: 700, bgcolor: typeColor.bg, color: typeColor.color }} />
                            </Stack>
                            <Typography sx={{ fontSize: 10.5, color: "text.secondary" }}>
                              {new Date(entry.date).toLocaleDateString("en-IN")}{entry.note ? ` — ${entry.note}` : ""}
                            </Typography>
                          </Box>
                          <Tooltip title="Revert this entry">
                            <IconButton size="small" onClick={() => handleDelete(entry)} sx={{ color: "#B42318" }}>
                              <DeleteOutlineRoundedIcon fontSize="small" />
                            </IconButton>
                          </Tooltip>
                        </Stack>
                      );
                    })}
                  </Stack>
                </Box>
              </>
            )}
          </Stack>
        )}
      </DialogContent>
      <DialogActions sx={{ px: 3, pb: 2.5 }}>
        <Button onClick={onClose} sx={{ textTransform: "none", fontWeight: 700 }}>Close</Button>
      </DialogActions>
    </Dialog>
  );
}
