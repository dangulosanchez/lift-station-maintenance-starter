import type { LucideIcon } from 'lucide-react-native';
import { useEffect, useState, type ComponentRef, type ReactNode, type Ref } from 'react';
import {
  AccessibilityInfo, ActivityIndicator, KeyboardAvoidingView, Platform, Pressable, ScrollView,
  StyleSheet, Text, TextInput, View, type PressableProps, type TextInputProps,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Icon } from './icon';

export const colors = {
  canvas: '#f3f6f4',
  surface: '#ffffff',
  text: '#182620',
  muted: '#465a4e',
  border: '#718477',
  divider: '#ced8d1',
  primary: '#165340',
  primaryPressed: '#0d3c2d',
  selected: '#e2eee7',
  error: '#9b2424',
  errorBackground: '#fff1ef',
};

export function Screen({ children, fullScreen = false, centered = false, scroll = true }: {
  children: ReactNode;
  fullScreen?: boolean;
  centered?: boolean;
  scroll?: boolean;
}) {
  const content = <View style={[styles.content, centered && styles.centered]}>{children}</View>;

  return (
    <SafeAreaView
      edges={fullScreen ? ['left', 'right', 'top', 'bottom'] : ['left', 'right', 'bottom']}
      style={styles.fill}
    >
      <KeyboardAvoidingView behavior={Platform.OS === 'ios' ? 'padding' : undefined} style={styles.fill}>
        {scroll ? (
          <ScrollView keyboardShouldPersistTaps="handled" contentContainerStyle={styles.scroll}>
            {content}
          </ScrollView>
        ) : content}
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
}

export function Title({ children, section = false }: { children: ReactNode; section?: boolean }) {
  return <Text accessibilityRole="header" style={section ? styles.heading : styles.title}>{children}</Text>;
}

export function Copy({ children, muted = false }: { children: ReactNode; muted?: boolean }) {
  return <Text style={[styles.copy, muted && styles.muted]}>{children}</Text>;
}

export function MetaLine({ glyph, children }: { glyph: LucideIcon; children: ReactNode }) {
  return (
    <View style={styles.metaLine}>
      <View style={styles.metaIcon}><Icon glyph={glyph} color={colors.primary} size={16} /></View>
      <Text style={[styles.copy, styles.muted, styles.metaText]}>{children}</Text>
    </View>
  );
}

export function Panel({ children, highlight = false }: { children: ReactNode; highlight?: boolean }) {
  return <View style={[styles.panel, highlight && styles.panelHighlight]}>{children}</View>;
}

export function Action({
  label, secondary, busy, disabled, icon, iconPosition = 'start', accessibilityRole = 'button', ...props
}:
  Omit<PressableProps, 'children' | 'style'> & {
    label: string; secondary?: boolean; busy?: boolean; icon?: LucideIcon; iconPosition?: 'start' | 'end';
  }) {
  const unavailable = Boolean(disabled || busy);
  const [focused, setFocused] = useState(false);
  const foreground = secondary ? colors.primary : colors.surface;
  const glyph = icon && !busy ? <Icon glyph={icon} color={foreground} size={18} /> : null;
  return (
    <Pressable
      {...props}
      accessibilityLabel={props.accessibilityLabel ?? label}
      accessibilityRole={accessibilityRole}
      accessibilityState={{ ...props.accessibilityState, disabled: unavailable, busy: Boolean(busy) }}
      disabled={unavailable}
      onFocus={(event) => { setFocused(true); props.onFocus?.(event); }}
      onBlur={(event) => { setFocused(false); props.onBlur?.(event); }}
      style={({ pressed }) => [
        styles.action, secondary && styles.actionSecondary,
        pressed && (secondary ? styles.actionSecondaryPressed : styles.actionPressed),
        focused && styles.focused,
        unavailable && styles.disabled,
      ]}
    >
      {busy && <ActivityIndicator accessible={false} color={foreground} />}
      {iconPosition === 'start' && glyph}
      <Text style={[styles.actionText, secondary && styles.actionSecondaryText]}>{label}</Text>
      {iconPosition === 'end' && glyph}
    </Pressable>
  );
}

export function Field({ label, ref, icon, ...props }: TextInputProps & {
  label: string;
  ref?: Ref<ComponentRef<typeof TextInput>>;
  icon?: LucideIcon;
}) {
  const [focused, setFocused] = useState(false);
  const input = (
    <TextInput
      {...props}
      ref={ref}
      accessibilityLabel={label}
      placeholderTextColor={colors.muted}
      selectionColor={colors.primary}
      onFocus={(event) => { setFocused(true); props.onFocus?.(event); }}
      onBlur={(event) => { setFocused(false); props.onBlur?.(event); }}
      style={[styles.input, icon && styles.inputWithIcon, props.multiline && styles.multiline, focused && styles.focused]}
    />
  );

  return (
    <View style={styles.field}>
      <Text accessible={false} importantForAccessibility="no" style={styles.label}>{label}</Text>
      {icon ? (
        <View style={styles.inputFrame}>
          {input}
          <View style={styles.inputIcon} pointerEvents="none"><Icon glyph={icon} color={colors.muted} size={17} /></View>
        </View>
      ) : input}
    </View>
  );
}

export function Status({ message, error = false, icon }: { message: string; error?: boolean; icon?: LucideIcon }) {
  useEffect(() => {
    if (Platform.OS === 'ios') AccessibilityInfo.announceForAccessibility(message);
  }, [message]);

  return (
    <View style={[styles.status, error && styles.error]}>
      {icon && <Icon glyph={icon} color={error ? colors.error : colors.primary} />}
      <Text
        accessibilityLiveRegion={error ? 'assertive' : 'polite'}
        accessibilityRole={error ? 'alert' : 'text'}
        style={[styles.statusText, error && styles.errorText]}
      >
        {message}
      </Text>
    </View>
  );
}

export function ChoiceGroup<T extends string>({ label, options, value, onChange, disabled, compact = false }: {
  label: string;
  options: readonly { value: T; label: string }[];
  value: T | undefined;
  onChange: (value: T) => void;
  disabled?: boolean;
  compact?: boolean;
}) {
  const [focused, setFocused] = useState<T>();
  return (
    <View style={styles.field} accessibilityRole="radiogroup" accessibilityLabel={label}>
      <Text style={styles.label}>{label}</Text>
      <View style={[styles.field, compact && styles.choicesCompact]}>
        {options.map((option) => {
          const checked = value === option.value;
          return (
            <Pressable
              key={option.value}
              accessibilityRole="radio"
              accessibilityLabel={compact ? `${label}, ${option.label}` : option.label}
              accessibilityState={{ checked, disabled: Boolean(disabled) }}
              disabled={disabled}
              onPress={() => onChange(option.value)}
              onFocus={() => setFocused(option.value)}
              onBlur={() => setFocused(undefined)}
              style={({ pressed }) => [
                styles.choice, (checked || pressed) && styles.choiceSelected, focused === option.value && styles.focused,
              ]}
            >
              <View style={styles.choiceIndicator} accessible={false} importantForAccessibility="no">
                {checked && <View style={styles.choiceDot} />}
              </View>
              <Text style={styles.choiceLabel}>{option.label}</Text>
            </Pressable>
          );
        })}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  fill: { flex: 1, backgroundColor: colors.canvas },
  scroll: { flexGrow: 1, paddingHorizontal: 22, paddingTop: 24, paddingBottom: 28 },
  content: { width: '100%', maxWidth: 540, alignSelf: 'center', flexGrow: 1, gap: 18 },
  centered: { justifyContent: 'center' },
  title: { color: colors.text, fontSize: 32, fontWeight: '600', letterSpacing: -0.5 },
  heading: { color: colors.text, fontSize: 21, fontWeight: '600' },
  copy: { color: colors.text, fontSize: 16, lineHeight: 24 },
  muted: { color: colors.muted },
  metaLine: { flexDirection: 'row', alignItems: 'flex-start', gap: 8 },
  metaIcon: { paddingTop: 4 },
  metaText: { flex: 1 },
  panel: { borderRadius: 16, borderWidth: 1, borderColor: colors.divider, backgroundColor: colors.surface, padding: 18, gap: 12 },
  panelHighlight: { backgroundColor: '#f1f7f2', borderColor: '#a2bdad' },
  action: {
    alignItems: 'center', justifyContent: 'center', flexDirection: 'row', gap: 10, minHeight: 52,
    borderRadius: 12, borderWidth: 2, borderColor: colors.primary, backgroundColor: colors.primary,
    paddingVertical: 12, paddingHorizontal: 16,
  },
  actionPressed: { backgroundColor: colors.primaryPressed, borderColor: colors.primaryPressed },
  actionSecondary: { backgroundColor: colors.surface },
  actionSecondaryPressed: { backgroundColor: colors.selected },
  focused: { outlineColor: colors.text, outlineWidth: 2, outlineOffset: 3 },
  actionText: { color: colors.surface, fontSize: 16, fontWeight: '600', textAlign: 'center', flexShrink: 1 },
  actionSecondaryText: { color: colors.primary },
  disabled: { opacity: 0.72 },
  field: { gap: 7 },
  label: { color: colors.text, fontSize: 16, fontWeight: '500' },
  input: {
    minHeight: 52, borderWidth: 1, borderColor: colors.border, borderRadius: 10,
    backgroundColor: colors.surface, color: colors.text, fontSize: 17, paddingHorizontal: 13, paddingVertical: 11,
  },
  inputFrame: { position: 'relative', justifyContent: 'center' },
  inputIcon: { position: 'absolute', start: 13 },
  inputWithIcon: { paddingStart: 39 },
  multiline: { minHeight: 96, textAlignVertical: 'top' },
  status: {
    flexDirection: 'row', alignItems: 'center', gap: 8, backgroundColor: colors.selected, padding: 12, borderRadius: 10,
  },
  statusText: { flex: 1, color: colors.primary, fontSize: 16, lineHeight: 23 },
  error: { backgroundColor: colors.errorBackground },
  errorText: { color: colors.error },
  choice: {
    minHeight: 48, maxWidth: '100%', alignItems: 'center', flexDirection: 'row', gap: 10, padding: 10,
    borderWidth: 1, borderColor: colors.border, borderRadius: 9, backgroundColor: colors.surface,
  },
  choiceSelected: { borderColor: colors.primary, backgroundColor: colors.selected },
  choicesCompact: { flexDirection: 'row', flexWrap: 'wrap' },
  choiceIndicator: {
    width: 20, height: 20, borderWidth: 2, borderColor: colors.primary, borderRadius: 10,
    alignItems: 'center', justifyContent: 'center',
  },
  choiceDot: { width: 10, height: 10, borderRadius: 5, backgroundColor: colors.primary },
  choiceLabel: { color: colors.text, fontSize: 16, flexShrink: 1 },
});
