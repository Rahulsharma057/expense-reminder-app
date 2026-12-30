"use client";

import { Suspense, useEffect, useMemo, useState } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import {
  Box, Container, Typography, Stack, Button, CircularProgress, Tabs, Tab,
  Paper, TextField, Collapse, IconButton, Tooltip, Chip, Avatar, Switch,
} from "@mui/material";
import AddCircleIcon from "@mui/icons-material/AddCircle";
import RestaurantRoundedIcon from "@mui/icons-material/RestaurantRounded";
import ExpandMoreIcon from "@mui/icons-material/ExpandMore";
import ExpandLessIcon from "@mui/icons-material/ExpandLess";
import LocalFireDepartmentRoundedIcon from "@mui/icons-material/LocalFireDepartmentRounded";
import EditRoundedIcon from "@mui/icons-material/EditRounded";
import DeleteRoundedIcon from "@mui/icons-material/DeleteRounded";
import AlarmOnRoundedIcon from "@mui/icons-material/AlarmOnRounded";
import ProtectedRoute from "../../components/ProtectedRoute";
import Navbar from "../../components/Navbar";
import MedicineCard from "../../components/MedicineCard";
import api from "../../lib/api";
import { enablePushNotifications } from "../../lib/push";

const SLOT_ORDER = ["morning", "afternoon", "evening", "night", "bedtime"];
const SLOT_LABEL = { morning: "Morning", afternoon: "Afternoon", evening: "Evening", night: "Night", bedtime: "Bedtime" };

function MealTimesPanel() {
  const [open, setOpen] = useState(false);
  const [pref, setPref] = useState({ breakfastTime: "08:00", lunchTime: "13:00", dinnerTime: "20:00", sleepTime: "22:30" });
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    api.get("/medicines/meal-preference").then((res) => res.data && setPref(res.data)).catch(() => {});
  }, []);

  const save = async () => {
    setSaving(true);
    try {
      await api.put("/medicines/meal-preference", pref);
    } finally {
      setSaving(false);
    }
  };

  return (
    <Paper elevation={0} sx={{ p: 1.5, border: "1px solid #ece9f5", borderRadius: 3, mb: 2 }}>
      <Stack direction="row" justifyContent="space-between" alignItems="center" onClick={() => setOpen((v) => !v)} sx={{ cursor: "pointer" }}>
        <Stack direction="row" spacing={1} alignItems="center">
          <RestaurantRoundedIcon fontSize="small" sx={{ color: "#7C3AED" }} />
          <Typography fontWeight={700} fontSize={14}>Your Daily Routine (meal + sleep times, used for scheduling doses)</Typography>
        </Stack>
        <IconButton size="small">{open ? <ExpandLessIcon /> : <ExpandMoreIcon />}</IconButton>
      </Stack>
      <Collapse in={open}>
        <Stack direction={{ xs: "column", sm: "row" }} spacing={1.5} sx={{ mt: 1.5 }} flexWrap="wrap" useFlexGap>
          <TextField size="small" type="time" label="Breakfast" value={pref.breakfastTime} onChange={(e) => setPref({ ...pref, breakfastTime: e.target.value })} InputLabelProps={{ shrink: true }} />
          <TextField size="small" type="time" label="Lunch" value={pref.lunchTime} onChange={(e) => setPref({ ...pref, lunchTime: e.target.value })} InputLabelProps={{ shrink: true }} />
          <TextField size="small" type="time" label="Dinner" value={pref.dinnerTime} onChange={(e) => setPref({ ...pref, dinnerTime: e.target.value })} InputLabelProps={{ shrink: true }} />
          <TextField size="small" type="time" label="Bedtime" value={pref.sleepTime} onChange={(e) => setPref({ ...pref, sleepTime: e.target.value })} InputLabelProps={{ shrink: true }} />
          <Button variant="contained" size="small" disabled={saving} onClick={save} sx={{ textTransform: "none" }}>
            {saving ? "Saving..." : "Save"}
          </Button>
        </Stack>
      </Collapse>
    </Paper>
  );
}

