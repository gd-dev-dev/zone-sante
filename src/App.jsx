import { useState, useEffect, useCallback } from "react";

// ─── CONSTANTES OMS / SPF ───────────────────────────────────────────────────
const ALCOHOL_WEEKLY_MAX = 10;
const ALCOHOL_DAILY_MAX  = 2;
const SPORT_MOD_MIN = 150;
const SPORT_MOD_OPT = 300;

const HEALTH_RISKS = {
  alcohol: [
    { threshold: 0,  label: "Abstinence", cardio: 0,  cancer: 0,  liver: 0 },
    { threshold: 10, label: "Bas risque", cardio: 5,  cancer: 10, liver: 5,
      note: "Risque faible mais non nul — l'OMS rappelle qu'il n'existe pas de seuil 0 risque" },
    { threshold: 14, label: "Modéré",     cardio: 20, cancer: 25, liver: 20,
      note: "Risque cancer du sein +15%, côlon +10% vs abstinence (Lancet 2018)" },
    { threshold: 99, label: "Élevé",      cardio: 50, cancer: 50, liver: 60,
      note: "Risque hépatique × 3, cancer œsophage × 5 vs abstinence" },
  ],
  sport: [
    { threshold: 0,   label: "Inactif", cardio: 0,   cancer: 0,
      note: "Sédentarité = facteur de risque cardio indépendant" },
    { threshold: 150, label: "Actif",   cardio: -25, cancer: -15,
      note: "150 min/sem réduit risque cardio de 25%, cancer côlon de 15%" },
    { threshold: 300, label: "Optimal", cardio: -35, cancer: -25,
      note: "300 min/sem : bénéfice maximal sur mortalité toutes causes" },
  ],
};

const DRINK_TYPES = [
  { id: "vin",         label: "Vin",         emoji: "🍷", g: 10, note: "10cl · 12°" },
  { id: "champagne",   label: "Champagne",   emoji: "🥂", g: 10, note: "10cl · 12°" },
  { id: "biere",       label: "Bière",       emoji: "🍺", g: 10, note: "25cl · 5°" },
  { id: "biere_forte", label: "Bière forte", emoji: "🍻", g: 16, note: "25cl · 8° = 1,6 verre" },
];

const DAYS = ["Lun","Mar","Mer","Jeu","Ven","Sam","Dim"];

// ─── HELPERS ─────────────────────────────────────────────────────────────────
function getWeekKey(date = new Date()) {
  const d = new Date(date);
  d.setHours(0, 0, 0, 0);
  d.setDate(d.getDate() - d.getDay() + 1);
  return d.toISOString().split("T")[0];
}

function getMonday(weekKey) {
  return new Date(weekKey + "T00:00:00");
}

function formatWeekLabel(weekKey) {
  const mon = getMonday(weekKey);
  const sun = new Date(mon); sun.setDate(sun.getDate() + 6);
  const fmt = (d) => d.toLocaleDateString("fr-FR", { day: "numeric", month: "short" });
  return `${fmt(mon)} – ${fmt(sun)}`;
}

function formatMonthLabel(weekKey) {
  const mon = getMonday(weekKey);
  return mon.toLocaleDateString("fr-FR", { month: "long", year: "numeric" });
}

function getTodayDayIndex() {
  const d = new Date().getDay();
  return d === 0 ? 6 : d - 1;
}

function getTapisIntensity(kmh) {
  if (kmh < 4) return "light";
  if (kmh <= 6) return "moderate";
  return "intense";
}

function getEquivMin(min, intensity) {
  if (intensity === "intense") return min * 2;
  if (intensity === "light")   return min * 0.5;
  return min;
}

function getDayGrams(d) {
  return DRINK_TYPES.reduce((a, t) => a + (d.drinks?.[t.id] || 0) * t.g, 0);
}
function getDayStd(d) { return Math.round((getDayGrams(d) / 10) * 10) / 10; }
function getDayEquiv(d) {
  const ti = getTapisIntensity(d.tapisKmh || 5);
  return getEquivMin(d.tapisDuration || 0, ti)
       + getEquivMin(d.pilatesDuration || 0, "moderate")
       + getEquivMin(d.otherDuration || 0, d.otherIntensity || "moderate");
}

function emptyDay() {
  return {
    drinks: { vin: 0, champagne: 0, biere: 0, biere_forte: 0 },
    tapisKmh: 5, tapisDuration: 0, tapisSteps: 0,
    pilatesDuration: 0,
    otherDuration: 0, otherIntensity: "moderate",
  };
}

function emptyWeek() {
  return DAYS.map(day => ({ day, ...emptyDay() }));
}

// ─── SCORES ──────────────────────────────────────────────────────────────────
function getAlcoStatus(weeklyStd, dailyMax) {
  if (weeklyStd === 0)                                                    return { level: 0, label: "Abstinence",    color: "#6EE7B7", icon: "✦" };
  if (weeklyStd <= ALCOHOL_WEEKLY_MAX && dailyMax <= ALCOHOL_DAILY_MAX)  return { level: 1, label: "Bas risque",    color: "#86EFAC", icon: "✓" };
  if (weeklyStd <= 14 && dailyMax <= 4)                                   return { level: 2, label: "Risque modéré", color: "#FCD34D", icon: "△" };
  return                                                                        { level: 3, label: "Risque élevé",  color: "#F87171", icon: "✗" };
}

function getSportStatus(equiv) {
  if (equiv === 0)             return { level: 0, label: "Inactif",     color: "#F87171", pct: 0 };
  if (equiv >= SPORT_MOD_OPT) return { level: 3, label: "Optimal",     color: "#6EE7B7", pct: 100 };
  if (equiv >= SPORT_MOD_MIN) return { level: 2, label: "Atteint",     color: "#86EFAC", pct: Math.round((equiv / SPORT_MOD_OPT) * 100) };
  return                             { level: 1, label: "Insuffisant", color: "#FCD34D", pct: Math.round((equiv / SPORT_MOD_MIN) * 100) };
}

