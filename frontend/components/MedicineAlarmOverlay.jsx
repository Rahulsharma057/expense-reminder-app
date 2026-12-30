"use client";

import { useEffect, useRef, useState } from "react";
import { Dialog, Stack, Typography, Button, Avatar } from "@mui/material";
import AlarmRoundedIcon from "@mui/icons-material/AlarmRounded";
import { getAudioContext } from "../lib/audioUnlock";

const timeLabel = (d) => d.toLocaleTimeString("en-IN", { hour: "2-digit", minute: "2-digit", second: "2-digit" });

// Full-screen "ringing" overlay shown when a medicine with alarmEnabled
// comes due while the app is open in the foreground (background/closed
// relies on the OS push notification instead — see service-worker.js).
// The beep is synthesized with the Web Audio API so no audio asset is
// needed at all. Renders as a fullScreen MUI Dialog, which already
// portals above the app's AppBar/Drawer (zIndex.modal > zIndex.drawer),
// so the rest of the app's chrome is covered without extra work.
export default function MedicineAlarmOverlay({ payload, onTaken, onSnooze, onSkip }) {
  const intervalRef = useRef(null);
  const [now, setNow] = useState(new Date());

  useEffect(() => {
    const clockId = setInterval(() => setNow(new Date()), 1000);
    return () => clearInterval(clockId);
  }, []);

  useEffect(() => {
    const ctx = getAudioContext();
    if (!ctx) return undefined;
    if (ctx.state === "suspended") ctx.resume().catch(() => {});

    const beep = () => {
      if (ctx.state === "suspended") ctx.resume().catch(() => {});
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.frequency.value = 880;
      osc.connect(gain);
      gain.connect(ctx.destination);
      gain.gain.setValueAtTime(0.0001, ctx.currentTime);
      gain.gain.exponentialRampToValueAtTime(0.3, ctx.currentTime + 0.02);
      gain.gain.exponentialRampToValueAtTime(0.0001, ctx.currentTime + 0.4);
      osc.start();
      osc.stop(ctx.currentTime + 0.4);
    };

    beep();
    intervalRef.current = setInterval(beep, 800);
    if (navigator.vibrate) navigator.vibrate([400, 200, 400, 200, 400]);

    return () => {
      clearInterval(intervalRef.current);
      if (navigator.vibrate) navigator.vibrate(0);
      // Shared context (lib/audioUnlock) stays open for the next alarm —
      // only this overlay's own repeating beep gets torn down.
    };
  }, []);

  return (
    <Dialog
      open
      fullScreen
      PaperProps={{
        sx: {
          bgcolor: "#1E1B2E",
          color: "#fff",
          display: "flex",
          alignItems: "center",
          justifyContent: "center",
        },
      }}
    >
      <Stack alignItems="center" spacing={1.2} sx={{ p: 4, textAlign: "center" }}>
        <Typography sx={{ fontSize: { xs: 48, sm: 64 }, fontWeight: 800, letterSpacing: 1, fontVariantNumeric: "tabular-nums" }}>
          {timeLabel(now)}
        </Typography>

        {payload.photoUrl ? (
          <Avatar src={payload.photoUrl} variant="rounded" sx={{ width: 96, height: 96, borderRadius: 3, mt: 1 }} />
        ) : (
          <AlarmRoundedIcon sx={{ fontSize: 72, color: "#FBBF24", mt: 1 }} />
        )}
        <Typography variant="h5" fontWeight={800} sx={{ mt: 1, color: payload.overdue ? "#F87171" : "inherit" }}>
          {payload.overdue ? "⚠️ Overdue!" : "Medicine Time!"}
        </Typography>
        <Typography variant="h6">{payload.medicineName}</Typography>
        {payload.dose ? <Typography sx={{ opacity: 0.8 }}>{payload.dose}</Typography> : null}
        {payload.scheduledFor && (
          <Typography sx={{ opacity: 0.6, fontSize: 13 }}>
            Scheduled for {timeLabel(new Date(payload.scheduledFor))}
          </Typography>
        )}
        <Stack direction="row" spacing={1.5} sx={{ mt: 3 }} flexWrap="wrap" justifyContent="center" useFlexGap>
          <Button variant="contained" color="success" size="large" onClick={onTaken} sx={{ textTransform: "none", fontWeight: 700 }}>
            दवाई ले ली ✅
          </Button>
          <Button variant="outlined" color="inherit" size="large" onClick={onSnooze} sx={{ textTransform: "none", fontWeight: 700 }}>
            10 मिनट बाद
          </Button>
          <Button variant="text" color="inherit" size="large" onClick={onSkip} sx={{ textTransform: "none", fontWeight: 700 }}>
            Skip
          </Button>
        </Stack>
      </Stack>
    </Dialog>
  );
}
