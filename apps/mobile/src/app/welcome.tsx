// First experience (design kit, Guide): three steps shown once per device.
// 1 «Выбирай сердцем»: a practice deck of three cards; 2 «Что тебе нравится?»: styles, several allowed;
// 3 «Намекай красиво»: the map with a heart explains that givers see only the city.
import Ionicons from '@expo/vector-icons/Ionicons';
import { Image } from 'expo-image';
import { router } from 'expo-router';
import { useEffect, useState } from 'react';
import { Pressable, ScrollView, StyleSheet, View } from 'react-native';
import { GestureDetector, usePanGesture } from 'react-native-gesture-handler';
import Animated, { FadeIn, useAnimatedStyle, useSharedValue, withSpring, withTiming, ZoomIn } from 'react-native-reanimated';
import { scheduleOnRN } from 'react-native-worklets';

import { gradient } from '@/components/bouquet-photo';
import { BrandLogo } from '@/components/brand-logo';
import { LoveMap } from '@/components/love-map';
import { Button, Screen, Text } from '@/components/ui';
import { track } from '@/lib/analytics';
import { FLOWER_STYLES, markWelcomeSeen, myStylePrefs, saveStylePrefs } from '@/lib/onboarding';
import { space } from '@/theme/tokens';
import { makeStyles, useColors } from '@/theme/theme';
import { ChoiceRow } from '@/components/choice-row';
import { LANGS, likelyInKyrgyzstan, savedLangPreference, t, useI18n } from '@/lib/i18n';

const EXAMPLES = [
  require('@/assets/images/onboarding/0.webp'),
  require('@/assets/images/onboarding/2.webp'),
  require('@/assets/images/onboarding/1.webp'),
];
const HEART = require('@/assets/images/onboarding/heart.webp');
const THRESHOLD = 34;

