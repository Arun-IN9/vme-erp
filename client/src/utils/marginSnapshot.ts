import { DEFAULT_RATES } from "./costingCalculator";

export const getTenderEstimateRatesForElement = (
  el: any,
  projectRateRevisionsList: any[],
  projectRateAnalysisList: any[],
  projects: any[],
  dbRates: any
) => {
  const elProjectCode = el.project_code || "";
  const proj = projects.find((p: any) => p.project_code === elProjectCode || p.id === el.project_id);
  const projId = proj?.id || el.project_id;
  const projCode = elProjectCode || proj?.project_code || "";

  let revisionRows = projectRateRevisionsList.filter((r: any) => 
    (projId && r.project_id === projId) || (projCode && r.project_code === projCode)
  );

  let projectRows = projectRateAnalysisList.filter((r: any) => 
    (projId && r.project_id === projId) || (projCode && r.project_code === projCode)
  );

  const elTypeStr = (el.type || "").trim().toUpperCase();
  const elSubTypeStr = (el.sub_type || "").trim().toUpperCase();
  const elMarkStr = (el.mark || "").trim().toUpperCase();

  const isRowMatch = (rowName: string) => {
    const rName = (rowName || "").trim().toUpperCase();
    if (!rName) return false;
    if (rName === elTypeStr || rName === elSubTypeStr || rName === elMarkStr) return true;
    if (elTypeStr && (rName.includes(elTypeStr) || elTypeStr.includes(rName))) return true;
    if (elSubTypeStr && (rName.includes(elSubTypeStr) || elSubTypeStr.includes(rName))) return true;
    if ((elTypeStr.includes("WALL") || elSubTypeStr.includes("WALL") || elMarkStr.startsWith("PW-") || elMarkStr.startsWith("CW-")) && rName.includes("WALL")) return true;
    if ((elTypeStr.includes("SLAB") || elSubTypeStr.includes("SLAB") || elMarkStr.startsWith("PS-") || elMarkStr.startsWith("SS-")) && rName.includes("SLAB")) return true;
    if ((elTypeStr.includes("COLUMN") || elSubTypeStr.includes("COLUMN") || elMarkStr.startsWith("PC-")) && rName.includes("COLUMN")) return true;
    if ((elTypeStr.includes("BEAM") || elSubTypeStr.includes("BEAM") || elMarkStr.startsWith("PB-")) && rName.includes("BEAM")) return true;
    return false;
  };

  const getRatesFromMixDesign = (mixGrade: string, revRow?: any) => {
    let concCost = (dbRates || DEFAULT_RATES).mixRates[mixGrade] || 4827;
    const steelCost = (dbRates || DEFAULT_RATES).steelBasicPerTonne / 1000 || 62;
    if (revRow?.mixDesignConcreteRates && revRow.mixDesignConcreteRates[mixGrade] !== undefined) {
      if (revRow.mixDesignConcreteRates[mixGrade] > 0) {
        concCost = revRow.mixDesignConcreteRates[mixGrade];
      }
    }
    return { concreteRate: concCost, steelRate: steelCost };
  };

  const baseMixGrade = typeof el.mould_data === 'string' ? JSON.parse(el.mould_data)?.info?.mixDesign : el.mould_data?.info?.mixDesign;
  const grade = baseMixGrade || el.grade || "M40";

  let matchRev: any = null;
  if (revisionRows.length > 0) {
    const sorted = [...revisionRows].sort((a, b) => {
      const d1 = a.effectiveDate ? new Date(a.effectiveDate).getTime() : 0;
      const d2 = b.effectiveDate ? new Date(b.effectiveDate).getTime() : 0;
      return d2 - d1;
    });
    matchRev = sorted[0];
  }

  let matchTe: any = null;
  if (projectRows.length > 0) {
    matchTe = projectRows.find((r: any) => isRowMatch(r.element_name));
  }

  if (matchTe) {
    return {
      concreteRate: matchTe.concrete || getRatesFromMixDesign(grade, matchRev).concreteRate,
      steelRate: matchTe.steel || getRatesFromMixDesign(grade, matchRev).steelRate
    };
  }

  return getRatesFromMixDesign(grade, matchRev);
};

export const computeLiveConcreteRate = (
  pCode: string, 
  grade: string,
  projectRawRatesList: any[],
  projectDesignMixList: any[]
) => {
  let rawRates = projectRawRatesList.filter((r: any) => r.project_code === pCode);
  let mixProps = projectDesignMixList.filter((r: any) => r.project_code === pCode);

  const normGrade = (grade || "M40").trim().toUpperCase() === "M50_HCS" ? "M50-HCS" : (grade || "M40").trim().toUpperCase();

  let sum = 0;
  mixProps.forEach((propRow: any) => {
    const dbCol = normGrade.toLowerCase().replace("-", "_");
    const propQty = (propRow.grades && propRow.grades[normGrade] !== undefined) 
      ? Number(propRow.grades[normGrade]) 
      : Number(propRow[dbCol] || 0);

    if (propQty > 0) {
      const propName = (propRow.item || "").toLowerCase().replace(/[^a-z0-9]/g, "");
      const rateItem = rawRates.find((r: any) => {
        const rawName = (r.item || "").toLowerCase().replace(/[^a-z0-9]/g, "");
        return rawName === propName || rawName.includes(propName) || propName.includes(rawName);
      });
      const rateVal = rateItem ? Number(rateItem.rate) : 0;
      sum += propQty * rateVal;
    }
  });
  return sum;
};

