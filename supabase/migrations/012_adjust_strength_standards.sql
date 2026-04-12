-- Migration 012: Adjust strength standards to align with established online benchmarks
-- Cross-referenced against Rippetoe/Kilgore, ExRx, StrengthLevel, and BW-ratio consensus
--
-- Fixes:
-- 1. Sumo Deadlift: Reduced from 11% to ~3% above conventional (both sexes)
-- 2. Bench Press P50 (male): Reduced by ~5% to match intermediate consensus
-- 3. Weighted Dip (male): Reduced all levels (P100 was near world-record territory)
-- 4. Weighted Dip (female): Widened P25-P50 gap (was only 2-5 kg, too compressed)
-- 5. Incline Bench Press (male): Reduced ratio to flat bench from ~90% to ~78%
-- 6. Romanian Deadlift (male): Reduced ratio to conventional DL from ~81% to ~72%

-- ── Fix 1: Sumo Deadlift (male) ────────────────────────────────────
-- New values = conventional DL × 1.03, P100 = new P75 × 1.30
UPDATE strength_standards SET p25=85,  p50=117, p75=153, p100=199 WHERE exercise='Sumo Deadlift' AND sex='male' AND weight_class=59;
UPDATE strength_standards SET p25=96,  p50=129, p75=167, p100=217 WHERE exercise='Sumo Deadlift' AND sex='male' AND weight_class=66;
UPDATE strength_standards SET p25=109, p50=144, p75=184, p100=239 WHERE exercise='Sumo Deadlift' AND sex='male' AND weight_class=74;
UPDATE strength_standards SET p25=125, p50=161, p75=204, p100=265 WHERE exercise='Sumo Deadlift' AND sex='male' AND weight_class=83;
UPDATE strength_standards SET p25=139, p50=178, p75=222, p100=289 WHERE exercise='Sumo Deadlift' AND sex='male' AND weight_class=93;
UPDATE strength_standards SET p25=157, p50=198, p75=244, p100=317 WHERE exercise='Sumo Deadlift' AND sex='male' AND weight_class=105;
UPDATE strength_standards SET p25=176, p50=219, p75=269, p100=350 WHERE exercise='Sumo Deadlift' AND sex='male' AND weight_class=120;
UPDATE strength_standards SET p25=185, p50=231, p75=282, p100=367 WHERE exercise='Sumo Deadlift' AND sex='male' AND weight_class=121;

-- ── Fix 1: Sumo Deadlift (female) ──────────────────────────────────
-- New values = conventional DL × 1.03, P100 = new P75 × 1.30
UPDATE strength_standards SET p25=47, p50=71, p75=99,  p100=129 WHERE exercise='Sumo Deadlift' AND sex='female' AND weight_class=47;
UPDATE strength_standards SET p25=53, p50=77, p75=107, p100=139 WHERE exercise='Sumo Deadlift' AND sex='female' AND weight_class=52;
UPDATE strength_standards SET p25=57, p50=82, p75=113, p100=147 WHERE exercise='Sumo Deadlift' AND sex='female' AND weight_class=57;
UPDATE strength_standards SET p25=61, p50=88, p75=119, p100=155 WHERE exercise='Sumo Deadlift' AND sex='female' AND weight_class=63;
UPDATE strength_standards SET p25=65, p50=93, p75=126, p100=164 WHERE exercise='Sumo Deadlift' AND sex='female' AND weight_class=69;
UPDATE strength_standards SET p25=70, p50=99, p75=132, p100=172 WHERE exercise='Sumo Deadlift' AND sex='female' AND weight_class=76;
UPDATE strength_standards SET p25=75, p50=105, p75=139, p100=181 WHERE exercise='Sumo Deadlift' AND sex='female' AND weight_class=84;
UPDATE strength_standards SET p25=79, p50=109, p75=144, p100=187 WHERE exercise='Sumo Deadlift' AND sex='female' AND weight_class=85;

-- ── Fix 2: Bench Press P50 (male) ──────────────────────────────────
-- Reduced by ~5% to bring from ~1.22x BW to ~1.16x BW (closer to ExRx/SL intermediate)
-- Only P50 changes; P25, P75, P100 remain unchanged
UPDATE strength_standards SET p50=68  WHERE exercise='Bench Press' AND sex='male' AND weight_class=59;
UPDATE strength_standards SET p50=76  WHERE exercise='Bench Press' AND sex='male' AND weight_class=66;
UPDATE strength_standards SET p50=86  WHERE exercise='Bench Press' AND sex='male' AND weight_class=74;
UPDATE strength_standards SET p50=97  WHERE exercise='Bench Press' AND sex='male' AND weight_class=83;
UPDATE strength_standards SET p50=108 WHERE exercise='Bench Press' AND sex='male' AND weight_class=93;
UPDATE strength_standards SET p50=122 WHERE exercise='Bench Press' AND sex='male' AND weight_class=105;
UPDATE strength_standards SET p50=136 WHERE exercise='Bench Press' AND sex='male' AND weight_class=120;
UPDATE strength_standards SET p50=143 WHERE exercise='Bench Press' AND sex='male' AND weight_class=121;