export default function WelcomeScreen() {
  const { t, lang, setPreference } = useI18n();
  // People in Kyrgyzstan pick the language first (iOS has no Kyrgyz system language); elsewhere the system language is used.
  const [askLang, setAskLang] = useState<boolean | null>(null);
  // Applied on «Дальше»: a language change redraws the whole app, so tapping a row only marks it.
  const [picked, setPicked] = useState(lang);
  const styles = useStyles();
  const colors = useColors();
  const [step, setStep] = useState(0);
  const [card, setCard] = useState(0);
  const [liked, setLiked] = useState(0);
  const [prefs, setPrefs] = useState<string[]>([]);
  const deckDone = card >= EXAMPLES.length;

  useEffect(() => {
    track('welcome_opened');
    myStylePrefs().then(setPrefs);
    savedLangPreference().then((p) => setAskLang(p === null && likelyInKyrgyzstan()));
  }, []);

  function answer(like: boolean) {
    if (deckDone) return;
    if (like) setLiked((n) => n + 1);
    setCard((c) => c + 1);
  }

  async function finish(skip: boolean) {
    track('welcome_finished', { skip, step, styles: prefs.length });
    if (!(skip && step === 0)) await saveStylePrefs(prefs);
    await markWelcomeSeen();
    router.replace('/');
  }

  function next() {
    if (step === 2) finish(false);
    else setStep(step + 1);
  }

  if (askLang === null) return <Screen padded={false} edges={['top', 'bottom']}>{null}</Screen>;
  if (askLang) {
    return (
      <Screen padded={false} edges={['top', 'bottom']}>
        <View style={styles.head}>
          <BrandLogo height={24} />
        </View>
        <ScrollView contentContainerStyle={styles.scroller}>
          <Animated.View entering={FadeIn.duration(220)} style={styles.langBox}>
            <Text variant="title" style={styles.center}>Тилди тандаңыз</Text>
            <Text tone="muted" style={styles.lead}>Выберите язык · Choose language</Text>
            <View style={styles.langList}>
              {LANGS.map((l) => (
                <ChoiceRow key={l.key} badge={l.code} title={l.label} active={picked === l.key} onPress={() => setPicked(l.key)} />
              ))}
            </View>
          </Animated.View>
        </ScrollView>
        <View style={styles.footer}>
          <Button
            title={t('Дальше')}
            onPress={() => {
              track('welcome_language', { lang: picked });
              setPreference(picked);
              setAskLang(false);
            }}
            icon={<Ionicons name="arrow-forward" size={19} color={colors.accentText} />}
            iconAfter
          />
        </View>
      </Screen>
    );
  }

  const cta = step === 2 ? t('К подаркам') : step === 0 && deckDone ? t('Выбрать интересы') : t('Дальше');

  return (
    <Screen padded={false} edges={['top', 'bottom']}>
      <View style={styles.head}>
        {step ? (
          <Pressable accessibilityRole="button" accessibilityLabel={t('Назад')} onPress={() => setStep(step - 1)} style={styles.round} hitSlop={6}>
            <Ionicons name="chevron-back" size={22} color={colors.text} />
          </Pressable>
        ) : (
          <BrandLogo height={24} />
        )}
        <Pressable accessibilityRole="button" onPress={() => finish(true)} hitSlop={12}>
          <Text variant="label">{t('Пропустить')}</Text>
        </Pressable>
      </View>
      <View style={styles.progress}>
        {[0, 1, 2].map((i) => (
          <View key={i} style={[styles.bar, step >= i && styles.barDone]} />
        ))}
      </View>

      <ScrollView key={step} contentContainerStyle={styles.scroller} showsVerticalScrollIndicator={false}>
        <Animated.View entering={FadeIn.duration(320)} style={styles.inner}>
          {step === 0 ? (
            <>
              {!deckDone ? (
                <PracticeDeck card={card} onAnswer={answer} />
              ) : (
                <View style={[styles.stage, gradient('linear-gradient(135deg, #fff3e9, #ffdbe3)', '#FFE7E4')]}>
                  <Animated.View entering={ZoomIn.springify().damping(9)} style={styles.bigHeart}>
                    <Image source={HEART} style={StyleSheet.absoluteFill} contentFit="contain" />
                  </Animated.View>
                  <View style={styles.pill}>
                    <Ionicons name="checkmark" size={18} color="#F32C41" />
                    <Text style={styles.pillText}>{t('Все три карточки')}</Text>
                  </View>
                </View>
              )}
              <Text variant="title" style={styles.center}>{deckDone ? t('Свайпы освоены!') : t('Выбирай сердцем')}</Text>
              <Text tone="muted" style={styles.lead}>
                {deckDone
                  ? liked
                    ? t('Так букеты попадают в вишлист. Теперь выбери, что показывать в ленте')
                    : t('Теперь укажи, что тебе нравится, и мы подберём другие букеты')
                  : t('Смахни вправо, чтобы добавить букет в вишлист, или влево, чтобы пропустить')}
              </Text>
              {deckDone ? (
                <Pressable
                  accessibilityRole="button"
                  onPress={() => {
                    setCard(0);
                    setLiked(0);
                  }}
                  style={styles.again}
                  hitSlop={8}>
                  <Ionicons name="refresh" size={15} color={colors.accent} />
                  <Text variant="label" tone="accent">{t('Попробовать ещё')}</Text>
                </Pressable>
              ) : null}
            </>
          ) : null}

          {step === 1 ? (
            <>
              <Text variant="title" style={styles.center}>{t('Что тебе нравится?')}</Text>
              <Text tone="muted" style={styles.lead}>{t('Выбери один или несколько стилей, чтобы мы настроили твою ленту')}</Text>
              <View style={styles.grid}>
                {FLOWER_STYLES.map((s) => {
                  const on = prefs.includes(s.name);
                  return (
                    <Pressable
                      key={s.name}
                      accessibilityRole="checkbox"
                      accessibilityState={{ checked: on }}
                      accessibilityLabel={`${t(s.name)}. ${t(s.sub)}`}
                      onPress={() => setPrefs(on ? prefs.filter((p) => p !== s.name) : [...prefs, s.name])}
                      style={[styles.choice, on && styles.choiceOn]}>
                      <Image source={s.image} style={StyleSheet.absoluteFill} contentFit="cover" contentPosition={{ top: '36%', left: '50%' }} />
                      <View style={[StyleSheet.absoluteFill, gradient('linear-gradient(transparent 8%, rgba(36, 11, 18, 0.8) 95%)', 'rgba(36, 11, 18, 0.35)')]} />
                      <Text style={styles.choiceName}>{t(s.name)}</Text>
                      <Text style={styles.choiceSub}>{t(s.sub)}</Text>
                      {on ? (
                        <View style={styles.check}>
                          <Ionicons name="checkmark" size={15} color="#FFFFFF" />
                        </View>
                      ) : null}
                    </Pressable>
                  );
                })}
              </View>
            </>
          ) : null}

          {step === 2 ? (
            <>
              <LoveMap style={styles.map} />
              <Text variant="title" style={styles.center}>{t('Намекай красиво')}</Text>
              <Text tone="muted" style={styles.lead}>
                {t('Сохрани адрес для каждого вишлиста. Близким покажем только город, а точку доставки получит магазин')}
              </Text>
            </>
          ) : null}
        </Animated.View>
      </ScrollView>

      <View style={styles.footer}>
        <Button title={cta} onPress={next} icon={<Ionicons name="arrow-forward" size={19} color={colors.accentText} />} iconAfter />
      </View>
    </Screen>
  );
}

