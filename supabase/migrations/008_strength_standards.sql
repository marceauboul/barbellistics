-- Migration 008: Create strength_standards and age_multipliers tables
-- Moves hardcoded JS constants into database for easier updates

-- ── strength_standards ──────────────────────────────────────────
CREATE TABLE IF NOT EXISTS strength_standards (
  id SERIAL PRIMARY KEY,
  exercise TEXT NOT NULL,
  sex TEXT NOT NULL CHECK (sex IN ('male', 'female')),
  weight_class INTEGER NOT NULL,
  p25 NUMERIC NOT NULL,
  p50 NUMERIC NOT NULL,
  p75 NUMERIC NOT NULL,
  p100 NUMERIC,
  UNIQUE(exercise, sex, weight_class)
);

ALTER TABLE strength_standards ENABLE ROW LEVEL SECURITY;
CREATE POLICY "Anyone can read strength standards"
  ON strength_standards FOR SELECT USING (true);

-- ── age_multipliers ─────────────────────────────────────────────
CREATE TABLE IF NOT EXISTS age_multipliers (
  id SERIAL PRIMARY KEY,
  sex TEXT NOT NULL CHECK (sex IN ('male', 'female')),
  age_band TEXT NOT NULL,
  multiplier NUMERIC NOT NULL,
  UNIQUE(sex, age_band)
);

ALTER TABLE age_multipliers ENABLE ROW LEVEL SECURITY;
CREATE POLICY "Anyone can read age multipliers"
  ON age_multipliers FOR SELECT USING (true);

-- ── Seed age_multipliers (corrected from McCulloch coefficients) ──
INSERT INTO age_multipliers (sex, age_band, multiplier) VALUES
  ('male', '20-29', 1.00),
  ('male', '30-39', 1.00),
  ('male', '40-49', 0.95),
  ('male', '50-59', 0.85),
  ('male', '60-69', 0.72),
  ('male', '70+',   0.58),
  ('female', '20-29', 1.00),
  ('female', '30-39', 1.00),
  ('female', '40-49', 0.95),
  ('female', '50-59', 0.86),
  ('female', '60-69', 0.74),
  ('female', '70+',   0.60)
ON CONFLICT (sex, age_band) DO UPDATE SET multiplier = EXCLUDED.multiplier;

-- ── Seed strength_standards ─────────────────────────────────────
-- P100 values corrected: world records replaced with ~1.25-1.3x P75
-- (achievable "top 5% of trained lifters")
-- Exercises that had null P100 now get ~1.25x P75

INSERT INTO strength_standards (exercise, sex, weight_class, p25, p50, p75, p100) VALUES
-- Back Squat (male) — P100 corrected from world records to ~1.30x P75
('Back Squat','male',59,68,95,127,165),
('Back Squat','male',66,77,106,139,181),
('Back Squat','male',74,89,120,155,202),
('Back Squat','male',83,102,135,171,222),
('Back Squat','male',93,116,150,189,246),
('Back Squat','male',105,131,167,209,272),
('Back Squat','male',120,149,188,231,300),
('Back Squat','male',121,156,197,243,316),
-- Back Squat (female) — P100 corrected
('Back Squat','female',47,37,57,82,107),
('Back Squat','female',52,41,63,89,116),
('Back Squat','female',57,45,67,94,122),
('Back Squat','female',63,49,72,100,130),
('Back Squat','female',69,52,77,105,137),
('Back Squat','female',76,57,82,111,144),
('Back Squat','female',84,61,87,118,153),
('Back Squat','female',85,65,91,123,160),

-- Bench Press (male) — P100 corrected from world records to ~1.30x P75
('Bench Press','male',59,51,72,96,125),
('Bench Press','male',66,58,80,106,138),
('Bench Press','male',74,67,90,118,153),
('Bench Press','male',83,77,102,131,170),
('Bench Press','male',93,87,114,145,189),
('Bench Press','male',105,99,128,160,208),
('Bench Press','male',120,113,143,177,230),
('Bench Press','male',121,119,150,186,242),
-- Bench Press (female) — P100 corrected
('Bench Press','female',47,23,38,55,72),
('Bench Press','female',52,25,41,61,79),
('Bench Press','female',57,28,45,65,85),
('Bench Press','female',63,31,49,70,91),
('Bench Press','female',69,34,52,74,96),
('Bench Press','female',76,37,57,79,103),
('Bench Press','female',84,41,61,85,111),
('Bench Press','female',85,44,64,89,116),

