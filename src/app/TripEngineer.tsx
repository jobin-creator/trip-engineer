"use client";

import { useState } from "react";
import { calcNights, buildStylePreview, StyleForm } from "@/lib/tripUtils";
import { DraftItinerary } from "@/lib/routeUtils";
import ReactMarkdown from "react-markdown";
import remarkGfm from "remark-gfm";

// ---------------------------------------------------------------------------
// Types
// ---------------------------------------------------------------------------
type TripForm = {
  destination: string;
  days: string;
  interests: string;
  budget: string;
  arrivalDate: string;
  departureDate: string;
};



type TravelForm = {
  departureCity: string;
  stayArea: string;
  arrivalTime: string;
  departureTime: string;
};

const INITIAL_TRIP: TripForm = {
  destination: "",
  days: "5",
  interests: "",
  budget: "mid-range",
  arrivalDate: "",
  departureDate: "",
};

const INITIAL_STYLE: StyleForm = {
  groupType: "",
  pace: "",
  atmosphere: [],
  diningStyle: "",
  beverages: [],
  shopping: "",
  transport: "",
};

const INITIAL_TRAVEL: TravelForm = {
  departureCity: "",
  stayArea: "",
  arrivalTime: "",
  departureTime: "",
};

type Tab = "trip" | "style" | "travel";
type Stage = "idle" | "drafting" | "refining" | "streaming";

// Keep in sync with MAX_REFINEMENT_FREETEXT_LENGTH in src/lib/routeUtils.ts
const REFINEMENT_FREETEXT_MAX_LENGTH = 500;

const REFINEMENT_CHIP_OPTIONS = [
  { value: "More food focus", label: "More food focus", icon: "🍽️" },
  { value: "Add rainy day options", label: "Add rainy day options", icon: "🌧️" },
  { value: "Make it more relaxed", label: "Make it more relaxed", icon: "☕" },
  { value: "More culture / art", label: "More culture / art", icon: "🏛️" },
  { value: "More shopping", label: "More shopping", icon: "🛍️" },
  { value: "Travelling with kids", label: "Travelling with kids", icon: "👶" },
  { value: "More walkable", label: "More walkable", icon: "🚶" },
  { value: "Reduce costs", label: "Reduce costs", icon: "💰" },
  { value: "Better evening options", label: "Better evening options", icon: "🌙" },
  { value: "Stay closer to centre", label: "Stay closer to centre", icon: "📍" },
];

const STAGE_STEPS: { key: Stage; label: string }[] = [
  { key: "idle", label: "Form" },
  { key: "drafting", label: "Draft" },
  { key: "refining", label: "Refine" },
  { key: "streaming", label: "Full itinerary" },
];

// ---------------------------------------------------------------------------
// Sub-components
// ---------------------------------------------------------------------------

// Single-select pill button group
function PillGroup({
  value,
  options,
  onChange,
  disabled,
}: {
  value: string;
  options: { value: string; label: string; icon: string }[];
  onChange: (v: string) => void;
  disabled?: boolean;
}) {
  return (
    <div className="pill-group">
      {options.map((opt) => (
        <button
          key={opt.value}
          type="button"
          className={`pill ${value === opt.value ? "pill-selected" : ""}`}
          onClick={() => onChange(value === opt.value ? "" : opt.value)}
          disabled={disabled}
          aria-pressed={value === opt.value}
        >
          <span className="pill-icon">{opt.icon}</span>
          {opt.label}
        </button>
      ))}
    </div>
  );
}

