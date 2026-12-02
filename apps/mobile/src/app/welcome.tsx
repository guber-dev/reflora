import Ionicons from '@expo/vector-icons/Ionicons';
import { router } from 'expo-router';
import { useEffect, useRef, useState } from 'react';
import { type NativeScrollEvent, type NativeSyntheticEvent, Pressable, ScrollView, type ScrollViewInstance, View } from 'react-native';

import { BrandLogo } from '@/components/brand-logo';
import { Button, Screen, Text } from '@/components/ui';
import { track } from '@/lib/analytics';
import { useAuth } from '@/lib/auth';
import { markWelcomeSeen } from '@/lib/onboarding';
import { radius, space } from '@/theme/tokens';
import { makeStyles, useColors } from '@/theme/theme';

type IconName = keyof typeof Ionicons.glyphMap;
type Slide = { key: string; icon: IconName; kicker: string; title: string; text: string; points: { icon: IconName; text: string }[] };

const slides: Slide[] = [
  {
    key: 'swipes',
    icon: 'heart',
    kicker: 'Лента',
    title: 'Свайпы под вас',
    text: 'Листайте букеты: вправо — нравится, влево — дальше. Лента запоминает ваш вкус и с каждым свайпом показывает то, что понравится именно вам.',
    points: [
      { icon: 'arrow-forward', text: 'Вправо — в избранное' },
      { icon: 'arrow-back', text: 'Влево — показать другое' },
    ],
  },
  {
    key: 'resale',
    icon: 'repeat',
    kicker: 'Перепродажа',
    title: 'Цветам — вторая жизнь',
    text: 'Подарили букет, а вы уезжаете или цветов слишком много? Выставьте его за пару минут, верните часть денег, а цветы порадуют кого-то ещё.',
    points: [
      { icon: 'camera', text: 'Фото и цена — и готово' },
      { icon: 'bicycle', text: 'Самовывоз или доставка' },
    ],
  },
  {
    key: 'anonymous',
    icon: 'eye-off',
    kicker: 'Анонимно',
    title: 'Продавайте без имени',
    text: 'Включите анонимную продажу, и покупатель увидит «Анонимный продавец». Никто не узнает, что букет продали вы.',
    points: [
      { icon: 'shield-checkmark', text: 'Имя скрыто в объявлении' },
      { icon: 'toggle', text: 'Включается для любого букета' },
    ],
  },
  {
    key: 'partner',
    icon: 'people',
    kicker: 'Вдвоём',
    title: 'Делитесь с партнёром',
    text: 'Собирайте избранное и делитесь им с партнёром одной ссылкой. Он или она точно будет знать, какие цветы вам дарить и куда их привезти.',
    points: [
      { icon: 'heart-circle', text: 'Ваш вкус — в одной ссылке' },
      { icon: 'location', text: 'Адреса дома и работы' },
    ],
  },
  {
    key: 'referral',
    icon: 'gift',
    kicker: 'Друзья',
    title: 'Приглашайте и получайте баллы',
    text: 'Отправьте другу свою ссылку. С каждой его покупки вам начисляются баллы — не только с первой, а со всех.',
    points: [
      { icon: 'link', text: 'Личная ссылка в профиле' },
      { icon: 'sparkles', text: 'Баллы с каждой покупки друга' },
    ],
  },
];