/** Three practice cards: the top one follows the finger; past 34 px it counts as like or skip. */
function PracticeDeck({ card, onAnswer }: { card: number; onAnswer: (like: boolean) => void }) {
  const styles = useStyles();
  const colors = useColors();
  const x = useSharedValue(0);

  useEffect(() => {
    x.set(0);
  }, [card, x]);

  function fly(like: boolean) {
    'worklet';
    x.set(
      withTiming(like ? 420 : -420, { duration: 200 }, (done) => {
        if (done) scheduleOnRN(onAnswer, like);
      }),
    );
  }

  const pan = usePanGesture({
    onUpdate: (e) => {
      'worklet';
      x.set(e.translationX);
    },
    onDeactivate: (e) => {
      'worklet';
      if (Math.abs(e.translationX) > THRESHOLD) fly(e.translationX > 0);
      else x.set(withSpring(0));
    },
  });

  const top = useAnimatedStyle(() => ({ transform: [{ translateX: x.value }, { rotate: `${7 + x.value * 0.12}deg` }] }));

  return (
    <View style={[styles.stage, gradient('linear-gradient(132deg, #fff2ef, #ffd7e1)', '#FFE7E4')]}>
      {card < EXAMPLES.length - 1 ? (
        <View style={[styles.try, styles.tryBehind]}>
          <Image source={EXAMPLES[card + 1]} style={styles.tryImage} contentFit="cover" />
        </View>
      ) : null}
      <GestureDetector gesture={pan}>
        <Animated.View key={card} style={[styles.try, top]} accessibilityLabel={t('Попробуй свайп')}>
          <Image source={EXAMPLES[card]} style={styles.tryImage} contentFit="cover" />
        </Animated.View>
      </GestureDetector>
      <View style={[styles.pill, styles.index]}>
        <Text style={styles.pillText}>{card + 1} / 3</Text>
      </View>
      <Pressable accessibilityRole="button" accessibilityLabel={t('Попробовать пропустить')} onPress={() => fly(false)} style={[styles.tryButton, styles.tryNo]}>
        <Ionicons name="close" size={27} color="#191719" />
      </Pressable>
      <Pressable accessibilityRole="button" accessibilityLabel={t('Попробовать лайк')} onPress={() => fly(true)} style={[styles.tryButton, { right: '12%', backgroundColor: colors.brand }]}>
        <Ionicons name="heart" size={27} color="#FFFFFF" />
      </Pressable>
    </View>
  );
}

