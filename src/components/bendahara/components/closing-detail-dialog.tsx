'use client';

import { useState, useEffect, useMemo } from 'react';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import { Input } from '@/components/ui/input';
import {
  BookCheck,
  FileDown,
  ArrowDownLeft,
  ArrowUpRight,
  FileText,
  Loader2,
  Calendar,
  User,
  Search,
  X,
  Pencil,
  RotateCcw,
} from 'lucide-react';
import { getClosingDetail } from '@/actions/keuangan';
import { exportClosingBeritaAcaraPdf } from '../utils/export-pdf';
import { cn, isImageUrl } from '@/lib/utils';
import { PreviewImage } from '@/components/common/preview-image';
import type { ClosingKeuangan, Transaksi } from '@/constants/keuangan';
import { toast } from 'sonner';

interface ClosingDetailDialogProps {
  closingId: string | null;
  onOpenChange: (open: boolean) => void;
  formatRupiah: (angka: number | string) => string;
  orgName?: string;
  onPreviewImage: (url: string) => void;
  userRole?: string;
  onEditTransaksi?: (trx: Transaksi) => void;
  onReopen?: (closing: ClosingKeuangan) => void;
}

export function ClosingDetailDialog({
  closingId,
  onOpenChange,
  formatRupiah,
  orgName = 'Karang Taruna',
  onPreviewImage,
  userRole,
  onEditTransaksi,
  onReopen,
}: ClosingDetailDialogProps) {
  const [closing, setClosing] = useState<ClosingKeuangan | null>(null);
  const [transaksiList, setTransaksiList] = useState<Transaksi[]>([]);
  const [isLoading, setIsLoading] = useState(false);
  const [searchQuery, setSearchQuery] = useState('');
  const [filterJenis, setFilterJenis] = useState<'semua' | 'masuk' | 'keluar'>('semua');

  useEffect(() => {
    if (!closingId) {
      setClosing(null);
      setTransaksiList([]);
      setSearchQuery('');
      setFilterJenis('semua');
      return;
    }

    let isMounted = true;
    setIsLoading(true);

    getClosingDetail(closingId, 'bendahara')
      .then((res) => {
        if (!isMounted) return;
        if ('error' in res && res.error) {
          toast.error(res.error);
        } else if ('closing' in res) {
          setClosing(res.closing);
          setTransaksiList(res.transaksi);
        }
      })
      .catch((err) => {
        if (!isMounted) return;
        console.error('Error fetching closing detail:', err);
        toast.error('Gagal mengambil rincian closing.');
      })
      .finally(() => {
        if (isMounted) setIsLoading(false);
      });

    return () => {
      isMounted = false;
    };
  }, [closingId]);

  const filteredTransaksi = useMemo(() => {
    return transaksiList.filter((item) => {
      if (filterJenis !== 'semua' && item.jenis !== filterJenis) return false;
      if (!searchQuery.trim()) return true;
      const q = searchQuery.toLowerCase();
      return (
        item.judul.toLowerCase().includes(q) ||
        (item.displayKeterangan || '').toLowerCase().includes(q) ||
        (item.keterangan || '').toLowerCase().includes(q) ||
        (item.kategori || '').toLowerCase().includes(q) ||
        (item.author?.nama || '').toLowerCase().includes(q)
      );
    });
  }, [transaksiList, filterJenis, searchQuery]);

  const handleExportPdf = () => {
    if (!closing) return;
    exportClosingBeritaAcaraPdf({
      closing,
      transaksiList,
      orgName,
      formatRupiah,
    });
  };

  return (
    <Dialog open={!!closingId} onOpenChange={onOpenChange}>
      <DialogContent className="w-[96vw] max-w-4xl max-h-[92vh] sm:max-h-[88vh] p-3.5 sm:p-6 overflow-hidden flex flex-col gap-0 rounded-2xl sm:rounded-xl">
        {/* Header - Mobile First */}
        <DialogHeader className="border-b pb-3 shrink-0 pr-6 sm:pr-8 text-left">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div className="flex items-start gap-2.5 min-w-0">
              <div className="p-2 sm:p-2.5 rounded-xl bg-primary/10 text-primary shrink-0 mt-0.5 sm:mt-0">
                <BookCheck className="h-5 w-5" />
              </div>
              <div className="min-w-0 flex-1">
                <div className="flex items-center gap-1.5 sm:gap-2 flex-wrap">
                  <DialogTitle className="text-base sm:text-lg font-bold truncate">
                    {closing?.judul || 'Rincian Penutupan Buku Kas'}
                  </DialogTitle>
                  {closing && (
                    <Badge variant="outline" className="font-mono text-[10px] px-1.5 py-0 bg-muted/80">
                      {closing.nomor_closing}
                    </Badge>
                  )}
                </div>
                <DialogDescription className="text-xs text-muted-foreground mt-0.5 line-clamp-1 sm:line-clamp-none">
                  Arsip resmi rekonsiliasi kas dan mutasi keuangan yang telah ditutup.
                </DialogDescription>
              </div>
            </div>

            {closing && (
              <div className="flex flex-col sm:flex-row gap-1.5 shrink-0">
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  onClick={handleExportPdf}
                  className="w-full sm:w-auto h-8 gap-1.5 text-xs border-primary/40 text-primary hover:bg-primary/10 font-medium"
                >
                  <FileDown className="h-3.5 w-3.5" />
                  <span>Cetak Berita Acara PDF</span>
                </Button>
                {onReopen && closing.status === 'closed' && (
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    onClick={() => {
                      onOpenChange(false);
                      onReopen(closing);
                    }}
                    className="w-full sm:w-auto h-8 gap-1.5 text-xs border-destructive/40 text-destructive hover:bg-destructive/10 font-medium"
                  >
                    <RotateCcw className="h-3.5 w-3.5" />
                    <span>Kembalikan ke Data Keuangan</span>
                  </Button>
                )}
              </div>
            )}
          </div>
        </DialogHeader>

        {/* Body Content - Scrollable */}
        <div className="overflow-y-auto flex-1 py-3 sm:py-4 space-y-3.5 sm:space-y-4 pr-1 sm:pr-1.5">
          {isLoading ? (
            <div className="py-16 flex flex-col items-center justify-center gap-2.5 text-muted-foreground text-xs">
              <Loader2 className="h-7 w-7 animate-spin text-primary" />
              <span>Memuat arsip transaksi penutupan buku...</span>
            </div>
          ) : !closing ? (
            <div className="py-12 text-center text-xs text-muted-foreground">
              Data closing tidak ditemukan.
            </div>
          ) : (
            <>
              {/* Summary Cards: 4 Kolom di Desktop, 2x2 di Mobile */}
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 sm:gap-3">
                <div className="p-2.5 sm:p-3 rounded-xl border border-border/80 bg-muted/30">
                  <div className="text-[10px] uppercase font-semibold text-muted-foreground">Saldo Awal</div>
                  <div className="text-xs sm:text-sm font-bold font-mono text-foreground mt-0.5 truncate">
                    {formatRupiah(closing.saldo_awal)}
                  </div>
                </div>

                <div className="p-2.5 sm:p-3 rounded-xl border border-emerald-500/20 bg-emerald-500/5">
                  <div className="text-[10px] uppercase font-semibold text-emerald-600 flex items-center gap-1">
                    <ArrowDownLeft className="h-3 w-3 shrink-0" />
                    <span>Pemasukan</span>
                  </div>
                  <div className="text-xs sm:text-sm font-bold font-mono text-emerald-600 mt-0.5 truncate">
                    +{formatRupiah(closing.total_masuk)}
                  </div>
                </div>

                <div className="p-2.5 sm:p-3 rounded-xl border border-rose-500/20 bg-rose-500/5">
                  <div className="text-[10px] uppercase font-semibold text-rose-600 flex items-center gap-1">
                    <ArrowUpRight className="h-3 w-3 shrink-0" />
                    <span>Pengeluaran</span>
                  </div>
                  <div className="text-xs sm:text-sm font-bold font-mono text-rose-600 mt-0.5 truncate">
                    -{formatRupiah(closing.total_keluar)}
                  </div>
                </div>

                <div className="p-2.5 sm:p-3 rounded-xl border border-primary/30 bg-primary/10">
                  <div className="text-[10px] uppercase font-semibold text-primary">Saldo Akhir Kas</div>
                  <div className="text-xs sm:text-sm font-bold font-mono text-primary mt-0.5 truncate">
                    {formatRupiah(closing.saldo_akhir)}
                  </div>
                </div>
              </div>

              {/* Sub-info bar: Responsive Flex Grid */}
              <div className="rounded-xl border border-border/70 bg-muted/20 p-2.5 sm:p-3 text-xs text-muted-foreground flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                <div className="flex flex-col sm:flex-row sm:items-center gap-1.5 sm:gap-4 text-[11px] sm:text-xs">
                  <div className="flex items-center gap-1.5">
                    <Calendar className="h-3.5 w-3.5 text-primary shrink-0" />
                    <span>
                      Periode:{' '}
                      <strong className="text-foreground font-medium">
                        {closing.tanggal_mulai
                          ? new Date(closing.tanggal_mulai).toLocaleDateString('id-ID', {
                              day: '2-digit',
                              month: 'short',
                              year: 'numeric',
                            })
                          : '-'}{' '}
                        s.d.{' '}
                        {closing.tanggal_selesai
                          ? new Date(closing.tanggal_selesai).toLocaleDateString('id-ID', {
                              day: '2-digit',
                              month: 'short',
                              year: 'numeric',
                            })
                          : '-'}
                      </strong>
                    </span>
                  </div>

                  <div className="flex items-center gap-1.5">
                    <User className="h-3.5 w-3.5 text-primary shrink-0" />
                    <span>
                      Oleh: <strong className="text-foreground font-medium">{closing.author?.nama || 'Bendahara'}</strong>
                    </span>
                  </div>
                </div>

                <div className="flex items-center gap-2 shrink-0">
                  <Badge variant="secondary" className="text-[10px] font-mono">
                    {closing.total_transaksi} Mutasi Terarsip
                  </Badge>
                  <Badge
                    variant={closing.status === 'closed' ? 'default' : 'outline'}
                    className={
                      closing.status === 'closed'
                        ? 'bg-emerald-600 hover:bg-emerald-600 text-white text-[10px]'
                        : 'text-amber-600 border-amber-500/30 text-[10px]'
                    }
                  >
                    {closing.status === 'closed' ? 'Final Sah' : 'Reopened'}
                  </Badge>
                </div>
              </div>

              {/* Catatan Berita Acara (Jika ada) */}
              {closing.catatan && (
                <div className="p-3 rounded-xl bg-amber-500/10 border border-amber-500/25 text-amber-900 dark:text-amber-300 text-xs">
                  <span className="font-semibold block mb-0.5 text-[11px] uppercase tracking-wider">
                    Catatan Berita Acara Closing:
                  </span>
                  <p className="whitespace-pre-line text-xs leading-relaxed">{closing.catatan}</p>
                </div>
              )}

              {/* Toolbar Pencarian & Filter di Dalam Modal */}
              <div className="flex flex-col sm:flex-row items-stretch sm:items-center justify-between gap-2 pt-1">
                <div className="flex items-center gap-1.5">
                  <button
                    type="button"
                    onClick={() => setFilterJenis('semua')}
                    className={cn(
                      'px-2.5 py-1 rounded-lg text-xs font-medium transition-all cursor-pointer',
                      filterJenis === 'semua'
                        ? 'bg-primary text-primary-foreground shadow-2xs'
                        : 'bg-muted/60 text-muted-foreground hover:text-foreground',
                    )}
                  >
                    Semua ({transaksiList.length})
                  </button>
                  <button
                    type="button"
                    onClick={() => setFilterJenis('masuk')}
                    className={cn(
                      'px-2.5 py-1 rounded-lg text-xs font-medium transition-all flex items-center gap-1 cursor-pointer',
                      filterJenis === 'masuk'
                        ? 'bg-emerald-600 text-white shadow-2xs'
                        : 'bg-muted/60 text-muted-foreground hover:text-emerald-600',
                    )}
                  >
                    <ArrowDownLeft className="h-3 w-3" />
                    Masuk
                  </button>
                  <button
                    type="button"
                    onClick={() => setFilterJenis('keluar')}
                    className={cn(
                      'px-2.5 py-1 rounded-lg text-xs font-medium transition-all flex items-center gap-1 cursor-pointer',
                      filterJenis === 'keluar'
                        ? 'bg-rose-600 text-white shadow-2xs'
                        : 'bg-muted/60 text-muted-foreground hover:text-rose-600',
                    )}
                  >
                    <ArrowUpRight className="h-3 w-3" />
                    Keluar
                  </button>
                </div>

                <div className="relative flex-1 sm:max-w-xs">
                  <Input
                    placeholder="Cari transaksi closing..."
                    value={searchQuery}
                    onChange={(e) => setSearchQuery(e.target.value)}
                    className="h-8 text-xs pl-8 pr-7"
                  />
                  <Search className="absolute left-2.5 top-2.5 h-3.5 w-3.5 text-muted-foreground" />
                  {searchQuery && (
                    <button
                      type="button"
                      onClick={() => setSearchQuery('')}
                      className="absolute right-2 top-2 text-muted-foreground hover:text-foreground p-0.5"
                    >
                      <X className="h-3 w-3" />
                    </button>
                  )}
                </div>
              </div>

              {/* LIST TRANSAKSI */}
              <div className="space-y-2">
                {/* Satu tabel padat di semua ukuran layar: tanpa scroll horizontal */}
                <div className="rounded-xl border border-border/80 overflow-hidden">
                  <table className="w-full table-fixed text-[11px] sm:text-xs text-left">
                    <colgroup>
                      <col className="w-[4.25rem] sm:w-24" />
                      <col />
                      <col className="w-[5.5rem] sm:w-28" />
                      <col className="hidden w-24 sm:table-column" />
                      <col className="w-10 sm:w-14" />
                      {userRole === 'admin' && onEditTransaksi && <col className="w-9 sm:w-16" />}
                    </colgroup>
                    <thead className="bg-muted/70 text-muted-foreground uppercase text-[10px] border-b">
                      <tr>
                        <th className="px-2 py-2 font-medium sm:px-3">Tanggal</th>
                        <th className="px-2 py-2 font-medium sm:px-3">Uraian</th>
                        <th className="px-2 py-2 font-medium text-right sm:px-3">Jumlah</th>
                        <th className="hidden px-2 py-2 font-medium text-center sm:table-cell sm:px-3">Jenis</th>
                        <th className="px-1 py-2 font-medium text-center sm:px-3">Nota</th>
                        {userRole === 'admin' && onEditTransaksi && (
                          <th className="px-1 py-2 font-medium text-center sm:px-3"><span className="sr-only sm:not-sr-only">Aksi</span></th>
                        )}
                      </tr>
                    </thead>
                    <tbody className="divide-y">
                      {filteredTransaksi.length === 0 ? (
                        <tr>
                          <td colSpan={6} className="px-3 py-8 text-center text-muted-foreground">
                            Tidak ada transaksi yang cocok dengan pencarian/filter.
                          </td>
                        </tr>
                      ) : (
                        filteredTransaksi.map((trx, idx) => (
                          <tr key={trx.id || idx} className="hover:bg-muted/30 transition-colors">
                            <td className="px-2 py-2 align-top text-muted-foreground leading-tight sm:px-3">
                              {new Date(trx.tanggal || trx.created_at || '').toLocaleDateString('id-ID', {
                                day: '2-digit',
                                month: 'short',
                                year: 'numeric',
                              })}
                            </td>
                            <td className="min-w-0 px-2 py-2 align-top sm:px-3">
                              <div className="flex flex-wrap items-center gap-x-1.5 gap-y-0.5">
                                <span className="break-words font-semibold leading-tight text-foreground">{trx.judul}</span>
                                {trx.kategori && trx.kategori !== 'Kas General' && (
                                  <Badge variant="outline" className="text-[9px] px-1 py-0 font-normal">
                                    {trx.kategori}
                                  </Badge>
                                )}
                              </div>
                              {(trx.displayKeterangan || trx.keterangan) && (
                                <div className="mt-0.5 line-clamp-1 break-words text-[11px] text-muted-foreground">
                                  {trx.displayKeterangan || trx.keterangan}
                                </div>
                              )}
                              <div className="mt-0.5 text-[10px] text-muted-foreground">Oleh: {trx.author?.nama || '-'}</div>
                            </td>
                            <td
                              className={cn(
                                'px-2 py-2 align-top text-right font-bold font-mono whitespace-nowrap sm:px-3',
                                trx.jenis === 'masuk' ? 'text-emerald-600' : 'text-rose-600',
                              )}
                            >
                              {trx.jenis === 'masuk' ? '+' : '-'}
                              {formatRupiah(trx.jumlah)}
                            </td>
                            <td className="hidden px-2 py-2 align-top text-center sm:table-cell sm:px-3">
                              <Badge
                                variant="secondary"
                                className={cn(
                                  'text-[10px] px-1.5 py-0 font-medium',
                                  trx.jenis === 'masuk'
                                    ? 'bg-emerald-100 text-emerald-800 dark:bg-emerald-950 dark:text-emerald-300'
                                    : 'bg-rose-100 text-rose-800 dark:bg-rose-950 dark:text-rose-300',
                                )}
                              >
                                {trx.jenis === 'masuk' ? 'Pemasukan' : 'Pengeluaran'}
                              </Badge>
                            </td>
                            <td className="px-1 py-1.5 align-top text-center sm:px-3">
                              {trx.lampiran_url ? (
                                <button
                                  type="button"
                                  onClick={() => onPreviewImage(trx.lampiran_url!)}
                                  className="inline-flex items-center justify-center h-8 w-8 rounded-lg border bg-muted/40 hover:bg-muted hover:border-primary/40 transition-colors overflow-hidden"
                                  title="Klik untuk melihat bukti nota"
                                  aria-label="Lihat bukti nota"
                                >
                                  {isImageUrl(trx.lampiran_url) ? (
                                    <PreviewImage
                                      src={trx.lampiran_url}
                                      alt={trx.judul || 'Bukti'}
                                      className="h-full w-full object-cover rounded-lg"
                                    />
                                  ) : (
                                    <FileText className="h-4 w-4 text-primary" />
                                  )}
                                </button>
                              ) : (
                                <span className="text-muted-foreground">-</span>
                              )}
                            </td>
                            {userRole === 'admin' && onEditTransaksi && (
                              <td className="px-0 py-1.5 align-top text-center sm:px-3">
                                <button
                                  type="button"
                                  onClick={() => {
                                    onOpenChange(false);
                                    onEditTransaksi(trx);
                                  }}
                                  className="inline-flex items-center justify-center gap-1 h-7 w-7 sm:w-auto sm:px-2.5 rounded-lg border border-primary/30 bg-primary/5 hover:bg-primary/15 text-primary text-[10px] font-medium transition-colors"
                                  title="Edit transaksi ini (Audit Admin)"
                                  aria-label="Edit transaksi"
                                >
                                  <Pencil className="h-3 w-3" />
                                  <span className="hidden sm:inline">Edit</span>
                                </button>
                              </td>
                            )}
                          </tr>
                        ))
                      )}
                    </tbody>
                  </table>
                </div>
              </div>
            </>
          )}
        </div>

        {/* Footer */}
        <div className="border-t pt-3 flex items-center justify-between gap-2 shrink-0">
          <span className="text-[11px] text-muted-foreground">
            Menampilkan {filteredTransaksi.length} dari {transaksiList.length} transaksi
          </span>
          <Button
            type="button"
            variant="outline"
            size="sm"
            onClick={() => onOpenChange(false)}
            className="text-xs h-8 px-4"
          >
            Tutup
          </Button>
        </div>
      </DialogContent>
    </Dialog>
  );
}