function getProtectionScore(alco, sport) {
  const a = [100, 80, 40, 10][alco.level] ?? 10;
  const s = [0, 40, 75, 100][sport.level] ?? 0;
  return Math.round(a * 0.55 + s * 0.45);
}

function getProtectionZone(score) {
  if (score >= 80) return { label: "Zone protectrice",   color: "#6EE7B7", sub: "Hygiène de vie activement protectrice" };
  if (score >= 55) return { label: "Zone intermédiaire", color: "#86EFAC", sub: "Bonne base — des ajustements renforcent la protection" };
  if (score >= 35) return { label: "Zone de vigilance",  color: "#FCD34D", sub: "Risques présents — agir sur alcool et/ou activité" };
  return                  { label: "Zone à risque",      color: "#F87171", sub: "Réduire l'alcool est la priorité absolue" };
}

function getRiskDeltas(weeklyStd, weeklyEquiv) {
  const alcoRisk = weeklyStd === 0 ? HEALTH_RISKS.alcohol[0]
    : weeklyStd <= 10 ? HEALTH_RISKS.alcohol[1]
    : weeklyStd <= 14 ? HEALTH_RISKS.alcohol[2]
    : HEALTH_RISKS.alcohol[3];
  const sportBenefit = weeklyEquiv === 0 ? HEALTH_RISKS.sport[0]
    : weeklyEquiv >= 300 ? HEALTH_RISKS.sport[2]
    : HEALTH_RISKS.sport[1];
  return {
    cardio: alcoRisk.cardio + sportBenefit.cardio,
    cancer: alcoRisk.cancer + sportBenefit.cancer,
    liver:  alcoRisk.liver || 0,
  };
}

function getAdvice(alco, sport) {
  if (alco.level === 3 && sport.level === 3)
    return { msg: "Excellent niveau sportif, mais l'alcool expose le foie et augmente le risque cancérigène — le sport ne compense pas ces mécanismes.", color: "#F87171",
      details: ["✓ Sport compense : risque cardiovasculaire (partiellement)", "✗ Sport ne compense pas : foie, cancers, neurotoxicité"] };
  if (alco.level === 3)
    return { msg: "Au-delà de 10 verres/sem, le risque hépatique et cancérigène augmente indépendamment du sport.", color: "#F87171",
      details: ["✗ Foie : métabolisé indépendamment du sport", "✗ Cancers : groupe 1 IARC — non neutralisé par le sport"] };
  if (sport.level === 0 && alco.level > 0)
    return { msg: "Bouger réduirait le risque cardiovasculaire lié à l'alcool — c'est là où le sport aide le plus.", color: "#FCD34D",
      details: ["→ Sport aide sur : cœur, métabolisme, inflammation", "→ Foie et cancers : la quantité d'alcool reste déterminante"] };
  if (sport.level === 3 && alco.level <= 1)
    return { msg: "Zone de protection optimale. Sport et consommation maîtrisée se renforcent mutuellement.", color: "#6EE7B7",
      details: ["✓ Cardiovasculaire : doublement protégé", "✓ Foie : sous les seuils SPF", "✓ Cancers : risque minimal"] };
  if (sport.level === 3 && alco.level === 2)
    return { msg: "Excellent niveau sportif. Entre 10–14 verres/sem, le foie et le risque cancérigène restent exposés.", color: "#FCD34D",
      details: ["✓ Sport compense : risque cardiovasculaire", "✗ Foie, cancers : exposition persistante"] };
  return { msg: "Améliorer l'activité physique réduit le risque cardio. Pour le foie et les cancers, c'est la quantité d'alcool qui compte.", color: "#FCD34D",
    details: ["→ Sport agit sur : cœur, métabolisme", "→ Alcool agit seul sur : foie, neurotoxicité, cancers"] };
}

// ─── COMPOSANTS ──────────────────────────────────────────────────────────────
function ProtectionBar({ score, zone }) {
  const segs = [
    { label: "Risque",       color: "#F87171", w: 35 },
    { label: "Vigilance",    color: "#FCD34D", w: 20 },
    { label: "Interméd.",    color: "#86EFAC", w: 25 },
    { label: "Protectrice",  color: "#6EE7B7", w: 20 },
  ];
  return (
    <div>
      <div style={{ display:"flex", justifyContent:"space-between", alignItems:"flex-end", marginBottom:10 }}>
        <div>
          <div style={{ fontSize:9, color:"rgba(255,255,255,0.3)", letterSpacing:"0.14em", textTransform:"uppercase", marginBottom:4 }}>Curseur de protection</div>
          <div style={{ color:zone.color, fontSize:15, fontWeight:700 }}>{zone.label}</div>
        </div>
        <div style={{ fontFamily:"'DM Serif Display',serif", fontSize:36, color:zone.color, lineHeight:1 }}>
          {score}<span style={{ fontSize:12, color:"rgba(255,255,255,0.25)", fontFamily:"sans-serif" }}>/100</span>
        </div>
      </div>
      <div style={{ position:"relative", marginBottom:6 }}>
        <div style={{ display:"flex", height:10, borderRadius:99, overflow:"hidden", gap:2 }}>
          {segs.map(s => <div key={s.label} style={{ flex:s.w, background:s.color, opacity:0.25 }} />)}
        </div>
        <div style={{
          position:"absolute", left:`calc(${Math.min(97, score)}% - 8px)`, top:-3,
          width:16, height:16, borderRadius:"50%", background:zone.color,
          boxShadow:`0 0 10px ${zone.color}AA`, border:"2.5px solid white",
          transition:"left 0.6s cubic-bezier(.4,0,.2,1), background 0.4s", zIndex:2,
        }} />
      </div>
      <div style={{ display:"flex", justifyContent:"space-between", marginBottom:8 }}>
        {segs.map(s => <div key={s.label} style={{ fontSize:8, color:s.color, opacity:0.6 }}>{s.label}</div>)}
      </div>
      <div style={{ color:"rgba(255,255,255,0.35)", fontSize:11, lineHeight:1.5 }}>{zone.sub}</div>
    </div>
  );
}

