import mongoose from "mongoose";
import classSchedule from "../model/classesScheduleDetails.js";
import ExtraClass from "../model/extraClassModel.js";
import userModel from "../model/userModel.js";
import courseModel from "../model/courseModel.js";
import { Payment } from "../model/paymentModel.js";
import { studentScope, inScope, classFilterFor } from "../services/scope.js";
import { classStart, classEnd } from "../utils/time.js";
import { accountStatusOf } from "../config/roles.js";

const TZ_OFFSET_MIN = Number(process.env.APP_TZ_OFFSET_MINUTES ?? 330);
const DAY = 24 * 3600 * 1000;
const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
const valid = (id) => mongoose.Types.ObjectId.isValid(id);
const APPROVED = { accountStatus: { $nin: ["pending", "rejected"] } };

// institute-local "now" as a UTC-based Date (so getUTC* returns the institute's wall clock)
const localNow = () => new Date(Date.now() + TZ_OFFSET_MIN * 60000);
const dayStartUTC = (d) => Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate());
const monthKeyOf = (d) => `${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, "0")}`;
const mondayOf = (ms) => { const d = new Date(ms); const dow = (d.getUTCDay() + 6) % 7; return ms - dow * DAY; };
const hhmm = (t) => String(t || "");

// GET /api/dashboard/overview  - everything the admin / manager / teacher home page shows, computed from the real data
export const overview = async (req, res) => {
  try {
    const user = req.user;
    const now = new Date();
    const ln = localNow();
    const todayMs = dayStartUTC(ln);
    const weekStartMs = mondayOf(todayMs);
    const thisMonthKey = monthKeyOf(ln);
    const monthStartMs = Date.UTC(ln.getUTCFullYear(), ln.getUTCMonth(), 1);
    const since = new Date(todayMs - 200 * DAY); // history window for the charts

    const scope = await studentScope(user); // null = everyone
    const classFilter = classFilterFor(user);

    const classes = await classSchedule
      .find({ ...classFilter, classDate: { $gte: since } })
      .select("className classDate classTime classDuration classLink classRate paid attendance attendanceMarkedAt studentsEnrolled instructorId substitution")
      .lean();
    const extras = await ExtraClass.find({ classDate: { $gte: new Date(todayMs) }, status: "scheduled", ...(user.userType === "teacher" ? { $or: [{ instructorId: String(user._id) }, { createdBy: String(user._id) }] } : {}) })
      .select("title classDate classTime classDuration classLink studentsEnrolled type")
      .lean();

    // names
    const ids = new Set();
    classes.forEach((c) => (c.studentsEnrolled || []).forEach((s) => inScope(scope, s) && ids.add(String(s))));
    extras.forEach((c) => (c.studentsEnrolled || []).forEach((s) => ids.add(String(s))));
    const names = new Map((await userModel.find({ _id: { $in: [...ids].filter(valid) } }).select("name").lean()).map((u) => [String(u._id), u.name]));

    // ---------- classes: today / this week / needs attention
    const held = []; // already took place
    const today = [];
    let thisWeek = 0, upcoming = 0, awaiting = [];
    const perStudent = new Map(); // studentId -> { held, present, last30 }
    const dueByStudent = new Map();
    const weeks = new Map(); // monday ms -> { held, attended }
    for (let i = 7; i >= 0; i--) weeks.set(weekStartMs - i * 7 * DAY, { held: 0, attended: 0 });
    const courseMix = new Map();
    let held30 = 0, present30 = 0, heldMonth = 0, presentMonth = 0, attendedUnpaidAmount = 0, attendedUnpaidCount = 0;

    for (const c of classes) {
      const start = classStart(c);
      const end = classEnd(c);
      const dayMs = new Date(c.classDate).getTime();
      const enrolled = (c.studentsEnrolled || []).map(String).filter((s) => inScope(scope, s));
      const isHeld = start <= now;
      const present = c.attendance === "Present";
      const marked = Boolean(c.attendanceMarkedAt) || present;

      const mix = courseMix.get(c.className) || { name: c.className, classes: 0, students: new Set() };
      mix.classes += 1; enrolled.forEach((s) => mix.students.add(s)); courseMix.set(c.className, mix);

      if (dayMs === todayMs) {
        today.push({
          id: String(c._id), kind: "class", title: c.className, time: hhmm(c.classTime), duration: c.classDuration, link: c.classLink,
          students: enrolled.map((s) => names.get(s) || "Student"), start, state: end <= now ? "done" : start <= now ? "live" : "later",
          attendanceMarked: marked, replaced: Boolean(c.substitution?.extraClassId),
        });
      }
      if (dayMs >= weekStartMs && dayMs < weekStartMs + 7 * DAY) thisWeek += 1;
      if (!isHeld) { upcoming += 1; continue; }

      held.push(c);
      const wk = weeks.get(mondayOf(dayMs));
      if (wk) { wk.held += 1; if (present) wk.attended += 1; }
      if (now - start <= 30 * DAY) { held30 += 1; if (present) present30 += 1; }
      if (dayMs >= monthStartMs) { heldMonth += 1; if (present) presentMonth += 1; }
      if (!marked) awaiting.push({ id: String(c._id), title: c.className, date: c.classDate, time: hhmm(c.classTime), students: enrolled.map((s) => names.get(s) || "Student"), start });
      for (const s of enrolled) {
        const p = perStudent.get(s) || { held: 0, present: 0 };
        p.held += 1; if (present) p.present += 1;
        perStudent.set(s, p);
        if (present && !c.paid) {
          const amount = Number(c.classRate) || 0;
          dueByStudent.set(s, (dueByStudent.get(s) || 0) + amount);
          attendedUnpaidAmount += amount; attendedUnpaidCount += 1;
        }
      }
    }
    // attended, unpaid EXTRA classes are fees to collect too
    {
      const pastExtras = await ExtraClass.find({ type: "extra", status: { $ne: "cancelled" }, classDate: { $gte: since, $lte: new Date(todayMs + DAY) }, ...(user.userType === "teacher" ? { $or: [{ instructorId: String(user._id) }, { createdBy: String(user._id) }] } : {}) })
        .select("title classDate classTime classRate studentsEnrolled attendance paidBy").lean();
      const latestRate = new Map();
      for (const c of classes) for (const sid of c.studentsEnrolled || []) {
        const key = `${sid}|${String(c.className).trim().toLowerCase()}`;
        const at = new Date(c.classDate).getTime();
        if (!latestRate.has(key) || latestRate.get(key).at < at) latestRate.set(key, { rate: Number(c.classRate) || 0, at });
      }
      for (const e of pastExtras) {
        if (classStart(e) > now) continue;
        for (const a of e.attendance || []) {
          const sid = String(a.studentId);
          if (a.status !== "Present" || !inScope(scope, sid) || (e.paidBy || []).some((p) => String(p.studentId) === sid)) continue;
          const amount = Number.isFinite(e.classRate) && e.classRate >= 0 ? e.classRate : latestRate.get(`${sid}|${String(e.title).trim().toLowerCase()}`)?.rate || 0;
          dueByStudent.set(sid, (dueByStudent.get(sid) || 0) + amount);
          attendedUnpaidAmount += amount; attendedUnpaidCount += 1;
        }
      }
      const missing = [...dueByStudent.keys()].filter((id) => !names.has(id) && valid(id));
      if (missing.length) (await userModel.find({ _id: { $in: missing } }).select("name").lean()).forEach((u) => names.set(String(u._id), u.name));
    }
    extras.filter((e) => new Date(e.classDate).getTime() === todayMs).forEach((e) => {
      const start = classStart(e), end = classEnd(e);
      today.push({ id: String(e._id), kind: e.type, title: e.title, time: hhmm(e.classTime), duration: e.classDuration, link: e.classLink, students: (e.studentsEnrolled || []).map((s) => names.get(String(s)) || "Student"), start, state: end <= now ? "done" : start <= now ? "live" : "later", attendanceMarked: false });
    });
    today.sort((a, b) => a.start - b.start);
    awaiting.sort((a, b) => b.start - a.start);

    // ---------- people
    const staffUsers = user.userType === "teacher" ? [] : await userModel.find({ userType: { $in: ["teacher", "manager", "admin"] }, ...APPROVED }).select("userType").lean();
    const studentFilter = { userType: "student", ...APPROVED };
    if (scope !== null) studentFilter._id = { $in: scope.filter(valid) };
    const students = await userModel.find(studentFilter).select("name").lean();
    const studentCount = students.length;
    const pendingApprovals = user.userType === "admin" ? await userModel.countDocuments({ accountStatus: "pending" }) : 0;
    const newThisMonth = user.userType === "teacher" ? 0 : students.filter((s) => s._id.getTimestamp().getTime() >= Date.now() - 30 * DAY).length;

    // ---------- attendance watch list: at least 3 classes held and attendance under 75%
    const lowAttendance = [...perStudent.entries()]
      .filter(([, p]) => p.held >= 3 && p.present / p.held < 0.75)
      .map(([id, p]) => ({ studentId: id, name: names.get(id) || "Student", rate: Math.round((p.present / p.held) * 100), held: p.held, present: p.present }))
      .sort((a, b) => a.rate - b.rate).slice(0, 6);

    // ---------- money
    const studentIds = students.map((s) => String(s._id));
    const payFilter = { status: "paid", createdAt: { $gte: new Date(Date.UTC(ln.getUTCFullYear(), ln.getUTCMonth() - 5, 1) - TZ_OFFSET_MIN * 60000) } };
    if (scope !== null) payFilter.studentId = { $in: studentIds };
    const payments = await Payment.find(payFilter).sort({ createdAt: -1 }).select("receiptNo studentId amount method createdAt recordedByName").lean();
    const revenue = new Map();
    for (let i = 5; i >= 0; i--) { const d = new Date(Date.UTC(ln.getUTCFullYear(), ln.getUTCMonth() - i, 1)); revenue.set(monthKeyOf(d), { label: `${MONTHS[d.getUTCMonth()]} ${String(d.getUTCFullYear()).slice(2)}`, amount: 0 }); }
    payments.forEach((p) => { const k = monthKeyOf(new Date(new Date(p.createdAt).getTime() + TZ_OFFSET_MIN * 60000)); if (revenue.has(k)) revenue.get(k).amount += p.amount; });
    const revenueSeries = [...revenue.values()];
    const collectedThisMonth = revenue.get(thisMonthKey)?.amount || 0;
    const lastKey = monthKeyOf(new Date(Date.UTC(ln.getUTCFullYear(), ln.getUTCMonth() - 1, 1)));
    const collectedLastMonth = revenue.get(lastKey)?.amount || 0;
    const payerNames = new Map((await userModel.find({ _id: { $in: [...new Set(payments.slice(0, 6).map((p) => p.studentId))].filter(valid) } }).select("name").lean()).map((u) => [String(u._id), u.name]));
    const duesTop = [...dueByStudent.entries()].map(([id, amount]) => ({ studentId: id, name: names.get(id) || "Student", amount })).sort((a, b) => b.amount - a.amount).slice(0, 6);

    const rate = (p, h) => (h ? Math.round((p / h) * 100) : null);
    res.status(200).json({
      success: true,
      data: {
        generatedAt: new Date(),
        role: user.userType,
        kpis: {
          students: studentCount,
          teachers: staffUsers.filter((u) => u.userType === "teacher").length,
          managers: staffUsers.filter((u) => u.userType === "manager").length,
          admins: staffUsers.filter((u) => u.userType === "admin").length,
          newStudents30d: newThisMonth,
          pendingApprovals,
          classesToday: today.length,
          classesThisWeek: thisWeek,
          upcomingClasses: upcoming,
          attendanceRate30d: rate(present30, held30),
          attendanceRateMonth: rate(presentMonth, heldMonth),
          heldMonth,
          collectedThisMonth,
          collectedLastMonth,
          outstandingAmount: attendedUnpaidAmount,
          outstandingClasses: attendedUnpaidCount,
          studentsWithDues: dueByStudent.size,
          awaitingAttendance: awaiting.length,
        },
        today,
        attention: {
          awaitingAttendance: awaiting.slice(0, 6),
          lowAttendance,
          duesTop,
          pendingApprovals,
        },
        charts: {
          revenue: revenueSeries,
          weekly: [...weeks.entries()].map(([ms, w]) => { const d = new Date(ms); return { label: `${d.getUTCDate()} ${MONTHS[d.getUTCMonth()]}`, held: w.held, attended: w.attended }; }),
          courses: [...courseMix.values()].map((c) => ({ name: c.name, classes: c.classes, students: c.students.size })).sort((a, b) => b.classes - a.classes).slice(0, 6),
        },
        recent: {
          payments: payments.slice(0, 6).map((p) => ({ receiptNo: p.receiptNo, amount: p.amount, method: p.method, at: p.createdAt, student: payerNames.get(p.studentId) || "Student" })),
        },
        courseCount: user.userType === "teacher" ? undefined : await courseModel.countDocuments(),
      },
    });
  } catch (error) {
    console.error("dashboard overview:", error);
    res.status(500).json({ success: false, message: "Could not load the dashboard." });
  }
};