// Multi-select checkbox pill group
function CheckGroup({
  values,
  options,
  max,
  onChange,
  disabled,
}: {
  values: string[];
  options: { value: string; label: string; icon: string }[];
  max?: number;
  onChange: (v: string[]) => void;
  disabled?: boolean;
}) {
  function toggle(val: string) {
    if (values.includes(val)) {
      onChange(values.filter((v) => v !== val));
    } else {
      if (max && values.length >= max) return;
      onChange([...values, val]);
    }
  }

  return (
    <div className="pill-group">
      {options.map((opt) => {
        const selected = values.includes(opt.value);
        const capped = !!max && values.length >= max && !selected;
        return (
          <button
            key={opt.value}
            type="button"
            className={`pill pill-check ${selected ? "pill-selected" : ""} ${capped ? "pill-capped" : ""}`}
            onClick={() => toggle(opt.value)}
            disabled={disabled || capped}
            aria-pressed={selected}
          >
            <span className={`check-box ${selected ? "check-box-on" : ""}`}>
              {selected && (
                <svg width="9" height="7" viewBox="0 0 9 7" fill="none" aria-hidden="true">
                  <path d="M1 3.5L3.5 6L8 1" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round"/>
                </svg>
              )}
            </span>
            <span className="pill-icon">{opt.icon}</span>
            {opt.label}
          </button>
        );
      })}
    </div>
  );
}

// ---------------------------------------------------------------------------
// Stage indicator — replaces the tab bar once the form has been submitted
// ---------------------------------------------------------------------------
function StageIndicator({ stage }: { stage: Stage }) {
  const currentIndex = STAGE_STEPS.findIndex((s) => s.key === stage);
  return (
    <div className="stage-bar" role="status">
      {STAGE_STEPS.map((s, i) => (
        <span
          key={s.key}
          className={`stage-step ${i === currentIndex ? "stage-step-active" : i < currentIndex ? "stage-step-done" : ""}`}
        >
          {s.label}
          {i < STAGE_STEPS.length - 1 && " →"}
        </span>
      ))}
    </div>
  );
}

// ---------------------------------------------------------------------------
// Draft card — collapsible per-day sketch
// ---------------------------------------------------------------------------
function DayDraftCard({
  day,
  expanded,
  onToggle,
}: {
  day: DraftItinerary["days"][number];
  expanded: boolean;
  onToggle: () => void;
}) {
  return (
    <div className="day-sketch">
      <button type="button" className="day-sketch-header" onClick={onToggle} aria-expanded={expanded}>
        <span>{day.title} <span className="label-hint">— {day.date}</span></span>
        <svg
          className={`day-sketch-chevron ${expanded ? "day-sketch-chevron-open" : ""}`}
          width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor"
          strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"
        >
          <polyline points="6 9 12 15 18 9" />
        </svg>
      </button>
      <div className={`day-sketch-body${expanded ? "" : " day-sketch-collapsed"}`}>
        <p>{day.paragraph}</p>
        <div className="day-sketch-tags">
          {day.tags.map((tag, i) => (
            <span key={i} className="day-tag-pill">{tag}</span>
          ))}
        </div>
      </div>
    </div>
  );
}

function DraftCard({
  draft,
  destination,
  days,
  budget,
  expandedDays,
  onToggleDay,
  onStartOver,
  onRefine,
}: {
  draft: DraftItinerary;
  destination: string;
  days: string;
  budget: string;
  expandedDays: boolean[];
  onToggleDay: (index: number) => void;
  onStartOver: () => void;
  onRefine: () => void;
}) {
  return (
    <div className="tab-panel">
      <div className="result-header">
        <h2>{destination} · {days} {parseInt(days, 10) === 1 ? "day" : "days"} · {budget}</h2>
        <span className="tab-badge tab-badge-filled">Draft</span>
      </div>
      <p className="tab-intro">{draft.overview}</p>
      {draft.days.map((day, i) => (
        <DayDraftCard key={i} day={day} expanded={!!expandedDays[i]} onToggle={() => onToggleDay(i)} />
      ))}
      <div className="draft-card-divider" />
      <div className="tab-nav tab-nav-split">
        <button type="button" className="back-btn" onClick={onStartOver}>← Start over</button>
        <button type="button" className="submit-btn" onClick={onRefine}>Refine or build →</button>
      </div>
    </div>
  );
}

