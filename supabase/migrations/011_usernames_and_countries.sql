ALTER TABLE public.profiles
  ADD COLUMN IF NOT EXISTS username TEXT,
  ADD COLUMN IF NOT EXISTS country TEXT;

GRANT SELECT ON public.profiles TO service_role;

CREATE UNIQUE INDEX IF NOT EXISTS profiles_username_unique_idx
  ON public.profiles (lower(username))
  WHERE username IS NOT NULL;

CREATE OR REPLACE FUNCTION public.handle_new_user_profile()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  user_name TEXT := NULLIF(LOWER(BTRIM(COALESCE(NEW.raw_user_meta_data ->> 'username', ''))), '');
  display_name TEXT := NULLIF(BTRIM(COALESCE(NEW.raw_user_meta_data ->> 'display_name', '')), '');
  user_country TEXT := NULLIF(BTRIM(COALESCE(NEW.raw_user_meta_data ->> 'country', '')), '');
BEGIN
  IF user_name IS NOT NULL AND user_name !~ '^[a-z0-9._-]{3,32}$' THEN
    RAISE EXCEPTION 'Username must be 3–32 letters, numbers, dots, underscores, or hyphens';
  END IF;

  INSERT INTO public.profiles (id, display_name, username, country)
  VALUES (NEW.id, display_name, user_name, user_country)
  ON CONFLICT (id) DO UPDATE
    SET display_name = COALESCE(EXCLUDED.display_name, public.profiles.display_name),
        username = COALESCE(EXCLUDED.username, public.profiles.username),
        country = COALESCE(EXCLUDED.country, public.profiles.country);

  RETURN NEW;
END;
$$;

REVOKE ALL ON FUNCTION public.handle_new_user_profile() FROM PUBLIC, anon, authenticated;

DROP TRIGGER IF EXISTS on_auth_user_created_profile ON auth.users;
CREATE TRIGGER on_auth_user_created_profile
  AFTER INSERT ON auth.users
  FOR EACH ROW EXECUTE FUNCTION public.handle_new_user_profile();
