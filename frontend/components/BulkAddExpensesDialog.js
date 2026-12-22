"use client";

import { useEffect, useRef, useState } from "react";
import {
  Dialog, DialogTitle, DialogContent, DialogActions, Button, IconButton,
  Table, TableHead, TableBody, TableRow, TableCell, TextField, MenuItem,
  Autocomplete, Typography, Stack, Box, Tooltip, Chip,
} from "@mui/material";
import AddCircleOutlineRoundedIcon from "@mui/icons-material/AddCircleOutlineRounded";
import DeleteOutlineRoundedIcon from "@mui/icons-material/DeleteOutlineRounded";
import AddAPhotoRoundedIcon from "@mui/icons-material/AddAPhotoRounded";
import { toast } from "react-toastify";
import api from "../lib/api";

const MODES = ["Cash", "PhonePe", "Bank Transfer", "Other"];
const MAX_PHOTOS = 5;

const today = () => new Date().toISOString().slice(0, 10);

const blankRow = () => ({
  recipientName: "", amount: "", date: today(), mode: "Cash", reason: "", photos: [],
});

const getErrorMessage = (error, fallback) => error?.response?.data?.message || error?.message || fallback;

export default function BulkAddExpensesDialog({ open, onClose, onSaved }) {
  const [rows, setRows] = useState([blankRow(), blankRow(), blankRow()]);
  const [recipientOptions, setRecipientOptions] = useState([]);
  const [saving, setSaving] = useState(false);
  const [rowErrors, setRowErrors] = useState({});
  const fileInputRefs = useRef({});

  useEffect(() => {
    if (!open) return;
    setRows([blankRow(), blankRow(), blankRow()]);
    setRowErrors({});
    api.get("/expenses/suggestions/recipients").then((res) => setRecipientOptions(res.data || [])).catch(() => {});
  }, [open]);

  const updateRow = (index, field, value) => {
    setRows((prev) => prev.map((row, i) => (i === index ? { ...row, [field]: value } : row)));
  };

  const addRow = () => setRows((prev) => [...prev, blankRow()]);

  const removeRow = (index) => setRows((prev) => prev.filter((_, i) => i !== index));

  const pickPhotos = (index, fileList) => {
    const incoming = Array.from(fileList || []);
    if (!incoming.length) return;

    setRows((prev) => prev.map((row, i) => {
      if (i !== index) return row;
      const spaceLeft = MAX_PHOTOS - row.photos.length;
      if (spaceLeft <= 0) {
        toast.error(`You can attach at most ${MAX_PHOTOS} photos per row`);
        return row;
      }
      if (incoming.length > spaceLeft) {
        toast.error(`Only ${spaceLeft} more photo(s) can be added to this row (max ${MAX_PHOTOS})`);
      }
      return { ...row, photos: [...row.photos, ...incoming.slice(0, spaceLeft)] };
    }));
  };

  const removePhoto = (index, photoIndex) => {
    setRows((prev) => prev.map((row, i) => (
      i === index ? { ...row, photos: row.photos.filter((_, p) => p !== photoIndex) } : row
    )));
  };

  const total = rows.reduce((sum, row) => sum + (Number(row.amount) || 0), 0);

  const handleClose = () => {
    if (saving) return;
    onClose();
  };

  const handleSave = async () => {
    const filled = rows.filter((row) => row.recipientName.trim() || row.amount);
    if (!filled.length) return toast.error("Add at least one expense row");

    const formData = new FormData();
    const plainRows = rows.map(({ photos, ...rest }) => rest);
    formData.append("expensesData", JSON.stringify(plainRows));
    rows.forEach((row, index) => {
      row.photos.forEach((file) => formData.append(`row_${index}_photo`, file));
    });

    try {
      setSaving(true);
      setRowErrors({});
      const res = await api.post("/expenses/bulk", formData, { headers: { "Content-Type": "multipart/form-data" } });
      toast.success(res.data.message || "Expenses saved");
      onSaved?.();
      onClose();
    } catch (error) {
      const errors = error?.response?.data?.errors;
      if (Array.isArray(errors) && errors.length) {
        const byRow = {};
        errors.forEach((e) => { byRow[e.row - 1] = e.reason; });
        setRowErrors(byRow);
      }
      toast.error(getErrorMessage(error, "Could not save these expenses"));
    } finally {
      setSaving(false);
    }
  };

  return (
    <Dialog open={open} onClose={handleClose} fullWidth maxWidth="lg" PaperProps={{ sx: { borderRadius: 3 } }}>
      <DialogTitle sx={{ fontWeight: 800 }}>Add Multiple Expenses</DialogTitle>
      <DialogContent>
        <Typography sx={{ fontSize: 12.5, color: "text.secondary", mb: 1.5 }}>
          Fill in as many rows as you need, then save them all at once. A blank row is ignored —
          no need to delete the extras.
        </Typography>

        <Box sx={{ overflowX: "auto" }}>
          <Table size="small" sx={{ minWidth: 920 }}>
            <TableHead>
              <TableRow>
                <TableCell sx={{ fontWeight: 700, fontSize: 11 }}>Recipient</TableCell>
                <TableCell sx={{ fontWeight: 700, fontSize: 11, width: 110 }}>Amount</TableCell>
                <TableCell sx={{ fontWeight: 700, fontSize: 11, width: 150 }}>Date</TableCell>
                <TableCell sx={{ fontWeight: 700, fontSize: 11, width: 140 }}>Mode</TableCell>
                <TableCell sx={{ fontWeight: 700, fontSize: 11 }}>Reason</TableCell>
                <TableCell sx={{ fontWeight: 700, fontSize: 11, width: 150 }}>Screenshot</TableCell>
                <TableCell sx={{ width: 40 }} />
              </TableRow>
            </TableHead>
            <TableBody>
              {rows.map((row, index) => (
                <TableRow key={index}>
                  <TableCell sx={{ verticalAlign: "top", pt: 1 }}>
                    <Autocomplete
                      freeSolo
                      size="small"
                      options={recipientOptions}
                      value={row.recipientName}
                      onInputChange={(_e, value) => updateRow(index, "recipientName", value)}
                      renderInput={(params) => (
                        <TextField
                          {...params}
                          placeholder="Recipient name"
                          error={Boolean(rowErrors[index])}
                          helperText={rowErrors[index] || ""}
                        />
                      )}
                    />
                  </TableCell>
                  <TableCell sx={{ verticalAlign: "top", pt: 1 }}>
                    <TextField
                      size="small" type="number" placeholder="0"
                      value={row.amount}
                      onChange={(e) => updateRow(index, "amount", e.target.value)}
                    />
                  </TableCell>
                  <TableCell sx={{ verticalAlign: "top", pt: 1 }}>
                    <TextField
                      size="small" type="date"
                      value={row.date}
                      onChange={(e) => updateRow(index, "date", e.target.value)}
                    />
                  </TableCell>
                  <TableCell sx={{ verticalAlign: "top", pt: 1 }}>
                    <TextField
                      select size="small"
                      value={row.mode}
                      onChange={(e) => updateRow(index, "mode", e.target.value)}
                    >
                      {MODES.map((m) => <MenuItem key={m} value={m}>{m}</MenuItem>)}
                    </TextField>
                  </TableCell>
                  <TableCell sx={{ verticalAlign: "top", pt: 1 }}>
                    <TextField
                      size="small" placeholder="Reason (optional)"
                      value={row.reason}
                      onChange={(e) => updateRow(index, "reason", e.target.value)}
                    />
                  </TableCell>
                  <TableCell sx={{ verticalAlign: "top", pt: 0.5 }}>
                    <input
                      ref={(el) => { fileInputRefs.current[index] = el; }}
                      type="file" accept="image/*" multiple hidden
                      onChange={(e) => { pickPhotos(index, e.target.files); e.target.value = ""; }}
                    />
                    <Tooltip title="Attach screenshot / bill photo">
                      <span>
                        <IconButton
                          size="small"
                          onClick={() => fileInputRefs.current[index]?.click()}
                          disabled={row.photos.length >= MAX_PHOTOS}
                          sx={{ color: "primary.main" }}
                        >
                          <AddAPhotoRoundedIcon fontSize="small" />
                        </IconButton>
                      </span>
                    </Tooltip>
                    {row.photos.length > 0 && (
                      <Stack direction="row" spacing={0.4} flexWrap="wrap" rowGap={0.4} sx={{ mt: 0.3, maxWidth: 150 }}>
                        {row.photos.map((file, photoIndex) => (
                          <Chip
                            key={photoIndex}
                            size="small"
                            label={file.name.length > 10 ? `${file.name.slice(0, 9)}…` : file.name}
                            onDelete={() => removePhoto(index, photoIndex)}
                            sx={{ height: 20, fontSize: 9.5, maxWidth: 140 }}
                          />
                        ))}
                      </Stack>
                    )}
                  </TableCell>
                  <TableCell sx={{ verticalAlign: "top", pt: 1 }}>
                    <Tooltip title="Remove row">
                      <span>
                        <IconButton size="small" onClick={() => removeRow(index)} disabled={rows.length === 1} sx={{ color: "#B42318" }}>
                          <DeleteOutlineRoundedIcon fontSize="small" />
                        </IconButton>
                      </span>
                    </Tooltip>
                  </TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </Box>

        <Button size="small" startIcon={<AddCircleOutlineRoundedIcon />} onClick={addRow} sx={{ mt: 1.25, textTransform: "none", fontWeight: 700 }}>
          Add Row
        </Button>

        <Stack direction="row" justifyContent="flex-end" sx={{ mt: 1.5 }}>
          <Typography sx={{ fontSize: 13, fontWeight: 700 }}>
            Total: ₹{total.toLocaleString("en-IN")}
          </Typography>
        </Stack>
      </DialogContent>
      <DialogActions sx={{ px: 3, pb: 2.5 }}>
        <Button onClick={handleClose} disabled={saving} sx={{ textTransform: "none", fontWeight: 700 }}>Cancel</Button>
        <Button variant="contained" onClick={handleSave} disabled={saving} sx={{ borderRadius: 2, textTransform: "none", fontWeight: 700 }}>
          {saving ? "Saving..." : "Save All"}
        </Button>
      </DialogActions>
    </Dialog>
  );
}
