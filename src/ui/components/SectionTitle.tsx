import { Text } from './Text';

/** Intertitre de section (« Mes trajets », « Récentes »), annoncé comme en-tête. */
export function SectionTitle({ children }: { readonly children: string }) {
  return (
    <Text variant="headline" accessibilityRole="header" style={{ marginTop: 8 }}>
      {children}
    </Text>
  );
}