export function calculateElementActiveMargin(
  el: any,
  projectRateRevisionsList: any[],
  projectRateAnalysisList: any[],
  projectRawRatesList: any[],
  projectDesignMixList: any[],
  projects: any[],
  dbRates: any,
  existingMouldData?: any
) {
  const pCode = el.project_code || "";
  const mouldData = existingMouldData || (typeof el.mould_data === 'string' ? JSON.parse(el.mould_data) : (el.mould_data || {}));
  
  let trackerBillingRate = 0;
  let trackerMaterialRate = 0;
  let trackerConsumableRate = 0;
  let trackerLabourRate = 0;
  let trackerSteelRate = 62;

  const mixGrade = mouldData?.info?.mixDesign || el.grade || "M40";
  const tenderRates = getTenderEstimateRatesForElement(el, projectRateRevisionsList, projectRateAnalysisList, projects, dbRates);

  let activePeriodIndex = 0;
  let activeMargin = 2500;
  let liveConcreteRate = tenderRates.concreteRate;
  let liveSteelRate = tenderRates.steelRate;
  let liveLabourRate = 2500;
  let activeConcreteRate = tenderRates.concreteRate;
  let activeSteelRate = tenderRates.steelRate;
  let activeStrandsRate = 70;
  let activeLabourRate = 2500;

  try {
    if (pCode) {
      let analysisRows = projectRateAnalysisList.filter((r: any) => r.project_code === pCode || r.project_id === el.project_id);

      const elTypeCleaned = (el.type || "").toLowerCase().replace(/precast/g, "").trim();
      const matchEl = analysisRows.find((r: any) => {
        const rName = (r.element_name || "").toLowerCase();
        return rName.includes(elTypeCleaned) || elTypeCleaned.includes(rName);
      });

      let userFixedMargin = 2500;
      if (matchEl) {
        const comp = computeLiveConcreteRate(pCode, mixGrade, projectRawRatesList, projectDesignMixList);
        if (comp > 0) {
          liveConcreteRate = comp;
        } else if (matchEl.concrete) {
          liveConcreteRate = Number(matchEl.concrete);
        }

        const rawSteel = projectRawRatesList.find((r: any) => r.project_code === pCode && (r.item || "").toLowerCase() === "steel");
        if (rawSteel && Number(rawSteel.rate) > 0) {
          liveSteelRate = Number(rawSteel.rate);
        } else if (matchEl.steel) {
          liveSteelRate = Number(matchEl.steel);
        }

        if (matchEl.labour) liveLabourRate = Number(matchEl.labour) + (Number(matchEl.hcs_labour) || 0);
        if (matchEl.margin_revised !== undefined) userFixedMargin = Number(matchEl.margin_revised);
        else if (matchEl.margin !== undefined) userFixedMargin = Number(matchEl.margin);
      } else {
        const comp = computeLiveConcreteRate(pCode, mixGrade, projectRawRatesList, projectDesignMixList);
        if (comp > 0) liveConcreteRate = comp;
        
        const rawSteel = projectRawRatesList.find((r: any) => r.project_code === pCode && (r.item || "").toLowerCase() === "steel");
        if (rawSteel && Number(rawSteel.rate) > 0) {
          liveSteelRate = Number(rawSteel.rate);
        }
      }

      const rebarDensity = matchEl ? Number(matchEl.rebar_density || 160) : 160;
      const strandsDensity = matchEl ? Number(matchEl.strands_density || 0) : 0;
      const consumablesCost = matchEl ? Number(matchEl.consumables || 500) : 500;
      const machineryCost = matchEl ? (Number(matchEl.plant_machinery || 750) + Number(matchEl.hcs_machinery || 0)) : 750;
      const additionalCosts = matchEl ? (matchEl.additional_costs || []).reduce((acc: number, curr: any) => {
        const q = curr.qty || 1;
        const r = curr.estimate_rate ?? 0;
        return acc + (r * q);
      }, 0) : 0;

      const steelCostPerCum = tenderRates.steelRate > 500 ? tenderRates.steelRate : (tenderRates.steelRate * rebarDensity);
      const strandsCostPerCum = matchEl && Number(matchEl.strands) > 500 
        ? Number(matchEl.strands) 
        : ((matchEl ? Number(matchEl.strands || 70) : 70) * strandsDensity);

      const baselineDirect = tenderRates.concreteRate + 
                             steelCostPerCum + 
                             strandsCostPerCum + 
                             liveLabourRate + 
                             consumablesCost + 
                             machineryCost + 
                             additionalCosts;
      const pBilling = trackerBillingRate || (baselineDirect + userFixedMargin);

      let savedRevs = projectRateRevisionsList.filter((r: any) => r.project_code === pCode || r.project_id === el.project_id);
      if (savedRevs.length > 0) {
         savedRevs = [...savedRevs].sort((a: any, b: any) => (a.effectiveDate || "").localeCompare(b.effectiveDate || ""));
      }

      if (Array.isArray(savedRevs) && savedRevs.length > 0) {
        activePeriodIndex = savedRevs.length;
        const latestRev = savedRevs[savedRevs.length - 1];
        const elGrade = (el.grade || "M40").trim();
        
        activeConcreteRate = (latestRev.mixDesignConcreteRates && latestRev.mixDesignConcreteRates[elGrade] !== undefined && latestRev.mixDesignConcreteRates[elGrade] > 0)
          ? latestRev.mixDesignConcreteRates[elGrade]
          : liveConcreteRate;
        activeSteelRate = (latestRev.steelRatePerTn || latestRev.steelRate) > 0 
          ? ((latestRev.steelRatePerTn || latestRev.steelRate) / 1000) 
          : (liveSteelRate > 500 ? (liveSteelRate / 1000) : liveSteelRate);
        activeStrandsRate = (latestRev.strandsRatePerTn || latestRev.strandsRate) > 0 
          ? ((latestRev.strandsRatePerTn || latestRev.strandsRate) / 1000) 
          : (matchEl && Number(matchEl.strands) > 500 ? (Number(matchEl.strands) / strandsDensity) : (matchEl ? Number(matchEl.strands || 70) : 70));
        activeLabourRate = (latestRev.labourRatePerCum || latestRev.labourRate) > 0 
          ? (latestRev.labourRatePerCum || latestRev.labourRate) 
          : liveLabourRate;

        const activeSteelCostPerCum = activeSteelRate > 500 ? activeSteelRate : (activeSteelRate * rebarDensity);
        const activeStrandsCostPerCum = activeStrandsRate > 500 ? activeStrandsRate : (activeStrandsRate * strandsDensity);

        const pDirect = activeConcreteRate + 
                        activeSteelCostPerCum + 
                        activeStrandsCostPerCum + 
                        activeLabourRate + 
                        consumablesCost + 
                        machineryCost + 
                        additionalCosts;

        if (latestRev.margin !== undefined && Number(latestRev.margin) > 0) {
          activeMargin = Number(latestRev.margin);
        } else if (latestRev.margin_revised !== undefined && Number(latestRev.margin_revised) > 0) {
          activeMargin = Number(latestRev.margin_revised);
        } else {
          activeMargin = Math.round(pBilling - pDirect);
        }
      } else {
        const strandsRatePerKg = matchEl && Number(matchEl.strands) > 500 
          ? (Number(matchEl.strands) / strandsDensity) 
          : (matchEl ? Number(matchEl.strands || 70) : 70);

        activeConcreteRate = liveConcreteRate;
        activeSteelRate = liveSteelRate > 500 ? (liveSteelRate / 1000) : liveSteelRate;
        activeStrandsRate = strandsRatePerKg;
        activeLabourRate = liveLabourRate;

        const activeSteelCostPerCum = activeSteelRate > 500 ? activeSteelRate : (activeSteelRate * rebarDensity);
        const activeStrandsCostPerCum = activeStrandsRate > 500 ? activeStrandsRate : (activeStrandsRate * strandsDensity);

        const pDirect = activeConcreteRate + 
                        activeSteelCostPerCum + 
                        activeStrandsCostPerCum + 
                        activeLabourRate + 
                        consumablesCost + 
                        machineryCost + 
                        additionalCosts;

        activeMargin = Math.round(pBilling - pDirect);
      }
    }
  } catch (e) {}

  mouldData.costing_rates = {
    ...(mouldData.costing_rates || {}),
    periodIndex: activePeriodIndex,
    margin: activeMargin,
    concreteRate: activeConcreteRate,
    steelRate: activeSteelRate,
    strandsRate: activeStrandsRate,
    labourRate: activeLabourRate,
    mouldLab: mouldData.costing_rates?.mouldLab ?? 350,
    steelLab: mouldData.costing_rates?.steelLab ?? 5,
    concLab: mouldData.costing_rates?.concLab ?? 150,
    trackerBillingRate,
    trackerMaterialRate,
    trackerConsumableRate,
    trackerLabourRate,
    trackerSteelRate
  };

  return mouldData;
}
