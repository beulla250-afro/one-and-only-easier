import React, { useState } from 'react';
import { Bell, Camera, Check, Globe, Lock, Moon, Save, Sun, User } from 'lucide-react';
import { apiRequest } from '../lib/api';
import type { Language, UserProfile } from '../types';

interface ClientSettingsPanelProps {
  user: UserProfile;
  lang: Language;
  onChangeLang: (lang: Language) => void;
  onUserUpdated: (updated: UserProfile) => void;
}

export const ClientSettingsPanel: React.FC<ClientSettingsPanelProps> = ({
  user,
  lang,
  onChangeLang,
  onUserUpdated,
}) => {
  const [name, setName] = useState(user.name || '');
  const [email, setEmail] = useState(user.email || '');
  const [phone, setPhone] = useState(user.phone || '');
  const [preferredLanguage, setPreferredLanguage] = useState<Language>(user.preferred_language || lang);
  const [themePreference, setThemePreference] = useState<'light' | 'dark'>(user.theme_preference || 'light');
  const [notifyEmail, setNotifyEmail] = useState((user.notify_email ?? 1) === 1);
  const [notifySound, setNotifySound] = useState((user.notify_sound ?? 1) === 1);
  const [notifyJobUpdates, setNotifyJobUpdates] = useState((user.notify_job_updates ?? 1) === 1);

  const [savingProfile, setSavingProfile] = useState(false);
  const [uploadingAvatar, setUploadingAvatar] = useState(false);
  const [profileMsg, setProfileMsg] = useState<string | null>(null);
  const [profileErr, setProfileErr] = useState<string | null>(null);

  const [currentPassword, setCurrentPassword] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [savingPassword, setSavingPassword] = useState(false);
  const [passwordMsg, setPasswordMsg] = useState<string | null>(null);
  const [passwordErr, setPasswordErr] = useState<string | null>(null);

  const initials = (name || user.name || 'CL')
    .split(' ')
    .map((p) => p[0])
    .filter(Boolean)
    .slice(0, 2)
    .join('')
    .toUpperCase();

  const handleAvatarSelected = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    if (!['image/png', 'image/jpeg', 'image/webp'].includes(file.type)) {
      setProfileErr(lang === 'rw' ? 'Hitamo ifoto ya PNG, JPG cyangwa WebP.' : 'Please choose a PNG, JPG, or WebP image.');
      return;
    }
    if (file.size > 5 * 1024 * 1024) {
      setProfileErr(lang === 'rw' ? 'Ifoto ntigomba kurenza 5 MB.' : 'Profile photo must be 5 MB or smaller.');
      return;
    }
    setProfileErr(null);
    setProfileMsg(null);
    setUploadingAvatar(true);

    try {
      const dataUrl = await new Promise<string>((resolve, reject) => {
        const reader = new FileReader();
        reader.onload = () => resolve(String(reader.result || ''));
        reader.onerror = () => reject(new Error('Failed to read image file.'));
        reader.readAsDataURL(file);
      });
      const res = await apiRequest<{ user: UserProfile; avatarUrl: string }>('/api/account/avatar', {
        method: 'POST',
        body: JSON.stringify({ mimeType: file.type, dataBase64: dataUrl, dataUrl }),
      });
      onUserUpdated(res.user);
      setProfileMsg(lang === 'rw' ? 'Ifoto yawe yahinduwe neza.' : 'Profile picture updated.');
    } catch (err) {
      setProfileErr(err instanceof Error ? err.message : 'Failed to upload avatar.');
    } finally {
      setUploadingAvatar(false);
    }
  };

  const handleSaveProfile = async (e: React.FormEvent) => {
    e.preventDefault();
    setProfileErr(null);
    setProfileMsg(null);
    setSavingProfile(true);
    try {
      const res = await apiRequest<{ user: UserProfile }>('/api/account/profile', {
        method: 'PATCH',
        body: JSON.stringify({
          name: name.trim(),
          email: email.trim(),
          phone: phone.trim(),
          preferredLanguage,
          themePreference,
          notifyEmail,
          notifySound,
          notifyJobUpdates,
        }),
      });
      onChangeLang(preferredLanguage);
      onUserUpdated(res.user);
      setProfileMsg(
        lang === 'rw' ? 'Amakuru ya konti yawe yabitswe neza.' : 'Account settings saved and applied across your portal.'
      );
    } catch (err) {
      setProfileErr(err instanceof Error ? err.message : 'Failed to update profile.');
    } finally {
      setSavingProfile(false);
    }
  };

  const handlePasswordChange = async (e: React.FormEvent) => {
    e.preventDefault();
    setPasswordErr(null);
    setPasswordMsg(null);
    if (newPassword.length < 6) {
      setPasswordErr(lang === 'rw' ? 'Ijambo ry’ibanga rigomba nibura inyuguti 6.' : 'New password must be at least 6 characters.');
      return;
    }
    if (newPassword !== confirmPassword) {
      setPasswordErr(lang === 'rw' ? 'Amagambo y’ibanga ntabwo ahura.' : 'New passwords do not match.');
      return;
    }
    setSavingPassword(true);
    try {
      const res = await apiRequest<{ message: string }>('/api/account/password', {
        method: 'POST',
        body: JSON.stringify({ currentPassword, newPassword }),
      });
      setCurrentPassword('');
      setNewPassword('');
      setConfirmPassword('');
      setPasswordMsg(res.message || 'Password updated successfully.');
    } catch (err) {
      setPasswordErr(err instanceof Error ? err.message : 'Could not update password.');
    } finally {
      setSavingPassword(false);
    }
  };

  return (
    <div className="space-y-6">
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
        {/* Profile Information & Preferences */}
        <form
          onSubmit={handleSaveProfile}
          className="rounded-2xl border border-stone-200 bg-white p-6 shadow-sm lg:col-span-7 space-y-5"
        >
          <div className="flex flex-wrap items-center justify-between gap-4 border-b border-stone-100 pb-4">
            <div>
              <h2 className="font-display text-lg font-semibold text-[#111315] flex items-center gap-2">
                <User className="h-4 w-4 text-[#0E5D2D]" />
                {lang === 'rw' ? 'Umwirondoro wa Konti' : 'Personal Profile & Preferences'}
              </h2>
              <p className="mt-0.5 text-xs text-stone-500">
                {lang === 'rw'
                  ? 'Hindura izina, telefoni, imeyili, ururimi n’imigaragarire y’ikiganiro.'
                  : 'Update your photo, contact info, language, and chat notification settings.'}
              </p>
            </div>
          </div>

          {profileErr && (
            <div className="rounded-xl border border-red-200 bg-red-50 px-3.5 py-2.5 text-xs text-red-700">
              {profileErr}
            </div>
          )}
          {profileMsg && (
            <div className="flex items-center gap-2 rounded-xl border border-emerald-200 bg-emerald-50 px-3.5 py-2.5 text-xs text-emerald-800">
              <Check className="h-4 w-4 shrink-0" />
              {profileMsg}
            </div>
          )}

          {/* Avatar Upload */}
          <div className="flex flex-wrap items-center gap-4">
            <div className="relative h-16 w-16 overflow-hidden rounded-full border border-stone-200 bg-emerald-50 flex items-center justify-center text-base font-bold text-[#0E5D2D] shrink-0">
              {user.avatar_url ? (
                <img src={user.avatar_url} alt={user.name} className="h-full w-full object-cover" />
              ) : (
                initials
              )}
            </div>
            <div>
              <label className="inline-flex min-h-[38px] items-center gap-2 rounded-xl border border-stone-300 bg-white px-3.5 py-1.5 text-xs font-medium text-[#111315] hover:bg-stone-50 cursor-pointer">
                <Camera className="h-3.5 w-3.5 text-[#0E5D2D]" />
                {uploadingAvatar
                  ? lang === 'rw'
                    ? 'Birimo koherezwa...'
                    : 'Uploading...'
                  : lang === 'rw'
                  ? 'Hindura Ifoto'
                  : 'Upload / Change Photo'}
                <input
                  type="file"
                  accept="image/png,image/jpeg,image/webp"
                  className="hidden"
                  onChange={handleAvatarSelected}
                  disabled={uploadingAvatar}
                />
              </label>
              <p className="mt-1 text-[11px] text-stone-500">PNG, JPG, or WebP up to 5 MB.</p>
            </div>
          </div>

          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <div>
              <label className="block text-xs font-medium text-stone-700">
                {lang === 'rw' ? 'Amazina yuzuye' : 'Full Name'}
              </label>
              <input
                type="text"
                required
                value={name}
                onChange={(e) => setName(e.target.value)}
                className="mt-1 w-full rounded-xl border border-stone-300 px-3 py-2 text-sm text-[#111315] focus:border-[#0E5D2D] focus:outline-none"
              />
            </div>

            <div>
              <label className="block text-xs font-medium text-stone-700">
                {lang === 'rw' ? 'Nimero ya Telefoni' : 'Phone Number'}
              </label>
              <input
                type="tel"
                value={phone}
                onChange={(e) => setPhone(e.target.value)}
                placeholder="+250 78..."
                className="mt-1 w-full rounded-xl border border-stone-300 px-3 py-2 text-sm text-[#111315] focus:border-[#0E5D2D] focus:outline-none"
              />
            </div>
          </div>

          <div>
            <label className="block text-xs font-medium text-stone-700">
              {lang === 'rw' ? 'Aderesi ya Email' : 'Email Address'}
            </label>
            <input
              type="email"
              required
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              className="mt-1 w-full rounded-xl border border-stone-300 px-3 py-2 text-sm text-[#111315] focus:border-[#0E5D2D] focus:outline-none"
            />
          </div>

          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <div>
              <label className="flex items-center gap-1.5 text-xs font-medium text-stone-700">
                <Globe className="h-3.5 w-3.5 text-[#0E5D2D]" />
                {lang === 'rw' ? 'Ururimi rwo gukoresha' : 'Preferred Language'}
              </label>
              <select
                value={preferredLanguage}
                onChange={(e) => setPreferredLanguage(e.target.value === 'rw' ? 'rw' : 'en')}
                className="mt-1 w-full rounded-xl border border-stone-300 bg-white px-3 py-2 text-sm text-[#111315] focus:border-[#0E5D2D] focus:outline-none"
              >
                <option value="en">English</option>
                <option value="rw">Kinyarwanda</option>
              </select>
            </div>

            <div>
              <label className="block text-xs font-medium text-stone-700">
                {lang === 'rw' ? 'Imigaragarire y’Ikiganiro' : 'Chat Theme Mode'}
              </label>
              <div className="mt-1 grid grid-cols-2 gap-1.5 rounded-xl border border-stone-200 bg-stone-50 p-1">
                <button
                  type="button"
                  onClick={() => setThemePreference('light')}
                  className={`inline-flex items-center justify-center gap-1.5 rounded-lg py-1.5 text-xs font-medium cursor-pointer ${
                    themePreference === 'light'
                      ? 'bg-white text-[#111315] shadow-sm'
                      : 'text-stone-600 hover:text-[#111315]'
                  }`}
                >
                  <Sun className="h-3.5 w-3.5" /> Light
                </button>
                <button
                  type="button"
                  onClick={() => setThemePreference('dark')}
                  className={`inline-flex items-center justify-center gap-1.5 rounded-lg py-1.5 text-xs font-medium cursor-pointer ${
                    themePreference === 'dark'
                      ? 'bg-[#12151C] text-white shadow-sm'
                      : 'text-stone-600 hover:text-[#111315]'
                  }`}
                >
                  <Moon className="h-3.5 w-3.5" /> Dark
                </button>
              </div>
            </div>
          </div>

          <div className="rounded-xl border border-stone-200 bg-stone-50/70 p-4 space-y-2.5">
            <h3 className="text-xs font-semibold text-[#111315] flex items-center gap-1.5">
              <Bell className="h-3.5 w-3.5 text-[#0E5D2D]" />
              {lang === 'rw' ? 'Amahitamo y’Imenyesha' : 'Notification Preferences'}
            </h3>
            <label className="flex items-center gap-2.5 text-xs text-stone-700 cursor-pointer">
              <input
                type="checkbox"
                checked={notifyEmail}
                onChange={(e) => setNotifyEmail(e.target.checked)}
              />
              {lang === 'rw'
                ? 'Ohereza amamenyesha ku busabe bwo kuri email'
                : 'Email alerts for order updates & invoice receipts'}
            </label>
            <label className="flex items-center gap-2.5 text-xs text-stone-700 cursor-pointer">
              <input
                type="checkbox"
                checked={notifySound}
                onChange={(e) => setNotifySound(e.target.checked)}
              />
              {lang === 'rw'
                ? 'Ijwi rito igihe haje ubutumwa bushya'
                : 'Play subtle chime on incoming reception messages'}
            </label>
            <label className="flex items-center gap-2.5 text-xs text-stone-700 cursor-pointer">
              <input
                type="checkbox"
                checked={notifyJobUpdates}
                onChange={(e) => setNotifyJobUpdates(e.target.checked)}
              />
              {lang === 'rw'
                ? 'Menyesha igihe ifishi y’akazi ihindutse (byacapwe / birahari)'
                : 'Notify when job status moves to Proofing, Finished, or Ready'}
            </label>
          </div>

          <div className="flex justify-end pt-1">
            <button
              type="submit"
              disabled={savingProfile}
              className="inline-flex min-h-[42px] items-center gap-2 rounded-xl bg-[#0E5D2D] px-5 py-2 text-xs font-semibold text-white hover:bg-[#094722] transition-colors cursor-pointer disabled:opacity-50"
            >
              <Save className="h-4 w-4" />
              {savingProfile
                ? lang === 'rw'
                  ? 'Birimo kubikwa...'
                  : 'Saving...'
                : lang === 'rw'
                ? 'Bika Impinduka'
                : 'Save Account Settings'}
            </button>
          </div>
        </form>

        {/* Security & Password Change */}
        <div className="space-y-6 lg:col-span-5">
          <form
            onSubmit={handlePasswordChange}
            className="rounded-2xl border border-stone-200 bg-white p-6 shadow-sm space-y-4"
          >
            <div className="border-b border-stone-100 pb-3">
              <h2 className="font-display text-lg font-semibold text-[#111315] flex items-center gap-2">
                <Lock className="h-4 w-4 text-[#0E5D2D]" />
                {lang === 'rw' ? 'Umutekano & Ijambo ry’Ibanga' : 'Security & Password'}
              </h2>
              <p className="mt-0.5 text-xs text-stone-500">
                {lang === 'rw'
                  ? 'Hindura ijambo ry’ibanga kugira ngo urinde konti yawe.'
                  : 'Keep your client portal secure with a strong password.'}
              </p>
            </div>

            {passwordErr && (
              <div className="rounded-xl border border-red-200 bg-red-50 px-3.5 py-2 text-xs text-red-700">
                {passwordErr}
              </div>
            )}
            {passwordMsg && (
              <div className="flex items-center gap-2 rounded-xl border border-emerald-200 bg-emerald-50 px-3.5 py-2 text-xs text-emerald-800">
                <Check className="h-4 w-4 shrink-0" />
                {passwordMsg}
              </div>
            )}

            <div>
              <label className="block text-xs font-medium text-stone-700">
                {lang === 'rw' ? 'Ijambo ry’ibanga risanzwe' : 'Current Password'}
              </label>
              <input
                type="password"
                value={currentPassword}
                onChange={(e) => setCurrentPassword(e.target.value)}
                placeholder="Leave blank if created via Google/Quick Access"
                className="mt-1 w-full rounded-xl border border-stone-300 px-3 py-2 text-sm text-[#111315] focus:border-[#0E5D2D] focus:outline-none"
              />
            </div>

            <div>
              <label className="block text-xs font-medium text-stone-700">
                {lang === 'rw' ? 'Ijambo ry’ibanga rishya' : 'New Password (min 6 chars)'}
              </label>
              <input
                type="password"
                required
                minLength={6}
                value={newPassword}
                onChange={(e) => setNewPassword(e.target.value)}
                className="mt-1 w-full rounded-xl border border-stone-300 px-3 py-2 text-sm text-[#111315] focus:border-[#0E5D2D] focus:outline-none"
              />
            </div>

            <div>
              <label className="block text-xs font-medium text-stone-700">
                {lang === 'rw' ? 'Emeza ijambo ry’ibanga rishya' : 'Confirm New Password'}
              </label>
              <input
                type="password"
                required
                minLength={6}
                value={confirmPassword}
                onChange={(e) => setConfirmPassword(e.target.value)}
                className="mt-1 w-full rounded-xl border border-stone-300 px-3 py-2 text-sm text-[#111315] focus:border-[#0E5D2D] focus:outline-none"
              />
            </div>

            <button
              type="submit"
              disabled={savingPassword}
              className="w-full min-h-[42px] rounded-xl bg-[#111315] py-2 text-xs font-semibold text-white hover:bg-stone-800 transition-colors cursor-pointer disabled:opacity-50"
            >
              {savingPassword
                ? lang === 'rw'
                  ? 'Birimo guhindurwa...'
                  : 'Updating...'
                : lang === 'rw'
                ? 'Hindura Ijambo ry’Ibanga'
                : 'Update Password'}
            </button>
          </form>

          <div className="rounded-2xl border border-stone-200 bg-white p-5 text-xs text-stone-600 space-y-1.5">
            <p className="font-semibold text-[#111315]">
              {lang === 'rw' ? 'Uburenganzira n’Ibanga' : 'Privacy & Chat Security'}
            </p>
            <p>
              {lang === 'rw'
                ? 'Ibiganiro byawe bigira ibanga hagati yawe na Reception hamwe n’ubuyobozi. Dosiye n’amafoto yawe bibikwa mu mutekano.'
                : 'Your conversations, payment screenshots, and delivery links are private between your account and ONE AND ONLY DESIGNERS GROUP LTD reception.'}
            </p>
            <p className="pt-1 font-mono text-[11px] text-stone-400">
              Account ID: {user.id} · Auth: {user.auth_provider || 'email'}
            </p>
          </div>
        </div>
      </div>
    </div>
  );
};
