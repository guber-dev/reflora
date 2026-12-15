// «Аккаунт»: who is signed in, switch account (sign out) and delete the account. Theme lives in /theme.
import Ionicons from '@expo/vector-icons/Ionicons';
import { router } from 'expo-router';
import { useState } from 'react';
import { Pressable, ScrollView, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { Button, Text } from '@/components/ui';
import { accountLabel, deleteMyAccount } from '@/lib/account';
import { useAuth } from '@/lib/auth';
import { makeStyles, useColors } from '@/theme/theme';

export default function SettingsScreen() {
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

  async function onDeleteAccount() {
    setDeleting(true);
    setDeleteError(null);
    try {
      await deleteMyAccount();
      setConfirmDelete(false);
      await leave();
    } catch {
      setDeleteError('Не получилось удалить аккаунт. Попробуйте ещё раз или напишите нам.');
    } finally {
      setDeleting(false);
    }
  }

  return (
    <SafeAreaView style={styles.root} edges={['top', 'bottom']}>
      <View style={styles.head}>
        <Pressable accessibilityRole="button" accessibilityLabel="Назад" onPress={back} style={styles.round} hitSlop={6}>
          <Ionicons name="chevron-back" size={22} color={colors.text} />
        </Pressable>
        <Text variant="heading" style={styles.headTitle}>Аккаунт</Text>
        <View style={styles.headSpacer} />
      </View>
      <ScrollView contentContainerStyle={styles.scroll}>
        {session ? (
          <>
            <Text variant="caption" tone="muted" style={styles.account}>Вы вошли как {accountLabel(session.user)}</Text>
            <Text variant="caption" tone="muted">Чтобы войти в другой аккаунт Google или Apple, сначала выйдите из этого.</Text>
            <Button title="Выйти из аккаунта" variant="secondary" icon={<Ionicons name="log-out-outline" size={19} color={colors.text} />} onPress={leave} />
            {confirmDelete ? (
              <View style={styles.deleteBox}>
                <Text variant="heading">Удалить аккаунт?</Text>
                <Text tone="muted">
                  Мы удалим профиль, избранное, адреса, контакты, даты и баллы, а ваши букеты снимем с продажи. Вход через
                  Google или Apple будет отвязан. Оплаченные заказы останутся у продавца без ваших данных. Отменить это нельзя.
                </Text>
                {deleteError ? <Text tone="accent">{deleteError}</Text> : null}
                <Button title="Удалить навсегда" loading={deleting} onPress={onDeleteAccount} />
                <Button title="Отмена" variant="secondary" onPress={() => setConfirmDelete(false)} />
              </View>
            ) : (
              <Pressable accessibilityRole="button" onPress={() => setConfirmDelete(true)} style={styles.deleteLink}>
                <Ionicons name="trash-outline" size={17} color={colors.danger} />
                <Text variant="label" tone="danger">Удалить аккаунт</Text>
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
  account: { marginTop: 12, textAlign: 'center' },
  deleteLink: { flexDirection: 'row', alignItems: 'center', gap: 6, alignSelf: 'center', paddingVertical: 16 },
  deleteBox: { backgroundColor: colors.surface, borderRadius: 20, padding: 16, gap: 12 },
}));
