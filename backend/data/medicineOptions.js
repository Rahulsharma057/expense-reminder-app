// Lookup/options data for the Medicine Reminder section — mirrors the
// pattern used by travelClasses.js / travelCities.js elsewhere in data/.
const MEDICINE_TYPES = ["Tablet", "Capsule", "Syrup", "Drops", "Injection", "Ointment", "Other"];

const FOOD_TIMINGS = [
  { code: "before", label: "Before Food" },
  { code: "after", label: "After Food" },
  { code: "with", label: "With Food" },
  { code: "any", label: "Anytime" },
];

const SLOTS = [
  { code: "morning", label: "Morning" },
  { code: "afternoon", label: "Afternoon" },
  { code: "evening", label: "Evening" },
  { code: "night", label: "Night" },
  { code: "bedtime", label: "Bedtime" },
];

const TAKE_WITH = [
  { code: "water", label: "Water" },
  { code: "milk", label: "Milk" },
  { code: "juice", label: "Juice" },
  { code: "none", label: "Nothing" },
  { code: "other", label: "Other" },
];

module.exports = { MEDICINE_TYPES, FOOD_TIMINGS, SLOTS, TAKE_WITH };
