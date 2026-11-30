import { color } from '../ui/tokens';

export const header = (title: string) => ({
  headerShown: true,
  title,
  headerBackButtonDisplayMode: 'minimal' as const,
  headerShadowVisible: false,
  headerStyle: { backgroundColor: color.bg },
  headerTintColor: color.label,
});