function RiskDeltaRow({ label, value }) {
  const color = value === 0 ? "#6EE7B7" : value > 0 ? "#F87171" : "#6EE7B7";
  const prefix = value === 0 ? "±" : value > 0 ? "+" : "";
  return (
    <div style={{ display:"flex", alignItems:"center", gap:10, padding:"5px 0", borderBottom:"1px solid rgba(255,255,255,0.05)" }}>
      <div style={{ flex:1, color:"rgba(255,255,255,0.5)", fontSize:11 }}>{label}</div>
      <div style={{ color, fontSize:12, fontWeight:700, fontFamily:"'DM Serif Display',serif" }}>{prefix}{value}%</div>
    </div>
  );
}

function Pill({ status }) {
  return (
    <span style={{ display:"inline-flex", alignItems:"center", gap:4, background:status.color+"22", border:`1px solid ${status.color}55`, color:status.color, borderRadius:20, padding:"2px 9px", fontSize:11, fontWeight:600 }}>
      {status.icon} {status.label}
    </span>
  );
}

function Bar({ pct, color }) {
  return (
    <div style={{ background:"rgba(255,255,255,0.07)", borderRadius:99, height:5, overflow:"hidden" }}>
      <div style={{ width:`${Math.min(100,Math.max(0,pct))}%`, height:"100%", borderRadius:99, background:color, transition:"width 0.5s ease" }} />
    </div>
  );
}

function Slider({ min, max, step, value, onChange, color }) {
  return <input type="range" min={min} max={max} step={step} value={value} onChange={onChange} style={{ accentColor:color, width:"100%" }} />;
}

function MiniBar({ score, color }) {
  return (
    <div style={{ background:"rgba(255,255,255,0.07)", borderRadius:99, height:4, overflow:"hidden", flex:1 }}>
      <div style={{ width:`${score}%`, height:"100%", background:color, borderRadius:99 }} />
    </div>
  );
}

const CARD = (extra = {}) => ({
  background:"rgba(255,255,255,0.03)",
  border:"1px solid rgba(255,255,255,0.07)",
  borderRadius:20, padding:"18px 20px",
  ...extra,
});

