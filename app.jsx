const { useState, useMemo, useEffect, useRef, useId } = React;

// ============ Design tokens — Liquid Glass ============
// bg #0A0A0A · glass border rgba(255,255,255,.08)
// accents: purple #C026D3 · pink #DB2777 · cyan #22D3EE · cyan-light #67E8F9

const QUADRANTS = [
  { id: "q1", label: "فوری و مهم", sub: "همین الان", color: "#DB2777" },
  { id: "q2", label: "مهم، غیرفوری", sub: "برنامه‌ریزی کن", color: "#C026D3" },
  { id: "q3", label: "فوری، غیرمهم", sub: "واگذار یا سریع رد کن", color: "#22D3EE" },
  { id: "q4", label: "غیرفوری و غیرمهم", sub: "بعداً یا حذف", color: "#6B7280" },
];
const DAYPARTS = [
  { id: "morning", label: "صبح" }, { id: "noon", label: "ظهر" },
  { id: "evening", label: "عصر" }, { id: "night", label: "شب" },
];
const PRIORITIES = [
  { level: 1, label: "پایین" }, { level: 2, label: "متوسط" },
  { level: 3, label: "بالا" }, { level: 4, label: "بحرانی" },
];
const STATUS_ORDER = ["todo", "doing", "done"];
const STATUS_LABEL = { todo: "برای انجام", doing: "در حال انجام", done: "انجام‌شده" };
const DURATIONS = [25, 45, 60];


// ============ Jalali (Persian) calendar engine ============
// Ported from the Obsidian build (src/jalali.js). Conversion goes through the
// browser's built-in Persian calendar (Intl "en-US-u-ca-persian") instead of
// hand-rolled leap-year tables, so it stays correct for any year. If the
// Obsidian plugin already injected window.Jalali, reuse that instance.
const Jalali = (typeof window !== "undefined" && window.Jalali) || (() => {
  var FA_FMT = new Intl.DateTimeFormat("en-US-u-ca-persian", {
    year: "numeric",
    month: "numeric",
    day: "numeric",
    timeZone: "UTC"
  });
  function toJalaliParts(dateObj) {
    return gregorianToJalali(dateObj.getFullYear(), dateObj.getMonth() + 1, dateObj.getDate());
  }
  function gregorianToJalali(gy, gm, gd) {
    const d = new Date(Date.UTC(gy, gm - 1, gd, 12));
    const parts = FA_FMT.formatToParts(d);
    const get = (t2) => Number(parts.find((p) => p.type === t2).value);
    return { jy: get("year"), jm: get("month"), jd: get("day") };
  }
  function jKey(jy, jm, jd) {
    return jy * 400 + jm * 32 + jd;
  }
  function jalaliToGregorian(jy, jm, jd) {
    const target = jKey(jy, jm, jd);
    let lo = Math.floor(Date.UTC(jy + 620, 0, 1) / 864e5);
    let hi = Math.floor(Date.UTC(jy + 622, 11, 31) / 864e5);
    const keyAt = (days) => {
      const d2 = new Date(days * 864e5);
      const p = gregorianToJalali(d2.getUTCFullYear(), d2.getUTCMonth() + 1, d2.getUTCDate());
      return jKey(p.jy, p.jm, p.jd);
    };
    while (lo < hi) {
      const mid = Math.floor((lo + hi) / 2);
      if (keyAt(mid) < target) lo = mid + 1;
      else hi = mid;
    }
    const d = new Date(lo * 864e5);
    return { gy: d.getUTCFullYear(), gm: d.getUTCMonth() + 1, gd: d.getUTCDate() };
  }
  function fromJalaliParts(jy, jm, jd, hours = 0, minutes = 0) {
    const g = jalaliToGregorian(jy, jm, jd);
    return new Date(g.gy, g.gm - 1, g.gd, hours, minutes);
  }
  function jalaliMonthLength(jy, jm) {
    const start = jalaliToGregorian(jy, jm, 1);
    const nextJy = jm === 12 ? jy + 1 : jy;
    const nextJm = jm === 12 ? 1 : jm + 1;
    const next = jalaliToGregorian(nextJy, nextJm, 1);
    const d1 = Date.UTC(start.gy, start.gm - 1, start.gd);
    const d2 = Date.UTC(next.gy, next.gm - 1, next.gd);
    return Math.round((d2 - d1) / 864e5);
  }
  function isLeapJalaliYear(jy) {
    return jalaliMonthLength(jy, 12) === 30;
  }
  var MONTH_NAMES_FA = ["فروردین", "اردیبهشت", "خرداد", "تیر", "مرداد", "شهریور", "مهر", "آبان", "آذر", "دی", "بهمن", "اسفند"];
  var WEEKDAY_NAMES_FA = ["یکشنبه", "دوشنبه", "سه‌شنبه", "چهارشنبه", "پنجشنبه", "جمعه", "شنبه"];
  var WEEKDAY_SHORT_FA = ["ی", "د", "س", "چ", "پ", "ج", "ش"];
  var WEEK_ORDER = [6, 0, 1, 2, 3, 4, 5];
  function formatJalali(dateObj, opts = {}) {
    const { jy, jm, jd } = toJalaliParts(dateObj);
    const withWeekday = opts.weekday !== false;
    const weekdayStr = withWeekday ? WEEKDAY_NAMES_FA[dateObj.getDay()] + "، " : "";
    return `${weekdayStr}${jd} ${MONTH_NAMES_FA[jm - 1]}${opts.year === false ? "" : " " + jy}`.trim();
  }
  function formatJalaliNumeric(dateObj, sep = "/") {
    const { jy, jm, jd } = toJalaliParts(dateObj);
    const p2 = (n) => String(n).padStart(2, "0");
    return `${jy}${sep}${p2(jm)}${sep}${p2(jd)}`;
  }
  function jalaliDateKey(dateObj) {
    return formatJalaliNumeric(dateObj, "-");
  }
  function addDays(dateObj, n) {
    const d = new Date(dateObj);
    d.setDate(d.getDate() + n);
    return d;
  }
  function jalaliStartOfWeek(dateObj) {
    return addDays(dateObj, -WEEK_ORDER.indexOf(dateObj.getDay()));
  }
  function jalaliStartOfMonth(dateObj) {
    const { jy, jm } = toJalaliParts(dateObj);
    return fromJalaliParts(jy, jm, 1);
  }
  function jalaliStartOfYear(dateObj) {
    const { jy } = toJalaliParts(dateObj);
    return fromJalaliParts(jy, 1, 1);
  }
  function jalaliAddMonths(dateObj, n) {
    let { jy, jm, jd } = toJalaliParts(dateObj);
    const total = jy * 12 + (jm - 1) + n;
    jy = Math.floor(total / 12);
    jm = total % 12 + 1;
    return fromJalaliParts(jy, jm, Math.min(jd, jalaliMonthLength(jy, jm)));
  }
  function jalaliMonthGrid(dateObj) {
    const monthStart = jalaliStartOfMonth(dateObj);
    const { jy, jm } = toJalaliParts(monthStart);
    const monthEnd = addDays(monthStart, jalaliMonthLength(jy, jm) - 1);
    const gridStart = jalaliStartOfWeek(monthStart);
    const gridEnd = addDays(jalaliStartOfWeek(monthEnd), 6);
    const days = [];
    for (let c = gridStart; c <= gridEnd; c = addDays(c, 1)) days.push(c);
    return days;
  }
  function isSameJalaliDay(a, b) {
    return jalaliDateKey(a) === jalaliDateKey(b);
  }
  return {
    gregorianToJalali,
    jalaliToGregorian,
    isLeapJalaliYear,
    jalaliMonthLength,
    toJalaliParts,
    fromJalaliParts,
    formatJalali,
    formatJalaliNumeric,
    jalaliDateKey,
    addDays,
    jalaliStartOfWeek,
    jalaliStartOfMonth,
    jalaliStartOfYear,
    jalaliAddMonths,
    jalaliMonthGrid,
    isSameJalaliDay,
    MONTH_NAMES_FA,
    WEEKDAY_NAMES_FA,
    WEEKDAY_SHORT_FA,
    WEEK_ORDER
  };

})();
const JALALI_MONTHS_FA = Jalali.MONTH_NAMES_FA;

// ============ Recurrence: full scheduling engine ============
// getDay(): 0=یکشنبه ... 6=شنبه
const WEEKDAYS = [
  { id: 6, short: "ش", label: "شنبه" }, { id: 0, short: "ی", label: "یکشنبه" },
  { id: 1, short: "د", label: "دوشنبه" }, { id: 2, short: "س", label: "سه‌شنبه" },
  { id: 3, short: "چ", label: "چهارشنبه" }, { id: 4, short: "پ", label: "پنجشنبه" },
  { id: 5, short: "ج", label: "جمعه" },
];
const GREGORIAN_MONTHS_FA = ["ژانویه", "فوریه", "مارس", "آوریل", "می", "ژوئن", "ژوئیه", "اوت", "سپتامبر", "اکتبر", "نوامبر", "دسامبر"];
const RECURRENCE_TYPES = [["none", "بدون تکرار"], ["daily", "روزانه"], ["weekly", "هفتگی"], ["monthly", "ماهانه (شمسی)"], ["yearly", "سالانه (شمسی)"], ["even", "روزهای زوج"], ["odd", "روزهای فرد"]];

// Is this task's current cycle "due" on the given date? (drives both the reset logic and the "today" widgets)
function isTaskDueOn(task, dateObj) {
  // One-off daily-plan tasks belong to exactly one calendar day.
  if (task.planDate) return task.planDate === dateKeyOf(dateObj);
  if (!task.recurrence || task.recurrence === "none") return true;
  if (task.recurrence === "daily") return true;
  if (task.recurrence === "weekly") {
    const days = task.recurrenceWeekdays && task.recurrenceWeekdays.length ? task.recurrenceWeekdays : [dateObj.getDay()];
    return days.includes(dateObj.getDay());
  }
  // Monthly/yearly are Jalali-based for new tasks (parity with the Obsidian
  // build, stamped recurrenceCalendar: "jalali"). Tasks saved by older web
  // versions have no flag and were Gregorian-based, so unflagged tasks keep
  // their old meaning; AddTaskModal offers an explicit شمسی/میلادی switch,
  // and restoring an Obsidian-shaped backup stamps them "jalali" (see
  // restoreBackup) since that build never wrote the flag.
  if (task.recurrence === "monthly") {
    if (task.recurrenceCalendar !== "jalali") return dateObj.getDate() === (task.recurrenceDay || 1);
    return Jalali.toJalaliParts(dateObj).jd === (task.recurrenceDay || 1);
  }
  if (task.recurrence === "yearly") {
    if (task.recurrenceCalendar !== "jalali") return dateObj.getDate() === (task.recurrenceDay || 1) && (dateObj.getMonth() + 1) === (task.recurrenceMonth || 1);
    const { jm, jd } = Jalali.toJalaliParts(dateObj);
    return jd === (task.recurrenceDay || 1) && jm === (task.recurrenceMonth || 1);
  }
  if (task.recurrence === "even") return Jalali.toJalaliParts(dateObj).jd % 2 === 0;
  if (task.recurrence === "odd") return Jalali.toJalaliParts(dateObj).jd % 2 === 1;
  return true;
}
// Short human label describing the recurrence pattern, for badges in the task list.
function recurrenceLabel(task) {
  if (!task.recurrence || task.recurrence === "none") return null;
  if (task.recurrence === "daily") return "هر روز";
  if (task.recurrence === "weekly") {
    const days = task.recurrenceWeekdays || [];
    if (!days.length) return "هفتگی";
    return days.slice().sort((a, b) => (WEEKDAYS.findIndex(w => w.id === a)) - (WEEKDAYS.findIndex(w => w.id === b))).map((d) => WEEKDAYS.find((w) => w.id === d)?.label).join("، ");
  }
  if (task.recurrence === "monthly") return task.recurrenceCalendar === "jalali"
    ? `ماهانه · روز ${task.recurrenceDay || 1} (شمسی)`
    : `ماهانه · روز ${task.recurrenceDay || 1} (میلادی)`;
  if (task.recurrence === "yearly") return task.recurrenceCalendar === "jalali"
    ? `سالانه · ${task.recurrenceDay || 1} ${JALALI_MONTHS_FA[(task.recurrenceMonth || 1) - 1]}`
    : `سالانه · ${task.recurrenceDay || 1} ${GREGORIAN_MONTHS_FA[(task.recurrenceMonth || 1) - 1]}`;
  if (task.recurrence === "even") return "روزهای زوج (شمسی)";
  if (task.recurrence === "odd") return "روزهای فرد (شمسی)";
  return null;
}
const BOOK_STATUSES = [
  { id: "want", label: "می‌خوام بخونم", color: "#6B7280" },
  { id: "reading", label: "در حال مطالعه", color: "#22D3EE" },
  { id: "finished", label: "خوانده‌شده", color: "#C026D3" },
];

const dayColor = (id) => ({ morning: "var(--lf-t3)", noon: "#22D3EE", evening: "#C026D3", night: "#DB2777" }[id]);
const dayGlow = (id) => ({ morning: "rgba(103,232,249,.6)", noon: "rgba(34,211,238,.6)", evening: "rgba(192,38,211,.6)", night: "rgba(219,39,119,.6)" }[id]);
const uid = () => Date.now() + Math.random();

function parseYouTubeId(url) {
  const patterns = [
    /(?:youtube\.com\/watch\?v=)([\w-]{11})/,
    /(?:youtu\.be\/)([\w-]{11})/,
    /(?:youtube\.com\/embed\/)([\w-]{11})/,
    /(?:youtube\.com\/shorts\/)([\w-]{11})/,
  ];
  for (const p of patterns) { const m = url.match(p); if (m) return m[1]; }
  return null;
}
function formatWhen(v) {
  if (!v) return null;
  const [d, t] = v.split("T");
  return `${d} ${t || ""}`.trim();
}

// ============ Storage adapter ============
// Works two ways with zero other code changes:
//  - As a normal website: falls through to plain browser localStorage.
//  - As an Obsidian plugin: the plugin sets `window.__lifeflowObsidianApp = this.app`
//    before mounting, and this adapter transparently switches to Obsidian's
//    vault-scoped app.loadLocalStorage/saveLocalStorage instead — so data stays
//    scoped to that vault rather than leaking across every vault in the install.
const storage = {
  get(key) {
    const obsApp = typeof window !== "undefined" && window.__lifeflowObsidianApp;
    if (obsApp) return obsApp.loadLocalStorage(key);
    return window.localStorage.getItem(key);
  },
  set(key, value) {
    const obsApp = typeof window !== "undefined" && window.__lifeflowObsidianApp;
    try {
      if (obsApp) obsApp.saveLocalStorage(key, value);
      else window.localStorage.setItem(key, value);
      return true;
    } catch (e) { return false; }
  },
};

const STORAGE_KEY = "lifeflow_data_v1";
function loadSavedData() {
  try {
    const raw = storage.get(STORAGE_KEY);
    return raw ? JSON.parse(raw) : {};
  } catch (e) {
    return {};
  }
}

// ============ Cloud sync (Cloudflare Worker + D1) ============
const SYNC_CONFIG_KEY = "lifeflow_sync_v1";
function loadSyncConfig() {
  try {
    const raw = storage.get(SYNC_CONFIG_KEY);
    return raw ? JSON.parse(raw) : { url: "", code: "" };
  } catch (e) {
    return { url: "", code: "" };
  }
}
function saveSyncConfig(cfg) {
  try { storage.set(SYNC_CONFIG_KEY, JSON.stringify(cfg)); return true; } catch (e) { return false; }
}
function genSyncCode() {
  const chars = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789"; // no ambiguous 0/O or 1/I
  const arr = new Uint32Array(8);
  if (window.crypto && window.crypto.getRandomValues) window.crypto.getRandomValues(arr);
  let s = "";
  for (let i = 0; i < 8; i++) {
    const n = arr[i] || Math.floor(Math.random() * 4294967296);
    s += chars[n % chars.length];
  }
  return s.slice(0, 4) + "-" + s.slice(4, 8);
}

// ============ App settings: theme + language ============
const SETTINGS_KEY = "lifeflow_settings_v1";
const LANGUAGES = [
  { id: "fa", label: "فارسی", dir: "rtl" },
  { id: "en", label: "English", dir: "ltr" },
  { id: "fr", label: "Français", dir: "ltr" },
  { id: "ar", label: "العربية", dir: "rtl" },
];
const DEFAULT_NOTIFICATIONS = { taskReminders: true, pomodoroEnd: true, learningDeadlines: true, dailyDigest: false, habitsReminders: true };
function loadSettings() {
  try {
    const raw = storage.get(SETTINGS_KEY);
    if (!raw) return { theme: "dark", language: "fa", notifications: { ...DEFAULT_NOTIFICATIONS } };
    const parsed = JSON.parse(raw);
    return { theme: "dark", language: "fa", ...parsed, notifications: { ...DEFAULT_NOTIFICATIONS, ...(parsed.notifications || {}) } };
  } catch (e) { return { theme: "dark", language: "fa", notifications: { ...DEFAULT_NOTIFICATIONS } }; }
}
function saveSettings(s) { try { storage.set(SETTINGS_KEY, JSON.stringify(s)); return true; } catch (e) { return false; } }

// ---- i18n ----
// Core navigation/chrome is translated across all 4 languages. Deeper per-tab content
// (Study/Fitness/Learning internals, etc.) still shows Persian text and will be extended
// incrementally — see the README roadmap.
const I18N = {
  nav_dashboard: { fa: "داشبورد", en: "Dashboard", fr: "Tableau de bord", ar: "لوحة التحكم" },
  nav_tasks: { fa: "تسک‌ها", en: "Tasks", fr: "Tâches", ar: "المهام" },
  nav_habits: { fa: "عادت‌ها", en: "Habits", fr: "Habitudes", ar: "العادات" },
  nav_planning: { fa: "برنامه‌ریزی", en: "Planning", fr: "Planification", ar: "التخطيط" },
  nav_calendar: { fa: "تقویم", en: "Calendar", fr: "Calendrier", ar: "التقويم" },
  nav_study: { fa: "مطالعه", en: "Study", fr: "Étude", ar: "الدراسة" },
  nav_fitness: { fa: "ورزش", en: "Fitness", fr: "Sport", ar: "اللياقة" },
  nav_learning: { fa: "یادگیری", en: "Learning", fr: "Apprentissage", ar: "التعلم" },
  nav_pomodoro: { fa: "پومودورو", en: "Pomodoro", fr: "Pomodoro", ar: "بومودورو" },
  nav_notes: { fa: "یادداشت‌ها", en: "Notes", fr: "Notes", ar: "الملاحظات" },
  branch_home: { fa: "خانه", en: "Home", fr: "Accueil", ar: "الرئيسية" },
  branch_plan: { fa: "برنامه", en: "Plan", fr: "Plan", ar: "الخطة" },
  branch_grow: { fa: "رشد", en: "Growth", fr: "Progrès", ar: "النمو" },
  branch_learn: { fa: "دانش", en: "Learn", fr: "Savoir", ar: "المعرفة" },
  branch_more: { fa: "بیشتر", en: "More", fr: "Plus", ar: "المزيد" },
  pomodoro_timer: { fa: "تایمر", en: "Timer", fr: "Minuteur", ar: "المؤقت" },
  pomodoro_report: { fa: "گزارش", en: "Report", fr: "Rapport", ar: "التقرير" },
  pomodoro_work: { fa: "کار", en: "Work", fr: "Travail", ar: "عمل" },
  pomodoro_short_break: { fa: "استراحت کوتاه", en: "Short break", fr: "Pause courte", ar: "استراحة قصيرة" },
  pomodoro_long_break: { fa: "استراحت بلند", en: "Long break", fr: "Pause longue", ar: "استراحة طويلة" },
  pomodoro_assign_task: { fa: "اختصاص به تسک (اختیاری)", en: "Assign to a task (optional)", fr: "Assigner à une tâche (optionnel)", ar: "ربط بمهمة (اختياري)" },
  pomodoro_no_task: { fa: "بدون تسک", en: "No task", fr: "Sans tâche", ar: "بدون مهمة" },
  pomodoro_start: { fa: "شروع", en: "Start", fr: "Démarrer", ar: "ابدأ" },
  pomodoro_pause: { fa: "توقف", en: "Pause", fr: "Pause", ar: "إيقاف" },
  pomodoro_reset: { fa: "ریست", en: "Reset", fr: "Réinitialiser", ar: "إعادة" },
  pomodoro_skip: { fa: "رد شدن", en: "Skip", fr: "Passer", ar: "تخطي" },
  pomodoro_settings: { fa: "تنظیمات پومودورو", en: "Pomodoro settings", fr: "Réglages Pomodoro", ar: "إعدادات بومودورو" },
  progress_task: { fa: "تسک روند‌دار", en: "Progressive task", fr: "Tâche progressive", ar: "مهمة تقدمية" },
  notes_lists: { fa: "لیست‌ها", en: "Lists", fr: "Listes", ar: "القوائم" },
  notes_journal: { fa: "یادداشت روزانه", en: "Journal", fr: "Journal", ar: "اليوميات" },
  add_task: { fa: "تسک جدید", en: "New task", fr: "Nouvelle tâche", ar: "مهمة جديدة" },
  backup_manager: { fa: "مدیریت بکاپ", en: "Backup manager", fr: "Sauvegardes", ar: "إدارة النسخ" },
  settings: { fa: "تنظیمات", en: "Settings", fr: "Paramètres", ar: "الإعدادات" },
  save: { fa: "ذخیره", en: "Save", fr: "Enregistrer", ar: "حفظ" },
  cancel: { fa: "انصراف", en: "Cancel", fr: "Annuler", ar: "إلغاء" },
  close: { fa: "بستن", en: "Close", fr: "Fermer", ar: "إغلاق" },
  appearance: { fa: "حالت ظاهری", en: "Appearance", fr: "Apparence", ar: "المظهر" },
  dark_mode: { fa: "تیره", en: "Dark", fr: "Sombre", ar: "داكن" },
  light_mode: { fa: "روشن", en: "Light", fr: "Clair", ar: "فاتح" },
  language: { fa: "زبان", en: "Language", fr: "Langue", ar: "اللغة" },
  ai_provider_section: { fa: "دستیار هوش مصنوعی", en: "AI assistant", fr: "Assistant IA", ar: "مساعد الذكاء الاصطناعي" },
  ai_provider_hint: { fa: "کلید API خودت رو از هر کدوم از این سرویس‌ها وارد کن تا کارت خلاصه‌ی هفتگی کار کنه. کلید فقط رو همین مرورگر ذخیره می‌شه.", en: "Enter your own API key from any of these providers so the weekly AI summary card works. The key is stored only in this browser.", fr: "Entrez votre propre clé API de l'un de ces fournisseurs pour activer le résumé IA hebdomadaire. La clé est stockée uniquement dans ce navigateur.", ar: "أدخل مفتاح API الخاص بك من أحد هذه المزودين لتفعيل ملخص الأسبوع بالذكاء الاصطناعي. يُخزَّن المفتاح في هذا المتصفح فقط." },
  ai_provider: { fa: "ارائه‌دهنده", en: "Provider", fr: "Fournisseur", ar: "المزود" },
  api_key: { fa: "کلید API", en: "API key", fr: "Clé API", ar: "مفتاح API" },
  streak_days: { fa: "روز استریک", en: "day streak", fr: "jours de suite", ar: "أيام متتالية" },
  today_progress: { fa: "پیشرفت امروز", en: "Today's progress", fr: "Progrès du jour", ar: "تقدم اليوم" },
  todays_plan: { fa: "برنامه امروز", en: "Today's plan", fr: "Plan du jour", ar: "خطة اليوم" },
  see_all: { fa: "همه", en: "All", fr: "Tout", ar: "الكل" },
  urgent_important: { fa: "فوری و مهم", en: "Urgent & important", fr: "Urgent et important", ar: "عاجل ومهم" },
  no_tasks_yet: { fa: "هنوز تسکی نداری", en: "No tasks yet", fr: "Aucune tâche pour l'instant", ar: "لا توجد مهام بعد" },
  no_tasks_today: { fa: "امروز تسک زمان‌بندی‌شده‌ای نداری 🎉", en: "Nothing scheduled for today 🎉", fr: "Rien de prévu aujourd'hui 🎉", ar: "لا توجد مهام لهذا اليوم 🎉" },
  ai_summary_title: { fa: "خلاصه هفته با هوش مصنوعی", en: "AI weekly summary", fr: "Résumé IA hebdomadaire", ar: "ملخص الأسبوع بالذكاء الاصطناعي" },
  get_summary: { fa: "دریافت", en: "Get summary", fr: "Obtenir", ar: "احصل عليه" },
  retry: { fa: "دوباره", en: "Retry", fr: "Réessayer", ar: "إعادة المحاولة" },
  ai_no_key: { fa: "برای دریافت خلاصه، اول از بخش تنظیمات یه کلید API وارد کن.", en: "To get a summary, first add an API key in Settings.", fr: "Pour obtenir un résumé, ajoutez d'abord une clé API dans les Paramètres.", ar: "للحصول على ملخص، أضف أولاً مفتاح API في الإعدادات." },
  open_settings: { fa: "برو به تنظیمات", en: "Open settings", fr: "Ouvrir les paramètres", ar: "فتح الإعدادات" },
  cloud_sync: { fa: "همگام‌سازی ابری", en: "Cloud sync", fr: "Synchronisation cloud", ar: "المزامنة السحابية" },
};
function t(key, lang) {
  const entry = I18N[key];
  if (!entry) return key;
  return entry[lang] || entry.fa || key;
}

// ============ Multi-provider AI (bring-your-own-key) ============
const AI_CONFIG_KEY = "lifeflow_ai_v1";
const AI_PROVIDERS = [
  { id: "anthropic", label: "Anthropic (Claude)" },
  { id: "openai", label: "OpenAI (GPT)" },
  { id: "xai", label: "xAI (Grok)" },
  { id: "kimi", label: "Kimi (Moonshot AI)" },
  { id: "custom", label: "سازگار با OpenAI (سفارشی)" },
];
const AI_DEFAULT_MODELS = { anthropic: "claude-sonnet-4-6", openai: "gpt-4o-mini", xai: "grok-2-latest", kimi: "moonshot-v1-8k", custom: "gpt-4o-mini" };
function loadAiConfig() {
  try {
    const raw = storage.get(AI_CONFIG_KEY);
    return raw ? { provider: "anthropic", apiKey: "", endpoint: "", model: "", ...JSON.parse(raw) } : { provider: "anthropic", apiKey: "", endpoint: "", model: "" };
  } catch (e) { return { provider: "anthropic", apiKey: "", endpoint: "", model: "" }; }
}
function saveAiConfig(cfg) { try { storage.set(AI_CONFIG_KEY, JSON.stringify(cfg)); return true; } catch (e) { return false; } }

async function callAiChat(cfg, messages, maxTokens = 800) {
  const provider = cfg.provider || "anthropic";
  const apiKey = cfg.apiKey || "";
  const model = (cfg.model || "").trim() || AI_DEFAULT_MODELS[provider] || "gpt-4o-mini";
  if (provider === "anthropic" && !cfg.endpoint) {
    const system = messages.filter((m) => m.role === "system").map((m) => m.content).join("\n");
    const res = await fetch("https://api.anthropic.com/v1/messages", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "x-api-key": apiKey,
        "anthropic-version": "2023-06-01",
        "anthropic-dangerous-direct-browser-access": "true",
      },
      body: JSON.stringify({
        model, max_tokens: maxTokens,
        ...(system ? { system } : {}),
        messages: messages.filter((m) => m.role !== "system"),
      }),
    });
    if (!res.ok) { const e = await res.json().catch(() => ({})); throw new Error(e?.error?.message || `HTTP ${res.status}`); }
    const data = await res.json();
    return (data.content || []).map((c) => c.text || "").join("\n").trim();
  }
  // OpenAI, xAI, Kimi and any custom provider speak the OpenAI-compatible
  // chat/completions shape. A custom endpoint may be a base URL
  // (https://api.example.com/v1) or the full .../chat/completions URL.
  const ENDPOINTS = {
    openai: "https://api.openai.com/v1/chat/completions",
    xai: "https://api.x.ai/v1/chat/completions",
    kimi: "https://api.moonshot.ai/v1/chat/completions",
  };
  let url = (cfg.endpoint || "").trim() || ENDPOINTS[provider];
  if (!url) throw new Error("آدرس endpoint رو تو تنظیمات وارد کن.");
  if (!url.endsWith("/chat/completions")) url = url.replace(/\/$/, "") + "/chat/completions";
  const res = await fetch(url, {
    method: "POST",
    headers: { "Content-Type": "application/json", "Authorization": `Bearer ${apiKey}` },
    body: JSON.stringify({ model, max_tokens: maxTokens, messages }),
  });
  if (!res.ok) { const e = await res.json().catch(() => ({})); throw new Error(e?.error?.message || `HTTP ${res.status}`); }
  const data = await res.json();
  return (data.choices?.[0]?.message?.content || "").trim();
}
async function callAiProvider(provider, apiKey, prompt) {
  return callAiChat({ provider, apiKey }, [{ role: "user", content: prompt }], 300);
}

const savedData = loadSavedData();

// ============ Gamification ============
function computeStats({ tasks, books, videos, podcasts, exercises, projects, habits = [] }) {
  const tasksDone = tasks.filter((t) => t.status === "done").length;
  const booksFinished = books.filter((b) => b.status === "finished").length;
  const videosWatched = videos.filter((v) => v.watched).length;
  const podcastsListened = podcasts.filter((p) => p.listened).length;
  const exercisesDone = exercises.filter((e) => e.done).length;
  const practiceDone = projects.reduce((s, p) => s
    + (p.practice || []).filter((i) => i.done).length
    + (p.subsections || []).filter((sec) => sec.linkedTaskId && tasks.find((t) => t.id === sec.linkedTaskId)?.status === "done").length, 0);
  const milestonesDone = projects.reduce((s, p) => s + (p.milestones || []).filter((i) => i.done).length, 0);
  const scheduledTasks = tasks.filter((t) => t.time).length;
  const habitCheckins = habits.reduce((sum, h) => sum + Object.keys(h.checkins || {}).length, 0);
  const xp = tasksDone * 10 + booksFinished * 50 + videosWatched * 15 + podcastsListened * 10 + exercisesDone * 15 + practiceDone * 15 + milestonesDone * 20 + habitCheckins * 5;
  const levelSize = 150;
  const level = Math.floor(xp / levelSize) + 1;
  const xpIntoLevel = xp % levelSize;
  return { tasksDone, booksFinished, videosWatched, podcastsListened, exercisesDone, practiceDone, milestonesDone, scheduledTasks, xp, level, xpIntoLevel, levelSize };
}
const BADGES = [
  { id: "first-task", label: "شروع قدرتمند", icon: "check", test: (s) => s.tasksDone >= 1 },
  { id: "reader", label: "کتاب‌خوان", icon: "book", test: (s) => s.booksFinished >= 1 },
  { id: "streak7", label: "استریک هفتگی", icon: "flame", test: (s) => s.streak >= 7 },
  { id: "athlete", label: "ورزشکار", icon: "dumbbell", test: (s) => s.exercisesDone >= 5 },
  { id: "builder", label: "پروژه‌ساز", icon: "graduation-cap", test: (s) => s.milestonesDone >= 1 },
  { id: "organizer", label: "سازمان‌ده", icon: "clock", test: (s) => s.scheduledTasks >= 3 },
];
function GamificationCard({ stats, streak }) {
  const s = { ...stats, streak };
  const pct = Math.round((stats.xpIntoLevel / stats.levelSize) * 100);
  return (
    <GlassCard className="p-4">
      <div className="flex items-center justify-between mb-2">
        <div className="flex items-center gap-2">
          <div className="w-9 h-9 rounded-xl flex items-center justify-center font-extrabold text-sm" style={{ background: "linear-gradient(135deg,#C026D3,#DB2777)" }}>{stats.level}</div>
          <div>
            <p className="text-sm font-bold text-white">سطح {stats.level}</p>
            <p className="text-[10px] text-slate-400">{stats.xp} امتیاز کل</p>
          </div>
        </div>
        <span className="text-[10px] text-slate-500">{stats.xpIntoLevel}/{stats.levelSize} تا سطح بعد</span>
      </div>
      <div className="h-1.5 rounded-full bg-white/[0.08] overflow-hidden mb-3">
        <div className="h-full rounded-full" style={{ width: `${pct}%`, background: "linear-gradient(90deg,#C026D3,#22D3EE)" }} />
      </div>
      <div className="flex gap-2 overflow-x-auto pb-1">
        {BADGES.map((b) => {
          const unlocked = b.test(s);
          const glyph = unlocked ? b.icon : "lock";
          return (
            <div key={b.id} className="shrink-0 flex flex-col items-center gap-1 w-14">
              <div className="w-10 h-10 rounded-xl flex items-center justify-center" style={{ background: unlocked ? "rgba(192,38,211,.18)" : "rgba(255,255,255,.04)" }}>
                <Ic name={glyph} size={16} />
              </div>
              <span className="text-[9px] text-center leading-tight" style={{ color: unlocked ? "var(--lf-soft)" : "#475569" }}>{b.label}</span>
            </div>
          );
        })}
      </div>
    </GlassCard>
  );
}

// ============ AI weekly summary (calls Claude via the Anthropic API) ============
function AiSummaryCard({ stats, streak, lang, onOpenSettings, onOpenChat }) {
  const [loading, setLoading] = useState(false);
  const [summary, setSummary] = useState("");
  const [err, setErr] = useState("");
  const [aiCfg] = useState(() => loadAiConfig());

  const getSummary = async () => {
    setLoading(true);
    setSummary("");
    setErr("");
    try {
      const prompt = `این آمار هفته‌ی من در اپ مدیریت زندگی «زندگی‌آرام» است: ${stats.tasksDone} تسک انجام‌شده، ${stats.booksFinished} کتاب تمام‌شده، ${stats.exercisesDone} تمرین انجام‌شده، استریک ${streak} روز. لطفاً یک خلاصه‌ی کوتاه، صمیمی و انگیزشی (حداکثر ۳ جمله) به فارسی بنویس و یک پیشنهاد عملی و مشخص برای هفته بعد بده. فقط متن فارسی، بدون مقدمه اضافه.`;
      const text = await callAiChat(aiCfg, [{ role: "user", content: prompt }], 300);
      setSummary(text || "چیزی برنگشت، دوباره امتحان کن.");
    } catch (e) {
      setErr(e.message || "خطای نامشخص");
    }
    setLoading(false);
  };

  const hasKey = !!aiCfg.apiKey;

  return (
    <GlassCard className="p-4">
      <div className="flex items-center justify-between mb-2">
        <p className="text-sm font-bold text-slate-200 flex items-center gap-1.5"><Ic name="sparkles" size={15} className="text-fuchsia-300" /> {t("ai_summary_title", lang)}</p>
        {hasKey && (
          <button onClick={getSummary} disabled={loading} className="text-[11px] px-3 py-1.5 rounded-lg bg-fuchsia-500/20 text-fuchsia-300 font-medium flex items-center gap-1.5 disabled:opacity-50">
            {loading && <span className="w-3 h-3 border-2 border-fuchsia-300/40 border-t-violet-300 rounded-full animate-spin inline-block" />} {summary ? t("retry", lang) : t("get_summary", lang)}
          </button>
        )}
      </div>
      {!hasKey && (
        <div className="text-[11px] text-slate-500">
          <p className="mb-2">{t("ai_no_key", lang)}</p>
          <button onClick={onOpenSettings} className="text-fuchsia-300 font-medium">{t("open_settings", lang)} ←</button>
        </div>
      )}
      {hasKey && err && <p className="text-xs text-rose-400">{err}</p>}
      {hasKey && summary && <p className="text-xs text-slate-300 leading-relaxed whitespace-pre-line">{summary}</p>}
      {hasKey && !summary && !err && !loading && <p className="text-[11px] text-slate-500">برای دریافت خلاصه و پیشنهاد این هفته، دکمه رو بزن</p>}
      <button onClick={onOpenChat} className="mt-3 w-full rounded-xl py-2.5 text-xs font-bold text-white" style={{ background: "linear-gradient(135deg,#C026D3,#DB2777)" }}>
        گفتگو با دستیار هوش مصنوعی
      </button>
    </GlassCard>
  );
}

// ============ Global search ============
function GlobalSearchModal({ onClose, onNavigate, tasks, books, videos, podcasts, exercises, projects, habits = [] }) {
  const [q, setQ] = useState("");
  const query = q.trim().toLowerCase();
  const match = (s) => s && s.toLowerCase().includes(query);

  const results = query.length < 1 ? [] : [
    ...tasks.filter((t) => match(t.title)).map((t) => ({ id: "t" + t.id, label: t.title, sub: "تسک", tab: "tasks", icon: "clipboard", color: "#C026D3" })),
    ...books.filter((b) => match(b.title) || match(b.author)).map((b) => ({ id: "b" + b.id, label: b.title, sub: "کتاب · " + b.author, tab: "study", icon: "book", color: "#C026D3" })),
    ...videos.filter((v) => match(v.title)).map((v) => ({ id: "v" + v.id, label: v.title, sub: "ویدیو", tab: "study", icon: "play", color: "#C026D3" })),
    ...podcasts.filter((p) => match(p.title)).map((p) => ({ id: "p" + p.id, label: p.title, sub: "پادکست", tab: "study", icon: "headphones", color: "#22D3EE" })),
    ...exercises.filter((e) => match(e.name)).map((e) => ({ id: "e" + e.id, label: e.name, sub: "تمرین", tab: "fitness", icon: "dumbbell", color: "#DB2777" })),
    ...projects.filter((p) => match(p.title)).map((p) => ({ id: "pr" + p.id, label: p.title, sub: "پروژه یادگیری", tab: "learning", icon: "graduation-cap", color: "#C026D3" })),
    ...projects.flatMap((p) => (p.subsections || []).filter((sec) => match(sec.title)).map((sec) => ({ id: "sec" + sec.id, label: sec.title, sub: "زیربخش یادگیری · " + p.title, tab: "learning", icon: "graduation-cap", color: "#22D3EE" }))),
    ...habits.filter((h) => match(h.title)).map((h) => ({ id: "hb" + h.id, label: h.title, sub: "عادت", tab: "habits", icon: h.icon || "repeat", color: h.color || "#C026D3" })),
  ];

  return (
    <div className="fixed inset-0 z-50 bg-black/70 backdrop-blur-sm flex flex-col" onClick={onClose}>
      <div className="max-w-md mx-auto w-full px-4 pt-8" onClick={(e) => e.stopPropagation()}>
        <div className="flex items-center gap-2 mb-4">
          <div className="flex-1 flex items-center gap-2 bg-white/[0.06] border border-white/10 rounded-xl px-3 py-2.5">
            <Ic name="search" size={16} className="text-slate-400 shrink-0" />
            <input autoFocus value={q} onChange={(e) => setQ(e.target.value)} placeholder="جستجوی سراسری — تسک، کتاب، ویدیو، تمرین..."
              className="flex-1 bg-transparent text-white text-sm outline-none placeholder:text-slate-500" />
          </div>
          <button onClick={onClose} className="text-slate-400"><Ic name="x" size={22} /></button>
        </div>
        <div className="space-y-2 overflow-y-auto max-h-[70vh]">
          {query.length > 0 && results.length === 0 && <p className="text-xs text-slate-500 text-center py-6">نتیجه‌ای پیدا نشد</p>}
          {results.map((r) => {
            const glyph = r.icon;
            return (
              <button key={r.id} onClick={() => { onNavigate(r.tab); onClose(); }} className="w-full flex items-center gap-3 bg-white/[0.04] border border-white/[0.07] rounded-xl px-3 py-2.5 text-right">
                <div className="w-8 h-8 rounded-lg flex items-center justify-center shrink-0" style={{ background: `${r.color}22` }}><Ic name={glyph} size={14} /></div>
                <div className="min-w-0 flex-1"><p className="text-xs text-slate-100 truncate">{r.label}</p><p className="text-[10px] text-slate-500">{r.sub}</p></div>
              </button>
            );
          })}
        </div>
      </div>
    </div>
  );
}