-- Deadlift (male) — P100 corrected from world records to ~1.30x P75
('Deadlift','male',59,83,114,149,194),
('Deadlift','male',66,93,125,162,211),
('Deadlift','male',74,106,140,179,233),
('Deadlift','male',83,121,156,198,257),
('Deadlift','male',93,135,173,216,281),
('Deadlift','male',105,152,192,237,308),
('Deadlift','male',120,171,213,261,339),
('Deadlift','male',121,180,224,274,356),
-- Deadlift (female) — P100 corrected
('Deadlift','female',47,46,69,96,125),
('Deadlift','female',52,51,75,104,135),
('Deadlift','female',57,55,80,110,143),
('Deadlift','female',63,59,85,116,151),
('Deadlift','female',69,63,90,122,159),
('Deadlift','female',76,68,96,128,166),
('Deadlift','female',84,73,102,135,176),
('Deadlift','female',85,77,106,140,182),

-- Overhead Press (male) — P100 was null, now ~1.25x P75
('Overhead Press','male',59,33,47,65,81),
('Overhead Press','male',66,38,53,73,91),
('Overhead Press','male',74,43,59,81,101),
('Overhead Press','male',83,49,66,87,109),
('Overhead Press','male',93,55,74,96,120),
('Overhead Press','male',105,63,84,106,133),
('Overhead Press','male',120,73,96,120,150),
('Overhead Press','male',121,77,101,126,158),
-- Overhead Press (female)
('Overhead Press','female',47,16,24,35,44),
('Overhead Press','female',52,18,26,39,49),
('Overhead Press','female',57,20,29,43,54),
('Overhead Press','female',63,22,32,47,59),
('Overhead Press','female',69,24,35,52,65),
('Overhead Press','female',76,27,38,57,71),
('Overhead Press','female',84,29,42,63,79),
('Overhead Press','female',85,32,45,67,84),

-- Barbell Row (male) — P100 was null, now ~1.25x P75
('Barbell Row','male',59,44,63,86,108),
('Barbell Row','male',66,50,70,94,118),
('Barbell Row','male',74,57,79,104,130),
('Barbell Row','male',83,66,89,115,144),
('Barbell Row','male',93,74,99,126,158),
('Barbell Row','male',105,84,111,141,176),
('Barbell Row','male',120,95,126,159,199),
('Barbell Row','male',121,100,132,167,209),
-- Barbell Row (female)
('Barbell Row','female',47,19,30,43,54),
('Barbell Row','female',52,21,33,47,59),
('Barbell Row','female',57,23,36,52,65),
('Barbell Row','female',63,25,40,57,71),
('Barbell Row','female',69,28,43,63,79),
('Barbell Row','female',76,30,48,69,86),
('Barbell Row','female',84,34,53,76,95),
('Barbell Row','female',85,36,57,82,103),

-- Front Squat (male) — P100 was null, now ~1.25x P75
('Front Squat','male',59,58,79,104,130),
('Front Squat','male',66,65,87,113,141),
('Front Squat','male',74,73,97,125,156),
('Front Squat','male',83,82,107,137,171),
('Front Squat','male',93,92,118,148,185),
('Front Squat','male',105,102,131,164,205),
('Front Squat','male',120,116,149,187,234),
('Front Squat','male',121,122,156,196,245),
-- Front Squat (female)
('Front Squat','female',47,36,51,68,85),
('Front Squat','female',52,39,55,73,91),
('Front Squat','female',57,42,58,77,96),
('Front Squat','female',63,45,62,81,101),
('Front Squat','female',69,48,65,84,105),
('Front Squat','female',76,50,68,89,111),
('Front Squat','female',84,55,73,94,118),
('Front Squat','female',85,58,77,99,124),

-- Incline Bench Press (male) — P100 was null, now ~1.25x P75
('Incline Bench Press','male',59,46,63,83,104),
('Incline Bench Press','male',66,53,71,92,115),
('Incline Bench Press','male',74,61,81,104,130),
('Incline Bench Press','male',83,70,92,116,145),
('Incline Bench Press','male',93,81,104,129,161),
('Incline Bench Press','male',105,91,116,144,180),
('Incline Bench Press','male',120,103,132,164,205),
('Incline Bench Press','male',121,108,139,172,215),
-- Incline Bench Press (female)
('Incline Bench Press','female',47,18,31,48,60),
('Incline Bench Press','female',52,20,34,53,66),
('Incline Bench Press','female',57,23,38,57,71),
('Incline Bench Press','female',63,26,42,62,78),
('Incline Bench Press','female',69,29,45,66,83),
('Incline Bench Press','female',76,31,50,71,89),
('Incline Bench Press','female',84,35,55,77,96),
('Incline Bench Press','female',85,37,58,81,101),

