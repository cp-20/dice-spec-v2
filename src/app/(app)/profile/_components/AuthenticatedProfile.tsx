'use client';

import type { UserDocument } from '@/features/user/firebase/schema';

import { PlanManagementSection } from './PlanManagementSection';
import { ProfileSettingsSection } from './ProfileSettingsSection';

export const AuthenticatedProfile = ({ me, email }: { me: UserDocument; email: string }) => (
  <>
    <ProfileSettingsSection me={me} email={email} />
    <PlanManagementSection me={me} />
  </>
);