// ============ Shared bits ============
// ============ Shared bits ============
const ICON_PATHS = {
  plus: "M12 5v14M5 12h14",
  x: "M6 6l12 12M18 6L6 18",
  check: "M5 12.5l4.5 4.5L19 7",
  "check-square": "M9 12l2 2 4-4 M5 5h14v14H5Z",
  flame: "M12 3c1 3-3 4-3 8a3 3 0 0 0 6 0c0-1-1-2-1-3 2 1 3 3 3 5a5 5 0 0 1-10 0c0-4 3-6 5-10Z",
  "book-open": "M12 6c-1.5-1.2-4-2-7-2v13c3 0 5.5.8 7 2 1.5-1.2 4-2 7-2V4c-3 0-5.5.8-7 2ZM12 6v13",
  dumbbell: "M6 8v8M4 10v4M20 10v4M18 8v8M8 12h8",
  "graduation-cap": "M2 9l10-4 10 4-10 4-10-4ZM6 11v4c0 1.5 3 3 6 3s6-1.5 6-3v-4M22 9v6",
  clipboard: "M9 4h6a1 1 0 0 1 1 1v1H8V5a1 1 0 0 1 1-1Z M9 12h6M9 16h6",
  home: "M4 11 12 4l8 7M6 10v9a1 1 0 0 0 1 1h4v-6h2v6h4a1 1 0 0 0 1-1v-9",
  clock: "M12 7v5l3.5 2",
  tag: "M4 4h8l8 8-8 8-8-8V4Z",
  "chevron-left": "M15 6l-6 6 6 6",
  "chevron-right": "M9 6l6 6-6 6",
  "chevron-down": "M6 9l6 6 6-6",
  more: "M5 12h.01M12 12h.01M19 12h.01",
  bell: "M6 9a6 6 0 1 1 12 0c0 5 2 6 2 6H4s2-1 2-6ZM10 20a2 2 0 0 0 4 0",
  repeat: "M17 2l4 4-4 4M3 11V9a4 4 0 0 1 4-4h14M7 22l-4-4 4-4M21 13v2a4 4 0 0 1-4 4H3",
  play: "M7 5v14l12-7Z",
  headphones: "M4 13v-1a8 8 0 0 1 16 0v1",
  book: "M6 3h11a2 2 0 0 1 2 2v15l-6-2-6 2V5a2 2 0 0 1 2-2Z",
  "external-link": "M9 15 20 4M14 4h6v6M20 13v6a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2V6a2 2 0 0 1 2-2h6",
  sparkles: "M12 3l1.5 4.5L18 9l-4.5 1.5L12 15l-1.5-4.5L6 9l4.5-1.5L12 3ZM19 15l.8 2.2L22 18l-2.2.8L19 21l-.8-2.2L16 18l2.2-.8L19 15Z",
  download: "M12 3v12M7 10l5 5 5-5M5 21h14",
  folder: "M3 7a2 2 0 0 1 2-2h4l2 2h8a2 2 0 0 1 2 2v8a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V7Z",
  search: "M21 21l-4.3-4.3",
  trash: "M4 7h16M9 7V5a2 2 0 0 1 2-2h2a2 2 0 0 1 2 2v2M6 7l1 13a2 2 0 0 0 2 2h6a2 2 0 0 0 2-2l1-13M10 11v6M14 11v6",
  calendar: "M16 3v4M8 3v4M3 10h18",
  lock: "M7 10V7a5 5 0 0 1 10 0v3M12 15v2",
  sunrise: "M12 3v4M5 12l1.5 1.5M19 12l-1.5 1.5M2 20h20",
  sun: "M12 3v2M12 19v2M4 12H2M22 12h-2M5.6 5.6l1.4 1.4M17 17l1.4 1.4M5.6 18.4l1.4-1.4M17 7l1.4-1.4",
  sunset: "M12 21v-4M5 12l1.5-1.5M19 12l-1.5-1.5M2 20h20",
  moon: "M21 12.8A9 9 0 1 1 11.2 3a7 7 0 0 0 9.8 9.8Z",
  "trending-up": "M3 17l6-6 4 4 8-8M15 7h6v6",
  grid: "M3 3h8v8H3zM13 3h8v8h-8zM3 13h8v8H3zM13 13h8v8h-8z",
  columns: "M3 4h6v16H3zM15 4h6v16h-6z",
  location: "M12 21s7-6.5 7-12a7 7 0 1 0-14 0c0 5.5 7 12 7 12Z",
  edit: "M4 20h4L18.5 9.5a2.1 2.1 0 0 0-3-3L5 17v3ZM14 6.5l3 3",
  cloud: "M7 18a4.2 4.2 0 0 1-.6-8.36A5.5 5.5 0 0 1 16.9 8.2 4.3 4.3 0 0 1 16.3 18H7Z",
  copy: "M8 8V5a1 1 0 0 1 1-1h10a1 1 0 0 1 1 1v10a1 1 0 0 1-1 1h-3",
  upload: "M12 21V9M7 13l5-5 5 5M5 4h14",
  settings: "M10.5 3h3l.5 2.2a7 7 0 0 1 2 1.15l2.15-.75 1.5 2.6-1.7 1.5a7 7 0 0 1 0 2.3l1.7 1.5-1.5 2.6-2.15-.75a7 7 0 0 1-2 1.15L13.5 21h-3l-.5-2.2a7 7 0 0 1-2-1.15l-2.15.75-1.5-2.6 1.7-1.5a7 7 0 0 1 0-2.3l-1.7-1.5 1.5-2.6 2.15.75a7 7 0 0 1 2-1.15Z M12 15.2a3.2 3.2 0 1 0 0-6.4 3.2 3.2 0 0 0 0 6.4Z",
};
const ICON_EXTRA = {
  clipboard: <rect x="5" y="6" width="14" height="15" rx="2" />,
  home: null,
  clock: <circle cx="12" cy="12" r="9" />,
  search: <circle cx="11" cy="11" r="7" />,
  folder: null,
  calendar: <rect x="3" y="5" width="18" height="16" rx="2" />,
  lock: <rect x="5" y="10" width="14" height="10" rx="2" />,
  sunrise: <circle cx="12" cy="16" r="3.5" />,
  sun: <circle cx="12" cy="12" r="4" />,
  sunset: <circle cx="12" cy="14" r="3.5" />,
  location: <circle cx="12" cy="9" r="2.3" />,
  copy: <rect x="3" y="8" width="10" height="10" rx="2" />,
};
function Ic({ name, size = 16, className = "", style = {}, color }) {
  if (!name) return null;
  return (
    <svg viewBox="0 0 24 24" width={size} height={size} className={className}
      style={{ display: "inline-block", verticalAlign: "middle", flexShrink: 0, color: color || "currentColor", ...style }}
      fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round">
      {ICON_EXTRA[name]}
      <path d={ICON_PATHS[name] || ""} />
    </svg>
  );
}
function GlassCard({ children, className = "" }) {
  return (
    <div className={`glass-panel rounded-2xl overflow-hidden ${className}`}>
      <div className="glass-sheen" />
      <div className="relative z-[1]">{children}</div>
    </div>
  );
}

// ============ Galaxy background: nebula blobs + canvas starfield ============
function GalaxyBackground() {
  const canvasRef = useRef(null);
  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext("2d");
    const dpr = Math.min(window.devicePixelRatio || 1, 1.5);
    let raf, stars = [], w = 0, h = 0, frame = 0;
    function resize() {
      w = canvas.clientWidth; h = canvas.clientHeight;
      canvas.width = w * dpr; canvas.height = h * dpr;
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      const count = Math.min(110, Math.floor((w * h) / 8000));
      stars = Array.from({ length: count }, () => ({
        x: Math.random() * w, y: Math.random() * h,
        r: Math.random() * 1.2 + 0.25,
        speed: Math.random() * 0.015 + 0.005,
        phase: Math.random() * Math.PI * 2,
        tint: Math.random() > 0.88 ? "196,181,253" : Math.random() > 0.75 ? "125,211,252" : "255,255,255",
      }));
    }
    resize();
    window.addEventListener("resize", resize);
    const reduceMotion = window.matchMedia && window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    let t = 0;
    function draw() {
      frame++;
      if (!reduceMotion && frame % 2 === 0) { // ~30fps twinkle, half the GPU/CPU work of 60fps
        t += 1;
        ctx.clearRect(0, 0, w, h);
        for (const s of stars) {
          const tw = 0.35 + 0.65 * (0.5 + 0.5 * Math.sin(t * s.speed + s.phase));
          ctx.beginPath();
          ctx.fillStyle = `rgba(${s.tint},${tw})`;
          ctx.arc(s.x, s.y, s.r, 0, Math.PI * 2);
          ctx.fill();
        }
      } else if (reduceMotion && frame === 1) {
        ctx.clearRect(0, 0, w, h);
        for (const s of stars) {
          ctx.beginPath();
          ctx.fillStyle = `rgba(${s.tint},0.6)`;
          ctx.arc(s.x, s.y, s.r, 0, Math.PI * 2);
          ctx.fill();
        }
      }
      raf = requestAnimationFrame(draw);
    }
    draw();
    return () => { cancelAnimationFrame(raf); window.removeEventListener("resize", resize); };
  }, []);
  return (
    <div className="fixed inset-0 z-0 overflow-hidden pointer-events-none" style={{ background: "#050308", contain: "strict" }}>
      <div className="nebula nebula-1" />
      <div className="nebula nebula-2" />
      <canvas ref={canvasRef} className="absolute inset-0 w-full h-full" />
      <div className="absolute inset-0" style={{ background: "radial-gradient(ellipse 90% 60% at 50% 105%, rgba(0,0,0,.75), transparent 60%)" }} />
      <div className="absolute inset-0" style={{ background: "radial-gradient(ellipse 70% 40% at 50% -10%, rgba(0,0,0,.55), transparent 60%)" }} />
    </div>
  );
}

// ============ Page transition: 3D liquid-glass pane swap ============
function PageTransition({ pageKey, children }) {
  return (
    <div style={{ perspective: 1400 }}>
      <div key={pageKey} className="glass-pane-enter">{children}</div>
    </div>
  );
}

function LightBackground() {
  return (
    <div className="fixed inset-0 z-0 overflow-hidden pointer-events-none" style={{ background: "linear-gradient(160deg,#F5F3FB 0%,#EFEAFB 45%,#F7EEF5 100%)" }}>
      <div className="nebula" style={{ width: 480, height: 480, top: -160, left: -120, background: "radial-gradient(circle,#E9A5F1,transparent 70%)", opacity: 0.5, animation: "nebulaDrift 34s ease-in-out infinite alternate" }} />
      <div className="nebula" style={{ width: 520, height: 520, bottom: -220, right: -180, background: "radial-gradient(circle,#93E4F5,transparent 70%)", opacity: 0.45, animation: "nebulaDrift 40s ease-in-out infinite alternate", animationDelay: "-9s" }} />
    </div>
  );
}
function StatPill({ icon, label, value, color }) {
  return (
    <GlassCard className="flex items-center gap-3 px-4 py-3 flex-1 min-w-[130px]">
      <div className="w-9 h-9 rounded-xl flex items-center justify-center shrink-0" style={{ background: `${color}22` }}>
        <Ic name={icon} size={18} />
      </div>
      <div className="flex flex-col leading-tight min-w-0">
        <span className="text-white font-bold text-base truncate">{value}</span>
        <span className="text-slate-400 text-[11px] truncate">{label}</span>
      </div>
    </GlassCard>
  );
}
function PriorityBars({ level }) {
  return (
    <div className="flex items-center gap-[2px]">
      {[1, 2, 3, 4].map((i) => (
        <span key={i} className="w-[3px] rounded-full" style={{ height: 3 + i * 2, background: i <= level ? "#DB2777" : "rgba(255,255,255,0.12)" }} />
      ))}
    </div>
  );
}
function Chip({ active, onClick, children, color = "#C026D3" }) {
  return (
    <button type="button" onClick={onClick} className="rounded-lg px-2.5 py-1.5 text-[11px] font-medium border transition-all duration-200"
      style={{ borderColor: active ? color : "rgba(255,255,255,.1)", background: active ? `${color}26` : "rgba(255,255,255,.03)", color: active ? color : "var(--lf-muted)", boxShadow: active ? `0 0 12px ${color}44, inset 0 1px 0 rgba(255,255,255,.15)` : "none" }}>
      {children}
    </button>
  );
}
function ModalShell({ title, onClose, onSubmit, footer, children }) {
  const content = (
    <div
      onClick={onClose}
      style={{ position: "fixed", inset: 0, zIndex: 9999, display: "flex", alignItems: "flex-end", justifyContent: "center", background: "rgba(0,0,0,0.55)", backdropFilter: "blur(6px)", WebkitBackdropFilter: "blur(6px)" }}
    >
      <form
        onClick={(e) => e.stopPropagation()}
        onSubmit={(e) => { e.preventDefault(); if (onSubmit) onSubmit(); }}
        className="modal-glass-pop"
        style={{
          width: "100%", maxWidth: 440, maxHeight: "85%", display: "flex", flexDirection: "column",
          borderTopLeftRadius: 28, borderTopRightRadius: 28, position: "relative", overflow: "hidden",
          background: "var(--lf-modal-bg)",
          backdropFilter: "blur(28px) saturate(160%)", WebkitBackdropFilter: "blur(28px) saturate(160%)",
          border: "1px solid rgba(255,255,255,0.12)", boxShadow: "0 -10px 50px rgba(0,0,0,.5), inset 0 1px 0 rgba(255,255,255,.14)",
        }}
      >
        <div className="glass-sheen" />
        <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", padding: "20px 20px 12px", flexShrink: 0, position: "relative", zIndex: 1 }}>
          <h3 className="text-white font-bold text-lg" style={{ margin: 0 }}>{title}</h3>
          <button type="button" onClick={onClose} className="text-slate-400 hover:text-white w-8 h-8 rounded-full flex items-center justify-center bg-white/[0.06] border border-white/10"><Ic name="x" size={18} /></button>
        </div>
        <div style={{ padding: "0 20px", overflowY: "auto", flex: "1 1 auto", minHeight: 0, position: "relative", zIndex: 1 }}>
          {children}
        </div>
        {footer && (
          <div style={{ padding: "12px 20px 20px", flexShrink: 0, borderTop: "1px solid rgba(255,255,255,0.1)", position: "relative", zIndex: 1 }}>
            {footer}
          </div>
        )}
      </form>
    </div>
  );
  // Portal straight to <body>: this guarantees the modal always renders on top,
  // no matter which component/container it was opened from.
  return ReactDOM.createPortal(content, document.body);
}
function TextInput(props) {
  return <input {...props} className={`w-full bg-white/[0.05] border border-white/10 rounded-xl px-4 py-3 text-white placeholder:text-slate-500 text-sm mb-3 outline-none focus:border-fuchsia-400/60 ${props.className || ""}`} />;
}
const chartTick = { fill: "#64748b", fontSize: 10 };
const chartTooltipStyle = { background: "var(--lf-tooltip-bg)", border: "1px solid rgba(128,110,170,.35)", borderRadius: 10, fontSize: 11, color: "var(--lf-tooltip-color)" };
function SubTabs({ options, value, onChange }) {
  return (
    <div className="flex bg-white/[0.05] border border-white/10 rounded-xl p-1 overflow-x-auto">
      {options.map(([id, label, Icon]) => (
        <button key={id} onClick={() => onChange(id)} className={`flex-1 shrink-0 flex items-center justify-center gap-1.5 rounded-lg py-2 px-2 text-xs font-medium whitespace-nowrap ${value === id ? "bg-white/10 text-white" : "text-slate-400"}`}>
          {Icon && <Ic name={Icon} size={13} />} {label}
        </button>
      ))}
    </div>
  );
}

// ============ Day Arc ============
function DayArc({ tasks, lang }) {
  const size = 220, stroke = 16, r = (size - stroke) / 2, cx = size / 2, cy = size / 2;
  const segAngle = 180 / 4, startAngle = 180;
  const polar = (a, radius) => { const rad = (a * Math.PI) / 180; return [cx + radius * Math.cos(rad), cy + radius * Math.sin(rad)]; };
  const arcPath = (a0, a1, radius) => {
    const [x0, y0] = polar(a0, radius), [x1, y1] = polar(a1, radius);
    return `M ${x0} ${y0} A ${radius} ${radius} 0 ${a1 - a0 > 180 ? 1 : 0} 1 ${x1} ${y1}`;
  };
  const segments = DAYPARTS.map((dp, i) => {
    const dayTasks = tasks.filter((t) => t.daypart === dp.id);
    const done = dayTasks.filter((t) => t.status === "done").length;
    return { ...dp, ratio: dayTasks.length ? done / dayTasks.length : 0, a0: startAngle + i * segAngle, a1: startAngle + (i + 1) * segAngle };
  });
  const totalDone = tasks.filter((t) => t.status === "done").length;
  const pct = tasks.length ? Math.round((totalDone / tasks.length) * 100) : 0;

  return (
    <div className="relative flex flex-col items-center">
      <svg width={size} height={size / 2 + 20} viewBox={`0 0 ${size} ${size / 2 + 20}`}>
        <defs>
          <radialGradient id="dayarc-glow" cx="50%" cy="100%" r="70%">
            <stop offset="0%" stopColor="#C026D3" stopOpacity="0.18" />
            <stop offset="100%" stopColor="#C026D3" stopOpacity="0" />
          </radialGradient>
        </defs>
        <path d={`M 8 ${size / 2 + 8} A ${size / 2 - 2} ${size / 2 - 2} 0 0 1 ${size - 8} ${size / 2 + 8}`} fill="url(#dayarc-glow)" stroke="none" />
        {segments.map((s) => <path key={s.id} d={arcPath(s.a0 + 3, s.a1 - 3, r)} stroke="rgba(255,255,255,.06)" strokeWidth={stroke} fill="none" strokeLinecap="round" />)}
        {segments.map((s) => {
          if (s.ratio <= 0) return null;
          const sweep = s.a0 + 3 + (s.a1 - s.a0 - 6) * s.ratio;
          return <path key={s.id + "f"} d={arcPath(s.a0 + 3, sweep, r)} stroke={dayColor(s.id)} strokeWidth={stroke} fill="none" strokeLinecap="round" pathLength="100" className="chart-line-draw" style={{ filter: `drop-shadow(0 0 6px ${dayGlow(s.id)})` }} />;
        })}
      </svg>
      <div className="absolute top-[62%] flex flex-col items-center">
        <span className="text-4xl font-extrabold leading-none" style={{ background: "linear-gradient(135deg,var(--lf-grad-a),var(--lf-t1))", WebkitBackgroundClip: "text", backgroundClip: "text", color: "transparent" }}>{pct}%</span>
        <span className="text-[11px] text-slate-400 mt-1.5">{t("today_progress", lang)}</span>
      </div>
      <div className="flex gap-4 mt-2">
        {segments.map((s) => (
          <div key={s.id} className="flex flex-col items-center gap-1">
            <span className="w-2 h-2 rounded-full" style={{ background: dayColor(s.id) }} />
            <span className="text-[10px] text-slate-400">{s.label}</span>
          </div>
        ))}
      </div>
    </div>
  );
}

// ============ Progressive (trend) tasks ============
// Numeric-goal tasks (e.g. "604 صفحه"): instead of done/not-done, progress is
// logged day by day until progressCurrent reaches progressTarget.
function ProgressiveTaskBar({ task, onAddProgress }) {
  const [amount, setAmount] = useState("");
  const pct = task.progressTarget ? Math.min(100, Math.round(((task.progressCurrent || 0) / task.progressTarget) * 100)) : 0;
  const submit = () => {
    const n = Number(amount);
    if (!n || n <= 0 || !onAddProgress) return;
    onAddProgress(task.id, n);
    setAmount("");
  };
  return (
    <div className="mt-1.5">
      <div className="flex items-center justify-between text-[10px] text-slate-400 mb-1">
        <span>{task.progressCurrent || 0} / {task.progressTarget} {task.progressUnit}</span>
        <span className="font-bold" style={{ color: pct >= 100 ? "#22D3EE" : "#C026D3" }}>{pct}%</span>
      </div>
      <div className="h-1.5 rounded-full bg-white/[0.08] overflow-hidden mb-1.5">
        <div className="h-full rounded-full" style={{ width: `${pct}%`, background: pct >= 100 ? "#22D3EE" : "linear-gradient(90deg,#C026D3,#22D3EE)" }} />
      </div>
      {pct < 100 && (
        <form className="flex items-center gap-1.5" onSubmit={(e) => { e.preventDefault(); submit(); }}>
          <input type="number" min="0" value={amount} onChange={(e) => setAmount(e.target.value)}
            placeholder={`+ چند ${task.progressUnit || ""}`}
            className="flex-1 bg-white/[0.05] border border-white/10 rounded-lg px-2 py-1 text-[11px] text-white placeholder:text-slate-500 outline-none" />
          <button type="submit" className="px-2.5 py-1 rounded-lg bg-cyan-500/20 text-cyan-300 text-[11px] font-medium">ثبت</button>
        </form>
      )}
    </div>
  );
}

// ============ Task row ============
function TaskRow({ task, onToggle, onSchedule, onDelete, onEdit, onAddProgress }) {
  const q = QUADRANTS.find((x) => x.id === task.quad) || QUADRANTS[1];
  const [openSched, setOpenSched] = useState(false);
  const isProgressive = task.progressType === "progressive";
  return (
    <div className="py-2.5 border-b border-white/[0.05] last:border-0">
      <div className="flex items-center gap-3 px-1">
        {isProgressive ? (
          <span className="w-6 h-6 rounded-full border-2 flex items-center justify-center shrink-0"
            style={{ borderColor: task.status === "done" ? "#22D3EE" : "rgba(255,255,255,.25)" }}>
            <Ic name="trending-up" size={12} className="text-cyan-300" />
          </span>
        ) : (
          <button onClick={() => onToggle(task.id)}
            className="w-6 h-6 rounded-full border-2 flex items-center justify-center shrink-0"
            style={{ borderColor: task.status === "done" ? q.color : "rgba(255,255,255,.25)", background: task.status === "done" ? q.color : "transparent" }}>
            {task.status === "done" && <Ic name="check" size={14} color="#0A0A0A" strokeWidth={3} />}
          </button>
        )}
        <div className="flex-1 min-w-0">
          <p className={`text-sm ${task.status === "done" ? "text-slate-500 line-through" : "text-slate-100"}`}>{task.title}</p>
          {isProgressive && <ProgressiveTaskBar task={task} onAddProgress={onAddProgress} />}
          <div className="flex items-center gap-2 mt-0.5 flex-wrap">
            <span className="text-[10px] px-1.5 py-0.5 rounded-md" style={{ background: `${q.color}22`, color: q.color }}>{q.label}</span>
            {task.tag && <span className="text-[10px] text-slate-400 flex items-center gap-0.5"><Ic name="tag" size={10} />{task.tag}</span>}
            {task.recurrence !== "none" && (
              <span className="text-[10px] text-slate-500 flex items-center gap-0.5 bg-white/[0.04] rounded-md px-1.5 py-0.5">
                <Ic name="repeat" size={10} /> {recurrenceLabel(task)}
              </span>
            )}
            {task.reminder && <Ic name="bell" size={11} className="text-slate-500" />}
            <PriorityBars level={task.priority} />
          </div>
        </div>
        <button onClick={() => setOpenSched((v) => !v)} className="shrink-0 flex items-center gap-1 text-[11px] px-2 py-1 rounded-lg border border-white/10"
          style={{ color: task.time ? "#22D3EE" : "#64748b", background: task.time ? "rgba(34,211,238,.1)" : "transparent" }}>
          <Ic name="clock" size={12} /> {task.time || "زمان‌بندی"}
        </button>
        {onEdit && (
          <button onClick={() => onEdit(task)} className="shrink-0 w-7 h-7 rounded-lg flex items-center justify-center text-slate-400 hover:text-fuchsia-300 hover:bg-fuchsia-500/10">
            <Ic name="edit" size={14} />
          </button>
        )}
        {onDelete && (
          <button onClick={() => onDelete(task.id)} className="shrink-0 w-7 h-7 rounded-lg flex items-center justify-center text-rose-400/80 hover:text-rose-400 hover:bg-rose-500/10">
            <Ic name="trash" size={14} />
          </button>
        )}
      </div>
      {openSched && (
        <div className="flex items-center gap-2 mt-2 mr-9">
          <input type="time" defaultValue={task.time || "08:00"}
            onChange={(e) => onSchedule(task.id, e.target.value, task.duration)}
            className="bg-white/[0.05] border border-white/10 rounded-lg px-2 py-1 text-xs text-white outline-none" />
          <div className="flex items-center gap-1">
            {DURATIONS.map((d) => (
              <Chip key={d} active={task.duration === d} color="#22D3EE" onClick={() => onSchedule(task.id, task.time || "08:00", d)}>{d}د</Chip>
            ))}
            <input type="number" min="5" step="5" value={task.duration || 45}
              onChange={(e) => onSchedule(task.id, task.time || "08:00", Math.max(5, Number(e.target.value) || 5))}
              className="w-16 bg-white/[0.05] border border-white/10 rounded-lg px-1.5 py-1 text-[11px] text-white outline-none"
              title="دقیقه — هر مقداری، حتی بیشتر از یک ساعت" />
          </div>
        </div>
      )}
    </div>
  );
}

// ============ Add task modal ============
function AddTaskModal({ onClose, onAdd, initialTask }) {
  const isEdit = !!initialTask;
  const [title, setTitle] = useState(initialTask ? initialTask.title : ""), [desc, setDesc] = useState(initialTask ? initialTask.desc || "" : "");
  const [quad, setQuad] = useState(initialTask ? initialTask.quad : "q2"), [priority, setPriority] = useState(initialTask ? initialTask.priority : 2);
  const [daypart, setDaypart] = useState(initialTask ? initialTask.daypart : "morning"), [tag, setTag] = useState(initialTask ? initialTask.tag || "" : "");
  const [time, setTime] = useState(initialTask ? initialTask.time || "" : ""), [duration, setDuration] = useState(initialTask ? initialTask.duration : 45);
  const [recurrence, setRecurrence] = useState(initialTask ? initialTask.recurrence : "none"), [reminder, setReminder] = useState(initialTask ? initialTask.reminder : false);
  const [progressType, setProgressType] = useState(initialTask ? initialTask.progressType || "binary" : "binary");
  const [progressUnit, setProgressUnit] = useState((initialTask && initialTask.progressUnit) || "");
  const [progressTarget, setProgressTarget] = useState((initialTask && initialTask.progressTarget) || 10);
  const [progressCurrent] = useState((initialTask && initialTask.progressCurrent) || 0);
  // New tasks default to the Jalali calendar; a legacy monthly/yearly task
  // (saved before the flag existed) keeps its Gregorian meaning until the
  // user explicitly flips the شمسی/میلادی switch below.
  const [recurrenceCalendar, setRecurrenceCalendar] = useState(
    initialTask ? (initialTask.recurrenceCalendar || ((initialTask.recurrence === "monthly" || initialTask.recurrence === "yearly") ? "gregorian" : "jalali")) : "jalali"
  );
  const [weekdays, setWeekdays] = useState(initialTask && initialTask.recurrenceWeekdays ? initialTask.recurrenceWeekdays : [new Date().getDay()]);
  const [monthDay, setMonthDay] = useState(initialTask && initialTask.recurrenceDay ? initialTask.recurrenceDay : Jalali.toJalaliParts(new Date()).jd);
  const [yearMonth, setYearMonth] = useState(initialTask && initialTask.recurrenceMonth ? initialTask.recurrenceMonth : Jalali.toJalaliParts(new Date()).jm);
  const toggleWeekday = (id) => setWeekdays((p) => p.includes(id) ? (p.length > 1 ? p.filter((x) => x !== id) : p) : [...p, id]);
  const [subInput, setSubInput] = useState(initialTask && initialTask.subtasks ? initialTask.subtasks.map((s) => s.title).join(", ") : "");

  const submit = () => {
    if (!title.trim()) return;
    onAdd({
      id: isEdit ? initialTask.id : uid(),
      title: title.trim(), desc: desc.trim(), quad, priority,
      status: isEdit ? initialTask.status : "todo",
      completedDate: isEdit ? initialTask.completedDate : null,
      daypart, tag: tag.trim(),
      time: time || null, duration, recurrence, reminder,
      recurrenceWeekdays: recurrence === "weekly" ? weekdays : undefined,
      recurrenceDay: (recurrence === "monthly" || recurrence === "yearly") ? monthDay : undefined,
      recurrenceMonth: recurrence === "yearly" ? yearMonth : undefined,
      recurrenceCalendar: (recurrence === "monthly" || recurrence === "yearly") ? recurrenceCalendar : undefined,
      subtasks: subInput.trim() ? subInput.split(",").map((s) => ({ id: uid(), title: s.trim(), done: false })).filter((s) => s.title) : [],
      progressType,
      progressUnit: progressType === "progressive" ? (progressUnit.trim() || "واحد") : undefined,
      progressTarget: progressType === "progressive" ? Math.max(1, Number(progressTarget) || 1) : undefined,
      progressCurrent: progressType === "progressive" ? progressCurrent : undefined,
    });
    onClose();
  };

  return (
    <ModalShell title={isEdit ? "ویرایش تسک" : "تسک جدید"} onClose={onClose} onSubmit={submit}
      footer={<button type="submit" disabled={!title.trim()} className="w-full rounded-xl py-3 font-bold text-sm bg-gradient-to-l from-[#C026D3] to-[#DB2777] text-white disabled:opacity-30">{isEdit ? "ذخیره تغییرات" : "افزودن تسک"}</button>}>
      <TextInput autoFocus value={title} onChange={(e) => setTitle(e.target.value)} placeholder="عنوان تسک — مثلاً حل نمونه‌سوال فیزیک" />
      <textarea value={desc} onChange={(e) => setDesc(e.target.value)} placeholder="توضیح (اختیاری)" rows={2}
        className="w-full bg-white/[0.05] border border-white/10 rounded-xl px-4 py-2.5 text-white placeholder:text-slate-500 text-xs mb-4 outline-none resize-none focus:border-fuchsia-400/60" />

      <p className="text-slate-400 text-xs mb-2">ربع آیزنهاور</p>
      <div className="grid grid-cols-2 gap-2 mb-4">
        {QUADRANTS.map((q) => <Chip key={q.id} active={quad === q.id} color={q.color} onClick={() => setQuad(q.id)}>{q.label}</Chip>)}
      </div>

      <p className="text-slate-400 text-xs mb-2">اولویت</p>
      <div className="flex gap-2 mb-4">
        {PRIORITIES.map((p) => <Chip key={p.level} active={priority === p.level} color="#DB2777" onClick={() => setPriority(p.level)}>{p.label}</Chip>)}
      </div>

      <p className="text-slate-400 text-xs mb-2">زمان روز</p>
      <div className="flex gap-2 mb-4">
        {DAYPARTS.map((d) => <Chip key={d.id} active={daypart === d.id} onClick={() => setDaypart(d.id)}>{d.label}</Chip>)}
      </div>

      <p className="text-slate-400 text-xs mb-2">زمان‌بندی دقیق (اختیاری — برای Time Blocking)</p>
      <div className="flex items-center gap-2 mb-4">
        <input type="time" value={time} onChange={(e) => setTime(e.target.value)}
          className="bg-white/[0.05] border border-white/10 rounded-xl px-3 py-2 text-white text-sm outline-none" />
        <div className="flex gap-1.5 items-center">
          {DURATIONS.map((d) => <Chip key={d} active={duration === d} color="#22D3EE" onClick={() => setDuration(d)}>{d} دقیقه</Chip>)}
          <input type="number" min="5" step="5" value={duration}
            onChange={(e) => setDuration(Math.max(5, Number(e.target.value) || 5))}
            className="w-20 bg-white/[0.05] border border-white/10 rounded-lg px-2 py-1.5 text-white text-xs outline-none" placeholder="دقیقه" />
        </div>
      </div>

      <p className="text-slate-400 text-xs mb-2">نوع تسک</p>
      <div className="flex gap-2 mb-3">
        <Chip active={progressType === "binary"} onClick={() => setProgressType("binary")}>ساده (انجام‌شد/نشد)</Chip>
        <Chip active={progressType === "progressive"} color="#22D3EE" onClick={() => setProgressType("progressive")}>تسک روند‌دار (هدف عددی)</Chip>
      </div>
      {progressType === "progressive" && (
        <div className="mb-4 bg-white/[0.03] border border-white/10 rounded-xl p-3 flex gap-2 items-end">
          <div className="flex-1">
            <p className="text-slate-500 text-[11px] mb-1">واحد پیشرفت — مثلاً صفحه، دقیقه</p>
            <input value={progressUnit} onChange={(e) => setProgressUnit(e.target.value)} placeholder="صفحه"
              className="w-full bg-white/[0.05] border border-white/10 rounded-lg px-3 py-2 text-white text-sm outline-none" />
          </div>
          <div className="w-28">
            <p className="text-slate-500 text-[11px] mb-1">هدف کل</p>
            <input type="number" min="1" value={progressTarget} onChange={(e) => setProgressTarget(e.target.value)}
              className="w-full bg-white/[0.05] border border-white/10 rounded-lg px-3 py-2 text-white text-sm outline-none" />
          </div>
        </div>
      )}

      <p className="text-slate-400 text-xs mb-2">تکرار</p>
      <div className="flex gap-2 mb-3 flex-wrap">
        {RECURRENCE_TYPES.map(([v, l]) => (
          <Chip key={v} active={recurrence === v} onClick={() => setRecurrence(v)}>{l}</Chip>
        ))}
      </div>

      {recurrence === "weekly" && (
        <div className="mb-4 bg-white/[0.03] border border-white/10 rounded-xl p-3">
          <p className="text-slate-500 text-[11px] mb-2">در چه روزهایی از هفته تکرار بشه</p>
          <div className="flex gap-1.5 flex-wrap">
            {WEEKDAYS.map((w) => (
              <Chip key={w.id} active={weekdays.includes(w.id)} color="#22D3EE" onClick={() => toggleWeekday(w.id)}>{w.label}</Chip>
            ))}
          </div>
        </div>
      )}

      {(recurrence === "monthly" || recurrence === "yearly") && (
        <div className="flex gap-2 mb-3">
          <Chip active={recurrenceCalendar === "jalali"} color="#22D3EE" onClick={() => setRecurrenceCalendar("jalali")}>تقویم شمسی</Chip>
          <Chip active={recurrenceCalendar === "gregorian"} onClick={() => setRecurrenceCalendar("gregorian")}>تقویم میلادی</Chip>
        </div>
      )}

      {recurrence === "monthly" && (
        <div className="mb-4 bg-white/[0.03] border border-white/10 rounded-xl p-3">
          <p className="text-slate-500 text-[11px] mb-2">در چندم هر ماه {recurrenceCalendar === "jalali" ? "شمسی" : "میلادی"} تکرار بشه</p>
          <input type="number" min="1" max="31" value={monthDay}
            onChange={(e) => setMonthDay(Math.min(31, Math.max(1, Number(e.target.value) || 1)))}
            className="w-24 bg-white/[0.05] border border-white/10 rounded-xl px-3 py-2 text-white text-sm outline-none" />
          <span className="text-xs text-slate-500 mr-2">هر ماه، روز {monthDay}</span>
        </div>
      )}

      {recurrence === "yearly" && (
        <div className="mb-4 bg-white/[0.03] border border-white/10 rounded-xl p-3">
          <p className="text-slate-500 text-[11px] mb-2">هر سال در چه تاریخی تکرار بشه</p>
          <div className="flex items-center gap-2">
            <input type="number" min="1" max="31" value={monthDay}
              onChange={(e) => setMonthDay(Math.min(31, Math.max(1, Number(e.target.value) || 1)))}
              className="w-20 bg-white/[0.05] border border-white/10 rounded-xl px-3 py-2 text-white text-sm outline-none" />
            <select value={yearMonth} onChange={(e) => setYearMonth(Number(e.target.value))}
              className="bg-white/[0.05] border border-white/10 rounded-xl px-3 py-2 text-white text-sm outline-none">
              {(recurrenceCalendar === "jalali" ? JALALI_MONTHS_FA : GREGORIAN_MONTHS_FA).map((m, i) => <option key={i} value={i + 1} className="bg-[#120814]">{m}</option>)}
            </select>
          </div>
        </div>
      )}

      <div className="flex items-center justify-between mb-4 bg-white/[0.03] border border-white/10 rounded-xl px-4 py-2.5">
        <span className="text-xs text-slate-300 flex items-center gap-1.5"><Ic name="bell" size={13} /> یادآوری</span>
        <button type="button" onClick={() => setReminder((v) => !v)} className="w-10 h-5 rounded-full relative transition-colors" style={{ background: reminder ? "#C026D3" : "rgba(255,255,255,.15)" }}>
          <span className="absolute top-0.5 w-4 h-4 rounded-full bg-white transition-all" style={{ right: reminder ? 20 : 2 }} />
        </button>
      </div>

      <TextInput value={tag} onChange={(e) => setTag(e.target.value)} placeholder="برچسب (اختیاری)" />
      <input value={subInput} onChange={(e) => setSubInput(e.target.value)} placeholder="زیرتسک‌ها با کاما جدا کن (اختیاری)"
        className="w-full bg-white/[0.05] border border-white/10 rounded-xl px-4 py-2.5 text-white placeholder:text-slate-500 text-xs mb-2 outline-none focus:border-fuchsia-400/60" />
    </ModalShell>
  );
}

// ============ Eisenhower board ============
function EisenhowerBoard({ tasks, onToggle, onDelete }) {
  return (
    <div className="grid grid-cols-2 gap-3">
      {QUADRANTS.map((q) => {
        const qTasks = tasks.filter((t) => t.quad === q.id);
        return (
          <GlassCard key={q.id} className="p-3 min-h-[150px]">
            <div className="flex items-center gap-2 mb-1"><span className="w-2 h-2 rounded-full" style={{ background: q.color }} /><p className="text-xs font-bold" style={{ color: q.color }}>{q.label}</p></div>
            <p className="text-[10px] text-slate-500 mb-2">{q.sub}</p>
            <div className="space-y-1.5">
              {qTasks.length === 0 && <p className="text-[11px] text-slate-600">تسکی نیست</p>}
              {qTasks.map((t) => (
                <div key={t.id} className={`flex items-center gap-1 rounded-lg border border-white/[0.06] ${t.status === "done" ? "bg-white/[0.02]" : "bg-white/[0.03]"}`}>
                  <button onClick={() => onToggle(t.id)}
                    className={`flex-1 text-right text-[11px] px-2 py-1.5 truncate ${t.status === "done" ? "text-slate-600 line-through" : "text-slate-200"}`}>
                    {t.title}
                  </button>
                  <button onClick={() => onDelete(t.id)} className="shrink-0 px-1.5 text-rose-400/70 hover:text-rose-400"><Ic name="trash" size={11} /></button>
                </div>
              ))}
            </div>
          </GlassCard>
        );
      })}
    </div>
  );
}

