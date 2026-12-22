// «Аккаунт» at the bottom of the profile: who is signed in, switch account, sign out, delete the account.
import Ionicons from '@expo/vector-icons/Ionicons';
import { router } from 'expo-router';
import { useState } from 'react';
import { Pressable, ScrollView, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { Button, Text } from '@/components/ui';
import { accountLabel, deleteMyAccount } from '@/lib/account';
import { useAuth } from '@/lib/auth';
import { makeStyles, useColors } from '@/theme/theme';
import { t, useT } from '@/lib/i18n';

export default function AccountScreen() {
  const t = useT();
  const styles = useStyles();
  const colors = useColors();
  const { session, signOut } = useAuth();
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const [deleteError, setDeleteError] = useState<string | null>(null);

  const back = () => (router.canGoBack() ? router.back() : router.replace('/profile'));

  async function leave() {
    await signOut();
    router.replace('/profile');
  }

  /**
   * Another Google or Apple account: open the sign-in screen while staying signed in.
   * A successful sign-in replaces the session (the push token rebinds to the new account);
   * closing or cancelling it leaves the current account as it was.
   */
  function switchAccount() {
    router.push('/auth');
  }

  async function onDeleteAccount() {
    setDeleting(true);
    setDeleteError(null);
    try {
      await deleteMyAccount();
      setConfirmDelete(false);
      await leave();
    } catch {
      setDeleteError(t('Не получилось удалить аккаунт. Попробуйте ещё раз или напишите нам.'));
    } finally {
      setDeleting(false);
    }
  }

  return (
    <SafeAreaView style={styles.root} edges={['top', 'bottom']}>
      <View style={styles.head}>
        <Pressable accessibilityRole="button" accessibilityLabel={t('Назад')} onPress={back} style={styles.round} hitSlop={6}>
          <Ionicons name="chevron-back" size={22} color={colors.text} />
        </Pressable>
        <Text variant="heading" style={styles.headTitle}>{t('Аккаунт')}</Text>
        <View style={styles.headSpacer} />
      </View>
      <ScrollView contentContainerStyle={styles.scroll}>
        {session ? (
          <>
            <View style={styles.who}>
              <Ionicons name="person-circle-outline" size={22} color={colors.textMuted} />
              <View style={styles.whoText}>
                <Text variant="caption" tone="muted">{t('Вы вошли как')}</Text>
                <Text variant="label" numberOfLines={1}>{accountLabel(session.user)}</Text>
              </View>
            </View>
            <Button title={t('Сменить аккаунт')} variant="secondary" onPress={switchAccount} />
            <Button title={t('Выйти')} variant="secondary" onPress={leave} />
            {confirmDelete ? (
              <View style={styles.deleteBox}>
                <Text variant="heading">{t('Удалить аккаунт?')}</Text>
                <Text tone="muted">
                  {t('Мы удалим профиль, избранное, адреса, контакты, даты и баллы, а ваши букеты снимем с продажи. Вход через Google или Apple будет отвязан. Оплаченные заказы останутся у продавца без ваших данных. Отменить это нельзя.')}
                </Text>
                {deleteError ? <Text tone="accent">{deleteError}</Text> : null}
                <Button title={t('Удалить навсегда')} loading={deleting} onPress={onDeleteAccount} />
                <Button title={t('Отмена')} variant="secondary" onPress={() => setConfirmDelete(false)} />
              </View>
            ) : (
              <Pressable accessibilityRole="button" onPress={() => setConfirmDelete(true)} style={styles.deleteLink}>
                <Ionicons name="trash-outline" size={17} color={colors.danger} />
                <Text variant="label" tone="danger">{t('Удалить аккаунт')}</Text>
              </Pressable>
            )}
          </>
        ) : null}
      </ScrollView>
    </SafeAreaView>
  );
}

const useStyles = makeStyles((colors) => ({
  root: { flex: 1, backgroundColor: colors.bg },
  head: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingHorizontal: 13, minHeight: 61 },
  headTitle: { flex: 1, textAlign: 'center', fontSize: 17.5 },
  headSpacer: { width: 42, height: 42 },
  round: { width: 42, height: 42, borderRadius: 21, backgroundColor: colors.surface, alignItems: 'center', justifyContent: 'center' },
  scroll: { paddingHorizontal: 18, paddingBottom: 24, gap: 12 },
  who: { flexDirection: 'row', alignItems: 'center', gap: 12, backgroundColor: colors.surface, borderRadius: 20, padding: 16, marginTop: 8 },
  whoText: { flex: 1, gap: 2 },
  deleteLink: { flexDirection: 'row', alignItems: 'center', gap: 6, alignSelf: 'center', paddingVertical: 16 },
  deleteBox: { backgroundColor: colors.surface, borderRadius: 20, padding: 16, gap: 12 },
}));
