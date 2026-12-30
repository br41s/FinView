'use client';

import Link from 'next/link';
import { useState } from 'react';
import { usePathname } from 'next/navigation';
import { Collapse } from '@/components/motion/Collapse';
import { SharedElement } from '@/components/motion/PageTransition';
import styles from './index.module.css';

function LogoMark() {
  return (
    <svg viewBox="0 0 64 64" width="28" height="28" fill="none" aria-hidden="true">
      <path d="M32 54 C32 42 32 34 32 22" stroke="var(--fv-ink, #1F1B16)" strokeWidth="3" strokeLinecap="round"/>
      <path d="M32 34 C22 34 14 28 12 18 C22 18 30 24 32 34 Z" fill="var(--fv-ochre, #9A6B1F)"/>
      <path d="M32 24 C42 24 50 18 52 10 C44 10 36 14 32 24 Z" fill="var(--fv-ochre, #9A6B1F)" opacity="0.6"/>
    </svg>
  );
}

// One icon whose strokes turn from three lines into a cross.
function MenuIcon({ open }: Readonly<{ open: boolean }>) {
  return (
    <svg
      className={styles.menuIcon}
      data-open={open}
      width="22"
      height="22"
      viewBox="0 0 22 22"
      fill="none"
      aria-hidden="true"
    >
      <path d="M3 6h16" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round"/>
      <path d="M3 11h16" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round"/>
      <path d="M3 16h16" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round"/>
    </svg>
  );
}

// "Panel" crosses into the signed-in app: a full page load, as before.
const NAV_LINKS = [
  { label: 'Panel', href: '/dashboard' },
  { label: 'Funcionalidades', href: '/features' },
  { label: 'Precios', href: '/pricing' },
  { label: 'Más información', href: '/blog' },
];

export function PublicNav() {
  const pathname = usePathname();
  const [open, setOpen] = useState(false);

  return (
    <>
    <SharedElement name="fv-public-nav">
      <header className={styles.header}>
        <nav className={styles.nav}>
          <Link href="/" className={styles.brand}>
            <LogoMark />
            finview
          </Link>

          {/* Desktop links */}
          <div className={styles.links}>
            {NAV_LINKS.map(({ label, href }) => {
              const active = pathname === href;
              const className = `${styles.link} ${active ? styles.linkActive : ''}`;
              const content = (
                <>
                  {label}
                  {active && (
                    <SharedElement name="fv-public-nav-active">
                      <span className={styles.activeBar} />
                    </SharedElement>
                  )}
                </>
              );
              return href === '/dashboard' ? (
                <a key={href} href={href} className={className}>{content}</a>
              ) : (
                <Link key={href} href={href} className={className}>{content}</Link>
              );
            })}
          </div>

          <div className={styles.actions}>
            <Link href="/login" className={styles.signIn}>acceder</Link>
            <a href="/dashboard" className={styles.cta}>Ir a tu panel</a>
          </div>

          {/* Mobile hamburger */}
          <button
            className={styles.hamburger}
            onClick={() => setOpen(o => !o)}
            aria-label={open ? 'Cerrar menú' : 'Abrir menú'}
            aria-expanded={open}
          >
            <MenuIcon open={open} />
          </button>
        </nav>

        {/* Mobile dropdown */}
        <Collapse open={open}>
          <div className={styles.mobileMenu} onClick={() => setOpen(false)}>
            {NAV_LINKS.map(({ label, href }) => {
              const className = `${styles.mobileLink} ${pathname === href ? styles.mobileLinkActive : ''}`;
              return href === '/dashboard' ? (
                <a key={href} href={href} className={className}>{label}</a>
              ) : (
                <Link key={href} href={href} className={className}>{label}</Link>
              );
            })}
            <div className={styles.mobileDivider} />
            <Link href="/login" className={styles.mobileSignIn}>acceder</Link>
            <a href="/dashboard" className={styles.mobileCta}>Ir a tu panel →</a>
          </div>
        </Collapse>
      </header>
    </SharedElement>
    </>
  );
}
