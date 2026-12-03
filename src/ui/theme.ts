import { StyleSheet } from 'react-native';

export const palette = {
  forest: '#193e31', leaf: '#286748', parchment: '#f1f1e7', white: '#fffef7',
  ink: '#1c2c25', muted: '#4f6054', border: '#d2d9ca', ochre: '#803e19',
};
export const ui = StyleSheet.create({
  page: { flex: 1, backgroundColor: palette.parchment },
  content: { padding: 18, gap: 14, paddingBottom: 40 },
  header: { backgroundColor: palette.forest, paddingHorizontal: 18, paddingTop: 10, paddingBottom: 15, gap: 3 },
  brand: { color: palette.white, fontWeight: '800', fontSize: 28 },
  headerText: { color: '#d7e5d5', fontSize: 14 },
  title: { color: palette.ink, fontSize: 24, fontWeight: '800' },
  subtitle: { color: palette.ink, fontSize: 17, fontWeight: '700' },
  text: { color: palette.muted, fontSize: 15, lineHeight: 21 },
  bold: { color: palette.ink, fontSize: 15, fontWeight: '700' },
  label: { color: palette.ink, fontSize: 14, fontWeight: '700' },
  notice: { borderRadius: 10, padding: 10, color: palette.ochre, backgroundColor: '#ffeedc', fontSize: 15 },
  panel: { backgroundColor: palette.white, padding: 14, borderWidth: 1, borderColor: palette.border, borderRadius: 12, gap: 10 },
  row: { flexDirection: 'row', flexWrap: 'wrap', gap: 7 },
  stack: { gap: 6 },
  tabRow: { flexDirection: 'row', paddingHorizontal: 8, paddingVertical: 8, gap: 4, borderBottomWidth: 1, borderColor: palette.border },
  tab: { flex: 1, alignItems: 'center', justifyContent: 'center', minHeight: 44, borderRadius: 7 },
  pill: { borderWidth: 1, borderColor: palette.border, borderRadius: 20, paddingHorizontal: 12, minHeight: 44, justifyContent: 'center' },
  selected: { backgroundColor: palette.forest, borderColor: palette.forest },
  action: { backgroundColor: palette.leaf, minHeight: 48, alignItems: 'center', justifyContent: 'center', borderRadius: 8, paddingHorizontal: 8 },
  actionText: { color: palette.white, fontSize: 15, fontWeight: '700' },
  disabled: { opacity: 0.5 },
  input: { color: palette.ink, backgroundColor: palette.white, minHeight: 46, borderWidth: 1, borderRadius: 8, borderColor: palette.border, paddingHorizontal: 10, paddingVertical: 8, fontSize: 17 },
  separator: { paddingTop: 8, borderTopWidth: 1, borderColor: palette.border, gap: 5 },
});
