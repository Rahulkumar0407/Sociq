const BANNED = [
  "revolutionary",
  "game-changing",
  "game changer",
  "let that sink in",
  "bottom line:",
  "in conclusion",
  "the future looks bright",
  "only time will tell",
  "at the end of the day",
];

module.exports = (output) => {
  let o;
  try {
    o = JSON.parse(output);
  } catch {
    return true;
  }
  const lower = ((o && o.text) || "").toLowerCase();
  return !BANNED.some((phrase) => lower.includes(phrase));
};
