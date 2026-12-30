"use client";

import { Suspense, useRef, useState, useEffect } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import {
  Box, Container, Paper, Typography, TextField, MenuItem, Button, Stack, Alert,
  CircularProgress, ToggleButtonGroup, ToggleButton, FormControlLabel, Switch,
  Avatar, IconButton, Divider,
} from "@mui/material";
import AddAPhotoIcon from "@mui/icons-material/AddAPhoto";
import CloseIcon from "@mui/icons-material/Close";
import ProtectedRoute from "../../../components/ProtectedRoute";
import Navbar from "../../../components/Navbar";
import api from "../../../lib/api";

const SLOT_LABELS = { morning: "Morning", afternoon: "Afternoon", evening: "Evening", night: "Night", bedtime: "Bedtime" };
const DAY_LABELS = [
  { value: 0, label: "Sun" }, { value: 1, label: "Mon" }, { value: 2, label: "Tue" },
  { value: 3, label: "Wed" }, { value: 4, label: "Thu" }, { value: 5, label: "Fri" }, { value: 6, label: "Sat" },
];
const ALL_DAYS = DAY_LABELS.map((d) => d.value);
const todayStr = () => {
  const d = new Date();
  const local = new Date(d.getTime() - d.getTimezoneOffset() * 60000);
  return local.toISOString().slice(0, 10);
};

function SectionLabel({ children }) {
  return (
    <Typography variant="caption" fontWeight={700} color="text.secondary" sx={{ display: "block", mb: 0.8, letterSpacing: 0.4 }}>
      {children}
    </Typography>
  );
}

