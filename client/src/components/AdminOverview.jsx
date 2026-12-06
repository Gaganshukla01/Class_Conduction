import { useCallback, useContext, useEffect, useState } from "react";
import axios from "axios";
import { toast } from "react-toastify";
import { Area, AreaChart, Bar, BarChart, CartesianGrid, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import { AlertTriangle, Banknote, CalendarCheck, CalendarClock, CheckCircle2, Clock, GraduationCap, Loader2, RefreshCw, UserCheck, Users, Video, Wallet } from "lucide-react";
import { AppContent } from "../context/Context";
import { inr } from "../utils/money";

const tip = { background: "#0f172a", border: "1px solid rgba(255,255,255,.15)", borderRadius: 12, color: "#fff", fontSize: 12 };
const timeText = (hhmm = "") => {
  const [h, m] = String(hhmm).split(":").map(Number);
  if (Number.isNaN(h)) return hhmm;
  return `${((h + 11) % 12) + 1}:${String(m || 0).padStart(2, "0")} ${h >= 12 ? "PM" : "AM"}`;
};
const dayText = (d) => (d ? new Date(d).toLocaleDateString("en-IN", { timeZone: "UTC", weekday: "short", day: "numeric", month: "short" }) : "");
const greeting = () => { const h = new Date().getHours(); return h < 12 ? "Good morning" : h < 17 ? "Good afternoon" : "Good evening"; };
const STATE = { live: ["Live now", "bg-emerald-500/25 text-emerald-200"], later: ["Upcoming", "bg-sky-500/20 text-sky-200"], done: ["Finished", "bg-white/10 text-gray-300"] };

function Card({ title, icon: Icon, children, className = "", action }) {
  return (
    <section className={`rounded-2xl bg-white/10 border border-white/15 p-4 sm:p-5 min-w-0 ${className}`}>
      <div className="flex items-center justify-between gap-2 mb-3">
        <h2 className="font-semibold flex items-center gap-2 min-w-0">{Icon && <Icon size={17} className="text-cyan-300 shrink-0" />}<span className="truncate">{title}</span></h2>
        {action}
      </div>
      {children}
    </section>
  );
}
const Empty = ({ children }) => <p className="text-sm text-gray-400 py-4 text-center">{children}</p>;

// Home page of the admin / manager / teacher panel. Every number comes from GET /api/dashboard/overview.
export default function AdminOverview({ onGo = () => {} }) {
  const { backend_url, userData } = useContext(AppContent);
  const [d, setD] = useState(null);
  const [busy, setBusy] = useState(false);
  const isTeacher = userData?.userType === "teacher";

  const load = useCallback(async (manual) => {
    setBusy(true);
    try {
      const { data } = await axios.get(`${backend_url}/api/dashboard/overview`);
      setD(data.data);
    } catch (e) {
      if (manual || !d) toast.error(e.response?.data?.message || "Could not load the dashboard");
      setD((cur) => cur || { empty: true });
    } finally { setBusy(false); }
  }, [backend_url]); // eslint-disable-line

  useEffect(() => {
    load();
    const id = setInterval(() => document.visibilityState === "visible" && load(), 60000);
    return () => clearInterval(id);
  }, [load]);

  if (!d) return <div className="flex justify-center py-24"><Loader2 className="animate-spin text-gray-300" size={34} /></div>;
  if (d.empty) return <Empty>The dashboard could not be loaded. <button onClick={() => load(true)} className="underline text-cyan-300">Try again</button></Empty>;
  const k = d.kpis;
  const change = k.collectedLastMonth > 0 ? Math.round(((k.collectedThisMonth - k.collectedLastMonth) / k.collectedLastMonth) * 100) : null;

  const kpis = [
    { label: "Classes today", value: k.classesToday, sub: `${k.classesThisWeek} this week · ${k.upcomingClasses} upcoming`, icon: CalendarClock, grad: "from-sky-500 to-blue-600", go: "manageClasses" },
    { label: isTeacher ? "My students" : "Students", value: k.students, sub: isTeacher ? "enrolled in your classes" : `${k.newStudents30d} new in 30 days`, icon: Users, grad: "from-violet-500 to-fuchsia-600", go: "students" },
    { label: "Attendance (30 days)", value: k.attendanceRate30d == null ? "–" : `${k.attendanceRate30d}%`, sub: k.attendanceRateMonth == null ? "no class this month yet" : `${k.attendanceRateMonth}% this month · ${k.heldMonth} classes`, icon: UserCheck, grad: "from-emerald-500 to-teal-600", go: "classAttendence" },
    { label: "Collected this month", value: inr(k.collectedThisMonth), sub: change == null ? "payments recorded" : `${change >= 0 ? "▲" : "▼"} ${Math.abs(change)}% vs last month`, icon: Banknote, grad: "from-amber-500 to-orange-600", go: "paymentUpdate" },
    { label: "To collect", value: inr(k.outstandingAmount), sub: `${k.outstandingClasses} attended classes · ${k.studentsWithDues} students`, icon: Wallet, grad: "from-rose-500 to-pink-600", go: "paymentUpdate" },
    { label: "Attendance to mark", value: k.awaitingAttendance, sub: k.awaitingAttendance ? "classes held, not marked" : "all caught up", icon: CalendarCheck, grad: k.awaitingAttendance ? "from-yellow-500 to-amber-600" : "from-slate-500 to-slate-600", go: "classAttendence" },
  ];

  return (
    <div className="max-w-7xl mx-auto space-y-5">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="text-2xl sm:text-3xl font-bold">{greeting()}, {userData?.name?.split(" ")[0] || "there"} 👋</h1>
          <p className="text-sm text-gray-300">{new Date().toLocaleDateString("en-IN", { weekday: "long", day: "numeric", month: "long", year: "numeric" })} · live numbers from your classes, attendance and payments</p>
        </div>
        <button onClick={() => load(true)} disabled={busy} className="flex items-center gap-2 px-4 py-2 rounded-xl bg-white/10 hover:bg-white/20 text-sm disabled:opacity-60"><RefreshCw size={15} className={busy ? "animate-spin" : ""} /> Refresh</button>
      </div>

      <div className="grid gap-3 grid-cols-2 lg:grid-cols-3 xl:grid-cols-6">
        {kpis.map(({ label, value, sub, icon: Icon, grad, go }) => (
          <button key={label} onClick={() => onGo(go)} className={`text-left rounded-2xl p-3.5 sm:p-4 bg-gradient-to-br ${grad} shadow-lg min-w-0 hover:brightness-110 transition`}>
            <div className="flex items-center justify-between gap-2"><p className="text-xs sm:text-sm text-white/90 truncate">{label}</p><Icon size={16} className="text-white/80 shrink-0" /></div>
            <p className="text-2xl sm:text-3xl font-extrabold mt-1 truncate">{value}</p>
            <p className="text-[11px] text-white/85 line-clamp-2">{sub}</p>
          </button>
        ))}
      </div>

      <div className="grid gap-4 lg:grid-cols-3">
        <Card title="Today's classes" icon={Clock} className="lg:col-span-2" action={<button onClick={() => onGo("manageClasses")} className="text-xs text-cyan-300 hover:underline">All classes</button>}>
          {d.today.length === 0 ? <Empty>No class is scheduled for today.</Empty> : (
            <ul className="divide-y divide-white/10">
              {d.today.map((c) => (
                <li key={c.kind + c.id} className="py-3 flex flex-wrap items-center gap-3">
                  <div className="w-20 shrink-0 text-center rounded-xl bg-black/20 py-1.5"><p className="text-sm font-bold">{timeText(c.time)}</p><p className="text-[10px] text-gray-400">{c.duration}h</p></div>
                  <div className="min-w-0 flex-1">
                    <p className="font-medium truncate">{c.title}{c.kind !== "class" && <span className="ml-2 text-[10px] px-1.5 py-0.5 rounded-full bg-fuchsia-500/20 text-fuchsia-200">{c.kind === "substitute" ? "Substitute" : "Extra"}</span>}</p>
                    <p className="text-xs text-gray-400 truncate">{c.students.join(", ") || "No students"}</p>
                  </div>
                  <span className={`text-[11px] px-2 py-0.5 rounded-full ${STATE[c.state][1]}`}>{STATE[c.state][0]}</span>
                  {c.state === "done" && !c.attendanceMarked && c.kind === "class" && <button onClick={() => onGo("classAttendence")} className="text-[11px] px-2 py-1 rounded-lg bg-amber-500/20 text-amber-200 hover:bg-amber-500/30">Mark attendance</button>}
                  {c.state !== "done" && c.link && <a href={c.link} target="_blank" rel="noreferrer" className="flex items-center gap-1 text-xs px-3 py-1.5 rounded-lg bg-gradient-to-r from-emerald-500 to-cyan-600 font-semibold"><Video size={13} /> Join</a>}
                </li>
              ))}
            </ul>
          )}
        </Card>

        <Card title="Needs your attention" icon={AlertTriangle}>
          <div className="space-y-4">
            {d.attention.pendingApprovals > 0 && (
              <button onClick={() => onGo("approvals")} className="w-full flex items-center justify-between rounded-xl bg-violet-500/15 border border-violet-400/30 px-3 py-2.5 text-left hover:bg-violet-500/25">
                <span className="text-sm"><strong>{d.attention.pendingApprovals}</strong> account request{d.attention.pendingApprovals === 1 ? "" : "s"} waiting</span><span className="text-xs text-violet-200">Review →</span>
              </button>
            )}
            <div>
              <p className="text-xs uppercase tracking-wide text-gray-400 mb-1.5">Attendance not marked</p>
              {d.attention.awaitingAttendance.length === 0 ? <p className="text-sm text-emerald-300 flex items-center gap-1.5"><CheckCircle2 size={15} /> All classes are marked</p> : (
                <ul className="space-y-1.5">{d.attention.awaitingAttendance.slice(0, 4).map((c) => (
                  <li key={c.id} className="text-sm flex justify-between gap-2"><span className="truncate">{c.title} <span className="text-gray-400">· {c.students.join(", ")}</span></span><span className="text-xs text-gray-400 shrink-0">{dayText(c.date)}</span></li>
                ))}</ul>
              )}
            </div>
            <div>
              <p className="text-xs uppercase tracking-wide text-gray-400 mb-1.5">Low attendance (under 75%)</p>
              {d.attention.lowAttendance.length === 0 ? <p className="text-sm text-emerald-300 flex items-center gap-1.5"><CheckCircle2 size={15} /> Nobody is falling behind</p> : (
                <ul className="space-y-1.5">{d.attention.lowAttendance.slice(0, 4).map((s) => (
                  <li key={s.studentId} className="text-sm flex justify-between gap-2"><span className="truncate">{s.name}</span><span className="text-xs text-rose-300 shrink-0">{s.rate}% ({s.present}/{s.held})</span></li>
                ))}</ul>
              )}
            </div>
          </div>
        </Card>
      </div>

      <div className="grid gap-4 lg:grid-cols-3">
        <Card title="Fees collected - last 6 months" icon={Banknote} className="lg:col-span-2">
          <div className="h-60">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={d.charts.revenue} margin={{ top: 5, right: 8, left: -8, bottom: 0 }}>
                <CartesianGrid strokeDasharray="3 3" stroke="rgba(255,255,255,.08)" />
                <XAxis dataKey="label" stroke="#9ca3af" fontSize={12} />
                <YAxis stroke="#9ca3af" fontSize={12} tickFormatter={(v) => (v >= 1000 ? `${v / 1000}k` : v)} />
                <Tooltip contentStyle={tip} formatter={(v) => [inr(v), "Collected"]} cursor={{ fill: "rgba(255,255,255,.06)" }} />
                <Bar dataKey="amount" fill="#34d399" radius={[6, 6, 0, 0]} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </Card>

        <Card title="Who owes the most" icon={Wallet} action={<button onClick={() => onGo("paymentUpdate")} className="text-xs text-cyan-300 hover:underline">Payments</button>}>
          {d.attention.duesTop.length === 0 ? <Empty>No pending fees. 🎉</Empty> : (
            <ul className="space-y-2">{d.attention.duesTop.map((s) => (
              <li key={s.studentId} className="flex items-center justify-between gap-2 text-sm"><span className="truncate">{s.name}</span><span className="font-semibold text-rose-300 shrink-0">{inr(s.amount)}</span></li>
            ))}</ul>
          )}
          <p className="text-[11px] text-gray-500 mt-3">Fees are counted for classes the student attended.</p>
        </Card>
      </div>

      <div className="grid gap-4 lg:grid-cols-3">
        <Card title="Classes held vs attended - last 8 weeks" icon={GraduationCap} className="lg:col-span-2">
          <div className="h-56">
            <ResponsiveContainer width="100%" height="100%">
              <AreaChart data={d.charts.weekly} margin={{ top: 5, right: 8, left: -20, bottom: 0 }}>
                <CartesianGrid strokeDasharray="3 3" stroke="rgba(255,255,255,.08)" />
                <XAxis dataKey="label" stroke="#9ca3af" fontSize={12} />
                <YAxis stroke="#9ca3af" fontSize={12} allowDecimals={false} />
                <Tooltip contentStyle={tip} />
                <Area type="monotone" dataKey="held" name="Held" stroke="#60a5fa" fill="#60a5fa33" strokeWidth={2} />
                <Area type="monotone" dataKey="attended" name="Attended" stroke="#34d399" fill="#34d39933" strokeWidth={2} />
              </AreaChart>
            </ResponsiveContainer>
          </div>
        </Card>

        <Card title="Recent payments" icon={Banknote}>
          {d.recent.payments.length === 0 ? <Empty>No payment recorded yet.</Empty> : (
            <ul className="space-y-2.5">{d.recent.payments.map((p) => (
              <li key={p.receiptNo} className="flex items-center justify-between gap-2 text-sm">
                <span className="min-w-0"><span className="block truncate">{p.student}</span><span className="block text-[11px] text-gray-400">{p.receiptNo} · {new Date(p.at).toLocaleDateString("en-IN", { day: "numeric", month: "short" })}</span></span>
                <span className="font-semibold text-emerald-300 shrink-0">{inr(p.amount)}</span>
              </li>
            ))}</ul>
          )}
        </Card>
      </div>

      {d.charts.courses.length > 0 && (
        <Card title="Courses at a glance" icon={GraduationCap}>
          <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-3">
            {d.charts.courses.map((c) => (
              <div key={c.name} className="rounded-xl bg-black/20 px-3 py-2.5 flex items-center justify-between gap-2">
                <span className="truncate font-medium">{c.name}</span>
                <span className="text-xs text-gray-300 shrink-0">{c.students} student{c.students === 1 ? "" : "s"} · {c.classes} classes</span>
              </div>
            ))}
          </div>
        </Card>
      )}
    </div>
  );
}
