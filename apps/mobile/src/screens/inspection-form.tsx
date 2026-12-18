import type { DriverWork } from '@armoosa/contracts';
import { inspectionItems, type InspectionItem } from '@armoosa/domain';
import { useState } from 'react';
import { Pressable, ScrollView } from 'react-native';
import { useColors } from '../theme';
import { texts } from '../texts';
import { Button, Choice, Input, Label, Notice } from '../ui';
import type { InspectAction } from '../work/actions';

interface InspectionFormProps {
  readonly form: DriverWork['forms'][number];
  readonly vehicleName: string | null;
  readonly hasLift: boolean;
  readonly onBack: () => void;
  readonly onSave: (
    result: Pick<InspectAction, 'defects' | 'ownDefects' | 'note' | 'isSafe'>,
  ) => void;
}

const toggled = <T,>(all: readonly T[], item: T): readonly T[] =>
  all.includes(item) ? all.filter((other) => other !== item) : [...all, item];

export function InspectionForm(props: InspectionFormProps) {
  const { form, vehicleName, hasLift, onBack, onSave } = props;
  const [defects, setDefects] = useState<readonly InspectionItem[]>([]);
  const [ownDefects, setOwnDefects] = useState<readonly string[]>([]);
  const [note, setNote] = useState('');
  const [safety, setSafety] = useState<'yes' | 'no' | null>(null);
  const isGood = defects.length + ownDefects.length === 0;

  return (
    <ScrollView
      keyboardShouldPersistTaps="handled"
      contentContainerStyle={{ padding: 16, gap: 12 }}
    >
      <Label size="title" strong accessibilityRole="header">
        {texts.inspection.title[form.phase]}
      </Label>
      {vehicleName !== null && <Label strong>{vehicleName}</Label>}
      <Label tone="muted">{texts.inspection.text}</Label>
      {inspectionItems(hasLift, form.items).map((item) => (
        <CheckItem
          key={item}
          label={texts.inspection.items[item]}
          isBad={defects.includes(item)}
          onToggle={() => setDefects((all) => toggled(all, item))}
        />
      ))}
      {form.questions.map((question) => (
        <CheckItem
          key={question}
          label={question}
          isBad={ownDefects.includes(question)}
          onToggle={() => setOwnDefects((all) => toggled(all, question))}
        />
      ))}
      {!isGood && (
        <>
          <Input
            label={texts.inspection.note}
            value={note}
            onChangeText={setNote}
            maxLength={1000}
            multiline
          />
          <Choice
            label={texts.inspection.safe}
            options={[
              { value: 'yes', label: texts.inspection.yes },
              { value: 'no', label: texts.inspection.no },
            ]}
            value={safety}
            onChange={setSafety}
          />
          {safety === 'no' && <Notice tone="danger">{texts.inspection.unsafe}</Notice>}
        </>
      )}
      <Button
        kind="primary"
        title={isGood ? texts.inspection.allGood : texts.inspection.save}
        disabled={!isGood && (note.trim() === '' || safety === null)}
        onPress={() =>
          onSave({
            defects: [...defects],
            ownDefects: [...ownDefects],
            note: isGood ? null : note.trim(),
            isSafe: isGood || safety === 'yes',
          })
        }
      />
      <Button kind="quiet" title={texts.back} onPress={onBack} />
    </ScrollView>
  );
}

interface CheckItemProps {
  readonly label: string;
  readonly isBad: boolean;
  readonly onToggle: () => void;
}

function CheckItem({ label, isBad, onToggle }: CheckItemProps) {
  const colors = useColors();
  return (
    <Pressable
      accessibilityRole="checkbox"
      accessibilityState={{ checked: isBad }}
      accessibilityLabel={`${label}: ${texts.inspection.notOk}`}
      onPress={onToggle}
      style={{
        minHeight: 50,
        flexDirection: 'row',
        alignItems: 'center',
        gap: 12,
        paddingHorizontal: 14,
        paddingVertical: 8,
        borderRadius: 12,
        borderWidth: isBad ? 2 : 1,
        borderColor: isBad ? colors.danger : colors.line,
        backgroundColor: isBad ? colors.dangerSoft : colors.surface,
      }}
    >
      <Label strong={isBad} style={{ flex: 1 }}>
        {label}
      </Label>
      {isBad && (
        <Label size="small" strong tone="danger">
          {texts.inspection.notOk}
        </Label>
      )}
    </Pressable>
  );
}
