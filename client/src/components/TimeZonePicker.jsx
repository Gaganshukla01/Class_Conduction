import { useMemo } from "react";
import { Globe } from "lucide-react";
import { shortZoneName, timeZoneOptions } from "../utils/tz";

// Choose a time zone ("EST", "IST", "Europe/Paris" ...). Class times are shown in this zone.
export default function TimeZonePicker({ value, onChange, className = "", id }) {
  const { common, rest } = useMemo(timeZoneOptions, []);
  const known = value && ![...common, ...rest].some((o) => o.value === value);
  return (
    <div className={className}>
      <div className="relative">
        <Globe size={16} className="absolute left-3 top-1/2 -translate-y-1/2 text-gray-300 pointer-events-none" />
        <select id={id} value={value} onChange={(e) => onChange(e.target.value)} className="w-full pl-9 pr-3 py-3 rounded-xl bg-white/10 border border-white/20 text-white focus:outline-none focus:ring-2 focus:ring-cyan-400 appearance-none">
          {known && <option value={value} className="text-black">{value}</option>}
          <optgroup label="Common" className="text-black">
            {common.map((o) => <option key={o.value} value={o.value} className="text-black">{o.label}</option>)}
          </optgroup>
          {rest.length > 0 && (
            <optgroup label="All time zones" className="text-black">
              {rest.map((o) => <option key={o.value} value={o.value} className="text-black">{o.label}</option>)}
            </optgroup>
          )}
        </select>
      </div>
      <p className="text-xs text-gray-400 mt-1.5">Class times are shown in <strong className="text-gray-200">{shortZoneName(value)}</strong>. Classes are scheduled in India time (IST) and converted automatically.</p>
    </div>
  );
}
