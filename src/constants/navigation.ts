import {
  LayoutDashboard,
  Home,
  User,
  Users,
  Building2,
  FolderKanban,
  Calendar,
  MessagesSquare,
  Package,
  Archive,
  Wallet,
  ShieldCheck,
  Settings,
  type LucideIcon,
} from 'lucide-react';

export interface NavItem {
  title: string;
  href: string;
  icon: LucideIcon;
  roles?: ('admin' | 'ketua' | 'anggota')[];
  bagianSlugs?: string[];
  badge?: string;
}

export const MAIN_NAV_ITEMS: NavItem[] = [
  {
    title: 'Dashboard',
    href: '/dashboard',
    icon: LayoutDashboard,
  },
  {
    title: 'Profil',
    href: '/profil',
    icon: User,
  },
  {
    title: 'Catatan Keuangan',
    href: '/keuangan',
    icon: Wallet,
  },
  {
    title: 'Anggota',
    href: '/anggota',
    icon: Users,
  },
  {
    title: 'Struktur Organisasi',
    href: '/struktur',
    icon: FolderKanban,
  },
  {
    title: 'Kegiatan',
    href: '/kegiatan',
    icon: Calendar,
  },
  {
    title: 'Inventaris',
    href: '/inventaris',
    icon: Package,
  },
  {
    title: 'Arsip Dokumen',
    href: '/arsip',
    icon: Archive,
  },
];

export const HOME_NAV_ITEMS: NavItem[] = [
  {
    title: 'Beranda',
    href: '/',
    icon: Home,
  },
  {
    title: 'Kanal Aspirasi Warga',
    href: '/aspirasi',
    icon: MessagesSquare,
  },
];

export const ADMIN_NAV_ITEMS: NavItem[] = [
  {
    title: 'Kelola Bagian',
    href: '/bagian',
    icon: Building2,
    roles: ['admin'],
  },
  {
    title: 'Manajemen Pengguna',
    href: '/pengguna',
    icon: ShieldCheck,
    roles: ['admin'],
  },
  {
    title: 'Pengaturan Sistem',
    href: '/pengaturan',
    icon: Settings,
    roles: ['admin'],
  },
];

export const BOTTOM_NAV_ITEMS = [
  { title: 'Dashboard', href: '/dashboard', icon: LayoutDashboard },
  { title: 'Kegiatan', href: '/kegiatan', icon: Calendar },
  { title: 'Profil', href: '/profil', icon: User },
  { title: 'Keuangan', href: '/keuangan', icon: Wallet },
];