function NewMedicineInner() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const editId = searchParams.get("id");
  const isEdit = !!editId;
  const fileInputRef = useRef(null);

  const [options, setOptions] = useState({ types: [], foodTimings: [], slots: [], takeWith: [] });
  const [loadingMedicine, setLoadingMedicine] = useState(isEdit);

  const [photoFile, setPhotoFile] = useState(null);
  const [photoPreview, setPhotoPreview] = useState("");
  const [existingPhotoUrl, setExistingPhotoUrl] = useState("");
  const [removePhoto, setRemovePhoto] = useState(false);

  const [name, setName] = useState("");
  const [type, setType] = useState("Tablet");
  const [dose, setDose] = useState("");

  const [foodTiming, setFoodTiming] = useState("any");
  const [foodOffsetMinutes, setFoodOffsetMinutes] = useState(30);
  const [takeWith, setTakeWith] = useState("water");

  const [slots, setSlots] = useState([]);
  const [customTime, setCustomTime] = useState("17:00");
  const [bedtimeOffsetMinutes, setBedtimeOffsetMinutes] = useState(0);
  const [daysOfWeek, setDaysOfWeek] = useState(ALL_DAYS);
  const [startDate, setStartDate] = useState(todayStr());
  const [endDate, setEndDate] = useState("");
  const [durationDays, setDurationDays] = useState("");

  const [alarmEnabled, setAlarmEnabled] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState("");

  useEffect(() => {
    api.get("/medicines/options").then((res) => res.data && setOptions(res.data));
  }, []);

  useEffect(() => {
    if (!editId) return;
    api.get(`/medicines/${editId}`).then((res) => {
      const m = res.data;
      setName(m.name || "");
      setType(m.type || "Tablet");
      setDose(m.dose || "");
      setFoodTiming(m.foodTiming || "any");
      setFoodOffsetMinutes(m.foodOffsetMinutes ?? 30);
      setTakeWith(m.takeWith || "water");
      setSlots(m.slots || []);
      setCustomTime(m.customTime || "17:00");
      setBedtimeOffsetMinutes(m.bedtimeOffsetMinutes ?? 0);
      setDaysOfWeek(m.daysOfWeek?.length ? m.daysOfWeek : ALL_DAYS);
      setStartDate(m.startDate ? m.startDate.slice(0, 10) : todayStr());
      setEndDate(m.endDate ? m.endDate.slice(0, 10) : "");
      setDurationDays(m.durationDays || "");
      setAlarmEnabled(!!m.alarmEnabled);
      setExistingPhotoUrl(m.photoUrl || "");
    }).catch(() => setError("Could not load this medicine.")).finally(() => setLoadingMedicine(false));
  }, [editId]);

  const needsCustomTime = foodTiming === "any" || slots.includes("evening");
  const needsBedtimeOffset = slots.includes("bedtime");
  const currentPhotoPreview = photoPreview || (!removePhoto ? existingPhotoUrl : "");

  const handlePhotoSelected = (file) => {
    if (!file) return;
    if (file.size > 5 * 1024 * 1024) {
      setError("Photo must be under 5MB.");
      return;
    }
    setPhotoFile(file);
    setPhotoPreview(URL.createObjectURL(file));
    setRemovePhoto(false);
  };

  const clearPhoto = () => {
    setPhotoFile(null);
    setPhotoPreview("");
    if (existingPhotoUrl) setRemovePhoto(true);
    setExistingPhotoUrl("");
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    setError("");
    if (!name.trim()) return setError("Medicine name is required.");
    if (!slots.length) return setError("Pick at least one time of day.");
    if (!daysOfWeek.length) return setError("Pick at least one day.");
    if (!startDate) return setError("Pick a start date.");
    if (endDate && endDate < startDate) return setError("End date can't be before the start date.");

    setSubmitting(true);
    try {
      const formData = new FormData();
      formData.append("name", name.trim());
      formData.append("type", type);
      formData.append("dose", dose);
      formData.append("foodTiming", foodTiming);
      formData.append("foodOffsetMinutes", Number(foodOffsetMinutes) || 30);
      formData.append("takeWith", takeWith);
      slots.forEach((s) => formData.append("slots", s));
      formData.append("customTime", needsCustomTime ? customTime : "");
      formData.append("bedtimeOffsetMinutes", needsBedtimeOffset ? Number(bedtimeOffsetMinutes) || 0 : 0);
      daysOfWeek.forEach((d) => formData.append("daysOfWeek", d));
      formData.append("startDate", startDate);
      formData.append("endDate", endDate || "");
      // endDate (if set) takes priority on the backend — only sent when
      // no explicit end date is picked, as a simpler "run for N days" shortcut.
      formData.append("durationDays", !endDate && durationDays ? Number(durationDays) : "");
      formData.append("alarmEnabled", alarmEnabled);
      if (photoFile) formData.append("photo", photoFile);
      if (isEdit && removePhoto) formData.append("removePhoto", "true");

      if (isEdit) {
        await api.patch(`/medicines/${editId}`, formData, { headers: { "Content-Type": "multipart/form-data" } });
      } else {
        await api.post("/medicines", formData, { headers: { "Content-Type": "multipart/form-data" } });
      }
      router.push("/medicine-reminders?tab=medicines");
    } catch (err) {
      setError(err?.response?.data?.message || "Could not save this medicine.");
    } finally {
      setSubmitting(false);
    }
  };

  if (loadingMedicine) {
    return (
      <>
        <Navbar />
        <Box sx={{ display: "flex", justifyContent: "center", py: 8 }}>
          <CircularProgress />
        </Box>
      </>
    );
  }

  return (
    <>
      <Navbar />
      <Container maxWidth="sm" sx={{ py: 3 }}>
        <Typography variant="h5" fontWeight={800} sx={{ mb: 2 }}>{isEdit ? "Edit Medicine" : "Add Medicine"}</Typography>

        {error && <Alert severity="error" sx={{ mb: 2, borderRadius: 2 }}>{error}</Alert>}

        <Paper elevation={0} sx={{ p: { xs: 2, sm: 3 }, border: "1px solid #ece9f5", borderRadius: 3 }}>
          <Box component="form" onSubmit={handleSubmit}>
            <Stack spacing={2.5}>

              {/* PHOTO */}
              <Box>
                <SectionLabel>Photo (optional)</SectionLabel>
                <Stack direction="row" spacing={1.5} alignItems="center">
                  {currentPhotoPreview ? (
                    <Box sx={{ position: "relative" }}>
                      <Avatar src={currentPhotoPreview} variant="rounded" sx={{ width: 76, height: 76, borderRadius: 2 }} />
                      <IconButton
                        size="small" onClick={clearPhoto}
                        sx={{ position: "absolute", top: -6, right: -6, bgcolor: "error.main", color: "#fff", width: 22, height: 22, "&:hover": { bgcolor: "error.dark" } }}
                      >
                        <CloseIcon sx={{ fontSize: 14 }} />
                      </IconButton>
                    </Box>
                  ) : (
                    <Button variant="outlined" component="label" startIcon={<AddAPhotoIcon />} sx={{ textTransform: "none", borderRadius: 2, height: 76 }}>
                      Upload Photo
                      <input
                        ref={fileInputRef} type="file" hidden accept="image/*"
                        onChange={(e) => { handlePhotoSelected(e.target.files?.[0]); e.target.value = ""; }}
                      />
                    </Button>
                  )}
                </Stack>
              </Box>

              <Divider />

              {/* BASIC INFO */}
              <Box>
                <SectionLabel>Basic Info</SectionLabel>
                <Stack spacing={2}>
                  <TextField label="Medicine Name" required fullWidth value={name} onChange={(e) => setName(e.target.value)} />
                  <Stack direction="row" spacing={2}>
                    <TextField select label="Type" fullWidth value={type} onChange={(e) => setType(e.target.value)}>
                      {(options.types.length ? options.types : ["Tablet"]).map((t) => (
                        <MenuItem key={t} value={t}>{t}</MenuItem>
                      ))}
                    </TextField>
                    <TextField label="Dose / Quantity" placeholder="e.g. 500mg, 2 tablets" fullWidth value={dose} onChange={(e) => setDose(e.target.value)} />
                  </Stack>
                </Stack>
              </Box>

              <Divider />

              {/* HOW TO TAKE IT */}
              <Box>
                <SectionLabel>How To Take It</SectionLabel>
                <Stack spacing={2}>
                  <Stack direction="row" spacing={2}>
                    <TextField select label="Food Timing" fullWidth value={foodTiming} onChange={(e) => setFoodTiming(e.target.value)}>
                      {(options.foodTimings.length ? options.foodTimings : [{ code: "any", label: "Anytime" }]).map((f) => (
                        <MenuItem key={f.code} value={f.code}>{f.label}</MenuItem>
                      ))}
                    </TextField>
                    <TextField select label="Take With" fullWidth value={takeWith} onChange={(e) => setTakeWith(e.target.value)}>
                      {(options.takeWith.length ? options.takeWith : [{ code: "water", label: "Water" }]).map((t) => (
                        <MenuItem key={t.code} value={t.code}>{t.label}</MenuItem>
                      ))}
                    </TextField>
                  </Stack>

                  {(foodTiming === "before" || foodTiming === "after") && (
                    <TextField
                      type="number" label={`Minutes ${foodTiming} food`} fullWidth
                      value={foodOffsetMinutes} onChange={(e) => setFoodOffsetMinutes(e.target.value)}
                      InputProps={{ inputProps: { min: 1, max: 180 } }}
                      helperText={`Dose will be scheduled ${foodOffsetMinutes || 0} min ${foodTiming} your meal time.`}
                    />
                  )}
                </Stack>
              </Box>

              <Divider />

              {/* SCHEDULE */}
              <Box>
                <SectionLabel>Schedule</SectionLabel>
                <Stack spacing={2}>
                  <Box>
                    <Typography variant="caption" color="text.secondary" sx={{ display: "block", mb: 0.8 }}>
                      Time(s) of day
                    </Typography>
                    <ToggleButtonGroup value={slots} onChange={(_e, v) => setSlots(v)} sx={{ flexWrap: "wrap" }}>
                      {(options.slots.length ? options.slots : Object.keys(SLOT_LABELS).map((code) => ({ code, label: SLOT_LABELS[code] }))).map((s) => (
                        <ToggleButton key={s.code} value={s.code} sx={{ textTransform: "none", fontWeight: 650 }}>
                          {s.label}
                        </ToggleButton>
                      ))}
                    </ToggleButtonGroup>
                  </Box>

                  {needsCustomTime && (
                    <TextField
                      type="time" label={slots.includes("evening") && foodTiming !== "any" ? "Evening dose time" : "Custom time"}
                      fullWidth value={customTime} onChange={(e) => setCustomTime(e.target.value)}
                      InputLabelProps={{ shrink: true }}
                      helperText="Evening doses and 'Anytime' food timing use this exact time instead of a meal time."
                    />
                  )}

                  {needsBedtimeOffset && (
                    <TextField
                      type="number" label="Minutes before bedtime" fullWidth
                      value={bedtimeOffsetMinutes} onChange={(e) => setBedtimeOffsetMinutes(e.target.value)}
                      InputProps={{ inputProps: { min: 0, max: 180 } }}
                      helperText="0 = exactly at your usual bedtime (set in Meal Times on the main page)."
                    />
                  )}

                  <Box>
                    <Typography variant="caption" color="text.secondary" sx={{ display: "block", mb: 0.8 }}>
                      Days
                    </Typography>
                    <ToggleButtonGroup value={daysOfWeek} onChange={(_e, v) => setDaysOfWeek(v)} sx={{ flexWrap: "wrap" }}>
                      {DAY_LABELS.map((d) => (
                        <ToggleButton key={d.value} value={d.value} sx={{ textTransform: "none", fontWeight: 650, minWidth: 48 }}>
                          {d.label}
                        </ToggleButton>
                      ))}
                    </ToggleButtonGroup>
                    <Button size="small" onClick={() => setDaysOfWeek(ALL_DAYS)} sx={{ textTransform: "none", ml: 1 }}>
                      Every day
                    </Button>
                  </Box>

                  <Box>
                    <Typography variant="caption" color="text.secondary" sx={{ display: "block", mb: 0.8 }}>
                      Start to end date
                    </Typography>
                    <Stack direction="row" spacing={2} alignItems="center" flexWrap="wrap" useFlexGap>
                      <TextField
                        type="date" label="Start Date" value={startDate}
                        onChange={(e) => setStartDate(e.target.value)}
                        InputLabelProps={{ shrink: true }} sx={{ minWidth: 160 }}
                      />
                      <Button size="small" onClick={() => setStartDate(todayStr())} sx={{ textTransform: "none" }}>
                        Today
                      </Button>
                      <TextField
                        type="date" label="End Date (optional)" value={endDate}
                        onChange={(e) => setEndDate(e.target.value)}
                        InputLabelProps={{ shrink: true }} sx={{ minWidth: 160 }}
                        inputProps={{ min: startDate }}
                      />
                      {endDate && (
                        <Button size="small" color="inherit" onClick={() => setEndDate("")} sx={{ textTransform: "none" }}>
                          Clear (ongoing)
                        </Button>
                      )}
                    </Stack>
                  </Box>

                  {!endDate && (
                    <TextField
                      type="number" label="...or just a duration (days, optional)" placeholder="Leave blank for ongoing"
                      fullWidth value={durationDays} onChange={(e) => setDurationDays(e.target.value)}
                      InputProps={{ inputProps: { min: 1 } }}
                      helperText="Alternative to End Date — set one or the other, not both."
                    />
                  )}
                </Stack>
              </Box>

              <Divider />

              {/* REMINDER */}
              <Box>
                <SectionLabel>Reminder</SectionLabel>
                <FormControlLabel
                  control={<Switch checked={alarmEnabled} onChange={(e) => setAlarmEnabled(e.target.checked)} />}
                  label="Ring like an alarm when due (vibrates + stays on screen until you respond)"
                />
              </Box>

              <Button
                type="submit"
                variant="contained"
                disabled={submitting}
                startIcon={submitting ? <CircularProgress size={16} color="inherit" /> : null}
                sx={{ py: 1.2, borderRadius: 2.5, textTransform: "none", fontWeight: 800, background: "linear-gradient(135deg,#7c3aed,#4c1d95)" }}
              >
                {submitting ? "Saving..." : isEdit ? "Save Changes" : "Add Medicine"}
              </Button>
            </Stack>
          </Box>
        </Paper>
      </Container>
    </>
  );
}

export default function NewMedicinePage() {
  return (
    <ProtectedRoute>
      <Suspense fallback={null}>
        <NewMedicineInner />
      </Suspense>
    </ProtectedRoute>
  );
}
