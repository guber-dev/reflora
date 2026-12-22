// Keeps profiles.lang in step with the interface language, so server pushes come in the same language
// (migration 20261222200000_push_lang). Best effort: a failed write is retried on the next launch.
import { useEffect } from 'react';

import { useAuth } from '@/lib/auth';
import { useI18n } from '@/lib/i18n';
import { supabase } from '@/lib/supabase';

export function LangSync() {
  const { session } = useAuth();
  const { lang } = useI18n();
  const uid = session?.user.id;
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
