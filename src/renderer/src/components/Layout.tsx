import { AppShell, Badge, Box, Group, Menu, NavLink, Text, UnstyledButton } from '@mantine/core'
import {
  IconBuildingStore,
  IconChevronDown,
  IconDatabaseExport,
  IconEyeglass2,
  IconHome,
  IconKey,
  IconLogout,
  IconPackage,
  IconReceipt,
  IconScale,
  IconTool,
  IconUserCircle,
  IconUsers,
  IconHistory,
} from '@tabler/icons-react'
import { useState, type ReactNode } from 'react'
import { useTranslation } from 'react-i18next'
import { Link, Outlet, useLocation } from 'react-router'
import type { Permission } from '../../../shared/auth'
import { call } from '../api'
import { useAppState, useCan, useUser } from '../state'
import { ChangePasswordModal } from './ChangePasswordForm'
import { LanguageSwitch } from './common'

function NavItem({ to, label, icon, permission }: { to: string; label: string; icon: ReactNode; permission?: Permission }) {
  const location = useLocation()
  const user = useUser()
  if (permission && !user.permissions.includes(permission)) return null
  const active = to === '/' ? location.pathname === '/' : location.pathname.startsWith(to)
  return <NavLink component={Link} to={to} label={label} leftSection={icon} active={active} />
}

function ComingSoon({ label, icon, phase }: { label: string; icon: ReactNode; phase: number }) {
  const { t } = useTranslation()
  return (
    <NavLink
      label={label}
      leftSection={icon}
      disabled
      rightSection={
        <Badge size="xs" variant="light" color="gray">
          {t('nav.phase', { n: phase })}
        </Badge>
      }
    />
  )
}

export function Layout() {
  const { t } = useTranslation()
  const { status, setUser } = useAppState()
  const user = useUser()
  const [passwordOpen, setPasswordOpen] = useState(false)
  const canManageShop = useCan('shop.manage')
  const canManageUsers = useCan('users.manage')
  const showSettings = canManageShop || canManageUsers

  async function logout() {
    await call('auth.logout')
    setUser(null)
  }

  return (
    <AppShell header={{ height: 56 }} navbar={{ width: 250, breakpoint: 0 }} padding="lg">
      <AppShell.Header>
        <Group h="100%" px="md" justify="space-between">
          <Group gap="xs">
            <IconEyeglass2 size={26} color="var(--mantine-color-teal-7)" />
            <Text fw={600}>{status.shopName ?? t('app.name')}</Text>
          </Group>
          <Group gap="md">
            <LanguageSwitch />
            <Menu position="bottom-end" width={220}>
              <Menu.Target>
                <UnstyledButton>
                  <Group gap={6}>
                    <IconUserCircle size={22} />
                    <Box>
                      <Text size="sm" fw={500} lh={1.1}>
                        {user.fullName}
                      </Text>
                      <Text size="xs" c="dimmed" lh={1.1}>
                        {t(`roles.${user.role}`)}
                      </Text>
                    </Box>
                    <IconChevronDown size={14} />
                  </Group>
                </UnstyledButton>
              </Menu.Target>
              <Menu.Dropdown>
                <Menu.Item leftSection={<IconKey size={16} />} onClick={() => setPasswordOpen(true)}>
                  {t('userMenu.changePassword')}
                </Menu.Item>
                <Menu.Item color="red" leftSection={<IconLogout size={16} />} onClick={() => void logout()}>
                  {t('userMenu.logout')}
                </Menu.Item>
              </Menu.Dropdown>
            </Menu>
          </Group>
        </Group>
      </AppShell.Header>

      <AppShell.Navbar p="xs">
        <AppShell.Section grow>
          <NavItem to="/" label={t('nav.home')} icon={<IconHome size={18} />} />
          <ComingSoon label={t('nav.clients')} icon={<IconUsers size={18} />} phase={2} />
          <ComingSoon label={t('nav.stock')} icon={<IconPackage size={18} />} phase={3} />
          <ComingSoon label={t('nav.sales')} icon={<IconReceipt size={18} />} phase={4} />
          <ComingSoon label={t('nav.workshop')} icon={<IconTool size={18} />} phase={5} />
        </AppShell.Section>
        {showSettings && (
          <AppShell.Section>
            <Text size="xs" fw={600} c="dimmed" tt="uppercase" px="sm" pt="sm" pb={4}>
              {t('nav.settings')}
            </Text>
            <NavItem to="/settings/shop" label={t('nav.shop')} icon={<IconBuildingStore size={18} />} permission="shop.manage" />
            <NavItem to="/settings/legal" label={t('nav.legal')} icon={<IconScale size={18} />} permission="legal.manage" />
            <NavItem to="/users" label={t('nav.users')} icon={<IconUsers size={18} />} permission="users.manage" />
            <NavItem to="/backups" label={t('nav.backups')} icon={<IconDatabaseExport size={18} />} permission="backup.manage" />
            <NavItem to="/audit" label={t('nav.audit')} icon={<IconHistory size={18} />} permission="audit.view" />
          </AppShell.Section>
        )}
        <Text size="xs" c="dimmed" px="sm" pt="xs" className="ltr">
          v{status.version}
        </Text>
      </AppShell.Navbar>

      <AppShell.Main>
        <Box maw={1100}>
          <Outlet />
        </Box>
      </AppShell.Main>

      <ChangePasswordModal opened={passwordOpen} onClose={() => setPasswordOpen(false)} />
    </AppShell>
  )
}