export default function WelcomeScreen() {
  const styles = useStyles();
  const { session } = useAuth();
  const [size, setSize] = useState({ width: 0, height: 0 });
  const width = size.width;
  const [index, setIndex] = useState(0);
  const scroller = useRef<ScrollViewInstance>(null);
  const last = index === slides.length - 1;

  useEffect(() => {
    markWelcomeSeen();
    track('welcome_opened');
  }, []);

  function goTo(i: number) {
    scroller.current?.scrollTo({ x: i * width, animated: true });
    setIndex(i);
  }

  function onScroll(e: NativeSyntheticEvent<NativeScrollEvent>) {
    if (!width) return;
    const i = Math.round(e.nativeEvent.contentOffset.x / width);
    if (i !== index && i >= 0 && i < slides.length) setIndex(i);
  }

  function finish(signIn: boolean) {
    track('welcome_finished', { sign_in: signIn, slide: index });
    if (signIn && !session) router.replace('/auth');
    else router.replace('/');
  }

  return (
    <Screen padded={false} edges={['top', 'bottom']}>
      <View style={styles.top}>
        <BrandLogo height={26} />
        {!last ? (
          <Pressable accessibilityRole="button" onPress={() => finish(false)} hitSlop={12}>
            <Text variant="label" tone="muted">Пропустить</Text>
          </Pressable>
        ) : null}
      </View>

      <View style={styles.pager} onLayout={(e) => setSize({ width: e.nativeEvent.layout.width, height: e.nativeEvent.layout.height })}>
        {width ? (
          <ScrollView
            ref={scroller}
            horizontal
            pagingEnabled
            showsHorizontalScrollIndicator={false}
            onScroll={onScroll}
            scrollEventThrottle={32}
            onMomentumScrollEnd={onScroll}>
            {slides.map((s) => (
              <View key={s.key} style={[styles.slide, { width, height: size.height }]}>
                <Visual slide={s} />
                <Text variant="caption" tone="accent" style={styles.kicker}>
                  {s.kicker.toUpperCase()}
                </Text>
                <Text variant="display">{s.title}</Text>
                <Text tone="muted" style={styles.text}>
                  {s.text}
                </Text>
              </View>
            ))}
          </ScrollView>
        ) : null}
      </View>

      <View style={styles.bottom}>
        <View style={styles.dots}>
          {slides.map((s, i) => (
            <Pressable key={s.key} accessibilityLabel={`Слайд ${i + 1}`} onPress={() => goTo(i)} hitSlop={6}>
              <View style={[styles.dot, i === index && styles.dotActive]} />
            </Pressable>
          ))}
        </View>
        {last ? (
          <>
            <Button title={session ? 'Начать' : 'Войти и начать'} onPress={() => finish(true)} />
            {!session ? <Button title="Сначала посмотреть букеты" variant="ghost" onPress={() => finish(false)} /> : null}
          </>
        ) : (
          <Button title="Далее" onPress={() => goTo(index + 1)} />
        )}
      </View>
    </Screen>
  );
}

function Visual({ slide }: { slide: Slide }) {
  const styles = useStyles();
  const colors = useColors();
  return (
    <View style={styles.visual}>
      <View style={styles.badge}>
        <Ionicons name={slide.icon} size={44} color={colors.accentText} />
      </View>
      <View style={styles.pointList}>
        {slide.points.map((p) => (
          <View key={p.text} style={styles.point}>
            <Ionicons name={p.icon} size={18} color={colors.accent} />
            <Text variant="label" style={styles.pointText}>
              {p.text}
            </Text>
          </View>
        ))}
      </View>
    </View>
  );
}

const useStyles = makeStyles((colors) => ({
  top: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', paddingHorizontal: space.xl, paddingVertical: space.md },
  pager: { flex: 1 },
  slide: { paddingHorizontal: space.xl, justifyContent: 'center' },
  visual: {
    backgroundColor: colors.surface,
    borderRadius: radius.xl,
    borderWidth: 1,
    borderColor: colors.border,
    padding: space.xl,
    gap: space.xl,
    marginBottom: space.xxl,
  },
  badge: {
    width: 88,
    height: 88,
    borderRadius: 44,
    backgroundColor: colors.accent,
    alignItems: 'center',
    justifyContent: 'center',
  },
  pointList: { gap: space.md },
  point: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.md,
    backgroundColor: colors.surfaceRaised,
    borderRadius: radius.md,
    paddingHorizontal: space.lg,
    paddingVertical: space.md,
  },
  pointText: { flexShrink: 1 },
  kicker: { letterSpacing: 1.5, marginBottom: space.sm },
  text: { marginTop: space.md },
  bottom: { paddingHorizontal: space.xl, paddingBottom: space.lg, gap: space.sm },
  dots: { flexDirection: 'row', justifyContent: 'center', gap: space.sm, marginBottom: space.md },
  dot: { width: 8, height: 8, borderRadius: 4, backgroundColor: colors.border },
  dotActive: { width: 24, backgroundColor: colors.accent },
}));
