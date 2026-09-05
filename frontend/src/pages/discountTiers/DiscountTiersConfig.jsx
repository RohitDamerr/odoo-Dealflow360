import { useEffect, useState } from "react";
import { DiscountTiersApi } from "../../api/discountTiers.api";
import { useAsync } from "../../hooks/useAsync";
import { Loading, ErrorAlert, SuccessAlert } from "../../components/Ui";

const TIERS = ["bronze", "silver", "gold", "platinum"];

export default function DiscountTiersConfig() {
  const { data: config, loading, error } = useAsync(() => DiscountTiersApi.get(), []);

  const [tierCeilings, setTierCeilings] = useState([]);
  const [categoryCeilings, setCategoryCeilings] = useState([]);
  const [threshold, setThreshold] = useState(0);
  const [saveError, setSaveError] = useState("");
  const [saveMsg, setSaveMsg] = useState("");
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (!config) return;
    setTierCeilings(
      TIERS.map((tier) => config.tierCeilings.find((t) => t.tier === tier) || { tier, maxDiscount: 0 })
    );
    setCategoryCeilings(config.categoryCeilings || []);
    setThreshold(config.financeEscalationThreshold ?? 0);
  }, [config]);

  function updateTier(tier, value) {
    setTierCeilings((prev) => prev.map((t) => (t.tier === tier ? { ...t, maxDiscount: Number(value) } : t)));
  }

  function updateCategory(index, field, value) {
    setCategoryCeilings((prev) => prev.map((c, i) => (i === index ? { ...c, [field]: field === "maxDiscount" ? Number(value) : value } : c)));
  }

  function addCategory() {
    setCategoryCeilings((prev) => [...prev, { category: "", maxDiscount: 0 }]);
  }

  function removeCategory(index) {
    setCategoryCeilings((prev) => prev.filter((_, i) => i !== index));
  }

  async function handleSave(e) {
    e.preventDefault();
    setSaveError("");
    setSaveMsg("");
    setSaving(true);
    try {
      await DiscountTiersApi.save({
        tierCeilings,
        categoryCeilings: categoryCeilings.filter((c) => c.category),
        financeEscalationThreshold: Number(threshold),
      });
      setSaveMsg("Configuration saved.");
    } catch (err) {
      setSaveError(err.response?.data?.message || err.response?.data?.errors?.join(", ") || "Save failed");
    } finally {
      setSaving(false);
    }
  }

  if (loading) return <Loading />;

  return (
    <>
      <div className="page-header"><h1>Discount Tiers Config</h1></div>
      <ErrorAlert message={error || saveError} />
      <SuccessAlert message={saveMsg} />

      <form className="card stack" onSubmit={handleSave}>
        <div>
          <label style={{ fontSize: "0.85rem", fontWeight: 600, color: "var(--text-muted)" }}>Tier ceilings (max discount %)</label>
          {tierCeilings.map((t) => (
            <div key={t.tier} className="grid-2" style={{ gridTemplateColumns: "1fr 1fr", marginTop: "0.4rem" }}>
              <div style={{ alignSelf: "center", textTransform: "capitalize" }}>{t.tier}</div>
              <input type="number" min="0" max="100" value={t.maxDiscount} onChange={(e) => updateTier(t.tier, e.target.value)} />
            </div>
          ))}
        </div>

        <div>
          <label style={{ fontSize: "0.85rem", fontWeight: 600, color: "var(--text-muted)" }}>Category ceilings</label>
          {categoryCeilings.map((c, i) => (
            <div key={i} className="grid-2" style={{ gridTemplateColumns: "2fr 1fr auto", marginTop: "0.4rem", alignItems: "center" }}>
              <input placeholder="category" value={c.category} onChange={(e) => updateCategory(i, "category", e.target.value)} />
              <input type="number" min="0" max="100" value={c.maxDiscount} onChange={(e) => updateCategory(i, "maxDiscount", e.target.value)} />
              <button type="button" className="btn secondary small" onClick={() => removeCategory(i)}>Remove</button>
            </div>
          ))}
          <button type="button" className="btn secondary small" style={{ marginTop: "0.5rem" }} onClick={addCategory}>+ Add category</button>
        </div>

        <div className="field" style={{ maxWidth: 260 }}>
          <label>Finance escalation threshold (blended score)</label>
          <input type="number" min="0" value={threshold} onChange={(e) => setThreshold(e.target.value)} />
        </div>

        <button className="btn" type="submit" disabled={saving}>{saving ? "Saving…" : "Save configuration"}</button>
      </form>
    </>
  );
}