-- ── Fix 3: Weighted Dip (male) ─────────────────────────────────────
-- P25 reduced 10%, P50/P75 reduced 15%, P100 = new P75 × 1.25
-- At 83kg: added weight now 13/33/60/96 kg (was 24/53/85/127)
UPDATE strength_standards SET p25=67,  p50=83,  p75=107, p100=134 WHERE exercise='Weighted Dip' AND sex='male' AND weight_class=59;
UPDATE strength_standards SET p25=76,  p50=93,  p75=117, p100=146 WHERE exercise='Weighted Dip' AND sex='male' AND weight_class=66;
UPDATE strength_standards SET p25=86,  p50=104, p75=130, p100=163 WHERE exercise='Weighted Dip' AND sex='male' AND weight_class=74;
UPDATE strength_standards SET p25=96,  p50=116, p75=143, p100=179 WHERE exercise='Weighted Dip' AND sex='male' AND weight_class=83;
UPDATE strength_standards SET p25=108, p50=128, p75=156, p100=195 WHERE exercise='Weighted Dip' AND sex='male' AND weight_class=93;
UPDATE strength_standards SET p25=122, p50=142, p75=171, p100=214 WHERE exercise='Weighted Dip' AND sex='male' AND weight_class=105;
UPDATE strength_standards SET p25=137, p50=158, p75=189, p100=236 WHERE exercise='Weighted Dip' AND sex='male' AND weight_class=120;
UPDATE strength_standards SET p25=151, p50=173, p75=204, p100=255 WHERE exercise='Weighted Dip' AND sex='male' AND weight_class=121;

-- ── Fix 4: Weighted Dip P25 (female) ───────────────────────────────
-- P25 set to ~0.90x weight class (was exactly bodyweight, creating 2-5kg P25-P50 gap)
-- New P25-P50 gap: 7-14 kg (was 2-5 kg). P50/P75/P100 unchanged.
UPDATE strength_standards SET p25=42 WHERE exercise='Weighted Dip' AND sex='female' AND weight_class=47;
UPDATE strength_standards SET p25=47 WHERE exercise='Weighted Dip' AND sex='female' AND weight_class=52;
UPDATE strength_standards SET p25=51 WHERE exercise='Weighted Dip' AND sex='female' AND weight_class=57;
UPDATE strength_standards SET p25=57 WHERE exercise='Weighted Dip' AND sex='female' AND weight_class=63;
UPDATE strength_standards SET p25=62 WHERE exercise='Weighted Dip' AND sex='female' AND weight_class=69;
UPDATE strength_standards SET p25=68 WHERE exercise='Weighted Dip' AND sex='female' AND weight_class=76;
UPDATE strength_standards SET p25=76 WHERE exercise='Weighted Dip' AND sex='female' AND weight_class=84;
UPDATE strength_standards SET p25=81 WHERE exercise='Weighted Dip' AND sex='female' AND weight_class=85;

-- ── Fix 5: Incline Bench Press (male) ──────────────────────────────
-- Ratio to flat bench reduced from ~90% to ~78%. P100 = new P75 × 1.25.
UPDATE strength_standards SET p25=40, p50=53,  p75=75,  p100=94  WHERE exercise='Incline Bench Press' AND sex='male' AND weight_class=59;
UPDATE strength_standards SET p25=45, p50=59,  p75=83,  p100=104 WHERE exercise='Incline Bench Press' AND sex='male' AND weight_class=66;
UPDATE strength_standards SET p25=52, p50=67,  p75=92,  p100=115 WHERE exercise='Incline Bench Press' AND sex='male' AND weight_class=74;
UPDATE strength_standards SET p25=60, p50=76,  p75=102, p100=128 WHERE exercise='Incline Bench Press' AND sex='male' AND weight_class=83;
UPDATE strength_standards SET p25=68, p50=84,  p75=113, p100=141 WHERE exercise='Incline Bench Press' AND sex='male' AND weight_class=93;
UPDATE strength_standards SET p25=77, p50=95,  p75=125, p100=156 WHERE exercise='Incline Bench Press' AND sex='male' AND weight_class=105;
UPDATE strength_standards SET p25=88, p50=106, p75=138, p100=173 WHERE exercise='Incline Bench Press' AND sex='male' AND weight_class=120;
UPDATE strength_standards SET p25=93, p50=112, p75=145, p100=181 WHERE exercise='Incline Bench Press' AND sex='male' AND weight_class=121;

-- ── Fix 6: Romanian Deadlift (male) ────────────────────────────────
-- Ratio to conventional DL reduced from ~81% to ~72%. P100 = new P75 × 1.25.
UPDATE strength_standards SET p25=60,  p50=82,  p75=107, p100=134 WHERE exercise='Romanian Deadlift' AND sex='male' AND weight_class=59;
UPDATE strength_standards SET p25=67,  p50=90,  p75=117, p100=146 WHERE exercise='Romanian Deadlift' AND sex='male' AND weight_class=66;
UPDATE strength_standards SET p25=76,  p50=101, p75=129, p100=161 WHERE exercise='Romanian Deadlift' AND sex='male' AND weight_class=74;
UPDATE strength_standards SET p25=87,  p50=112, p75=143, p100=179 WHERE exercise='Romanian Deadlift' AND sex='male' AND weight_class=83;
UPDATE strength_standards SET p25=97,  p50=125, p75=156, p100=195 WHERE exercise='Romanian Deadlift' AND sex='male' AND weight_class=93;
UPDATE strength_standards SET p25=109, p50=138, p75=171, p100=214 WHERE exercise='Romanian Deadlift' AND sex='male' AND weight_class=105;
UPDATE strength_standards SET p25=123, p50=153, p75=188, p100=235 WHERE exercise='Romanian Deadlift' AND sex='male' AND weight_class=120;
UPDATE strength_standards SET p25=130, p50=161, p75=197, p100=246 WHERE exercise='Romanian Deadlift' AND sex='male' AND weight_class=121;
