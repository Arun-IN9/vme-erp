# RESEARCH.md — 45KL Precast Long Wall Mould Drawing PW-02(M) Analysis

## Reference Document
- **Source File:** `C:\Users\Admin\Desktop\VME Drawings\Tank Drawing\PT Tank\45 KL Tank\PW-02(M).pdf`
- **Rendered Artifact:** `C:\Users\Admin\.gemini\antigravity-ide\brain\81d534ed-2c98-413a-a0d6-f848aa580178\pw02m_reference.png`
- **Extracted Text JSON:** `C:\Users\Admin\.gemini\antigravity-ide\brain\81d534ed-2c98-413a-a0d6-f848aa580178\pw02m_text.json`
- **Applicability:** PW-02 Long Wall panel and PW-04 Long Wall panel (identical opposite walls) for 45KL tanks and customized tanks above 40KL.

---

## 1. Key Engineering Differences: Short Wall (PW-01/03) vs Long Wall (PW-02/04)

| Feature | Short Wall PW-01 / PW-03 (45KL/Std) | Long Wall PW-02 / PW-04 (45KL) |
| :--- | :--- | :--- |
| **Panel Length ($L$)** | $2750\text{ mm}$ (clear $W + 2t = 2500 + 250$) | **$5700\text{ mm}$** (clear $L + t - \text{returns} = 6000 + 125 - 425$ or client pinwheel) |
| **Panel Height ($H$)** | $3150\text{ mm}$ | **$3150\text{ mm}$** ($750\text{ mm}$ toe + $1770\text{ mm}$ mid + $630\text{ mm}$ top) |
| **Wall Thickness ($t$)** | $125\text{ mm}$ body | **$125\text{ mm}$ body** |
| **Corbel Dimensions** | $175\text{ mm}$ width $\times 200\text{ mm}$ drop (Total width $300\text{ mm}$) | **$175\text{ mm}$ width $\times 200\text{ mm}$ drop** (Total width $300\text{ mm}$) |
| **Corbel Span** | $2500\text{ mm}$ continuous ($125\text{ mm}$ end returns) | **$3660\text{ mm}$** centered ($1020\text{ mm}$ end returns: $1020 + 3660 + 1020 = 5700$) |
| **Concrete Volume** | $1.28\text{ m}^3$ | **$2.74\text{ m}^3$** |
| **Precast Unit Weight** | $3210.49\text{ kg}$ | **$6860.25\text{ kg}$** |
| **Starter Dowels (N5)** | $56\text{ bars}$ (T10 @ $100\text{ C/C}$) | **$107\text{ bars}$** (T10 @ $100\text{ C/C}$ in $1000\text{ mm}$ groups) |
| **Drawing Scale** | $1:30$ | **$1:40$** (Elevation & Sections) to fit $5700\text{ mm}$ onto A3 sheet |
| **Shared Mould / Typical** | PW-01 & PW-03 | **PW-02 & PW-04** (Count = 2) |

---

## 2. Dimension Chains (View A: Main Elevation)

### Top Horizontal Chains (Bent 90° into Left Vertical Chains)
1. **Tier 1: Overall Length & Height**
   - Horizontal: **$5700\text{ mm}$** (`LENGTH`)
   - Left Vertical Drop: **$3150\text{ mm}$**
2. **Tier 2: Corbel Profile & Vertical Elevation Zones**
   - Horizontal: $1020\text{ mm}$ return | $1435\text{ mm}$ | $790\text{ mm}$ | $1435\text{ mm}$ | $1020\text{ mm}$ return = **$5700\text{ mm}$** (`CORBEL`)
   - Left Vertical Drop: $630\text{ mm}$ (corbel drop) | $1770\text{ mm}$ (mid zone) | $750\text{ mm}$ (toe zone) = **$3150\text{ mm}$**
3. **Tier 3: Lifting Anchors & Erection Sleeves (N1 / N4)**
   - Horizontal: $610\text{ mm}$ | $1650\text{ mm}$ | $1180\text{ mm}$ | $1650\text{ mm}$ | $610\text{ mm}$ = **$5700\text{ mm}$** (`N1/N4/ERECTION SLEEVE`)
4. **Tier 4: Column Pockets & End Recesses (N2)**
   - Horizontal: $610\text{ mm}$ | $2475\text{ mm}$ | $750\text{ mm}$ | $2475\text{ mm}$ | $610\text{ mm}$ = **$5700\text{ mm}$** (`N2 RECESS`)
   - Intermediate Pocket widths: $200\text{ mm}$, $511\text{ mm}$, $1449\text{ mm}$, $979\text{ mm}$, $1450\text{ mm}$
