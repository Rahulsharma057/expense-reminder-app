"use client";

import { useState, useRef } from "react";
import {
  Dialog, DialogTitle, DialogContent, DialogActions, Button,
  Stack, Typography, Box, Paper, CircularProgress, Chip,
} from "@mui/material";
import UploadFileRoundedIcon from "@mui/icons-material/UploadFileRounded";
import DescriptionRoundedIcon from "@mui/icons-material/DescriptionRounded";
import { toast } from "react-toastify";
import api from "../lib/api";

const getErrorMessage = (error, fallback) => error?.response?.data?.message || error?.message || fallback;

export default function ExcelImportDialog({ open, onClose, onImported }) {
  const [file, setFile] = useState(null);
  const [uploading, setUploading] = useState(false);
  const [result, setResult] = useState(null);
  const inputRef = useRef(null);

  const reset = () => {
    setFile(null);
    setResult(null);
  };

  const handleClose = () => {
    if (uploading) return;
    reset();
    onClose();
  };

  const pickFile = (f) => {
    if (!f) return;
    if (!/\.xlsx$/i.test(f.name)) {
      toast.error("Please choose a .xlsx file — the same one you get from \"Export\".");
      return;
    }
    setResult(null);
    setFile(f);
  };

  const handleUpload = async () => {
    if (!file) return toast.error("Choose an Excel file first");

    const form = new FormData();
    form.append("file", file);

    try {
      setUploading(true);
      const res = await api.post("/expenses/import/excel", form, { headers: { "Content-Type": "multipart/form-data" } });
      setResult(res.data);
      toast.success(res.data.message || "Import complete");
      onImported?.();
    } catch (error) {
      toast.error(getErrorMessage(error, "Could not import this file"));
    } finally {
      setUploading(false);
    }
  };

  return (
    <Dialog open={open} onClose={handleClose} maxWidth="xs" fullWidth PaperProps={{ sx: { borderRadius: 3 } }}>
      <DialogTitle sx={{ fontWeight: 800 }}>Import from Excel</DialogTitle>
      <DialogContent>
        <Stack spacing={2} sx={{ mt: 0.5 }}>
          <Typography sx={{ fontSize: 12.5, color: "text.secondary" }}>
            Use &quot;Export&quot; to download your expenses as an Excel file, add the new rows at the
            bottom, then upload that same file here. Your existing expenses are never changed or
            removed — only the new rows get added.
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

          {uploading && (
            <Stack direction="row" spacing={1} alignItems="center" justifyContent="center">
              <CircularProgress size={18} thickness={5} />
              <Typography sx={{ fontSize: 12.5, color: "text.secondary" }}>Importing...</Typography>
            </Stack>
          )}

          {result && (
            <Paper elevation={0} sx={{ p: 1.5, borderRadius: 2, bgcolor: "rgba(74,222,128,0.08)", border: "1px solid rgba(74,222,128,0.3)" }}>
              <Stack direction="row" spacing={1} alignItems="center">
                <Chip size="small" label={`${result.imported} imported`} sx={{ fontWeight: 700, bgcolor: "rgba(74,222,128,0.2)", color: "#15803D" }} />
                {result.skipped?.length > 0 && (
                  <Chip size="small" label={`${result.skipped.length} skipped`} sx={{ fontWeight: 700, bgcolor: "rgba(251,146,60,0.2)", color: "#B45309" }} />
                )}
              </Stack>
              {result.skipped?.length > 0 && (
                <Stack spacing={0.4} sx={{ mt: 1, maxHeight: 140, overflowY: "auto" }}>
                  {result.skipped.map((s, i) => (
                    <Typography key={i} sx={{ fontSize: 11, color: "text.secondary" }}>
                      Row {s.row}{s.recipientName ? ` (${s.recipientName})` : ""}: {s.reason}
                    </Typography>
                  ))}
                </Stack>
              )}
            </Paper>
          )}
        </Stack>
      </DialogContent>
      <DialogActions sx={{ px: 3, pb: 2.5 }}>
        <Button onClick={handleClose} disabled={uploading} sx={{ textTransform: "none", fontWeight: 700 }}>
          {result ? "Done" : "Cancel"}
        </Button>
        {!result && (
          <Button variant="contained" onClick={handleUpload} disabled={uploading || !file} sx={{ borderRadius: 2, textTransform: "none", fontWeight: 700 }}>
            {uploading ? "Importing..." : "Import"}
          </Button>
        )}
      </DialogActions>
    </Dialog>
  );
}
