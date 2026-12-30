"use client";

import { Paper, Stack, Box, Typography, Chip, Button, Switch, Tooltip, Avatar } from "@mui/material";
import CheckCircleIcon from "@mui/icons-material/CheckCircle";
import SnoozeIcon from "@mui/icons-material/Snooze";
import BlockIcon from "@mui/icons-material/Block";
import ReplayRoundedIcon from "@mui/icons-material/ReplayRounded";
import AlarmOnRoundedIcon from "@mui/icons-material/AlarmOnRounded";
import LocalDrinkRoundedIcon from "@mui/icons-material/LocalDrinkRounded";
import NotificationsActiveRoundedIcon from "@mui/icons-material/NotificationsActiveRounded";

const STATUS_COLOR = { pending: "default", taken: "success", missed: "error", skipped: "default" };
const STATUS_LABEL = { pending: "Pending", taken: "Taken", missed: "Missed", skipped: "Skipped" };
const TAKE_WITH_LABEL = { water: "Water", milk: "Milk", juice: "Juice", none: "", other: "Other" };

const timeLabel = (iso) =>
  new Date(iso).toLocaleTimeString("en-IN", { hour: "2-digit", minute: "2-digit" });

// One scheduled dose — used both on the Today page (with action buttons)
// and in History (read-only, hideActions=true).
export default function MedicineCard({ log, onTaken, onSkip, onSnooze, onUndo, hideActions = false }) {
  const medicine = log.medicine || {};
  const isPending = log.status === "pending";
  const canUndo = onUndo && ["missed", "skipped"].includes(log.status);
  const takeWithLabel = TAKE_WITH_LABEL[medicine.takeWith];

  return (
    <Paper elevation={0} sx={{ p: 1.8, border: "1px solid #ece9f5", borderRadius: 3 }}>
      <Stack direction="row" justifyContent="space-between" alignItems="flex-start" gap={1}>
        <Stack direction="row" spacing={1.2} sx={{ minWidth: 0 }}>
          {medicine.photoUrl && (
            <Avatar src={medicine.photoUrl} variant="rounded" sx={{ width: 40, height: 40, borderRadius: 1.5, flexShrink: 0 }} />
          )}
          <Box sx={{ minWidth: 0 }}>
            <Stack direction="row" alignItems="center" spacing={0.8}>
              <Typography fontWeight={800}>{medicine.name}</Typography>
              {medicine.alarmEnabled && (
                <Tooltip title="Alarm mode on">
                  <AlarmOnRoundedIcon sx={{ fontSize: 17, color: "#F59E0B" }} />
                </Tooltip>
              )}
            </Stack>
            <Typography variant="caption" color="text.secondary" sx={{ display: "block" }}>
              {medicine.dose ? `${medicine.dose} · ` : ""}{medicine.type || ""}
              {" · "}Due {timeLabel(log.scheduledFor)}
            </Typography>
            {takeWithLabel && (
              <Stack direction="row" alignItems="center" spacing={0.4} sx={{ mt: 0.2 }}>
                <LocalDrinkRoundedIcon sx={{ fontSize: 13, color: "#60A5FA" }} />
                <Typography variant="caption" color="text.secondary">With {takeWithLabel}</Typography>
              </Stack>
            )}
          </Box>
        </Stack>
        <Chip size="small" label={STATUS_LABEL[log.status]} color={STATUS_COLOR[log.status]} variant={log.status === "pending" ? "outlined" : "filled"} />
      </Stack>

      {!hideActions && isPending && (
        <Stack direction="row" spacing={1} sx={{ mt: 1.2 }} flexWrap="wrap" useFlexGap>
          <Button size="small" variant="contained" color="success" startIcon={<CheckCircleIcon fontSize="small" />} onClick={() => onTaken(log._id)} sx={{ textTransform: "none" }}>
            Taken
          </Button>
          <Button size="small" variant="outlined" startIcon={<SnoozeIcon fontSize="small" />} onClick={() => onSnooze(log._id)} sx={{ textTransform: "none" }}>
            Remind in 15m
          </Button>
          <Button size="small" variant="text" color="inherit" startIcon={<BlockIcon fontSize="small" />} onClick={() => onSkip(log._id)} sx={{ textTransform: "none" }}>
            Skip
          </Button>
        </Stack>
      )}

      {canUndo && (
        <Stack direction="row" sx={{ mt: 1.2 }}>
          <Button size="small" variant="outlined" color="inherit" startIcon={<ReplayRoundedIcon fontSize="small" />} onClick={() => onUndo(log._id)} sx={{ textTransform: "none" }}>
            Undo — mark as mistake
          </Button>
        </Stack>
      )}

      <Stack spacing={0.3} sx={{ mt: 0.8 }}>
        {log.status === "taken" && log.takenAt && (
          <Typography variant="caption" color="text.secondary">
            Taken at {timeLabel(log.takenAt)}
          </Typography>
        )}
        {log.notifiedAt && (
          <Stack direction="row" alignItems="center" spacing={0.4}>
            <NotificationsActiveRoundedIcon sx={{ fontSize: 12.5, color: "#9CA3AF" }} />
            <Typography variant="caption" color="text.secondary">
              Notified at {timeLabel(log.notifiedAt)}
            </Typography>
          </Stack>
        )}
      </Stack>
    </Paper>
  );
}

export function AlarmToggle({ checked, onChange }) {
  return (
    <Tooltip title="Ring like an alarm when due (stays on screen + vibrates until you respond)">
      <Stack direction="row" alignItems="center" spacing={0.5}>
        <AlarmOnRoundedIcon sx={{ fontSize: 18, color: checked ? "#F59E0B" : "#B7AFC6" }} />
        <Switch size="small" checked={checked} onChange={(e) => onChange(e.target.checked)} />
      </Stack>
    </Tooltip>
  );
}
