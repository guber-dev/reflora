// Keeps profiles.lang in step with the interface language, so server pushes come in the same language
// (migration 20261222200000_push_lang). Best effort: a failed write is retried on the next launch.
import { router } from 'expo-router';
import { useEffect } from 'react';

import { useAuth } from '@/lib/auth';
import { consumeReturnRoute, useI18n } from '@/lib/i18n';
import { supabase } from '@/lib/supabase';

export function LangSync() {
  const { session } = useAuth();
  const { lang } = useI18n();
  const uid = session?.user.id;
  // After a language change the app is drawn again from its first screen: go back to the language screen
  // (over the profile tab), so the person sees the new language where they picked it.
  useEffect(() => {
    const route = consumeReturnRoute();
    if (!route) return;
    const timer = setTimeout(() => {
      router.navigate('/(tabs)/profile');
      router.push(route as '/language');
    }, 50);
    return () => clearTimeout(timer);
  }, []);
  useEffect(() => {
    if (!uid) return;
    supabase
      .from('profiles')
      .update({ lang })
      .eq('id', uid)
      .then(() => undefined, () => undefined);
  }, [uid, lang]);
  return null;
}