// ---------------------------------------------------------------------------
// Refinement card
// ---------------------------------------------------------------------------
function RefinementCard({
  chips,
  freetext,
  onChipsChange,
  onFreetextChange,
  onBack,
  onSkip,
  onBuild,
  loading,
}: {
  chips: string[];
  freetext: string;
  onChipsChange: (v: string[]) => void;
  onFreetextChange: (v: string) => void;
  onBack: () => void;
  onSkip: () => void;
  onBuild: () => void;
  loading: boolean;
}) {
  const preview = [chips.join(", "), freetext.trim()].filter(Boolean).join(". ");

  return (
    <div className="tab-panel">
      <div className="refine-title">Anything to change?</div>
      <p className="tab-intro">Tap a suggestion or describe what you&rsquo;d like adjusted.</p>

      <div className="field">
        <CheckGroup
          values={chips}
          options={REFINEMENT_CHIP_OPTIONS}
          max={3}
          onChange={onChipsChange}
          disabled={loading}
        />
      </div>

      <div className="field">
        <textarea
          rows={2}
          placeholder="e.g. Move Toledo to day 2, add more time for the Prado…"
          value={freetext}
          maxLength={REFINEMENT_FREETEXT_MAX_LENGTH}
          onChange={(e) => onFreetextChange(e.target.value)}
          disabled={loading}
        />
      </div>

      {preview && (
        <div className="style-preview">
          <div className="style-preview-label">What we&rsquo;ll send</div>
          <p>{preview}</p>
        </div>
      )}

      <div className="tab-nav tab-nav-split">
        <button type="button" className="back-btn" onClick={onBack} disabled={loading}>← Back to draft</button>
        <div className="tab-nav-actions">
          <button type="button" className="secondary-btn" onClick={onSkip} disabled={loading}>Skip — use draft as-is</button>
          <button type="button" className="submit-btn" onClick={onBuild} disabled={loading}>Build full itinerary →</button>
        </div>
      </div>
    </div>
  );
}

