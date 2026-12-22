'use client';

import { IconLoader2, IconPhotoUp } from '@tabler/icons-react';
import { useRef, useState, useTransition } from 'react';

import { ContainerSection } from '@/app/(app)/_components/ContainerSection';
import { updateProfile } from '@/features/profile/updateProfile';
import { formatDisplayName, MAX_DISPLAY_NAME_LENGTH, normalizeDisplayName } from '@/features/user/displayName';
import type { UserDocument } from '@/features/user/firebase/schema';
import { UserAvatar } from '@/shared/components/elements/UserAvatar';
import { Button } from '@/shared/components/ui/button';
import { Input } from '@/shared/components/ui/input';
import { Label } from '@/shared/components/ui/label';
import { toast } from '@/shared/components/ui/use-toast';
import { getFirebaseAuth } from '@/shared/lib/firebase/auth';
import { getFirebaseFirestore } from '@/shared/lib/firebase/firestore';
import {
  AvatarPreparationError,
  deletePreviousAvatar,
  uploadAvatarFromFileToStorage,
} from '@/shared/lib/firebase/storage/avatars';
import { getFirebaseStorage } from '@/shared/lib/firebase/storage/client';
import { sendGoogleAnalyticsEvent } from '@/shared/lib/googleAnalytics';
import { captureClientException } from '@/shared/lib/sentryClient';
import { useDropzone } from '@/shared/lib/useDropzone';

const avatarErrors = {
  UNSUPPORTED_FILE_TYPE: '対応していない画像形式です。JPEG / PNG / WebP の画像を選択してください。',
  INVALID_IMAGE: '画像の読み込みに失敗しました。別の画像をお試しください。',
  FILE_TOO_LARGE_AFTER_COMPRESSION: '画像の最適化後も1MiBを超えています。別の画像を選択してください。',
};

type NameSave = { status: 'saved'; name: string; source: UserDocument } | { status: 'failed'; name: string };