// ============ Kanban ============
function KanbanBoard({ tasks, onMove, onDelete }) {
  return (
    <div className="space-y-3">
      {STATUS_ORDER.map((st) => {
        const items = tasks.filter((t) => t.status === st);
        const idx = STATUS_ORDER.indexOf(st);
        return (
          <GlassCard key={st} className="p-3">
            <div className="flex items-center justify-between mb-2">
              <p className="text-xs font-bold text-slate-200">{STATUS_LABEL[st]}</p>
              <span className="text-[10px] text-slate-500">{items.length}</span>
            </div>
            <div className="space-y-1.5">
              {items.length === 0 && <p className="text-[11px] text-slate-600 py-1">خالی</p>}
              {items.map((t) => {
                const q = QUADRANTS.find((x) => x.id === t.quad);
                return (
                  <div key={t.id} className="flex items-center gap-2 rounded-lg px-2.5 py-2 bg-white/[0.03] border border-white/[0.06]">
                    <span className="w-1.5 h-1.5 rounded-full shrink-0" style={{ background: q.color }} />
                    <p className="text-xs text-slate-200 flex-1 truncate">{t.title}</p>
                    <div className="flex gap-1 shrink-0">
                      {idx > 0 && <button onClick={() => onMove(t.id, STATUS_ORDER[idx - 1])} className="w-6 h-6 rounded-md bg-white/[0.06] flex items-center justify-center"><Ic name="chevron-right" size={13} className="text-slate-400" /></button>}
                      {idx < 2 && <button onClick={() => onMove(t.id, STATUS_ORDER[idx + 1])} className="w-6 h-6 rounded-md bg-white/[0.06] flex items-center justify-center"><Ic name="chevron-left" size={13} className="text-slate-400" /></button>}
                      <button onClick={() => onDelete(t.id)} className="w-6 h-6 rounded-md bg-rose-500/10 flex items-center justify-center"><Ic name="trash" size={12} className="text-rose-400" /></button>
                    </div>
                  </div>
                );
              })}
            </div>
          </GlassCard>
        );
      })}
    </div>
  );
}

// ============ Time Blocking ============
function TimelineView({ tasks, onSchedule, onSuggest }) {
  const hours = Array.from({ length: 18 }, (_, i) => i + 6);
  const unscheduled = tasks.filter((t) => !t.time);
  const scheduled = tasks.filter((t) => t.time);
  const rowH = 44;
  const topFor = (time) => { const [h, m] = time.split(":").map(Number); return (h - 6) * rowH + (m / 60) * rowH; };

  return (
    <div className="space-y-3">
      <GlassCard className="p-3 flex items-center justify-between">
        <p className="text-xs text-slate-300 flex items-center gap-1.5"><Ic name="sparkles" size={14} className="text-fuchsia-300" /> پیشنهاد برنامه هوشمند</p>
        <button onClick={onSuggest} className="text-[11px] px-3 py-1.5 rounded-lg bg-fuchsia-500/20 text-fuchsia-300 font-medium">اعمال کن</button>
      </GlassCard>

      {unscheduled.length > 0 && (
        <GlassCard className="p-3">
          <p className="text-[11px] text-slate-400 mb-2">برنامه‌ریزی‌نشده — یک زمان انتخاب کن</p>
          <div className="space-y-1.5">
            {unscheduled.map((t) => (
              <div key={t.id} className="flex items-center gap-2 bg-white/[0.03] border border-white/[0.06] rounded-lg px-2.5 py-1.5">
                <p className="text-xs text-slate-200 flex-1 truncate">{t.title}</p>
                <input type="time" onChange={(e) => onSchedule(t.id, e.target.value, t.duration)}
                  className="bg-white/[0.06] border border-white/10 rounded-md px-1.5 py-1 text-[11px] text-white outline-none w-[85px]" />
              </div>
            ))}
          </div>
        </GlassCard>
      )}

      <GlassCard className="p-3">
        <div className="relative" style={{ height: hours.length * rowH }}>
          {hours.map((h, i) => (
            <div key={h} className="absolute left-0 right-0 flex items-start gap-2" style={{ top: i * rowH, height: rowH }}>
              <span className="text-[10px] text-slate-500 w-9 shrink-0">{String(h).padStart(2, "0")}:۰۰</span>
              <div className="flex-1 border-t border-white/[0.05]" />
            </div>
          ))}
          {scheduled.map((t) => {
            const q = QUADRANTS.find((x) => x.id === t.quad);
            const h = t.duration / 60 * rowH;
            return (
              <div key={t.id} className="absolute right-1 rounded-lg px-2 py-1 overflow-hidden"
                style={{ top: topFor(t.time), height: Math.max(h, 22), left: 46, background: `${q.color}22`, borderRight: `3px solid ${q.color}` }}>
                <p className="text-[10px] font-medium truncate" style={{ color: q.color }}>{t.title}</p>
                <p className="text-[9px] text-slate-400">{t.time} · {t.duration}د</p>
              </div>
            );
          })}
        </div>
      </GlassCard>
    </div>
  );
}

// ============ Study Hub ============
function BookCard({ book, onSetStatus, onAddPages, onDelete }) {
  const st = BOOK_STATUSES.find((s) => s.id === book.status);
  const pct = book.pages ? Math.min(100, Math.round((book.pagesRead / book.pages) * 100)) : 0;
  return (
    <GlassCard className="p-3">
      <div className="flex gap-3">
        <div className="rounded-lg shrink-0 flex items-center justify-center text-lg font-bold" style={{ background: "linear-gradient(135deg,#C026D3,#DB2777)", height: 56, width: 42 }}>{book.title[0]}</div>
        <div className="flex-1 min-w-0">
          <p className="text-sm text-slate-100 truncate">{book.title}</p>
          <p className="text-[11px] text-slate-500 mb-1.5">{book.author}{book.pages ? ` · ${book.pagesRead}/${book.pages} صفحه` : ""}</p>
          {book.status !== "want" && (
            <div className="h-1.5 rounded-full bg-white/[0.08] overflow-hidden">
              <div className="h-full rounded-full" style={{ width: `${book.status === "finished" ? 100 : pct}%`, background: "linear-gradient(90deg,#C026D3,#22D3EE)" }} />
            </div>
          )}
        </div>
        {book.status === "reading" && (
          <button onClick={() => onAddPages(book.id)} className="self-center text-[10px] px-2 py-1.5 rounded-lg bg-fuchsia-500/20 text-fuchsia-300 shrink-0">+۱۰ص</button>
        )}
        <button onClick={() => onDelete(book.id)} className="self-center w-7 h-7 rounded-lg flex items-center justify-center text-rose-400/80 hover:bg-rose-500/10 shrink-0"><Ic name="trash" size={14} /></button>
      </div>
      <div className="flex gap-1.5 mt-2.5">
        {BOOK_STATUSES.map((s) => (
          <button key={s.id} onClick={() => onSetStatus(book.id, s.id)} className="flex-1 text-[10px] rounded-lg py-1.5 border transition-all"
            style={{ borderColor: book.status === s.id ? s.color : "rgba(255,255,255,.1)", background: book.status === s.id ? `${s.color}22` : "transparent", color: book.status === s.id ? s.color : "#64748b" }}>
            {s.label}
          </button>
        ))}
      </div>
    </GlassCard>
  );
}
function AddBookModal({ onClose, onAdd }) {
  const [title, setTitle] = useState(""), [author, setAuthor] = useState("");
  const [pages, setPages] = useState(""), [status, setStatus] = useState("want");
  const submit = () => {
    if (!title.trim()) return;
    onAdd({ title: title.trim(), author: author.trim(), pages: Number(pages) || 0, pagesRead: status === "finished" ? Number(pages) || 0 : 0, status });
    onClose();
  };
  return (
    <ModalShell title="افزودن کتاب" onClose={onClose} onSubmit={submit}
      footer={<button type="submit" disabled={!title.trim()} className="w-full rounded-xl py-3 font-bold text-sm bg-gradient-to-l from-[#C026D3] to-[#DB2777] text-white disabled:opacity-30">افزودن</button>}>
      <TextInput autoFocus value={title} onChange={(e) => setTitle(e.target.value)} placeholder="عنوان کتاب" />
      <TextInput value={author} onChange={(e) => setAuthor(e.target.value)} placeholder="نویسنده" />
      <input type="number" value={pages} onChange={(e) => setPages(e.target.value)} placeholder="تعداد صفحات"
        className="w-full bg-white/[0.05] border border-white/10 rounded-xl px-4 py-3 text-white placeholder:text-slate-500 text-sm mb-4 outline-none" />
      <p className="text-slate-400 text-xs mb-2">وضعیت</p>
      <div className="flex gap-2 mb-2">
        {BOOK_STATUSES.map((s) => <Chip key={s.id} active={status === s.id} color={s.color} onClick={() => setStatus(s.id)}>{s.label}</Chip>)}
      </div>
    </ModalShell>
  );
}

function VideoCard({ v, onToggleWatched, onDelete }) {
  return (
    <GlassCard className="p-3 flex gap-3">
      {v.videoId ? (
        <a href={`https://youtube.com/watch?v=${v.videoId}`} target="_blank" rel="noreferrer" className="shrink-0 relative">
          <img src={`https://img.youtube.com/vi/${v.videoId}/hqdefault.jpg`} alt={v.title} className="w-24 h-16 object-cover rounded-lg" />
          <span className="absolute inset-0 flex items-center justify-center bg-black/20 rounded-lg"><Ic name="external-link" size={14} className="text-white" /></span>
        </a>
      ) : v.fileData ? (
        <video src={v.fileData} controls className="w-24 h-16 object-cover rounded-lg bg-black shrink-0" />
      ) : (
        <div className="w-24 h-16 rounded-lg bg-red-500/15 flex items-center justify-center shrink-0"><Ic name="play" size={18} className="text-red-400" /></div>
      )}
      <div className="flex-1 min-w-0">
        <p className="text-sm text-slate-100 truncate">{v.title}</p>
        {v.watchAt && <p className="text-[11px] text-cyan-300 mt-0.5 flex items-center gap-1"><Ic name="clock" size={11} />{formatWhen(v.watchAt)}</p>}
        {v.videoId && (
          <a href={`https://youtube.com/watch?v=${v.videoId}`} target="_blank" rel="noreferrer" className="text-[11px] text-fuchsia-300 flex items-center gap-1 mt-1">
            مشاهده در یوتیوب <Ic name="external-link" size={11} />
          </a>
        )}
        {v.fileData && <p className="text-[11px] text-slate-500 mt-1">فایل محلی (روی همین گوشی/مرورگر)</p>}
      </div>
      <div className="flex flex-col items-center gap-2 shrink-0 self-center">
        <button onClick={onToggleWatched} className="w-7 h-7 rounded-full flex items-center justify-center" style={{ background: v.watched ? "#22D3EE" : "rgba(255,255,255,.08)" }}>
          {v.watched && <Ic name="check" size={14} color="#0A0A0A" strokeWidth={3} />}
        </button>
        <button onClick={() => onDelete(v.id)} className="w-7 h-7 rounded-lg flex items-center justify-center text-rose-400/80 hover:bg-rose-500/10"><Ic name="trash" size={13} /></button>
      </div>
    </GlassCard>
  );
}
function AddVideoModal({ onClose, onAdd }) {
  const [source, setSource] = useState("link"); // link | file
  const [url, setUrl] = useState(""), [title, setTitle] = useState(""), [watchAt, setWatchAt] = useState("");
  const [error, setError] = useState("");
  const [fileData, setFileData] = useState(null);
  const [fileName, setFileName] = useState("");
  const [fileTooBig, setFileTooBig] = useState(false);
  const MAX_BYTES = 4 * 1024 * 1024; // ~4MB — safe for localStorage

  const onPickFile = (e) => {
    const file = e.target.files && e.target.files[0];
    if (!file) return;
    setFileName(file.name);
    setFileTooBig(file.size > MAX_BYTES);
    const reader = new FileReader();
    reader.onload = () => setFileData(reader.result);
    reader.readAsDataURL(file);
  };

  const submit = () => {
    if (source === "link") {
      const videoId = parseYouTubeId(url.trim());
      if (!videoId) { setError("این لینک یوتیوب معتبر به نظر نمی‌رسه"); return; }
      onAdd({ videoId, url: url.trim(), title: title.trim() || "ویدیوی یوتیوب", watchAt, watched: false });
    } else {
      if (!fileData) { setError("یه فایل ویدیویی انتخاب کن"); return; }
      onAdd({ videoId: null, fileData, title: title.trim() || fileName || "ویدیوی محلی", watchAt, watched: false });
    }
    onClose();
  };

  return (
    <ModalShell title="افزودن ویدیو" onClose={onClose} onSubmit={submit}
      footer={<button type="submit" disabled={source === "link" ? !url.trim() : !fileData} className="w-full rounded-xl py-3 font-bold text-sm bg-gradient-to-l from-[#DB2777] to-[#C026D3] text-white disabled:opacity-30">افزودن</button>}>
      <div className="flex gap-2 mb-4">
        <Chip active={source === "link"} onClick={() => { setSource("link"); setError(""); }}>لینک یوتیوب</Chip>
        <Chip active={source === "file"} onClick={() => { setSource("file"); setError(""); }}>فایل از گوشی</Chip>
      </div>

      {source === "link" ? (
        <TextInput autoFocus value={url} onChange={(e) => { setUrl(e.target.value); setError(""); }} placeholder="لینک ویدیوی یوتیوب" />
      ) : (
        <div className="mb-3">
          <label className="flex items-center justify-center gap-2 w-full border border-dashed border-white/15 rounded-xl py-4 text-sm text-slate-300 cursor-pointer">
            <Ic name="folder" size={16} />
            {fileName || "انتخاب ویدیو از گالری گوشی"}
            <input type="file" accept="video/*" onChange={onPickFile} className="hidden" />
          </label>
          {fileTooBig && <p className="text-[11px] text-pink-400 mt-2">این فایل حجمش زیاده — فقط تا وقتی این تب باز باشه قابل پخشه و بعد از بستن مرورگر ذخیره نمی‌مونه. برای ذخیره‌ی همیشگی، یه لینک (مثلاً یوتیوب) بهتره.</p>}
        </div>
      )}
      {error && <p className="text-[11px] text-rose-400 -mt-2 mb-3">{error}</p>}
      <TextInput value={title} onChange={(e) => setTitle(e.target.value)} placeholder="عنوان ویدیو (اختیاری)" />
      <p className="text-slate-400 text-xs mb-2">چه زمانی می‌خوام ببینم (اختیاری)</p>
      <input type="datetime-local" value={watchAt} onChange={(e) => setWatchAt(e.target.value)}
        className="w-full bg-white/[0.05] border border-white/10 rounded-xl px-4 py-3 text-white text-sm mb-2 outline-none" />
    </ModalShell>
  );
}

function PodcastCard({ p, onToggleListened, onDelete }) {
  return (
    <GlassCard className="p-3 flex items-center gap-3">
      <div className="w-11 h-11 rounded-lg bg-cyan-500/15 flex items-center justify-center shrink-0"><Ic name="headphones" size={17} className="text-cyan-300" /></div>
      <div className="flex-1 min-w-0">
        <p className="text-sm text-slate-100 truncate">{p.title}</p>
        {p.listenAt && <p className="text-[11px] text-cyan-300 mt-0.5 flex items-center gap-1"><Ic name="clock" size={11} />{formatWhen(p.listenAt)}</p>}
        {p.link && <a href={p.link} target="_blank" rel="noreferrer" className="text-[11px] text-fuchsia-300 flex items-center gap-1 mt-1">باز در اسپاتیفای <Ic name="external-link" size={11} /></a>}
        {p.fileData && <audio src={p.fileData} controls className="w-full h-8 mt-1.5" />}
      </div>
      <button onClick={onToggleListened} className="w-7 h-7 rounded-full flex items-center justify-center shrink-0" style={{ background: p.listened ? "#22D3EE" : "rgba(255,255,255,.08)" }}>
        {p.listened && <Ic name="check" size={14} color="#0A0A0A" strokeWidth={3} />}
      </button>
      <button onClick={() => onDelete(p.id)} className="w-7 h-7 rounded-lg flex items-center justify-center text-rose-400/80 hover:bg-rose-500/10 shrink-0"><Ic name="trash" size={13} /></button>
    </GlassCard>
  );
}
function AddPodcastModal({ onClose, onAdd }) {
  const [source, setSource] = useState("link");
  const [link, setLink] = useState(""), [title, setTitle] = useState(""), [listenAt, setListenAt] = useState("");
  const [fileData, setFileData] = useState(null);
  const [fileName, setFileName] = useState("");
  const [fileTooBig, setFileTooBig] = useState(false);
  const [error, setError] = useState("");
  const MAX_BYTES = 4 * 1024 * 1024;

  const onPickFile = (e) => {
    const file = e.target.files && e.target.files[0];
    if (!file) return;
    setFileName(file.name);
    setFileTooBig(file.size > MAX_BYTES);
    const reader = new FileReader();
    reader.onload = () => setFileData(reader.result);
    reader.readAsDataURL(file);
  };

  const submit = () => {
    if (source === "file" && !fileData) { setError("یه فایل صوتی انتخاب کن"); return; }
    if (source === "link" && !title.trim()) { setError("یه عنوان بنویس"); return; }
    onAdd({ title: title.trim() || fileName || "پادکست", link: source === "link" ? link.trim() : "", fileData: source === "file" ? fileData : null, listenAt, listened: false });
    onClose();
  };

  return (
    <ModalShell title="افزودن پادکست" onClose={onClose} onSubmit={submit}
      footer={<button type="submit" disabled={source === "file" ? !fileData : !title.trim()} className="w-full rounded-xl py-3 font-bold text-sm bg-gradient-to-l from-[#22D3EE] to-[#C026D3] text-white disabled:opacity-30">افزودن</button>}>
      <div className="flex gap-2 mb-4">
        <Chip active={source === "link"} onClick={() => { setSource("link"); setError(""); }}>لینک اسپاتیفای</Chip>
        <Chip active={source === "file"} onClick={() => { setSource("file"); setError(""); }}>فایل از گوشی</Chip>
      </div>
      {source === "link" ? (
        <TextInput autoFocus value={link} onChange={(e) => setLink(e.target.value)} placeholder="لینک اسپاتیفای" />
      ) : (
        <div className="mb-3">
          <label className="flex items-center justify-center gap-2 w-full border border-dashed border-white/15 rounded-xl py-4 text-sm text-slate-300 cursor-pointer">
            <Ic name="folder" size={16} />
            {fileName || "انتخاب فایل صوتی از گوشی"}
            <input type="file" accept="audio/*" onChange={onPickFile} className="hidden" />
          </label>
          {fileTooBig && <p className="text-[11px] text-pink-400 mt-2">حجم فایل زیاده — ممکنه بعد از بستن مرورگر ذخیره نمونه.</p>}
        </div>
      )}
      {error && <p className="text-[11px] text-rose-400 mb-3">{error}</p>}
      <TextInput value={title} onChange={(e) => setTitle(e.target.value)} placeholder="عنوان اپیزود" />
      <p className="text-slate-400 text-xs mb-2">چه زمانی گوش بدم (اختیاری)</p>
      <input type="datetime-local" value={listenAt} onChange={(e) => setListenAt(e.target.value)}
        className="w-full bg-white/[0.05] border border-white/10 rounded-xl px-4 py-3 text-white text-sm mb-2 outline-none" />
    </ModalShell>
  );
}

// smooth-ish cubic path through points (midpoint control -> gentle curve, cheap & good-looking)
function smoothSvgPath(points) {
  if (points.length < 2) return points.length ? `M ${points[0][0]} ${points[0][1]}` : "";
  let d = `M ${points[0][0]} ${points[0][1]}`;
  for (let i = 0; i < points.length - 1; i++) {
    const [x0, y0] = points[i], [x1, y1] = points[i + 1];
    const mx = (x0 + x1) / 2;
    d += ` C ${mx} ${y0}, ${mx} ${y1}, ${x1} ${y1}`;
  }
  return d;
}

function SimpleBarChart({ data, xKey, yKey, color = "#C026D3", height = 140 }) {
  const gid = useId();
  const max = Math.max(...data.map((d) => d[yKey]), 1);
  return (
    <div style={{ height }} className="relative flex items-end gap-2.5 px-1">
      <svg width="0" height="0"><defs>
        <linearGradient id={`bar-${gid}`} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stopColor={color} stopOpacity="1" />
          <stop offset="100%" stopColor={color} stopOpacity="0.35" />
        </linearGradient>
      </defs></svg>
      {[0.25, 0.5, 0.75, 1].map((f) => (
        <div key={f} className="absolute left-0 right-0 border-t border-white/[0.06]" style={{ bottom: `${f * 100}%` }} />
      ))}
      {data.map((d, i) => {
        const pct = Math.max((d[yKey] / max) * 100, 4);
        return (
          <div key={i} className="relative z-[1] flex-1 flex flex-col items-center justify-end gap-1.5 h-full">
            <span className="text-[9px] font-bold text-slate-300">{d[yKey]}</span>
            <div className="w-full rounded-[7px] chart-bar-grow" style={{ height: `${pct}%`, background: `url(#bar-${gid}) ${color}`, backgroundImage: `linear-gradient(180deg, ${color}, ${color}59)`, boxShadow: `0 6px 16px -4px ${color}88, inset 0 1px 0 rgba(255,255,255,.35)`, animationDelay: `${i * 60}ms` }} />
            <span className="text-[9px] text-slate-500">{d[xKey]}</span>
          </div>
        );
      })}
    </div>
  );
}

function SimpleLineChart({ data, xKey, yKey, color = "#22D3EE", height = 140 }) {
  const gid = useId();
  const max = Math.max(...data.map((d) => d[yKey]), 1);
  const w = 300, pad = 10;
  const stepX = data.length > 1 ? (w - pad * 2) / (data.length - 1) : 0;
  const yFor = (v) => height - pad - (v / max) * (height - pad * 2);
  const pts = data.map((d, i) => [pad + i * stepX, yFor(d[yKey])]);
  const linePath = smoothSvgPath(pts);
  const areaPath = `${linePath} L ${pts[pts.length - 1][0]} ${height - pad} L ${pts[0][0]} ${height - pad} Z`;
  return (
    <div>
      <svg viewBox={`0 0 ${w} ${height}`} width="100%" height={height} preserveAspectRatio="none">
        <defs>
          <linearGradient id={`area-${gid}`} x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor={color} stopOpacity="0.45" />
            <stop offset="100%" stopColor={color} stopOpacity="0" />
          </linearGradient>
        </defs>
        {[0.25, 0.5, 0.75, 1].map((f) => (
          <line key={f} x1={pad} x2={w - pad} y1={height - pad - f * (height - pad * 2)} y2={height - pad - f * (height - pad * 2)} stroke="rgba(255,255,255,.06)" />
        ))}
        <path d={areaPath} fill={`url(#area-${gid})`} stroke="none" />
        <path d={linePath} fill="none" stroke={color} strokeWidth="2.5" strokeLinecap="round" style={{ filter: `drop-shadow(0 0 5px ${color}aa)` }} pathLength="100" className="chart-line-draw" />
        {pts.map(([x, y], i) => <circle key={i} cx={x} cy={y} r="3.2" fill="#0A0A0A" stroke={color} strokeWidth="2" />)}
      </svg>
      <div className="flex justify-between mt-1 px-1">
        {data.map((d, i) => <span key={i} className="text-[9px] text-slate-500">{d[xKey]}</span>)}
      </div>
    </div>
  );
}

function SimpleHBarChart({ data }) {
  return (
    <div className="space-y-3">
      {data.map((d, i) => (
        <div key={i}>
          <div className="flex justify-between text-[11px] text-slate-300 mb-1.5"><span className="font-medium">{d.name}</span><span className="font-bold" style={{ color: "var(--lf-t1)" }}>{d.pct}%</span></div>
          <div className="h-2.5 rounded-full bg-white/[0.06] overflow-hidden border border-white/[0.04]">
            <div className="h-full rounded-full chart-bar-grow-h" style={{ width: `${d.pct}%`, background: "linear-gradient(90deg,#C026D3,#22D3EE)", boxShadow: "0 0 10px rgba(192,38,211,.5)", animationDelay: `${i * 80}ms` }} />
          </div>
        </div>
      ))}
    </div>
  );
}
function MiniBarChart(data, dataKey, color) {
  return <SimpleBarChart data={data} xKey="day" yKey={dataKey} color={color} height={140} />;
}

function StudyProgress({ books, videos, podcasts }) {
  const weekData = [{ day: "ش", pages: 12 }, { day: "ی", pages: 20 }, { day: "د", pages: 8 }, { day: "س", pages: 25 }, { day: "چ", pages: 15 }, { day: "پ", pages: 30 }, { day: "ج", pages: 18 }];
  const finished = books.filter((b) => b.status === "finished").length;
  const reading = books.filter((b) => b.status === "reading").length;
  const watchedVideos = videos.filter((v) => v.watched).length;
  return (
    <div className="space-y-4">
      <div className="flex gap-3">
        <StatPill icon="book" label="کتاب تمام‌شده" value={finished} color="#C026D3" />
        <StatPill icon="trending-up" label="در حال مطالعه" value={reading} color="#22D3EE" />
      </div>
      <GlassCard className="p-4">
        <p className="text-xs font-bold text-slate-300 mb-2">صفحات خوانده‌شده — ۷ روز اخیر</p>
        {MiniBarChart(weekData, "pages", "#C026D3")}
      </GlassCard>
      <div className="flex gap-3">
        <StatPill icon="▶️" label="ویدیو دیده‌شده" value={watchedVideos} color="#C026D3" />
        <StatPill icon="headphones" label="پادکست تمام‌شده" value={podcasts.filter((p) => p.listened).length} color="#DB2777" />
      </div>
    </div>
  );
}

function StudyHub({ books, videos, podcasts, setBooks, setVideos, setPodcasts }) {
  const [sub, setSub] = useState("books");
  const [showAdd, setShowAdd] = useState(false);

  return (
    <div className="space-y-4">
      <SubTabs value={sub} onChange={setSub} options={[["books", "کتاب‌ها", "book"], ["videos", "ویدیو", "play"], ["podcasts", "پادکست", "headphones"], ["progress", "پیشرفت", "trending-up"]]} />

      {sub === "books" && (
        <div>
          {books.length === 0 && <p className="text-xs text-slate-500 text-center py-4">هنوز کتابی اضافه نکردی</p>}
          <div className="space-y-2.5 lg:space-y-0 lg:grid lg:grid-cols-2 xl:grid-cols-3 lg:gap-3">
            {books.map((b) => (
              <BookCard key={b.id} book={b}
                onSetStatus={(id, status) => setBooks((p) => p.map((x) => x.id === id ? { ...x, status, pagesRead: status === "finished" ? x.pages : x.pagesRead } : x))}
                onAddPages={(id) => setBooks((p) => p.map((x) => x.id === id ? { ...x, pagesRead: Math.min(x.pages, x.pagesRead + 10) } : x))}
                onDelete={(id) => setBooks((p) => p.filter((x) => x.id !== id))} />
            ))}
          </div>
          <button onClick={() => setShowAdd(true)} className="w-full mt-2.5 rounded-xl py-3 text-sm font-medium text-slate-300 border border-dashed border-white/15 flex items-center justify-center gap-1.5"><Ic name="plus" size={15} /> افزودن کتاب</button>
        </div>
      )}

      {sub === "videos" && (
        <div>
          {videos.length === 0 && <p className="text-xs text-slate-500 text-center py-4">هنوز ویدیویی اضافه نکردی</p>}
          <div className="space-y-2.5 lg:space-y-0 lg:grid lg:grid-cols-2 xl:grid-cols-3 lg:gap-3">
            {videos.map((v) => <VideoCard key={v.id} v={v} onToggleWatched={() => setVideos((p) => p.map((x) => x.id === v.id ? { ...x, watched: !x.watched } : x))} onDelete={(id) => setVideos((p) => p.filter((x) => x.id !== id))} />)}
          </div>
          <button onClick={() => setShowAdd(true)} className="w-full mt-2.5 rounded-xl py-3 text-sm font-medium text-slate-300 border border-dashed border-white/15 flex items-center justify-center gap-1.5"><Ic name="plus" size={15} /> افزودن ویدیو</button>
        </div>
      )}

      {sub === "podcasts" && (
        <div>
          {podcasts.length === 0 && <p className="text-xs text-slate-500 text-center py-4">هنوز پادکستی اضافه نکردی</p>}
          <div className="space-y-2.5 lg:space-y-0 lg:grid lg:grid-cols-2 xl:grid-cols-3 lg:gap-3">
            {podcasts.map((p) => <PodcastCard key={p.id} p={p} onToggleListened={() => setPodcasts((prev) => prev.map((x) => x.id === p.id ? { ...x, listened: !x.listened } : x))} onDelete={(id) => setPodcasts((prev) => prev.filter((x) => x.id !== id))} />)}
          </div>
          <button onClick={() => setShowAdd(true)} className="w-full mt-2.5 rounded-xl py-3 text-sm font-medium text-slate-300 border border-dashed border-white/15 flex items-center justify-center gap-1.5"><Ic name="plus" size={15} /> افزودن پادکست</button>
        </div>
      )}

      {sub === "progress" && <StudyProgress books={books} videos={videos} podcasts={podcasts} />}

      {showAdd && sub === "books" && <AddBookModal onClose={() => setShowAdd(false)} onAdd={(b) => setBooks((p) => [{ id: uid(), ...b }, ...p])} />}
      {showAdd && sub === "videos" && <AddVideoModal onClose={() => setShowAdd(false)} onAdd={(v) => setVideos((p) => [{ id: uid(), ...v }, ...p])} />}
      {showAdd && sub === "podcasts" && <AddPodcastModal onClose={() => setShowAdd(false)} onAdd={(pc) => setPodcasts((p) => [{ id: uid(), ...pc }, ...p])} />}
    </div>
  );
}

// ============ Fitness (bug fixes: fields now match exercise type; separate strength/cardio stats) ============
const EXERCISE_TYPES = [
  { id: "قدرتی", mode: "sets" }, { id: "کششی", mode: "sets" },
  { id: "کاردیو", mode: "duration" }, { id: "دویدن", mode: "duration" },
];
function FitnessProgress({ exercises }) {
  const weekData = [{ day: "ش", volume: 240 }, { day: "ی", volume: 300 }, { day: "د", volume: 180 }, { day: "س", volume: 420 }, { day: "چ", volume: 260 }, { day: "پ", volume: 500 }, { day: "ج", volume: 320 }];
  const strengthVolume = exercises.reduce((s, e) => s + (e.mode === "sets" ? e.sets * e.reps : 0), 0);
  const cardioMinutes = exercises.reduce((s, e) => s + (e.mode === "duration" ? e.duration : 0), 0);
  return (
    <div className="space-y-4">
      <div className="flex gap-3">
        <StatPill icon="dumbbell" label="حجم قدرتی" value={strengthVolume} color="#C026D3" />
        <StatPill icon="flame" label="دقایق کاردیو" value={cardioMinutes} color="#DB2777" />
      </div>
      <GlassCard className="p-4">
        <p className="text-xs font-bold text-slate-300 mb-2">حجم تمرین هفتگی</p>
        <SimpleLineChart data={weekData} xKey="day" yKey="volume" color="#22D3EE" height={140} />
      </GlassCard>
    </div>
  );
}

// Built-in home workout program (pull-up bar at home; returning after a break,
// so week one is smart-heavy). One tap adds a day (or the whole program) to
// the exercise log; already-added items are skipped so re-tapping is safe.
const HOME_WORKOUT_PROGRAM = [
  { id: "A", title: "روز A — بالاتنه", items: [
    { name: "بارفیکس", type: "قدرتی", mode: "sets", sets: 4, reps: 0, duration: 0, note: "۴ ست نزدیک ناتوانی، استراحت ۲ دقیقه؛ کمتر از ۵ تا شد ست آخر منفی آهسته" },
    { name: "شنا", type: "قدرتی", mode: "sets", sets: 4, reps: 15, duration: 0, note: "۴ ست ۱۵ تا ۲۰، ست آخر تا ناتوانی" },
    { name: "دیپ روی صندلی", type: "قدرتی", mode: "sets", sets: 3, reps: 12, duration: 0, note: "۳ ست ۱۲ تا ۱۵" },
    { name: "پلانک", type: "قدرتی", mode: "sets", sets: 3, reps: 45, duration: 0, note: "۳ ست ۴۵ ثانیه" },
  ]},
  { id: "B", title: "روز B — پا و شکم", items: [
    { name: "اسکوات", type: "قدرتی", mode: "sets", sets: 4, reps: 25, duration: 0, note: "۴ ست ۲۵" },
    { name: "لانج", type: "قدرتی", mode: "sets", sets: 3, reps: 12, duration: 0, note: "۳ ست ۱۲ هر پا" },
    { name: "پل باسن", type: "قدرتی", mode: "sets", sets: 3, reps: 20, duration: 0, note: "۳ ست ۲۰" },
    { name: "کرانچ", type: "قدرتی", mode: "sets", sets: 3, reps: 30, duration: 0, note: "۳ ست ۳۰" },
    { name: "بالا آوردن پا", type: "قدرتی", mode: "sets", sets: 3, reps: 15, duration: 0, note: "۳ ست ۱۵" },
    { name: "پلانک پهلو", type: "قدرتی", mode: "sets", sets: 2, reps: 30, duration: 0, note: "۲ ست ۳۰ ثانیه هر طرف" },
  ]},
  { id: "C", title: "روز C — فول‌بادی سنگین", items: [
    { name: "بارفیکس + شنا (سوپرست)", type: "قدرتی", mode: "sets", sets: 4, reps: 0, duration: 0, note: "۴ دور پشت سر هم" },
    { name: "اسکوات پرشی", type: "قدرتی", mode: "sets", sets: 3, reps: 15, duration: 0, note: "۳ ست ۱۵" },
    { name: "شکم دوچرخه‌ای", type: "قدرتی", mode: "sets", sets: 3, reps: 40, duration: 0, note: "۳ ست ۴۰" },
  ]},
  { id: "run", title: "جمعه — دویدن سبک", items: [
    { name: "دویدن آهسته", type: "دویدن", mode: "duration", sets: 0, reps: 0, duration: 15, note: "جمعه بعد از آزمون، ۱۵ دقیقه آهسته" },
  ]},
];
function HomeWorkoutProgram({ exercises, setExercises }) {
  const addedCount = (day) => day.items.filter((it) => exercises.some((e) => e.programDay === day.id && e.name === it.name)).length;
  const addDay = (day) => setExercises((prev) => {
    const fresh = day.items
      .filter((it) => !prev.some((e) => e.programDay === day.id && e.name === it.name))
      .map((it) => ({ id: uid(), done: false, mood: null, programDay: day.id, ...it }));
    return [...fresh, ...prev];
  });
  const addAll = () => HOME_WORKOUT_PROGRAM.forEach(addDay);
  return (
    <GlassCard className="p-4">
      <div className="flex items-center justify-between mb-2">
        <p className="text-sm font-bold text-slate-100">برنامه تمرین خانگی 💪</p>
        <button onClick={addAll} className="px-3 py-2 rounded-full bg-white/[0.05] border border-white/10 text-xs font-bold text-slate-100">افزودن کل برنامه</button>
      </div>
      <p className="text-[11px] text-slate-400 leading-6 mb-2">۳ روز در هفته، ۳۰ تا ۴۰ دقیقه، با بارفیکس خانه. هر هفته ۱ تا ۲ تکرار به هر ست اضافه کن؛ هفته اول سنگینِ هوشمند، نه مصدومیت.</p>
      <div className="space-y-3">
        {HOME_WORKOUT_PROGRAM.map((day) => (
          <div key={day.id} className="rounded-xl bg-white/[0.03] border border-white/[0.06] px-3 py-2">
            <div className="flex items-center justify-between gap-2">
              <p className="text-xs font-bold text-slate-200">{day.title}</p>
              <button onClick={() => addDay(day)} disabled={addedCount(day) === day.items.length}
                className="px-3 py-2 rounded-full bg-white/[0.05] border border-white/10 text-[11px] font-bold text-slate-100 disabled:opacity-30">
                {addedCount(day) === day.items.length ? "اضافه شده ✓" : "افزودن این روز"}
              </button>
            </div>
            <p className="text-[11px] text-slate-400 leading-6 mt-2">{day.items.map((it) => `${it.name} (${it.note})`).join(" • ")}</p>
          </div>
        ))}
      </div>
    </GlassCard>
  );
}

function FitnessHub({ exercises, setExercises }) {
  const [sub, setSub] = useState("log");
  const [showAdd, setShowAdd] = useState(false);
  const [moodFor, setMoodFor] = useState(null);
  const streak = 5;

  return (
    <div className="space-y-4">
      <SubTabs value={sub} onChange={setSub} options={[["log", "تمرین", "dumbbell"], ["progress", "پیشرفت", "trending-up"]]} />

      {sub === "log" && (
        <div className="space-y-4">
          <StatPill icon="flame" label="استریک ورزش" value={`${streak} روز`} color="#DB2777" />
          <HomeWorkoutProgram exercises={exercises} setExercises={setExercises} />
          <GlassCard className="p-4">
            {exercises.length === 0 && <p className="text-xs text-slate-500 text-center py-4">هنوز تمرینی اضافه نکردی</p>}
            {exercises.map((e) => (
              <div key={e.id} className="py-2.5 border-b border-white/[0.05] last:border-0">
                <div className="flex items-center gap-3">
                  <button onClick={() => { const willBeDone = !e.done; setExercises((p) => p.map((x) => x.id === e.id ? { ...x, done: willBeDone } : x)); if (willBeDone) setMoodFor(e.id); }}
                    className="w-6 h-6 rounded-full border-2 flex items-center justify-center shrink-0" style={{ borderColor: e.done ? "#22D3EE" : "rgba(255,255,255,.25)", background: e.done ? "#22D3EE" : "transparent" }}>
                    {e.done && <Ic name="check" size={14} color="#0A0A0A" strokeWidth={3} />}
                  </button>
                  <div className="flex-1 min-w-0">
                    <p className={`text-sm ${e.done ? "text-slate-500 line-through" : "text-slate-100"}`}>{e.name}</p>
                    <p className="text-[11px] text-slate-500">{e.note || (e.mode === "sets" ? `${e.sets}×${e.reps}` : `${e.duration} دقیقه`)}</p>
                  </div>
                  <span className="text-[10px] px-2 py-1 rounded-md bg-white/[0.05] text-slate-400">{e.type}</span>
                  <button onClick={() => setExercises((p) => p.filter((x) => x.id !== e.id))} className="w-6 h-6 rounded-md flex items-center justify-center text-rose-400/80 hover:bg-rose-500/10 shrink-0"><Ic name="trash" size={12} /></button>
                </div>
                {moodFor === e.id && (
                  <div className="flex items-center gap-2 mt-2 mr-9">
                    <span className="text-[11px] text-slate-400">حس بعد از تمرین:</span>
                    {["😞", "😐", "🙂", "💪", "🔥"].map((em, i) => (
                      <button key={i} onClick={() => { setExercises((p) => p.map((x) => x.id === e.id ? { ...x, mood: i + 1 } : x)); setMoodFor(null); }} className="text-lg">{em}</button>
                    ))}
                  </div>
                )}
              </div>
            ))}
          </GlassCard>
          <button onClick={() => setShowAdd(true)} className="w-full rounded-xl py-3 text-sm font-medium text-slate-300 border border-dashed border-white/15 flex items-center justify-center gap-1.5"><Ic name="plus" size={15} /> افزودن تمرین</button>
        </div>
      )}

      {sub === "progress" && <FitnessProgress exercises={exercises} />}

      {showAdd && <AddExerciseModal onClose={() => setShowAdd(false)} onAdd={(ex) => setExercises((p) => [{ id: uid(), done: false, mood: null, ...ex }, ...p])} />}
    </div>
  );
}
function AddExerciseModal({ onClose, onAdd }) {
  const [name, setName] = useState(""), [type, setType] = useState("قدرتی");
  const [sets, setSets] = useState(3), [reps, setReps] = useState(10), [duration, setDuration] = useState(20);
  const mode = EXERCISE_TYPES.find((t) => t.id === type).mode;
  const submit = () => {
    if (!name.trim()) return;
    onAdd({ name: name.trim(), type, mode, sets: mode === "sets" ? sets : 0, reps: mode === "sets" ? reps : 0, duration: mode === "duration" ? duration : 0 });
    onClose();
  };
  return (
    <ModalShell title="تمرین جدید" onClose={onClose} onSubmit={submit}
      footer={<button type="submit" disabled={!name.trim()} className="w-full rounded-xl py-3 font-bold text-sm bg-gradient-to-l from-[#67E8F9] to-[#22D3EE] text-white disabled:opacity-30">افزودن</button>}>
      <TextInput autoFocus value={name} onChange={(e) => setName(e.target.value)} placeholder="نام تمرین — مثلاً بارفیکس" />
      <div className="flex gap-2 mb-4 flex-wrap">
        {EXERCISE_TYPES.map((t) => <Chip key={t.id} active={type === t.id} onClick={() => setType(t.id)}>{t.id}</Chip>)}
      </div>
      {mode === "sets" ? (
        <div className="flex gap-2 mb-2">
          <div className="flex-1"><p className="text-slate-400 text-[11px] mb-1">تعداد ست</p><input type="number" value={sets} onChange={(e) => setSets(Number(e.target.value))} className="w-full bg-white/[0.05] border border-white/10 rounded-xl px-3 py-2 text-white text-sm outline-none" /></div>
          <div className="flex-1"><p className="text-slate-400 text-[11px] mb-1">تکرار در هر ست</p><input type="number" value={reps} onChange={(e) => setReps(Number(e.target.value))} className="w-full bg-white/[0.05] border border-white/10 rounded-xl px-3 py-2 text-white text-sm outline-none" /></div>
        </div>
      ) : (
        <div className="mb-2"><p className="text-slate-400 text-[11px] mb-1">مدت زمان (دقیقه)</p><input type="number" value={duration} onChange={(e) => setDuration(Number(e.target.value))} className="w-full bg-white/[0.05] border border-white/10 rounded-xl px-3 py-2 text-white text-sm outline-none" /></div>
      )}
    </ModalShell>
  );
}