-- Romanian Deadlift (male) — P100 was null, now ~1.25x P75
('Romanian Deadlift','male',59,62,90,124,155),
('Romanian Deadlift','male',66,70,100,135,169),
('Romanian Deadlift','male',74,80,112,150,188),
('Romanian Deadlift','male',83,92,126,166,208),
('Romanian Deadlift','male',93,104,140,181,226),
('Romanian Deadlift','male',105,118,156,200,250),
('Romanian Deadlift','male',120,134,178,228,285),
('Romanian Deadlift','male',121,141,187,239,299),
-- Romanian Deadlift (female)
('Romanian Deadlift','female',47,37,56,78,98),
('Romanian Deadlift','female',52,40,60,83,104),
('Romanian Deadlift','female',57,43,63,86,108),
('Romanian Deadlift','female',63,45,66,90,113),
('Romanian Deadlift','female',69,48,69,93,116),
('Romanian Deadlift','female',76,50,72,97,121),
('Romanian Deadlift','female',84,53,76,101,126),
('Romanian Deadlift','female',85,55,78,104,130),

-- Sumo Deadlift (male) — P100 corrected from world records to ~1.30x P75
('Sumo Deadlift','male',59,95,128,167,217),
('Sumo Deadlift','male',66,106,141,181,235),
('Sumo Deadlift','male',74,118,154,200,260),
('Sumo Deadlift','male',83,134,174,219,285),
('Sumo Deadlift','male',93,152,193,240,312),
('Sumo Deadlift','male',105,168,213,264,343),
('Sumo Deadlift','male',120,191,243,301,391),
('Sumo Deadlift','male',121,201,255,316,411),
-- Sumo Deadlift (female) — P100 corrected
('Sumo Deadlift','female',47,58,80,105,137),
('Sumo Deadlift','female',52,62,85,113,147),
('Sumo Deadlift','female',57,65,89,117,152),
('Sumo Deadlift','female',63,69,93,121,157),
('Sumo Deadlift','female',69,72,97,126,164),
('Sumo Deadlift','female',76,76,102,131,170),
('Sumo Deadlift','female',84,80,106,136,177),
('Sumo Deadlift','female',85,82,109,140,182),

-- Hip Thrust (male) — P100 corrected / computed
('Hip Thrust','male',59,55,96,149,186),
('Hip Thrust','male',66,65,109,165,206),
('Hip Thrust','male',74,77,126,186,233),
('Hip Thrust','male',83,92,144,208,260),
('Hip Thrust','male',93,108,163,233,291),
('Hip Thrust','male',105,121,183,261,326),
('Hip Thrust','male',120,139,210,299,374),
('Hip Thrust','male',121,146,221,314,393),
-- Hip Thrust (female) — P100 was null, now ~1.25x P75
('Hip Thrust','female',47,47,80,120,150),
('Hip Thrust','female',52,51,86,129,161),
('Hip Thrust','female',57,54,90,134,168),
('Hip Thrust','female',63,58,94,139,174),
('Hip Thrust','female',69,61,97,144,180),
('Hip Thrust','female',76,64,102,149,186),
('Hip Thrust','female',84,68,106,155,194),
('Hip Thrust','female',85,70,110,159,199),

-- Barbell Curl (male) — P100 corrected (was 114 for all classes, now ~1.25x P75)
('Barbell Curl','male',59,23,37,54,68),
('Barbell Curl','male',66,25,41,58,73),
('Barbell Curl','male',74,29,45,63,79),
('Barbell Curl','male',83,33,50,69,86),
('Barbell Curl','male',93,37,55,75,94),
('Barbell Curl','male',105,42,61,83,104),
('Barbell Curl','male',120,48,70,95,119),
('Barbell Curl','male',121,50,74,100,125),
-- Barbell Curl (female) — P100 corrected (was 53 for all classes)
('Barbell Curl','female',47,10,18,28,35),
('Barbell Curl','female',52,11,20,31,39),
('Barbell Curl','female',57,13,22,34,43),
('Barbell Curl','female',63,14,24,38,48),
('Barbell Curl','female',69,15,26,41,51),
('Barbell Curl','female',76,17,29,46,58),
('Barbell Curl','female',84,18,32,50,63),
('Barbell Curl','female',85,20,34,54,68),

