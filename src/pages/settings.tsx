import { AppLayout } from '@/components/layout/AppLayout';
import { SettingsView } from '@/components/settings/SettingsView';

export default function SettingsPage() {
  return (
    <AppLayout title="Settings | TaskFlow" activeView="settings">
      <SettingsView />
    </AppLayout>
  );
}
