// Opened in the phone's browser from the Telegram mini app: attaches Google/Apple to the Telegram account.
import Ionicons from '@expo/vector-icons/Ionicons';
import { useEffect, useState } from 'react';
import { Platform, StyleSheet, View } from 'react-native';

import { Button, Screen, Text } from '@/components/ui';
import { linkedProviders, type LinkedProvider, linkProvider, openSessionFromLinkToken, previewLinkToken } from '@/lib/account-link';
import { supabase } from '@/lib/supabase';
import { contactSupport } from '@/lib/support';
import { space } from '@/theme/tokens';
import { useColors } from '@/theme/theme';
import { t, useT } from '@/lib/i18n';

const names: Record<LinkedProvider, string> = { google: 'Google', apple: 'Apple' };

export default function LinkScreen() {
  const t = useT();
  const colors = useColors();
  const [state, setState] = useState<'loading' | 'confirm' | 'ready' | 'invalid'>('loading');
  const [who, setWho] = useState<{ name: string; username: string } | null>(null);
  const [token, setToken] = useState<string | null>(null);
  const [linked, setLinked] = useState<LinkedProvider[]>([]);
  const [busy, setBusy] = useState<LinkedProvider | 'confirm' | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (Platform.OS !== 'web') return;
    (async () => {
      const query = new URLSearchParams(window.location.search);
      const hash = new URLSearchParams(window.location.hash.replace(/^#/, ''));
      const t = hash.get('t');
      try {
        if (t) {
          // Never sign in silently from a link: someone could send a link to THEIR account. Show whose it is first.
          setWho(await previewLinkToken(t));
          setToken(t);
          window.history.replaceState(null, '', '/link'); // drop the token from the address bar
          setState('confirm');
          return;
        }
        const { data } = await supabase.auth.getSession();
        if (!data.session) {
          setState('invalid');
          return;
        }
        if (query.get('error_description')) setError(linkError(query.get('error_description') ?? ''));
        setLinked(await linkedProviders());
        setState('ready');
      } catch {
        setState('invalid');
      }
    })();
  }, []);

  async function confirm() {
    if (!token) return;
    setError(null);
    setBusy('confirm');
    try {
      await openSessionFromLinkToken(token);
      setToken(null);
      setLinked(await linkedProviders());
      setState('ready');
    } catch {
      setState('invalid');
    } finally {
      setBusy(null);
    }
  }

  async function run(provider: LinkedProvider) {
    setError(null);
    setBusy(provider);
    try {
      await linkProvider(provider); // redirects to Google/Apple and comes back to /link?done=1
    } catch (e) {
      setError(linkError(e instanceof Error ? e.message : ''));
      setBusy(null);
    }
  }

  if (state === 'loading') {
    return (
      <Screen>
        <Text tone="muted">{t('Загружаем…')}</Text>
      </Screen>
    );
  }

  if (state === 'confirm') {
    const label = who?.username ? `${who.name || 'Telegram'} (@${who.username})` : who?.name || 'Telegram';
    return (
      <Screen>
        <Text variant="title">{t('Привязать вход?')}</Text>
        <Text tone="muted" style={styles.lead}>
          {t('Вы собираетесь привязать Google или Apple к аккаунту Flava в Telegram:')}
        </Text>
        <Text variant="heading" style={styles.lead}>{label}</Text>
        <Text tone="muted" style={styles.lead}>
          {t('Продолжайте, только если это ваш аккаунт и ссылку вы открыли из своего Telegram. Если вам прислал её кто-то другой, закройте страницу.')}
        </Text>
        <Button title={t('Да, это мой аккаунт')} loading={busy === 'confirm'} onPress={confirm} />
      </Screen>
    );
  }

  if (state === 'invalid') {
    return (
      <Screen>
        <Text variant="title">{t('Ссылка устарела')}</Text>
        <Text tone="muted" style={styles.lead}>
          {t('Вернитесь в Telegram, откройте Flava, затем «Профиль» и снова нажмите «Привязать Google или Apple».')}
        </Text>
      </Screen>
    );
  }

  return (
    <Screen scroll>
      <Text variant="display">{t('Вход с\niPhone и сайта')}</Text>
      <Text tone="muted" style={styles.lead}>
        {t('Привяжите Google или Apple к этому аккаунту. Тогда в приложении Flava для iPhone вы войдёте через них и увидите свой магазин и товары, загружать заново ничего не нужно.')}
      </Text>

      {linked.length ? (
        <View style={styles.done}>
          <Ionicons name="checkmark-circle" size={20} color={colors.accent} />
          <Text variant="label">{t('Привязано: {list}. В приложении входите через этот же аккаунт.', { list: linked.map((p) => names[p]).join(', ') })}</Text>
        </View>
      ) : null}

      <View style={styles.block}>
        {linked.includes('apple') ? null : (
          <Button
            title={t('Привязать Apple')}
            variant="light"
            icon={<Ionicons name="logo-apple" size={18} color={colors.paperText} />}
            loading={busy === 'apple'}
            onPress={() => run('apple')}
          />
        )}
        {linked.includes('google') ? null : (
          <Button
            title={t('Привязать Google')}
            variant="secondary"
            icon={<Ionicons name="logo-google" size={18} color={colors.text} />}
            loading={busy === 'google'}
            onPress={() => run('google')}
          />
        )}
      </View>

      {error ? (
        <>
          <Text tone="danger" style={styles.error}>
            {error}
          </Text>
          <Button
            title={t('Написать в поддержку')}
            variant="secondary"
            icon={<Ionicons name="paper-plane-outline" size={18} color={colors.text} />}
            onPress={() => contactSupport(`Здравствуйте! Прошу объединить мой аккаунт Telegram${who?.username ? ` @${who.username}` : ''} с аккаунтом Google/Apple в Flava.`)}
            style={styles.support}
          />
        </>
      ) : null}
    </Screen>
  );
}

function linkError(message: string) {
  if (/already|exists|linked/i.test(message)) {
    return t('Этот Google или Apple уже используется в Flava отдельным аккаунтом. Напишите в поддержку, мы объединим аккаунты без потери товаров.');
  }
  if (/manual linking|disabled/i.test(message)) return t('Привязка временно недоступна, попробуйте позже.');
  return t('Не получилось привязать. Попробуйте ещё раз.');
}

const styles = StyleSheet.create({
  lead: { marginTop: space.md, marginBottom: space.xxl },
  block: { gap: space.md },
  done: { flexDirection: 'row', alignItems: 'center', gap: space.sm, marginBottom: space.xl },
  error: { marginTop: space.lg },
  support: { marginTop: space.md },
});