-- Close-Grip Bench Press (male) — P100 was null, now ~1.25x P75
('Close-Grip Bench Press','male',59,47,65,85,106),
('Close-Grip Bench Press','male',66,54,73,95,119),
('Close-Grip Bench Press','male',74,63,83,107,134),
('Close-Grip Bench Press','male',83,73,95,120,150),
('Close-Grip Bench Press','male',93,84,108,133,166),
('Close-Grip Bench Press','male',105,95,122,150,188),
('Close-Grip Bench Press','male',120,108,139,171,214),
('Close-Grip Bench Press','male',121,113,146,180,225),
-- Close-Grip Bench Press (female)
('Close-Grip Bench Press','female',47,21,35,51,64),
('Close-Grip Bench Press','female',52,23,38,56,70),
('Close-Grip Bench Press','female',57,26,41,60,75),
('Close-Grip Bench Press','female',63,29,45,64,80),
('Close-Grip Bench Press','female',69,31,48,68,85),
('Close-Grip Bench Press','female',76,34,52,73,91),
('Close-Grip Bench Press','female',84,38,56,78,98),
('Close-Grip Bench Press','female',85,40,59,82,103),

-- Pendlay Row (male) — P100 was null, now ~1.25x P75
('Pendlay Row','male',59,48,66,87,109),
('Pendlay Row','male',66,55,73,95,119),
('Pendlay Row','male',74,63,83,106,133),
('Pendlay Row','male',83,72,93,118,148),
('Pendlay Row','male',93,81,104,129,161),
('Pendlay Row','male',105,90,115,143,179),
('Pendlay Row','male',120,103,131,163,204),
('Pendlay Row','male',121,108,138,171,214),
-- Pendlay Row (female)
('Pendlay Row','female',47,27,38,50,63),
('Pendlay Row','female',52,30,42,55,69),
('Pendlay Row','female',57,32,46,60,75),
('Pendlay Row','female',63,36,50,67,84),
('Pendlay Row','female',69,39,55,73,91),
('Pendlay Row','female',76,43,61,81,101),
('Pendlay Row','female',84,48,67,89,111),
('Pendlay Row','female',85,51,72,95,119),

-- Leg Press (male) — P100 corrected / computed
('Leg Press','male',59,104,165,239,299),
('Leg Press','male',66,119,184,262,328),
('Leg Press','male',74,139,209,291,364),
('Leg Press','male',83,160,233,321,401),
('Leg Press','male',93,183,260,352,440),
('Leg Press','male',105,204,290,393,491),
('Leg Press','male',120,233,331,449,561),
('Leg Press','male',121,245,348,471,589),
-- Leg Press (female)
('Leg Press','female',47,59,102,155,194),
('Leg Press','female',52,66,113,171,214),
('Leg Press','female',57,72,124,187,234),
('Leg Press','female',63,79,137,207,259),
('Leg Press','female',69,87,150,227,284),
('Leg Press','female',76,96,165,250,313),
('Leg Press','female',84,106,182,276,345),
('Leg Press','female',85,113,195,296,370),

-- Lat Pulldown (male) — P100 was null, now ~1.25x P75
('Lat Pulldown','male',59,47,67,92,115),
('Lat Pulldown','male',66,51,72,97,121),
('Lat Pulldown','male',74,57,80,107,134),
('Lat Pulldown','male',83,63,87,116,145),
('Lat Pulldown','male',93,69,93,123,154),
('Lat Pulldown','male',105,74,99,131,164),
('Lat Pulldown','male',120,84,112,149,186),
('Lat Pulldown','male',121,88,118,156,195),
-- Lat Pulldown (female)
('Lat Pulldown','female',47,26,39,54,68),
('Lat Pulldown','female',52,28,42,58,73),
('Lat Pulldown','female',57,29,43,60,75),
('Lat Pulldown','female',63,31,45,62,78),
('Lat Pulldown','female',69,32,47,65,81),
('Lat Pulldown','female',76,34,49,67,84),
('Lat Pulldown','female',84,36,51,69,86),
('Lat Pulldown','female',85,37,53,71,89),

