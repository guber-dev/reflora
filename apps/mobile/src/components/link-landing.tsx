import { router } from 'expo-router';
import { useEffect, useState } from 'react';
import { ActivityIndicator, StyleSheet, View } from 'react-native';

import { EmptyState } from '@/components/empty-state';
import { Screen } from '@/components/ui';
import { track } from '@/lib/analytics';
import { rememberCode } from '@/lib/pending-code';
import { supabase } from '@/lib/supabase';
import { useColors } from '@/theme/theme';
import { useT } from '@/lib/i18n';

/**
 * Landing for shared links (/s/<code>) and personal invites (/i/<code>).
 * Saves the code for referral attribution, then routes to what was shared.
 */
export function LinkLanding({ code, kind }: { code: string; kind: 'share' | 'invite' }) {
  const colors = useColors();
  const t = useT();
  const [notFound, setNotFound] = useState(false);

  useEffect(() => {
    if (!code) return;
    (async () => {
      await rememberCode(code);
      track('share_opened', { kind });
      if (kind === 'invite') {
        router.replace('/');
        return;
      }
      const { data } = await supabase.rpc('resolve_share_link', { p_code: code });
      const link = Array.isArray(data) ? data[0] : null;
      if (!link) {
        setNotFound(true);
        return;
      }
      if (link.target_type === 'favorites') {
        router.replace({ pathname: '/wishlist/[code]', params: { code } });
      } else if (link.target_type === 'listing' && link.target_id) {
        router.replace({ pathname: '/listing/[id]', params: { id: link.target_id } });
      } else {
        router.replace('/');
      }
    })();
  }, [code, kind]);

  return (
    <Screen>
      {notFound ? (
        <EmptyState icon="link" title={t('Ссылка не найдена')} text={t('Возможно, её удалили. Посмотрите другие букеты.')} action={{ title: t('К букетам'), href: '/' }} />
      ) : (
        <View style={styles.center}>
          <ActivityIndicator color={colors.accent} />
        </View>
      )}
    </Screen>
  );
}

const styles = StyleSheet.create({ center: { flex: 1, alignItems: 'center', justifyContent: 'center' } });
