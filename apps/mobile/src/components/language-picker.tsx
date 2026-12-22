// Interface language: «Как в системе», Кыргызча, Русский, English. Each language is named in itself.
import { View } from 'react-native';

import { ChoiceRow } from '@/components/choice-row';
import { LANGS, type LangPreference, systemLang, useI18n } from '@/lib/i18n';

export function LanguagePicker({ onPicked }: { onPicked?: (p: LangPreference) => void }) {
  const { preference, setPreference, t } = useI18n();
  const sys = LANGS.find((l) => l.key === systemLang())?.label ?? '';
  const pick = (p: LangPreference) => {
    setPreference(p);
    onPicked?.(p);
  };
  return (
    <View>
      <ChoiceRow icon="phone-portrait-outline" title={t('Как в системе')} sub={sys} active={preference === 'system'} onPress={() => pick('system')} />
      {LANGS.map((l) => (
        <ChoiceRow key={l.key} icon="language-outline" title={l.label} active={preference === l.key} onPress={() => pick(l.key)} />
      ))}
    </View>
  );
}
