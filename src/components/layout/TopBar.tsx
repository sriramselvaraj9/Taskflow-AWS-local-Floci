import { Camera, ChevronDown, Loader2, LogOut, Mail, Menu, Shield, Upload, X } from 'lucide-react';
import { signOut, useSession } from 'next-auth/react';
import type React from 'react';
import { useEffect, useRef, useState } from 'react';
import { NotificationBell } from '@/components/layout/NotificationBell';
import { ConfirmModal } from '@/components/ui/ConfirmModal';
import { getUserInitials } from '@/lib/utils';

interface TopBarProps {
  breadcrumb?: { label: string; sub?: string };
  searchQuery?: string;
  onSearchChange?: (q: string) => void;
  activeView?: string;
  showSearch?: boolean;
  onMenuClick?: () => void;
}

export const TopBar: React.FC<TopBarProps> = ({ breadcrumb, onMenuClick }) => {
  const { data: session, update } = useSession();
  const [isProfileOpen, setIsProfileOpen] = useState(false);
  const [isLogoutConfirmOpen, setIsLogoutConfirmOpen] = useState(false);
  const [avatarUrl, setAvatarUrl] = useState<string | null>(null);
  const [isUploading, setIsUploading] = useState(false);
  const [uploadError, setUploadError] = useState<string | null>(null);
  const [uploadSuccess, setUploadSuccess] = useState(false);
  const profileRef = useRef<HTMLDivElement>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);

  // Sync avatar URL from session
  useEffect(() => {
    const sessionAvatar = (session?.user as any)?.avatarUrl;
    if (sessionAvatar) {
      setAvatarUrl(sessionAvatar);
    }
  }, [session]);

  // Close profile dropdown when clicking outside (prevent closing while actively uploading)
  useEffect(() => {
    const handleClickOutside = (event: MouseEvent) => {
      if (isUploading) return;
      if (profileRef.current && !profileRef.current.contains(event.target as Node)) {
        setIsProfileOpen(false);
      }
    };

    if (isProfileOpen) {
      document.addEventListener('mousedown', handleClickOutside);
    }
    return () => {
      document.removeEventListener('mousedown', handleClickOutside);
    };
  }, [isProfileOpen, isUploading]);

  const handleAvatarFileSelect = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;

    // Reset messages
    setUploadError(null);
    setUploadSuccess(false);

    // 1. Validate file type
    const allowedTypes = ['image/png', 'image/jpeg', 'image/jpg', 'image/webp'];
    if (!allowedTypes.includes(file.type)) {
      setUploadError('Invalid format. Please upload WebP, PNG, or JPEG.');
      return;
    }

    // 2. Validate maximum file size
    const maxBytes = Number(process.env.NEXT_PUBLIC_MAX_AVATAR_SIZE_BYTES) || 2097152;
    if (file.size > maxBytes) {
      const maxMb = Math.round(maxBytes / (1024 * 1024));
      setUploadError(`Image size exceeds ${maxMb}MB limit.`);
      return;
    }

    // 3. Local preview immediately
    const localPreviewUrl = URL.createObjectURL(file);
    setAvatarUrl(localPreviewUrl);
    setIsUploading(true);

    try {
      // 4. Request pre-signed S3 URL from backend
      const presignRes = await fetch('/api/users/avatar/upload-url', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ fileType: file.type, fileSize: file.size }),
      });

      if (!presignRes.ok) {
        const err = await presignRes.json().catch(() => ({}));
        throw new Error(err.message || 'Failed to request upload authorization');
      }

      const { uploadUrl, avatarUrl: finalS3Url } = await presignRes.json();

      // 5. Direct S3 Upload from Browser via PUT
      const uploadRes = await fetch(uploadUrl, {
        method: 'PUT',
        headers: { 'Content-Type': file.type },
        body: file,
      });

      if (!uploadRes.ok) {
        throw new Error('Direct upload to S3 failed. Please try again.');
      }

      // 6. Confirm with Backend to persist avatarUrl
      const confirmRes = await fetch('/api/users/avatar/confirm', {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ avatarUrl: finalS3Url }),
      });

      if (!confirmRes.ok) {
        const err = await confirmRes.json().catch(() => ({}));
        throw new Error(err.message || 'Failed to save avatar reference');
      }

      setAvatarUrl(finalS3Url);
      if (update) {
        await update({ avatarUrl: finalS3Url });
      }
      setUploadSuccess(true);
      setTimeout(() => setUploadSuccess(false), 3000);
    } catch (err: any) {
      setUploadError(err.message || 'Upload failed');
    } finally {
      setIsUploading(false);
      if (fileInputRef.current) fileInputRef.current.value = '';
    }
  };

  const handleSignOut = async () => {
    try {
      const accessToken = (session as any)?.accessToken;
      await fetch('/api/auth/logout', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          ...(accessToken ? { Authorization: `Bearer ${accessToken}` } : {}),
        },
        body: JSON.stringify({}),
      }).catch(() => {});
    } catch {
      // Ignore network errors on logout
    }
    await signOut({ redirect: false });
    window.location.href = '/auth/signin';
  };

  const userName = session?.user?.name || 'User';
  const userEmail = session?.user?.email || 'user@taskflow.dev';
  const userRole = session?.user?.role || 'MEMBER';

  return (
    <>
      <header className="h-14 sm:h-16 px-3 sm:px-5 md:px-6 bg-white border-b border-slate-200 flex items-center justify-between z-10 shrink-0 relative">
        {/* Left side: Hamburger on mobile + Breadcrumb */}
        <div className="flex items-center gap-2.5 sm:gap-3 min-w-0">
          <button
            type="button"
            onClick={onMenuClick}
            className="p-2 -ml-1.5 rounded-xl text-slate-600 hover:text-slate-900 hover:bg-slate-100 transition-colors md:hidden cursor-pointer"
            aria-label="Open navigation menu"
          >
            <Menu className="w-5 h-5" />
          </button>

          {breadcrumb && (
            <div className="flex items-center gap-1.5 text-xs font-semibold text-slate-500 truncate">
              <span className="text-slate-900 font-bold truncate">{breadcrumb.label}</span>
              {breadcrumb.sub && (
                <>
                  <span className="text-slate-300">/</span>
                  <span className="text-slate-500 font-medium truncate">{breadcrumb.sub}</span>
                </>
              )}
            </div>
          )}
        </div>

        {/* Right Controls: Notification Bell + Interactive User Profile & Role Badge */}
        <div className="flex items-center gap-2 sm:gap-3">
          <NotificationBell />

          <div className="relative" ref={profileRef}>
            <button
              type="button"
              onClick={() => setIsProfileOpen((prev) => !prev)}
              className="flex items-center gap-2 sm:gap-2.5 p-1.5 sm:px-2.5 sm:py-1.5 rounded-xl hover:bg-slate-100 transition-all cursor-pointer border border-transparent hover:border-slate-200 group text-left"
              title="View member details"
            >
              <div className="w-7 h-7 sm:w-8 sm:h-8 rounded-full bg-slate-900 group-hover:bg-indigo-600 text-white text-xs font-bold flex items-center justify-center shrink-0 shadow-sm select-none transition-colors overflow-hidden">
                {avatarUrl ? (
                  <img
                    src={avatarUrl}
                    alt={userName}
                    className="w-full h-full object-cover"
                    onError={() => setAvatarUrl(null)}
                  />
                ) : (
                  getUserInitials(userName)
                )}
              </div>
              <div className="hidden sm:flex flex-col">
                <span className="text-xs font-bold text-slate-900 leading-tight max-w-[120px] md:max-w-[160px] truncate">
                  {userName}
                </span>
                <div className="mt-0.5">
                  <span className="inline-flex items-center gap-1 text-[9px] font-bold text-slate-600 bg-slate-100 border border-slate-200 px-1.5 py-0.2 rounded-md uppercase tracking-wider">
                    <span className="w-1.5 h-1.5 rounded-full bg-emerald-500 animate-pulse" />
                    {userRole}
                  </span>
                </div>
              </div>
              <ChevronDown
                className={`w-3.5 h-3.5 text-slate-400 group-hover:text-slate-600 transition-transform duration-200 hidden sm:block ${
                  isProfileOpen ? 'rotate-180' : ''
                }`}
              />
            </button>

            {/* Hidden Avatar File Input */}
            <input
              ref={fileInputRef}
              type="file"
              accept="image/webp,image/png,image/jpeg"
              className="hidden"
              onChange={handleAvatarFileSelect}
            />

            {/* Member Details Popover Modal */}
            {isProfileOpen && (
              <div className="absolute right-0 mt-2 w-72 sm:w-80 bg-white rounded-2xl border border-slate-200 shadow-xl p-4 z-50 animate-scale-in">
                {/* Header with Avatar & Name */}
                <div className="flex items-start justify-between pb-3 border-b border-slate-100">
                  <div className="flex items-center gap-3">
                    <div className="relative group/avatar">
                      <div className="w-12 h-12 rounded-full bg-indigo-600 text-white text-sm font-bold flex items-center justify-center shadow-md overflow-hidden">
                        {avatarUrl ? (
                          <img
                            src={avatarUrl}
                            alt={userName}
                            className="w-full h-full object-cover"
                            onError={() => setAvatarUrl(null)}
                          />
                        ) : (
                          getUserInitials(userName)
                        )}
                      </div>
                      <button
                        type="button"
                        onClick={() => fileInputRef.current?.click()}
                        disabled={isUploading}
                        title="Upload profile picture (WebP/PNG/JPEG, max 2MB)"
                        className="absolute inset-0 bg-slate-950/60 rounded-full flex items-center justify-center text-white opacity-0 group-hover/avatar:opacity-100 transition-opacity cursor-pointer"
                      >
                        {isUploading ? (
                          <Loader2 className="w-4 h-4 animate-spin text-white" />
                        ) : (
                          <Camera className="w-4 h-4 text-white" />
                        )}
                      </button>
                    </div>
                    <div className="min-w-0">
                      <h4 className="text-sm font-bold text-slate-900 truncate">{userName}</h4>
                      <p className="text-xs text-slate-500 truncate flex items-center gap-1 mt-0.5">
                        <Mail className="w-3 h-3 text-slate-400 shrink-0" />
                        <span className="truncate">{userEmail}</span>
                      </p>
                      <button
                        type="button"
                        onClick={() => fileInputRef.current?.click()}
                        disabled={isUploading}
                        className="mt-1 text-[11px] font-semibold text-indigo-600 hover:text-indigo-700 flex items-center gap-1 cursor-pointer"
                      >
                        <Upload className="w-3 h-3" />
                        <span>{isUploading ? 'Uploading to S3...' : 'Change avatar'}</span>
                      </button>
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() => setIsProfileOpen(false)}
                    className="p-1 rounded-lg text-slate-400 hover:text-slate-600 hover:bg-slate-100 transition-colors"
                  >
                    <X className="w-4 h-4" />
                  </button>
                </div>

                {/* Status messages for Avatar upload */}
                {uploadError && (
                  <div className="mt-2.5 p-2 rounded-xl bg-rose-50 border border-rose-200 text-rose-700 text-xs">
                    {uploadError}
                  </div>
                )}
                {uploadSuccess && (
                  <div className="mt-2.5 p-2 rounded-xl bg-emerald-50 border border-emerald-200 text-emerald-700 text-xs font-medium">
                    Avatar successfully updated!
                  </div>
                )}

                {/* Member Details Info List */}
                <div className="py-3 space-y-2.5 text-xs">
                  <div className="flex items-center justify-between p-2 rounded-xl bg-slate-50 border border-slate-100">
                    <span className="text-slate-500 font-medium flex items-center gap-1.5">
                      <Shield className="w-3.5 h-3.5 text-indigo-500" />
                      Role
                    </span>
                    <span className="inline-flex items-center gap-1 font-bold text-[10px] px-2 py-0.5 rounded-md bg-white border border-slate-200 text-slate-800 uppercase tracking-wider shadow-xs">
                      <span className="w-1.5 h-1.5 rounded-full bg-emerald-500" />
                      {userRole}
                    </span>
                  </div>
                </div>

                {/* Footer: Logout Action */}
                <div className="pt-2 border-t border-slate-100">
                  <button
                    type="button"
                    onClick={() => {
                      setIsProfileOpen(false);
                      setIsLogoutConfirmOpen(true);
                    }}
                    className="w-full flex items-center justify-center gap-2 py-2 px-3 rounded-xl text-xs font-semibold text-rose-600 hover:bg-rose-50 border border-rose-100 hover:border-rose-200 transition-colors cursor-pointer"
                  >
                    <LogOut className="w-3.5 h-3.5" />
                    <span>Logout</span>
                  </button>
                </div>
              </div>
            )}
          </div>
        </div>
      </header>

      {/* Logout Confirmation Modal */}
      <ConfirmModal
        isOpen={isLogoutConfirmOpen}
        title="Confirm Logout"
        description="Are you sure you want to log out of your TaskFlow workspace session?"
        confirmText="Log Out"
        cancelText="Cancel"
        onConfirm={handleSignOut}
        onClose={() => setIsLogoutConfirmOpen(false)}
      />
    </>
  );
};