5. **Tier 5: Vertical PT Ducts Spacing Chain**
   - Elevation marks: Levels at $495\text{ mm}$, $630\text{ mm}$, $930\text{ mm}$, $1770\text{ mm}$, $3035\text{ mm}$, and $3150\text{ mm}$.
   - Side pockets: $10\text{ mm}$ chamfer, $35\text{ mm}$, $60\text{ mm}$, $115\text{ mm}$, and $495\text{ mm}$ step details.

### Bottom Dowel Chains
- Groups: $850\text{ mm}$ | $1000\text{ mm}$ | $1000\text{ mm}$ | $1000\text{ mm}$ | $1000\text{ mm}$ | $850\text{ mm}$ = **$5700\text{ mm}$**
- End offsets: $50\text{ mm}$
- Dowel Bar Type: `T10@100C/C`, `T10-U BAR N5`
- Total Count: **107 bars**

---

## 3. Section Views & Details

1. **SECTION 1 (Scale 1:40):**
   - Vertical cut through wall body and top corbel nib.
   - Body thickness: $125\text{ mm}$; Corbel projection: $175\text{ mm}$; Total top width: $300\text{ mm}$.
   - Top stepped rebate: $50\text{ mm} \times 150\text{ mm} \times 200\text{ mm}$ pocket.
   - Bottom projecting starter dowel: $495\text{ mm}$ projection with $90^\circ$ hook ($55\text{ mm}$, $35/35\text{ mm}$, callout `N5`).
   - PT duct level callouts: $930\text{ mm}$, $630\text{ mm}$, $495\text{ mm}$, $3035\text{ mm}$, $3150\text{ mm}$.
2. **SECTION 2 (Scale 1:40):**
   - Vertical cross-section through sleeve / pocket zone.
   - Wall thickness: $125\text{ mm}$, sleeve height: $495\text{ mm}$, pocket details.
3. **SECTION 3 (Scale 1:40):**
   - Horizontal plan section looking down.
   - Overall length $5700\text{ mm}$, corbel projection $175\text{ mm}$, corbel length $3660\text{ mm}$ ($1435 + 790 + 1435$), end returns $1020\text{ mm}$.
   - PT duct holes: $40\varnothing\text{ hole}$.
   - Rebar callout: `L1 -T16 @150 mm`.
4. **NOTCH DETAIL (Scale 1:10):**
   - Stepped rebate notch polygon: $50\text{ mm}$, $50\text{ mm}$, $10\text{ mm}$.
5. **3D VIEW:**
   - Axonometric projection showing $5700\text{ mm}$ long panel, corbel shelf nib, side PT duct pockets, lifting loops, and starter dowels.

---

## 4. Fabrication Schedules

1. **Weight Schedule For PW-02:**
   - `Dwg,No`: `PW-02`
   - `Volume`: `2.74 m³`
   - `Weight`: `6860.25 kg`
2. **Insert Schedule For PW-02:**
   - `N1`: `RR-SA-3.0-160` (Count: 4)
   - `N4`: `RR-SA-1.4-160` (Count: 8)
   - `N10`: `40 Dia Duct` (Count: 4)
3. **Typical Schedule For PW-02:**
   - `PW-02`: Mark `PW-02` (Count: 1)
   - `PW-04`: Mark `PW-04` (Count: 1)
   - Total Shared Mould Units = 2
4. **Projecting Bar Schedule:**
   - `Ref.No`: `N5`
   - `Bar Diameter`: `10 mm`
   - `Count`: `107`

---

## 5. Parametric Scaling for Customized Tanks (> 40KL)

For tanks with capacity $> 40\text{ KL}$ (e.g. $45\text{ KL}$, $50\text{ KL}$, or custom length $L \ge 4000\text{ mm}$):
- If the tank is $45\text{ KL}$ or custom dimensions close to $6000\text{ mm} \times 2500\text{ mm} \times 3000\text{ mm}$, use the verified client dimensions ($L = 5700$, $H = 3150$, $t = 125$, $\text{corbel} = 3660$, $107$ dowels, weight $6860.25\text{ kg}$).
- For arbitrary custom dimensions $> 40\text{ KL}$:
  - $L_{\text{panel}} = L_{\text{tank}} - 300\text{ mm}$ (pinwheel return)
  - Corbel length $\approx L_{\text{panel}} - 2 \times 1020\text{ mm}$ (proportional)
  - Dowel count dynamically computed: $\approx \lfloor(L_{\text{panel}} - 100) / 100\rfloor \times 2$ or client-specified BBS.
  - Scale dynamically switches to $1:40$ to maintain clean fit on A3 landscape.