// ============ Learning projects ============
function ChecklistSection({ items, onToggle, onAdd, onDelete, placeholder }) {
  const [val, setVal] = useState("");
  const done = items.filter((i) => i.done).length;
  return (
    <div>
      <div className="flex items-center justify-between mb-2"><span className="text-[11px] text-slate-500">{done}/{items.length} تکمیل‌شده</span></div>
      <div className="space-y-1.5 mb-2">
        {items.map((i) => (
          <div key={i.id} className="w-full flex items-center gap-2 rounded-lg px-2.5 py-2 bg-white/[0.03] border border-white/[0.06]">
            <button onClick={() => onToggle(i.id)} className="flex items-center gap-2 flex-1 text-right min-w-0">
              <span className="w-4 h-4 rounded-full border-2 flex items-center justify-center shrink-0" style={{ borderColor: i.done ? "#22D3EE" : "rgba(255,255,255,.25)", background: i.done ? "#22D3EE" : "transparent" }}>
                {i.done && <Ic name="check" size={10} color="#0A0A0A" strokeWidth={3} />}
              </span>
              <span className={`text-xs flex-1 truncate ${i.done ? "text-slate-500 line-through" : "text-slate-200"}`}>{i.title}</span>
            </button>
            <button onClick={() => onDelete(i.id)} className="shrink-0 text-rose-400/70 hover:text-rose-400"><Ic name="trash" size={12} /></button>
          </div>
        ))}
      </div>
      <form className="flex gap-2" onSubmit={(e) => { e.preventDefault(); if (val.trim()) { onAdd(val.trim()); setVal(""); } }}>
        <input value={val} onChange={(e) => setVal(e.target.value)} placeholder={placeholder}
          className="flex-1 bg-white/[0.05] border border-white/10 rounded-lg px-3 py-1.5 text-xs text-white placeholder:text-slate-500 outline-none" />
        <button type="submit" className="px-3 rounded-lg bg-fuchsia-500/20 text-fuchsia-300"><Ic name="plus" size={14} /></button>
      </form>
    </div>
  );
}
function ResourceAdder({ onAdd }) {
  const [title, setTitle] = useState(""), [link, setLink] = useState(""), [type, setType] = useState("video"), [watchAt, setWatchAt] = useState("");
  const submit = () => {
    if (!title.trim()) return;
    onAdd({ title: title.trim(), link: link.trim(), type, watchAt });
    setTitle(""); setLink(""); setWatchAt("");
  };
  return (
    <form className="space-y-2" onSubmit={(e) => { e.preventDefault(); submit(); }}>
      <div className="flex gap-2 flex-wrap">
        {[["video", "ویدیو"], ["playlist", "پلی‌لیست"], ["book", "کتاب"], ["podcast", "پادکست"], ["article", "مقاله"]].map(([v, l]) => <Chip key={v} active={type === v} onClick={() => setType(v)}>{l}</Chip>)}
      </div>
      <input value={title} onChange={(e) => setTitle(e.target.value)} placeholder="عنوان منبع"
        className="w-full bg-white/[0.05] border border-white/10 rounded-lg px-3 py-2 text-xs text-white placeholder:text-slate-500 outline-none" />
      <input value={link} onChange={(e) => setLink(e.target.value)} placeholder="لینک (اختیاری)"
        className="w-full bg-white/[0.05] border border-white/10 rounded-lg px-3 py-2 text-xs text-white placeholder:text-slate-500 outline-none" />
      <div className="flex items-center gap-2">
        <input type="datetime-local" value={watchAt} onChange={(e) => setWatchAt(e.target.value)} className="flex-1 bg-white/[0.05] border border-white/10 rounded-lg px-2 py-1.5 text-[11px] text-white outline-none" />
        <button type="submit" className="px-3 py-1.5 rounded-lg bg-fuchsia-500/20 text-fuchsia-300 shrink-0"><Ic name="plus" size={14} /></button>
      </div>
    </form>
  );
}
function LearningProgress({ projects }) {
  const data = projects.map((p) => {
    const all = [...(p.practice || []), ...(p.milestones || [])];
    const pct = all.length ? Math.round((all.filter((i) => i.done).length / all.length) * 100) : 0;
    return { name: p.title.length > 8 ? p.title.slice(0, 8) + "…" : p.title, pct };
  });
  return (
    <GlassCard className="p-4">
      <p className="text-xs font-bold text-slate-300 mb-2">پیشرفت پروژه‌ها</p>
      <SimpleHBarChart data={data} />
    </GlassCard>
  );
}

// ---- Learning topics (parity with the Obsidian build) ----
// A topic has subsections (تثبیت، مرور، حفظ…), each backed by a linked
// progressive task, plus a goal with an optional Jalali target date and a
// recurrence routine shared by its subsections. Legacy web projects
// (resources/practice/milestones) keep those sections below — nothing is
// dropped when old data loads.
function normalizeProject(p) {
  return {
    ...p,
    subsections: p.subsections || [],
    goal: p.goal || {},
    recurrence: p.recurrence || "daily",
    recurrenceWeekdays: p.recurrenceWeekdays || [],
    resources: p.resources || [],
    practice: p.practice || [],
    milestones: p.milestones || [],
  };
}

function LearningGoalEditor({ topic, onChange }) {
  const g = topic.goal || {};
  const nowJ = Jalali.toJalaliParts(new Date());
  const jy = g.targetJy || nowJ.jy, jm = g.targetJm || nowJ.jm, jd = g.targetJd || nowJ.jd;
  const hasTarget = !!g.targetJy;
  const daysLeft = hasTarget ? Math.round((Jalali.fromJalaliParts(g.targetJy, g.targetJm, g.targetJd) - new Date()) / 864e5) : null;
  return (
    <GlassCard className="p-4">
      <p className="text-xs font-bold text-slate-300 mb-2">هدف</p>
      <textarea value={g.description || ""} onChange={(e) => onChange({ ...g, description: e.target.value })} rows={2}
        placeholder="مثلاً: تا پایان سال کل جزء عم رو حفظ کنم"
        className="w-full bg-white/[0.05] border border-white/10 rounded-xl px-3 py-2.5 text-sm text-white placeholder:text-slate-500 outline-none resize-none mb-3" />
      <div className="flex items-center gap-2 flex-wrap">
        <button type="button"
          onClick={() => onChange(hasTarget ? { ...g, targetJy: null } : { ...g, targetJy: jy, targetJm: jm, targetJd: jd })}
          className="text-[11px] px-2.5 py-1.5 rounded-lg border"
          style={{ borderColor: hasTarget ? "#C026D3" : "rgba(255,255,255,.1)", background: hasTarget ? "rgba(192,38,211,.15)" : "transparent", color: hasTarget ? "var(--lf-t1)" : "var(--lf-muted)" }}>
          {hasTarget ? "تاریخ هدف دارد" : "+ افزودن تاریخ هدف (شمسی)"}
        </button>
        {daysLeft !== null && (
          <span className="text-[11px]" style={{ color: daysLeft < 0 ? "#DB2777" : "#22D3EE" }}>
            {daysLeft >= 0 ? `${daysLeft} روز مونده` : `${-daysLeft} روز گذشته`}
          </span>
        )}
      </div>
      {hasTarget && (
        <div className="flex items-center gap-2 mt-2.5">
          <input type="number" value={jy} onChange={(e) => onChange({ ...g, targetJy: Number(e.target.value) })}
            className="w-20 bg-white/[0.05] border border-white/10 rounded-lg px-2 py-1.5 text-white text-xs outline-none" />
          <select value={jm} onChange={(e) => onChange({ ...g, targetJm: Number(e.target.value) })}
            className="bg-white/[0.05] border border-white/10 rounded-lg px-2 py-1.5 text-white text-xs outline-none">
            {JALALI_MONTHS_FA.map((m, i) => <option key={i} value={i + 1} className="bg-[#120814]">{m}</option>)}
          </select>
          <input type="number" min="1" max="31" value={jd} onChange={(e) => onChange({ ...g, targetJd: Number(e.target.value) })}
            className="w-16 bg-white/[0.05] border border-white/10 rounded-lg px-2 py-1.5 text-white text-xs outline-none" />
        </div>
      )}
    </GlassCard>
  );
}

function LearningRoutineEditor({ topic, onChange }) {
  return (
    <GlassCard className="p-4">
      <p className="text-xs font-bold text-slate-300 mb-2">روتین تکرار — برای همه‌ی زیربخش‌های این موضوع</p>
      <div className="flex gap-2 flex-wrap mb-2">
        {RECURRENCE_TYPES.filter(([v]) => v !== "none").map(([v, l]) => (
          <Chip key={v} active={topic.recurrence === v} color="#22D3EE" onClick={() => onChange({ ...topic, recurrence: v })}>{l}</Chip>
        ))}
      </div>
      {topic.recurrence === "weekly" && (
        <div className="flex gap-1.5 flex-wrap">
          {WEEKDAYS.map((w) => (
            <Chip key={w.id} active={(topic.recurrenceWeekdays || []).includes(w.id)} color="#22D3EE"
              onClick={() => onChange({ ...topic, recurrenceWeekdays: (topic.recurrenceWeekdays || []).includes(w.id)
                ? topic.recurrenceWeekdays.filter((x) => x !== w.id)
                : [...(topic.recurrenceWeekdays || []), w.id] })}>
              {w.label}
            </Chip>
          ))}
        </div>
      )}
      {(topic.recurrence === "monthly" || topic.recurrence === "yearly") && (
        <p className="text-[11px] text-slate-500">روز دقیق تکرار ماهانه/سالانه رو می‌تونی از تب «تسک‌ها»، روی تسکِ همون زیربخش، دقیق‌تر تنظیم کنی.</p>
      )}
    </GlassCard>
  );
}

function SubsectionCard({ subsection, task, onUpdateSubsection, onDeleteSubsection, onAddProgress }) {
  const [editing, setEditing] = useState(false);
  const [unit, setUnit] = useState(subsection.unit);
  const [target, setTarget] = useState(subsection.target);
  const saveEdit = () => {
    onUpdateSubsection(subsection.id, { unit: unit.trim() || "واحد", target: Math.max(1, Number(target) || 1) });
    setEditing(false);
  };
  return (
    <GlassCard className="p-3.5">
      <div className="flex items-center justify-between mb-2">
        <p className="text-sm font-bold text-slate-100">{subsection.title}</p>
        <div className="flex items-center gap-2">
          <button onClick={() => setEditing((v) => !v)} className="text-slate-400 hover:text-fuchsia-300"><Ic name="edit" size={13} /></button>
          <button onClick={() => onDeleteSubsection(subsection.id)} className="text-rose-400/70 hover:text-rose-400"><Ic name="trash" size={13} /></button>
        </div>
      </div>
      {editing ? (
        <div className="flex gap-2 items-end">
          <div className="flex-1">
            <p className="text-[10px] text-slate-500 mb-1">واحد — مثلاً صفحه</p>
            <input value={unit} onChange={(e) => setUnit(e.target.value)}
              className="w-full bg-white/[0.05] border border-white/10 rounded-lg px-2 py-1.5 text-white text-xs outline-none" />
          </div>
          <div className="w-24">
            <p className="text-[10px] text-slate-500 mb-1">هدف کل</p>
            <input type="number" value={target} onChange={(e) => setTarget(e.target.value)}
              className="w-full bg-white/[0.05] border border-white/10 rounded-lg px-2 py-1.5 text-white text-xs outline-none" />
          </div>
          <button onClick={saveEdit} className="px-3 py-1.5 rounded-lg bg-fuchsia-500/20 text-fuchsia-300 text-xs font-medium shrink-0">ذخیره</button>
        </div>
      ) : task ? (
        <ProgressiveTaskBar task={task} onAddProgress={onAddProgress} />
      ) : (
        <p className="text-[11px] text-slate-600">تسک متناظر پیدا نشد</p>
      )}
    </GlassCard>
  );
}

function AddSubsectionForm({ onAdd }) {
  const [val, setVal] = useState("");
  return (
    <form className="flex gap-2 mt-2.5" onSubmit={(e) => { e.preventDefault(); if (val.trim()) { onAdd(val.trim()); setVal(""); } }}>
      <input value={val} onChange={(e) => setVal(e.target.value)} placeholder="زیربخش جدید — مثلاً مرور"
        className="flex-1 bg-white/[0.05] border border-white/10 rounded-lg px-3 py-2 text-xs text-white placeholder:text-slate-500 outline-none" />
      <button type="submit" className="px-3 rounded-lg bg-fuchsia-500/20 text-fuchsia-300"><Ic name="plus" size={14} /></button>
    </form>
  );
}

function NewLearningTopicModal({ onClose, onAdd }) {
  const [title, setTitle] = useState("");
  const submit = () => { if (title.trim()) onAdd(title.trim()); };
  return (
    <ModalShell title="موضوع یادگیری جدید" onClose={onClose} onSubmit={submit}
      footer={<button type="submit" disabled={!title.trim()} className="w-full rounded-xl py-3 font-bold text-sm bg-gradient-to-l from-[#C026D3] to-[#DB2777] text-white disabled:opacity-30">ایجاد موضوع</button>}>
      <TextInput autoFocus value={title} onChange={(e) => setTitle(e.target.value)} placeholder="مثلاً حفظ قرآن" />
    </ModalShell>
  );
}

function LearningHub({ projects, setProjects, tasks, onAddProgress, saveTask, deleteTask }) {
  const [activeId, setActiveId] = useState(projects[0]?.id ?? null);
  const [sub, setSub] = useState("resources");
  const [showNewTopic, setShowNewTopic] = useState(false);
  const topic = projects.find((p) => p.id === activeId);
  const updateTopic = (fn) => setProjects((prev) => prev.map((p) => (p.id === activeId ? fn(normalizeProject(p)) : p)));
  const subsectionTasks = (t) => (t?.subsections || []).map((sec) => tasks.find((tk) => tk.id === sec.linkedTaskId)).filter(Boolean);
  const topicProgress = (t) => {
    const stasks = subsectionTasks(t);
    if (stasks.length) {
      return Math.round(stasks.reduce((sum, tk) => sum + Math.min(100, ((tk.progressCurrent || 0) / (tk.progressTarget || 1)) * 100), 0) / stasks.length);
    }
    const all = [...(t?.practice || []), ...(t?.milestones || [])];
    return all.length ? Math.round((all.filter((i) => i.done).length / all.length) * 100) : 0;
  };
  const createTopic = (title) => {
    const p = { id: uid(), title, subsections: [], goal: {}, recurrence: "daily", recurrenceWeekdays: [], resources: [], practice: [], milestones: [] };
    setProjects((prev) => [...prev, p]);
    setActiveId(p.id);
    setShowNewTopic(false);
  };
  const addSubsection = (title) => {
    if (!topic) return;
    const t = normalizeProject(topic);
    const newTaskId = uid();
    saveTask({
      id: newTaskId,
      title: `${t.title} — ${title}`,
      desc: "", quad: "q2", priority: 2, status: "todo", completedDate: null,
      daypart: "morning", tag: "یادگیری", time: null, duration: 45,
      recurrence: t.recurrence || "daily", reminder: false,
      recurrenceWeekdays: t.recurrence === "weekly" ? (t.recurrenceWeekdays && t.recurrenceWeekdays.length ? t.recurrenceWeekdays : [new Date().getDay()]) : undefined,
      recurrenceDay: (t.recurrence === "monthly" || t.recurrence === "yearly") ? 1 : undefined,
      recurrenceMonth: t.recurrence === "yearly" ? 1 : undefined,
      recurrenceCalendar: (t.recurrence === "monthly" || t.recurrence === "yearly") ? "jalali" : undefined,
      subtasks: [],
      progressType: "progressive", progressUnit: "واحد", progressTarget: 10, progressCurrent: 0,
    });
    updateTopic((p) => ({ ...p, subsections: [...p.subsections, { id: uid(), title, unit: "واحد", target: 10, linkedTaskId: newTaskId }] }));
  };
  const updateSubsection = (id, patch) => {
    if (!topic) return;
    const sec = (topic.subsections || []).find((s) => s.id === id);
    if (!sec) return;
    updateTopic((p) => ({ ...p, subsections: p.subsections.map((s) => (s.id === id ? { ...s, ...patch } : s)) }));
    const linkedTask = tasks.find((tk) => tk.id === sec.linkedTaskId);
    if (linkedTask) saveTask({ ...linkedTask, progressUnit: patch.unit ?? linkedTask.progressUnit, progressTarget: patch.target ?? linkedTask.progressTarget });
  };
  const deleteSubsection = (id) => {
    if (!topic) return;
    const sec = (topic.subsections || []).find((s) => s.id === id);
    updateTopic((p) => ({ ...p, subsections: p.subsections.filter((s) => s.id !== id) }));
    if (sec && sec.linkedTaskId) deleteTask(sec.linkedTaskId);
  };

  if (!topic) {
    return (
      <div className="space-y-3">
        <GlassCard className="p-8 flex flex-col items-center text-center">
          <Ic name="graduation-cap" size={26} className="text-fuchsia-300 mb-2" />
          <p className="text-slate-300 text-sm">هنوز موضوع یادگیری نساختی</p>
        </GlassCard>
        <button onClick={() => setShowNewTopic(true)} className="w-full rounded-xl py-3 text-sm font-medium text-slate-300 border border-dashed border-white/15 flex items-center justify-center gap-1.5">
          <Ic name="plus" size={15} /> موضوع جدید
        </button>
        {showNewTopic && <NewLearningTopicModal onClose={() => setShowNewTopic(false)} onAdd={createTopic} />}
      </div>
    );
  }
  const t = normalizeProject(topic);

  return (
    <div className="space-y-4">
      <div className="flex gap-2 overflow-x-auto pb-1">
        {projects.map((p) => (
          <button key={p.id} onClick={() => setActiveId(p.id)} className="shrink-0 rounded-xl px-3 py-2 text-xs font-medium border"
            style={{ borderColor: p.id === activeId ? "#C026D3" : "rgba(255,255,255,.1)", background: p.id === activeId ? "rgba(192,38,211,.15)" : "rgba(255,255,255,.03)", color: p.id === activeId ? "var(--lf-t1)" : "var(--lf-muted)" }}>
            {p.title}
          </button>
        ))}
        <button onClick={() => setShowNewTopic(true)} className="shrink-0 w-9 h-9 rounded-xl bg-white/[0.05] border border-white/10 flex items-center justify-center">
          <Ic name="plus" size={15} className="text-slate-400" />
        </button>
      </div>

      <GlassCard className="p-4">
        <div className="flex items-center justify-between mb-1">
          <p className="text-sm font-bold text-white">{t.title}</p>
          <div className="flex items-center gap-2">
            <span className="text-xs text-fuchsia-300 font-bold">{topicProgress(t)}%</span>
            <button onClick={() => {
              (t.subsections || []).forEach((s) => s.linkedTaskId && deleteTask(s.linkedTaskId));
              setProjects((prev) => prev.filter((p) => p.id !== t.id));
              setActiveId(null);
            }} className="text-rose-400/80 hover:text-rose-400"><Ic name="trash" size={14} /></button>
          </div>
        </div>
        <div className="h-1.5 rounded-full bg-white/[0.08] overflow-hidden">
          <div className="h-full rounded-full" style={{ width: `${topicProgress(t)}%`, background: "linear-gradient(90deg,#C026D3,#22D3EE)" }} />
        </div>
      </GlassCard>

      <LearningGoalEditor topic={t} onChange={(goal) => updateTopic((p) => ({ ...p, goal }))} />
      <LearningRoutineEditor topic={t} onChange={(next) => updateTopic(() => next)} />

      <div>
        <p className="text-xs font-bold text-slate-300 mb-2">زیربخش‌ها</p>
        <div className="space-y-2.5">
          {t.subsections.length === 0 && <p className="text-[11px] text-slate-600">هنوز زیربخشی اضافه نکردی — مثلاً «تثبیت»، «مرور»، «حفظ»</p>}
          {t.subsections.map((sec) => (
            <SubsectionCard key={sec.id} subsection={sec}
              task={tasks.find((tk) => tk.id === sec.linkedTaskId)}
              onUpdateSubsection={updateSubsection} onDeleteSubsection={deleteSubsection} onAddProgress={onAddProgress} />
          ))}
        </div>
        <AddSubsectionForm onAdd={addSubsection} />
      </div>

      <SubTabs value={sub} onChange={setSub} options={[["resources", "آموزش"], ["practice", "تمرین"], ["milestones", "نقاط عطف"], ["progress", "پیشرفت", "trending-up"]]} />

      {sub === "resources" && (
        <GlassCard className="p-4">
          <div className="space-y-1.5 mb-3">
            {t.resources.length === 0 && <p className="text-[11px] text-slate-600">منبعی اضافه نشده</p>}
            {t.resources.map((r) => (
              <div key={r.id} className="flex items-center gap-2 rounded-lg px-2.5 py-2 bg-white/[0.03] border border-white/[0.06]">
                {r.type === "video" || r.type === "playlist" ? <Ic name="play" size={13} className="text-red-400 shrink-0" /> : r.type === "podcast" ? <Ic name="headphones" size={13} className="text-cyan-300 shrink-0" /> : <Ic name="book" size={13} className="text-fuchsia-300 shrink-0" />}
                <span className="text-xs text-slate-200 flex-1 truncate">{r.title}</span>
                {r.watchAt && <span className="text-[10px] text-cyan-300 shrink-0">{formatWhen(r.watchAt)}</span>}
                {r.link && <a href={r.link} target="_blank" rel="noreferrer" className="shrink-0"><Ic name="external-link" size={12} className="text-slate-400" /></a>}
                <button onClick={() => updateTopic((p) => ({ ...p, resources: p.resources.filter((x) => x.id !== r.id) }))} className="shrink-0 text-rose-400/70 hover:text-rose-400"><Ic name="trash" size={12} /></button>
              </div>
            ))}
          </div>
          <ResourceAdder onAdd={(r) => updateTopic((p) => ({ ...p, resources: [{ id: uid(), ...r }, ...p.resources] }))} />
        </GlassCard>
      )}
      {sub === "practice" && (
        <GlassCard className="p-4">
          <ChecklistSection items={t.practice} placeholder="تمرین جدید — مثلاً ساخت اسکریپت پورت‌اسکنر"
            onToggle={(id) => updateTopic((p) => ({ ...p, practice: p.practice.map((i) => i.id === id ? { ...i, done: !i.done } : i) }))}
            onAdd={(title) => updateTopic((p) => ({ ...p, practice: [...p.practice, { id: uid(), title, done: false }] }))}
            onDelete={(id) => updateTopic((p) => ({ ...p, practice: p.practice.filter((i) => i.id !== id) }))} />
        </GlassCard>
      )}
      {sub === "milestones" && (
        <GlassCard className="p-4">
          <ChecklistSection items={t.milestones} placeholder="نقطه عطف جدید — مثلاً ساخت پروژه اول"
            onToggle={(id) => updateTopic((p) => ({ ...p, milestones: p.milestones.map((i) => i.id === id ? { ...i, done: !i.done } : i) }))}
            onAdd={(title) => updateTopic((p) => ({ ...p, milestones: [...p.milestones, { id: uid(), title, done: false }] }))}
            onDelete={(id) => updateTopic((p) => ({ ...p, milestones: p.milestones.filter((i) => i.id !== id) }))} />
        </GlassCard>
      )}
      {sub === "progress" && <LearningProgress projects={projects} />}

      {showNewTopic && <NewLearningTopicModal onClose={() => setShowNewTopic(false)} onAdd={createTopic} />}
    </div>
  );
}

// ============ Planning (nested: daypart -> group/context -> tasks) + Goals ============
function todayKey() {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
}
function lastNDays(n) {
  const out = [];
  for (let i = n - 1; i >= 0; i--) {
    const d = new Date();
    d.setDate(d.getDate() - i);
    const key = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
    const label = ["ی", "د", "س", "چ", "پ", "ج", "ش"][d.getDay()];
    out.push({ key, label });
  }
  return out;
}
// Live Persian date label, e.g. "یکشنبه، ۲۱ تیر" — computed from the real
// current date (not hardcoded), using the browser's built-in Persian calendar.
function getPersianDateLabel(now) {
  try {
    const dayNames = ["یکشنبه", "دوشنبه", "سه‌شنبه", "چهارشنبه", "پنجشنبه", "جمعه", "شنبه"];
    const dayName = dayNames[now.getDay()];
    const formatter = new Intl.DateTimeFormat("fa-IR-u-ca-persian", { day: "numeric", month: "long" });
    return `${dayName}، ${formatter.format(now)}`;
  } catch (e) {
    return now.toLocaleDateString("fa-IR");
  }
}
function daysBetweenKeys(dateKey1, dateKey2) {
  const d1 = new Date(dateKey1 + "T00:00:00");
  const d2 = new Date(dateKey2 + "T00:00:00");
  return Math.round((d2 - d1) / 86400000);
}

function GroupCard({ group, onAddTask, onToggleTask, onDeleteTask, onDeleteGroup }) {
  const [taskTitle, setTaskTitle] = useState("");
  const [priority, setPriority] = useState(2);
  const submit = () => {
    if (!taskTitle.trim()) return;
    onAddTask({ id: uid(), title: taskTitle.trim(), priority, done: false });
    setTaskTitle("");
  };
  const done = group.tasks.filter((t) => t.done).length;
  return (
    <GlassCard className="p-3">
      <div className="flex items-center justify-between mb-2">
        <p className="text-sm font-bold text-slate-100 flex items-center gap-1.5"><Ic name="location" size={13} className="text-fuchsia-300" />{group.name}</p>
        <div className="flex items-center gap-2">
          <span className="text-[10px] text-slate-500">{done}/{group.tasks.length}</span>
          <button onClick={onDeleteGroup} className="text-rose-400/70 hover:text-rose-400"><Ic name="trash" size={12} /></button>
        </div>
      </div>
      <div className="space-y-1.5 mb-2">
        {group.tasks.map((t) => (
          <div key={t.id} className="flex items-center gap-2 rounded-lg px-2.5 py-2 bg-white/[0.03] border border-white/[0.06]">
            <button onClick={() => onToggleTask(t.id)} className="w-4 h-4 rounded-full border-2 flex items-center justify-center shrink-0"
              style={{ borderColor: t.done ? "#22D3EE" : "rgba(255,255,255,.25)", background: t.done ? "#22D3EE" : "transparent" }}>
              {t.done && <Ic name="check" size={9} color="#0A0A0A" strokeWidth={3} />}
            </button>
            <span className={`text-xs flex-1 truncate ${t.done ? "text-slate-500 line-through" : "text-slate-200"}`}>{t.title}</span>
            <PriorityBars level={t.priority} />
            <button onClick={() => onDeleteTask(t.id)} className="shrink-0 text-rose-400/70 hover:text-rose-400"><Ic name="trash" size={11} /></button>
          </div>
        ))}
      </div>
      <form className="flex items-center gap-1.5" onSubmit={(e) => { e.preventDefault(); submit(); }}>
        <input value={taskTitle} onChange={(e) => setTaskTitle(e.target.value)} placeholder="کار جدید توی این بخش..."
          className="flex-1 bg-white/[0.05] border border-white/10 rounded-lg px-2.5 py-1.5 text-xs text-white placeholder:text-slate-500 outline-none" />
        <div className="flex gap-1">
          {PRIORITIES.map((p) => <Chip key={p.level} active={priority === p.level} color="#DB2777" onClick={() => setPriority(p.level)}>{p.level}</Chip>)}
        </div>
        <button type="submit" className="shrink-0 px-2.5 py-1.5 rounded-lg bg-fuchsia-500/20 text-fuchsia-300"><Ic name="plus" size={13} /></button>
      </form>
    </GlassCard>
  );
}

function DaypartSection({ id, label, groups, onChange }) {
  const [open, setOpen] = useState(true);
  const [groupName, setGroupName] = useState("");

  const addGroup = () => {
    if (!groupName.trim()) return;
    onChange([...groups, { id: uid(), name: groupName.trim(), tasks: [] }]);
    setGroupName("");
  };
  const updateGroup = (gid, fn) => onChange(groups.map((g) => g.id === gid ? fn(g) : g));
  const deleteGroup = (gid) => onChange(groups.filter((g) => g.id !== gid));

  const totalTasks = groups.reduce((s, g) => s + g.tasks.length, 0);
  const doneTasks = groups.reduce((s, g) => s + g.tasks.filter((t) => t.done).length, 0);

  return (
    <GlassCard className="overflow-hidden">
      <button onClick={() => setOpen((v) => !v)} className="w-full flex items-center justify-between px-4 py-3">
        <span className="text-sm font-bold text-slate-100 flex items-center gap-2">
          <Ic name={{ morning: "sunrise", noon: "sun", evening: "sunset", night: "moon" }[id]} size={16} /> {label}
        </span>
        <span className="text-[11px] text-slate-500">{doneTasks}/{totalTasks} · {open ? "▲" : "▼"}</span>
      </button>
      {open && (
        <div className="px-3 pb-3 space-y-2.5">
          {groups.length === 0 && <p className="text-[11px] text-slate-600 px-1">هنوز بخشی اضافه نکردی — مثلاً «کتابخانه» یا «خونه»</p>}
          {groups.map((g) => (
            <GroupCard key={g.id} group={g}
              onAddTask={(t) => updateGroup(g.id, (gr) => ({ ...gr, tasks: [...gr.tasks, t] }))}
              onToggleTask={(tid) => updateGroup(g.id, (gr) => ({ ...gr, tasks: gr.tasks.map((t) => t.id === tid ? { ...t, done: !t.done } : t) }))}
              onDeleteTask={(tid) => updateGroup(g.id, (gr) => ({ ...gr, tasks: gr.tasks.filter((t) => t.id !== tid) }))}
              onDeleteGroup={() => deleteGroup(g.id)} />
          ))}
          <form className="flex gap-2" onSubmit={(e) => { e.preventDefault(); addGroup(); }}>
            <input value={groupName} onChange={(e) => setGroupName(e.target.value)} placeholder="بخش جدید — مثلاً کتابخانه"
              className="flex-1 bg-white/[0.05] border border-white/10 rounded-lg px-3 py-2 text-xs text-white placeholder:text-slate-500 outline-none" />
            <button type="submit" className="px-3 rounded-lg bg-fuchsia-500/20 text-fuchsia-300"><Ic name="plus" size={14} /></button>
          </form>
        </div>
      )}
    </GlassCard>
  );
}

function GoalsView({ goals, setGoals }) {
  const [hoursInput, setHoursInput] = useState(String(goals.log[todayKey()] || ""));
  const days = lastNDays(7);
  const max = Math.max(goals.targetHours, ...days.map((d) => goals.log[d.key] || 0), 1);

  const saveTarget = (v) => setGoals((g) => ({ ...g, targetHours: v }));
  const logToday = () => {
    const h = Number(hoursInput);
    if (isNaN(h) || h < 0) return;
    setGoals((g) => ({ ...g, log: { ...g.log, [todayKey()]: h } }));
  };

  return (
    <div className="space-y-4">
      <GlassCard className="p-4">
        <p className="text-xs text-slate-400 mb-2">هدف مطالعه‌ی روزانه (ساعت)</p>
        <div className="flex gap-2">
          {[1, 1.5, 2, 3, 4].map((h) => (
            <Chip key={h} active={goals.targetHours === h} color="#22D3EE" onClick={() => saveTarget(h)}>{h} ساعت</Chip>
          ))}
        </div>
      </GlassCard>

      <GlassCard className="p-4">
        <p className="text-xs text-slate-400 mb-2">امروز چقدر مطالعه کردی؟</p>
        <form className="flex gap-2" onSubmit={(e) => { e.preventDefault(); logToday(); }}>
          <input type="number" step="0.5" value={hoursInput} onChange={(e) => setHoursInput(e.target.value)} placeholder="مثلاً 2"
            className="flex-1 bg-white/[0.05] border border-white/10 rounded-xl px-4 py-2.5 text-white text-sm outline-none" />
          <button type="submit" className="px-5 rounded-xl bg-gradient-to-l from-[#22D3EE] to-[#C026D3] text-white text-sm font-bold">ثبت</button>
        </form>
        {goals.log[todayKey()] !== undefined && (
          <p className="text-[11px] mt-2" style={{ color: goals.log[todayKey()] >= goals.targetHours ? "#22D3EE" : "#DB2777" }}>
            {goals.log[todayKey()] >= goals.targetHours ? "✔️ امروز به هدفت رسیدی" : `هنوز ${(goals.targetHours - goals.log[todayKey()]).toFixed(1)} ساعت مونده`}
          </p>
        )}
      </GlassCard>

      <GlassCard className="p-4">
        <p className="text-xs font-bold text-slate-300 mb-3">ساعت مطالعه — ۷ روز اخیر (هدف: {goals.targetHours} ساعت)</p>
        <div style={{ height: 140 }} className="flex items-end gap-2 px-1">
          {days.map((d) => {
            const val = goals.log[d.key] || 0;
            const hit = val >= goals.targetHours;
            return (
              <div key={d.key} className="flex-1 flex flex-col items-center justify-end gap-1.5 h-full">
                <span className="text-[9px] text-slate-500">{val || ""}</span>
                <div className="w-full rounded-t-md" style={{ height: `${Math.max((val / max) * 100, val > 0 ? 6 : 2)}%`, background: val === 0 ? "rgba(255,255,255,.08)" : hit ? "#22D3EE" : "#DB2777" }} />
                <span className="text-[9px] text-slate-500">{d.label}</span>
              </div>
            );
          })}
        </div>
      </GlassCard>
    </div>
  );
}

function PlanningHub({ planning, setPlanning, goals, setGoals }) {
  const [sub, setSub] = useState("plan");
  return (
    <div className="space-y-4">
      <SubTabs value={sub} onChange={setSub} options={[["plan", "برنامه روزانه"], ["goals", "اهداف", "trending-up"]]} />
      {sub === "plan" && (
        <div className="space-y-3">
          {DAYPARTS.map((dp) => (
            <DaypartSection key={dp.id} id={dp.id} label={dp.label} groups={planning[dp.id] || []}
              onChange={(groups) => setPlanning((p) => ({ ...p, [dp.id]: groups }))} />
          ))}
        </div>
      )}
      {sub === "goals" && <GoalsView goals={goals} setGoals={setGoals} />}
    </div>
  );
}

// ============ Desktop-only: richer weekly analytics ============
function WeeklyOverviewChart({ goals, tasks }) {
  const days = lastNDays(7);
  const studySeries = days.map((d) => goals.log[d.key] || 0);
  // No historical day-by-day task/exercise log exists yet, so these two series
  // are illustrative trend shapes anchored to today's real numbers.
  const todayTasks = tasks.filter((t) => t.status === "done").length;
  const taskSeries = [3, 4, 2, 5, todayTasks, 6, todayTasks].map((v, i) => (i === 4 || i === 6 ? todayTasks : v));
  const exerciseSeries = [1, 0, 1, 1, 0, 1, 1];

  const gid = useId();
  const w = 640, h = 220, padX = 30, padY = 20;
  const maxVal = Math.max(...studySeries, ...taskSeries, 6, 1);
  const stepX = (w - padX * 2) / (days.length - 1);
  const yFor = (v) => h - padY - (v / maxVal) * (h - padY * 2);
  const ptsFor = (series) => series.map((v, i) => [padX + i * stepX, yFor(v)]);

  const series = [
    { data: studySeries, color: "#22D3EE", label: "ساعت مطالعه" },
    { data: taskSeries, color: "#C026D3", label: "تسک انجام‌شده" },
    { data: exerciseSeries, color: "#DB2777", label: "جلسه‌ی تمرین" },
  ];

  return (
    <GlassCard className="p-6">
      <div className="flex items-center justify-between mb-4 flex-wrap gap-2">
        <p className="text-sm font-bold text-slate-200">نمای کلی هفته</p>
        <div className="flex items-center gap-2 flex-wrap">
          {series.map((s) => (
            <div key={s.label} className="flex items-center gap-1.5 text-[11px] text-slate-300 rounded-full px-2.5 py-1 border border-white/[0.06]" style={{ background: `${s.color}14` }}>
              <span className="w-2 h-2 rounded-full" style={{ background: s.color, boxShadow: `0 0 6px ${s.color}` }} /> {s.label}
            </div>
          ))}
        </div>
      </div>
      <svg viewBox={`0 0 ${w} ${h}`} width="100%" height={h}>
        <defs>
          <linearGradient id={`weekarea-${gid}`} x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor={series[0].color} stopOpacity="0.35" />
            <stop offset="100%" stopColor={series[0].color} stopOpacity="0" />
          </linearGradient>
        </defs>
        {[0.25, 0.5, 0.75, 1].map((f) => (
          <line key={f} x1={padX} x2={w - padX} y1={h - padY - f * (h - padY * 2)} y2={h - padY - f * (h - padY * 2)} stroke="rgba(255,255,255,.06)" />
        ))}
        {(() => {
          const pts = ptsFor(series[0].data);
          const line = smoothSvgPath(pts);
          const area = `${line} L ${pts[pts.length - 1][0]} ${h - padY} L ${pts[0][0]} ${h - padY} Z`;
          return <path d={area} fill={`url(#weekarea-${gid})`} stroke="none" />;
        })()}
        {series.map((s) => {
          const pts = ptsFor(s.data);
          return (
            <g key={s.label}>
              <path d={smoothSvgPath(pts)} fill="none" stroke={s.color} strokeWidth="2.5" strokeLinejoin="round" strokeLinecap="round" pathLength="100" className="chart-line-draw" style={{ filter: `drop-shadow(0 0 4px ${s.color}99)` }} />
              {pts.map(([x, y], i) => <circle key={i} cx={x} cy={y} r="3.5" fill="#0A0A0A" stroke={s.color} strokeWidth="2" />)}
            </g>
          );
        })}
        {days.map((d, i) => (
          <text key={d.key} x={padX + i * stepX} y={h - 2} textAnchor="middle" fontSize="10" fill="#64748b">{d.label}</text>
        ))}
      </svg>
    </GlassCard>
  );
}