function TodaySchedule() {
  const [logs, setLogs] = useState([]);
  const [loading, setLoading] = useState(true);

  const load = () => {
    setLoading(true);
    api.get("/medicines/today").then((res) => setLogs(res.data?.logs || [])).finally(() => setLoading(false));
  };

  useEffect(load, []);

  const act = async (action, logId) => {
    const optimisticStatus = action === "taken" ? "taken" : action === "skip" ? "skipped" : action === "undo" ? "pending" : null;
    setLogs((prev) => prev.map((l) => (l._id === logId && optimisticStatus ? { ...l, status: optimisticStatus } : l)));
    try {
      await api.post(`/medicines/logs/${logId}/${action}`);
    } finally {
      load();
    }
  };

  const grouped = useMemo(() => {
    const by = { morning: [], afternoon: [], evening: [], night: [], bedtime: [] };
    logs.forEach((l) => by[l.slot]?.push(l));
    return by;
  }, [logs]);

  if (loading) {
    return (
      <Box sx={{ display: "flex", justifyContent: "center", py: 6 }}>
        <CircularProgress />
      </Box>
    );
  }

  if (!logs.length) {
    return (
      <Box sx={{ textAlign: "center", py: 6 }}>
        <Typography color="text.secondary">No medicines scheduled for today yet.</Typography>
      </Box>
    );
  }

  return (
    <Stack spacing={2.5}>
      {SLOT_ORDER.filter((slot) => grouped[slot].length).map((slot) => (
        <Box key={slot}>
          <Typography sx={{ fontSize: 12.5, fontWeight: 800, color: "#7C3AED", mb: 1, textTransform: "uppercase", letterSpacing: 0.5 }}>
            {SLOT_LABEL[slot]}
          </Typography>
          <Stack spacing={1.2}>
            {grouped[slot].map((log) => (
              <MedicineCard
                key={log._id}
                log={log}
                onTaken={(id) => act("taken", id)}
                onSkip={(id) => act("skip", id)}
                onSnooze={(id) => act("snooze", id)}
                onUndo={(id) => act("undo", id)}
              />
            ))}
          </Stack>
        </Box>
      ))}
    </Stack>
  );
}

function HistoryView() {
  const [logs, setLogs] = useState([]);
  const [loading, setLoading] = useState(true);
  const [range, setRange] = useState("daily"); // daily | monthly

  const load = () => {
    setLoading(true);
    api.get("/medicines/history", { params: { days: range === "monthly" ? 90 : 14 } })
      .then((res) => setLogs(res.data?.logs || []))
      .finally(() => setLoading(false));
  };

  useEffect(load, [range]);

  const undo = async (logId) => {
    setLogs((prev) => prev.map((l) => (l._id === logId ? { ...l, status: "pending" } : l)));
    try {
      await api.post(`/medicines/logs/${logId}/undo`);
    } finally {
      load();
    }
  };

  const groups = useMemo(() => {
    const map = new Map();
    logs.forEach((l) => {
      const d = new Date(l.scheduledFor);
      const key = range === "monthly"
        ? d.toLocaleDateString("en-IN", { month: "long", year: "numeric" })
        : d.toLocaleDateString("en-IN", { day: "2-digit", month: "short", year: "numeric" });
      if (!map.has(key)) map.set(key, []);
      map.get(key).push(l);
    });
    return [...map.entries()];
  }, [logs, range]);

  return (
    <Box>
      <Tabs value={range} onChange={(_e, v) => setRange(v)} sx={{ mb: 2 }}>
        <Tab value="daily" label="Daily" />
        <Tab value="monthly" label="Monthly" />
      </Tabs>

      {loading ? (
        <Box sx={{ display: "flex", justifyContent: "center", py: 6 }}>
          <CircularProgress />
        </Box>
      ) : !groups.length ? (
        <Box sx={{ textAlign: "center", py: 6 }}>
          <Typography color="text.secondary">No history yet.</Typography>
        </Box>
      ) : (
        <Stack spacing={2.5}>
          {groups.map(([label, items]) => (
            <Box key={label}>
              <Typography sx={{ fontSize: 12.5, fontWeight: 800, color: "#7C3AED", mb: 1 }}>
                {label} {range === "monthly" ? `· ${items.filter((i) => i.status === "taken").length}/${items.length} taken` : ""}
              </Typography>
              <Stack spacing={1.2}>
                {items.map((log) => (
                  <MedicineCard key={log._id} log={log} hideActions onUndo={undo} />
                ))}
              </Stack>
            </Box>
          ))}
        </Stack>
      )}
    </Box>
  );
}

const HEATMAP_STATUS_COLOR = {
  complete: "#22C55E",
  partial: "#F59E0B",
  missed: "#EF4444",
  none: "#EDEAF5",
};