// ---------------------------------------------------------------------------
// Main page component
// ---------------------------------------------------------------------------
export default function Home() {
  const [activeTab, setActiveTab] = useState<Tab>("trip");
  const [trip, setTrip] = useState<TripForm>(INITIAL_TRIP);
  const [style, setStyle] = useState<StyleForm>(INITIAL_STYLE);
  const [travel, setTravel] = useState<TravelForm>(INITIAL_TRAVEL);
  const [itinerary, setItinerary] = useState<string>("");
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string>("");

  // Draft & refinement flow
  const [stage, setStage] = useState<Stage>("idle");
  const [draft, setDraft] = useState<DraftItinerary | null>(null);
  const [expandedDays, setExpandedDays] = useState<boolean[]>([]);
  const [refinementChips, setRefinementChips] = useState<string[]>([]);
  const [refinementFreetext, setRefinementFreetext] = useState("");

  // Derived
  const nights = calcNights(trip.arrivalDate, trip.departureDate);
  const dateError: string | null =
    nights !== null && nights < 0 ? "Departure date must be after arrival date." : null;
  const daysMismatch: number | null =
    nights !== null && nights > 0 && nights !== parseInt(trip.days, 10) ? nights : null;

  const stylePreview = buildStylePreview(style);
  const styleFilled = [
    style.groupType, style.pace, style.diningStyle, style.shopping, style.transport,
  ].filter(Boolean).length + style.atmosphere.length + style.beverages.length;

  const travelFilled = Object.values(travel).filter((v) => v.trim().length > 0).length;
  const canSubmit = !loading && trip.destination.trim().length > 0 && !dateError;

  function handleTripChange(
    e: React.ChangeEvent<HTMLInputElement | HTMLSelectElement | HTMLTextAreaElement>
  ) {
    const { name, value } = e.target;
    setTrip((prev) => {
      const updated = { ...prev, [name]: value };
      if (name === "arrivalDate" || name === "departureDate") {
        const arrival = name === "arrivalDate" ? value : prev.arrivalDate;
        const departure = name === "departureDate" ? value : prev.departureDate;
        const n = calcNights(arrival, departure);
        if (n !== null && n > 0) {
          if (!Array.from({ length: 14 }, (_, i) => i + 1).includes(n)) {
            updated.days = String(Math.min(Math.max(n, 1), 14));
          } else {
            updated.days = String(n);
          }
        }
      }
      return updated;
    });
  }

  function handleTravelChange(e: React.ChangeEvent<HTMLInputElement>) {
    setTravel((prev) => ({ ...prev, [e.target.name]: e.target.value }));
  }

  function syncDaysToDate() {
    if (nights !== null && nights > 0) {
      setTrip((prev) => ({ ...prev, days: String(Math.min(Math.max(nights, 1), 14)) }));
    }
  }

  function buildFormRequestBody() {
    return {
      destination: trip.destination,
      days: parseInt(trip.days, 10),
      interests: trip.interests,
      budget: trip.budget,
      arrivalDate: trip.arrivalDate,
      departureDate: trip.departureDate,
      departureCity: travel.departureCity,
      stayArea: travel.stayArea,
      arrivalTime: travel.arrivalTime,
      departureTime: travel.departureTime,
      // Style profile
      groupType: style.groupType,
      pace: style.pace,
      atmosphere: style.atmosphere,
      diningStyle: style.diningStyle,
      beverages: style.beverages,
      shopping: style.shopping,
      transport: style.transport,
    };
  }

  async function handleDraftSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (dateError) return;
    setError("");
    setLoading(true);

    try {
      const response = await fetch("/api/draft-itinerary", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(buildFormRequestBody()),
      });

      if (!response.ok) {
        const data = await response.json().catch(() => ({}));
        throw new Error(data.error ?? `Request failed (${response.status})`);
      }

      const data: DraftItinerary = await response.json();
      setDraft(data);
      setExpandedDays(data.days.map((_, i) => i < 2));
      setStage("drafting");
    } catch (err) {
      setError(err instanceof Error ? err.message : "Something went wrong.");
    } finally {
      setLoading(false);
    }
  }

  async function handleBuildFull(skip: boolean) {
    setStage("streaming");
    setError("");
    setItinerary("");
    setLoading(true);

    try {
      const response = await fetch("/api/generate-itinerary", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          ...buildFormRequestBody(),
          refinement: skip
            ? { chips: [], freetext: "" }
            : { chips: refinementChips, freetext: refinementFreetext.trim() },
        }),
      });

      if (!response.ok) {
        const data = await response.json().catch(() => ({}));
        throw new Error(data.error ?? `Request failed (${response.status})`);
      }

      const reader = response.body?.getReader();
      const decoder = new TextDecoder();
      if (!reader) throw new Error("No response body.");

      while (true) {
        const { done, value } = await reader.read();
        if (done) break;
        setItinerary((prev) => prev + decoder.decode(value, { stream: true }));
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : "Something went wrong.");
    } finally {
      setLoading(false);
    }
  }

  function toggleDay(index: number) {
    setExpandedDays((prev) => prev.map((v, i) => (i === index ? !v : v)));
  }

  function handleDiscardDraft() {
    setStage("idle");
    setDraft(null);
    setRefinementChips([]);
    setRefinementFreetext("");
    setExpandedDays([]);
    setError("");
  }

  function handleReset() {
    setItinerary("");
    setTrip(INITIAL_TRIP);
    setStyle(INITIAL_STYLE);
    setTravel(INITIAL_TRAVEL);
    setActiveTab("trip");
    setError("");
    setStage("idle");
    setDraft(null);
    setRefinementChips([]);
    setRefinementFreetext("");
    setExpandedDays([]);
  }

  const hasResult = itinerary.length > 0;

  // Tab badge content
  const tripDone = trip.destination.trim().length > 0;

  return (
    <div className="page">
      {/* ── Header ── */}
      <header className="header">
        <div className="logo">
          <svg width="28" height="28" viewBox="0 0 28 28" fill="none" aria-hidden="true">
            <circle cx="14" cy="14" r="13" stroke="currentColor" strokeWidth="1.5" />
            <path d="M9 19 L14 8 L19 19 M11 15.5 H17" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" />
          </svg>
          <span>Trip Engineer</span>
        </div>
        <p className="tagline">AI-powered travel itineraries</p>
      </header>

      <main>
        <section className="form-card" aria-label="Trip planner">
          {stage !== "idle" && <StageIndicator stage={stage} />}
          {stage === "drafting" && draft && (
            <DraftCard
              draft={draft}
              destination={trip.destination}
              days={trip.days}
              budget={trip.budget}
              expandedDays={expandedDays}
              onToggleDay={toggleDay}
              onStartOver={handleDiscardDraft}
              onRefine={() => setStage("refining")}
            />
          )}
          {stage === "refining" && (
            <RefinementCard
              chips={refinementChips}
              freetext={refinementFreetext}
              onChipsChange={setRefinementChips}
              onFreetextChange={setRefinementFreetext}
              onBack={() => setStage("drafting")}
              onSkip={() => handleBuildFull(true)}
              onBuild={() => handleBuildFull(false)}
              loading={loading}
            />
          )}
          {stage === "streaming" && loading && !hasResult && (
            <div className="stage-loading"><span className="spinner" aria-hidden="true" />Building your full itinerary…</div>
          )}
          {stage === "streaming" && !loading && error && (
            <p className="error" role="alert">{error}</p>
          )}
          {stage === "idle" && (
          <>
          {/* ── Tab bar ── */}
          <div className="tab-bar" role="tablist">
            <button role="tab" aria-selected={activeTab === "trip"}
              className={`tab ${activeTab === "trip" ? "tab-active" : ""}`}
              onClick={() => setActiveTab("trip")} type="button">
              Trip details
              {tripDone && <span className="tab-badge tab-badge-done">✓</span>}
            </button>
            <button role="tab" aria-selected={activeTab === "style"}
              className={`tab ${activeTab === "style" ? "tab-active" : ""}`}
              onClick={() => setActiveTab("style")} type="button">
              Your style
              {styleFilled === 0
                ? <span className="tab-badge">optional</span>
                : <span className="tab-badge tab-badge-filled">{styleFilled} set</span>}
            </button>
            <button role="tab" aria-selected={activeTab === "travel"}
              className={`tab ${activeTab === "travel" ? "tab-active" : ""}`}
              onClick={() => setActiveTab("travel")} type="button">
              Travel info
              {travelFilled === 0
                ? <span className="tab-badge">optional</span>
                : <span className="tab-badge tab-badge-filled">{travelFilled} added</span>}
            </button>
          </div>

          <form onSubmit={handleDraftSubmit} noValidate>

            {/* ══════════════════════════════════════
                TAB 1 — Trip details
            ══════════════════════════════════════ */}
            <div role="tabpanel" className={`tab-panel${activeTab !== "trip" ? " tab-panel-hidden" : ""}`}>

              <div className="field">
                <label htmlFor="destination">Where are you going?</label>
                <input id="destination" name="destination" type="text"
                  placeholder="Tokyo, Japan" value={trip.destination}
                  onChange={handleTripChange} required autoComplete="off" disabled={loading} />
              </div>

              <div className="field-row">
                <div className="field">
                  <label htmlFor="arrivalDate">Arrival date <span className="label-hint">(optional)</span></label>
                  <input id="arrivalDate" name="arrivalDate" type="date"
                    value={trip.arrivalDate} onChange={handleTripChange}
                    disabled={loading} className={dateError ? "input-error" : ""} />
                </div>
                <div className="field">
                  <label htmlFor="departureDate">Departure date <span className="label-hint">(optional)</span></label>
                  <input id="departureDate" name="departureDate" type="date"
                    value={trip.departureDate} onChange={handleTripChange}
                    disabled={loading} className={dateError ? "input-error" : ""} />
                </div>
              </div>

              {dateError && (
                <div className="inline-error" role="alert">
                  <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" aria-hidden="true"><circle cx="12" cy="12" r="10"/><line x1="12" y1="8" x2="12" y2="12"/><line x1="12" y1="16" x2="12.01" y2="16"/></svg>
                  {dateError}
                </div>
              )}

              {daysMismatch !== null && !dateError && (
                <div className="inline-warning" role="status">
                  <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" aria-hidden="true"><path d="M10.29 3.86L1.82 18a2 2 0 0 0 1.71 3h16.94a2 2 0 0 0 1.71-3L13.71 3.86a2 2 0 0 0-3.42 0z"/><line x1="12" y1="9" x2="12" y2="13"/><line x1="12" y1="17" x2="12.01" y2="17"/></svg>
                  <span>Your dates span {daysMismatch} days but &ldquo;Number of days&rdquo; is set to {trip.days}.</span>
                  <button type="button" className="fix-btn" onClick={syncDaysToDate}>Set to {daysMismatch}</button>
                </div>
              )}

              <div className="field-row">
                <div className="field">
                  <label htmlFor="days">Number of days</label>
                  <select id="days" name="days" value={trip.days} onChange={handleTripChange} disabled={loading}>
                    {Array.from({ length: 14 }, (_, i) => i + 1).map((n) => (
                      <option key={n} value={String(n)}>{n} {n === 1 ? "day" : "days"}</option>
                    ))}
                  </select>
                </div>
                <div className="field">
                  <label htmlFor="budget">Budget</label>
                  <select id="budget" name="budget" value={trip.budget} onChange={handleTripChange} disabled={loading}>
                    <option value="budget">Budget</option>
                    <option value="mid-range">Mid-range</option>
                    <option value="luxury">Luxury</option>
                  </select>
                </div>
              </div>

              <div className="field">
                <label htmlFor="interests">Interests <span className="label-hint">(optional)</span></label>
                <textarea id="interests" name="interests" rows={2}
                  placeholder="Street food, temples, architecture, live music…"
                  value={trip.interests} onChange={handleTripChange} disabled={loading} />
              </div>

              <div className="tab-nav">
                <button type="button" className="tab-next-btn" onClick={() => setActiveTab("style")}>
                  Add your travel style →
                </button>
              </div>
            </div>

            {/* ══════════════════════════════════════
                TAB 2 — Your style
            ══════════════════════════════════════ */}
            <div role="tabpanel" className={`tab-panel${activeTab !== "style" ? " tab-panel-hidden" : ""}`}>

              <p className="tab-intro">All optional — takes about 30 seconds. Shapes the itinerary without you having to type anything.</p>

              {/* Who's travelling */}
              <div className="style-section">
                <div className="section-label">Who&rsquo;s travelling</div>
                <PillGroup
                  value={style.groupType}
                  onChange={(v) => setStyle((p) => ({ ...p, groupType: v }))}
                  disabled={loading}
                  options={[
                    { value: "solo", label: "Solo", icon: "👤" },
                    { value: "couple", label: "Couple", icon: "💑" },
                    { value: "family", label: "Family with kids", icon: "👨‍👩‍👧" },
                    { value: "group", label: "Group of friends", icon: "👥" },
                  ]}
                />
              </div>

              {/* Pace & style */}
              <div className="style-section">
                <div className="section-label">Pace and style</div>

                <div className="style-field-label">Daily pace</div>
                <PillGroup
                  value={style.pace}
                  onChange={(v) => setStyle((p) => ({ ...p, pace: v }))}
                  disabled={loading}
                  options={[
                    { value: "relaxed", label: "Relaxed — 1–2 highlights", icon: "☕" },
                    { value: "moderate", label: "Moderate — 3–4 activities", icon: "🚶" },
                    { value: "packed", label: "Packed — maximise every day", icon: "🏃" },
                  ]}
                />

                <div className="style-field-label">
                  Atmosphere you love
                  <span className="multi-hint">choose up to 2</span>
                </div>
                <CheckGroup
                  values={style.atmosphere}
                  max={2}
                  onChange={(v) => setStyle((p) => ({ ...p, atmosphere: v }))}
                  disabled={loading}
                  options={[
                    { value: "historic", label: "Historic and walkable", icon: "🏛️" },
                    { value: "artistic", label: "Artistic and cultural", icon: "🎨" },
                    { value: "coastal", label: "Beach and coastal", icon: "🏖️" },
                    { value: "urban", label: "Modern and urban", icon: "🏙️" },
                    { value: "nature", label: "Nature and outdoors", icon: "🌿" },
                    { value: "offbeat", label: "Off the beaten path", icon: "🗺️" },
                  ]}
                />
                {style.atmosphere.length === 2 && (
                  <p className="field-hint">Maximum 2 selected — deselect one to change</p>
                )}
              </div>

              {/* Food & drink */}
              <div className="style-section">
                <div className="section-label">Food and drink</div>

                <div className="style-field-label">Dining style</div>
                <PillGroup
                  value={style.diningStyle}
                  onChange={(v) => setStyle((p) => ({ ...p, diningStyle: v }))}
                  disabled={loading}
                  options={[
                    { value: "local", label: "Local and casual", icon: "🍽️" },
                    { value: "mixed", label: "Mix — casual and special", icon: "🥂" },
                    { value: "special", label: "Special dining experiences", icon: "⭐" },
                    { value: "veggie", label: "Vegetarian / vegan focus", icon: "🌱" },
                  ]}
                />

                <div className="style-field-label">
                  Beverage preferences
                  <span className="multi-hint">multi-select</span>
                </div>
                <CheckGroup
                  values={style.beverages}
                  onChange={(v) => setStyle((p) => ({ ...p, beverages: v }))}
                  disabled={loading}
                  options={[
                    { value: "coffee", label: "Specialty coffee", icon: "☕" },
                    { value: "tea", label: "Tea and café culture", icon: "🍵" },
                    { value: "wine", label: "Wine and local drinks", icon: "🍷" },
                    { value: "beer", label: "Craft beer and pubs", icon: "🍺" },
                    { value: "nonalcoholic", label: "Non-alcoholic only", icon: "🥤" },
                    { value: "none", label: "Not a priority", icon: "—" },
                  ]}
                />
              </div>

              {/* Shopping */}
              <div className="style-section">
                <div className="section-label">Shopping</div>
                <PillGroup
                  value={style.shopping}
                  onChange={(v) => setStyle((p) => ({ ...p, shopping: v }))}
                  disabled={loading}
                  options={[
                    { value: "none", label: "Not interested", icon: "🚫" },
                    { value: "markets", label: "Local markets and independents", icon: "🛍️" },
                    { value: "brands", label: "Quality brands and flagships", icon: "🏬" },
                    { value: "casual", label: "Wherever looks interesting", icon: "👀" },
                  ]}
                />
                {style.shopping === "brands" && (
                  <p className="field-hint">Only suggested where the destination offers something better than home</p>
                )}
              </div>

              {/* Getting around */}
              <div className="style-section">
                <div className="section-label">Getting around</div>
                <PillGroup
                  value={style.transport}
                  onChange={(v) => setStyle((p) => ({ ...p, transport: v }))}
                  disabled={loading}
                  options={[
                    { value: "transit", label: "Metro and public transit", icon: "🚇" },
                    { value: "walking", label: "Walking as much as possible", icon: "🚶" },
                    { value: "taxi", label: "Taxis and rideshare", icon: "🚕" },
                    { value: "cycling", label: "Cycling", icon: "🚲" },
                    { value: "car", label: "Hiring a car", icon: "🚗" },
                  ]}
                />
                <p className="field-hint">Transit details only appear when the destination has good public transport</p>
              </div>

              {/* Prompt preview */}
              {stylePreview && (
                <div className="style-preview">
                  <div className="style-preview-label">How this shapes your itinerary</div>
                  <p>{stylePreview}</p>
                </div>
              )}

              <div className="tab-nav tab-nav-split">
                <button type="button" className="back-btn" onClick={() => setActiveTab("trip")}>← Back</button>
                <button type="button" className="tab-next-btn" onClick={() => setActiveTab("travel")}>Add travel info →</button>
              </div>
            </div>

            {/* ══════════════════════════════════════
                TAB 3 — Travel info
            ══════════════════════════════════════ */}
            <div role="tabpanel" className={`tab-panel${activeTab !== "travel" ? " tab-panel-hidden" : ""}`}>

              <div className="section-label">Travelling from</div>
              <div className="field-row">
                <div className="field">
                  <label htmlFor="departureCity">Departure city</label>
                  <input id="departureCity" name="departureCity" type="text"
                    placeholder="Dublin, Ireland" value={travel.departureCity}
                    onChange={handleTravelChange} autoComplete="off" disabled={loading} />
                  <p className="field-hint">Used for travel time and jet lag context</p>
                </div>
                <div className="field">
                  <label htmlFor="stayArea">Approximate stay area <span className="label-hint">(optional)</span></label>
                  <input id="stayArea" name="stayArea" type="text"
                    placeholder="Shinjuku, near Senso-ji…" value={travel.stayArea}
                    onChange={handleTravelChange} autoComplete="off" disabled={loading} />
                  <p className="field-hint">Neighbourhood or hotel — optimises routing</p>
                </div>
              </div>

              <div className="section-label">Arrival and departure times</div>
              <div className="field-row">
                <div className="field">
                  <label htmlFor="arrivalTime">Arrival time <span className="label-hint">(local)</span></label>
                  <input id="arrivalTime" name="arrivalTime" type="time"
                    value={travel.arrivalTime} onChange={handleTravelChange} disabled={loading} />
                  <p className="field-hint">Day 1 activities start after this</p>
                </div>
                <div className="field">
                  <label htmlFor="departureTime">Departure time <span className="label-hint">(local)</span></label>
                  <input id="departureTime" name="departureTime" type="time"
                    value={travel.departureTime} onChange={handleTravelChange} disabled={loading} />
                  <p className="field-hint">Last day winds down before this</p>
                </div>
              </div>

              <div className="weather-callout">
                <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" aria-hidden="true">
                  <path d="M18 10h-1.26A8 8 0 1 0 9 20h9a5 5 0 0 0 0-10z"/>
                </svg>
                <span>We&rsquo;ll include weather tips and seasonal advice based on your destination and travel dates.</span>
              </div>

              <div className="tab-nav tab-nav-split">
                <button type="button" className="back-btn" onClick={() => setActiveTab("style")}>← Back</button>
                {error && <p className="error" role="alert">{error}</p>}
                <button type="submit" className="submit-btn" disabled={!canSubmit}>
                  {loading ? <><span className="spinner" aria-hidden="true" />Building…</> : "Build my itinerary →"}
                </button>
              </div>
            </div>

            {/* ── Submit on tabs 1 and 2 ── */}
            {(activeTab === "trip" || activeTab === "style") && (
              <div className="tab-submit">
                {error && <p className="error" role="alert">{error}</p>}
                <button type="submit" className="submit-btn" disabled={!canSubmit}>
                  {loading ? <><span className="spinner" aria-hidden="true" />Building…</> : "Build my itinerary →"}
                </button>
              </div>
            )}

          </form>
          </>
          )}
        </section>

        {/* ── Result ── */}
        {hasResult && (
          <section className="result" aria-label="Generated itinerary" aria-live="polite">
            <div className="result-header">
              <h2>Your itinerary</h2>
              <div className="result-header-actions no-print">
                <button type="button" className="reset-btn" onClick={() => window.print()}>Print / Save PDF</button>
                <button type="button" className="reset-btn" onClick={handleReset}>Start over</button>
              </div>
            </div>
            <div className="markdown-body">
              <ReactMarkdown remarkPlugins={[remarkGfm]}>{itinerary}</ReactMarkdown>
            </div>
          </section>
        )}
      </main>

    </div>
  );
}