// ============ Backup management: download (existing) + upload/restore (new) ============
const BACKUPS_KEY = "lifeflow_backups_v1";
const MAX_BACKUP_BYTES = 3 * 1024 * 1024; // 3MB safety cap for localStorage
const BACKUP_DATA_KEYS = ["tasks", "books", "videos", "podcasts", "exercises", "projects", "planning", "goals", "journal", "noteLists", "pomodoro", "habits"];

function loadBackupsList() {
  try {
    const raw = storage.get(BACKUPS_KEY);
    return raw ? JSON.parse(raw) : [];
  } catch (e) {
    return [];
  }
}
function saveBackupsList(list) {
  try {
    storage.set(BACKUPS_KEY, JSON.stringify(list));
    return true;
  } catch (e) {
    return false; // most likely a quota error — surfaced to the user by the caller
  }
}
// Basic structural validation: valid JSON, an object, and containing at least
// one of the fields a real LifeFlow backup would have.
function validateBackupShape(parsed) {
  if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) {
    return "این فایل یک بکاپ معتبر نیست (ساختار JSON درستی نداره).";
  }
  const hasKnownKey = BACKUP_DATA_KEYS.some((k) => k in parsed);
  if (!hasKnownKey) {
    return "این فایل شبیه بکاپ زندگی‌آرام نیست — هیچ‌کدوم از بخش‌های آشنا (تسک، کتاب، ...) توش نبود.";
  }
  return null; // valid
}
function humanFileSize(bytes) {
  if (bytes < 1024) return `${bytes} بایت`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} کیلوبایت`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} مگابایت`;
}
function formatBackupDate(iso) {
  try {
    const d = new Date(iso);
    return d.toLocaleString("fa-IR", { dateStyle: "medium", timeStyle: "short" });
  } catch (e) {
    return iso;
  }
}

function BackupModal({ onClose, currentData, onRestore, onDownload, onImportPlan }) {
  const [backups, setBackups] = useState(() => loadBackupsList());
  const [selectedId, setSelectedId] = useState("");
  const [dragActive, setDragActive] = useState(false);
  const [uploading, setUploading] = useState(false);
  const [error, setError] = useState("");
  const [success, setSuccess] = useState("");
  const [confirming, setConfirming] = useState(false);
  const fileInputRef = React.useRef(null);

  // ---- Cloud sync (Cloudflare Worker + D1) ----
  const [syncCfg, setSyncCfg] = useState(() => {
    const cfg = loadSyncConfig();
    if (!cfg.code) cfg.code = genSyncCode();
    return cfg;
  });
  const [syncBusy, setSyncBusy] = useState(false);
  const [syncMsg, setSyncMsg] = useState("");
  const [syncErr, setSyncErr] = useState("");
  const [confirmPull, setConfirmPull] = useState(false);
  useEffect(() => { saveSyncConfig(syncCfg); }, [syncCfg]);

  const copyCode = () => {
    if (navigator.clipboard) navigator.clipboard.writeText(syncCfg.code).catch(() => {});
    setSyncMsg("کد کپی شد."); setTimeout(() => setSyncMsg(""), 1500);
  };
  const pushToCloud = async () => {
    setSyncErr(""); setSyncMsg(""); setSyncBusy(true);
    try {
      const res = await fetch(`${syncCfg.url.replace(/\/$/, "")}/sync`, {
        method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ code: syncCfg.code, data: currentData }),
      });
      if (!res.ok) throw new Error((await res.json().catch(() => ({}))).error || `خطای سرور (${res.status})`);
      setSyncMsg("با موفقیت روی فضای ابری ذخیره شد. ✅");
    } catch (e) {
      setSyncErr(e.message === "Failed to fetch" ? "اتصال به Worker برقرار نشد — آدرس رو چک کن." : e.message);
    } finally { setSyncBusy(false); }
  };
  const pullFromCloud = async () => {
    setSyncErr(""); setSyncMsg(""); setSyncBusy(true);
    try {
      const res = await fetch(`${syncCfg.url.replace(/\/$/, "")}/sync?code=${encodeURIComponent(syncCfg.code)}`);
      if (res.status === 404) throw new Error("هنوز داده‌ای با این کد ذخیره نشده — اول از یه دستگاه دیگه «ارسال» بزن.");
      if (!res.ok) throw new Error((await res.json().catch(() => ({}))).error || `خطای سرور (${res.status})`);
      const result = await res.json();
      onRestore(result.data);
      setSyncMsg("داده‌ها از فضای ابری بازگردانی شد. ✅");
      setConfirmPull(false);
      setTimeout(() => { onClose(); }, 1100);
    } catch (e) {
      setSyncErr(e.message === "Failed to fetch" ? "اتصال به Worker برقرار نشد — آدرس رو چک کن." : e.message);
    } finally { setSyncBusy(false); }
  };

  const persist = (list) => {
    setBackups(list);
    const ok = saveBackupsList(list);
    if (!ok) setError("حافظه‌ی مرورگر پره — یه بکاپ قدیمی رو حذف کن و دوباره امتحان کن.");
  };

  const addBackupEntry = (name, source, data) => {
    const entry = { id: uid(), name, source, createdAt: new Date().toISOString(), data };
    const next = [entry, ...backups];
    persist(next);
    setSuccess(source === "upload" ? "بکاپ با موفقیت آپلود شد." : "نسخه‌ی فعلی ذخیره شد.");
    setError("");
  };

  const handleFile = (file) => {
    setError(""); setSuccess("");
    if (!file) return;
    const looksLikeJson = file.type === "application/json" || file.name.toLowerCase().endsWith(".json");
    if (!looksLikeJson) { setError("فقط فایل JSON قابل قبوله."); return; }
    if (file.size > MAX_BACKUP_BYTES) { setError(`حجم فایل بیشتر از حد مجازه (حداکثر ${humanFileSize(MAX_BACKUP_BYTES)}).`); return; }

    setUploading(true);
    const reader = new FileReader();
    reader.onload = () => {
      let parsed;
      try {
        parsed = JSON.parse(reader.result);
      } catch (e) {
        setUploading(false);
        setError("فایل قابل خوندن نیست — یه JSON خراب یا ناقصه.");
        return;
      }
      const shapeError = validateBackupShape(parsed);
      if (shapeError) {
        setUploading(false);
        setError(shapeError);
        return;
      }
      addBackupEntry(file.name.replace(/\.json$/i, ""), "upload", parsed);
      setUploading(false);
    };
    reader.onerror = () => { setUploading(false); setError("خطا در خوندن فایل."); };
    reader.readAsText(file);
  };

  const onDrop = (e) => {
    e.preventDefault(); setDragActive(false);
    const file = e.dataTransfer.files && e.dataTransfer.files[0];
    handleFile(file);
  };

  const saveCurrentAsBackup = () => {
    const name = `نسخه‌ی ${new Date().toLocaleDateString("fa-IR")}`;
    addBackupEntry(name, "manual", currentData);
  };

  const deleteBackup = (id) => {
    persist(backups.filter((b) => b.id !== id));
    if (String(selectedId) === String(id)) setSelectedId("");
  };

  const [restored, setRestored] = useState(false);
  const restoreSelected = () => {
    // b.id comes from uid() (a number); selectedId always comes back as a
    // string from the native <select> element — String() avoids that mismatch.
    const backup = backups.find((b) => String(b.id) === String(selectedId));
    if (!backup) return;
    onRestore(backup.data);
    setConfirming(false);
    setRestored(true);
    setSuccess("بازگردانی انجام شد.");
    setTimeout(() => { onClose(); }, 1100); // close so the restored data is immediately visible behind the modal
  };

  return (
    <ModalShell title="مدیریت بکاپ" onClose={onClose}>
      <DailyPlanImportSection onImportPlan={onImportPlan} />

      {/* ---- Cloud sync (Cloudflare) ---- */}
      <div className="rounded-xl border border-cyan-400/20 bg-cyan-400/[0.04] p-3.5 mb-5">

        <p className="text-xs font-bold text-cyan-300 flex items-center gap-1.5 mb-2"><Ic name="cloud" size={14} /> همگام‌سازی ابری (Cloudflare)</p>
        <p className="text-[11px] text-slate-400 mb-3 leading-5">آدرس Worker خودت رو یه بار وارد کن، بعد با همین «کد همگام‌سازی» تو هر دستگاه دیگه‌ای که این کد رو وارد کنی، داده‌هات رو می‌گیری.</p>

        <label className="block text-[11px] text-slate-500 mb-1">آدرس Worker</label>
        <input type="url" placeholder="https://lifeflow-sync.your-name.workers.dev" value={syncCfg.url}
          onChange={(e) => setSyncCfg((c) => ({ ...c, url: e.target.value.trim() }))}
          className="w-full bg-white/[0.05] border border-white/10 rounded-lg px-3 py-2 text-white text-xs outline-none mb-3" dir="ltr" />

        <label className="block text-[11px] text-slate-500 mb-1">کد همگام‌سازی</label>
        <div className="flex items-center gap-2 mb-3">
          <input type="text" value={syncCfg.code} onChange={(e) => setSyncCfg((c) => ({ ...c, code: e.target.value.toUpperCase() }))}
            className="flex-1 bg-white/[0.05] border border-white/10 rounded-lg px-3 py-2 text-white text-xs outline-none font-mono tracking-wider" dir="ltr" />
          <button type="button" onClick={copyCode} className="w-9 h-9 shrink-0 rounded-lg bg-white/[0.06] border border-white/10 flex items-center justify-center"><Ic name="copy" size={14} /></button>
        </div>

        {syncErr && <p className="text-[11px] text-rose-400 mb-2">{syncErr}</p>}
        {syncMsg && <p className="text-[11px] text-emerald-400 mb-2">{syncMsg}</p>}

        <div className="grid grid-cols-2 gap-2">
          <button type="button" disabled={syncBusy || !syncCfg.url} onClick={pushToCloud}
            className="flex items-center justify-center gap-1.5 rounded-lg py-2.5 text-xs font-bold text-white disabled:opacity-40"
            style={{ background: "linear-gradient(135deg,#22D3EE,#0891B2)" }}>
            <Ic name="upload" size={13} /> ارسال به ابر
          </button>
          {!confirmPull ? (
            <button type="button" disabled={syncBusy || !syncCfg.url} onClick={() => setConfirmPull(true)}
              className="flex items-center justify-center gap-1.5 rounded-lg py-2.5 text-xs font-bold text-cyan-300 bg-white/[0.05] border border-white/10 disabled:opacity-40">
              <Ic name="download" size={13} /> دریافت از ابر
            </button>
          ) : (
            <button type="button" disabled={syncBusy} onClick={pullFromCloud}
              className="flex items-center justify-center gap-1.5 rounded-lg py-2.5 text-xs font-bold text-white bg-rose-500/80">
              مطمئنی؟ (جایگزین می‌شه)
            </button>
          )}
        </div>
      </div>

      {/* Download current data — existing feature, unchanged */}
      <button type="button" onClick={onDownload} className="w-full flex items-center justify-center gap-2 rounded-xl py-3 mb-4 text-sm font-semibold bg-white/[0.05] border border-white/10 hover:bg-white/10 transition">
        <Ic name="download" size={15} /> دانلود بکاپ فعلی
      </button>

      {/* Save current state as a restorable snapshot */}
      <button type="button" onClick={saveCurrentAsBackup} className="w-full flex items-center justify-center gap-2 rounded-xl py-3 mb-5 text-sm font-semibold text-white transition" style={{ background: "linear-gradient(135deg,#22D3EE,#C026D3)" }}>
        <Ic name="plus" size={15} /> ذخیره‌ی نسخه‌ی فعلی
      </button>

      <p className="text-xs text-slate-400 mb-2">آپلود فایل بکاپ</p>
      <div
        onDragOver={(e) => { e.preventDefault(); setDragActive(true); }}
        onDragLeave={() => setDragActive(false)}
        onDrop={onDrop}
        onClick={() => fileInputRef.current && fileInputRef.current.click()}
        className="w-full border border-dashed rounded-xl py-6 flex flex-col items-center justify-center gap-2 cursor-pointer transition mb-2"
        style={{ borderColor: dragActive ? "#C026D3" : "rgba(255,255,255,.15)", background: dragActive ? "rgba(192,38,211,.08)" : "transparent" }}
      >
        <Ic name="folder" size={22} className="text-slate-400" />
        <p className="text-xs text-slate-300">فایل بکاپ (.json) رو بکش اینجا، یا کلیک کن</p>
        <p className="text-[10px] text-slate-500">حداکثر {humanFileSize(MAX_BACKUP_BYTES)}</p>
        <input ref={fileInputRef} type="file" accept="application/json,.json" className="hidden"
          onChange={(e) => handleFile(e.target.files && e.target.files[0])} />
      </div>

      {uploading && <p className="text-xs text-cyan-300 mb-3">در حال بررسی فایل...</p>}
      {error && <p className="text-xs text-rose-400 mb-3">{error}</p>}
      {success && <p className="text-xs text-cyan-300 mb-3">{success}</p>}

      <p className="text-xs text-slate-400 mt-4 mb-2">بکاپ‌های ذخیره‌شده ({backups.length})</p>
      {backups.length === 0 && <p className="text-[11px] text-slate-600 mb-3">هنوز بکاپی آپلود یا ذخیره نکردی.</p>}
      <div className="space-y-1.5 mb-4 max-h-40 overflow-y-auto">
        {backups.map((b) => (
          <div key={b.id} className="flex items-center gap-2 rounded-lg px-2.5 py-2 bg-white/[0.03] border border-white/[0.06]">
            <span className="text-[10px] px-1.5 py-0.5 rounded-md shrink-0" style={{ background: b.source === "upload" ? "rgba(34,211,238,.15)" : "rgba(192,38,211,.15)", color: b.source === "upload" ? "#22D3EE" : "var(--lf-t1)" }}>
              {b.source === "upload" ? "آپلودشده" : "دستی"}
            </span>
            <div className="min-w-0 flex-1">
              <p className="text-xs text-slate-200 truncate">{b.name}</p>
              <p className="text-[10px] text-slate-500">{formatBackupDate(b.createdAt)}</p>
            </div>
            <button type="button" onClick={() => deleteBackup(b.id)} className="shrink-0 text-rose-400/70 hover:text-rose-400"><Ic name="trash" size={13} /></button>
          </div>
        ))}
      </div>

      {backups.length > 0 && (
        <>
          <p className="text-xs text-slate-400 mb-2">انتخاب نسخه برای بازگردانی</p>
          <select value={selectedId} onChange={(e) => { setSelectedId(e.target.value); setConfirming(false); }}
            className="w-full bg-white/[0.05] border border-white/10 rounded-xl px-4 py-3 text-white text-sm mb-3 outline-none">
            <option value="" className="bg-[#120814]">— یکی رو انتخاب کن —</option>
            {backups.map((b) => (
              <option key={b.id} value={b.id} className="bg-[#120814]">{b.name} — {formatBackupDate(b.createdAt)}</option>
            ))}
          </select>

          {restored ? (
            <div className="rounded-xl border border-cyan-400/30 bg-cyan-500/10 p-4 flex items-center gap-2 justify-center">
              <Ic name="check" size={16} className="text-cyan-300" />
              <p className="text-sm font-bold text-cyan-300">بازگردانی شد — در حال بستن...</p>
            </div>
          ) : !confirming ? (
            <button type="button" disabled={!selectedId} onClick={() => setConfirming(true)}
              className="w-full rounded-xl py-3 font-bold text-sm bg-white/[0.05] border border-white/10 disabled:opacity-30">
              بازگردانی این نسخه
            </button>
          ) : (
            <div className="rounded-xl border border-rose-400/30 bg-rose-500/5 p-3">
              <p className="text-xs text-rose-300 mb-3">مطمئنی؟ داده‌های فعلی با این نسخه جایگزین می‌شن (این کار برگشت‌پذیر نیست، مگر اینکه الان یه بکاپ از وضعیت فعلی بگیری).</p>
              <div className="flex gap-2">
                <button type="button" onClick={() => setConfirming(false)} className="flex-1 rounded-lg py-2 text-xs font-medium bg-white/[0.05] border border-white/10">انصراف</button>
                <button type="button" onClick={restoreSelected} className="flex-1 rounded-lg py-2 text-xs font-bold text-white bg-rose-500">بله، بازگردان</button>
              </div>
            </div>
          )}
        </>
      )}
    </ModalShell>
  );
}

// ============ Settings: theme, language, AI provider ============
function SettingsModal({ onClose, settings, onChangeSettings, gcal, setGcal }) {
  const [aiCfg, setAiCfg] = useState(() => loadAiConfig());
  const lang = settings.language;

  const updateAi = (patch) => {
    setAiCfg((c) => {
      const next = { ...c, ...patch };
      saveAiConfig(next);
      return next;
    });
  };

  return (
    <ModalShell title={t("settings", lang)} onClose={onClose}>
      {/* Appearance */}
      <p className="text-xs font-bold text-slate-300 mb-2">{t("appearance", lang)}</p>
      <div className="flex gap-2 mb-5">
        {[["dark", "dark_mode", "moon"], ["light", "light_mode", "sun"]].map(([id, key, icon]) => (
          <button key={id} type="button" onClick={() => onChangeSettings({ ...settings, theme: id })}
            className="flex-1 flex items-center justify-center gap-2 rounded-xl py-3 text-sm font-medium border transition-colors"
            style={{ borderColor: settings.theme === id ? "#C026D3" : "rgba(255,255,255,.1)", background: settings.theme === id ? "rgba(192,38,211,.15)" : "rgba(255,255,255,.03)", color: settings.theme === id ? "var(--lf-t1)" : "var(--lf-muted)" }}>
            <Ic name={icon} size={15} /> {t(key, lang)}
          </button>
        ))}
      </div>

      {/* Language */}
      <p className="text-xs font-bold text-slate-300 mb-2">{t("language", lang)}</p>
      <div className="grid grid-cols-2 gap-2 mb-5">
        {LANGUAGES.map((l) => (
          <button key={l.id} type="button" onClick={() => onChangeSettings({ ...settings, language: l.id })}
            className="rounded-xl py-2.5 text-sm font-medium border transition-colors"
            style={{ borderColor: settings.language === l.id ? "#22D3EE" : "rgba(255,255,255,.1)", background: settings.language === l.id ? "rgba(34,211,238,.14)" : "rgba(255,255,255,.03)", color: settings.language === l.id ? "var(--lf-t3)" : "var(--lf-muted)" }}>
            {l.label}
          </button>
        ))}
      </div>

      {/* Notifications — each type toggles independently (Obsidian parity) */}
      <p className="text-xs font-bold text-slate-300 mb-2">اعلان‌ها</p>
      <div className="space-y-2 mb-5">
        {[
          ["taskReminders", "یادآوری تسک‌ها (زمان‌بندی‌شده با یادآوری روشن)"],
          ["pomodoroEnd", "پایان جلسه‌ی پومودورو"],
          ["learningDeadlines", "نزدیک‌شدن به تاریخ هدفِ یادگیری (۳ روز مونده)"],
          ["dailyDigest", "خلاصه‌ی صبحگاهی تعداد تسک‌های امروز"],
          ["habitsReminders", "یادآوری ملایم عادت‌ها"],
        ].map(([key, label]) => {
          const on = settings.notifications ? settings.notifications[key] : DEFAULT_NOTIFICATIONS[key];
          return (
            <div key={key} className="flex items-center justify-between bg-white/[0.03] border border-white/10 rounded-xl px-3 py-2.5">
              <span className="text-xs text-slate-300">{label}</span>
              <button type="button"
                onClick={() => onChangeSettings({ ...settings, notifications: { ...DEFAULT_NOTIFICATIONS, ...(settings.notifications || {}), [key]: !on } })}
                className="w-10 h-5 rounded-full relative transition-colors shrink-0"
                style={{ background: on ? "#C026D3" : "rgba(255,255,255,.15)" }}>
                <span className="absolute top-0.5 w-4 h-4 rounded-full bg-white transition-all" style={{ right: on ? 20 : 2 }} />
              </button>
            </div>
          );
        })}
      </div>

      <GcalSettingsSection gcal={gcal} setGcal={setGcal} />

      {/* AI provider (bring your own key) */}
      <p className="text-xs font-bold text-slate-300 mb-2">{t("ai_provider_section", lang)}</p>
      <p className="text-[11px] text-slate-500 mb-3 leading-5">{t("ai_provider_hint", lang)}</p>
      <label className="block text-[11px] text-slate-500 mb-1">{t("ai_provider", lang)}</label>
      <div className="flex gap-1.5 flex-wrap mb-3">
        {AI_PROVIDERS.map((p) => (
          <Chip key={p.id} active={aiCfg.provider === p.id} color="#22D3EE" onClick={() => updateAi({ provider: p.id })}>{p.label}</Chip>
        ))}
      </div>
      <label className="block text-[11px] text-slate-500 mb-1">{t("api_key", lang)}</label>
      <input type="password" autoComplete="off" placeholder="sk-..." value={aiCfg.apiKey}
        onChange={(e) => updateAi({ apiKey: e.target.value.trim() })}
        className="w-full bg-white/[0.05] border border-white/10 rounded-lg px-3 py-2.5 text-white text-xs outline-none mb-1" dir="ltr" />
      <p className="text-[10px] text-slate-600 mb-3">این کلید فقط تو localStorage همین مرورگر ذخیره می‌شه و به هیچ سروری غیر از همون ارائه‌دهنده ارسال نمی‌شه. Muse کلید API شخصی برای اپ‌های دیگه نمی‌ده؛ کلید خودت رو از هر سرویس بذار.</p>
      {aiCfg.provider === "custom" && (
        <>
          <label className="block text-[11px] text-slate-500 mb-1">آدرس Endpoint (سازگار با OpenAI)</label>
          <input type="url" autoComplete="off" placeholder="https://api.example.com/v1" value={aiCfg.endpoint || ""}
            onChange={(e) => updateAi({ endpoint: e.target.value.trim() })}
            className="w-full bg-white/[0.05] border border-white/10 rounded-lg px-3 py-2.5 text-white text-xs outline-none mb-3" dir="ltr" />
        </>
      )}
      <label className="block text-[11px] text-slate-500 mb-1">مدل (اختیاری — خالی یعنی پیش‌فرض سرویس)</label>
      <input type="text" autoComplete="off" placeholder={AI_DEFAULT_MODELS[aiCfg.provider] || "gpt-4o-mini"} value={aiCfg.model || ""}
        onChange={(e) => updateAi({ model: e.target.value.trim() })}
        className="w-full bg-white/[0.05] border border-white/10 rounded-lg px-3 py-2.5 text-white text-xs outline-none mb-2" dir="ltr" />
    </ModalShell>
  );
}

// ============ Notes: lists (Keep/Samsung Notes/Obsidian-inspired) + full journal ============
const NOTE_COLORS = ["#C026D3", "#22D3EE", "#F59E0B", "#10B981", "#DB2777", "#3B82F6"];

function NewListModal({ onClose, onCreate }) {
  const [title, setTitle] = useState("");
  return (
    <ModalShell title="لیست جدید" onClose={onClose} onSubmit={() => { if (title.trim()) { onCreate(title.trim()); onClose(); } }}
      footer={<button type="submit" disabled={!title.trim()} className="w-full rounded-xl py-3 font-bold text-sm text-white disabled:opacity-30" style={{ background: "linear-gradient(135deg,#C026D3,#DB2777)" }}>ساخت لیست</button>}>
      <TextInput autoFocus value={title} onChange={(e) => setTitle(e.target.value)} placeholder="مثلاً کتاب‌هایی که می‌خوام بخونم" />
    </ModalShell>
  );
}

function NoteListCard({ list, onUpdate, onDelete }) {
  const [newItem, setNewItem] = useState("");
  const [editingTitle, setEditingTitle] = useState(false);
  const [titleDraft, setTitleDraft] = useState(list.title);

  const addItem = () => {
    if (!newItem.trim()) return;
    onUpdate({ ...list, items: [...list.items, { id: uid(), text: newItem.trim(), done: false }] });
    setNewItem("");
  };
  const toggleItem = (id) => onUpdate({ ...list, items: list.items.map((it) => (it.id === id ? { ...it, done: !it.done } : it)) });
  const deleteItem = (id) => onUpdate({ ...list, items: list.items.filter((it) => it.id !== id) });
  const saveTitle = () => { onUpdate({ ...list, title: titleDraft.trim() || list.title }); setEditingTitle(false); };

  const doneCount = list.items.filter((i) => i.done).length;

  return (
    <GlassCard className="p-4 flex flex-col" style={{ borderTop: `2.5px solid ${list.color}` }}>
      <div className="flex items-start justify-between gap-2 mb-2.5">
        {editingTitle ? (
          <input autoFocus value={titleDraft} onChange={(e) => setTitleDraft(e.target.value)} onBlur={saveTitle}
            onKeyDown={(e) => e.key === "Enter" && saveTitle()}
            className="flex-1 bg-white/[0.06] border border-white/10 rounded-lg px-2 py-1 text-sm font-bold text-white outline-none" />
        ) : (
          <p className="text-sm font-bold text-slate-100 flex-1 cursor-pointer" onClick={() => { setTitleDraft(list.title); setEditingTitle(true); }}>{list.title}</p>
        )}
        <button onClick={() => onDelete(list.id)} className="shrink-0 text-slate-500 hover:text-rose-400"><Ic name="trash" size={14} /></button>
      </div>
      {list.items.length > 0 && (
        <p className="text-[10px] text-slate-500 mb-2">{doneCount} از {list.items.length} انجام‌شده</p>
      )}
      <div className="space-y-1.5 mb-2.5 flex-1">
        {list.items.map((it) => (
          <div key={it.id} className="flex items-center gap-2 group">
            <button onClick={() => toggleItem(it.id)} className="w-4 h-4 shrink-0 rounded-md border flex items-center justify-center"
              style={{ borderColor: it.done ? list.color : "rgba(255,255,255,.25)", background: it.done ? list.color : "transparent" }}>
              {it.done && <Ic name="check" size={11} color="#fff" />}
            </button>
            <span className={`text-xs flex-1 ${it.done ? "line-through text-slate-500" : "text-slate-200"}`}>{it.text}</span>
            <button onClick={() => deleteItem(it.id)} className="opacity-0 group-hover:opacity-100 text-slate-500 hover:text-rose-400 shrink-0"><Ic name="x" size={12} /></button>
          </div>
        ))}
        {list.items.length === 0 && <p className="text-[11px] text-slate-600 text-center py-2">چیزی تو این لیست نیست</p>}
      </div>
      <div className="flex items-center gap-1.5 pt-2 border-t border-white/[0.06]">
        <input value={newItem} onChange={(e) => setNewItem(e.target.value)} onKeyDown={(e) => e.key === "Enter" && addItem()}
          placeholder="+ افزودن مورد" className="flex-1 bg-transparent text-xs text-slate-300 placeholder:text-slate-600 outline-none py-1" />
        {newItem && <button onClick={addItem}><Ic name="plus" size={14} color={list.color} /></button>}
      </div>
    </GlassCard>
  );
}

function NoteListsBoard({ noteLists, setNoteLists }) {
  const [showNew, setShowNew] = useState(false);
  const createList = (title) => {
    const color = NOTE_COLORS[noteLists.length % NOTE_COLORS.length];
    setNoteLists((p) => [{ id: uid(), title, color, createdAt: Date.now(), items: [] }, ...p]);
  };
  const updateList = (updated) => setNoteLists((p) => p.map((l) => (l.id === updated.id ? updated : l)));
  const deleteList = (id) => setNoteLists((p) => p.filter((l) => l.id !== id));

  return (
    <div>
      <button onClick={() => setShowNew(true)} className="w-full flex items-center justify-center gap-2 rounded-xl py-3 mb-4 text-sm font-bold text-white" style={{ background: "linear-gradient(135deg,#C026D3,#DB2777)", boxShadow: "0 6px 20px rgba(192,38,211,.3)" }}>
        <Ic name="plus" size={16} /> لیست جدید
      </button>
      {noteLists.length === 0 && (
        <p className="text-xs text-slate-500 text-center py-8">هنوز لیستی نساختی — مثلاً «کتاب‌های می‌خوام بخونم» یا «خرید» بساز</p>
      )}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
        {noteLists.map((list) => <NoteListCard key={list.id} list={list} onUpdate={updateList} onDelete={deleteList} />)}
      </div>
      {showNew && <NewListModal onClose={() => setShowNew(false)} onCreate={createList} />}
    </div>
  );
}

function JournalFullView({ journal, setJournal }) {
  const [text, setText] = useState("");
  const addEntry = () => {
    if (!text.trim()) return;
    setJournal((prev) => [{ id: uid(), date: todayKey(), text: text.trim(), createdAt: Date.now() }, ...prev]);
    setText("");
  };
  const deleteEntry = (id) => setJournal((prev) => prev.filter((e) => e.id !== id));

  const byDate = {};
  for (const e of journal) (byDate[e.date] ||= []).push(e);
  const dates = Object.keys(byDate).sort().reverse();

  return (
    <div>
      <GlassCard className="p-4 mb-4">
        <textarea value={text} onChange={(e) => setText(e.target.value)} rows={3} placeholder="امروز چطور بود؟ چی یاد گرفتی؟ چه حسی داشتی؟..."
          className="w-full bg-white/[0.05] border border-white/10 rounded-xl px-3 py-2.5 text-sm text-slate-200 placeholder:text-slate-500 outline-none resize-none mb-2.5" />
        <button onClick={addEntry} disabled={!text.trim()} className="w-full rounded-xl py-2.5 text-sm font-bold text-white disabled:opacity-30" style={{ background: "linear-gradient(135deg,#C026D3,#DB2777)" }}>ثبت یادداشت</button>
      </GlassCard>
      {journal.length === 0 && <p className="text-xs text-slate-500 text-center py-8">هنوز یادداشتی ننوشتی</p>}
      {dates.map((d) => (
        <div key={d} className="mb-4">
          <p className="text-[11px] font-bold text-fuchsia-300 mb-2">{d}</p>
          <div className="space-y-2">
            {byDate[d].map((e) => (
              <GlassCard key={e.id} className="p-3.5">
                <div className="flex items-start justify-between gap-2">
                  <p className="text-xs text-slate-200 leading-relaxed whitespace-pre-wrap flex-1">{e.text}</p>
                  <button onClick={() => deleteEntry(e.id)} className="shrink-0 text-rose-400/70 hover:text-rose-400"><Ic name="trash" size={12} /></button>
                </div>
              </GlassCard>
            ))}
          </div>
        </div>
      ))}
    </div>
  );
}

function NotesHub({ noteLists, setNoteLists, journal, setJournal, lang }) {
  const [sub, setSub] = useState("lists");
  return (
    <div>
      <SubTabs
        options={[["lists", t("notes_lists", lang), "check-square"], ["journal", t("notes_journal", lang), "book"]]}
        value={sub} onChange={setSub}
      />
      <div className="mt-4">
        {sub === "lists" && <NoteListsBoard noteLists={noteLists} setNoteLists={setNoteLists} />}
        {sub === "journal" && <JournalFullView journal={journal} setJournal={setJournal} />}
      </div>
    </div>
  );
}

// ============ Journal / daily notes (dashboard mini widget) ============
function JournalCard({ journal, setJournal }) {
  const [text, setText] = useState("");
  const [expanded, setExpanded] = useState(false);

  const addEntry = () => {
    if (!text.trim()) return;
    const entry = { id: uid(), date: todayKey(), text: text.trim(), createdAt: Date.now() };
    setJournal((prev) => [entry, ...prev]);
    setText("");
  };
  const deleteEntry = (id) => setJournal((prev) => prev.filter((e) => e.id !== id));

  const visible = expanded ? journal : journal.slice(0, 3);

  return (
    <GlassCard className="p-4">
      <div className="flex items-center gap-2 mb-3">
        <Ic name="book" size={16} className="text-fuchsia-300" />
        <p className="text-sm font-bold text-slate-200">یادداشت روز</p>
      </div>
      <form className="mb-3" onSubmit={(e) => { e.preventDefault(); addEntry(); }}>
        <textarea value={text} onChange={(e) => setText(e.target.value)} rows={3} placeholder="امروز چطور بود؟ چی یاد گرفتی؟ چه حسی داشتی؟..."
          className="w-full bg-white/[0.05] border border-white/10 rounded-xl px-3 py-2.5 text-sm text-white placeholder:text-slate-500 outline-none resize-none focus:border-fuchsia-400/50 mb-2" />
        <button type="submit" disabled={!text.trim()} className="w-full rounded-xl py-2.5 text-sm font-bold text-white disabled:opacity-30 transition"
          style={{ background: "linear-gradient(135deg,#C026D3,#DB2777)" }}>
          ثبت یادداشت
        </button>
      </form>

      {journal.length === 0 ? (
        <p className="text-[11px] text-slate-600 text-center py-2">هنوز یادداشتی ننوشتی</p>
      ) : (
        <div className="space-y-2">
          {visible.map((e) => (
            <div key={e.id} className="rounded-lg bg-white/[0.03] border border-white/[0.06] px-3 py-2.5">
              <div className="flex items-start justify-between gap-2">
                <p className="text-xs text-slate-200 leading-relaxed whitespace-pre-wrap flex-1">{e.text}</p>
                <button onClick={() => deleteEntry(e.id)} className="shrink-0 text-rose-400/70 hover:text-rose-400"><Ic name="trash" size={12} /></button>
              </div>
              <p className="text-[10px] text-slate-500 mt-1.5">{e.date}</p>
            </div>
          ))}
          {journal.length > 3 && (
            <button onClick={() => setExpanded((v) => !v)} className="w-full text-[11px] text-fuchsia-300 text-center py-1">
              {expanded ? "نمایش کمتر" : `${journal.length - 3} یادداشت قدیمی‌تر دیگه`}
            </button>
          )}
        </div>
      )}
    </GlassCard>
  );
}

// ============ Google Calendar (ICS) + daily-plan import ============
// Read-only calendar events from a secret iCal (.ics) URL — no OAuth and no
// credentials needed. The URL and the last fetched events are cached in
// localStorage, so events keep showing offline. Google's ICS endpoint does
// not send CORS headers, so a direct browser fetch usually fails; in that
// case we retry through the user's own sync Worker (GET /ics?url=..., see
// index.js), and importing an .ics file always works as a fallback.
const GCAL_KEY = "lifeflow_gcal_v1";
function loadGcal() {
  try {
    const raw = storage.get(GCAL_KEY);
    return raw ? { icsUrl: "", events: [], lastSync: null, ...JSON.parse(raw) } : { icsUrl: "", events: [], lastSync: null };
  } catch (e) { return { icsUrl: "", events: [], lastSync: null }; }
}
function saveGcal(g) { try { storage.set(GCAL_KEY, JSON.stringify(g)); return true; } catch (e) { return false; } }

function dateKeyOf(d) {
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
}
function parseIcsDate(value) {
  // 20261219 | 20261219T073000 | 20261219T073000Z  (TZID wall time is taken as local)
  const m = String(value || "").trim().match(/^(\d{4})(\d{2})(\d{2})(?:T(\d{2})(\d{2})(\d{2})?(Z)?)?$/);
  if (!m) return null;
  const [, y, mo, d, h, mi, sec, z] = m;
  if (h === undefined) return { date: new Date(Number(y), Number(mo) - 1, Number(d)), allDay: true };
  if (z) return { date: new Date(Date.UTC(Number(y), Number(mo) - 1, Number(d), Number(h), Number(mi), Number(sec || 0))), allDay: false };
  return { date: new Date(Number(y), Number(mo) - 1, Number(d), Number(h), Number(mi), Number(sec || 0)), allDay: false };
}
function icsUnescape(v) {
  return String(v || "").replace(/\\n/gi, "\n").replace(/\\,/g, ",").replace(/\\;/g, ";").replace(/\\\\/g, "\\").trim();
}

function parseICS(text) {
  if (!text || !text.includes("BEGIN:VCALENDAR")) throw new Error("این فایل/آدرس تقویم معتبر (ICS) نیست.");
  const unfolded = text.replace(/\r\n[ \t]/g, "").replace(/\n[ \t]/g, "");
  const blocks = unfolded.split("BEGIN:VEVENT").slice(1).map((b) => b.split("END:VEVENT")[0]);
  const windowStart = new Date(); windowStart.setDate(windowStart.getDate() - 31);
  const windowEnd = new Date(); windowEnd.setDate(windowEnd.getDate() + 183);
  const events = [];
  const DAY_MS = 864e5;
  const BYDAY = { SU: 0, MO: 1, TU: 2, WE: 3, TH: 4, FR: 5, SA: 6 };

  for (const block of blocks) {
    const props = {};
    const exdates = new Set();
    for (const line of block.split(/\r?\n/)) {
      const idx = line.indexOf(":");
      if (idx < 0) continue;
      const name = line.slice(0, idx).split(";")[0].trim().toUpperCase();
      const value = line.slice(idx + 1).trim();
      if (name === "EXDATE") value.split(",").forEach((v) => { const p = parseIcsDate(v); if (p) exdates.add(p.date.toISOString()); });
      else if (!(name in props)) props[name] = value;
    }
    const start = parseIcsDate(props.DTSTART);
    if (!start) continue;
    const end = parseIcsDate(props.DTEND);
    const durationMs = end ? Math.max(0, end.date - start.date) : (start.allDay ? DAY_MS : 3600e3);
    const base = {
      title: icsUnescape(props.SUMMARY) || "(بدون عنوان)",
      location: icsUnescape(props.LOCATION),
      allDay: start.allDay,
      uid: props.UID || props.SUMMARY || String(start.date.getTime()),
    };
    const pushOccurrence = (occStart) => {
      if (occStart < windowStart || occStart > windowEnd) return;
      if (exdates.has(occStart.toISOString())) return;
      events.push({
        id: `${base.uid}_${occStart.toISOString()}`,
        title: base.title, location: base.location, allDay: base.allDay,
        start: occStart.toISOString(), end: new Date(occStart.getTime() + durationMs).toISOString(),
      });
    };

    if (!props.RRULE) { pushOccurrence(start.date); continue; }
    const rule = {};
    props.RRULE.split(";").forEach((part) => { const [k, v] = part.split("="); if (k) rule[k.trim().toUpperCase()] = (v || "").trim(); });
    const freq = rule.FREQ;
    const interval = Math.max(1, Number(rule.INTERVAL) || 1);
    const count = rule.COUNT ? Number(rule.COUNT) : Infinity;
    const until = rule.UNTIL ? parseIcsDate(rule.UNTIL)?.date : null;
    let produced = 0;
    const emit = (d) => { if (produced < count && (!until || d <= until)) { pushOccurrence(d); produced += 1; } };

    if (freq === "DAILY" || freq === "WEEKLY" || freq === "MONTHLY" || freq === "YEARLY") {
      let cursor = new Date(start.date);
      let guard = 0;
      while (cursor <= windowEnd && produced < count && guard < 600) {
        guard += 1;
        if (until && cursor > until) break;
        if (freq === "WEEKLY" && rule.BYDAY) {
          // emit each selected weekday of this week (week starts Sunday, matching DTSTART weeks closely enough)
          const weekStart = new Date(cursor); weekStart.setDate(weekStart.getDate() - weekStart.getDay());
          const days = rule.BYDAY.split(",").map((d) => BYDAY[d.trim().slice(-2)]).filter((d) => d !== undefined).sort((a, b) => a - b);
          for (const dow of days) {
            const occ = new Date(weekStart); occ.setDate(occ.getDate() + dow);
            occ.setHours(start.date.getHours(), start.date.getMinutes(), start.date.getSeconds());
            if (occ >= start.date) emit(occ);
          }
          cursor.setDate(cursor.getDate() + 7 * interval);
        } else {
          emit(new Date(cursor));
          if (freq === "DAILY") cursor.setDate(cursor.getDate() + interval);
          else if (freq === "WEEKLY") cursor.setDate(cursor.getDate() + 7 * interval);
          else if (freq === "MONTHLY") cursor.setMonth(cursor.getMonth() + interval);
          else cursor.setFullYear(cursor.getFullYear() + interval);
        }
      }
    } else {
      pushOccurrence(start.date);
    }
  }
  return events.sort((a, b) => a.start.localeCompare(b.start)).slice(0, 2000);
}

