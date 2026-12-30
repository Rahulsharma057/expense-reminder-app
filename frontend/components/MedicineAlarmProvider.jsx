"use client";

import { useEffect, useState } from "react";
import { Dialog, Stack, Typography, Button } from "@mui/material";
import { getSocket } from "../lib/socket";
import { getStoredUser } from "../lib/auth";
import api from "../lib/api";
import MedicineAlarmOverlay from "./MedicineAlarmOverlay";
import { ensureAudioUnlockListener } from "../lib/audioUnlock";

const logToPayload = (log) => ({
  logId: String(log._id),
  medicineName: log.medicine?.name,
  dose: log.medicine?.dose || "",
  slot: log.slot,
  photoUrl: log.medicine?.photoUrl || "",
  scheduledFor: log.scheduledFor,
  overdue: log.status === "missed",
});

function CongratsDialog({ message, onClose }) {
  return (
    <Dialog open onClose={onClose} PaperProps={{ sx: { borderRadius: 4 } }}>
      <Stack alignItems="center" spacing={1.5} sx={{ p: 4, textAlign: "center", maxWidth: 340 }}>
        <Typography sx={{ fontSize: 40 }}>🎉</Typography>
        <Typography variant="h6" fontWeight={800}>All Done for Today!</Typography>
        <Typography color="text.secondary">{message}</Typography>
        <Button variant="contained" onClick={onClose} sx={{ mt: 1, textTransform: "none", fontWeight: 700 }}>
          Thanks!
        </Button>
      </Stack>
    </Dialog>
  );
}

// Mounted once in Navbar (every authenticated page) so a Medicine alarm
// can ring regardless of which page the user is currently on — joins
// this user's socket room and listens for the two events the backend
// emits: medicine-due (alarmEnabled medicines only) and
// medicine-day-completed (the congrats + compliment).
export default function MedicineAlarmProvider() {
  const [duePayload, setDuePayload] = useState(null);
  const [congratsMessage, setCongratsMessage] = useState(null);

  useEffect(() => {
    ensureAudioUnlockListener();

    const user = getStoredUser();
    if (!user?._id) return undefined;

    const socket = getSocket();
    socket.emit("join", user._id);

    const onDue = (payload) => setDuePayload(payload);
    const onCongrats = (payload) => setCongratsMessage(payload?.message || "Great job today!");

    socket.on("medicine-due", onDue);
    socket.on("medicine-day-completed", onCongrats);

    // Recover alarm state across a refresh/reopen/cold-start — a page
    // reload drops the in-memory duePayload even if the dose is still
    // actually due. A notification body-tap points at one exact dose
    // (?openAlarm=<logId>, set by service-worker.js); with no explicit
    // target, fall back to whatever's still due.
    const params = new URLSearchParams(window.location.search);
    const openAlarmLogId = params.get("openAlarm");

    if (openAlarmLogId) {
      params.delete("openAlarm");
      const rest = params.toString();
      window.history.replaceState({}, "", window.location.pathname + (rest ? `?${rest}` : ""));

      api.get(`/medicines/logs/${openAlarmLogId}`).then((res) => {
        const log = res.data?.log;
        if (log && ["pending", "missed"].includes(log.status) && log.medicine?.alarmEnabled) {
          setDuePayload(logToPayload(log));
        }
      }).catch(() => {});
    } else {
      api.get("/medicines/due-now").then((res) => {
        if (res.data?.due) setDuePayload(res.data.due);
      }).catch(() => {});
    }

    return () => {
      socket.off("medicine-due", onDue);
      socket.off("medicine-day-completed", onCongrats);
    };
  }, []);

  const respond = async (action) => {
    const logId = duePayload?.logId;
    setDuePayload(null);
    if (!logId) return;
    try {
      const res = await api.post(`/medicines/logs/${logId}/${action}`);
      if (res.data?.dayCompleted && res.data?.compliment) {
        setCongratsMessage(res.data.compliment);
      }
    } catch {
      // Dose action failed silently — user can still act from the
      // Medicine Reminders page itself.
    }
  };

  return (
    <>
      {duePayload && (
        <MedicineAlarmOverlay
          payload={duePayload}
          onTaken={() => respond("taken")}
          onSnooze={() => respond("snooze")}
          onSkip={() => respond("skip")}
        />
      )}
      {congratsMessage && (
        <CongratsDialog message={congratsMessage} onClose={() => setCongratsMessage(null)} />
      )}
    </>
  );
}
