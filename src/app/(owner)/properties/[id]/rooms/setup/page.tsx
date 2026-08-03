"use client";

import { use, useEffect, useMemo, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import Link from "next/link";
import { useMutation } from "@tanstack/react-query";
import { api } from "@/lib/api";
import { Button } from "@/components/ui/Button";
import { Checkbox, Field, TextInput } from "@/components/ui/Field";
import { useToast } from "@/components/ui/Toast";

// ---------------- types + helpers ----------------
interface RoomType {
  id: string;
  name: string;
  beds: number;
  rent: number; // ₹ per bed / month
  has_ac: boolean;
  has_balcony: boolean;
  has_attached_bath: boolean;
  color: string;
}

interface Floor {
  name: string;
  short: string;
  count: number;
  rooms: (string | null)[]; // typeId per room slot
}

const DEFAULT_TYPES: RoomType[] = [
  { id: "t1", name: "Double sharing AC", beds: 2, rent: 8500, has_ac: true, has_balcony: false, has_attached_bath: true, color: "#3B5BDB" },
  { id: "t2", name: "Triple sharing AC", beds: 3, rent: 6500, has_ac: true, has_balcony: false, has_attached_bath: true, color: "#0CA678" },
  { id: "t3", name: "Single AC + balcony", beds: 1, rent: 13000, has_ac: true, has_balcony: true, has_attached_bath: true, color: "#E8590C" },
  { id: "t4", name: "Double non-AC", beds: 2, rent: 7000, has_ac: false, has_balcony: false, has_attached_bath: false, color: "#7048E8" },
];
const TYPE_COLORS = ["#1098AD", "#E03131", "#5C940D", "#9C36B5", "#0B7285", "#D9480F"];

const ordinal = (n: number) => {
  const s = ["th", "st", "nd", "rd"];
  const v = n % 100;
  return n + (s[(v - 20) % 10] || s[v] || s[0]);
};
// Ground floor: plain 1,2,3…  ·  Upper floors: floor-prefixed 101, 201…  (matches seed data).
const roomNo = (fi: number, i: number) => (fi === 0 ? String(i + 1) : String(fi * 100 + i + 1));
const floorName = (fi: number) => (fi === 0 ? "Ground" : `${ordinal(fi)} Floor`);
const inr = (n: number) => "₹" + n.toLocaleString("en-IN");
const typeMeta = (t: RoomType) =>
  `${t.beds} bed${t.beds > 1 ? "s" : ""} · ${t.has_ac ? "AC" : "Non-AC"}${t.has_balcony ? " · Balcony" : ""}${t.has_attached_bath ? " · Attached bath" : ""}`;

function makeFloors(count: number, prev: Floor[]): Floor[] {
  return Array.from({ length: count }, (_, i) =>
    prev[i]
      ? prev[i]
      : { name: floorName(i), short: i === 0 ? "G" : String(i), count: 12, rooms: Array(12).fill(null) },
  );
}

export default function RoomSetupWizard({ params }: { params: Promise<{ id: string }> }) {
  const { id } = use(params);
  const router = useRouter();
  const { push } = useToast();

  const [step, setStep] = useState(1);
  const [floorCount, setFloorCount] = useState(4);
  const [floors, setFloors] = useState<Floor[]>(() => makeFloors(4, []));
  const [activeFloor, setActiveFloor] = useState(0);
  const [types, setTypes] = useState<RoomType[]>(DEFAULT_TYPES);
  const [activeType, setActiveType] = useState("t1");
  const [addOpen, setAddOpen] = useState(false);
  const history = useRef<string[]>([]);
  const painting = useRef(false);

  const type = (tid: string | null) => types.find((t) => t.id === tid);

  // ----- derived tallies -----
  const floorBeds = (f: Floor) => f.rooms.reduce((s, r) => s + (r ? type(r)!.beds : 0), 0);
  const floorTagged = (f: Floor) => f.rooms.filter(Boolean).length;
  const totalRooms = useMemo(() => floors.reduce((s, f) => s + floorTagged(f), 0), [floors, types]);
  const totalBeds = useMemo(() => floors.reduce((s, f) => s + floorBeds(f), 0), [floors, types]);
  const totalRent = useMemo(
    () => floors.reduce((s, f) => s + f.rooms.reduce((a, r) => a + (r ? type(r)!.beds * type(r)!.rent : 0), 0), 0),
    [floors, types],
  );

  // ----- history / undo -----
  const snapshot = () => {
    history.current.push(JSON.stringify(floors));
    if (history.current.length > 30) history.current.shift();
  };
  const undo = () => {
    const prev = history.current.pop();
    if (prev) setFloors(JSON.parse(prev));
  };

  useEffect(() => {
    const up = () => (painting.current = false);
    window.addEventListener("pointerup", up);
    return () => window.removeEventListener("pointerup", up);
  }, []);

  // ----- mutations -----
  const rooms = useMemo(() => {
    const out: Array<Record<string, unknown>> = [];
    floors.forEach((f, fi) => {
      f.rooms.forEach((tid, i) => {
        if (!tid) return;
        const t = type(tid)!;
        out.push({
          number: roomNo(fi, i),
          floor: f.name,
          capacity: t.beds,
          has_ac: t.has_ac,
          has_balcony: t.has_balcony,
          has_attached_bath: t.has_attached_bath,
          default_rate_paise: t.rent * 100,
        });
      });
    });
    return out;
  }, [floors, types]);

  const save = useMutation({
    mutationFn: () => api<{ created: number; skipped: number }>(`/properties/${id}/rooms/batch`, { method: "POST", body: { rooms } }),
    onSuccess: (data) => {
      push(`Created ${data.created} room${data.created === 1 ? "" : "s"}${data.skipped ? ` (${data.skipped} already existed)` : ""}.`);
      router.push(`/properties/${id}`);
    },
    onError: (e: Error) => push(e.message, "error"),
  });

  // ----- painting -----
  const paint = (i: number) => {
    setFloors((fs) => {
      const next = fs.map((f, fi) => (fi === activeFloor ? { ...f, rooms: [...f.rooms] } : f));
      next[activeFloor].rooms[i] = activeType;
      return next;
    });
  };

  const setRoomCount = (n: number) => {
    n = Math.max(1, Math.min(40, n));
    snapshot();
    setFloors((fs) =>
      fs.map((f, fi) =>
        fi === activeFloor ? { ...f, count: n, rooms: Array.from({ length: n }, (_, i) => f.rooms[i] ?? null) } : f,
      ),
    );
  };

  const mutateActiveFloor = (fn: (rooms: (string | null)[]) => (string | null)[]) => {
    snapshot();
    setFloors((fs) => fs.map((f, fi) => (fi === activeFloor ? { ...f, rooms: fn(f.rooms) } : f)));
  };

  const stepDot = (n: number) => (
    <span className={`block h-1 w-6 rounded ${step >= n ? "bg-accent" : "bg-line"}`} />
  );

  const f = floors[activeFloor];
  const allDone = floors.every((fl) => floorTagged(fl) === fl.count && fl.count > 0);

  return (
    <div className="mx-auto max-w-4xl space-y-5">
      {/* header */}
      <div className="flex items-center justify-between">
        <Link href={`/properties/${id}`} className="text-sm font-semibold text-ink-2 hover:text-ink">
          ← Back to property
        </Link>
        <div className="flex items-center gap-2 text-xs font-semibold text-ink-3">
          <span>Step {step} of 3</span>
          {stepDot(1)}
          {stepDot(2)}
          {stepDot(3)}
        </div>
      </div>

      <div className="overflow-hidden rounded-2xl border border-line bg-surface">
        {/* ---------------- STEP 1 ---------------- */}
        {step === 1 && (
          <div className="p-6">
            <h1 className="text-lg font-bold text-ink">Add your floors</h1>
            <p className="mt-0.5 text-sm text-ink-2">How many floors are in this building?</p>

            <div className="mt-6 flex items-center gap-4">
              <button
                onClick={() => { const n = Math.max(1, floorCount - 1); setFloorCount(n); setFloors((fs) => makeFloors(n, fs)); }}
                className="grid h-12 w-12 place-items-center rounded-xl border border-line text-2xl text-ink hover:bg-bg"
              >
                −
              </button>
              <span className="w-16 text-center text-4xl font-bold tabular-nums text-ink">{floorCount}</span>
              <button
                onClick={() => { const n = Math.min(12, floorCount + 1); setFloorCount(n); setFloors((fs) => makeFloors(n, fs)); }}
                className="grid h-12 w-12 place-items-center rounded-xl border border-line text-2xl text-ink hover:bg-bg"
              >
                +
              </button>
            </div>

            <div className="mt-4 flex flex-wrap gap-2">
              {[2, 3, 4, 5, 6].map((n) => (
                <button
                  key={n}
                  onClick={() => { setFloorCount(n); setFloors((fs) => makeFloors(n, fs)); }}
                  className={`rounded-full border px-4 py-1.5 text-sm font-semibold ${floorCount === n ? "border-ink bg-ink text-white" : "border-line text-ink-2 hover:border-ink-3"}`}
                >
                  {n} floors
                </button>
              ))}
            </div>
            <p className="mt-3 text-xs text-ink-3">Ground floor is counted. You can add or remove floors later.</p>
          </div>
        )}

        {/* ---------------- STEP 2 ---------------- */}
        {step === 2 && f && (
          <div className="p-6">
            <h1 className="text-lg font-bold text-ink">{f.name}</h1>
            <p className="mt-0.5 text-sm text-ink-2">Pick a room type, then tap the rooms to assign it.</p>

            {/* floor tabs */}
            <div className="mt-4 flex gap-2 overflow-x-auto pb-1">
              {floors.map((fl, i) => {
                const done = floorTagged(fl) === fl.count && fl.count > 0;
                return (
                  <button
                    key={i}
                    onClick={() => setActiveFloor(i)}
                    className={`flex min-w-[92px] flex-col items-start rounded-lg border px-3 py-2 text-left text-sm font-semibold ${
                      i === activeFloor ? "border-ink bg-ink text-white" : done ? "border-good-text text-ink-2" : "border-line text-ink-2 hover:bg-bg"
                    }`}
                  >
                    {fl.name}
                    <span className={`text-[11px] font-medium ${i === activeFloor ? "text-white/70" : done ? "text-good-text" : "text-ink-3"}`}>
                      {floorTagged(fl)}/{fl.count} done
                    </span>
                  </button>
                );
              })}
            </div>

            {/* room count */}
            <div className="mt-5">
              <div className="caps-label mb-2">Rooms on this floor</div>
              <div className="flex items-center gap-4">
                <button onClick={() => setRoomCount(f.count - 1)} className="grid h-10 w-10 place-items-center rounded-lg border border-line text-xl text-ink hover:bg-bg">−</button>
                <span className="w-12 text-center text-2xl font-bold tabular-nums text-ink">{f.count}</span>
                <button onClick={() => setRoomCount(f.count + 1)} className="grid h-10 w-10 place-items-center rounded-lg border border-line text-xl text-ink hover:bg-bg">+</button>
              </div>
            </div>

            {/* type palette */}
            <div className="mt-5">
              <div className="caps-label mb-2">Room type</div>
              <div className="flex flex-wrap gap-2">
                {types.map((t) => (
                  <button
                    key={t.id}
                    onClick={() => setActiveType(t.id)}
                    style={activeType === t.id ? { borderColor: t.color, boxShadow: `0 0 0 3px ${t.color}22` } : undefined}
                    className={`flex items-center gap-2.5 rounded-xl border-[1.5px] px-3 py-2 text-left ${activeType === t.id ? "" : "border-line hover:border-line"}`}
                  >
                    <span className="h-3.5 w-3.5 shrink-0 rounded" style={{ background: t.color }} />
                    <span>
                      <span className="block text-[13px] font-semibold text-ink">{t.name}</span>
                      <span className="text-[11px] text-ink-3">{typeMeta(t)} · {inr(t.rent)}/bed</span>
                    </span>
                  </button>
                ))}
                <button
                  onClick={() => setAddOpen((v) => !v)}
                  className="rounded-xl border-[1.5px] border-dashed border-line px-4 py-2 text-[13px] font-medium text-ink-3 hover:border-line"
                >
                  + New type
                </button>
              </div>

              {addOpen && (
                <AddTypeForm
                  colorFor={(i) => TYPE_COLORS[i % TYPE_COLORS.length]}
                  index={types.length}
                  onAdd={(t) => { setTypes((ts) => [...ts, t]); setActiveType(t.id); setAddOpen(false); }}
                  onCancel={() => setAddOpen(false)}
                />
              )}
            </div>

            {/* plate grid */}
            <div className="mt-5 grid gap-2" style={{ gridTemplateColumns: "repeat(auto-fill, minmax(96px, 1fr))" }}>
              {f.rooms.map((tid, i) => {
                const t = type(tid);
                return (
                  <button
                    key={i}
                    onPointerDown={() => { snapshot(); painting.current = true; paint(i); }}
                    onPointerEnter={() => { if (painting.current) paint(i); }}
                    style={t ? { borderColor: `${t.color}80`, background: `${t.color}14` } : undefined}
                    className={`flex select-none flex-col items-center gap-0.5 rounded-lg border-[1.5px] px-2 pb-2.5 pt-3.5 ${t ? "" : "border-dashed border-line bg-surface"}`}
                  >
                    <span className={`text-lg font-bold tabular-nums ${t ? "text-ink" : "text-ink-3"}`}>{roomNo(activeFloor, i)}</span>
                    <span className="min-h-[13px] text-center text-[10.5px] font-semibold leading-tight" style={t ? { color: t.color } : { color: "var(--ink-3, #8B96A5)" }}>
                      {t ? t.name.replace(" sharing", "") : "Tap to set"}
                    </span>
                  </button>
                );
              })}
            </div>

            {/* bulk actions */}
            <div className="mt-4 flex flex-wrap items-center gap-2">
              <GhostBtn onClick={() => mutateActiveFloor((rs) => rs.map((r) => r ?? activeType))}>
                Make all remaining {type(activeType)?.name}
              </GhostBtn>
              <GhostBtn onClick={() => { snapshot(); setFloors((fs) => fs.map((fl, i) => (i === activeFloor ? fl : { ...fl, count: f.count, rooms: [...f.rooms] }))); push("Copied to all floors."); }}>
                Copy this floor to all floors
              </GhostBtn>
              <GhostBtn onClick={() => mutateActiveFloor((rs) => rs.map(() => null))}>Clear floor</GhostBtn>
              <GhostBtn onClick={undo} disabled={history.current.length === 0}>Undo</GhostBtn>
            </div>
          </div>
        )}

        {/* ---------------- STEP 3 ---------------- */}
        {step === 3 && (
          <div className="p-6">
            <h1 className="text-lg font-bold text-ink">Check and save</h1>
            <p className="mt-0.5 text-sm text-ink-2">Review the layout before creating the rooms.</p>

            <div className="mt-5 overflow-hidden rounded-xl border border-line">
              <div className="flex justify-between bg-bg px-4 py-2.5 text-[11px] font-semibold uppercase tracking-wide text-ink-3">
                <span>Floor</span>
                <span>Rooms · Beds</span>
              </div>
              {floors.map((fl, i) => (
                <div key={i} className="flex justify-between border-t border-line px-4 py-3 text-sm">
                  <span className="text-ink-2">{fl.name}</span>
                  <span className="text-ink">
                    <b className="tabular-nums">{floorTagged(fl)}</b> · <b className="tabular-nums">{floorBeds(fl)}</b>
                  </span>
                </div>
              ))}
              <div className="flex justify-between border-t border-line bg-bg px-4 py-3 text-sm font-bold">
                <span>Total</span>
                <span className="text-ink"><b className="tabular-nums">{totalRooms}</b> · <b className="tabular-nums">{totalBeds}</b></span>
              </div>
            </div>

            <div className="mt-5">
              <div className="caps-label mb-2">If every bed is filled</div>
              <div className="text-3xl font-bold tabular-nums text-ink">
                {inr(totalRent)}
                <span className="ml-1 text-sm font-medium text-ink-3">per month</span>
              </div>
              <p className="mt-1 text-xs text-ink-3">Only a guide — each tenant&apos;s actual rent is set when you add them to a bed.</p>
            </div>
          </div>
        )}

        {/* footer bar */}
        <div className="flex flex-wrap items-center justify-between gap-3 border-t border-line bg-bg/60 px-6 py-3.5">
          <div className="text-sm text-ink-2">
            {step === 1 && <><b className="tabular-nums text-ink">{floorCount}</b> floors</>}
            {step === 2 && f && <><b className="tabular-nums text-ink">{floorTagged(f)}</b> of {f.count} rooms set · <b className="tabular-nums text-ink">{floorBeds(f)}</b> beds here</>}
            {step === 3 && <><b className="tabular-nums text-ink">{totalRooms}</b> rooms · <b className="tabular-nums text-ink">{totalBeds}</b> beds</>}
          </div>
          <div className="flex gap-2">
            {step > 1 && (
              <Button variant="secondary" onClick={() => setStep(step - 1)}>Back</Button>
            )}
            {step === 1 && <Button onClick={() => { setActiveFloor(0); setStep(2); }}>Next</Button>}
            {step === 2 && (
              <Button
                onClick={() => {
                  const next = floors.findIndex((fl, i) => i > activeFloor && floorTagged(fl) < fl.count);
                  const anyLeft = floors.findIndex((fl) => floorTagged(fl) < fl.count);
                  if (next > -1) setActiveFloor(next);
                  else if (anyLeft > -1) setActiveFloor(anyLeft);
                  else setStep(3);
                }}
              >
                {allDone ? "Review" : "Next floor"}
              </Button>
            )}
            {step === 3 && (
              <Button onClick={() => save.mutate()} loading={save.isPending} disabled={totalRooms === 0}>
                Create {totalRooms} rooms
              </Button>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}

function GhostBtn({ children, onClick, disabled }: { children: React.ReactNode; onClick: () => void; disabled?: boolean }) {
  return (
    <button
      onClick={onClick}
      disabled={disabled}
      className="rounded-lg border border-line bg-surface px-3 py-2 text-[13px] font-medium text-ink-2 hover:bg-bg disabled:cursor-not-allowed disabled:opacity-40"
    >
      {children}
    </button>
  );
}

function AddTypeForm({
  index,
  colorFor,
  onAdd,
  onCancel,
}: {
  index: number;
  colorFor: (i: number) => string;
  onAdd: (t: RoomType) => void;
  onCancel: () => void;
}) {
  const [name, setName] = useState("");
  const [beds, setBeds] = useState(2);
  const [rent, setRent] = useState(8000);
  const [hasAc, setHasAc] = useState(false);
  const [hasBalcony, setHasBalcony] = useState(false);
  const [hasBath, setHasBath] = useState(false);

  return (
    <div className="mt-3 rounded-xl border border-line bg-bg/50 p-4">
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
        <Field label="Type name">
          <TextInput value={name} onChange={(e) => setName(e.target.value)} placeholder="e.g. Deluxe single" />
        </Field>
        <Field label="Beds">
          <TextInput type="number" min={1} max={20} value={beds} onChange={(e) => setBeds(Number(e.target.value))} />
        </Field>
        <Field label="Rent / bed (₹)">
          <TextInput type="number" min={0} value={rent} onChange={(e) => setRent(Number(e.target.value))} />
        </Field>
        <div className="flex flex-col justify-end gap-1.5 pb-1">
          <Checkbox label="AC" checked={hasAc} onChange={(e) => setHasAc(e.target.checked)} />
          <Checkbox label="Balcony" checked={hasBalcony} onChange={(e) => setHasBalcony(e.target.checked)} />
          <Checkbox label="Attached bath" checked={hasBath} onChange={(e) => setHasBath(e.target.checked)} />
        </div>
      </div>
      <div className="mt-3 flex justify-end gap-2">
        <Button variant="secondary" onClick={onCancel}>Cancel</Button>
        <Button
          disabled={!name.trim() || beds < 1}
          onClick={() =>
            onAdd({
              id: `t${index + 1}-${name.trim().toLowerCase().replace(/\s+/g, "-")}`,
              name: name.trim(),
              beds,
              rent,
              has_ac: hasAc,
              has_balcony: hasBalcony,
              has_attached_bath: hasBath,
              color: colorFor(index),
            })
          }
        >
          Add type
        </Button>
      </div>
    </div>
  );
}
