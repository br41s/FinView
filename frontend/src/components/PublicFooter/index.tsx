import Link from 'next/link';
import { LEGAL, NOT_ADVICE } from '@/lib/legal';
import styles from './index.module.css';

export function PublicFooter() {
  return (
    <footer className={styles.footer}>
      <p className={styles.text}>
        © {new Date().getFullYear()} FinView
        {' · '}<Link href="/features" className={styles.link}>Funcionalidades</Link>
        {' · '}<Link href="/pricing" className={styles.link}>Precios</Link>
        {' · '}<Link href="/blog" className={styles.link}>Blog</Link>
      </p>
      <p className={styles.text}>
        <Link href="/legal/aviso-legal" prefetch={false} className={styles.link}>Aviso legal</Link>
        {' · '}<Link href="/legal/privacidad" prefetch={false} className={styles.link}>Privacidad</Link>
        {' · '}<Link href="/legal/cookies" prefetch={false} className={styles.link}>Cookies</Link>
        {' · '}<Link href="/legal/condiciones" prefetch={false} className={styles.link}>Condiciones</Link>
      </p>
      <p className={styles.text}>
        Un producto de{' '}
        <a href={LEGAL.ownerUrl} className={styles.ownerLink} rel="noopener">
          {LEGAL.ownerBrand}
        </a>
        {' '}· {LEGAL.ownerTagline}
      </p>
      <p className={styles.disclaimer}>
        {NOT_ADVICE.short} Tampoco es asesoramiento fiscal. El contenido del blog es divulgativo.
        Invertir conlleva riesgo de pérdida.
      </p>
    </footer>
  );
}
