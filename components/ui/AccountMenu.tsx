import { Fragment, type ReactNode } from 'react';
import { useRouter } from 'next/router';
import Cookies from 'js-cookie';
import { Menu, Transition } from '@headlessui/react';
import { clearSessionCaches } from '@/lib/cache';
import { cx } from '@/components/ui/primitives/cx';

interface AccountMenuProps {
  organizationName: string | null;
  userEmail: string | null;
  /** Collapsed desktop rail: show only the avatar. */
  iconOnly: boolean;
  /** Settings or Intelligence is the open tab, so the trigger reads as active. */
  active: boolean;
  canOpenIntelligence: boolean;
  onOpenSettings: () => void;
  onOpenIntelligence: () => void;
  onSwitchOrganization: () => void;
}

const itemClass = (focus: boolean, danger = false) =>
  cx(
    'flex w-full items-center gap-2.5 px-3 py-2 text-left text-sm',
    danger
      ? focus
        ? 'bg-red-50 text-red-700 dark:bg-red-500/10 dark:text-red-300'
        : 'text-red-600 dark:text-red-400'
      : focus
        ? 'bg-primary-50 text-primary-700 dark:bg-primary-500/10 dark:text-primary-300'
        : 'text-gray-700 dark:text-gray-200'
  );

function ItemIcon({ d }: { d: string }) {
  return (
    <svg className="h-4 w-4 flex-shrink-0" fill="none" stroke="currentColor" viewBox="0 0 24 24" aria-hidden>
      <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d={d} />
    </svg>
  );
}

const ICONS = {
  settings:
    'M10.325 4.317c.426-1.756 2.924-1.756 3.35 0a1.724 1.724 0 002.573 1.066c1.543-.94 3.31.826 2.37 2.37a1.724 1.724 0 001.065 2.572c1.756.426 1.756 2.924 0 3.35a1.724 1.724 0 00-1.066 2.573c.94 1.543-.826 3.31-2.37 2.37a1.724 1.724 0 00-2.572 1.065c-.426 1.756-2.924 1.756-3.35 0a1.724 1.724 0 00-2.573-1.066c-1.543.94-3.31-.826-2.37-2.37a1.724 1.724 0 00-1.065-2.572c-1.756-.426-1.756-2.924 0-3.35a1.724 1.724 0 001.066-2.573c-.94-1.543.826-3.31 2.37-2.37.996.608 2.296.07 2.572-1.065zM15 12a3 3 0 11-6 0 3 3 0 016 0z',
  intelligence:
    'M9.663 17h4.673M12 3v1m6.364 1.636l-.707.707M21 12h-1M4 12H3m3.343-5.657l-.707-.707m2.828 9.9a5 5 0 117.072 0l-.548.547A3.374 3.374 0 0014 18.469V19a2 2 0 11-4 0v-.531c0-.895-.356-1.754-.988-2.386l-.548-.547z',
  switch: 'M8 7h12m0 0l-4-4m4 4l-4 4m0 6H4m0 0l4 4m-4-4l4-4',
  logout: 'M17 16l4-4m0 0l-4-4m4 4H7m6 4v1a3 3 0 01-3 3H6a3 3 0 01-3-3V7a3 3 0 013-3h4a3 3 0 013 3v1',
};

/** First letter of the org (or email) for the avatar. */
function initial(organizationName: string | null, userEmail: string | null): string {
  const source = (organizationName || userEmail || '?').trim();
  return (source[0] || '?').toUpperCase();
}

/**
 * Bottom of the sidebar: who you are and where you are, with Settings, Intelligence,
 * switching organization and logging out one click away.
 */
export default function AccountMenu({
  organizationName,
  userEmail,
  iconOnly,
  active,
  canOpenIntelligence,
  onOpenSettings,
  onOpenIntelligence,
  onSwitchOrganization,
}: AccountMenuProps) {
  const router = useRouter();

  const logOut = () => {
    clearSessionCaches();
    Cookies.remove('access_token');
    void router.push('/login');
  };

  const items: { key: string; label: string; icon: string; onClick: () => void }[] = [
    { key: 'settings', label: 'Settings', icon: ICONS.settings, onClick: onOpenSettings },
    ...(canOpenIntelligence
      ? [{ key: 'intelligence', label: 'Intelligence', icon: ICONS.intelligence, onClick: onOpenIntelligence }]
      : []),
    { key: 'switch', label: 'Switch organization', icon: ICONS.switch, onClick: onSwitchOrganization },
  ];

  const label = organizationName || 'Account';
  const avatar: ReactNode = (
    <span
      className="flex h-8 w-8 flex-shrink-0 items-center justify-center rounded-full bg-primary-600 text-sm font-semibold text-white"
      aria-hidden
    >
      {initial(organizationName, userEmail)}
    </span>
  );

  return (
    <Menu as="div" className="relative">
      <Menu.Button
        data-tour="nav-account"
        className={cx(
          'flex w-full items-center gap-2.5 rounded-lg px-2 py-2 text-left transition-colors',
          iconOnly && 'justify-center',
          active ? 'bg-primary-50 dark:bg-primary-500/15' : 'hover:bg-gray-900/5 dark:hover:bg-white/5'
        )}
        aria-label={`Account menu for ${label}`}
        title={iconOnly ? label : undefined}
      >
        {avatar}
        {!iconOnly ? (
          <span className="min-w-0 flex-1">
            <span className="block truncate text-sm font-medium text-gray-900 dark:text-gray-100">{label}</span>
            {userEmail ? (
              <span className="block truncate text-xs text-gray-500 dark:text-gray-400">{userEmail}</span>
            ) : null}
          </span>
        ) : null}
        {!iconOnly ? (
          <svg className="h-4 w-4 flex-shrink-0 text-gray-400" fill="none" stroke="currentColor" viewBox="0 0 24 24" aria-hidden>
            <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M8 9l4-4 4 4m0 6l-4 4-4-4" />
          </svg>
        ) : null}
      </Menu.Button>

      <Transition
        as={Fragment}
        enter="transition ease-out duration-100"
        enterFrom="opacity-0 translate-y-1"
        enterTo="opacity-100 translate-y-0"
        leave="transition ease-in duration-75"
        leaveFrom="opacity-100"
        leaveTo="opacity-0"
      >
        <Menu.Items className="absolute bottom-full left-0 z-[70] mb-2 w-60 overflow-hidden rounded-xl border border-gray-200 bg-white py-1 shadow-xl focus:outline-none dark:border-gray-700 dark:bg-gray-900">
          <div className="border-b border-gray-100 px-3 py-2 dark:border-gray-800">
            <p className="truncate text-sm font-medium text-gray-900 dark:text-gray-100">{label}</p>
            {userEmail ? <p className="truncate text-xs text-gray-500 dark:text-gray-400">{userEmail}</p> : null}
          </div>
          <div className="py-1">
            {items.map((item) => (
              <Menu.Item key={item.key}>
                {({ active: focus }) => (
                  <button type="button" onClick={item.onClick} className={itemClass(focus)}>
                    <ItemIcon d={item.icon} />
                    {item.label}
                  </button>
                )}
              </Menu.Item>
            ))}
          </div>
          <div className="border-t border-gray-100 py-1 dark:border-gray-800">
            <Menu.Item>
              {({ active: focus }) => (
                <button type="button" onClick={logOut} className={itemClass(focus, true)}>
                  <ItemIcon d={ICONS.logout} />
                  Log out
                </button>
              )}
            </Menu.Item>
          </div>
        </Menu.Items>
      </Transition>
    </Menu>
  );
}
