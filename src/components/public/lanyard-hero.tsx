'use client';

import { useState, useEffect } from 'react';
import dynamic from 'next/dynamic';
import Link from 'next/link';
import { ArrowRight, Sparkles } from 'lucide-react';
import { Button } from '@/components/ui/button';
import FoldText from '@/components/public/fold-text';
import TextType from '@/components/public/text-type';
import { createClient } from '@/lib/supabase/client';
import { clearCachedCards, readCachedCard, writeCachedCard } from '@/lib/lanyard-card-cache';

const loadLanyard = () => import(/* webpackChunkName: "rapier-lanyard" */ '@/components/Lanyard');

const Lanyard = dynamic(loadLanyard, {
  ssr: false,
  loading: () => null,
});

const DEFAULT_CARD_FRONT = '/lanyard/kartu-depan.png';

export function LanyardHeroFallback() {
  return (
    <section
      className="relative -mt-[calc(4.25rem+env(safe-area-inset-top,0px))] min-h-[100dvh] lg:min-h-screen w-full overflow-x-clip flex flex-col justify-end lg:justify-center"
      aria-busy="true"
      aria-live="polite"
    >
      <span className="sr-only">Memuat tampilan utama...</span>
      <div className="absolute inset-0 z-0 overflow-hidden flex items-start justify-center lg:justify-end">
        <div className="w-full h-full lg:w-[56%] xl:w-[52%] 2xl:w-[48%] lg:translate-x-4 xl:translate-x-8" />
      </div>
      <div className="relative z-10 mx-auto w-full max-w-7xl px-3 sm:px-6 md:px-8 lg:px-10 xl:px-12 pb-[max(1rem,env(safe-area-inset-bottom))] sm:pb-8 lg:pb-0 flex flex-col justify-end lg:justify-center lg:min-h-screen pointer-events-none">
        <div className="pointer-events-auto max-w-xl mx-auto lg:mx-0 w-full space-y-4 sm:space-y-6 lg:space-y-5 xl:space-y-6 rounded-3xl border border-white/20 dark:border-white/10 bg-background/65 dark:bg-background/45 p-5 sm:p-8 lg:p-8 xl:p-10 2xl:p-12 shadow-2xl backdrop-blur-xl mt-[46vh] sm:mt-[36vh] md:mt-24 lg:mt-0 lg:max-w-md xl:max-w-xl 2xl:max-w-2xl">
          <div aria-hidden="true" className="h-6 w-36 bg-muted/40 rounded-full motion-safe:animate-pulse" />
          <div aria-hidden="true" className="h-10 w-4/5 bg-muted/40 rounded-lg motion-safe:animate-pulse" />
          <div aria-hidden="true" className="h-12 w-full bg-muted/20 rounded-lg motion-safe:animate-pulse" />
          <div className="flex gap-3 pt-2">
            <div aria-hidden="true" className="h-10 w-32 bg-muted/40 rounded-lg motion-safe:animate-pulse" />
            <div aria-hidden="true" className="h-10 w-28 bg-muted/30 rounded-lg motion-safe:animate-pulse" />
          </div>
        </div>
      </div>
    </section>
  );
}


function probeImage(url: string): Promise<boolean> {
  return new Promise((resolve) => {
    const img = new Image();
    img.onload = () => resolve(true);
    img.onerror = () => resolve(false);
    img.src = url;
  });
}

// Kartu Storage diprioritaskan, lalu aset lokal per-UUID, lalu desain default.
async function resolveCardUrl(userId: string): Promise<string> {
  const { data } = createClient().storage.from('lanyard-cards').getPublicUrl(`${userId}/front.png`);
  const remoteUrl = `${data.publicUrl}?v=${Date.now()}`;
  const localUrl = `/lanyard/user/${userId}.png`;
  const [remoteOk, localOk] = await Promise.all([probeImage(remoteUrl), probeImage(localUrl)]);
  if (remoteOk) return remoteUrl;
  return localOk ? localUrl : DEFAULT_CARD_FRONT;
}

const BACK_CARD = '/lanyard/kartu-belakang.png';
const LANYARD_STRAP = '/lanyard/lanyard.png';

