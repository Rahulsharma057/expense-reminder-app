"use client";

import { useEffect, useMemo, useState } from "react";
import { useRouter } from "next/navigation";

import {
  Box, Container, Typography, Stack, TextField, InputAdornment, Button,
  CircularProgress, Paper, Divider, Grid, Chip, ToggleButton, ToggleButtonGroup,
  IconButton,
} from "@mui/material";

import SearchIcon from "@mui/icons-material/Search";
import AssignmentReturnRoundedIcon from "@mui/icons-material/AssignmentReturnRounded";
import PersonRoundedIcon from "@mui/icons-material/PersonRounded";
import CategoryRoundedIcon from "@mui/icons-material/CategoryRounded";
import WarningAmberRoundedIcon from "@mui/icons-material/WarningAmberRounded";
import OpenInNewRoundedIcon from "@mui/icons-material/OpenInNewRounded";

import ProtectedRoute from "../../../components/ProtectedRoute";
import Navbar from "../../../components/Navbar";
import StatCard from "../../../components/StatCard";
import MarkAssetReturnDialog from "../../../components/MarkAssetReturnDialog";
import api from "../../../lib/api";

function isOverdue(item) {
  return item.expectedReturnDate && new Date(item.expectedReturnDate) < new Date();
}

function PendingReturnsInner() {
  const router = useRouter();

  const [items, setItems] = useState([]);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState("");
  const [groupBy, setGroupBy] = useState("employee"); // "employee" | "category"
  const [returnTarget, setReturnTarget] = useState(null);

  const load = () => {
    setLoading(true);
    api.get("/asset-issuances/pending-returns").then((res) => setItems(res.data || [])).finally(() => setLoading(false));
  };

  useEffect(() => { load(); }, []);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q) return items;
    return items.filter((item) =>
      item.itemName?.toLowerCase().includes(q) ||
      item.category?.toLowerCase().includes(q) ||
      item.serialNumber?.toLowerCase().includes(q) ||
      item.employee?.name?.toLowerCase().includes(q)
    );
  }, [items, search]);

  const groups = useMemo(() => {
    const map = new Map();

    for (const item of filtered) {
      const key = groupBy === "employee" ? (item.employee?._id || "unknown") : (item.category || "Other");
      if (!map.has(key)) {
        map.set(key, {
          key,
          heading: groupBy === "employee" ? (item.employee?.name || "Unknown employee") : (item.category || "Other"),
          subheading: groupBy === "employee" ? [item.employee?.designation, item.employee?.department].filter(Boolean).join(" • ") : "",
          employeeId: groupBy === "employee" ? item.employee?._id : null,
          items: [],
        });
      }
      map.get(key).items.push(item);
    }

    return [...map.values()].sort((a, b) => b.items.length - a.items.length);
  }, [filtered, groupBy]);

  const overdueCount = filtered.filter(isOverdue).length;
  const employeeCount = new Set(filtered.map((i) => i.employee?._id).filter(Boolean)).size;

  return (
    <Box sx={{ minHeight: "100vh", bgcolor: "background.default" }}>
      <Navbar />

      <Container maxWidth="lg" sx={{ py: { xs: 1.5, sm: 2.5 }, px: { xs: 1.25, sm: 2, md: 3 } }}>
        <Stack direction="row" justifyContent="space-between" alignItems="center" spacing={1} sx={{ mb: 1.75 }} flexWrap="wrap">
          <Stack direction="row" alignItems="center" spacing={1.1} sx={{ minWidth: 0 }}>
            <Box sx={{ width: { xs: 32, sm: 36 }, height: { xs: 32, sm: 36 }, flexShrink: 0, display: "flex", alignItems: "center", justifyContent: "center", borderRadius: 2, background: "linear-gradient(135deg, #FB923C, #EA580C)", color: "#FFFFFF" }}>
              <AssignmentReturnRoundedIcon sx={{ fontSize: { xs: 17, sm: 19 } }} />
            </Box>
            <Box sx={{ minWidth: 0 }}>
              <Typography sx={{ fontSize: { xs: 17, sm: 20 }, lineHeight: 1.2, fontWeight: 800, color: "text.primary" }}>Pending Returns</Typography>
              <Typography sx={{ fontSize: { xs: 10, sm: 11 }, color: "text.secondary", display: { xs: "none", sm: "block" } }}>
                Everything currently out — by employee, or by item
              </Typography>
            </Box>
          </Stack>
        </Stack>

        <Grid container spacing={{ xs: 1, sm: 1.25 }} sx={{ mb: 1.75 }}>
          <Grid item xs={6} sm={3}>
            <StatCard icon={<AssignmentReturnRoundedIcon />} label="Items Pending" value={filtered.length} color="#EA580C" bg="rgba(251,146,60,0.15)" />
          </Grid>
          <Grid item xs={6} sm={3}>
            <StatCard icon={<PersonRoundedIcon />} label="Employees Holding Items" value={employeeCount} color="#60A5FA" bg="rgba(96,165,250,0.15)" />
          </Grid>
          <Grid item xs={6} sm={3}>
            <StatCard icon={<WarningAmberRoundedIcon />} label="Overdue" value={overdueCount} color="#F87171" bg="rgba(248,113,113,0.15)" />
          </Grid>
          <Grid item xs={6} sm={3}>
            <StatCard icon={<CategoryRoundedIcon />} label="Categories" value={new Set(filtered.map((i) => i.category)).size} color="#8B5CF6" bg="rgba(139,92,246,0.15)" />
          </Grid>
        </Grid>

        <Paper elevation={0} sx={{ p: { xs: 1.25, sm: 1.75 }, mb: 2, borderRadius: { xs: 2.5, sm: 3 }, border: "1px solid", borderColor: "divider", bgcolor: "background.paper" }}>
          <Stack direction={{ xs: "column", sm: "row" }} spacing={1.25} alignItems={{ xs: "stretch", sm: "center" }} justifyContent="space-between">
            <TextField
              fullWidth size="small" placeholder="Search employee, item, category or serial number..."
              value={search} onChange={(e) => setSearch(e.target.value)}
              sx={{ maxWidth: { sm: 420 } }}
              InputProps={{ startAdornment: <InputAdornment position="start"><SearchIcon sx={{ fontSize: 20, color: "text.secondary" }} /></InputAdornment> }}
            />

            <ToggleButtonGroup
              exclusive size="small" value={groupBy}
              onChange={(_e, value) => value && setGroupBy(value)}
              sx={{ "& .MuiToggleButton-root": { textTransform: "none", fontWeight: 700, px: 1.5 } }}
            >
              <ToggleButton value="employee"><PersonRoundedIcon sx={{ fontSize: 16, mr: 0.6 }} /> By Employee</ToggleButton>
              <ToggleButton value="category"><CategoryRoundedIcon sx={{ fontSize: 16, mr: 0.6 }} /> By Item</ToggleButton>
            </ToggleButtonGroup>
          </Stack>
        </Paper>

        {loading ? (
          <Paper elevation={0} sx={{ minHeight: 260, display: "flex", flexDirection: "column", alignItems: "center", justifyContent: "center", borderRadius: 3, border: "1px solid", borderColor: "divider", bgcolor: "background.paper" }}>
            <CircularProgress size={30} thickness={4} sx={{ color: "primary.main" }} />
            <Typography sx={{ mt: 1.25, fontSize: 12, color: "text.secondary" }}>Loading...</Typography>
          </Paper>
        ) : groups.length === 0 ? (
          <Paper elevation={0} sx={{ minHeight: 280, display: "flex", flexDirection: "column", alignItems: "center", justifyContent: "center", textAlign: "center", px: 2, borderRadius: 3, border: "1px dashed", borderColor: "divider", bgcolor: "background.paper" }}>
            <AssignmentReturnRoundedIcon sx={{ fontSize: 32, color: "#EA580C", opacity: 0.6, mb: 1 }} />
            <Typography sx={{ fontSize: 16, fontWeight: 750, color: "text.primary" }}>Nothing pending</Typography>
            <Typography sx={{ mt: 0.5, maxWidth: 320, fontSize: 12, color: "text.secondary" }}>
              {search ? "Try a different search." : "Everything issued has been returned."}
            </Typography>
          </Paper>
        ) : (
          <Stack spacing={1.5}>
            {groups.map((group) => (
              <Paper key={group.key} elevation={0} sx={{ p: { xs: 1.5, sm: 2 }, borderRadius: 3, border: "1px solid", borderColor: "divider", bgcolor: "background.paper" }}>
                <Stack direction="row" justifyContent="space-between" alignItems="center" sx={{ mb: 1 }}>
                  <Stack direction="row" alignItems="center" spacing={1}>
                    <Typography fontWeight={800}>{group.heading}</Typography>
                    {group.subheading && <Typography variant="caption" color="text.secondary">{group.subheading}</Typography>}
                    <Chip size="small" label={group.items.length} sx={{ bgcolor: "rgba(96,165,250,0.15)", color: "#2563EB", fontWeight: 700 }} />
                  </Stack>
                  {groupBy === "employee" && group.employeeId && (
                    <IconButton size="small" onClick={() => router.push(`/employees/${group.employeeId}`)} title="Open employee profile">
                      <OpenInNewRoundedIcon sx={{ fontSize: 16 }} />
                    </IconButton>
                  )}
                </Stack>

                <Stack spacing={0.75}>
                  {group.items.map((item) => {
                    const overdue = isOverdue(item);
                    return (
                      <Stack
                        key={item._id}
                        direction="row"
                        alignItems="center"
                        justifyContent="space-between"
                        spacing={1}
                        sx={{
                          p: 1, borderRadius: 2, border: "1px solid", borderColor: overdue ? "rgba(248,113,113,0.4)" : "divider",
                          cursor: "pointer", "&:hover": { bgcolor: "rgba(0,0,0,0.02)" },
                        }}
                        onClick={() => router.push(`/assets/${item._id}`)}
                      >
                        <Box sx={{ minWidth: 0, flex: 1 }}>
                          <Typography fontWeight={700} fontSize={13} noWrap>
                            {groupBy === "employee" ? item.itemName : (item.employee?.name || "Unknown employee")}
                            {item.quantity > 1 ? ` ×${item.quantity}` : ""}
                          </Typography>
                          <Stack direction="row" spacing={0.6} alignItems="center" flexWrap="wrap" useFlexGap>
                            <Typography variant="caption" color="text.secondary">
                              {groupBy === "employee" ? item.category : item.itemName} • issued {new Date(item.issueDate).toLocaleDateString("en-IN", { day: "2-digit", month: "short" })}
                            </Typography>
                            {overdue && <Chip size="small" label="Overdue" sx={{ height: 18, fontSize: 9.5, bgcolor: "rgba(248,113,113,0.2)", color: "#F87171", fontWeight: 700 }} />}
                          </Stack>
                        </Box>

                        <Button
                          size="small" variant="outlined"
                          onClick={(e) => { e.stopPropagation(); setReturnTarget(item); }}
                          sx={{ textTransform: "none", borderRadius: 2, flexShrink: 0, fontSize: 11 }}
                        >
                          Mark Returned
                        </Button>
                      </Stack>
                    );
                  })}
                </Stack>
              </Paper>
            ))}
          </Stack>
        )}

        <Divider sx={{ mt: 3, opacity: 0.3 }} />
        <Typography sx={{ textAlign: "center", mt: 1.5, mb: 1, fontSize: 10, color: "text.secondary" }}>
          Expense Reminder • Pending Returns
        </Typography>
      </Container>

      <MarkAssetReturnDialog
        open={!!returnTarget}
        asset={returnTarget}
        onClose={() => setReturnTarget(null)}
        onUpdated={() => { setReturnTarget(null); load(); }}
      />
    </Box>
  );
}

export default function PendingReturnsPage() {
  return (
    <ProtectedRoute>
      <PendingReturnsInner />
    </ProtectedRoute>
  );
}
