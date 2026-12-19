import type { ReactNode } from 'react';
import {
  ActivityIndicator,
  Pressable,
  Text as NativeText,
  TextInput,
  View,
  type TextInputProps,
  type TextProps,
} from 'react-native';
import { FONT, useColors, type Colors } from './theme';

type Tone = keyof Pick<Colors, 'ink' | 'muted' | 'accent' | 'accentInk' | 'danger' | 'warning'>;
const SIZES = { small: 14, normal: 17, large: 21, title: 28 } as const;

interface LabelProps extends TextProps {
  readonly tone?: Tone;
  readonly size?: keyof typeof SIZES;
  readonly strong?: boolean;
}

export function Label({
  tone = 'ink',
  size = 'normal',
  strong = false,
  style,
  ...rest
}: LabelProps) {
  const colors = useColors();
  return (
    <NativeText
      {...rest}
      style={[
        {
          color: colors[tone],
          fontFamily: FONT,
          fontSize: SIZES[size],
          lineHeight: SIZES[size] * 1.35,
        },
        strong && { fontWeight: '600' },
        style,
      ]}
    />
  );
}

export function Card({ children }: { readonly children: ReactNode }) {
  const colors = useColors();
  return (
    <View
      style={{
        backgroundColor: colors.surface,
        borderColor: colors.line,
        borderWidth: 1,
        borderRadius: 14,
        padding: 16,
        gap: 12,
      }}
    >
      {children}
    </View>
  );
}

interface NoticeProps {
  readonly tone: 'accent' | 'warning' | 'danger';
  readonly children: ReactNode;
}

export function Notice({ tone, children }: NoticeProps) {
  const colors = useColors();
  return (
    <View
      accessibilityLiveRegion="polite"
      style={{ backgroundColor: colors[`${tone}Soft`], borderRadius: 12, padding: 14, gap: 10 }}
    >
      {typeof children === 'string' ? <Label tone={tone}>{children}</Label> : children}
    </View>
  );
}

interface ButtonProps {
  readonly title: string;
  readonly onPress: () => void;
  readonly kind?: 'primary' | 'secondary' | 'danger' | 'quiet';
  readonly busy?: boolean;
  readonly disabled?: boolean;
}

/** High enough to hit with a thumb in a vehicle. */
export function Button({ title, onPress, kind = 'secondary', busy, disabled }: ButtonProps) {
  const colors = useColors();
  const isOff = disabled === true || busy === true;
  const ink = {
    primary: 'accentInk',
    secondary: 'ink',
    danger: 'danger',
    quiet: 'accent',
  } as const;
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityState={{ disabled: isOff, busy: busy === true }}
      disabled={isOff}
      onPress={onPress}
      style={({ pressed }) => ({
        minHeight: kind === 'primary' ? 60 : 50,
        paddingHorizontal: 16,
        paddingVertical: 10,
        borderRadius: 12,
        borderWidth: kind === 'secondary' || kind === 'danger' ? 1 : 0,
        borderColor: kind === 'danger' ? colors.danger : colors.line,
        backgroundColor:
          kind === 'primary' ? colors.accent : kind === 'quiet' ? 'transparent' : colors.surface,
        alignItems: 'center',
        justifyContent: 'center',
        opacity: isOff ? 0.55 : pressed ? 0.75 : 1,
      })}
    >
      {busy === true ? (
        <ActivityIndicator color={colors[ink[kind]]} />
      ) : (
        <Label tone={ink[kind]} strong style={{ textAlign: 'center' }}>
          {title}
        </Label>
      )}
    </Pressable>
  );
}

interface InputProps extends Omit<TextInputProps, 'style'> {
  readonly label: string;
  readonly error?: string | null;
}

export function Input({ label, error = null, ...rest }: InputProps) {
  const colors = useColors();
  return (
    <View style={{ gap: 6 }}>
      <Label size="small" strong>
        {label}
      </Label>
      <TextInput
        {...rest}
        accessibilityLabel={label}
        placeholderTextColor={colors.muted}
        style={{
          minHeight: 50,
          borderWidth: 1,
          borderColor: error === null ? colors.line : colors.danger,
          borderRadius: 12,
          paddingHorizontal: 14,
          paddingVertical: 10,
          fontFamily: FONT,
          fontSize: 17,
          color: colors.ink,
          backgroundColor: colors.surface,
        }}
      />
      {error !== null && (
        <Label size="small" tone="danger">
          {error}
        </Label>
      )}
    </View>
  );
}

interface ChoiceProps<T extends string> {
  readonly label: string;
  readonly options: readonly { readonly value: T; readonly label: string }[];
  readonly value: T | null;
  readonly onChange: (value: T) => void;
}

export function Choice<T extends string>({ label, options, value, onChange }: ChoiceProps<T>) {
  const colors = useColors();
  return (
    <View accessibilityRole="radiogroup" accessibilityLabel={label} style={{ gap: 8 }}>
      <Label size="small" strong>
        {label}
      </Label>
      {options.map((option) => {
        const isChosen = option.value === value;
        return (
          <Pressable
            key={option.value}
            accessibilityRole="radio"
            accessibilityState={{ checked: isChosen }}
            onPress={() => onChange(option.value)}
            style={{
              minHeight: 50,
              justifyContent: 'center',
              paddingHorizontal: 14,
              paddingVertical: 10,
              borderRadius: 12,
              borderWidth: isChosen ? 2 : 1,
              borderColor: isChosen ? colors.accent : colors.line,
              backgroundColor: isChosen ? colors.accentSoft : colors.surface,
            }}
          >
            <Label strong={isChosen}>{option.label}</Label>
          </Pressable>
        );
      })}
    </View>
  );
}
