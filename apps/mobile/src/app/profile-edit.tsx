import Ionicons from '@expo/vector-icons/Ionicons';
import * as ImagePicker from 'expo-image-picker';
import { router } from 'expo-router';
import { useEffect, useState } from 'react';
import { Pressable, View } from 'react-native';

import { Avatar } from '@/components/avatar';
import { PhoneInput, phoneValid, phoneValue } from '@/components/phone-input';
import { Toggle } from '@/components/toggle';
import { Button, Input, Screen, Text } from '@/components/ui';
import { useAuth } from '@/lib/auth';
import { parseBirthDate } from '@/lib/onboarding';
import { supabase } from '@/lib/supabase';
import { showToast } from '@/lib/toast';
import { radius, space } from '@/theme/tokens';
import { makeStyles, useColors } from '@/theme/theme';
import { t, useT } from '@/lib/i18n';

/**
 * «Мой профиль» (the gear and the avatar in the profile): photo, name, phone and birthday, and
 * whether people who open my wishlist link see the phone and the birthday (to add a reminder).
 */
export default function ProfileEditScreen() {
  const t = useT();
  const styles = useStyles();
  const colors = useColors();
  const { session, profile, refreshProfile } = useAuth();
  const [name, setName] = useState(profile?.display_name ?? '');
  const [avatar, setAvatar] = useState<string | null>(profile?.avatar_path ?? null);
  const [y0, m0, d0] = profile?.birth_date ? profile.birth_date.split('-') : ['', '', ''];
  const [day, setDay] = useState(d0);
  const [month, setMonth] = useState(m0);
  const [year, setYear] = useState(y0);
  const [phone, setPhone] = useState('');
  const [sharePhone, setSharePhone] = useState(!!profile?.share_phone);
  const [shareBirthday, setShareBirthday] = useState(!!profile?.share_birthday);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!session) return;
    supabase
      .from('private_contacts')
      .select('phone')
      .eq('user_id', session.user.id)
      .maybeSingle()
      .then(({ data }) => setPhone((data as { phone: string | null } | null)?.phone ?? ''));
  }, [session]);

  async function pick() {
    setError(null);
    const r = await ImagePicker.launchImageLibraryAsync({ mediaTypes: ['images'], allowsEditing: true, aspect: [1, 1], quality: 0.7 });
    if (r.canceled || !session) return;
    setBusy(true);
    try {
      const a = r.assets[0];
      const mime = a.mimeType ?? 'image/jpeg';
      const ext = mime.includes('png') ? 'png' : mime.includes('webp') ? 'webp' : 'jpg';
      const path = `${session.user.id}/avatar-${Date.now()}.${ext}`;
      const body = await (await fetch(a.uri)).arrayBuffer();
      const up = await supabase.storage.from('avatars').upload(path, body, { contentType: mime });
      if (up.error) throw up.error;
      const { error: e } = await supabase.from('profiles').update({ avatar_path: path }).eq('id', session.user.id);
      if (e) throw e;
      setAvatar(path);
      await refreshProfile();
    } catch {
      setError(t('Не получилось загрузить фото. Попробуйте другое (до 5 МБ).'));
    } finally {
      setBusy(false);
    }
  }

  const dateTyped = !!(day || month || year);
  const birthDate = parseBirthDate(day, month, year);

  async function save() {
    if (!session) return;
    if (name.trim().length < 2) return setError(t('Имя слишком короткое'));
    if (dateTyped && !birthDate) return setError(t('Проверьте дату рождения: день, месяц и год'));
    if (!phoneValid(phone)) return setError(t('Проверьте номер телефона'));
    setBusy(true);
    setError(null);
    const uid = session.user.id;
    const { error: e } = await supabase.from('profiles').update({ display_name: name.trim(), birth_date: dateTyped ? birthDate : null }).eq('id', uid);
    const { error: pe } = await supabase.from('private_contacts').upsert({ user_id: uid, phone: phoneValue(phone) }, { onConflict: 'user_id' });
    // Separate update: the flags need migration 20261215090000; name and phone are saved without it.
    const { error: se } = await supabase.from('profiles').update({ share_phone: sharePhone, share_birthday: shareBirthday }).eq('id', uid);
    setBusy(false);
    if (e || pe) return setError(t('Не получилось сохранить, попробуйте ещё раз'));
    await refreshProfile();
    showToast(se ? t('Сохранено, кроме настроек вишлиста') : t('Сохранено'));
    router.back();
  }

  return (
    <Screen scroll edges={['top', 'bottom']}>
      <View style={styles.top}>
        <Pressable accessibilityRole="button" accessibilityLabel={t('Назад')} onPress={() => (router.canGoBack() ? router.back() : router.replace('/profile'))} style={styles.round} hitSlop={6}>
          <Ionicons name="chevron-back" size={22} color={colors.text} />
        </Pressable>
        <Text variant="heading" style={styles.topTitle}>{t('Мой профиль')}</Text>
        <View style={styles.spacer} />
      </View>
      <View style={styles.center}>
        <Avatar path={avatar} name={name} size={118} />
        <Button title={avatar ? t('Сменить фото') : t('Добавить фото')} variant="secondary" onPress={pick} loading={busy} />
      </View>
      <View style={styles.fields}>
        <Input label={t('Имя')} value={name} onChangeText={setName} maxLength={60} placeholder={t('Как к вам обращаться')} />
        <PhoneInput label={t('Телефон')} value={phone} onChange={setPhone} />
        <View>
          <Text variant="label" tone="muted">{t('День рождения')}</Text>
          <View style={styles.dateRow}>
            <View style={styles.dateCell}>
              <Input placeholder={t('ДД')} value={day} onChangeText={(v) => setDay(v.replace(/\D/g, '').slice(0, 2))} keyboardType="number-pad" maxLength={2} accessibilityLabel={t('День')} />
            </View>
            <View style={styles.dateCell}>
              <Input placeholder={t('ММ')} value={month} onChangeText={(v) => setMonth(v.replace(/\D/g, '').slice(0, 2))} keyboardType="number-pad" maxLength={2} accessibilityLabel={t('Месяц')} />
            </View>
            <View style={styles.yearCell}>
              <Input placeholder={t('ГГГГ')} value={year} onChangeText={(v) => setYear(v.replace(/\D/g, '').slice(0, 4))} keyboardType="number-pad" maxLength={4} accessibilityLabel={t('Год')} />
            </View>
          </View>
        </View>
      </View>

      <Text variant="heading" style={styles.section}>{t('Кто открыл мой вишлист')}</Text>
      <View style={styles.card}>
        <View style={styles.switchRow}>
          <View style={styles.switchText}>
            <Text variant="label">{t('Видит мой телефон')}</Text>
            <Text variant="caption" tone="muted">{t('Чтобы позвонить или уточнить подарок')}</Text>
          </View>
          <Toggle label={t('Показывать телефон в вишлисте')} value={sharePhone} onChange={setSharePhone} />
        </View>
        <View style={styles.line} />
        <View style={styles.switchRow}>
          <View style={styles.switchText}>
            <Text variant="label">{t('Видит мой день рождения')}</Text>
            <Text variant="caption" tone="muted">{t('Без года. Сможет добавить напоминание к себе в даты')}</Text>
          </View>
          <Toggle label={t('Показывать день рождения в вишлисте')} value={shareBirthday} onChange={setShareBirthday} />
        </View>
      </View>
      <Text variant="caption" tone="faint" style={styles.note}>{t('Адрес никогда не показывается: магазин получает его только при заказе.')}</Text>

      {error ? <Text tone="danger" style={styles.gap}>{error}</Text> : null}
      <Button title={t('Сохранить')} onPress={save} loading={busy} style={styles.gap} />
    </Screen>
  );
}

const useStyles = makeStyles((colors) => ({
  top: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  topTitle: { flex: 1, textAlign: 'center', fontSize: 17.5 },
  round: { width: 42, height: 42, borderRadius: 21, backgroundColor: colors.surface, alignItems: 'center', justifyContent: 'center' },
  spacer: { width: 42, height: 42 },
  center: { alignItems: 'center', gap: space.md, marginVertical: space.xl },
  fields: { gap: space.lg },
  dateRow: { flexDirection: 'row', gap: space.sm, marginTop: space.xs },
  dateCell: { flex: 1 },
  yearCell: { flex: 1.6 },
  section: { marginTop: space.xl, marginBottom: space.sm },
  card: { backgroundColor: colors.surface, borderRadius: radius.lg, paddingHorizontal: space.lg },
  switchRow: { flexDirection: 'row', alignItems: 'center', gap: space.md, paddingVertical: space.md },
  switchText: { flex: 1, gap: 2 },
  line: { height: 1, backgroundColor: colors.border },
  note: { marginTop: space.sm },
  gap: { marginTop: space.lg },
}));