async function fetchIcsEvents(icsUrl) {
  const attempts = [icsUrl];
  const syncCfg = loadSyncConfig();
  if (syncCfg.url) attempts.push(`${syncCfg.url.replace(/\/$/, "")}/ics?url=${encodeURIComponent(icsUrl)}`);
  let lastErr = null;
  for (const url of attempts) {
    try {
      const res = await fetch(url);
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      const text = await res.text();
      return parseICS(text);
    } catch (e) { lastErr = e; }
  }
  throw new Error(
    "دریافت مستقیم تقویم ممکن نشد (گوگل برای آدرس ICS هدر CORS نمی‌فرسته). " +
    "یا آدرس Worker همگام‌سازی رو تو مدیریت بکاپ وارد کن تا از طریق اون گرفته بشه، " +
    "یا فایل .ics رو دانلود و همین‌جا وارد کن." + (lastErr ? ` (${lastErr.message})` : "")
  );
}

function eventsOnDay(events, dateObj) {
  const key = dateKeyOf(dateObj);
  return (events || []).filter((ev) => {
    const s = new Date(ev.start), e = new Date(ev.end);
    if (ev.allDay) return dateKeyOf(s) <= key && key < dateKeyOf(e);
    return dateKeyOf(s) === key;
  }).sort((a, b) => a.start.localeCompare(b.start));
}
function eventTimeLabel(ev) {
  if (ev.allDay) return "تمام روز";
  const s = new Date(ev.start), e = new Date(ev.end);
  const hm = (d) => `${String(d.getHours()).padStart(2, "0")}:${String(d.getMinutes()).padStart(2, "0")}`;
  return `${hm(s)}–${hm(e)}`;
}