// ─── APP ─────────────────────────────────────────────────────────────────────
export default function App() {
  const [allWeeks, setAllWeeks] = useState({});
  const [currentWeekKey]        = useState(getWeekKey());
  const [viewKey, setViewKey]   = useState(getWeekKey());
  const [activeDay, setActiveDay] = useState(getTodayDayIndex());
  const [view, setView]         = useState("week");
  const [loaded, setLoaded]     = useState(false);
  const [saved, setSaved]       = useState(false);

  // ── LOCALSTORAGE ───────────────────────────────────────────────────────────
  useEffect(() => {
    try {
      const raw = localStorage.getItem("zone-sante-v1");
      if (raw) setAllWeeks(JSON.parse(raw).weeks || {});
    } catch {}
    setLoaded(true);
  }, []);

  const persist = useCallback((weeks) => {
    try {
      localStorage.setItem("zone-sante-v1", JSON.stringify({ weeks, savedAt: new Date().toISOString() }));
      setSaved(true);
      setTimeout(() => setSaved(false), 1200);
    } catch {}
  }, []);

  // ── DONNÉES ────────────────────────────────────────────────────────────────
  const viewWeek = allWeeks[viewKey] || emptyWeek();

  function updateDay(dayIdx, field, val) {
    const updated = viewWeek.map((d, i) => i === dayIdx ? { ...d, [field]: val } : d);
    const newWeeks = { ...allWeeks, [viewKey]: updated };
    setAllWeeks(newWeeks);
    persist(newWeeks);
  }

  function updateDrink(dayIdx, drinkId, val) {
    const updated = viewWeek.map((d, i) => i === dayIdx ? { ...d, drinks: { ...d.drinks, [drinkId]: val } } : d);
    const newWeeks = { ...allWeeks, [viewKey]: updated };
    setAllWeeks(newWeeks);
    persist(newWeeks);
  }

  function navigateWeek(delta) {
    const mon = getMonday(viewKey);
    mon.setDate(mon.getDate() + delta * 7);
    const newKey = getWeekKey(mon);
    if (newKey > currentWeekKey) return;
    setViewKey(newKey);
    setActiveDay(newKey === currentWeekKey ? getTodayDayIndex() : 0);
  }

  // ── CALCULS ────────────────────────────────────────────────────────────────
  const weeklyGrams = viewWeek.reduce((a, d) => a + getDayGrams(d), 0);
  const weeklyStd   = Math.round((weeklyGrams / 10) * 10) / 10;
  const dailyMaxStd = Math.max(...viewWeek.map(d => getDayStd(d)));
  const weeklyEquiv = viewWeek.reduce((a, d) => a + getDayEquiv(d), 0);
  const weeklySteps = viewWeek.reduce((a, d) => a + (d.tapisSteps || 0), 0);

  const alco   = getAlcoStatus(weeklyStd, dailyMaxStd);
  const sport  = getSportStatus(weeklyEquiv);
  const score  = getProtectionScore(alco, sport);
  const zone   = getProtectionZone(score);
  const advice = getAdvice(alco, sport);
  const risks  = getRiskDeltas(weeklyStd, weeklyEquiv);

  const ad     = viewWeek[activeDay] || emptyDay();
  const dayStd = getDayStd(ad);
  const ti     = getTapisIntensity(ad.tapisKmh || 5);
  const tiColor = ti==="light" ? "#94A3B8" : ti==="moderate" ? "#86EFAC" : "#FCD34D";
  const tiLabel = ti==="light" ? "🐢 Légère" : ti==="moderate" ? "🚶 Modérée" : "⚡ Intense";

  const isCurrentWeek = viewKey === currentWeekKey;
  const allWeekKeys   = Object.keys(allWeeks).sort().reverse();

  // Données mensuelles
  function getMonthlyData() {
    const byMonth = {};
    allWeekKeys.forEach(wk => {
      const label = formatMonthLabel(wk);
      if (!byMonth[label]) byMonth[label] = [];
      const w = allWeeks[wk];
      const wStd   = Math.round((w.reduce((a,d)=>a+getDayGrams(d),0)/10)*10)/10;
      const wDMax  = Math.max(...w.map(d=>getDayStd(d)));
      const wEq    = w.reduce((a,d)=>a+getDayEquiv(d),0);
      const wSteps = w.reduce((a,d)=>a+(d.tapisSteps||0),0);
      const a2     = getAlcoStatus(wStd,wDMax);
      const s2     = getSportStatus(wEq);
      const sc     = getProtectionScore(a2,s2);
      const z2     = getProtectionZone(sc);
      byMonth[label].push({ weekKey:wk, weeklyStd:wStd, weeklyEquiv:wEq, weeklySteps:wSteps, score:sc, zone:z2, alco:a2, sport:s2 });
    });
    return byMonth;
  }
  const monthlyData = getMonthlyData();

  if (!loaded) return (
    <div style={{ minHeight:"100vh", background:"#0d0f14", display:"flex", alignItems:"center", justifyContent:"center" }}>
      <div style={{ color:"rgba(255,255,255,0.3)", fontSize:13 }}>Chargement…</div>
    </div>
  );

  // ── RENDER ─────────────────────────────────────────────────────────────────
  return (
    <>
      <style>{`
        @import url('https://fonts.googleapis.com/css2?family=DM+Serif+Display&family=DM+Sans:wght@400;500;600&display=swap');
        * { box-sizing:border-box; margin:0; padding:0; }
        html, body { background:#0d0f14; min-height:100vh; }
        ::-webkit-scrollbar { width:4px; }
        ::-webkit-scrollbar-thumb { background:rgba(255,255,255,0.1); border-radius:99px; }
        input[type=range] { -webkit-appearance:none; width:100%; height:4px; background:rgba(255,255,255,0.1); border-radius:99px; outline:none; cursor:pointer; }
        input[type=range]::-webkit-slider-thumb { -webkit-appearance:none; width:18px; height:18px; border-radius:50%; background:white; cursor:pointer; box-shadow:0 0 0 3px rgba(255,255,255,0.12); }
        button { cursor:pointer; font-family:'DM Sans',sans-serif; }
        .navbtn:hover { background:rgba(255,255,255,0.12) !important; }
      `}</style>

      <div style={{ minHeight:"100vh", background:"linear-gradient(135deg,#0d0f14 0%,#111520 60%,#0d1218 100%)", padding:"env(safe-area-inset-top, 20px) 16px 40px", fontFamily:"'DM Sans',sans-serif" }}>
        <div style={{ maxWidth:480, margin:"0 auto", display:"flex", flexDirection:"column", gap:12 }}>

          {/* HEADER */}
          <div style={{ display:"flex", justifyContent:"space-between", alignItems:"flex-start", paddingTop:8 }}>
            <div>
              <div style={{ display:"flex", alignItems:"baseline", gap:8, marginBottom:2 }}>
                <h1 style={{ fontFamily:"'DM Serif Display',serif", fontSize:24, color:"white", fontWeight:400 }}>Zone Santé</h1>
                <span style={{ color:"rgba(255,255,255,0.2)", fontSize:9, letterSpacing:"0.15em", textTransform:"uppercase" }}>Tracker</span>
              </div>
              <p style={{ color:"rgba(255,255,255,0.25)", fontSize:10 }}>OMS · IARC · Santé Publique France</p>
            </div>
            <div style={{ fontSize:10, color:"#6EE7B7", opacity: saved ? 1 : 0, transition:"opacity 0.3s", marginTop:8 }}>✓ Sauvegardé</div>
          </div>

          {/* ONGLETS */}
          <div style={{ display:"flex", gap:6, background:"rgba(255,255,255,0.04)", borderRadius:14, padding:4 }}>
            {[["week","Semaine"],["month","Mois"],["history","Historique"]].map(([v,label]) => (
              <button key={v} onClick={() => setView(v)} style={{
                flex:1, background: view===v ? "rgba(255,255,255,0.12)" : "transparent",
                color: view===v ? "white" : "rgba(255,255,255,0.35)",
                border:"none", borderRadius:10, padding:"7px 0", fontSize:11, fontWeight:600, transition:"all 0.2s",
              }}>{label}</button>
            ))}
          </div>

          {/* ════ VUE SEMAINE ════ */}
          {view === "week" && (<>

            {/* Navigation */}
            <div style={{ display:"flex", alignItems:"center", gap:8 }}>
              <button className="navbtn" onClick={() => navigateWeek(-1)} style={{ background:"rgba(255,255,255,0.06)", border:"none", borderRadius:10, padding:"7px 14px", color:"rgba(255,255,255,0.5)", fontSize:16, transition:"all 0.2s" }}>‹</button>
              <div style={{ flex:1, textAlign:"center" }}>
                <div style={{ color:"white", fontSize:12, fontWeight:600 }}>{isCurrentWeek ? "Cette semaine" : formatWeekLabel(viewKey)}</div>
                {!isCurrentWeek && <div style={{ color:"rgba(255,255,255,0.3)", fontSize:10 }}>Rattrapage</div>}
              </div>
              <button className="navbtn" onClick={() => navigateWeek(1)} disabled={isCurrentWeek} style={{ background:"rgba(255,255,255,0.06)", border:"none", borderRadius:10, padding:"7px 14px", color: isCurrentWeek ? "rgba(255,255,255,0.15)" : "rgba(255,255,255,0.5)", fontSize:16, transition:"all 0.2s" }}>›</button>
            </div>

            {/* Curseur protection */}
            <div style={{ ...CARD(), background:zone.color+"0D", border:`1px solid ${zone.color}2A` }}>
              <ProtectionBar score={score} zone={zone} />
            </div>

            {/* Analyse + risques */}
            <div style={{ ...CARD(), background:advice.color+"0D", border:`1px solid ${advice.color}22` }}>
              <div style={{ fontSize:9, color:advice.color, letterSpacing:"0.14em", textTransform:"uppercase", marginBottom:6, fontWeight:700 }}>Analyse · semaine</div>
              <p style={{ color:"rgba(255,255,255,0.75)", fontSize:12, lineHeight:1.6, marginBottom:10 }}>{advice.msg}</p>
              <div style={{ borderTop:`1px solid ${advice.color}20`, paddingTop:8, display:"flex", flexDirection:"column", gap:3, marginBottom:12 }}>
                {advice.details.map((d, i) => (
                  <div key={i} style={{ fontSize:11, color:d.startsWith("✓")?"#6EE7B7":d.startsWith("✗")?"#F87171":"rgba(255,255,255,0.4)", lineHeight:1.4 }}>{d}</div>
                ))}
              </div>
              <div style={{ fontSize:9, color:"rgba(255,255,255,0.3)", letterSpacing:"0.12em", textTransform:"uppercase", marginBottom:6 }}>Impact estimé sur les risques</div>
              <RiskDeltaRow label="Cardiovasculaire" value={risks.cardio} />
              <RiskDeltaRow label="Cancers" value={risks.cancer} />
              {risks.liver > 0 && <RiskDeltaRow label="Foie / hépatique" value={risks.liver} />}
              <div style={{ fontSize:9, color:"rgba(255,255,255,0.18)", marginTop:6, lineHeight:1.4 }}>
                Valeurs relatives indicatives — sources IARC, Lancet 2018, OMS.
              </div>
            </div>

            {/* Bilan semaine */}
            <div style={CARD()}>
              <div style={{ fontSize:9, color:"rgba(255,255,255,0.3)", letterSpacing:"0.14em", textTransform:"uppercase", marginBottom:12 }}>Bilan semaine</div>
              <div style={{ display:"flex", flexDirection:"column", gap:12 }}>
                <div>
                  <div style={{ display:"flex", justifyContent:"space-between", alignItems:"center", marginBottom:6 }}>
                    <span style={{ color:"rgba(255,255,255,0.5)", fontSize:12 }}>Alcool <span style={{ color:"rgba(255,255,255,0.22)", fontSize:10 }}>{weeklyStd.toFixed(1)} verres · {Math.round(weeklyGrams)}g</span></span>
                    <Pill status={alco} />
                  </div>
                  <Bar pct={(weeklyStd / ALCOHOL_WEEKLY_MAX) * 100} color={alco.color} />
                  <div style={{ display:"flex", justifyContent:"space-between", fontSize:8, color:"rgba(255,255,255,0.18)", marginTop:3 }}>
                    <span>0</span><span style={{ color:"#86EFAC" }}>seuil 10</span><span>14+</span>
                  </div>
                </div>
                <div>
                  <div style={{ display:"flex", justifyContent:"space-between", alignItems:"center", marginBottom:6 }}>
                    <span style={{ color:"rgba(255,255,255,0.5)", fontSize:12 }}>Activité <span style={{ color:"rgba(255,255,255,0.22)", fontSize:10 }}>{weeklyEquiv} min éq. · {weeklySteps.toLocaleString("fr-FR")} pas</span></span>
                    <Pill status={sport} />
                  </div>
                  <Bar pct={sport.pct} color={sport.color} />
                  <div style={{ display:"flex", justifyContent:"space-between", fontSize:8, color:"rgba(255,255,255,0.18)", marginTop:3 }}>
                    <span>0</span><span style={{ color:"#86EFAC" }}>150</span><span style={{ color:"#6EE7B7" }}>300 min</span>
                  </div>
                </div>
              </div>
            </div>

            {/* Saisie jour */}
            <div style={CARD()}>
              <div style={{ fontSize:9, color:"rgba(255,255,255,0.3)", letterSpacing:"0.14em", textTransform:"uppercase", marginBottom:12 }}>
                {isCurrentWeek ? "Saisie du jour" : "Rattrapage"}
              </div>

              {/* Sélecteur jour */}
              <div style={{ display:"flex", gap:5, marginBottom:20, overflowX:"auto", paddingBottom:2 }}>
                {viewWeek.map((d, i) => {
                  const hasData = getDayGrams(d)>0 || d.tapisDuration>0 || d.pilatesDuration>0 || d.otherDuration>0;
                  const isToday = isCurrentWeek && i === getTodayDayIndex();
                  return (
                    <button key={d.day} onClick={() => setActiveDay(i)} style={{
                      flex:"0 0 auto",
                      background: i===activeDay ? "white" : isToday ? "rgba(255,255,255,0.12)" : "rgba(255,255,255,0.05)",
                      color: i===activeDay ? "#0d0f14" : isToday ? "white" : "rgba(255,255,255,0.4)",
                      border: isToday && i!==activeDay ? "1px solid rgba(255,255,255,0.25)" : "none",
                      borderRadius:10, padding:"7px 12px", fontSize:11, fontWeight:600, position:"relative",
                    }}>
                      {d.day}
                      {hasData && <span style={{ position:"absolute", top:3, right:3, width:4, height:4, borderRadius:"50%", background: i===activeDay ? "#0d0f14" : alco.color }} />}
                    </button>
                  );
                })}
              </div>

              <div style={{ display:"flex", flexDirection:"column", gap:20 }}>

                {/* ALCOOL */}
                <div>
                  <div style={{ display:"flex", justifyContent:"space-between", alignItems:"center", marginBottom:11 }}>
                    <div>
                      <div style={{ color:"white", fontSize:13, fontWeight:500 }}>🍷 Alcool</div>
                      <div style={{ color:"rgba(255,255,255,0.28)", fontSize:10 }}>
                        {dayStd > 0 ? `${dayStd.toFixed(1)} verre${dayStd>=2?"s":""} std · ${Math.round(getDayGrams(ad))}g` : "Aucune consommation"}
                      </div>
                    </div>
                    {dayStd > ALCOHOL_DAILY_MAX && <span style={{ background:"#F8717118", border:"1px solid #F8717150", color:"#F87171", borderRadius:99, padding:"2px 8px", fontSize:10, fontWeight:600 }}>⚠ +2/jour</span>}
                  </div>
                  <div style={{ display:"flex", flexDirection:"column", gap:12 }}>
                    {DRINK_TYPES.map(type => (
                      <div key={type.id}>
                        <div style={{ display:"flex", justifyContent:"space-between", alignItems:"center", marginBottom:5 }}>
                          <div style={{ display:"flex", alignItems:"center", gap:7 }}>
                            <span style={{ fontSize:15 }}>{type.emoji}</span>
                            <span style={{ color:"rgba(255,255,255,0.65)", fontSize:12 }}>{type.label}</span>
                            <span style={{ color:"rgba(255,255,255,0.2)", fontSize:10 }}>{type.note}</span>
                          </div>
                          <span style={{ background:"rgba(255,255,255,0.07)", borderRadius:8, padding:"2px 10px", color:ad.drinks?.[type.id]>0?"white":"rgba(255,255,255,0.18)", fontSize:15, fontFamily:"'DM Serif Display',serif", minWidth:32, textAlign:"center" }}>
                            {ad.drinks?.[type.id]||0}
                          </span>
                        </div>
                        <Slider min={0} max={5} step={1} value={ad.drinks?.[type.id]||0}
                          onChange={e => updateDrink(activeDay, type.id, +e.target.value)}
                          color={ad.drinks?.[type.id]>0 ? (dayStd>ALCOHOL_DAILY_MAX?"#F87171":"#86EFAC") : "rgba(255,255,255,0.15)"}
                        />
                      </div>
                    ))}
                  </div>
                </div>

                {/* TAPIS */}
                <div style={{ borderTop:"1px solid rgba(255,255,255,0.06)", paddingTop:18 }}>
                  <div style={{ color:"white", fontSize:13, fontWeight:500, marginBottom:14 }}>🏃 Tapis de marche</div>
                  <div style={{ marginBottom:14 }}>
                    <div style={{ display:"flex", justifyContent:"space-between", alignItems:"center", marginBottom:6 }}>
                      <span style={{ color:"rgba(255,255,255,0.4)", fontSize:11 }}>Vitesse</span>
                      <div style={{ display:"flex", alignItems:"center", gap:7 }}>
                        <span style={{ color:"white", fontFamily:"'DM Serif Display',serif", fontSize:17 }}>{ad.tapisKmh||5}</span>
                        <span style={{ color:"rgba(255,255,255,0.22)", fontSize:10 }}>km/h</span>
                        <span style={{ background:tiColor+"22", border:`1px solid ${tiColor}44`, color:tiColor, borderRadius:99, padding:"1px 7px", fontSize:10, fontWeight:600 }}>{tiLabel}</span>
                      </div>
                    </div>
                    <Slider min={2} max={10} step={0.5} value={ad.tapisKmh||5} onChange={e=>updateDay(activeDay,"tapisKmh",+e.target.value)} color={tiColor} />
                    <div style={{ display:"flex", justifyContent:"space-between", fontSize:8, marginTop:3, color:"rgba(255,255,255,0.18)" }}>
                      <span>2</span><span style={{ color:"#94A3B8" }}>&lt;4 légère</span><span style={{ color:"#86EFAC" }}>4–6 mod.</span><span style={{ color:"#FCD34D" }}>&gt;6 intense</span><span>10</span>
                    </div>
                  </div>
                  <div style={{ marginBottom:14 }}>
                    <div style={{ display:"flex", justifyContent:"space-between", marginBottom:6 }}>
                      <span style={{ color:"rgba(255,255,255,0.4)", fontSize:11 }}>Durée</span>
                      <span style={{ color:"white", fontFamily:"'DM Serif Display',serif", fontSize:17 }}>{ad.tapisDuration||0} <span style={{ fontSize:10, color:"rgba(255,255,255,0.22)" }}>min</span></span>
                    </div>
                    <Slider min={0} max={120} step={5} value={ad.tapisDuration||0} onChange={e=>updateDay(activeDay,"tapisDuration",+e.target.value)} color={tiColor} />
                  </div>
                  <div>
                    <div style={{ display:"flex", justifyContent:"space-between", marginBottom:6 }}>
                      <span style={{ color:"rgba(255,255,255,0.4)", fontSize:11 }}>Pas</span>
                      <span style={{ color:"white", fontFamily:"'DM Serif Display',serif", fontSize:17 }}>{(ad.tapisSteps||0).toLocaleString("fr-FR")}</span>
                    </div>
                    <Slider min={0} max={20000} step={500} value={ad.tapisSteps||0} onChange={e=>updateDay(activeDay,"tapisSteps",+e.target.value)} color={tiColor} />
                    <div style={{ display:"flex", justifyContent:"space-between", fontSize:8, marginTop:3, color:"rgba(255,255,255,0.18)" }}>
                      <span>0</span><span style={{ color:"#86EFAC" }}>7 500 (OMS)</span><span>20 000</span>
                    </div>
                    {(ad.tapisSteps||0)>=7500 && <div style={{ color:"#6EE7B7", fontSize:10, marginTop:4, background:"#6EE7B710", borderRadius:8, padding:"4px 10px" }}>✓ Objectif 7 500 pas atteint</div>}
                  </div>
                </div>

                {/* PILATES */}
                <div style={{ borderTop:"1px solid rgba(255,255,255,0.06)", paddingTop:18 }}>
                  <div style={{ display:"flex", justifyContent:"space-between", alignItems:"center", marginBottom:4 }}>
                    <div>
                      <div style={{ color:"white", fontSize:13, fontWeight:500 }}>🧘 Pilates</div>
                      <div style={{ color:"rgba(255,255,255,0.2)", fontSize:10 }}>activité modérée · renforcement & mobilité</div>
                    </div>
                    <span style={{ color:"white", fontFamily:"'DM Serif Display',serif", fontSize:17 }}>{ad.pilatesDuration||0} <span style={{ fontSize:10, color:"rgba(255,255,255,0.22)" }}>min</span></span>
                  </div>
                  <Slider min={0} max={90} step={5} value={ad.pilatesDuration||0} onChange={e=>updateDay(activeDay,"pilatesDuration",+e.target.value)} color="#86EFAC" />
                  <div style={{ display:"flex", justifyContent:"space-between", fontSize:8, marginTop:3, color:"rgba(255,255,255,0.18)" }}>
                    <span>0</span><span>45 min</span><span>90 min</span>
                  </div>
                </div>

                {/* AUTRE */}
                <div style={{ borderTop:"1px solid rgba(255,255,255,0.06)", paddingTop:18 }}>
                  <div style={{ color:"white", fontSize:13, fontWeight:500, marginBottom:11 }}>⚡ Autre activité</div>
                  <div style={{ display:"flex", justifyContent:"space-between", marginBottom:6 }}>
                    <span style={{ color:"rgba(255,255,255,0.4)", fontSize:11 }}>Durée</span>
                    <span style={{ color:"white", fontFamily:"'DM Serif Display',serif", fontSize:17 }}>{ad.otherDuration||0} <span style={{ fontSize:10, color:"rgba(255,255,255,0.22)" }}>min</span></span>
                  </div>
                  <Slider min={0} max={120} step={5} value={ad.otherDuration||0} onChange={e=>updateDay(activeDay,"otherDuration",+e.target.value)} color={(ad.otherIntensity||"moderate")==="intense"?"#FCD34D":"#86EFAC"} />
                  <div style={{ display:"flex", gap:8, marginTop:10 }}>
                    {["moderate","intense"].map(type => (
                      <button key={type} onClick={() => updateDay(activeDay,"otherIntensity",type)} style={{
                        flex:1, background:(ad.otherIntensity||"moderate")===type?"rgba(255,255,255,0.09)":"rgba(255,255,255,0.03)",
                        border:`1px solid ${(ad.otherIntensity||"moderate")===type?"rgba(255,255,255,0.18)":"rgba(255,255,255,0.06)"}`,
                        color:(ad.otherIntensity||"moderate")===type?"white":"rgba(255,255,255,0.3)",
                        borderRadius:10, padding:"8px", fontSize:11, fontWeight:500,
                      }}>
                        {type==="moderate"?"🚶 Modérée":"⚡ Intense"}
                        <div style={{ fontSize:9, color:"rgba(255,255,255,0.2)", marginTop:2 }}>
                          {type==="moderate"?"vélo, yoga, natation douce":"course, HIIT, natation"}
                        </div>
                      </button>
                    ))}
                  </div>
                </div>

              </div>
            </div>

            {/* Repères */}
            <div style={{ ...CARD(), padding:"14px 18px" }}>
              <div style={{ fontSize:9, color:"rgba(255,255,255,0.2)", letterSpacing:"0.14em", textTransform:"uppercase", marginBottom:8 }}>Repères officiels</div>
              {[
                { icon:"🍷", t:"Max 10 verres std/semaine", s:"Jamais plus de 2/jour · 2 jours sans alcool" },
                { icon:"🏃", t:"150–300 min modérée/semaine", s:"Ou 75–150 min intense — l'intensité compte double" },
                { icon:"❤️", t:"Le sport ne compense pas l'alcool", s:"Foie, cancers, neurotoxicité : mécanismes distincts" },
              ].map((r, i) => (
                <div key={i} style={{ display:"flex", gap:10, alignItems:"flex-start", marginBottom:i<2?7:0 }}>
                  <span style={{ fontSize:13 }}>{r.icon}</span>
                  <div>
                    <div style={{ color:"rgba(255,255,255,0.5)", fontSize:11, fontWeight:500 }}>{r.t}</div>
                    <div style={{ color:"rgba(255,255,255,0.2)", fontSize:10 }}>{r.s}</div>
                  </div>
                </div>
              ))}
            </div>
          </>)}

          {/* ════ VUE MOIS ════ */}
          {view === "month" && (<>
            {Object.keys(monthlyData).length === 0 ? (
              <div style={{ ...CARD(), textAlign:"center", padding:"40px 20px" }}>
                <div style={{ color:"rgba(255,255,255,0.25)", fontSize:13 }}>Pas encore de données</div>
                <div style={{ color:"rgba(255,255,255,0.15)", fontSize:11, marginTop:4 }}>Commence à saisir dans la vue Semaine</div>
              </div>
            ) : Object.entries(monthlyData).map(([month, weeks]) => {
              const avgScore  = Math.round(weeks.reduce((a,w)=>a+w.score,0)/weeks.length);
              const avgZone   = getProtectionZone(avgScore);
              const totalStd  = weeks.reduce((a,w)=>a+w.weeklyStd,0);
              const avgEquiv  = Math.round(weeks.reduce((a,w)=>a+w.weeklyEquiv,0)/weeks.length);
              const totalSteps = weeks.reduce((a,w)=>a+w.weeklySteps,0);
              return (
                <div key={month} style={CARD()}>
                  <div style={{ display:"flex", justifyContent:"space-between", alignItems:"flex-start", marginBottom:14 }}>
                    <div>
                      <div style={{ color:"white", fontSize:14, fontWeight:600, textTransform:"capitalize" }}>{month}</div>
                      <div style={{ color:"rgba(255,255,255,0.3)", fontSize:10, marginTop:2 }}>{weeks.length} sem. enregistrée{weeks.length>1?"s":""}</div>
                    </div>
                    <div style={{ textAlign:"right" }}>
                      <div style={{ color:avgZone.color, fontSize:22, fontFamily:"'DM Serif Display',serif", lineHeight:1 }}>{avgScore}</div>
                      <div style={{ color:avgZone.color, fontSize:9, fontWeight:600 }}>score moy.</div>
                    </div>
                  </div>
                  <div style={{ display:"flex", flexDirection:"column", gap:6, marginBottom:14 }}>
                    {weeks.map(w => (
                      <div key={w.weekKey} style={{ display:"flex", alignItems:"center", gap:8 }}>
                        <div style={{ color:"rgba(255,255,255,0.3)", fontSize:9, minWidth:68 }}>{formatWeekLabel(w.weekKey).split("–")[0].trim()}</div>
                        <MiniBar score={w.score} color={w.zone.color} />
                        <div style={{ color:w.zone.color, fontSize:10, fontWeight:700, minWidth:26, textAlign:"right" }}>{w.score}</div>
                        <button onClick={() => { setViewKey(w.weekKey); setView("week"); setActiveDay(0); }} style={{ background:"rgba(255,255,255,0.06)", border:"none", borderRadius:6, padding:"2px 7px", color:"rgba(255,255,255,0.3)", fontSize:9 }}>voir</button>
                      </div>
                    ))}
                  </div>
                  <div style={{ display:"flex", gap:8, borderTop:"1px solid rgba(255,255,255,0.06)", paddingTop:12 }}>
                    {[
                      { label:"Alcool total",  val:`${totalStd.toFixed(1)} vst` },
                      { label:"Sport moy/sem", val:`${avgEquiv} min` },
                      { label:"Pas tapis",     val:`${(totalSteps/1000).toFixed(0)}k` },
                    ].map(s => (
                      <div key={s.label} style={{ flex:1, background:"rgba(255,255,255,0.04)", borderRadius:10, padding:"8px", textAlign:"center" }}>
                        <div style={{ color:"white", fontSize:13, fontFamily:"'DM Serif Display',serif" }}>{s.val}</div>
                        <div style={{ color:"rgba(255,255,255,0.3)", fontSize:9, marginTop:2 }}>{s.label}</div>
                      </div>
                    ))}
                  </div>
                </div>
              );
            })}
          </>)}

          {/* ════ VUE HISTORIQUE ════ */}
          {view === "history" && (<>
            {allWeekKeys.length === 0 ? (
              <div style={{ ...CARD(), textAlign:"center", padding:"40px 20px" }}>
                <div style={{ color:"rgba(255,255,255,0.25)", fontSize:13 }}>Pas encore d'historique</div>
                <div style={{ color:"rgba(255,255,255,0.15)", fontSize:11, marginTop:4 }}>Les semaines saisies apparaîtront ici</div>
              </div>
            ) : (
              <div style={CARD()}>
                <div style={{ fontSize:9, color:"rgba(255,255,255,0.3)", letterSpacing:"0.14em", textTransform:"uppercase", marginBottom:14 }}>Toutes les semaines</div>
                <div style={{ display:"flex", flexDirection:"column", gap:10 }}>
                  {allWeekKeys.map(wk => {
                    const w    = allWeeks[wk];
                    const wStd  = Math.round((w.reduce((a,d)=>a+getDayGrams(d),0)/10)*10)/10;
                    const wDMax = Math.max(...w.map(d=>getDayStd(d)));
                    const wEq   = w.reduce((a,d)=>a+getDayEquiv(d),0);
                    const a2    = getAlcoStatus(wStd,wDMax);
                    const s2    = getSportStatus(wEq);
                    const sc    = getProtectionScore(a2,s2);
                    const z2    = getProtectionZone(sc);
                    const isNow = wk === currentWeekKey;
                    return (
                      <div key={wk} style={{ background:"rgba(255,255,255,0.03)", border:`1px solid ${isNow?"rgba(255,255,255,0.12)":"rgba(255,255,255,0.05)"}`, borderRadius:14, padding:"12px 14px" }}>
                        <div style={{ display:"flex", alignItems:"center", gap:10, marginBottom:8 }}>
                          <div style={{ flex:1 }}>
                            <div style={{ display:"flex", alignItems:"center", gap:6 }}>
                              <span style={{ color:"white", fontSize:12, fontWeight:600 }}>{formatWeekLabel(wk)}</span>
                              {isNow && <span style={{ background:"rgba(255,255,255,0.1)", color:"rgba(255,255,255,0.45)", fontSize:9, borderRadius:99, padding:"1px 6px" }}>en cours</span>}
                            </div>
                            <div style={{ color:"rgba(255,255,255,0.25)", fontSize:10, marginTop:1 }}>{formatMonthLabel(wk)}</div>
                          </div>
                          <div style={{ textAlign:"right" }}>
                            <div style={{ color:z2.color, fontSize:20, fontFamily:"'DM Serif Display',serif", lineHeight:1 }}>{sc}</div>
                            <div style={{ color:z2.color, fontSize:9 }}>{z2.label.replace("Zone ","")}</div>
                          </div>
                        </div>
                        <div style={{ display:"flex", alignItems:"center", gap:8, marginBottom:8 }}>
                          <MiniBar score={sc} color={z2.color} />
                        </div>
                        <div style={{ display:"flex", gap:6, flexWrap:"wrap", marginBottom:8 }}>
                          <Pill status={a2} />
                          <Pill status={s2} />
                          <span style={{ color:"rgba(255,255,255,0.22)", fontSize:10, alignSelf:"center" }}>{wStd.toFixed(1)} vst · {wEq} min</span>
                        </div>
                        <button onClick={() => { setViewKey(wk); setView("week"); setActiveDay(isNow?getTodayDayIndex():0); }} style={{ background:"rgba(255,255,255,0.06)", border:"none", borderRadius:8, padding:"5px 12px", color:"rgba(255,255,255,0.35)", fontSize:10, width:"100%" }}>
                          Voir le détail →
                        </button>
                      </div>
                    );
                  })}
                </div>
              </div>
            )}
          </>)}

          <div style={{ textAlign:"center", color:"rgba(255,255,255,0.1)", fontSize:9, lineHeight:1.6 }}>
            Outil informatif · OMS, IARC, Lancet 2018, SPF · ne remplace pas un avis médical
          </div>

        </div>
      </div>
    </>
  );
}
