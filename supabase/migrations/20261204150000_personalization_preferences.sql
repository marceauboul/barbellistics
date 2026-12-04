ALTER TABLE public.user_preferences
  ADD COLUMN accent_palette text NOT NULL DEFAULT 'orange'
    CHECK (accent_palette IN ('orange', 'ocean', 'forest', 'plum')),
  ADD COLUMN onboarding_complete boolean NOT NULL DEFAULT true;

-- Existing preference rows belong to returning users. New rows can onboard.
ALTER TABLE public.user_preferences
  ALTER COLUMN onboarding_complete SET DEFAULT false;