const useStyles = makeStyles((colors) => ({
  head: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', paddingHorizontal: 20, paddingVertical: 9, minHeight: 60 },
  round: { width: 42, height: 42, borderRadius: 21, backgroundColor: colors.surface, alignItems: 'center', justifyContent: 'center' },
  progress: { flexDirection: 'row', gap: 6, paddingHorizontal: 20, marginTop: 4 },
  bar: { flex: 1, height: 4, borderRadius: 10, backgroundColor: colors.border },
  barDone: { backgroundColor: colors.brand },
  scroller: { flexGrow: 1, justifyContent: 'center', paddingHorizontal: 18, paddingTop: 26, paddingBottom: space.lg },
  inner: { alignItems: 'center' },
  langBox: { width: '100%', alignItems: 'center' },
  langList: { alignSelf: 'stretch', marginTop: space.xl },
  center: { textAlign: 'center' },
  lead: { textAlign: 'center', fontSize: 16, lineHeight: 23, marginTop: space.sm, maxWidth: 340 },
  stage: { width: '100%', height: 320, borderRadius: 27, overflow: 'hidden', alignItems: 'center', justifyContent: 'center', marginBottom: 27 },
  try: {
    position: 'absolute',
    height: '76%',
    aspectRatio: 0.74,
    borderRadius: 21,
    backgroundColor: '#FFFFFF',
    padding: 4,
    boxShadow: '0 9px 19px rgba(99, 36, 51, 0.17)',
  },
  tryBehind: { transform: [{ rotate: '-10deg' }] },
  tryImage: { flex: 1, borderRadius: 18 },
  index: { position: 'absolute', top: 15, left: 15 },
  tryButton: {
    position: 'absolute',
    bottom: '12%',
    width: 54,
    height: 54,
    borderRadius: 27,
    alignItems: 'center',
    justifyContent: 'center',
    boxShadow: '0 5px 16px rgba(84, 20, 32, 0.16)',
  },
  tryNo: { left: '12%', backgroundColor: '#FFFFFF' },
  pill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 7,
    borderRadius: 28,
    backgroundColor: '#FFFFFF',
    paddingVertical: 8,
    paddingHorizontal: 13,
    boxShadow: '0 5px 20px rgba(87, 27, 34, 0.13)',
    marginTop: 14,
  },
  pillText: { color: '#322127', fontSize: 13, fontWeight: '600' },
  bigHeart: { width: '52%', aspectRatio: 1, transform: [{ rotate: '-9deg' }] },
  again: { flexDirection: 'row', alignItems: 'center', gap: 6, marginTop: space.lg },
  grid: { width: '100%', flexDirection: 'row', flexWrap: 'wrap', gap: 12, marginTop: space.lg },
  choice: {
    width: '47.5%',
    flexGrow: 1,
    minHeight: 104,
    borderRadius: 20,
    overflow: 'hidden',
    justifyContent: 'flex-end',
    padding: 12,
    backgroundColor: '#A16B68',
  },
  choiceOn: { borderWidth: 3, borderColor: colors.brand, padding: 9 },
  choiceName: { color: '#FFFFFF', fontSize: 16, fontWeight: '600', lineHeight: 19 },
  choiceSub: { color: '#FFFFFF', fontSize: 11, lineHeight: 13, marginTop: 4, opacity: 0.94 },
  check: {
    position: 'absolute',
    top: 8,
    right: 8,
    width: 24,
    height: 24,
    borderRadius: 12,
    backgroundColor: colors.brand,
    borderWidth: 1.8,
    borderColor: '#FFFFFF',
    alignItems: 'center',
    justifyContent: 'center',
  },
  map: { marginBottom: 24 },
  footer: { paddingHorizontal: 18, paddingTop: 10, paddingBottom: 12 },
}));