export const ProfileSettingsSection = ({ me, email }: { me: UserDocument; email: string }) => {
  const storage = getFirebaseStorage();
  // 画面を離れても保存は完了させ、元のフォームと本人が有効な間だけ通知する。
  const form = useRef<HTMLFormElement>(null);
  const isCurrentUser = () => getFirebaseAuth().currentUser?.uid === me.id;
  const [draft, setDraft] = useState<string | null>(null);
  const [save, setSave] = useState<NameSave | null>(null);
  const [saving, startSave] = useTransition();
  const [uploading, startUpload] = useTransition();
  const busy = saving || uploading;
  // 保存応答より購読の更新が遅い場合も、反映されるまでは確定した名前を表示する。
  const savedName = save?.status === 'saved' && save.source === me ? save.name : formatDisplayName(me.name);
  if (draft === savedName && !saving) setDraft(null);
  const displayName = draft ?? savedName;
  const normalized = normalizeDisplayName(displayName);
  const invalid = draft !== null && normalized === null;
  const finishUpdate = (field: 'avatar' | 'name', onVisible?: () => void) => {
    if (!isCurrentUser()) return;
    sendGoogleAnalyticsEvent('update_profile', { field });
    if (form.current) onVisible?.();
  };

  const uploadAvatar = async (file: File) => {
    try {
      const avatarUrl = await uploadAvatarFromFileToStorage(storage, me.id, file);
      const previousAvatarUrl = await updateProfile(getFirebaseFirestore(), me.id, { avatarUrl });
      // 解析の作成者情報まで更新できた後だけ旧画像を片付ける。削除の失敗は保存結果に影響させない。
      await deletePreviousAvatar(storage, me.id, previousAvatarUrl).catch(captureClientException);
      finishUpdate('avatar');
    } catch (err) {
      if (!form.current || !isCurrentUser()) return;
      const inputError = err instanceof AvatarPreparationError;
      if (inputError) sendGoogleAnalyticsEvent('update_profile_error', { field: 'avatar', reason: err.code });
      else captureClientException(err);
      toast({
        title: 'アバターのアップロードに失敗しました',
        description: inputError ? avatarErrors[err.code] : '時間をおいて再度お試しください。',
        variant: 'destructive',
      });
    }
  };
  const { containerProps, inputProps, isDraggedOver } = useDropzone<HTMLDivElement>(([file]) => {
    if (!file || busy) return;
    startUpload(() => uploadAvatar(file));
  });

  const canSave =
    normalized !== null &&
    !busy &&
    (normalized !== savedName || (save?.status === 'failed' && normalized === save.name));
  const saveName = async (name: string) => {
    try {
      await updateProfile(getFirebaseFirestore(), me.id, { name });
      finishUpdate('name', () => {
        setSave({ status: 'saved', name, source: me });
        setDraft((current) => (current === displayName ? null : current));
        toast({
          title: '保存しました',
          description: '表示名が更新されました',
        });
      });
    } catch (err) {
      if (!form.current || !isCurrentUser()) return;
      // 複数バッチで一部だけ成功した場合は、保存済みと同じ名前でも再試行できる。
      setSave({ status: 'failed', name });
      console.error('Failed to save profile', err);
      captureClientException(err);
      toast({
        title: 'エラーが発生しました',
        description: '表示名の更新に失敗しました',
        variant: 'destructive',
      });
    }
  };

  return (
    <ContainerSection aria-label="アカウント情報" className="@container">
      <div className="grid grid-cols-1 gap-6 @xl:grid-cols-[auto_minmax(0,1fr)]">
        <div className="flex items-center justify-center @xl:px-6">
          <input
            id="avatar-upload"
            accept="image/jpeg,image/png,image/webp"
            aria-label="アバター画像"
            disabled={busy}
            className="peer sr-only"
            {...inputProps}
          />
          <div
            className="rounded-full relative peer-focus-visible:ring-2 peer-focus-visible:ring-slate-500"
            {...containerProps}
          >
            <UserAvatar avatarUrl={me.avatarUrl} size={128} />
            {uploading ? (
              <div className="absolute inset-0 rounded-full bg-black/50 grid place-content-center text-white">
                <IconLoader2 className="size-6 animate-spin" />
              </div>
            ) : (
              <label
                htmlFor="avatar-upload"
                data-dragging={isDraggedOver}
                className="absolute text-xs text-center inset-0 rounded-full bg-slate-950/50 grid place-content-center text-white cursor-pointer opacity-0 transition-opacity hover:opacity-100 data-[dragging=true]:opacity-100"
                aria-label="アバター画像を変更"
              >
                <IconPhotoUp className="size-6" />
              </label>
            )}
          </div>
        </div>

        <form
          ref={form}
          className="space-y-8"
          action={() => {
            if (canSave) startSave(() => saveName(normalized));
          }}
        >
          <div className="space-y-4">
            <div className="space-y-2">
              <Label htmlFor="displayName">表示名</Label>
              <Input
                id="displayName"
                autoComplete="nickname"
                value={displayName}
                onChange={(e) => setDraft(e.target.value)}
                aria-invalid={invalid}
                aria-describedby={invalid ? 'displayName-error' : undefined}
              />
              {invalid && (
                <p id="displayName-error" role="alert" className="text-sm text-red-600">
                  1〜{MAX_DISPLAY_NAME_LENGTH}文字で入力してください
                </p>
              )}
            </div>

            <div className="space-y-2">
              <Label htmlFor="email">メールアドレス</Label>
              <Input id="email" value={email} readOnly className="bg-slate-50 text-slate-600" />
            </div>
          </div>

          <div className="flex justify-end">
            <Button type="submit" disabled={!canSave}>
              {saving ? (
                <>
                  <IconLoader2 className="size-4 animate-spin" />
                  <span>保存中</span>
                </>
              ) : (
                <>保存する</>
              )}
            </Button>
          </div>
        </form>
      </div>
    </ContainerSection>
  );
};
