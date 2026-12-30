// Notification copy for the Medicine Reminder section — kept separate
// from messagePools.js (that one's for the unrelated Random Messages
// feature) so the two can evolve independently.

const DUE_TITLES = [
  "💊 Medicine Time!",
  "⏰ Don't forget your medicine",
  "💊 Reminder: time for your dose",
  "⏰ Time to take your medicine",
];

const COMPLIMENTS = [
  "Pura din ke saare doses on time liye — bahut badhiya!",
  "Health first! Aaj ka pura schedule complete — proud of you.",
  "Ek bhi dose miss nahi hui aaj. Keep it up!",
  "Discipline dikh raha hai — aaj ka medicine routine 100% complete.",
  "Well done! Aaj ki saari medicines time pe le li.",
  "Taking care of yourself, one dose at a time — aaj perfect raha.",
  "Great job staying consistent today!",
  "Aaj ka health goal achieve ho gaya — shabash!",
  "Apne aap ka itna khayal rakhna — ye asaan nahi hota. Well done today.",
];

const pick = (arr) => arr[Math.floor(Math.random() * arr.length)];

module.exports = {
  pickDueTitle: () => pick(DUE_TITLES),
  pickCompliment: () => pick(COMPLIMENTS),
};