// ---- Daily-plan JSON import (the format Muse generates) ----
// {
//   "version": 1,
//   "date": "2026-12-19",            // or "jalaliDate": "1405-09-28"
//   "tasks": [
//     { "title": "ریاضی: ۱۵ سؤال", "time": "08:00", "duration": 90,
//       "quad": "q1", "priority": 4, "daypart": "morning", "tag": "تیزهوشان", "desc": "..." },
//     { "title": "هوش", "time": "10:00", "duration": 60,
//       "progressType": "progressive", "progressUnit": "سؤال", "progressTarget": 40 }
//   ]
// }
// A bare task array is also accepted (date defaults to today). Imported tasks
// get planDate=<that day>, show in that day's plan/calendar, and ticking them
// persists like any other task.
function parseDailyPlan(input) {
  const data = typeof input === "string" ? JSON.parse(input) : input;
  const list = Array.isArray(data) ? data : data.tasks;
  if (!Array.isArray(list) || list.length === 0) throw new Error("JSON برنامه روزانه باید یه لیست «tasks» داشته باشه.");
  let planDate = null;
  if (!Array.isArray(data) && data.jalaliDate) {
    const [jy, jm, jd] = String(data.jalaliDate).split(/[-/]/).map(Number);
    if (!jy || !jm || !jd) throw new Error("jalaliDate باید مثل 1405-09-28 باشه.");
    planDate = dateKeyOf(Jalali.fromJalaliParts(jy, jm, jd));
  } else if (!Array.isArray(data) && data.date) {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(data.date)) throw new Error("date باید مثل 2026-12-19 باشه.");
    planDate = data.date;
  } else {
    planDate = dateKeyOf(new Date());
  }
  const daypartFor = (time) => {
    const h = time ? Number(time.split(":")[0]) : 8;
    return h < 12 ? "morning" : h < 17 ? "noon" : h < 21 ? "evening" : "night";
  };
  const tasks = list.filter((t) => t && typeof t.title === "string" && t.title.trim()).map((t) => ({
    id: uid(),
    title: t.title.trim(),
    desc: t.desc || "",
    quad: ["q1", "q2", "q3", "q4"].includes(t.quad) ? t.quad : "q2",
    priority: [1, 2, 3, 4].includes(t.priority) ? t.priority : 2,
    status: "todo",
    completedDate: null,
    daypart: ["morning", "noon", "evening", "night"].includes(t.daypart) ? t.daypart : daypartFor(t.time),
    tag: t.tag || "برنامه روزانه",
    time: /^\d{2}:\d{2}$/.test(t.time || "") ? t.time : null,
    duration: Math.max(5, Number(t.duration) || 45),
    recurrence: "none",
    reminder: !!t.reminder,
    subtasks: Array.isArray(t.subtasks) ? t.subtasks.map((s) => ({ id: uid(), title: String(s.title || s), done: false })) : [],
    progressType: t.progressType === "progressive" ? "progressive" : "binary",
    progressUnit: t.progressType === "progressive" ? (t.progressUnit || "واحد") : undefined,
    progressTarget: t.progressType === "progressive" ? Math.max(1, Number(t.progressTarget) || 1) : undefined,
    progressCurrent: t.progressType === "progressive" ? 0 : undefined,
    planDate,
  }));
  if (tasks.length === 0) throw new Error("هیچ تسک معتبری (با title) توی JSON نبود.");
  return { planDate, tasks };
}
function planFromHash() {
  try {
    const m = window.location.hash.match(/#plan=([A-Za-z0-9\-_+/=]+)/);
    if (!m) return null;
    const b64 = m[1].replace(/-/g, "+").replace(/_/g, "/");
    const json = decodeURIComponent(escape(window.atob(b64)));
    return parseDailyPlan(json);
  } catch (e) { return null; }
}

// ============ Pomodoro ============
// Timer with task assignment, session log and daily/weekly report — parity
// with the Obsidian build. Sessions persist inside the main data payload
// (savedData.pomodoro), so backup/restore and cloud sync carry them too.
const DEFAULT_POMODORO = {
  settings: { work: 25, shortBreak: 5, longBreak: 15, cyclesUntilLong: 4, autoStartNext: false, sound: true },
  sessions: [], // { id, type: 'work'|'short'|'long', taskId, startedAt, durationMin, completedAt, interrupted }
};
function pad2(n) { return String(n).padStart(2, "0"); }
function pomodoroStatsFor(sessions, days) {
  const keys = lastNDays(days).map((d) => d.key);
  const byDay = {};
  keys.forEach((k) => { byDay[k] = 0; });
  let todayCount = 0, todayMinutes = 0, totalMinutes = 0;
  const perTask = {};
  (sessions || []).forEach((sess) => {
    if (sess.type !== "work" || !sess.completedAt) return;
    const key = sess.completedAt.slice(0, 10);
    if (key in byDay) byDay[key] += 1;
    totalMinutes += sess.durationMin || 0;
    if (key === todayKey()) { todayCount += 1; todayMinutes += sess.durationMin || 0; }
    if (sess.taskId) perTask[sess.taskId] = (perTask[sess.taskId] || 0) + (sess.durationMin || 0);
  });
  return { byDay, keys, todayCount, todayMinutes, totalMinutes, perTask };
}

function PomodoroTimerView({ pomodoro, setPomodoro, tasks, onAddProgress, notifSettings, lang }) {
  const settings = { ...DEFAULT_POMODORO.settings, ...(pomodoro.settings || {}) };
  const [mode, setMode] = useState("work");
  const [secondsLeft, setSecondsLeft] = useState(settings.work * 60);
  const [running, setRunning] = useState(false);
  const [cycle, setCycle] = useState(0);
  const [taskId, setTaskId] = useState("");
  const [askProgress, setAskProgress] = useState(null);
  const [progressInput, setProgressInput] = useState("");
  const startedAtRef = useRef(null);
  const durations = { work: settings.work, short: settings.shortBreak, long: settings.longBreak };
  const activeTasks = tasks.filter((tk) => tk.status !== "done");
  // <select> values are strings while task ids are numbers — compare loosely.
  const activeTask = tasks.find((tk) => String(tk.id) === String(taskId));

  useEffect(() => {
    if (!running) return;
    if (secondsLeft <= 0) { finishSession(true); return; }
    const iv = setInterval(() => setSecondsLeft((sec) => sec - 1), 1000);
    return () => clearInterval(iv);
  }, [running, secondsLeft]);

  const logSession = (completed) => {
    const entry = {
      id: uid(),
      type: mode,
      taskId: mode === "work" ? (activeTask ? activeTask.id : null) : null,
      startedAt: startedAtRef.current,
      durationMin: durations[mode],
      completedAt: completed ? new Date().toISOString() : null,
      interrupted: !completed,
    };
    setPomodoro((p) => ({ ...p, sessions: [entry, ...(p.sessions || [])] }));
    return entry;
  };
  const finishSession = (completed) => {
    setRunning(false);
    const entry = logSession(completed);
    if (completed && typeof Notification !== "undefined" && Notification.permission === "granted" && (!notifSettings || notifSettings.pomodoroEnd !== false)) {
      try {
        new Notification(mode === "work" ? "⏰ پومودورو تمام شد" : "⏰ استراحت تمام شد",
          { body: mode === "work" ? "وقت استراحته" : "برگرد سر کار", icon: "./icon-192.png" });
      } catch (e) { /* ignore */ }
    }
    if (completed && mode === "work" && activeTask && activeTask.progressType === "progressive") {
      setAskProgress(entry);
    }
    if (completed && mode === "work") {
      const nextCycle = cycle + 1;
      setCycle(nextCycle);
      const nextMode = nextCycle % (settings.cyclesUntilLong || 4) === 0 ? "long" : "short";
      setMode(nextMode);
      setSecondsLeft(durations[nextMode] * 60);
    } else if (completed) {
      setMode("work");
      setSecondsLeft(durations.work * 60);
    } else {
      setSecondsLeft(durations[mode] * 60);
    }
  };
  const start = () => {
    if (typeof Notification !== "undefined" && Notification.permission === "default") {
      Notification.requestPermission().catch(() => {});
    }
    startedAtRef.current = new Date().toISOString();
    setRunning(true);
  };
  const pause = () => setRunning(false);
  const reset = () => { setRunning(false); setSecondsLeft(durations[mode] * 60); };
  const skip = () => {
    if (running || secondsLeft < durations[mode] * 60) logSession(false);
    const next = mode === "work" ? "short" : "work";
    setMode(next);
    setSecondsLeft(durations[next] * 60);
    setRunning(false);
  };
  const switchMode = (m) => { setRunning(false); setMode(m); setSecondsLeft(durations[m] * 60); };
  const submitProgress = () => {
    const n = Number(progressInput);
    if (askProgress && askProgress.taskId && n > 0) onAddProgress(askProgress.taskId, n);
    setAskProgress(null);
    setProgressInput("");
  };
  const updateSetting = (key, value) => {
    const next = Math.max(1, Number(value) || 1);
    setPomodoro((p) => ({ ...p, settings: { ...DEFAULT_POMODORO.settings, ...(p.settings || {}), [key]: next } }));
    if (!running) {
      const nextDurations = { work: settings.work, short: settings.shortBreak, long: settings.longBreak, [key === "work" ? "work" : key === "shortBreak" ? "short" : "long"]: next };
      setSecondsLeft(nextDurations[mode] * 60);
    }
  };

  const total = durations[mode] * 60;
  const pct = total ? Math.round(((total - secondsLeft) / total) * 100) : 0;
  const modeColor = mode === "work" ? "#DB2777" : mode === "short" ? "#22D3EE" : "#C026D3";
  const r = 84, circumference = 2 * Math.PI * r;

  return (
    <div className="space-y-4">
      <div className="flex gap-2">
        {[["work", t("pomodoro_work", lang)], ["short", t("pomodoro_short_break", lang)], ["long", t("pomodoro_long_break", lang)]].map(([m, label]) => (
          <Chip key={m} active={mode === m} color={m === "work" ? "#DB2777" : m === "short" ? "#22D3EE" : "#C026D3"} onClick={() => switchMode(m)}>{label}</Chip>
        ))}
      </div>
      <GlassCard className="p-6 flex flex-col items-center">
        <svg width="200" height="200" viewBox="0 0 200 200">
          <circle cx="100" cy="100" r={r} fill="none" stroke="rgba(255,255,255,.08)" strokeWidth="12" />
          <circle cx="100" cy="100" r={r} fill="none" stroke={modeColor} strokeWidth="12" strokeLinecap="round"
            strokeDasharray={circumference} strokeDashoffset={circumference * (1 - pct / 100)}
            transform="rotate(-90 100 100)"
            style={{ filter: `drop-shadow(0 0 8px ${modeColor}88)`, transition: "stroke-dashoffset .3s linear" }} />
          <text x="100" y="94" textAnchor="middle" fontSize="34" fontWeight="800" fill="#fff">
            {pad2(Math.floor(secondsLeft / 60))}:{pad2(secondsLeft % 60)}
          </text>
          <text x="100" y="118" textAnchor="middle" fontSize="11" fill="var(--lf-muted)">دور {cycle + 1}</text>
        </svg>
        <div className="w-full mt-4">
          <p className="text-slate-400 text-xs mb-1.5">{t("pomodoro_assign_task", lang)}</p>
          <select value={taskId} onChange={(e) => setTaskId(e.target.value)} disabled={running}
            className="w-full bg-white/[0.05] border border-white/10 rounded-xl px-3 py-2.5 text-white text-sm outline-none disabled:opacity-50">
            <option value="" className="bg-[#120814]">{t("pomodoro_no_task", lang)}</option>
            {activeTasks.map((tk) => (
              <option key={tk.id} value={tk.id} className="bg-[#120814]">
                {tk.title}{tk.progressType === "progressive" ? ` (${tk.progressCurrent || 0}/${tk.progressTarget} ${tk.progressUnit})` : ""}
              </option>
            ))}
          </select>
        </div>
        <div className="flex gap-2 w-full mt-4">
          {!running ? (
            <button onClick={start} className="flex-1 rounded-xl py-3 font-bold text-sm text-white"
              style={{ background: `linear-gradient(135deg,${modeColor},#C026D3)` }}>{t("pomodoro_start", lang)}</button>
          ) : (
            <button onClick={pause} className="flex-1 rounded-xl py-3 font-bold text-sm bg-white/[0.08] text-white">{t("pomodoro_pause", lang)}</button>
          )}
          <button onClick={reset} title={t("pomodoro_reset", lang)} className="px-4 rounded-xl bg-white/[0.05] border border-white/10 text-slate-300">
            <Ic name="repeat" size={16} />
          </button>
          <button onClick={skip} className="px-4 rounded-xl bg-white/[0.05] border border-white/10 text-slate-300 text-xs font-medium">{t("pomodoro_skip", lang)}</button>
        </div>
      </GlassCard>

      {askProgress && (
        <GlassCard className="p-4">
          <p className="text-sm text-slate-200 mb-2">این پومودورو چقدر رو «{activeTask?.title}» پیشرفت کردی؟</p>
          <form className="flex gap-2" onSubmit={(e) => { e.preventDefault(); submitProgress(); }}>
            <input autoFocus type="number" min="0" value={progressInput} onChange={(e) => setProgressInput(e.target.value)}
              placeholder={`تعداد ${activeTask?.progressUnit || ""}`}
              className="flex-1 bg-white/[0.05] border border-white/10 rounded-xl px-4 py-2.5 text-white text-sm outline-none" />
            <button type="submit" className="px-5 rounded-xl bg-gradient-to-l from-[#22D3EE] to-[#C026D3] text-white text-sm font-bold">ثبت</button>
            <button type="button" onClick={() => setAskProgress(null)} className="px-4 rounded-xl bg-white/[0.05] border border-white/10 text-slate-400 text-sm">رد شدن</button>
          </form>
        </GlassCard>
      )}

      <GlassCard className="p-4">
        <p className="text-xs font-bold text-slate-300 mb-3">{t("pomodoro_settings", lang)}</p>
        <div className="grid grid-cols-3 gap-2">
          {[["work", "کار (د)"], ["shortBreak", "استراحت کوتاه"], ["longBreak", "استراحت بلند"]].map(([key, label]) => (
            <div key={key}>
              <p className="text-[10px] text-slate-500 mb-1">{label}</p>
              <input type="number" min="1" value={settings[key]} disabled={running}
                onChange={(e) => updateSetting(key, e.target.value)}
                className="w-full bg-white/[0.05] border border-white/10 rounded-lg px-2 py-1.5 text-white text-sm outline-none disabled:opacity-50" />
            </div>
          ))}
        </div>
      </GlassCard>
    </div>
  );
}

function PomodoroReportView({ pomodoro, tasks }) {
  const sessions = pomodoro.sessions || [];
  const stats = pomodoroStatsFor(sessions, 7);
  const chartData = stats.keys.map((k, i) => ({ day: lastNDays(7)[i].label, count: stats.byDay[k] }));
  const perTaskRows = Object.entries(stats.perTask).map(([tid, minutes]) => ({
    name: tasks.find((tk) => String(tk.id) === String(tid))?.title || "بدون تسک",
    minutes,
  })).sort((a, b) => b.minutes - a.minutes).slice(0, 8);
  return (
    <div className="space-y-4">
      <div className="flex gap-3">
        <StatPill icon="clock" label="پومودوروی امروز" value={stats.todayCount} color="#DB2777" />
        <StatPill icon="flame" label="دقیقه‌ی امروز" value={stats.todayMinutes} color="#22D3EE" />
      </div>
      <GlassCard className="p-4">
        <p className="text-xs font-bold text-slate-300 mb-2">پومودوروی انجام‌شده — ۷ روز اخیر</p>
        <SimpleBarChart data={chartData} xKey="day" yKey="count" color="#DB2777" height={140} />
      </GlassCard>
      <GlassCard className="p-4">
        <p className="text-xs font-bold text-slate-300 mb-3">زمان صرف‌شده به تفکیک تسک</p>
        {perTaskRows.length === 0 && <p className="text-[11px] text-slate-600">هنوز پومودورویی با تسک ثبت نشده</p>}
        <div className="space-y-2.5">
          {perTaskRows.map((row, i) => (
            <div key={i} className="flex justify-between text-xs text-slate-300">
              <span className="truncate flex-1">{row.name}</span>
              <span className="text-fuchsia-300 font-bold shrink-0 mr-2">{row.minutes} د</span>
            </div>
          ))}
        </div>
      </GlassCard>
      <p className="text-[11px] text-slate-500 text-center">
        مجموع کل: {stats.totalMinutes} دقیقه در {sessions.filter((sess) => sess.type === "work" && sess.completedAt).length} پومودوروی کامل‌شده
      </p>
    </div>
  );
}

function PomodoroHub({ pomodoro, setPomodoro, tasks, onAddProgress, lang, notifSettings }) {
  const [sub, setSub] = useState("timer");
  return (
    <div className="space-y-4">
      <SubTabs value={sub} onChange={setSub} options={[["timer", t("pomodoro_timer", lang), "clock"], ["report", t("pomodoro_report", lang), "trending-up"]]} />
      {sub === "timer" && <PomodoroTimerView pomodoro={pomodoro} setPomodoro={setPomodoro} tasks={tasks} onAddProgress={onAddProgress} lang={lang} notifSettings={notifSettings} />}
      {sub === "report" && <PomodoroReportView pomodoro={pomodoro} tasks={tasks} />}
    </div>
  );
}

// ============ Jalali calendar: day / week / month / year ============
// Day planner with drag-to-move and drag-to-resize blocks (pointer events, so
// touch works too); unscheduled tasks drag in from the tray on desktop, or
// open the edit modal on tap. Week/month/year aggregate due tasks per day.
const CAL_HOURS = Array.from({ length: 36 }, (_, i) => 6 * 60 + i * 30); // 06:00–23:30, half-hour rows
const WEEKDAY_SHORT_ORDER = ["ش", "ی", "د", "س", "چ", "پ", "ج"]; // Saturday-first
function minutesToHHMM(mins) { return `${pad2(Math.floor(mins / 60))}:${pad2(mins % 60)}`; }
function timeToMinutes(hhmm) {
  const [h, m] = (hhmm || "00:00").split(":").map(Number);
  return h * 60 + m;
}

function CalendarHeader({ view, cursor, onPrev, onNext, onToday, onView }) {
  let title = "";
  if (view === "day") title = Jalali.formatJalali(cursor);
  else if (view === "week") {
    const start = Jalali.jalaliStartOfWeek(cursor), end = Jalali.addDays(start, 6);
    title = `${Jalali.formatJalali(start, { weekday: false, year: false })} تا ${Jalali.formatJalali(end, { weekday: false })}`;
  } else if (view === "month") {
    const { jy, jm } = Jalali.toJalaliParts(cursor);
    title = `${JALALI_MONTHS_FA[jm - 1]} ${jy}`;
  } else if (view === "year") {
    title = `سال ${Jalali.toJalaliParts(cursor).jy}`;
  }
  return (
    <GlassCard className="p-3 flex items-center justify-between flex-wrap gap-2">
      <div className="flex items-center gap-1.5">
        <button onClick={onPrev} className="w-8 h-8 rounded-lg bg-white/[0.06] flex items-center justify-center"><Ic name="chevron-right" size={15} /></button>
        <button onClick={onToday} className="px-3 h-8 rounded-lg bg-white/[0.06] text-xs text-slate-300 font-medium">امروز</button>
        <button onClick={onNext} className="w-8 h-8 rounded-lg bg-white/[0.06] flex items-center justify-center"><Ic name="chevron-left" size={15} /></button>
      </div>
      <p className="text-sm font-bold text-slate-100">{title}</p>
      <div className="flex bg-white/[0.05] border border-white/10 rounded-xl p-0.5">
        {[["day", "روز"], ["week", "هفته"], ["month", "ماه"], ["year", "سال"]].map(([v, l]) => (
          <button key={v} onClick={() => onView(v)}
            className={`px-2.5 py-1.5 rounded-lg text-[11px] font-medium ${view === v ? "bg-white/10 text-white" : "text-slate-400"}`}>{l}</button>
        ))}
      </div>
    </GlassCard>
  );
}

function DayPlannerView({ cursor, tasks, onSchedule, onEdit, gcalEvents }) {
  const dayTasks = tasks.filter((tsk) => isTaskDueOn(tsk, cursor));
  const unscheduled = dayTasks.filter((tsk) => !tsk.time);
  const scheduled = dayTasks.filter((tsk) => tsk.time);
  const rowH = 26;
  const topFor = (hhmm) => ((timeToMinutes(hhmm) - 360) / 30) * rowH;
  const [dragId, setDragId] = useState(null);
  const [livePreview, setLivePreview] = useState({});
  const draggedRef = useRef(false);

  const dropAt = (mins) => {
    if (dragId == null) return;
    const tsk = tasks.find((x) => String(x.id) === String(dragId));
    if (!tsk) return;
    onSchedule(tsk.id, minutesToHHMM(Math.max(360, Math.min(1410, mins))), tsk.duration || 45);
    setDragId(null);
  };
  // Pointer-based move/resize: works with mouse and touch. A real drag
  // suppresses the click-to-edit that follows it.
  const startDrag = (e, tsk, mode) => {
    if (e.button !== undefined && e.button !== 0) return;
    e.preventDefault();
    e.stopPropagation();
    const startY = e.clientY;
    const startMins = timeToMinutes(tsk.time);
    const startDuration = tsk.duration || 45;
    draggedRef.current = false;
    const onMove = (ev) => {
      const deltaMin = Math.round(((ev.clientY - startY) / rowH) * 30 / 5) * 5;
      if (Math.abs(ev.clientY - startY) > 4) draggedRef.current = true;
      if (mode === "move") {
        const newMins = Math.max(360, Math.min(1410, startMins + deltaMin));
        setLivePreview((p) => ({ ...p, [tsk.id]: { time: minutesToHHMM(newMins), duration: startDuration } }));
      } else {
        const newDuration = Math.max(5, startDuration + deltaMin);
        setLivePreview((p) => ({ ...p, [tsk.id]: { time: tsk.time, duration: newDuration } }));
      }
    };
    const onUp = () => {
      window.removeEventListener("pointermove", onMove);
      window.removeEventListener("pointerup", onUp);
      setLivePreview((p) => {
        const preview = p[tsk.id];
        if (preview && draggedRef.current) onSchedule(tsk.id, preview.time, preview.duration);
        const { [tsk.id]: _drop, ...rest } = p;
        return rest;
      });
    };
    window.addEventListener("pointermove", onMove);
    window.addEventListener("pointerup", onUp);
  };

  return (
    <div className="space-y-3">
      <GcalEventList events={eventsOnDay(gcalEvents, cursor)} title="رویدادهای تقویم گوگل" />
      {unscheduled.length > 0 && (
        <GlassCard className="p-3">
          <p className="text-[11px] text-slate-400 mb-2">تسک‌های برنامه‌ریزی‌نشده — بکش و روی ساعت موردنظر رها کن (یا روش بزن و ساعت بده)</p>
          <div className="flex flex-wrap gap-1.5">
            {unscheduled.map((tsk) => {
              const q = QUADRANTS.find((x) => x.id === tsk.quad) || QUADRANTS[1];
              return (
                <div key={tsk.id} draggable data-no-swipe="1"
                  onDragStart={() => setDragId(tsk.id)}
                  onDragEnd={() => setDragId(null)}
                  onClick={() => onEdit(tsk)}
                  className="cursor-grab active:cursor-grabbing px-2.5 py-1.5 rounded-lg text-[11px] border"
                  style={{ borderColor: `${q.color}55`, background: `${q.color}18`, color: q.color }}>
                  {tsk.title}
                </div>
              );
            })}
          </div>
        </GlassCard>
      )}
      <GlassCard className="p-3">
        <p className="text-[10px] text-slate-500 mb-2">وسط بلوک رو بکش برای جابه‌جایی؛ لبه‌ی پایینش رو بکش برای تغییر مدت — هر مقداری، حتی بیشتر از یک ساعت</p>
        <div className="relative" style={{ height: CAL_HOURS.length * rowH }} onDragOver={(e) => e.preventDefault()}>
          {CAL_HOURS.map((mins) => (
            <div key={mins} onDragOver={(e) => e.preventDefault()} onDrop={() => dropAt(mins)}
              className="absolute left-0 right-0 flex items-start gap-2"
              style={{ top: topFor(minutesToHHMM(mins)), height: rowH }}>
              {mins % 60 === 0 && <span className="text-[10px] text-slate-500 w-9 shrink-0">{pad2(mins / 60)}:۰۰</span>}
              <div className="flex-1 border-t border-white/[0.04]" style={{ marginRight: mins % 60 === 0 ? 0 : 44 }} />
            </div>
          ))}
          {scheduled.map((tsk) => {
            const q = QUADRANTS.find((x) => x.id === tsk.quad) || QUADRANTS[1];
            const preview = livePreview[tsk.id];
            const liveTime = preview ? preview.time : tsk.time;
            const liveDur = preview ? preview.duration : (tsk.duration || 45);
            const h = Math.max((liveDur / 30) * rowH, rowH * 0.7);
            return (
              <div key={tsk.id} data-no-swipe="1"
                onPointerDown={(e) => startDrag(e, tsk, "move")}
                onClick={() => { if (!draggedRef.current) onEdit(tsk); }}
                className="absolute right-1 rounded-lg px-2 py-1 overflow-hidden cursor-grab active:cursor-grabbing select-none"
                style={{ top: topFor(liveTime), height: h, left: 46, background: `${q.color}22`, borderRight: `3px solid ${q.color}`, opacity: tsk.status === "done" ? 0.5 : 1, touchAction: "none" }}>
                <p className={`text-[10px] font-medium truncate ${tsk.status === "done" ? "line-through" : ""}`} style={{ color: q.color }}>{tsk.title}</p>
                <p className="text-[9px] text-slate-400">
                  {liveTime} · {liveDur}د{liveDur > 60 ? ` (${Math.floor(liveDur / 60)}ساعت${liveDur % 60 ? ` ${liveDur % 60}د` : ""})` : ""}
                </p>
                <div onPointerDown={(e) => startDrag(e, tsk, "resize")}
                  className="absolute left-0 right-0 bottom-0 h-2.5 cursor-ns-resize flex items-center justify-center"
                  style={{ touchAction: "none" }}>
                  <div className="w-6 h-0.5 rounded-full bg-white/40" />
                </div>
              </div>
            );
          })}
        </div>
      </GlassCard>
    </div>
  );
}

function WeekView({ cursor, tasks, onJumpDay, gcalEvents }) {
  const start = Jalali.jalaliStartOfWeek(cursor);
  const days = Array.from({ length: 7 }, (_, i) => Jalali.addDays(start, i));
  return (
    <div className="grid grid-cols-7 gap-1.5">
      {days.map((d, i) => {
        const due = tasks.filter((tsk) => isTaskDueOn(tsk, d));
        const done = due.filter((tsk) => tsk.status === "done").length;
        const isToday = Jalali.isSameJalaliDay(d, new Date());
        return (
          <button key={d.toISOString()} onClick={() => onJumpDay(d)} className="text-right">
            <GlassCard className="p-2 h-24 flex flex-col">
              <p className="text-[10px] text-slate-500">{WEEKDAY_SHORT_ORDER[i]}</p>
              <p className="text-sm font-bold" style={{ color: isToday ? "var(--lf-t1)" : "#e2e8f0" }}>{Jalali.toJalaliParts(d).jd}</p>
              <div className="mt-auto flex flex-wrap gap-0.5">
                {due.slice(0, 6).map((tsk) => (
                  <span key={tsk.id} className="w-1.5 h-1.5 rounded-full"
                    style={{ background: QUADRANTS.find((q) => q.id === tsk.quad)?.color, opacity: tsk.status === "done" ? 0.35 : 1 }} />
                ))}
              </div>
              {due.length > 0 && <p className="text-[9px] text-slate-500 mt-1">{done}/{due.length}</p>}
              {eventsOnDay(gcalEvents, d).length > 0 && <p className="text-[9px] text-cyan-300 mt-0.5">{eventsOnDay(gcalEvents, d).length} رویداد</p>}
            </GlassCard>
          </button>
        );
      })}
    </div>
  );
}

function MonthView({ cursor, tasks, onJumpDay, gcalEvents }) {
  const grid = Jalali.jalaliMonthGrid(cursor);
  const { jm: curJm } = Jalali.toJalaliParts(cursor);
  return (
    <div>
      <div className="grid grid-cols-7 gap-1 mb-1.5">
        {WEEKDAY_SHORT_ORDER.map((w) => <p key={w} className="text-center text-[10px] text-slate-500">{w}</p>)}
      </div>
      <div className="grid grid-cols-7 gap-1">
        {grid.map((d) => {
          const { jm, jd } = Jalali.toJalaliParts(d);
          const inMonth = jm === curJm;
          const due = tasks.filter((tsk) => isTaskDueOn(tsk, d));
          const isToday = Jalali.isSameJalaliDay(d, new Date());
          return (
            <button key={d.toISOString()} onClick={() => onJumpDay(d)}
              className="aspect-square rounded-lg flex flex-col items-center justify-center gap-0.5 border"
              style={{ opacity: inMonth ? 1 : 0.3, borderColor: isToday ? "#C026D3" : "rgba(255,255,255,.06)", background: isToday ? "rgba(192,38,211,.12)" : "rgba(255,255,255,.02)" }}>
              <span className="text-[11px]" style={{ color: isToday ? "var(--lf-t1)" : "var(--lf-soft)" }}>{jd}</span>
              <span className="flex gap-0.5">
                {due.length > 0 && <span className="w-1 h-1 rounded-full bg-fuchsia-400" />}
                {eventsOnDay(gcalEvents, d).length > 0 && <span className="w-1 h-1 rounded-full bg-cyan-300" />}
              </span>
            </button>
          );
        })}
      </div>
    </div>
  );
}

function YearView({ cursor, tasks, onJumpMonth }) {
  const { jy } = Jalali.toJalaliParts(cursor);
  return (
    <div className="grid grid-cols-2 sm:grid-cols-3 gap-3">
      {JALALI_MONTHS_FA.map((name, i) => {
        const monthStart = Jalali.fromJalaliParts(jy, i + 1, 1);
        const len = Jalali.jalaliMonthLength(jy, i + 1);
        let doneCount = 0, dueCount = 0;
        for (let d = 1; d <= len; d++) {
          const dt = Jalali.fromJalaliParts(jy, i + 1, d);
          const due = tasks.filter((tsk) => isTaskDueOn(tsk, dt));
          dueCount += due.length;
          doneCount += due.filter((tsk) => tsk.status === "done").length;
        }
        const pct = dueCount ? Math.round((doneCount / dueCount) * 100) : 0;
        return (
          <button key={i} onClick={() => onJumpMonth(monthStart)} className="text-right">
            <GlassCard className="p-3">
              <p className="text-sm font-bold text-slate-100 mb-1.5">{name}</p>
              <div className="h-1.5 rounded-full bg-white/[0.08] overflow-hidden mb-1">
                <div className="h-full rounded-full" style={{ width: `${pct}%`, background: "linear-gradient(90deg,#C026D3,#22D3EE)" }} />
              </div>
              <p className="text-[10px] text-slate-500">{doneCount}/{dueCount} انجام‌شده</p>
            </GlassCard>
          </button>
        );
      })}
    </div>
  );
}

function CalendarViews({ tasks, onSchedule, onEdit, gcalEvents }) {
  const [view, setView] = useState("day");
  const [cursor, setCursor] = useState(() => new Date());
  const step = (dir) => {
    if (view === "day") setCursor((c) => Jalali.addDays(c, dir));
    else if (view === "week") setCursor((c) => Jalali.addDays(c, dir * 7));
    else if (view === "month") setCursor((c) => Jalali.jalaliAddMonths(c, dir));
    else setCursor((c) => Jalali.jalaliAddMonths(c, dir * 12));
  };
  const jumpDay = (d) => { setCursor(d); setView("day"); };
  const jumpMonth = (d) => { setCursor(d); setView("month"); };
  return (
    <div className="space-y-3">
      <CalendarHeader view={view} cursor={cursor} onPrev={() => step(-1)} onNext={() => step(1)}
        onToday={() => setCursor(new Date())} onView={setView} />
      {view === "day" && <DayPlannerView cursor={cursor} tasks={tasks} onSchedule={onSchedule} onEdit={onEdit} gcalEvents={gcalEvents} />}
      {view === "week" && <WeekView cursor={cursor} tasks={tasks} onJumpDay={jumpDay} gcalEvents={gcalEvents} />}
      {view === "month" && <MonthView cursor={cursor} tasks={tasks} onJumpDay={jumpDay} gcalEvents={gcalEvents} />}
      {view === "year" && <YearView cursor={cursor} tasks={tasks} onJumpMonth={jumpMonth} />}
    </div>
  );
}

// ============ AI assistant chat (bring your own key) ============
// Muse does not issue a personal API key for third-party apps, so this uses
// the user's own key (Settings → دستیار هوش مصنوعی), stored only in this
// browser. Works with Anthropic/OpenAI/xAI/Kimi or any OpenAI-compatible
// endpoint + model the user configures.
const AI_CHAT_KEY = "lifeflow_ai_chat_v1";
function AiChatModal({ onClose, onOpenSettings }) {
  const [cfg] = useState(() => loadAiConfig());
  const [messages, setMessages] = useState(() => {
    try { return JSON.parse(storage.get(AI_CHAT_KEY) || "[]"); } catch (e) { return []; }
  });
  const [input, setInput] = useState("");
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState("");
  const hasKey = !!cfg.apiKey;
  const persist = (msgs) => { try { storage.set(AI_CHAT_KEY, JSON.stringify(msgs.slice(-50))); } catch (e) { /* ignore */ } };
  const send = async () => {
    const text = input.trim();
    if (!text || busy) return;
    const next = [...messages, { role: "user", content: text }];
    setMessages(next); persist(next); setInput(""); setBusy(true); setErr("");
    try {
      const reply = await callAiChat(cfg, [
        { role: "system", content: "تو دستیار شخصی کاربر در اپ مدیریت زندگی «زندگی‌آرام» هستی. فارسی، کوتاه، صمیمی و کاربردی جواب بده." },
        ...next,
      ]);
      const withReply = [...next, { role: "assistant", content: reply || "چیزی برنگشت، دوباره امتحان کن." }];
      setMessages(withReply); persist(withReply);
    } catch (e) {
      setErr(e.message || "خطای نامشخص");
    }
    setBusy(false);
  };
  return (
    <ModalShell title="دستیار هوش مصنوعی" onClose={onClose}
      footer={hasKey ? (
        <form className="flex gap-2" onSubmit={(e) => { e.preventDefault(); send(); }}>
          <input autoFocus value={input} onChange={(e) => setInput(e.target.value)} placeholder="یه سؤال بپرس..."
            className="flex-1 bg-white/[0.05] border border-white/10 rounded-xl px-4 py-2.5 text-white text-sm outline-none placeholder:text-slate-500" />
          <button type="submit" disabled={busy || !input.trim()}
            className="px-5 rounded-xl bg-gradient-to-l from-[#C026D3] to-[#DB2777] text-white text-sm font-bold disabled:opacity-40">
            {busy ? "..." : "بفرست"}
          </button>
        </form>
      ) : null}>
      {!hasKey && (
        <div className="text-xs text-slate-400 leading-6">
          <p className="mb-2">برای گفتگو با دستیار، اول کلید API خودت رو تو تنظیمات وارد کن. Muse کلید API شخصی برای اپ‌های دیگه نمی‌ده؛ اینجا می‌تونی کلید خودت از Anthropic، OpenAI یا هر سرویس سازگار با OpenAI رو بذاری — فقط تو همین مرورگر ذخیره می‌شه.</p>
          <button onClick={() => { onClose(); onOpenSettings(); }} className="text-fuchsia-300 font-medium">برو به تنظیمات ←</button>
        </div>
      )}
      {hasKey && (
        <div className="space-y-2.5 max-h-[55vh] overflow-y-auto">
          {messages.length === 0 && <p className="text-xs text-slate-500 text-center py-4">سلام! درباره برنامه‌ریزی، درس یا هر چیزی بپرس.</p>}
          {messages.map((m, i) => (
            <div key={i} className={`rounded-xl px-3.5 py-2.5 text-xs leading-6 whitespace-pre-line ${m.role === "user" ? "bg-fuchsia-500/15 border border-fuchsia-400/20 text-slate-100 mr-8" : "bg-white/[0.04] border border-white/[0.07] text-slate-200 ml-8"}`}>
              {m.content}
            </div>
          ))}
          {busy && <p className="text-[11px] text-slate-500">در حال فکر کردن...</p>}
          {err && <p className="text-xs text-rose-400">{err}</p>}
          {messages.length > 0 && (
            <button onClick={() => { setMessages([]); persist([]); }} className="text-[10px] text-slate-600 hover:text-rose-400">پاک کردن گفتگو</button>
          )}
        </div>
      )}
    </ModalShell>
  );
}

// ============ Google Calendar settings section ============
function GcalSettingsSection({ gcal, setGcal }) {
  const [url, setUrl] = useState(gcal.icsUrl || "");
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState("");
  const [err, setErr] = useState("");
  const applyEvents = (events, source) => {
    const next = { icsUrl: url.trim(), events, lastSync: new Date().toISOString(), source };
    setGcal(next); saveGcal(next);
    setMsg(`${events.length} رویداد گرفته شد و ذخیره شد (آفلاین هم نشون داده می‌شن).`);
  };
  const fetchNow = async () => {
    if (!url.trim()) return;
    setBusy(true); setErr(""); setMsg("");
    try { applyEvents(await fetchIcsEvents(url.trim()), "url"); }
    catch (e) { setErr(e.message); }
    setBusy(false);
  };
  const importFile = async (file) => {
    if (!file) return;
    setBusy(true); setErr(""); setMsg("");
    try { applyEvents(parseICS(await file.text()), "file"); }
    catch (e) { setErr(e.message || "فایل خوانده نشد."); }
    setBusy(false);
  };
  return (
    <div className="mb-5">
      <p className="text-xs font-bold text-slate-300 mb-2">تقویم گوگل (ICS)</p>
      <p className="text-[11px] text-slate-500 mb-3 leading-5">
        آدرس مخفی iCal تقویمت رو بذار تا رویدادها تو تقویم و برنامه امروز دیده بشن (فقط خواندنی، بدون ورود به حساب).
        مسیر گرفتنش: Google Calendar ← چرخ‌دنده ← Settings ← انتخاب تقویم ← Integrate calendar ← Secret address in iCal format.
      </p>
      <input type="url" dir="ltr" value={url} onChange={(e) => setUrl(e.target.value)}
        placeholder="https://calendar.google.com/calendar/ical/.../basic.ics"
        className="w-full bg-white/[0.05] border border-white/10 rounded-lg px-3 py-2.5 text-white text-[11px] outline-none mb-2" />
      <div className="flex gap-2 mb-2">
        <button type="button" disabled={busy || !url.trim()} onClick={fetchNow}
          className="flex-1 rounded-xl py-2.5 text-xs font-bold text-white disabled:opacity-40" style={{ background: "linear-gradient(135deg,#22D3EE,#C026D3)" }}>
          {busy ? "در حال دریافت..." : "دریافت رویدادها"}
        </button>
        <label className="flex-1 rounded-xl py-2.5 text-xs font-medium text-slate-300 bg-white/[0.05] border border-white/10 text-center cursor-pointer">
          وارد کردن فایل .ics
          <input type="file" accept=".ics,text/calendar" className="hidden" onChange={(e) => importFile(e.target.files[0])} />
        </label>
      </div>
      {gcal.lastSync && (
        <p className="text-[10px] text-slate-500 mb-1">
          آخرین همگام‌سازی: {formatBackupDate(gcal.lastSync)} · {gcal.events.length} رویداد
          <button type="button" onClick={() => { const next = { icsUrl: "", events: [], lastSync: null }; setGcal(next); saveGcal(next); setUrl(""); setMsg(""); }}
            className="text-rose-400/80 hover:text-rose-400 mr-2">قطع اتصال</button>
        </p>
      )}
      {msg && <p className="text-[11px] text-emerald-400 leading-5">{msg}</p>}
      {err && <p className="text-[11px] text-rose-400 leading-5">{err}</p>}
    </div>
  );
}

// ============ Daily-plan JSON import section (inside Backup manager) ============
function DailyPlanImportSection({ onImportPlan }) {
  const [text, setText] = useState("");
  const [msg, setMsg] = useState("");
  const [err, setErr] = useState("");
  const doImport = (input) => {
    setErr(""); setMsg("");
    try {
      const plan = parseDailyPlan(input);
      const added = onImportPlan(plan);
      setMsg(added > 0
        ? `${added} تسک برای ${plan.planDate} اضافه شد — تو برنامه اون روز و تقویم می‌بینیشون و تیک‌زدنشون ذخیره می‌شه.`
        : "همه‌ی این تسک‌ها قبلاً برای اون روز اضافه شده بودن.");
      setText("");
    } catch (e) { setErr(e.message || "JSON معتبر نیست."); }
  };
  return (
    <div className="mb-5 bg-white/[0.03] border border-white/10 rounded-2xl p-4">
      <p className="text-xs font-bold text-cyan-300 flex items-center gap-1.5 mb-2"><Ic name="calendar" size={14} /> وارد کردن برنامه روزانه (JSON)</p>
      <p className="text-[11px] text-slate-400 mb-3 leading-5">
        برنامه‌ای که Muse برات می‌سازه رو اینجا پیست کن (یا فایلش رو انتخاب کن). قالبش تو README هست؛
        خلاصه‌اش: <span dir="ltr" className="text-slate-300">{`{"jalaliDate":"1405-09-28","tasks":[{"title":"ریاضی","time":"08:00","duration":90}]}`}</span>
      </p>
      <textarea value={text} onChange={(e) => setText(e.target.value)} rows={4} dir="ltr"
        placeholder='{"jalaliDate":"1405-09-28","tasks":[{"title":"...","time":"08:00","duration":60}]}'
        className="w-full bg-white/[0.05] border border-white/10 rounded-xl px-3 py-2.5 text-white text-[11px] outline-none resize-none mb-2 placeholder:text-slate-600" />
      <div className="flex gap-2">
        <button type="button" disabled={!text.trim()} onClick={() => doImport(text)}
          className="flex-1 rounded-xl py-2.5 text-xs font-bold text-white disabled:opacity-40" style={{ background: "linear-gradient(135deg,#C026D3,#DB2777)" }}>
          وارد کردن برنامه
        </button>
        <label className="flex-1 rounded-xl py-2.5 text-xs font-medium text-slate-300 bg-white/[0.05] border border-white/10 text-center cursor-pointer">
          انتخاب فایل JSON
          <input type="file" accept="application/json,.json" className="hidden"
            onChange={async (e) => { const f = e.target.files[0]; if (f) doImport(await f.text()); }} />
        </label>
      </div>
      {msg && <p className="text-[11px] text-emerald-400 mt-2 leading-5">{msg}</p>}
      {err && <p className="text-[11px] text-rose-400 mt-2 leading-5">{err}</p>}
    </div>
  );
}

// ============ Google events list (dashboard today + calendar day) ============
function GcalEventList({ events, title }) {
  if (!events || events.length === 0) return null;
  return (
    <GlassCard className="p-4">
      <p className="text-sm font-bold text-slate-200 mb-2 flex items-center gap-1.5">
        <Ic name="calendar" size={14} className="text-cyan-300" /> {title}
      </p>
      <div className="space-y-1.5">
        {events.map((ev) => (
          <div key={ev.id} className="flex items-center gap-2 rounded-lg px-2.5 py-2 bg-cyan-500/[0.07] border border-cyan-400/15">
            <span className="text-[10px] text-cyan-300 font-bold shrink-0" dir="ltr">{eventTimeLabel(ev)}</span>
            <span className="text-xs text-slate-100 flex-1 truncate">{ev.title}</span>
            {ev.location && <span className="text-[10px] text-slate-500 truncate shrink-0">{ev.location}</span>}
          </div>
        ))}
      </div>
    </GlassCard>
  );
}

// ============ Habits (separate from tasks) ============
// Daily rituals like قرآن خواندن aren't tasks — they never "finish", they
// repeat. Habits live in their own storage key (lifeflow_habits_v1) so
// existing data is untouched; they're still included in backup/sync payloads.
// checkins: { "2026-12-18": true } keyed by Gregorian date (like todayKey).
const HABITS_KEY = "lifeflow_habits_v1";
const HABIT_ICONS = ["book", "flame", "dumbbell", "sunrise", "sun", "moon", "sparkles", "trending-up", "check-square", "calendar"];
const HABIT_COLORS = ["#C026D3", "#DB2777", "#22D3EE", "#F59E0B", "#10B981", "#3B82F6"];
function loadHabits() {
  try {
    const raw = storage.get(HABITS_KEY);
    const parsed = raw ? JSON.parse(raw) : [];
    return Array.isArray(parsed) ? parsed : [];
  } catch (e) { return []; }
}
function saveHabits(habits) { try { storage.set(HABITS_KEY, JSON.stringify(habits)); return true; } catch (e) { return false; } }
function habitScheduledOn(habit, dateObj) {
  if (!habit.days || habit.days.length === 0 || habit.days.length === 7) return true;
  return habit.days.includes(dateObj.getDay());
}
function habitStreak(habit) {
  // Consecutive scheduled days checked, ending today (or yesterday if today
  // isn't checked yet — the streak isn't broken until the day ends).
  let streak = 0;
  const cursor = new Date();
  if (habitScheduledOn(habit, cursor) && !(habit.checkins || {})[dateKeyOf(cursor)]) {
    cursor.setDate(cursor.getDate() - 1);
  }
  for (let i = 0; i < 3660; i++) {
    if (habitScheduledOn(habit, cursor)) {
      if ((habit.checkins || {})[dateKeyOf(cursor)]) streak += 1;
      else break;
    }
    cursor.setDate(cursor.getDate() - 1);
  }
  return streak;
}
function habitWeekStats(habit) {
  const start = Jalali.jalaliStartOfWeek(new Date());
  let scheduled = 0, done = 0;
  for (let i = 0; i < 7; i++) {
    const d = Jalali.addDays(start, i);
    if (d > new Date() && dateKeyOf(d) !== dateKeyOf(new Date())) continue;
    if (!habitScheduledOn(habit, d)) continue;
    scheduled += 1;
    if ((habit.checkins || {})[dateKeyOf(d)]) done += 1;
  }
  return { scheduled, done };
}

function HabitModal({ onClose, onSave, initialHabit }) {
  const isEdit = !!initialHabit;
  const [title, setTitle] = useState(initialHabit ? initialHabit.title : "");
  const [icon, setIcon] = useState(initialHabit ? initialHabit.icon : "book");
  const [color, setColor] = useState(initialHabit ? initialHabit.color : HABIT_COLORS[0]);
  const [days, setDays] = useState(initialHabit && initialHabit.days ? initialHabit.days : []);
  const [reminderTime, setReminderTime] = useState(initialHabit ? initialHabit.reminderTime || "" : "");
  const toggleDay = (id) => setDays((p) => p.includes(id) ? p.filter((x) => x !== id) : [...p, id]);
  const submit = () => {
    if (!title.trim()) return;
    onSave({
      id: isEdit ? initialHabit.id : uid(),
      title: title.trim(),
      icon, color,
      days: days.length === 7 ? [] : days, // [] means every day
      reminderTime: reminderTime || null,
      checkins: isEdit ? initialHabit.checkins || {} : {},
      createdAt: isEdit ? initialHabit.createdAt : new Date().toISOString(),
    });
    onClose();
  };
  return (
    <ModalShell title={isEdit ? "ویرایش عادت" : "عادت جدید"} onClose={onClose} onSubmit={submit}
      footer={<button type="submit" disabled={!title.trim()} className="w-full rounded-xl py-3 font-bold text-sm bg-gradient-to-l from-[#C026D3] to-[#DB2777] text-white disabled:opacity-30">{isEdit ? "ذخیره تغییرات" : "افزودن عادت"}</button>}>
      <TextInput autoFocus value={title} onChange={(e) => setTitle(e.target.value)} placeholder="مثلاً قرآن خواندن، ورزش صبحگاهی، مرور لغت" />
      <p className="text-slate-400 text-xs mb-2">آیکون</p>
      <div className="flex gap-1.5 flex-wrap mb-4">
        {HABIT_ICONS.map((name) => (
          <button key={name} type="button" onClick={() => setIcon(name)}
            className="w-9 h-9 rounded-xl flex items-center justify-center border"
            style={{ borderColor: icon === name ? color : "rgba(255,255,255,.1)", background: icon === name ? `${color}22` : "rgba(255,255,255,.03)", color: icon === name ? color : "var(--lf-muted)" }}>
            <Ic name={name} size={16} />
          </button>
        ))}
      </div>
      <p className="text-slate-400 text-xs mb-2">رنگ</p>
      <div className="flex gap-2 mb-4">
        {HABIT_COLORS.map((c) => (
          <button key={c} type="button" onClick={() => setColor(c)} className="w-8 h-8 rounded-full border-2"
            style={{ background: c, borderColor: color === c ? "#fff" : "transparent" }} />
        ))}
      </div>
      <p className="text-slate-400 text-xs mb-2">روزهای هفته (خالی = هر روز)</p>
      <div className="flex gap-1.5 flex-wrap mb-4">
        {WEEKDAYS.map((w) => (
          <Chip key={w.id} active={days.includes(w.id)} color="#22D3EE" onClick={() => toggleDay(w.id)}>{w.label}</Chip>
        ))}
      </div>
      <p className="text-slate-400 text-xs mb-2">یادآوری ملایم (اختیاری)</p>
      <input type="time" value={reminderTime} onChange={(e) => setReminderTime(e.target.value)}
        className="bg-white/[0.05] border border-white/10 rounded-xl px-3 py-2 text-white text-sm outline-none mb-2" />
    </ModalShell>
  );
}

function HabitRow({ habit, onToggleDay, onEdit, onDelete }) {
  const today = new Date();
  const todayKeyStr = dateKeyOf(today);
  const checkedToday = !!(habit.checkins || {})[todayKeyStr];
  const scheduledToday = habitScheduledOn(habit, today);
  const streak = habitStreak(habit);
  const week = habitWeekStats(habit);
  const weekStart = Jalali.jalaliStartOfWeek(today);
  const weekDays = Array.from({ length: 7 }, (_, i) => Jalali.addDays(weekStart, i));
  return (
    <GlassCard className="p-4">
      <div className="flex items-center gap-3">
        <button onClick={() => onToggleDay(habit.id, todayKeyStr)} disabled={!scheduledToday}
          className="w-11 h-11 rounded-2xl flex items-center justify-center shrink-0 border-2 transition-all disabled:opacity-30"
          style={{
            borderColor: checkedToday ? habit.color : "rgba(255,255,255,.18)",
            background: checkedToday ? habit.color : "rgba(255,255,255,.03)",
            boxShadow: checkedToday ? `0 4px 18px ${habit.color}55` : "none",
          }}
          title={scheduledToday ? (checkedToday ? "انجام شد — برای برگردوندن بزن" : "تیک امروز") : "امروز نوبت این عادت نیست"}>
          <Ic name={checkedToday ? "check" : habit.icon} size={19} color={checkedToday ? "#fff" : habit.color} strokeWidth={checkedToday ? 3 : 1.7} />
        </button>
        <div className="flex-1 min-w-0">
          <p className={`text-sm font-bold truncate ${checkedToday ? "text-slate-400" : "text-slate-100"}`}>{habit.title}</p>
          <div className="flex items-center gap-2.5 mt-0.5 text-[10px] text-slate-500">
            <span className="flex items-center gap-0.5" style={{ color: streak > 0 ? "#DB2777" : undefined }}>
              <Ic name="flame" size={11} /> {streak} روز پشت سر هم
            </span>
            <span>این هفته {week.done}/{week.scheduled}</span>
            {habit.reminderTime && <span className="flex items-center gap-0.5"><Ic name="bell" size={10} /> {habit.reminderTime}</span>}
            {!scheduledToday && <span>امروز استراحت</span>}
          </div>
        </div>
        <button onClick={() => onEdit(habit)} className="shrink-0 w-7 h-7 rounded-lg flex items-center justify-center text-slate-400 hover:text-fuchsia-300 hover:bg-fuchsia-500/10">
          <Ic name="edit" size={14} />
        </button>
        <button onClick={() => onDelete(habit.id)} className="shrink-0 w-7 h-7 rounded-lg flex items-center justify-center text-rose-400/80 hover:text-rose-400 hover:bg-rose-500/10">
          <Ic name="trash" size={14} />
        </button>
      </div>
      <div className="flex items-center justify-between mt-3 px-1">
        {weekDays.map((d, i) => {
          const key = dateKeyOf(d);
          const done = !!(habit.checkins || {})[key];
          const scheduled = habitScheduledOn(habit, d);
          const isToday = key === todayKeyStr;
          const isFuture = d > today && !isToday;
          return (
            <button key={key} disabled={isFuture || !scheduled} onClick={() => onToggleDay(habit.id, key)}
              className="flex flex-col items-center gap-1 disabled:opacity-30"
              title={`${Jalali.formatJalali(d)}${scheduled ? "" : " (استراحت)"}`}>
              <span className="text-[9px]" style={{ color: isToday ? "var(--lf-t1)" : "#64748b" }}>{WEEKDAY_SHORT_ORDER[i]}</span>
              <span className="w-7 h-7 rounded-full flex items-center justify-center text-[10px] border"
                style={{
                  borderColor: isToday ? habit.color : "rgba(255,255,255,.1)",
                  background: done ? habit.color : "rgba(255,255,255,.03)",
                  color: done ? "#fff" : "var(--lf-muted)",
                }}>
                {done ? <Ic name="check" size={12} color="#fff" strokeWidth={3} /> : Jalali.toJalaliParts(d).jd}
              </span>
            </button>
          );
        })}
      </div>
    </GlassCard>
  );
}

// Creative extra: a GitHub-style heatmap of the last 12 weeks across all
// habits — intensity = share of that day's scheduled habits completed.
function HabitsHeatmap({ habits }) {
  const weeks = 12;
  const thisWeekStart = Jalali.jalaliStartOfWeek(new Date());
  const start = Jalali.addDays(thisWeekStart, -(weeks - 1) * 7);
  const todayKeyStr = dateKeyOf(new Date());
  const cells = [];
  for (let w = 0; w < weeks; w++) {
    for (let d = 0; d < 7; d++) {
      const date = Jalali.addDays(start, w * 7 + d);
      const key = dateKeyOf(date);
      const scheduled = habits.filter((h) => habitScheduledOn(h, date));
      const done = scheduled.filter((h) => (h.checkins || {})[key]).length;
      const ratio = scheduled.length ? done / scheduled.length : 0;
      cells.push({ key, date, ratio, future: key > todayKeyStr, done, total: scheduled.length });
    }
  }
  const colorFor = (c) => c.future ? "rgba(255,255,255,.03)"
    : c.ratio === 0 ? "rgba(255,255,255,.07)"
    : c.ratio < 0.5 ? "rgba(192,38,211,.35)"
    : c.ratio < 1 ? "rgba(192,38,211,.65)"
    : "#C026D3";
  return (
    <GlassCard className="p-4">
      <p className="text-xs font-bold text-slate-300 mb-1">نقشه‌ی عادت‌ها — ۱۲ هفته‌ی اخیر</p>
      <p className="text-[10px] text-slate-500 mb-3">هر خونه یه روزه؛ پررنگ‌تر یعنی عادت‌های اون روز کامل‌تر انجام شدن.</p>
      <div className="flex gap-1" dir="ltr">
        {Array.from({ length: weeks }, (_, w) => (
          <div key={w} className="flex flex-col gap-1 flex-1">
            {cells.slice(w * 7, w * 7 + 7).map((c) => (
              <div key={c.key} className="aspect-square rounded-[3px] w-full"
                style={{ background: colorFor(c), outline: c.key === todayKeyStr ? "1px solid var(--lf-t1)" : "none" }}
                title={`${Jalali.formatJalali(c.date)} — ${c.done}/${c.total}`} />
            ))}
          </div>
        ))}
      </div>
    </GlassCard>
  );
}

function HabitsHub({ habits, setHabits }) {
  const [showAdd, setShowAdd] = useState(false);
  const [editing, setEditing] = useState(null);
  const today = new Date();
  const todayKeyStr = dateKeyOf(today);
  const todaysHabits = habits.filter((h) => habitScheduledOn(h, today));
  const doneToday = todaysHabits.filter((h) => (h.checkins || {})[todayKeyStr]).length;
  const allDone = todaysHabits.length > 0 && doneToday === todaysHabits.length;
  const toggleDay = (id, key) => setHabits((prev) => prev.map((h) => {
    if (h.id !== id) return h;
    const checkins = { ...(h.checkins || {}) };
    if (checkins[key]) delete checkins[key]; else checkins[key] = true;
    return { ...h, checkins };
  }));
  const saveHabit = (habit) => setHabits((prev) => prev.some((h) => h.id === habit.id)
    ? prev.map((h) => h.id === habit.id ? habit : h)
    : [...prev, habit]);
  return (
    <div className="space-y-4">
      <div className="flex gap-3">
        <StatPill icon="repeat" label="عادت‌های امروز" value={`${doneToday}/${todaysHabits.length}`} color="#C026D3" />
        <StatPill icon="flame" label="بهترین استریک فعلی" value={habits.length ? Math.max(...habits.map(habitStreak)) : 0} color="#DB2777" />
      </div>
      {allDone && (
        <GlassCard className="p-4 text-center">
          <p className="text-sm font-bold" style={{ background: "linear-gradient(100deg,#C026D3,var(--lf-cyan))", WebkitBackgroundClip: "text", backgroundClip: "text", color: "transparent" }}>
            همه‌ی عادت‌های امروز کامل شد — آفرین، همین تداومه که نتیجه می‌ده
          </p>
        </GlassCard>
      )}
      {habits.length === 0 && (
        <GlassCard className="p-8 flex flex-col items-center text-center">
          <Ic name="repeat" size={26} className="text-fuchsia-300 mb-2" />
          <p className="text-slate-300 text-sm mb-1">هنوز عادتی نساختی</p>
          <p className="text-[11px] text-slate-500">عادت‌ها جدا از تسک‌هان؛ مثل قرآن خواندن، ورزش یا مرور لغت — هر روز یه تیک کوچیک.</p>
        </GlassCard>
      )}
      {habits.map((h) => (
        <HabitRow key={h.id} habit={h} onToggleDay={toggleDay} onEdit={setEditing}
          onDelete={(id) => setHabits((prev) => prev.filter((x) => x.id !== id))} />
      ))}
      {habits.length > 0 && <HabitsHeatmap habits={habits} />}
      <button onClick={() => setShowAdd(true)}
        className="w-full rounded-xl py-3 text-sm font-medium text-slate-300 border border-dashed border-white/15 flex items-center justify-center gap-1.5">
        <Ic name="plus" size={15} /> عادت جدید
      </button>
      {(showAdd || editing) && (
        <HabitModal onClose={() => { setShowAdd(false); setEditing(null); }} onSave={saveHabit} initialHabit={editing} />
      )}
    </div>
  );
}

// Compact today-habits strip for the dashboard.
function TodayHabitsCard({ habits, setHabits, onOpenHabits }) {
  const today = new Date();
  const todayKeyStr = dateKeyOf(today);
  const todaysHabits = habits.filter((h) => habitScheduledOn(h, today));
  if (todaysHabits.length === 0) return null;
  const toggle = (id) => setHabits((prev) => prev.map((h) => {
    if (h.id !== id) return h;
    const checkins = { ...(h.checkins || {}) };
    if (checkins[todayKeyStr]) delete checkins[todayKeyStr]; else checkins[todayKeyStr] = true;
    return { ...h, checkins };
  }));
  return (
    <GlassCard className="p-4">
      <div className="flex items-center justify-between mb-2">
        <p className="text-sm font-bold text-slate-200 flex items-center gap-1.5"><Ic name="repeat" size={14} className="text-fuchsia-300" /> عادت‌های امروز</p>
        <button onClick={onOpenHabits} className="text-[11px] text-fuchsia-300 flex items-center gap-0.5">همه <Ic name="chevron-left" size={13} /></button>
      </div>
      <div className="flex flex-wrap gap-1.5">
        {todaysHabits.map((h) => {
          const done = !!(h.checkins || {})[todayKeyStr];
          return (
            <button key={h.id} onClick={() => toggle(h.id)}
              className="flex items-center gap-1.5 rounded-full px-3 py-1.5 text-[11px] font-medium border transition-all"
              style={{
                borderColor: done ? h.color : "rgba(255,255,255,.12)",
                background: done ? `${h.color}26` : "rgba(255,255,255,.03)",
                color: done ? "#fff" : "var(--lf-muted)",
              }}>
              <Ic name={done ? "check" : h.icon} size={12} color={done ? h.color : undefined} />
              {h.title}
              {habitStreak(h) > 1 && <span className="text-[9px] text-pink-400 flex items-center gap-0.5"><Ic name="flame" size={9} />{habitStreak(h)}</span>}
            </button>
          );
        })}
      </div>
    </GlassCard>
  );
}

// ============ Root app ============
// Branched navigation: 5 top-level branches instead of 10 linear tabs.
// Every existing section stays reachable as a leaf under its branch.
const NAV_BRANCHES = [
  { id: "home", labelKey: "branch_home", icon: "home", children: [
    { id: "dashboard", labelKey: "nav_dashboard", icon: "home" },
  ] },
  { id: "plan", labelKey: "branch_plan", icon: "calendar", children: [
    { id: "tasks", labelKey: "nav_tasks", icon: "clipboard" },
    { id: "planning", labelKey: "nav_planning", icon: "calendar" },
    { id: "calendar", labelKey: "nav_calendar", icon: "grid" },
  ] },
  { id: "grow", labelKey: "branch_grow", icon: "trending-up", children: [
    { id: "habits", labelKey: "nav_habits", icon: "repeat" },
    { id: "pomodoro", labelKey: "nav_pomodoro", icon: "clock" },
    { id: "fitness", labelKey: "nav_fitness", icon: "dumbbell" },
  ] },
  { id: "learn", labelKey: "branch_learn", icon: "graduation-cap", children: [
    { id: "study", labelKey: "nav_study", icon: "book-open" },
    { id: "learning", labelKey: "nav_learning", icon: "graduation-cap" },
  ] },
  { id: "more", labelKey: "branch_more", icon: "more", children: [
    { id: "notes", labelKey: "nav_notes", icon: "check-square" },
  ] },
];
const branchOfTab = (tabId) => NAV_BRANCHES.find((b) => b.children.some((c) => c.id === tabId)) || NAV_BRANCHES[0];

function LifeFlowApp() {
  const [tab, setTab] = useState("dashboard");
  const [openBranch, setOpenBranch] = useState("home");
  const [branchMemory, setBranchMemory] = useState({});
  const activeBranch = branchOfTab(tab);
  const navigate = (id) => {
    setTab(id);
    const b = branchOfTab(id);
    setOpenBranch(b.id);
    setBranchMemory((m) => ({ ...m, [b.id]: id }));
  };
  const goBranch = (b) => {
    setOpenBranch(b.id);
    navigate(branchMemory[b.id] || b.children[0].id);
  };
  // Swipe between pages (v1.3): horizontal swipe moves to next/prev section
  // (flattened branch order). Guards: ignore vertical scroll, edge gestures
  // (browser back), inputs/sliders/drag areas and horizontally scrollable rows.
  const swipeRef = useRef(null);
  const swipeNavAtRef = useRef(0);
  const flatSections = NAV_BRANCHES.flatMap((b) => b.children.map((c) => c.id));
  const onSwipeStart = (e) => {
    const t0 = e.touches && e.touches[0];
    if (!t0 || (e.touches && e.touches.length > 1)) { swipeRef.current = null; return; }
    const el = e.target;
    if (el.closest && el.closest('input, textarea, select, [data-no-swipe], .lf-subnav')) { swipeRef.current = null; return; }
    let node = el;
    while (node && node !== e.currentTarget) {
      if (node.scrollWidth > node.clientWidth + 4 && node.clientWidth > 0) { swipeRef.current = null; return; }
      node = node.parentElement;
    }
    if (t0.clientX < 24 || t0.clientX > window.innerWidth - 24) { swipeRef.current = null; return; }
    swipeRef.current = { x: t0.clientX, y: t0.clientY, at: Date.now() };
  };
  const onSwipeEnd = (e) => {
    const st = swipeRef.current; swipeRef.current = null;
    const t1 = e.changedTouches && e.changedTouches[0];
    if (!st || !t1 || Date.now() - st.at > 650) return;
    const dx = t1.clientX - st.x, dy = t1.clientY - st.y;
    if (Math.abs(dx) < 72 || Math.abs(dx) < Math.abs(dy) * 1.8) return;
    const idx = flatSections.indexOf(tab);
    // RTL: swipe right = next page; LTR: swipe left = next page.
    const step = (langDir === "rtl" ? dx > 0 : dx < 0) ? 1 : -1;
    const next = flatSections[idx + step];
    if (!next) return;
    swipeNavAtRef.current = Date.now();
    navigate(next);
  };
  const onSwipeClickCapture = (e) => {
    if (Date.now() - swipeNavAtRef.current < 350) { e.preventDefault(); e.stopPropagation(); }
  };
  const [settings, setSettings] = useState(() => loadSettings());
  const lang = settings.language;
  const langDir = (LANGUAGES.find((l) => l.id === lang) || LANGUAGES[0]).dir;
  const [showSettings, setShowSettings] = useState(false);
  useEffect(() => { saveSettings(settings); }, [settings]);
  const [now, setNow] = useState(() => new Date());
  useEffect(() => {
    const tick = () => setNow(new Date());
    const interval = setInterval(tick, 60 * 1000); // catch midnight rollover even if the tab stays open
    document.addEventListener("visibilitychange", tick); // catch it immediately when the tab is reopened
    return () => { clearInterval(interval); document.removeEventListener("visibilitychange", tick); };
  }, []);
  const [tasks, setTasks] = useState(savedData.tasks || []);
  const [view, setView] = useState("list");
  const [showAdd, setShowAdd] = useState(false);
  const [editingTask, setEditingTask] = useState(null);

  const [books, setBooks] = useState(savedData.books || []);
  const [videos, setVideos] = useState(savedData.videos || []);
  const [podcasts, setPodcasts] = useState(savedData.podcasts || []);
  const [exercises, setExercises] = useState(savedData.exercises || []);
  const [projects, setProjects] = useState((savedData.projects || []).map(normalizeProject));
  const [planning, setPlanning] = useState(savedData.planning || { morning: [], noon: [], evening: [], night: [] });
  const [goals, setGoals] = useState(savedData.goals || { targetHours: 2, log: {} });
  const [journal, setJournal] = useState(savedData.journal || []);
  const [noteLists, setNoteLists] = useState(savedData.noteLists || []);
  const [pomodoro, setPomodoro] = useState(savedData.pomodoro || DEFAULT_POMODORO);
  const [gcal, setGcal] = useState(() => loadGcal());
  const [habits, setHabits] = useState(() => loadHabits());
  useEffect(() => { saveHabits(habits); }, [habits]);
  // Gentle habit reminders at each habit's chosen time (once a day, only if
  // scheduled today and not checked yet).
  useEffect(() => {
    if (typeof Notification === "undefined" || Notification.permission !== "granted") return;
    if (settings.notifications && settings.notifications.habitsReminders === false) return;
    const nowHM = `${String(now.getHours()).padStart(2, "0")}:${String(now.getMinutes()).padStart(2, "0")}`;
    const today = todayKey();
    habits.forEach((h) => {
      if (!h.reminderTime || h.reminderTime !== nowHM) return;
      if (!habitScheduledOn(h, now) || (h.checkins || {})[today]) return;
      const fireKey = `lifeflow_notif_habit_${h.id}_${today}`;
      if (storage.get(fireKey)) return;
      try {
        new Notification("🌱 " + h.title, { body: "یه تیک کوچیک برای عادت امروزت", icon: "./icon-192.png" });
        storage.set(fireKey, "1");
      } catch (e) { /* ignore */ }
    });
  }, [now, habits, settings.notifications]);
  const [aiChatOpen, setAiChatOpen] = useState(false);
  const [pendingPlan, setPendingPlan] = useState(null);
  // Refresh Google Calendar events in the background if the cache is stale.
  useEffect(() => {
    if (!gcal.icsUrl) return;
    const stale = !gcal.lastSync || (Date.now() - new Date(gcal.lastSync).getTime() > 6 * 3600e3);
    if (!stale) return;
    let cancelled = false;
    fetchIcsEvents(gcal.icsUrl).then((events) => {
      if (cancelled) return;
      setGcal((prev) => {
        const next = { ...prev, events, lastSync: new Date().toISOString(), source: "url" };
        saveGcal(next);
        return next;
      });
    }).catch(() => { /* keep cached events */ });
    return () => { cancelled = true; };
  }, []);
  // Deep link: #plan=<base64 JSON> — how Muse can hand over a daily plan.
  useEffect(() => {
    const plan = planFromHash();
    if (plan) setPendingPlan(plan);
  }, []);
  const importDailyPlan = (plan) => {
    let added = 0;
    setTasks((prev) => {
      const fresh = plan.tasks.filter((t) => !prev.some((x) => x.planDate === t.planDate && x.title === t.title));
      added = fresh.length;
      return fresh.length ? [...fresh, ...prev] : prev;
    });
    return added;
  };

  // Persist everything to this browser's local storage whenever data changes.
  // Since it's stored per-browser, anyone you send the link to gets their own separate data.
  useEffect(() => {
    const fullState = { tasks, books, videos, podcasts, exercises, projects, planning, goals, journal, noteLists, pomodoro };
    try {
      storage.set(STORAGE_KEY, JSON.stringify(fullState));
    } catch (e) { /* storage unavailable — app still works, just won't persist */ }
    // Optional hook: the Obsidian plugin sets this to mirror tasks/journal into real
    // vault notes (markdown checkboxes, journal entries) — a no-op everywhere else.
    if (typeof window !== "undefined" && typeof window.__lifeflowOnStateChange === "function") {
      try { window.__lifeflowOnStateChange(fullState); } catch (e) { /* ignore */ }
    }
  }, [tasks, books, videos, podcasts, exercises, projects, planning, goals, journal, noteLists, pomodoro]);


  const toggleTask = (id) => setTasks((p) => p.map((t) => {
    if (t.id !== id) return t;
    const willBeDone = t.status !== "done";
    return { ...t, status: willBeDone ? "done" : "todo", completedDate: willBeDone ? todayKey() : t.completedDate };
  }));

  // Log progress on a progressive (trend) task; reaching the target completes it.
  const addTaskProgress = (id, amount) => setTasks((p) => p.map((t) => {
    if (t.id !== id || t.progressType !== "progressive") return t;
    const next = Math.min(t.progressTarget, (t.progressCurrent || 0) + amount);
    const done = next >= t.progressTarget;
    return { ...t, progressCurrent: next, status: done ? "done" : "todo", completedDate: done ? todayKey() : null };
  }));

  // Reset recurring tasks once their NEXT occurrence actually begins — not just after
  // a fixed number of days. A "فقط جمعه‌ها" task stays checked all week and only resets
  // on the next Friday; a monthly task only resets on its day-of-month; etc.
  useEffect(() => {
    const todayDate = new Date();
    const today = todayKey();
    setTasks((prev) => {
      let changed = false;
      const next = prev.map((t) => {
        if (t.status !== "done" || !t.recurrence || t.recurrence === "none" || !t.completedDate || t.completedDate === today) return t;
        if (!isTaskDueOn(t, todayDate)) return t; // not a new occurrence yet — keep it checked
        changed = true;
        return { ...t, status: "todo", completedDate: null };
      });
      return changed ? next : prev;
    });
  }, [now]);

  // Real reminders: ask for Notification permission once any task requests it, then
  // fire an actual browser notification at the scheduled time (checked every ~minute
  // via the `now` tick above). This only fires while the app/tab is open in the
  // foreground — true background push would need a server + push subscription, which
  // is a bigger addition left for later (see README roadmap).
  useEffect(() => {
    if (typeof Notification === "undefined") return;
    if (tasks.some((tk) => tk.reminder) && Notification.permission === "default") {
      Notification.requestPermission().catch(() => {});
    }
  }, [tasks]);
  useEffect(() => {
    if (typeof Notification === "undefined" || Notification.permission !== "granted") return;
    if (settings.notifications && settings.notifications.taskReminders === false) return;
    const nowHM = `${String(now.getHours()).padStart(2, "0")}:${String(now.getMinutes()).padStart(2, "0")}`;
    const today = todayKey();
    tasks.forEach((tk) => {
      if (!tk.reminder || !tk.time || tk.status === "done" || tk.time !== nowHM) return;
      if (!isTaskDueOn(tk, now)) return;
      const fireKey = `lifeflow_notif_${tk.id}_${today}`;
      if (storage.get(fireKey)) return;
      try {
        new Notification("⏰ " + tk.title, { body: "زمان انجام این تسکه", icon: "./icon-192.png" });
        storage.set(fireKey, "1");
      } catch (e) { /* ignore */ }
    });
  }, [now, tasks, settings.notifications]);
  // Learning goal deadlines: notify once a day when a topic's Jalali target
  // date is within 3 days and its subsections are not all complete.
  useEffect(() => {
    if (typeof Notification === "undefined" || Notification.permission !== "granted") return;
    if (settings.notifications && settings.notifications.learningDeadlines === false) return;
    const today = todayKey();
    projects.forEach((topic) => {
      const g = topic.goal;
      if (!g || !g.targetJy) return;
      const daysLeft = Math.round((Jalali.fromJalaliParts(g.targetJy, g.targetJm, g.targetJd) - now) / 864e5);
      if (daysLeft < 0 || daysLeft > 3) return;
      const stasks = (topic.subsections || []).map((sec) => tasks.find((tk) => tk.id === sec.linkedTaskId)).filter(Boolean);
      if (stasks.length > 0 && stasks.every((tk) => tk.status === "done")) return;
      const fireKey = `lifeflow_notif_goal_${topic.id}_${today}`;
      if (storage.get(fireKey)) return;
      try {
        new Notification("🎯 " + topic.title, { body: daysLeft === 0 ? "امروز آخرین مهلت هدفته" : `${daysLeft} روز تا هدف مونده`, icon: "./icon-192.png" });
        storage.set(fireKey, "1");
      } catch (e) { /* ignore */ }
    });
  }, [now, projects, tasks, settings.notifications]);
  // Morning digest: once per day, how many tasks are due today.
  useEffect(() => {
    if (typeof Notification === "undefined" || Notification.permission !== "granted") return;
    if (!settings.notifications || !settings.notifications.dailyDigest) return;
    const today = todayKey();
    const fireKey = `lifeflow_notif_digest_${today}`;
    if (storage.get(fireKey)) return;
    const due = tasks.filter((tk) => isTaskDueOn(tk, now) && tk.status !== "done").length;
    try {
      new Notification("☀️ صبح بخیر", { body: due > 0 ? `امروز ${due} تسک داری` : "امروز تسکی نداری — روز آرومی داشته باشی", icon: "./icon-192.png" });
      storage.set(fireKey, "1");
    } catch (e) { /* ignore */ }
  }, [now, tasks, settings.notifications]);
  const deleteTask = (id) => setTasks((p) => p.filter((t) => t.id !== id));
  const saveTask = (t) => setTasks((prev) => prev.some((x) => x.id === t.id) ? prev.map((x) => x.id === t.id ? t : x) : [t, ...prev]);
  const moveTask = (id, status) => setTasks((p) => p.map((t) => t.id === id ? { ...t, status } : t));
  const scheduleTask = (id, time, duration) => setTasks((p) => p.map((t) => t.id === id ? { ...t, time, duration } : t));
  const suggestSchedule = () => {
    const order = ["q1", "q2", "q3", "q4"];
    let cursor = 8 * 60;
    setTasks((prev) => {
      const sorted = [...prev].sort((a, b) => order.indexOf(a.quad) - order.indexOf(b.quad));
      const taken = new Set(prev.filter((t) => t.time).map((t) => t.time));
      return prev.map((t) => {
        if (t.time || t.status === "done") return t;
        sorted.find((s) => s.id === t.id);
        while (true) {
          const hh = String(Math.floor(cursor / 60)).padStart(2, "0");
          const mm = String(cursor % 60).padStart(2, "0");
          const cand = `${hh}:${mm}`;
          if (!taken.has(cand)) { taken.add(cand); cursor += t.duration + 15; return { ...t, time: cand }; }
          cursor += 15;
        }
      });
    });
  };

  const [searchOpen, setSearchOpen] = useState(false);
  const [showBackupModal, setShowBackupModal] = useState(false);

  const streak = 7;
  const urgentImportant = useMemo(() => tasks.filter((t) => t.quad === "q1" && t.status !== "done" && isTaskDueOn(t, now)), [tasks, now]);
  const todaysPlan = useMemo(() => tasks.filter((t) => isTaskDueOn(t, now)), [tasks, now]);
  const todayDone = todaysPlan.filter((t) => t.status === "done").length;
  const showGlobalFab = tab === "dashboard" || tab === "tasks";
  const stats = useMemo(() => computeStats({ tasks, books, videos, podcasts, exercises, projects, habits }), [tasks, books, videos, podcasts, exercises, projects, habits]);

  const exportData = () => {
    const payload = { exportedAt: new Date().toISOString(), tasks, books, videos, podcasts, exercises, projects, planning, goals, journal, noteLists, pomodoro, habits };
    const blob = new Blob([JSON.stringify(payload, null, 2)], { type: "application/json" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url; a.download = "lifeflow-backup.json"; document.body.appendChild(a); a.click(); a.remove();
    URL.revokeObjectURL(url);
  };

  const restoreBackup = (data) => {
    // A backup from the Obsidian build carries pomodoro sessions and/or
    // learning subsections, and its monthly/yearly tasks are Jalali-based
    // without a recurrenceCalendar flag — stamp them so they keep that
    // meaning here. Plain legacy web backups keep Gregorian semantics.
    const fromObsidian = !!data.pomodoro || (data.projects || []).some((p) => (p.subsections || []).length > 0);
    setTasks((data.tasks || []).map((tk) => (
      fromObsidian && (tk.recurrence === "monthly" || tk.recurrence === "yearly") && !tk.recurrenceCalendar
        ? { ...tk, recurrenceCalendar: "jalali" }
        : tk
    )));
    setBooks(data.books || []);
    setVideos(data.videos || []);
    setPodcasts(data.podcasts || []);
    setExercises(data.exercises || []);
    setProjects((data.projects || []).map(normalizeProject));
    setPlanning(data.planning || { morning: [], noon: [], evening: [], night: [] });
    setGoals(data.goals || { targetHours: 2, log: {} });
    setJournal(data.journal || []);
    setNoteLists(data.noteLists || []);
    setPomodoro(data.pomodoro || DEFAULT_POMODORO);
    if (Array.isArray(data.habits)) setHabits(data.habits);
  };

  return (
    <div dir={langDir} data-theme={settings.theme} onTouchStart={onSwipeStart} onTouchEnd={onSwipeEnd} onClickCapture={onSwipeClickCapture} className="lifeflow-app-root min-h-screen w-full text-white relative overflow-hidden lg:flex"
      style={{ fontFamily: "'Vazirmatn', Tahoma, sans-serif" }}>
      <style>{`
        .lifeflow-app-root *{-webkit-tap-highlight-color:transparent}
        /* ---------- Theme variables (v1.5 light-theme contrast fix) ---------- */
        .lifeflow-app-root{ --lf-t1:#EAB4F2; --lf-t2:#F5D0FE; --lf-t3:#67E8F9; --lf-cyan:#22D3EE; --lf-muted:#94a3b8; --lf-soft:#cbd5e1; --lf-grad-a:#ffffff; --lf-modal-bg:linear-gradient(165deg, rgba(30,14,36,.92), rgba(10,7,16,.96)); --lf-tooltip-bg:#120814; --lf-tooltip-color:#e2e8f0; }
        [data-theme="light"]{ --lf-t1:#86198f; --lf-t2:#701a75; --lf-t3:#155e75; --lf-cyan:#0e7490; --lf-muted:#475569; --lf-soft:#3f3757; --lf-grad-a:#701a75; --lf-modal-bg:linear-gradient(165deg, rgba(255,255,255,.98), rgba(244,240,251,.99)); --lf-tooltip-bg:#ffffff; --lf-tooltip-color:#241f38; }

        .lifeflow-app-root ::-webkit-scrollbar{display:none}

        /* ---------- Liquid glass core ---------- */
        .glass-panel{
          position:relative;
          background: linear-gradient(160deg, rgba(255,255,255,.075), rgba(255,255,255,.02) 60%, rgba(255,255,255,.04));
          backdrop-filter: blur(12px) saturate(140%);
          -webkit-backdrop-filter: blur(12px) saturate(140%);
          border:1px solid rgba(255,255,255,.10);
          box-shadow: 0 8px 24px rgba(0,0,0,.32), inset 0 1px 0 rgba(255,255,255,.14), inset 0 -1px 0 rgba(0,0,0,.2);
        }
        .glass-sheen{
          position:absolute; inset:0; pointer-events:none; z-index:0;
          background: linear-gradient(120deg, rgba(255,255,255,.14) 0%, rgba(255,255,255,0) 32%, rgba(255,255,255,0) 68%, rgba(255,255,255,.04) 100%);
        }
        .glass-strong{
          background: linear-gradient(165deg, rgba(255,255,255,.1), rgba(255,255,255,.03));
          backdrop-filter: blur(14px) saturate(150%); -webkit-backdrop-filter: blur(14px) saturate(150%);
          border:1px solid rgba(255,255,255,.14);
          box-shadow: 0 6px 20px rgba(0,0,0,.4), inset 0 1px 0 rgba(255,255,255,.16);
        }

        /* ---------- Galaxy nebula ---------- */
        .nebula{ position:absolute; border-radius:9999px; filter:blur(50px); opacity:.4; will-change:transform; }
        .nebula-1{ width:480px; height:480px; top:-160px; left:-120px; background:radial-gradient(circle,#C026D3,transparent 70%); animation:nebulaDrift 34s ease-in-out infinite alternate; }
        .nebula-2{ width:520px; height:520px; bottom:-220px; right:-180px; background:radial-gradient(circle,#22D3EE,transparent 70%); animation:nebulaDrift 40s ease-in-out infinite alternate; animation-delay:-9s; }
        @keyframes nebulaDrift{ from{ transform:translate3d(0,0,0) scale(1); } to{ transform:translate3d(28px,-20px,0) scale(1.08); } }

        /* ---------- 3D page transition (liquid glass pane swap) — light version ---------- */
        .glass-pane-enter{
          transform-style: preserve-3d;
          animation: glassPaneIn .38s cubic-bezier(.22,1,.36,1) both;
        }
        @keyframes glassPaneIn{
          0%{ opacity:0; transform: rotateY(-3deg) translateZ(-24px) translateY(6px) scale(.98); }
          100%{ opacity:1; transform: rotateY(0) translateZ(0) translateY(0) scale(1); }
        }

        /* ---------- Modal 3D pop — light version ---------- */
        .modal-glass-pop{ animation: modalPop .26s cubic-bezier(.22,1,.36,1) both; transform-origin: 50% 100%; }
        @keyframes modalPop{
          0%{ opacity:0; transform: translateY(24px) scale(.97); }
          100%{ opacity:1; transform: translateY(0) scale(1); }
        }

        /* ---------- Nav sliding glass pill ---------- */
        .nav-pill{ transition: transform .38s cubic-bezier(.22,1,.36,1); will-change:transform; }

        /* ---------- Chart animations ---------- */
        .chart-bar-grow{ transform-origin:bottom; animation: barGrow .5s cubic-bezier(.22,1,.36,1) both; }
        @keyframes barGrow{ from{ transform:scaleY(0); opacity:.5; } to{ transform:scaleY(1); opacity:1; } }
        .chart-bar-grow-h{ animation: barGrowH .55s cubic-bezier(.22,1,.36,1) both; }
        @keyframes barGrowH{ from{ width:0 !important; } }
        .chart-line-draw{ stroke-dasharray:100; animation: lineDraw .8s cubic-bezier(.22,1,.36,1) both; }
        @keyframes lineDraw{ from{ stroke-dashoffset:100; } to{ stroke-dashoffset:0; } }

        @media (prefers-reduced-motion: reduce){
          .glass-pane-enter, .modal-glass-pop, .chart-bar-grow, .chart-bar-grow-h, .chart-line-draw, .nebula{ animation:none !important; }
        }

        /* ---------- Branched nav + fluid layout + liquid glass (v1.2) ---------- */
        .glass-panel{
          border-radius:20px;
          background: linear-gradient(155deg, rgba(255,255,255,.10), rgba(255,255,255,.025) 55%, rgba(255,255,255,.05));
          backdrop-filter: blur(18px) saturate(165%);
          -webkit-backdrop-filter: blur(18px) saturate(165%);
          border-color: rgba(255,255,255,.12);
          box-shadow: 0 12px 32px rgba(0,0,0,.30), inset 0 1px 0 rgba(255,255,255,.18), inset 0 -1px 0 rgba(255,255,255,.03);
          transition: box-shadow .35s cubic-bezier(.22,1,.36,1), border-color .35s ease;
        }
        .glass-strong{
          background: linear-gradient(160deg, rgba(255,255,255,.13), rgba(255,255,255,.04) 60%, rgba(255,255,255,.07));
          backdrop-filter: blur(22px) saturate(175%);
          -webkit-backdrop-filter: blur(22px) saturate(175%);
          border-color: rgba(255,255,255,.16);
          box-shadow: 0 14px 36px rgba(0,0,0,.38), inset 0 1px 0 rgba(255,255,255,.22), inset 0 -1px 0 rgba(255,255,255,.04);
        }
        .lf-btn{ transition: transform .22s cubic-bezier(.22,1,.36,1), background-color .22s ease, color .22s ease, box-shadow .22s ease; }
        .lf-btn:hover{ transform: translateY(-1px); }
        .lf-btn:active{ transform: scale(.96); }
        .lf-branch-children{ overflow:hidden; transition: max-height .38s cubic-bezier(.22,1,.36,1), opacity .3s ease; }
        .lf-chevron{ transition: transform .32s cubic-bezier(.22,1,.36,1); }
        .lf-subnav{ display:flex; gap:6px; overflow-x:auto; padding:6px; margin-bottom:18px; border-radius:16px; scrollbar-width:none; }
        .lf-subnav::-webkit-scrollbar{ display:none; }
        .lf-chip{ flex:1 0 auto; display:flex; align-items:center; justify-content:center; gap:6px; padding:8px 12px; border-radius:12px; font-size:12px; font-weight:600; white-space:nowrap; }
        .lf-branch-label{ font-size:10px; font-weight:600; }
        @media (min-width:640px){
          .lf-content{ max-width:42rem; }
          .lf-bottomnav-inner{ max-width:36rem; }
        }
        @media (min-width:768px){
          /* Tablet: use the whole screen instead of a phone-width column */
          .lf-content{ max-width:none; width:100%; padding-inline:clamp(24px,4vw,44px); padding-top:36px; }
          .lf-bottomnav-inner{ max-width:46rem; }
          .lf-branch-label{ font-size:12px; }
          .lf-chip{ font-size:13px; padding:10px 16px; }
          .lf-dash{ display:grid; grid-template-columns:minmax(0,1.55fr) minmax(0,1fr); gap:24px; align-items:start; }
          .lf-dash > *{ margin-top:0 !important; }
          .lf-modal-wide{ max-width:34rem; }
          .lf-fab{ left:28px; transform:none; bottom:110px; }
        }
        @media (min-width:1024px){
          .lf-subnav{ display:none; }
          .lf-content{ max-width:92rem; margin-inline:auto; }
        }
        @media (prefers-reduced-motion: reduce){
          .lf-btn, .lf-branch-children, .lf-chevron, .glass-panel{ transition:none !important; }
          .lf-btn:hover, .lf-btn:active{ transform:none; }
        }


        /* ---------- v1.3: pill nav, readable text, true tablet fullscreen ---------- */
        .lf-content{ max-width:28rem; }
        .lf-bottomnav-inner{ width:100%; max-width:28rem; }
        .lf-bottomnav-bar{ border-radius:999px !important; padding:6px !important; }
        .lf-bottomnav-bar .nav-pill{ border-radius:999px !important; top:6px !important; bottom:6px !important; }
        .lf-bottomnav-bar button{ border-radius:999px !important; }
        .lf-branch-label{ font-size:11px; font-weight:700; letter-spacing:.1px; }
        .lf-subnav{ border-radius:999px; }
        .lf-chip{ border-radius:999px; font-weight:700; }
        [data-theme="dark"] .glass-panel{
          background: linear-gradient(155deg, rgba(38,28,58,.72), rgba(16,12,28,.66) 55%, rgba(24,16,40,.70));
          border-color: rgba(255,255,255,.16);
        }
        [data-theme="dark"] .glass-strong{
          background: linear-gradient(160deg, rgba(44,32,68,.82), rgba(18,13,32,.78) 60%, rgba(30,20,50,.80));
          border-color: rgba(255,255,255,.20);
        }
        [data-theme="dark"] .text-slate-600{ color:#9aa7bd !important; }
        [data-theme="dark"] .text-slate-500{ color:#b3bdd1 !important; }
        [data-theme="dark"] .text-slate-400{ color:#ccd4e4 !important; }
        [data-theme="dark"] .text-slate-300{ color:#e2e7f2 !important; }
        [data-theme="dark"] ::placeholder{ color:#a7b1c6 !important; opacity:1; }
        @media (min-width:600px){
          /* Tablet portrait/landscape: truly full width, no phone column */
          .lf-content{ max-width:none !important; width:100%; padding-inline:clamp(20px,4vw,48px); padding-top:36px; }
          .lf-bottomnav-inner{ max-width:min(56rem, calc(100% - 32px)); }
          .lf-branch-label{ font-size:13px; }
          .lf-chip{ font-size:13px; padding:10px 18px; }
          .lf-fab{ left:28px; transform:none; bottom:118px; }
        }
        @media (min-width:820px){
          .lf-dash{ display:grid; grid-template-columns:minmax(0,1.55fr) minmax(0,1fr); gap:24px; align-items:start; }
          .lf-dash > *{ margin-top:0 !important; }
        }

        /* ---------- Light theme ---------- */
        /* Broad, attribute-based overrides so the whole app (including deeper tab content
           we haven't individually re-themed yet) gets a legible light appearance, without
           having to rewrite every component's Tailwind classes by hand. */
        [data-theme="light"]{ color:#2b2440; }
        [data-theme="light"] .glass-panel{ background:linear-gradient(160deg, rgba(255,255,255,.75), rgba(255,255,255,.45) 60%, rgba(255,255,255,.6)); border-color:rgba(43,36,64,.10); box-shadow:0 8px 24px rgba(120,90,160,.12), inset 0 1px 0 rgba(255,255,255,.7); }
        [data-theme="light"] .glass-strong{ background:linear-gradient(165deg, rgba(255,255,255,.85), rgba(255,255,255,.55)); border-color:rgba(43,36,64,.10); box-shadow:0 6px 18px rgba(120,90,160,.14), inset 0 1px 0 rgba(255,255,255,.8); }
        [data-theme="light"] [class*="text-white"]{ color:#241f38 !important; }
        [data-theme="light"] [class*="text-slate-2"]{ color:#453d5c !important; }
        [data-theme="light"] [class*="text-slate-3"]{ color:#544a6e !important; }
        [data-theme="light"] [class*="text-slate-4"]{ color:#6b6084 !important; }
        [data-theme="light"] [class*="text-slate-5"]{ color:#847998 !important; }
        [data-theme="light"] [class*="text-slate-6"]{ color:#948aa8 !important; }
                [data-theme="light"] [style*="color: rgb(245, 158, 11)"]{ color:#b45309 !important; }
        [data-theme="light"] [style*="color: rgb(16, 185, 129)"]{ color:#047857 !important; }
        [data-theme="light"] [style*="color: rgb(59, 130, 246)"]{ color:#1d4ed8 !important; }
        [data-theme="light"] [class*="bg-white/"]{ background-color:rgba(43,36,64,.045) !important; }
        [data-theme="light"] [class*="border-white/"]{ border-color:rgba(43,36,64,.12) !important; }
        [data-theme="light"] [class*="bg-black"]{ background-color:rgba(255,255,255,.55) !important; }
        [data-theme="light"] input, [data-theme="light"] textarea, [data-theme="light"] select{ color:#241f38; }
        [data-theme="light"] ::placeholder{ color:#a89dbe !important; opacity:1; }
        /* ---------- Light theme v1.5: strong contrast everywhere ---------- */
        [data-theme="light"]{ color:#1f1a30; background:#f4f1fa; }
        [data-theme="light"] .glass-panel{ background:linear-gradient(160deg, rgba(255,255,255,.96), rgba(250,248,253,.92) 60%, rgba(255,255,255,.95)); border-color:rgba(43,36,64,.18); box-shadow:0 8px 24px rgba(90,70,140,.16), inset 0 1px 0 rgba(255,255,255,.9); }
        [data-theme="light"] .glass-strong{ background:linear-gradient(165deg, rgba(255,255,255,.98), rgba(246,242,252,.96)); border-color:rgba(43,36,64,.20); box-shadow:0 8px 24px rgba(90,70,140,.20), inset 0 1px 0 rgba(255,255,255,.95); }
        [data-theme="light"] .glass-sheen{ opacity:.25; }
        [data-theme="light"] [class*="text-white"]{ color:#1f1a30 !important; }
        [data-theme="light"] [class*="text-slate-1"]{ color:#2b2440 !important; }
        [data-theme="light"] [class*="text-slate-2"]{ color:#352d4d !important; }
        [data-theme="light"] [class*="text-slate-3"]{ color:#40365c !important; }
        [data-theme="light"] [class*="text-slate-4"]{ color:#4d4268 !important; }
        [data-theme="light"] [class*="text-slate-5"]{ color:#574b73 !important; }
        [data-theme="light"] [class*="text-slate-6"]{ color:#5f537c !important; }
        [data-theme="light"] [class*="text-fuchsia-3"]{ color:#86198f !important; }
        [data-theme="light"] [class*="text-cyan-3"]{ color:#155e75 !important; }
        [data-theme="light"] [class*="text-rose-3"], [data-theme="light"] [class*="text-rose-4"]{ color:#be123c !important; }
        [data-theme="light"] [class*="text-pink-4"]{ color:#be185d !important; }
        [data-theme="light"] [class*="text-emerald-4"]{ color:#047857 !important; }
        [data-theme="light"] [class*="text-red-4"]{ color:#b91c1c !important; }
        [data-theme="light"] [class*="hover:text-white"]:hover{ color:#1f1a30 !important; }
        /* Inline pale colors (serialized by the browser as rgb()) */
        [data-theme="light"] [style*="color: rgb(234, 180, 242)"], [data-theme="light"] [style*="color: rgb(245, 208, 254)"]{ color:#701a75 !important; }
        [data-theme="light"] [style*="color: rgb(103, 232, 249)"], [data-theme="light"] [style*="color: rgb(34, 211, 238)"]{ color:#0e7490 !important; }
        [data-theme="light"] [style*="color: rgb(148, 163, 184)"]{ color:#475569 !important; }
        [data-theme="light"] [style*="color: rgb(203, 213, 225)"], [data-theme="light"] [style*="color: rgb(226, 232, 240)"], [data-theme="light"] [style*="color: rgb(221, 227, 239)"], [data-theme="light"] [style*="color: rgb(204, 212, 228)"], [data-theme="light"] [style*="color: rgb(185, 195, 214)"]{ color:#3f3757 !important; }
        [data-theme="light"] [class*="bg-white/"]{ background-color:rgba(43,36,64,.07) !important; }
        [data-theme="light"] [class*="border-white/"]{ border-color:rgba(43,36,64,.22) !important; }
        [data-theme="light"] [class*="bg-black"]{ background-color:rgba(43,36,64,.08) !important; }
        [data-theme="light"] [class*="120814"]{ background-color:#ffffff !important; color:#241f38 !important; }
        [data-theme="light"] input, [data-theme="light"] textarea, [data-theme="light"] select{ color:#1f1a30 !important; background-color:rgba(255,255,255,.92); border-color:rgba(43,36,64,.28); }
        [data-theme="light"] ::placeholder{ color:#6a5f86 !important; opacity:1; }
        [data-theme="light"] option{ background:#ffffff; color:#1f1a30; }
        /* Nav pill, sub-nav chips, sidebar */
        [data-theme="light"] .lf-bottomnav-bar{ background:linear-gradient(165deg, rgba(255,255,255,.98), rgba(244,240,251,.97)); border:1px solid rgba(43,36,64,.22); }
        [data-theme="light"] .lf-bottomnav-bar .nav-pill{ background:linear-gradient(150deg, rgba(192,38,211,.28), rgba(219,39,119,.20)) !important; border-color:rgba(134,25,143,.45) !important; }
        [data-theme="light"] .lf-chip{ color:#352d4d !important; border-color:rgba(43,36,64,.22) !important; }
        [data-theme="light"] .lf-subnav{ border:1px solid rgba(43,36,64,.18); }
        /* Saturated gradient buttons keep white text on a darker gradient */
        [data-theme="light"] button[class*="bg-gradient"]{ background-image:linear-gradient(135deg,#a21caf,#be185d) !important; color:#ffffff !important; }
        [data-theme="light"] button[class*="bg-gradient"] [class*="text-white"]{ color:#ffffff !important; }

      `}</style>

      {settings.theme === "dark" ? <GalaxyBackground /> : <LightBackground />}

      {/* Desktop sidebar — replaces the bottom nav when there's room for it */}
      <div className="hidden lg:flex flex-col w-56 shrink-0 h-screen sticky top-0 px-4 py-6 z-10 glass-strong lg:rounded-none lg:border-l lg:border-t-0 lg:border-b-0 lg:border-r-0">
        <div className="flex items-center gap-2 px-2 mb-8">
          <img src="./logo.svg" alt="" className="w-8 h-8 rounded-lg" />
          <span className="font-extrabold text-lg">{lang === "fa" ? "زندگی‌آرام" : "LifeFlow"}</span>
        </div>
        <nav className="flex flex-col gap-1 relative overflow-y-auto">
          {NAV_BRANCHES.map((b) => {
            const branchActive = activeBranch.id === b.id;
            const open = openBranch === b.id;
            const single = b.children.length === 1 && b.id !== "more";
            return (
              <div key={b.id}>
                <button onClick={() => single ? goBranch(b) : (open ? setOpenBranch(null) : goBranch(b))}
                  className="lf-btn w-full flex items-center gap-3 px-3 py-2.5 rounded-xl text-sm font-bold relative z-[1]"
                  style={{ background: branchActive ? "rgba(192,38,211,.14)" : "transparent", color: branchActive ? "var(--lf-t1)" : "var(--lf-soft)", border: branchActive ? "1px solid rgba(192,38,211,.22)" : "1px solid transparent" }}>
                  <Ic name={b.icon} size={18} /> {t(b.labelKey, lang)}
                  {!single && <Ic name="chevron-down" size={15} className="lf-chevron" style={{ marginInlineStart: "auto", transform: open ? "rotate(180deg)" : "none", opacity: .7 }} />}
                </button>
                {!single && (
                  <div className="lf-branch-children" style={{ maxHeight: open ? `${(b.children.length + (b.id === "more" ? 2 : 0)) * 42 + 8}px` : "0px", opacity: open ? 1 : 0 }}>
                    <div className="flex flex-col gap-0.5 py-1" style={{ paddingInlineStart: 18, marginInlineStart: 21, borderInlineStart: "1px solid rgba(255,255,255,.10)" }}>
                      {b.children.map((n) => {
                        const active = tab === n.id;
                        return (
                          <button key={n.id} onClick={() => navigate(n.id)} className="lf-btn flex items-center gap-2.5 px-3 py-2 rounded-lg text-[13px] font-medium text-start"
                            style={{ background: active ? "linear-gradient(150deg, rgba(192,38,211,.30), rgba(219,39,119,.20))" : "transparent", color: active ? "var(--lf-t2)" : "var(--lf-muted)", boxShadow: active ? "inset 0 1px 0 rgba(255,255,255,.18), 0 4px 14px rgba(192,38,211,.25)" : "none" }}>
                            <Ic name={n.icon} size={15} /> {t(n.labelKey, lang)}
                          </button>
                        );
                      })}
                      {b.id === "more" && (<>
                        <button onClick={() => setShowBackupModal(true)} className="lf-btn flex items-center gap-2.5 px-3 py-2 rounded-lg text-[13px] font-medium text-start text-slate-400">
                          <Ic name="folder" size={15} /> {t("backup_manager", lang)}
                        </button>
                        <button onClick={() => setShowSettings(true)} className="lf-btn flex items-center gap-2.5 px-3 py-2 rounded-lg text-[13px] font-medium text-start text-slate-400">
                          <Ic name="settings" size={15} /> {t("settings", lang)}
                        </button>
                      </>)}
                    </div>
                  </div>
                )}
              </div>
            );
          })}
        </nav>
        <button onClick={() => setShowAdd(true)} className="mt-6 flex items-center justify-center gap-2 rounded-xl py-2.5 font-bold text-sm text-white" style={{ background: "linear-gradient(135deg,#C026D3,#DB2777)", boxShadow: "0 6px 20px rgba(192,38,211,.35), inset 0 1px 0 rgba(255,255,255,.3)" }}>
          <Ic name="plus" size={16} /> {t("add_task", lang)}
        </button>
        <div className="mt-auto flex items-center gap-1.5 px-2 text-pink-400 text-sm font-bold">
          <Ic name="flame" size={15} color="#DB2777" /> {streak} روز استریک
        </div>
      </div>

      <div className="lf-content w-full lg:flex-1 mx-auto px-4 lg:px-10 pt-8 lg:pt-8 pb-28 lg:pb-14 relative z-10">
        <div className="flex items-center justify-between mb-6">
          <div><h1 className="text-xl font-extrabold tracking-tight lg:hidden">{lang === "fa" ? "زندگی‌آرام" : "LifeFlow"}</h1><p className="text-slate-400 text-xs mt-0.5">{getPersianDateLabel(now)}</p></div>
          <div className="flex items-center gap-2">
            <button onClick={() => setSearchOpen(true)} className="w-8 h-8 rounded-full bg-white/[0.05] border border-white/10 flex items-center justify-center"><Ic name="search" size={14} className="text-slate-300" /></button>
            <button onClick={() => setShowBackupModal(true)} className="w-8 h-8 rounded-full bg-white/[0.05] border border-white/10 flex items-center justify-center" title={t("backup_manager", lang)}><Ic name="folder" size={14} className="text-slate-300" /></button>
            <button onClick={() => setShowSettings(true)} className="w-8 h-8 rounded-full bg-white/[0.05] border border-white/10 flex items-center justify-center lg:hidden" title={t("settings", lang)}><Ic name="settings" size={14} className="text-slate-300" /></button>
            <div className="flex items-center gap-1.5 bg-white/[0.05] border border-white/10 rounded-full px-3 py-1.5 lg:hidden"><Ic name="flame" size={15} color="#DB2777" /><span className="text-sm font-bold text-pink-400">{streak}</span></div>
          </div>
        </div>

        {(activeBranch.children.length > 1 || activeBranch.id === "more") && (
          <div className="lf-subnav glass-strong relative">
            <div className="glass-sheen" />
            {activeBranch.children.map((n) => {
              const active = tab === n.id;
              return (
                <button key={n.id} onClick={() => navigate(n.id)} className="lf-btn lf-chip relative z-[1]"
                  style={{ background: active ? "linear-gradient(150deg, rgba(192,38,211,.34), rgba(219,39,119,.24))" : "rgba(255,255,255,.04)", color: active ? "var(--lf-t2)" : "var(--lf-soft)", border: active ? "1px solid rgba(234,180,242,.35)" : "1px solid rgba(255,255,255,.07)", boxShadow: active ? "inset 0 1px 0 rgba(255,255,255,.22), 0 6px 18px rgba(192,38,211,.28)" : "none" }}>
                  <Ic name={n.icon} size={15} /> {t(n.labelKey, lang)}
                </button>
              );
            })}
            {activeBranch.id === "more" && (<>
              <button onClick={() => setShowBackupModal(true)} className="lf-btn lf-chip relative z-[1] text-slate-300" style={{ background: "rgba(255,255,255,.04)", border: "1px solid rgba(255,255,255,.07)" }}>
                <Ic name="folder" size={15} /> {t("backup_manager", lang)}
              </button>
              <button onClick={() => setShowSettings(true)} className="lf-btn lf-chip relative z-[1] text-slate-300" style={{ background: "rgba(255,255,255,.04)", border: "1px solid rgba(255,255,255,.07)" }}>
                <Ic name="settings" size={15} /> {t("settings", lang)}
              </button>
            </>)}
          </div>
        )}

        <PageTransition pageKey={tab}>
        {tab === "dashboard" && (
          <div className="lf-dash lg:grid lg:grid-cols-3 lg:gap-6 lg:items-start space-y-5 lg:space-y-0">
            <div className="lg:col-span-2 space-y-5">
              <GlassCard className="p-5 flex flex-col items-center"><DayArc tasks={todaysPlan} lang={lang} /></GlassCard>
              <div className="flex gap-3">
                <StatPill icon="clipboard" label="تسک امروز" value={`${todayDone}/${tasks.length}`} color="#C026D3" />
                <StatPill icon="book-open" label="مطالعه" value="۴۵ د" color="#22D3EE" />
              </div>
              <div className="hidden lg:block"><WeeklyOverviewChart goals={goals} tasks={tasks} /></div>
              {urgentImportant.length > 0 && (
                <GlassCard className="p-4">
                  <div className="flex items-center gap-2 mb-1"><span className="w-2 h-2 rounded-full bg-[#C026D3]" /><p className="text-sm font-bold text-rose-300">{t("urgent_important", lang)}</p></div>
                  {urgentImportant.map((task) => <TaskRow key={task.id} task={task} onToggle={toggleTask} onSchedule={scheduleTask} onDelete={deleteTask} onEdit={setEditingTask} onAddProgress={addTaskProgress} />)}
                </GlassCard>
              )}
              <TodayHabitsCard habits={habits} setHabits={setHabits} onOpenHabits={() => navigate("habits")} />
              <GcalEventList events={eventsOnDay(gcal.events, now)} title="رویدادهای امروز (تقویم گوگل)" />
              <GlassCard className="p-4">
                <div className="flex items-center justify-between mb-2"><p className="text-sm font-bold text-slate-200">{t("todays_plan", lang)}</p><button onClick={() => navigate("tasks")} className="text-[11px] text-fuchsia-300 flex items-center gap-0.5">{t("see_all", lang)} <Ic name="chevron-left" size={13} /></button></div>
                {tasks.length === 0 && <p className="text-xs text-slate-500 text-center py-3">{t("no_tasks_yet", lang)}</p>}
                {tasks.length > 0 && todaysPlan.length === 0 && <p className="text-xs text-slate-500 text-center py-3">{t("no_tasks_today", lang)}</p>}
                {todaysPlan.slice(0, 4).map((task) => <TaskRow key={task.id} task={task} onToggle={toggleTask} onSchedule={scheduleTask} onDelete={deleteTask} onEdit={setEditingTask} onAddProgress={addTaskProgress} />)}
              </GlassCard>
            </div>
            <div className="space-y-5">
              <JournalCard journal={journal} setJournal={setJournal} />
              <GamificationCard stats={stats} streak={streak} />
              <AiSummaryCard stats={stats} streak={streak} lang={lang} onOpenSettings={() => setShowSettings(true)} onOpenChat={() => setAiChatOpen(true)} />
            </div>
          </div>
        )}

        {tab === "tasks" && (
          <div className="space-y-4">
            <div className="flex gap-1.5 overflow-x-auto pb-1">
              {[["list", "لیست", "clipboard"], ["matrix", "ماتریس", "grid"], ["kanban", "کانبان", "columns"], ["timeline", "زمان‌بندی", "clock"]].map(([id, label, Icon]) => (
                <button key={id} onClick={() => setView(id)} className="shrink-0 flex items-center gap-1.5 rounded-xl px-3 py-2 text-xs font-medium border"
                  style={{ borderColor: view === id ? "#C026D3" : "rgba(255,255,255,.1)", background: view === id ? "rgba(192,38,211,.15)" : "rgba(255,255,255,.03)", color: view === id ? "var(--lf-t1)" : "var(--lf-muted)" }}>
                  <Ic name={Icon} size={13} /> {label}
                </button>
              ))}
            </div>
            {view === "list" && <GlassCard className="p-4">{tasks.length === 0 && <p className="text-xs text-slate-500 text-center py-4">هنوز تسکی اضافه نکردی — با دکمه‌ی افزودن شروع کن</p>}{tasks.map((t) => <TaskRow key={t.id} task={t} onToggle={toggleTask} onSchedule={scheduleTask} onDelete={deleteTask} onEdit={setEditingTask} onAddProgress={addTaskProgress} />)}</GlassCard>}
            {view === "matrix" && <EisenhowerBoard tasks={tasks} onToggle={toggleTask} onDelete={deleteTask} />}
            {view === "kanban" && <KanbanBoard tasks={tasks} onMove={moveTask} onDelete={deleteTask} />}
            {view === "timeline" && <TimelineView tasks={tasks} onSchedule={scheduleTask} onSuggest={suggestSchedule} />}
          </div>
        )}

        {tab === "habits" && <HabitsHub habits={habits} setHabits={setHabits} />}
        {tab === "planning" && <PlanningHub planning={planning} setPlanning={setPlanning} goals={goals} setGoals={setGoals} />}
        {tab === "calendar" && <CalendarViews tasks={tasks} onSchedule={scheduleTask} onEdit={setEditingTask} gcalEvents={gcal.events} />}
        {tab === "study" && <StudyHub books={books} videos={videos} podcasts={podcasts} setBooks={setBooks} setVideos={setVideos} setPodcasts={setPodcasts} />}
        {tab === "fitness" && <FitnessHub exercises={exercises} setExercises={setExercises} />}
        {tab === "learning" && <LearningHub projects={projects} setProjects={setProjects} tasks={tasks} onAddProgress={addTaskProgress} saveTask={saveTask} deleteTask={deleteTask} />}
        {tab === "pomodoro" && <PomodoroHub pomodoro={pomodoro} setPomodoro={setPomodoro} tasks={tasks} onAddProgress={addTaskProgress} lang={lang} notifSettings={settings.notifications} />}
        {tab === "notes" && <NotesHub noteLists={noteLists} setNoteLists={setNoteLists} journal={journal} setJournal={setJournal} lang={lang} />}
        </PageTransition>
      </div>

      {showGlobalFab && (
        <button onClick={() => setShowAdd(true)} className="lf-fab fixed bottom-24 left-1/2 -translate-x-1/2 lg:hidden w-14 h-14 rounded-full flex items-center justify-center shadow-[0_8px_24px_rgba(192,38,211,.5)] z-30" style={{ background: "linear-gradient(135deg,#C026D3,#DB2777)" }}>
          <Ic name="plus" size={24} color="white" />
        </button>
      )}

      <div className="fixed bottom-0 left-0 right-0 z-20 lg:hidden">
        <div className="lf-bottomnav-inner mx-auto px-3 pb-4">
          <div className="lf-bottomnav-bar glass-strong flex items-center justify-between relative overflow-hidden">
            <div className="glass-sheen" />
            <div className="nav-pill absolute z-0"
              style={{
                width: `calc(${100 / NAV_BRANCHES.length}% - 4px)`,
                ...(langDir === "rtl" ? { right: 6 } : { left: 6 }),
                transform: `translateX(${(langDir === "rtl" ? -1 : 1) * NAV_BRANCHES.findIndex((b) => b.id === activeBranch.id) * 100}%)`,
                background: "linear-gradient(150deg, rgba(192,38,211,.34), rgba(219,39,119,.24))",
                border: "1px solid rgba(234,180,242,.38)",
                boxShadow: "0 6px 20px rgba(192,38,211,.35), inset 0 1px 0 rgba(255,255,255,.28)",
              }} />
            {NAV_BRANCHES.map((b) => {
              const active = activeBranch.id === b.id;
              return (
                <button key={b.id} onClick={() => goBranch(b)} className="lf-btn relative z-[1] flex flex-col items-center gap-1 px-2 py-2 flex-1">
                  <Ic name={b.icon} size={21} color={active ? "var(--lf-t2)" : "var(--lf-soft)"} />
                  <span className="lf-branch-label" style={{ color: active ? "var(--lf-t2)" : "var(--lf-soft)" }}>{t(b.labelKey, lang)}</span>
                </button>
              );
            })}
          </div>
        </div>
      </div>

      {(showAdd || editingTask) && (showGlobalFab || tab === "calendar" || tab === "pomodoro") && (
        <AddTaskModal onClose={() => { setShowAdd(false); setEditingTask(null); }} onAdd={saveTask} initialTask={editingTask} />
      )}
      {searchOpen && (
        <GlobalSearchModal onClose={() => setSearchOpen(false)} onNavigate={navigate}
          tasks={tasks} books={books} videos={videos} podcasts={podcasts} exercises={exercises} projects={projects} habits={habits} />
      )}
      {showBackupModal && (
        <BackupModal
          onClose={() => setShowBackupModal(false)}
          currentData={{ tasks, books, videos, podcasts, exercises, projects, planning, goals, journal, noteLists, pomodoro, habits }}
          onRestore={restoreBackup}
          onDownload={exportData}
          onImportPlan={importDailyPlan}
        />
      )}
      {aiChatOpen && <AiChatModal onClose={() => setAiChatOpen(false)} onOpenSettings={() => setShowSettings(true)} />}
      {pendingPlan && (
        <ModalShell title="وارد کردن برنامه روزانه" onClose={() => { setPendingPlan(null); window.history.replaceState(null, "", window.location.pathname + window.location.search); }}
          footer={(
            <div className="flex gap-2">
              <button onClick={() => {
                importDailyPlan(pendingPlan);
                setPendingPlan(null);
                window.history.replaceState(null, "", window.location.pathname + window.location.search);
                navigate("dashboard");
              }} className="flex-1 rounded-xl py-3 font-bold text-sm bg-gradient-to-l from-[#C026D3] to-[#DB2777] text-white">اضافه کن</button>
              <button onClick={() => { setPendingPlan(null); window.history.replaceState(null, "", window.location.pathname + window.location.search); }}
                className="px-5 rounded-xl bg-white/[0.05] border border-white/10 text-slate-300 text-sm">نه</button>
            </div>
          )}>
          <p className="text-xs text-slate-300 leading-6 mb-3">
            یه برنامه روزانه برای {pendingPlan.planDate} رسید ({pendingPlan.tasks.length} تسک). به تسک‌هات اضافه بشه؟
          </p>
          <div className="space-y-1.5">
            {pendingPlan.tasks.map((t) => (
              <div key={t.id} className="flex items-center gap-2 rounded-lg px-2.5 py-2 bg-white/[0.03] border border-white/[0.06]">
                {t.time && <span className="text-[10px] text-cyan-300 font-bold" dir="ltr">{t.time}</span>}
                <span className="text-xs text-slate-100 flex-1 truncate">{t.title}</span>
                <span className="text-[10px] text-slate-500">{t.duration}د</span>
              </div>
            ))}
          </div>
        </ModalShell>
      )}
      {showSettings && (
        <SettingsModal
          onClose={() => setShowSettings(false)}
          settings={settings}
          onChangeSettings={setSettings}
          gcal={gcal}
          setGcal={setGcal}
        />
      )}
    </div>
  );
}

// Exposed as a global so this exact same file can be reused, unmodified, by the
// Obsidian plugin build (see lifeflow-obsidian-plugin/) — it just imports this
// file for its side effects and then reads window.LifeFlowApp off of it.
if (typeof window !== "undefined") {
  window.LifeFlowApp = LifeFlowApp;
  const __rootEl = document.getElementById("root");
  if (__rootEl) {
    const root = ReactDOM.createRoot(__rootEl);
    root.render(<LifeFlowApp />);
  }
}
