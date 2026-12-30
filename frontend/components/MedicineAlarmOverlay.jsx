"use client";

import { useEffect, useRef } from "react";
import { Dialog, Stack, Typography, Button, Avatar } from "@mui/material";
import AlarmRoundedIcon from "@mui/icons-material/AlarmRounded";

// Full-screen "ringing" overlay shown when a medicine with alarmEnabled
// comes due while the app is open in the foreground (background/closed
// relies on the OS push notification instead — see service-worker.js).
// The beep is synthesized with the Web Audio API so no audio asset is
// needed at all.
export default function MedicineAlarmOverlay({ payload, onTaken, onSnooze, onSkip }) {
  const ctxRef = useRef(null);
  const intervalRef = useRef(null);

  useEffect(() => {
    const AudioCtx = window.AudioContext || window.webkitAudioContext;
    if (!AudioCtx) return undefined;

    const ctx = new AudioCtx();
    ctxRef.current = ctx;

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
      ctx.close().catch(() => {});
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
      <Stack alignItems="center" spacing={2} sx={{ p: 4, textAlign: "center" }}>
        {payload.photoUrl ? (
          <Avatar src={payload.photoUrl} variant="rounded" sx={{ width: 96, height: 96, borderRadius: 3 }} />
        ) : (
          <AlarmRoundedIcon sx={{ fontSize: 72, color: "#FBBF24" }} />
        )}
        <Typography variant="h5" fontWeight={800}>Medicine Time!</Typography>
        <Typography variant="h6">{payload.medicineName}</Typography>
        {payload.dose ? <Typography sx={{ opacity: 0.8 }}>{payload.dose}</Typography> : null}
        <Stack direction="row" spacing={1.5} sx={{ mt: 3 }} flexWrap="wrap" justifyContent="center" useFlexGap>
          <Button variant="contained" color="success" size="large" onClick={onTaken} sx={{ textTransform: "none", fontWeight: 700 }}>
            Taken ✅
          </Button>
          <Button variant="outlined" color="inherit" size="large" onClick={onSnooze} sx={{ textTransform: "none", fontWeight: 700 }}>
            Snooze 15m
          </Button>
          <Button variant="text" color="inherit" size="large" onClick={onSkip} sx={{ textTransform: "none", fontWeight: 700 }}>
            Skip
          </Button>
        </Stack>
      </Stack>
    </Dialog>
  );
}