-- Dumbbell Bench Press (male) — P100 was null, now ~1.25x P75
('Dumbbell Bench Press','male',59,20,32,46,58),
('Dumbbell Bench Press','male',66,22,35,50,63),
('Dumbbell Bench Press','male',74,26,39,54,68),
('Dumbbell Bench Press','male',83,29,43,60,75),
('Dumbbell Bench Press','male',93,33,48,65,81),
('Dumbbell Bench Press','male',105,37,54,73,91),
('Dumbbell Bench Press','male',120,42,61,83,104),
('Dumbbell Bench Press','male',121,44,64,87,109),
-- Dumbbell Bench Press (female)
('Dumbbell Bench Press','female',47,9,15,23,29),
('Dumbbell Bench Press','female',52,9,17,25,31),
('Dumbbell Bench Press','female',57,10,18,28,35),
('Dumbbell Bench Press','female',63,11,20,31,39),
('Dumbbell Bench Press','female',69,12,22,34,43),
('Dumbbell Bench Press','female',76,14,24,37,46),
('Dumbbell Bench Press','female',84,15,27,41,51),
('Dumbbell Bench Press','female',85,16,29,44,55),

-- Dumbbell Shoulder Press (male) — P100 was null, now ~1.25x P75
('Dumbbell Shoulder Press','male',59,15,24,34,43),
('Dumbbell Shoulder Press','male',66,17,27,38,48),
('Dumbbell Shoulder Press','male',74,21,31,42,53),
('Dumbbell Shoulder Press','male',83,24,34,47,59),
('Dumbbell Shoulder Press','male',93,27,38,52,65),
('Dumbbell Shoulder Press','male',105,31,43,58,73),
('Dumbbell Shoulder Press','male',120,35,49,66,83),
('Dumbbell Shoulder Press','male',121,37,51,69,86),
-- Dumbbell Shoulder Press (female)
('Dumbbell Shoulder Press','female',47,7,12,17,21),
('Dumbbell Shoulder Press','female',52,8,13,19,24),
('Dumbbell Shoulder Press','female',57,9,14,21,26),
('Dumbbell Shoulder Press','female',63,9,16,23,29),
('Dumbbell Shoulder Press','female',69,10,17,26,33),
('Dumbbell Shoulder Press','female',76,11,19,28,35),
('Dumbbell Shoulder Press','female',84,13,21,31,39),
('Dumbbell Shoulder Press','female',85,14,23,33,41),

-- Weighted Pull-Up (male) — P100 corrected (was 222 for all, now ~1.25x P75)
('Weighted Pull-Up','male',59,62,71,89,111),
('Weighted Pull-Up','male',66,69,79,99,124),
('Weighted Pull-Up','male',74,78,89,111,139),
('Weighted Pull-Up','male',83,87,100,125,156),
('Weighted Pull-Up','male',93,98,112,140,175),
('Weighted Pull-Up','male',105,110,126,158,198),
('Weighted Pull-Up','male',120,126,144,180,225),
('Weighted Pull-Up','male',121,142,162,203,254),
-- Weighted Pull-Up (female)
('Weighted Pull-Up','female',47,38,47,52,65),
('Weighted Pull-Up','female',52,42,52,57,71),
('Weighted Pull-Up','female',57,46,57,63,79),
('Weighted Pull-Up','female',63,50,63,69,86),
('Weighted Pull-Up','female',69,55,69,76,95),
('Weighted Pull-Up','female',76,61,76,84,105),
('Weighted Pull-Up','female',84,67,84,92,115),
('Weighted Pull-Up','female',85,72,90,99,124),

-- Weighted Dip (male) — P100 was null, now ~1.25x P75
('Weighted Dip','male',59,74,98,126,158),
('Weighted Dip','male',66,84,109,138,173),
('Weighted Dip','male',74,95,122,153,191),
('Weighted Dip','male',83,107,136,168,210),
('Weighted Dip','male',93,120,150,184,230),
('Weighted Dip','male',105,135,167,201,251),
('Weighted Dip','male',120,152,186,222,278),
('Weighted Dip','male',121,168,203,240,300),
-- Weighted Dip (female)
('Weighted Dip','female',47,47,49,56,70),
('Weighted Dip','female',52,52,55,62,78),
('Weighted Dip','female',57,57,60,68,85),
('Weighted Dip','female',63,63,66,76,95),
('Weighted Dip','female',69,69,72,83,104),
('Weighted Dip','female',76,76,80,91,114),
('Weighted Dip','female',84,84,88,101,126),
('Weighted Dip','female',85,90,95,108,135)

ON CONFLICT (exercise, sex, weight_class) DO UPDATE SET
  p25 = EXCLUDED.p25,
  p50 = EXCLUDED.p50,
  p75 = EXCLUDED.p75,
  p100 = EXCLUDED.p100;
