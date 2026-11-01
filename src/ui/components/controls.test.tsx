import { screen, userEvent } from '@testing-library/react-native';
import { useState } from 'react';

import { renderWithTheme } from '../testing/render';
import { CheckRow } from './CheckRow';
import { NavRow } from './NavRow';
import { PreviewRow } from './PreviewRow';
import { SegmentedControl } from './SegmentedControl';

describe('SegmentedControl', () => {
  function Harness({ onChange }: { onChange: (v: number) => void }) {
    const [value, setValue] = useState(2);
    return (
      <SegmentedControl
        accessibilityLabel="Prévenir"
        value={value}
        onChange={(v) => {
          setValue(v);
          onChange(v);
        }}
        options={[
          { value: 1, label: '1', accessibilityLabel: '1 arrêt avant' },
          { value: 2, label: '2', accessibilityLabel: '2 arrêts avant' },
          { value: 3, label: '3', accessibilityLabel: '3 arrêts avant', disabled: true },
        ]}
      />
    );
  }

  it('exposes radios with checked state and a visible check mark', async () => {
    await renderWithTheme(<Harness onChange={jest.fn()} />);
    expect(screen.getByRole('radio', { name: '2 arrêts avant' })).toBeChecked();
    expect(screen.getByRole('radio', { name: '1 arrêt avant' })).not.toBeChecked();
    expect(screen.getByText('✓ 2')).toBeOnTheScreen();
    expect(screen.getByRole('radio', { name: '1 arrêt avant' })).toHaveStyle({ minHeight: 56 });
  });

  it('changes value on press and ignores disabled options', async () => {
    const onChange = jest.fn();
    await renderWithTheme(<Harness onChange={onChange} />);
    const user = userEvent.setup();
    await user.press(screen.getByRole('radio', { name: '1 arrêt avant' }));
    expect(onChange).toHaveBeenCalledWith(1);
    expect(screen.getByRole('radio', { name: '1 arrêt avant' })).toBeChecked();
    const disabled = screen.getByRole('radio', { name: '3 arrêts avant' });
    expect(disabled).toBeDisabled();
    await user.press(disabled);
    expect(onChange).toHaveBeenCalledTimes(1);
  });
});

describe('PreviewRow', () => {
  it('separates selection from the 48 pt preview button', async () => {
    const onSelect = jest.fn();
    const onPreview = jest.fn();
    await renderWithTheme(
      <PreviewRow
        label="Crescendo"
        selected={false}
        onSelect={onSelect}
        onPreview={onPreview}
        previewAccessibilityLabel="Essayer Crescendo"
      />,
    );
    const user = userEvent.setup();
    const preview = screen.getByRole('button', { name: 'Essayer Crescendo' });
    expect(preview).toHaveStyle({ width: 48, height: 48 });
    await user.press(preview);
    expect(onPreview).toHaveBeenCalledTimes(1);
    expect(onSelect).not.toHaveBeenCalled();
    await user.press(screen.getByRole('radio', { name: 'Crescendo' }));
    expect(onSelect).toHaveBeenCalledTimes(1);
  });

  it('turns into a stop button while previewing', async () => {
    await renderWithTheme(
      <PreviewRow
        label="Carillon doux"
        selected
        onSelect={jest.fn()}
        onPreview={jest.fn()}
        previewing
      />,
    );
    expect(screen.getByRole('radio', { name: 'Carillon doux' })).toBeChecked();
    expect(screen.getByRole('button', { name: "Arrêter l'aperçu" })).toBeOnTheScreen();
    expect(screen.getByText('■')).toBeOnTheScreen();
  });

  it('can be a plain choice row', async () => {
    await renderWithTheme(
      <PreviewRow
        label="Vibration"
        description="Silencieux"
        selected={false}
        onSelect={jest.fn()}
      />,
    );
    expect(screen.getByRole('radio', { name: 'Vibration. Silencieux' })).toBeOnTheScreen();
    expect(screen.queryByRole('button')).not.toBeOnTheScreen();
  });
});

describe('CheckRow', () => {
  it('toggles and reports its checked state', async () => {
    const onChange = jest.fn();
    await renderWithTheme(<CheckRow label="Enregistrer en favori" checked onChange={onChange} />);
    const box = screen.getByRole('checkbox', { name: 'Enregistrer en favori' });
    expect(box).toBeChecked();
    expect(box).toHaveStyle({ minHeight: 56 });
    await userEvent.setup().press(box);
    expect(onChange).toHaveBeenCalledWith(false);
  });
});

describe('NavRow', () => {
  it('reads label and current value together', async () => {
    const onPress = jest.fn();
    await renderWithTheme(
      <NavRow label="Alarme" value="vibration + écouteurs" onPress={onPress} />,
    );
    const row = screen.getByRole('button', { name: 'Alarme : vibration + écouteurs' });
    await userEvent.setup().press(row);
    expect(onPress).toHaveBeenCalled();
  });
});
