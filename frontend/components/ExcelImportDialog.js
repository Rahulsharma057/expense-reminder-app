"use client";

import { useRef, useState } from "react";
import {
  Dialog, DialogTitle, DialogContent, DialogActions, Button, IconButton,
  Stack, Typography, Box, Paper, CircularProgress, Chip, Tooltip,
  Table, TableHead, TableBody, TableRow, TableCell,
} from "@mui/material";
import UploadFileRoundedIcon from "@mui/icons-material/UploadFileRounded";
import DescriptionRoundedIcon from "@mui/icons-material/DescriptionRounded";
import AddAPhotoRoundedIcon from "@mui/icons-material/AddAPhotoRounded";
import { toast } from "react-toastify";
import api from "../lib/api";

const MAX_PHOTOS = 5;

const getErrorMessage = (error, fallback) => error?.response?.data?.message || error?.message || fallback;

export default function ExcelImportDialog({ open, onClose, onImported }) {
  const [file, setFile] = useState(null);
  const [parsing, setParsing] = useState(false);
  const [confirming, setConfirming] = useState(false);
  const [rows, setRows] = useState(null); // null = still on file-picker step
  const [skipped, setSkipped] = useState([]);
  const [rowErrors, setRowErrors] = useState({});
  const inputRef = useRef(null);
  const fileInputRefs = useRef({});

  const reset = () => {
    setFile(null);
    setRows(null);
    setSkipped([]);
    setRowErrors({});
  };

  const handleClose = () => {
    if (parsing || confirming) return;
    reset();
    onClose();
  };

  const pickFile = (f) => {
    if (!f) return;
    if (!/\.xlsx$/i.test(f.name)) {
      toast.error("Please choose a .xlsx file — the same one you get from \"Export\".");
      return;
    }
    setFile(f);
  };

  const handleParse = async () => {
    if (!file) return toast.error("Choose an Excel file first");

    const form = new FormData();
    form.append("file", file);

    try {
      setParsing(true);
      const res = await api.post("/expenses/import/excel/preview", form, { headers: { "Content-Type": "multipart/form-data" } });
      setRows((res.data.rows || []).map((row) => ({ ...row, photos: [] })));
      setSkipped(res.data.skipped || []);
    } catch (error) {
      toast.error(getErrorMessage(error, "Could not read this file"));
    } finally {
      setParsing(false);
    }
  };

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

  const handleConfirm = async () => {
    if (!rows?.length) return;

    const formData = new FormData();
    const plainRows = rows.map(({ photos, ...rest }) => rest);
    formData.append("expensesData", JSON.stringify(plainRows));
    rows.forEach((row, index) => {
      row.photos.forEach((f) => formData.append(`row_${index}_photo`, f));
    });

    try {
      setConfirming(true);
      setRowErrors({});
      const res = await api.post("/expenses/bulk", formData, { headers: { "Content-Type": "multipart/form-data" } });
      toast.success(res.data.message || "Expenses imported");
      onImported?.();
      reset();
      onClose();
    } catch (error) {
      const errors = error?.response?.data?.errors;
      if (Array.isArray(errors) && errors.length) {
        const byRow = {};
        errors.forEach((e) => { byRow[e.row - 1] = e.reason; });
        setRowErrors(byRow);
      }
      toast.error(getErrorMessage(error, "Could not import these expenses"));
    } finally {
      setConfirming(false);
    }
  };

  const isPreview = Array.isArray(rows);

  return (
    <Dialog open={open} onClose={handleClose} maxWidth={isPreview ? "lg" : "xs"} fullWidth PaperProps={{ sx: { borderRadius: 3 } }}>
      <DialogTitle sx={{ fontWeight: 800 }}>
        {isPreview ? "Confirm Import" : "Import from Excel"}
      </DialogTitle>
      <DialogContent>
        {!isPreview && (
          <Stack spacing={2} sx={{ mt: 0.5 }}>
            <Typography sx={{ fontSize: 12.5, color: "text.secondary" }}>
              Use &quot;Export&quot; to download your expenses as an Excel file, add the new rows at the
              bottom, then upload that same file here. Your existing expenses are never changed or
              removed — only the new rows get added. On the next step you can attach a bill /
              screenshot photo to each row before it&apos;s saved.
            </Typography>

            <Box
              onClick={() => inputRef.current?.click()}
              onDragOver={(e) => e.preventDefault()}
              onDrop={(e) => { e.preventDefault(); pickFile(e.dataTransfer.files?.[0]); }}
              sx={{
                border: "2px dashed", borderColor: file ? "primary.main" : "divider",
                borderRadius: 2.5, p: 2.5, textAlign: "center", cursor: "pointer",
                bgcolor: file ? "rgba(124,58,237,0.04)" : "transparent",
              }}
            >
              <input ref={inputRef} type="file" accept=".xlsx" hidden onChange={(e) => pickFile(e.target.files?.[0])} />
              {file ? (
                <Stack direction="row" spacing={1} alignItems="center" justifyContent="center">
                  <DescriptionRoundedIcon sx={{ color: "primary.main" }} />
                  <Typography sx={{ fontSize: 13, fontWeight: 700 }}>{file.name}</Typography>
                </Stack>
              ) : (
                <Stack alignItems="center" spacing={0.5}>
                  <UploadFileRoundedIcon sx={{ fontSize: 28, color: "text.secondary" }} />
                  <Typography sx={{ fontSize: 12.5, color: "text.secondary" }}>Click or drop a .xlsx file here</Typography>
                </Stack>
              )}
            </Box>

            {parsing && (
              <Stack direction="row" spacing={1} alignItems="center" justifyContent="center">
                <CircularProgress size={18} thickness={5} />
                <Typography sx={{ fontSize: 12.5, color: "text.secondary" }}>Reading file...</Typography>
              </Stack>
            )}
          </Stack>
        )}

        {isPreview && (
          <>
            <Typography sx={{ fontSize: 12.5, color: "text.secondary", mb: 1.5 }}>
              {rows.length} row{rows.length !== 1 ? "s" : ""} ready to import. Attach a bill / screenshot
              photo to any row if you have one, then confirm.
            </Typography>

            {skipped.length > 0 && (
              <Paper elevation={0} sx={{ p: 1.25, borderRadius: 2, mb: 1.5, bgcolor: "rgba(251,146,60,0.08)", border: "1px solid rgba(251,146,60,0.3)" }}>
                <Chip size="small" label={`${skipped.length} row${skipped.length !== 1 ? "s" : ""} skipped`} sx={{ fontWeight: 700, bgcolor: "rgba(251,146,60,0.2)", color: "#B45309", mb: 0.5 }} />
                <Stack spacing={0.4} sx={{ maxHeight: 100, overflowY: "auto" }}>
                  {skipped.map((s, i) => (
                    <Typography key={i} sx={{ fontSize: 11, color: "text.secondary" }}>
                      Row {s.row}{s.recipientName ? ` (${s.recipientName})` : ""}: {s.reason}
                    </Typography>
                  ))}
                </Stack>
              </Paper>
            )}

            <Box sx={{ overflowX: "auto" }}>
              <Table size="small" sx={{ minWidth: 820 }}>
                <TableHead>
                  <TableRow>
                    <TableCell sx={{ fontWeight: 700, fontSize: 11 }}>Recipient</TableCell>
                    <TableCell sx={{ fontWeight: 700, fontSize: 11 }}>Amount</TableCell>
                    <TableCell sx={{ fontWeight: 700, fontSize: 11 }}>Date</TableCell>
                    <TableCell sx={{ fontWeight: 700, fontSize: 11 }}>Mode</TableCell>
                    <TableCell sx={{ fontWeight: 700, fontSize: 11 }}>Reason</TableCell>
                    <TableCell sx={{ fontWeight: 700, fontSize: 11, width: 150 }}>Bill Photo</TableCell>
                  </TableRow>
                </TableHead>
                <TableBody>
                  {rows.map((row, index) => (
                    <TableRow key={index}>
                      <TableCell sx={{ verticalAlign: "top", pt: 1 }}>
                        <Typography sx={{ fontSize: 12.5, fontWeight: 600 }}>{row.recipientName}</Typography>
                        {rowErrors[index] && (
                          <Typography sx={{ fontSize: 10.5, color: "error.main" }}>{rowErrors[index]}</Typography>
                        )}
                      </TableCell>
                      <TableCell sx={{ verticalAlign: "top", pt: 1 }}>
                        <Typography sx={{ fontSize: 12.5 }}>₹{Number(row.amount).toLocaleString("en-IN")}</Typography>
                      </TableCell>
                      <TableCell sx={{ verticalAlign: "top", pt: 1 }}>
                        <Typography sx={{ fontSize: 12.5 }}>{new Date(row.date).toLocaleDateString("en-IN")}</Typography>
                      </TableCell>
                      <TableCell sx={{ verticalAlign: "top", pt: 1 }}>
                        <Typography sx={{ fontSize: 12.5 }}>{row.mode}</Typography>
                      </TableCell>
                      <TableCell sx={{ verticalAlign: "top", pt: 1 }}>
                        <Typography sx={{ fontSize: 12.5, color: "text.secondary" }}>{row.reason || "—"}</Typography>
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
                            {row.photos.map((f, photoIndex) => (
                              <Chip
                                key={photoIndex}
                                size="small"
                                label={f.name.length > 10 ? `${f.name.slice(0, 9)}…` : f.name}
                                onDelete={() => removePhoto(index, photoIndex)}
                                sx={{ height: 20, fontSize: 9.5, maxWidth: 140 }}
                              />
                            ))}
                          </Stack>
                        )}
                      </TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            </Box>
          </>
        )}
      </DialogContent>
      <DialogActions sx={{ px: 3, pb: 2.5 }}>
        <Button onClick={handleClose} disabled={parsing || confirming} sx={{ textTransform: "none", fontWeight: 700 }}>
          Cancel
        </Button>
        {!isPreview && (
          <Button variant="contained" onClick={handleParse} disabled={parsing || !file} sx={{ borderRadius: 2, textTransform: "none", fontWeight: 700 }}>
            {parsing ? "Reading..." : "Next"}
          </Button>
        )}
        {isPreview && (
          <Button variant="contained" onClick={handleConfirm} disabled={confirming} sx={{ borderRadius: 2, textTransform: "none", fontWeight: 700 }}>
            {confirming ? "Importing..." : `Confirm Import (${rows.length})`}
          </Button>
        )}
      </DialogActions>
    </Dialog>
  );
}