function TrackerView() {
  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    api.get("/medicines/tracker").then((res) => setData(res.data)).finally(() => setLoading(false));
  }, []);

  if (loading) {
    return (
      <Box sx={{ display: "flex", justifyContent: "center", py: 6 }}>
        <CircularProgress />
      </Box>
    );
  }
  if (!data) return null;

  return (
    <Stack spacing={2.5}>
      <Stack direction="row" spacing={1.5} flexWrap="wrap" useFlexGap>
        <Paper elevation={0} sx={{ p: 2, flex: 1, minWidth: 140, border: "1px solid #ece9f5", borderRadius: 3, textAlign: "center" }}>
          <Typography variant="h4" fontWeight={800} color="#7C3AED">{data.takenPercent}%</Typography>
          <Typography variant="caption" color="text.secondary">Taken (last {data.rangeDays} days)</Typography>
        </Paper>
        <Paper elevation={0} sx={{ p: 2, flex: 1, minWidth: 140, border: "1px solid #ece9f5", borderRadius: 3, textAlign: "center" }}>
          <Stack direction="row" alignItems="center" justifyContent="center" spacing={0.5}>
            <LocalFireDepartmentRoundedIcon sx={{ color: "#F59E0B" }} />
            <Typography variant="h4" fontWeight={800}>{data.currentStreak}</Typography>
          </Stack>
          <Typography variant="caption" color="text.secondary">Day streak</Typography>
        </Paper>
        <Paper elevation={0} sx={{ p: 2, flex: 1, minWidth: 140, border: "1px solid #ece9f5", borderRadius: 3, textAlign: "center" }}>
          <Typography variant="h4" fontWeight={800}>{data.totalTaken}</Typography>
          <Typography variant="caption" color="text.secondary">Doses taken</Typography>
        </Paper>
        <Paper elevation={0} sx={{ p: 2, flex: 1, minWidth: 140, border: "1px solid #ece9f5", borderRadius: 3, textAlign: "center" }}>
          <Typography variant="h4" fontWeight={800} color="#EF4444">{data.totalMissed}</Typography>
          <Typography variant="caption" color="text.secondary">Missed</Typography>
        </Paper>
      </Stack>

      <Paper elevation={0} sx={{ p: 2, border: "1px solid #ece9f5", borderRadius: 3 }}>
        <Typography sx={{ fontWeight: 700, fontSize: 13, mb: 1.5 }}>Last {data.rangeDays} days</Typography>
        <Box sx={{ display: "grid", gridTemplateColumns: "repeat(10, 1fr)", gap: 0.8 }}>
          {data.heatmap.map((d) => (
            <Tooltip key={d.date} title={`${d.date} — ${d.status}`}>
              <Box sx={{ aspectRatio: "1", borderRadius: 1, bgcolor: HEATMAP_STATUS_COLOR[d.status] }} />
            </Tooltip>
          ))}
        </Box>
        <Stack direction="row" spacing={2} sx={{ mt: 1.5 }} flexWrap="wrap">
          {Object.entries({ complete: "All taken", partial: "Partial", missed: "Missed", none: "Nothing scheduled" }).map(([key, label]) => (
            <Stack key={key} direction="row" alignItems="center" spacing={0.6}>
              <Box sx={{ width: 10, height: 10, borderRadius: 0.5, bgcolor: HEATMAP_STATUS_COLOR[key] }} />
              <Typography variant="caption" color="text.secondary">{label}</Typography>
            </Stack>
          ))}
        </Stack>
      </Paper>
    </Stack>
  );
}

const DAY_ABBR = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];

function daysSummary(daysOfWeek) {
  if (!daysOfWeek || daysOfWeek.length === 7) return "Every day";
  return [...daysOfWeek].sort((a, b) => a - b).map((d) => DAY_ABBR[d]).join(", ");
}