export function LanyardHero({
  orgName,
  currentUserId,
}: {
  orgName: string;
  currentUserId?: string | null;
}) {
  const [userId, setUserId] = useState<string | null>(currentUserId || null);
  // null = URL kartu belum final; kanvas 3D baru dipasang setelah final agar
  // tidak ada pergantian default -> kartu profil. Komponen ini ssr:false,
  // jadi localStorage aman dibaca saat render pertama.
  const [frontCardUrl, setFrontCardUrl] = useState<string | null>(() => {
    if (!currentUserId) return DEFAULT_CARD_FRONT;
    return readCachedCard(currentUserId);
  });

  // Sinkronisasi status autentikasi user — skip getUser jika server sudah memberikan userId
  useEffect(() => {
    if (currentUserId) {
      setUserId(currentUserId);
    }

    let cancelled = false;
    const supabase = createClient();
    if (!currentUserId) {
      supabase.auth.getUser().then(({ data: { user } }) => {
        if (!cancelled && user?.id) setUserId(user.id);
      });
    }

    const { data: { subscription } } = supabase.auth.onAuthStateChange((event, session) => {
      if (cancelled) return;
      if (event === 'SIGNED_OUT') {
        clearCachedCards();
        setUserId(null);
        return;
      }
      if (session?.user?.id) setUserId(session.user.id);
    });

    return () => {
      cancelled = true;
      subscription.unsubscribe();
    };
  }, [currentUserId]);

  // Tentukan URL kartu. Cache yang masih berlaku dipakai apa adanya; jika tidak
  // ada (kunjungan pertama, kedaluwarsa, atau kartu diganti) resolusi dijalankan
  // lalu hasilnya disimpan untuk kunjungan berikutnya.
  const [cardRevision, setCardRevision] = useState(0);
  useEffect(() => {
    if (!userId) {
      setFrontCardUrl(DEFAULT_CARD_FRONT);
      return;
    }

    const cached = readCachedCard(userId);
    if (cached) {
      setFrontCardUrl(cached);
      return;
    }

    let cancelled = false;
    void resolveCardUrl(userId).then((url) => {
      if (cancelled) return;
      writeCachedCard(userId, url);
      setFrontCardUrl(url);
    });
    return () => { cancelled = true; };
  }, [userId, cardRevision]);

  useEffect(() => {
    const refresh = () => {
      clearCachedCards();
      setCardRevision((revision) => revision + 1);
    };
    window.addEventListener('lanyard-card-updated', refresh);
    return () => window.removeEventListener('lanyard-card-updated', refresh);
  }, []);

  // Hero ada di atas lipatan: mulai unduh chunk 3D (Rapier/drei) dan aset kartu
  // segera, bukan menunggu IntersectionObserver.
  useEffect(() => {
    void loadLanyard();
    [BACK_CARD, LANYARD_STRAP].forEach((src) => {
      const img = new Image();
      img.src = src;
    });
  }, []);

  return (
    <section className="relative -mt-[calc(4.25rem+env(safe-area-inset-top,0px))] min-h-[100dvh] lg:min-h-screen w-full overflow-x-clip flex flex-col justify-end lg:justify-center">
      {/* Background Lanyard Layer (Mundur 1 lapis ke belakang; di tablet landscape ke atas digeser ke area kanan agar seimbang dengan card kiri) */}
      <div className="absolute inset-0 z-0 overflow-hidden pointer-events-auto flex items-start justify-center lg:justify-end">
        <div className="w-full h-full lg:w-[56%] xl:w-[52%] 2xl:w-[48%] lg:translate-x-4 xl:translate-x-8">
          {frontCardUrl && (
            <Lanyard
              position={[0, 0, 20]}
              gravity={[0, -40, 0]}
              frontImage={frontCardUrl}
              backImage={BACK_CARD}
              lanyardImage={LANYARD_STRAP}
              className="w-full h-full motion-safe:animate-lanyard-in"
            />
          )}
        </div>
      </div>

      {/* Hero Content Section (Mobile: menempel di bawah; Tablet Landscape ke atas: floating elegan di sisi kiri dengan glassmorphic card) */}
      <div className="relative z-10 mx-auto w-full max-w-7xl px-3 sm:px-6 md:px-8 lg:px-10 xl:px-12 pb-[max(1rem,env(safe-area-inset-bottom))] sm:pb-8 lg:pb-0 pointer-events-none flex flex-col justify-end lg:justify-center lg:min-h-screen">
        <div className="pointer-events-auto max-w-xl mx-auto lg:mx-0 w-full space-y-4 sm:space-y-6 lg:space-y-5 xl:space-y-6 text-center lg:text-left rounded-3xl border border-white/20 dark:border-white/10 bg-background/65 dark:bg-background/45 p-5 sm:p-8 lg:p-8 xl:p-10 2xl:p-12 shadow-2xl backdrop-blur-xl ring-1 ring-black/5 dark:ring-white/10 mt-[46vh] sm:mt-[36vh] md:mt-24 lg:mt-0 lg:max-w-md xl:max-w-xl 2xl:max-w-2xl transition-all duration-300">
          <div className="inline-flex items-center gap-2 rounded-full border border-primary/20 bg-primary/10 px-3 py-1 text-xs font-semibold text-primary shadow-xs">
            <Sparkles className="h-3.5 w-3.5" /> Bergerak Maju Bersama
          </div>

          <h2 className="text-2xl font-extrabold leading-tight tracking-tight sm:text-4xl lg:text-3xl xl:text-4xl 2xl:text-5xl">
            <FoldText
              text={`Terhubung, transparan, dan bergerak bersama ${orgName}.`}
              splitBy="char"
              hinge="top"
              trigger="scroll"
              duration={0.65}
              stagger={0.045}
              ease="power3.out"
              perspective={700}
              creaseShading={0.55}
              color="currentColor"
            />
          </h2>

          <p className="max-w-xl text-sm leading-relaxed text-muted-foreground sm:text-base lg:text-sm xl:text-base lg:mx-0 min-h-[2.75rem] sm:min-h-[3rem]">
            <TextType
              as="span"
              text={[
                "Pantau informasi publik, arus kas, dan kegiatan organisasi dalam satu ruang yang terbuka untuk warga.",
                "Transparansi keuangan real-time — dari bendahara langsung ke seluruh warga.",
                "Agenda kegiatan, laporan kas, dan profil anggota — semua dalam satu platform.",
              ]}
              typingSpeed={40}
              deletingSpeed={20}
              pauseDuration={2800}
              showCursor={true}
              cursorCharacter="|"
              cursorClassName="text-primary font-light"
              startOnVisible={true}
              loop={true}
              className="text-sm sm:text-base lg:text-sm xl:text-base"
            />
          </p>

          <div className="flex flex-wrap items-center justify-center gap-3 lg:justify-start pt-1">
            <Button asChild size="lg" className="gap-2 shadow-md w-full sm:w-auto">
              <Link href="/laporan-keuangan">
                Lihat transparansi keuangan <ArrowRight className="h-4 w-4" />
              </Link>
            </Button>
          </div>
        </div>
      </div>
    </section>
  );
}
