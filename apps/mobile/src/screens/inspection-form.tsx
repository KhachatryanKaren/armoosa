import { inspectionItems, type InspectionItem, type InspectionPhase } from '@armoosa/domain';
import { useState } from 'react';
import { Pressable, ScrollView } from 'react-native';
import { useColors } from '../theme';
import { texts } from '../texts';
import { Button, Choice, Input, Label, Notice } from '../ui';
import type { InspectAction } from '../work/actions';

interface InspectionFormProps {
  readonly phase: InspectionPhase;
  readonly hasLift: boolean;
  readonly onBack: () => void;
  readonly onSave: (result: Pick<InspectAction, 'defects' | 'note' | 'isSafe'>) => void;
}

export function InspectionForm({ phase, hasLift, onBack, onSave }: InspectionFormProps) {
  const colors = useColors();
  const [defects, setDefects] = useState<readonly InspectionItem[]>([]);
  const [note, setNote] = useState('');
  const [safety, setSafety] = useState<'yes' | 'no' | null>(null);
  const isGood = defects.length === 0;

  const toggle = (item: InspectionItem) =>
    setDefects((all) =>
      all.includes(item) ? all.filter((other) => other !== item) : [...all, item],
    );

  return (
    <ScrollView
      keyboardShouldPersistTaps="handled"
      contentContainerStyle={{ padding: 16, gap: 12 }}
    >
      <Label size="title" strong accessibilityRole="header">
        {texts.inspection.title[phase]}
      </Label>
      <Label tone="muted">{texts.inspection.text}</Label>
      {inspectionItems(hasLift).map((item) => {
        const isBad = defects.includes(item);
        return (
          <Pressable
            key={item}
            accessibilityRole="checkbox"
            accessibilityState={{ checked: isBad }}
            accessibilityLabel={`${texts.inspection.items[item]}: ${texts.inspection.notOk}`}
            onPress={() => toggle(item)}
            style={{
              minHeight: 50,
              flexDirection: 'row',
              alignItems: 'center',
              gap: 12,
              paddingHorizontal: 14,
              borderRadius: 12,
              borderWidth: isBad ? 2 : 1,
              borderColor: isBad ? colors.danger : colors.line,
              backgroundColor: isBad ? colors.dangerSoft : colors.surface,
            }}
          >
            <Label strong={isBad} style={{ flex: 1 }}>
              {texts.inspection.items[item]}
            </Label>
            {isBad && (
              <Label size="small" strong tone="danger">
                {texts.inspection.notOk}
              </Label>
            )}
          </Pressable>
        );
      })}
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
            note: isGood ? null : note.trim(),
            isSafe: isGood || safety === 'yes',
          })
        }
      />
      <Button kind="quiet" title={texts.back} onPress={onBack} />
    </ScrollView>
  );
}