function ManageMedicines({ onChanged }) {
  const router = useRouter();
  const [medicines, setMedicines] = useState([]);
  const [loading, setLoading] = useState(true);

  const load = () => {
    setLoading(true);
    api.get("/medicines").then((res) => setMedicines(res.data || [])).finally(() => setLoading(false));
  };

  useEffect(load, []);

  const toggleActive = async (med) => {
    setMedicines((prev) => prev.map((m) => (m._id === med._id ? { ...m, active: !m.active } : m)));
    try {
      await api.patch(`/medicines/${med._id}`, { active: !med.active });
    } finally {
      onChanged?.();
    }
  };

  const remove = async (med) => {
    if (!window.confirm(`Delete "${med.name}"? Past history for it is kept, but future reminders stop.`)) return;
    await api.delete(`/medicines/${med._id}`);
    load();
    onChanged?.();
  };

  if (loading) {
    return (
      <Box sx={{ display: "flex", justifyContent: "center", py: 6 }}>
        <CircularProgress />
      </Box>
    );
  }

  if (!medicines.length) {
    return (
      <Box sx={{ textAlign: "center", py: 6 }}>
        <Typography color="text.secondary">No medicines added yet.</Typography>
      </Box>
    );
  }

  return (
    <Stack spacing={1.2}>
      {medicines.map((med) => (
        <Paper key={med._id} elevation={0} sx={{ p: 1.8, border: "1px solid #ece9f5", borderRadius: 3, opacity: med.active ? 1 : 0.55 }}>
          <Stack direction="row" justifyContent="space-between" alignItems="flex-start" gap={1}>
            <Stack direction="row" spacing={1.2} sx={{ minWidth: 0 }}>
              {med.photoUrl && <Avatar src={med.photoUrl} variant="rounded" sx={{ width: 44, height: 44, borderRadius: 1.5, flexShrink: 0 }} />}
              <Box sx={{ minWidth: 0 }}>
                <Stack direction="row" alignItems="center" spacing={0.8}>
                  <Typography fontWeight={800}>{med.name}</Typography>
                  {med.alarmEnabled && (
                    <Tooltip title="Alarm mode on">
                      <AlarmOnRoundedIcon sx={{ fontSize: 16, color: "#F59E0B" }} />
                    </Tooltip>
                  )}
                  {!med.active && <Chip size="small" label="Paused" />}
                </Stack>
                <Typography variant="caption" color="text.secondary" sx={{ display: "block" }}>
                  {med.dose ? `${med.dose} · ` : ""}{med.type}
                </Typography>
                <Stack direction="row" spacing={0.6} sx={{ mt: 0.5 }} flexWrap="wrap" useFlexGap>
                  {(med.slots || []).map((s) => (
                    <Chip key={s} size="small" label={SLOT_LABEL[s] || s} variant="outlined" sx={{ height: 20, fontSize: 10.5 }} />
                  ))}
                </Stack>
                <Typography variant="caption" color="text.secondary" sx={{ display: "block", mt: 0.5 }}>
                  {daysSummary(med.daysOfWeek)}
                </Typography>
              </Box>
            </Stack>

            <Stack direction="row" alignItems="center" spacing={0.3}>
              <Tooltip title={med.active ? "Pause (stop future reminders)" : "Resume"}>
                <Switch size="small" checked={med.active} onChange={() => toggleActive(med)} />
              </Tooltip>
              <IconButton size="small" onClick={() => router.push(`/medicine-reminders/new?id=${med._id}`)}>
                <EditRoundedIcon fontSize="small" />
              </IconButton>
              <IconButton size="small" color="error" onClick={() => remove(med)}>
                <DeleteRoundedIcon fontSize="small" />
              </IconButton>
            </Stack>
          </Stack>
        </Paper>
      ))}
    </Stack>
  );
}

function MedicineRemindersInner() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const [tab, setTab] = useState(searchParams.get("tab") || "today");
  const [refreshKey, setRefreshKey] = useState(0);

  useEffect(() => { enablePushNotifications().catch(() => {}); }, []);

  // Handles a notification action-button click (service-worker.js
  // navigates here with ?action=taken|snooze|skip&log=<id> instead of
  // calling the API itself, since it has no access to the auth token).
  useEffect(() => {
    const action = searchParams.get("action");
    const logId = searchParams.get("log");
    if (!action || !logId) return;

    api.post(`/medicines/logs/${logId}/${action}`)
      .catch(() => {})
      .finally(() => {
        setRefreshKey((k) => k + 1);
        router.replace("/medicine-reminders");
      });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [searchParams]);

  return (
    <Box sx={{ minHeight: "100vh" }}>
      <Navbar />
      <Container maxWidth="md" sx={{ py: 3 }}>
        <Stack direction="row" justifyContent="space-between" alignItems="flex-start" sx={{ mb: 2 }}>
          <Typography variant="h5" fontWeight={800}>Medicine Reminder</Typography>
          <Button
            variant="contained"
            startIcon={<AddCircleIcon />}
            onClick={() => router.push("/medicine-reminders/new")}
            sx={{ textTransform: "none", fontWeight: 700, borderRadius: 2.5, background: "linear-gradient(135deg,#7c3aed,#4c1d95)" }}
          >
            Add Medicine
          </Button>
        </Stack>

        <MealTimesPanel />

        <Tabs value={tab} onChange={(_e, v) => setTab(v)} sx={{ mb: 2 }}>
          <Tab value="today" label="Today" />
          <Tab value="history" label="History" />
          <Tab value="tracker" label="Tracker" />
          <Tab value="medicines" label="My Medicines" />
        </Tabs>

        {tab === "today" && <TodaySchedule key={refreshKey} />}
        {tab === "history" && <HistoryView key={`h-${refreshKey}`} />}
        {tab === "tracker" && <TrackerView key={`t-${refreshKey}`} />}
        {tab === "medicines" && <ManageMedicines key={`m-${refreshKey}`} onChanged={() => setRefreshKey((k) => k + 1)} />}
      </Container>
    </Box>
  );
}

export default function MedicineRemindersPage() {
  return (
    <ProtectedRoute>
      <Suspense fallback={null}>
        <MedicineRemindersInner />
      </Suspense>
    </ProtectedRoute>
  );
}
